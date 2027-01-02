"""The package boundary uses only the trusted checkout and reviewed Git blobs."""
import json
import subprocess
from staged import ROOT, CHECKER, git, revision, submission, trusted

FAMILIES = 'fine-line rounded chisel solid duotone folded pixel reverse copper prism'.split()
LEDGER = 'contract/admitted.json'


def admission():
    head = git('rev-parse', 'HEAD').decode().strip()
    if not git('ls-tree', head, '--', LEDGER):
        raise SystemExit('HOLD: 3000 planned, no committed admission ledger')
    if git('status', '--porcelain', '--untracked-files=all', '--', *CHECKER,
           LEDGER, 'contract/staged', 'tools/package', 'tools/generate.py', 'tools/check.py', 'site/search.js'):
        raise SystemExit('HOLD: dirty checker, package inputs, staged art or ledger')
    admitted = trusted(head, LEDGER, 1_000_000)
    if not isinstance(admitted, dict) or len(admitted.get('receipts', [])) != 3000:
        raise SystemExit('HOLD: full independent review receipts required')
    source = revision(admitted['binding']['source'])
    git('merge-base', '--is-ancestor', source, head)
    git('diff', '--exit-code', '--quiet', source, head, '--', 'contract/staged')
    entries, hashes = submission(source, 'full', None)
    binding = dict(source=source, tree=git('rev-parse', source+'^{tree}').decode().strip(),
                   checker=git('log', '-1', '--format=%H', head, '--', *CHECKER).decode().strip(),
                   blobs=hashes)
    return dict(subjects=trusted(head, 'contract/subjects.json', 4_000_000),
                entries=entries, binding=binding, admitted=admitted)


def catalog():
    return [s['id'] for s in trusted('HEAD', 'contract/subjects.json', 4_000_000)]


def package_paths(ids):
    paths = {'README.md', 'LICENSE', 'loaders.js', 'package.json', 'geometry.js',
             'controls.js', 'search.js', 'node-scene.js', 'browser-scene.js'}
    paths.update({'lettering-replay.js', 'lettering-worker.js', 'node-prepare.js', 'browser-prepare.js',
                  'lettering-OFL.txt', 'lettering-NOTICES.txt', 'lettering-PROVENANCE.json'})
    modules = ['metadata', 'validate', 'build', 'svg', 'lettering']
    for family in FAMILIES:
        modules.append(f'styles/{family}/registry')
        for key in ids:
            leaf = f'styles/{family}/vectors/{key}'
            modules.append(leaf)
            paths.add(leaf + '.svg')
    return paths | {path + ext for path in modules for ext in ('.js', '.d.ts')}


if __name__ == '__main__':
    subprocess.run(['node', 'tools/contract/validate.js'], cwd=ROOT,
                   input=json.dumps(admission()).encode(), check=True)
