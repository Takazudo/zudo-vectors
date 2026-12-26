"""Compile only reviewed cells. The workbench and package have separate roots."""
import json
import shutil
import subprocess

from xml.etree import ElementTree as ET

from art import ARITY, TRANSFORMS, element
from check import FAMILIES, ROOT, catalog, design

if not __debug__:
    raise SystemExit('Python assertions required')

TOOLS = ROOT / 'tools'
DESCRIPTION = '200 vector IDs, each drawn in ten visual families, as typed data and SVG files.'
KEYWORDS = ['vectors', 'vector-set', 'svg', 'svg-vectors', 'typescript', 'esm', 'tree-shakeable']
TEMPLATES = TOOLS / 'package'


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def admit(subjects):
    raise SystemExit('HOLD: reviewed vector sources and package integration pending (#4)')


def svg(nodes):
    root = ET.Element('svg', xmlns='http://www.w3.org/2000/svg', viewBox='0 0 24 24', fill='none')
    colors = dict.fromkeys(('spot', 'ink', 'hue'), 'currentColor')
    root.extend(element(node, colors) for node in nodes)
    return ET.tostring(root, encoding='unicode') + '\n'


def audit(images):
    subprocess.run(['node', TOOLS / 'extent.js'], input=compact(images).encode(), check=True, stderr=subprocess.PIPE)


def declarations(groups):
    text = ''
    for name, values in groups.items():
        text += f'export type {name} = ' + ' | '.join(map(compact, values)) + '\n'
        text += f'export declare function is{name}(value: unknown): value is {name}\n'
    commands = [f'readonly ["{op}"' + ',number' * arity + ']'
                for letter, arity in ARITY.items() for op in (letter, letter.lower())]
    transforms = ['readonly ' + compact([name, *args])
                  for name, options in TRANSFORMS.items() for args in sorted(options)]
    return (text + 'export type Command = ' + ' | '.join(commands) +
            '\nexport type Transform = ' + ' | '.join(transforms) +
            '\n' + (TEMPLATES / 'types.d.ts').read_text())


def compile_package():
    subjects, config = catalog(), design()
    cells = admit(subjects)
    images = {f'{f}/{k}': svg(nodes) for (f, k), nodes in cells.items()}
    try:
        audit(images)
    except subprocess.CalledProcessError as error:
        raise ValueError(error.stderr.decode()) from error
    keys = sorted({k for f, k in cells})
    groups = dict(Id=list(subjects), Family=FAMILIES, Drawable=keys)
    files, exports = {}, {}

    def module(path, js, types):
        files[path + '.js'] = js
        files[path + '.d.ts'] = types
        exports['./' + path] = {'types': './' + path + '.d.ts', 'import': './' + path + '.js'}

    public = [{k: v for k, v in row.items() if k != 'batch'} for row in subjects.values()]
    module('metadata', f'export const subjects = {compact(public)};\nexport const design = {compact(config)};\n',
           (TEMPLATES / 'metadata.d.ts').read_text())
    module('validate', ''.join(f'export const is{name} = value => {compact(values)}.includes(value);\n'
                               for name, values in groups.items()), declarations(groups))
    module('build', (TEMPLATES / 'build.js').read_text(), (TEMPLATES / 'build.d.ts').read_text())
    module('svg', (TEMPLATES / 'svg.js').read_text(), (TEMPLATES / 'svg.d.ts').read_text())
    # Only Node build tools should resolve the graph of all promoted leaves.
    exports['./build'] = {'node': exports['./build']}
    loaders = ['export const loaders = {']
    for family in sorted(FAMILIES):
        loaders.append(f'  "{family}": {{')
        imports, bindings = [], []
        for index, key in enumerate(keys):
            nodes = cells[family, key]
            path = f'styles/{family}/vectors/{key}'
            leaf = dict(family=family, id=key, viewBox=config['viewBox'], nodes=nodes)
            module(path, f'export default {compact(leaf)};\n',
                   'import type {Leaf} from "../../../validate.js";\n'
                   f'declare const icon: Leaf<"{family}","{key}">;\nexport default icon;\n')
            files[path + '.svg'] = images[f'{family}/{key}']
            exports['./' + path + '.svg'] = './' + path + '.svg'
            imports.append(f'import i{index} from "./vectors/{key}.js";')
            bindings.append(f'"{key}":i{index}')
            loaders.append(f'    "{key}": () => import("./{path}.js"),')
        loaders.append('  },')
        module(f'styles/{family}/registry',
               '\n'.join(imports) + '\nexport default {' + ','.join(bindings) + '};\n',
               'import type {Drawable, Leaf} from "../../validate.js";\n'
               f'declare const registry: {{readonly [K in Drawable]: Leaf<"{family}", K>}};\n'
               'export default registry;\n')
    files['loaders.js'] = '\n'.join(loaders) + '\n};\n'
    files['LICENSE'] = (ROOT / 'LICENSE').read_text()
    files['README.md'] = (TEMPLATES / 'README.md').read_text()
    manifest = dict(name='@takazudo/zudo-vectors', version='0.0.0-private.0', private=True,
                    description=DESCRIPTION, keywords=KEYWORDS, homepage='https://zudo-vectors.zudolab.dev/',
                    bugs=dict(url='https://github.com/Takazudo/zudo-vectors/issues'),
                    type='module', license='MIT', sideEffects=False,
                    # npm evaluates each entry against the whole tree: over 7,000 literal paths took over a minute.
                    files=['*.js', '*.d.ts', 'styles'], exports=dict(sorted(exports.items())))
    files['package.json'] = json.dumps(manifest, indent=2) + '\n'
    return files


if __name__ == '__main__':
    files = compile_package()
    # Only the local, disposable output tree can be replaced.
    out = ROOT / 'dist'
    if out.exists():
        shutil.rmtree(out)
    for name, text in sorted(files.items()):
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf8', newline='\n')
        path.chmod(0o644)  # npm retains mode bits, including a restrictive caller umask.
    print(len(files), 'package files')
