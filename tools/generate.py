"""Compile only reviewed cells. The workbench and package have separate roots."""
import json
import shutil
import subprocess

from check import ROOT, FAMILIES, admission

if not __debug__:
    raise SystemExit('Python assertions required')

TOOLS = ROOT / 'tools'
DESCRIPTION = '300 vector IDs, each drawn in ten visual families, as typed data and SVG files.'
KEYWORDS = ['vectors', 'vector-set', 'svg', 'svg-vectors', 'typescript', 'esm', 'tree-shakeable']
TEMPLATES = TOOLS / 'package'


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def declarations(groups):
    text = ''
    for name, values in groups.items():
        text += f'export type {name} = ' + ' | '.join(map(compact, values)) + '\n'
        text += f'export declare function is{name}(value: unknown): value is {name}\n'
    return text + (TEMPLATES / 'types.d.ts').read_text()


def scenes():
    # Share the exact review scene and palette. Omit raster and optical checks.
    source = (TOOLS / 'review/render.js').read_text().split('// A transformed stroke')[0]
    source = source.replace('../contract/geometry.js', './geometry.js')
    replay = 'import { glyphMarkup, validatePlan } from "./lettering-replay.js";\n'
    source = source.replace('import { reviewLettering } from "./lettering/node.js";\n', '')
    source = source.replace('./lettering/replay.js', './lettering-replay.js')
    source = source[:source.index('export function checkText')] + source[source.index('export function scene'):]
    layout = (TOOLS / 'review/layout.js').read_text()
    source = source.replace('import { layout, pinnedFace } from "./layout.js";', layout)
    palette = source[source.index('const darkColors'):source.index('const bare')]
    wrap = source[source.index('const wrap'):source.index('const metrics')]
    scene = source[source.index('export function scene'):]
    outlines = (TEMPLATES / 'outlines.js').read_text()
    source = source.replace('function type(', 'function measure(') + outlines
    browser = ('import {escapeXML} from "./geometry.js";\n' + replay + layout + palette + wrap +
               (TEMPLATES / 'browser-text.js').read_text() + outlines + scene)
    return {'node-scene.js': source, 'browser-scene.js': browser}


def compile_package(probe=None):
    data = admission() if probe is None else probe
    command = ['node', TEMPLATES / 'project.js']
    if probe is not None:
        command.append('fixture')
    lines = subprocess.check_output(command, cwd=ROOT, input=compact(data).encode()).splitlines()
    subjects = json.loads(lines[0])
    cells = {}
    for line in lines[1:]:
        record = json.loads(line)
        leaf = record['leaf']
        cells[leaf['family'], leaf['id']] = (leaf, record['svg'])
    ids = [s['id'] for s in subjects]
    keys = sorted(ids)
    groups = dict(Id=ids, Family=FAMILIES, Drawable=keys)
    files, exports = scenes(), {}
    for name in ('geometry.js', 'controls.js'):
        files[name] = (TOOLS / 'contract' / name).read_text()
    files.update(json.loads(subprocess.check_output(['node', 'tools/review/lettering/build.js'], cwd=ROOT)))
    files['lettering-replay.js'] = (TOOLS / 'review/lettering/replay.js').read_text()
    files['browser-prepare.js'] = (TEMPLATES / 'browser-prepare.js').read_text().replace(
        '../review/lettering/replay.js', './lettering-replay.js')
    files['node-prepare.js'] = """let engine;
export async function shape(r, signal) {
  const {load} = await import('./lettering-worker.js');
  const ready = await (engine ??= load());
  signal?.throwIfAborted();
  return ready(r);
}
"""
    files['search.js'] = (ROOT / 'site/search.js').read_text()

    def module(path, js, types):
        files[path + '.js'] = js
        files[path + '.d.ts'] = types
        exports['./' + path] = {'types': './' + path + '.d.ts', 'import': './' + path + '.js'}

    module('metadata', f'export const subjects = {compact(subjects)};\n'
           f'export const families = {compact(FAMILIES)};\n' + (TEMPLATES / 'metadata.js').read_text(),
           (TEMPLATES / 'metadata.d.ts').read_text())
    module('validate', ''.join(f'export const is{name} = value => {compact(values)}.includes(value);\n'
                               for name, values in groups.items()), declarations(groups))
    module('build', (TEMPLATES / 'build.js').read_text(), (TEMPLATES / 'build.d.ts').read_text())
    module('svg', (TEMPLATES / 'svg.js').read_text()
           .replace('../review/render.js', '#scene').replace('../contract/geometry.js', './geometry.js'), (TEMPLATES / 'svg.d.ts').read_text())
    module('lettering', (TEMPLATES / 'lettering.js').read_text()
           .replace('./node-prepare.js', '#prepare').replace('../review/lettering/replay.js', './lettering-replay.js'),
           (TEMPLATES / 'lettering.d.ts').read_text())
    exports['./lettering-worker.js'] = './lettering-worker.js'
    # Only Node build tools should resolve the graph of all promoted leaves.
    exports['./build'] = {'node': exports['./build']}
    loaders = ['export const loaders = {']
    for family in sorted(FAMILIES):
        loaders.append(f'  "{family}": {{')
        imports, bindings = [], []
        for index, key in enumerate(keys):
            leaf, image = cells[family, key]
            path = f'styles/{family}/vectors/{key}'
            module(path, f'export default {compact(leaf)};\n',
                   'import type {Leaf} from "../../../validate.js";\n'
                   f'declare const vector: Leaf<"{family}","{key}">;\nexport default vector;\n')
            files[path + '.svg'] = image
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
                    dependencies={'@resvg/resvg-js': '2.6.2'},
                    imports={'#prepare': {'node': './node-prepare.js', 'default': './browser-prepare.js'},
                             '#scene': {'node': './node-scene.js', 'default': './browser-scene.js'}},
                    # npm evaluates each entry against the whole tree: over 7,000 literal paths took over a minute.
                    files=['*.js', '*.d.ts', 'styles', 'lettering-*.txt', 'lettering-PROVENANCE.json'], exports=dict(sorted(exports.items())))
    if probe is not None:
        manifest.update(version='0.0.0-fixture.0', description='Synthetic consumer test only')
    files['package.json'] = json.dumps(manifest, indent=2) + '\n'
    return files


def write_package(out, files):
    for name, text in sorted(files.items()):
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf8', newline='\n')
        path.chmod(0o644)  # npm retains mode bits, including a restrictive caller umask.


if __name__ == '__main__':
    files = compile_package()
    out = ROOT / 'dist'
    if out.exists():
        shutil.rmtree(out)
    write_package(out, files)
    print(len(files), 'private package files, release HOLD')
