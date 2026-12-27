"""Offline, zero-history rehearsal. No registry, GitHub or provider writes."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def require(condition, reason):
    if not condition:
        raise SystemExit('HOLD: ' + reason)


def gate():
    require(git('rev-parse', '--is-shallow-repository') == 'false', 'full history required')
    require(not git('status', '--porcelain', '--untracked-files=all'), 'dirty checkout')
    require(not git('tag', '--list'), 'unexpected tag')
    require(not git('log', '-1', '--format=%H', 'HEAD', '--',
                    'contract/releases', 'contract/release-tag-policy.json'),
            'unexpected release history')
    work = json.loads(Path('package.json').read_text())
    require(work['name'] == 'zudo-vectors-workbench' and work['private'] is True,
            'unexpected workbench')
    return dict(decision='HOLD', releases=0, commit=git('rev-parse', 'HEAD'),
                tree=git('rev-parse', 'HEAD^{tree}'))


def rehearse():
    receipt = gate()
    # test_package.py regenerates dist twice and compares archive and member bytes.
    # verify.js installs that archive outside this checkout, including browser tests.
    subprocess.run(['npm', 'run', 'test:package'], check=True,
                   env={**os.environ, 'npm_config_offline': 'true'})
    require(gate() == receipt, 'checkout changed')
    package = json.loads(Path('dist/package.json').read_text())
    require(package['private'] is True and package['name'] == '@takazudo/zudo-vectors'
            and package['version'] == '0.0.0-private.0'
            and package['homepage'] == 'https://zudo-vectors.zudolab.dev/'
            and package['bugs']['url'] == 'https://github.com/Takazudo/zudo-vectors/issues'
            and not {'scripts', 'publishConfig'}.intersection(package), 'package identity')
    evidence = Path('evidence')
    imports = json.loads((evidence / 'imports.json').read_text())
    require(imports['fixture'] is False and imports['checked'] == 2000, 'consumer coverage')
    pack = json.loads((evidence / 'pack.json').read_text())
    digest = hashlib.sha256((evidence / 'candidate.tgz').read_bytes()).hexdigest()
    require(len(pack['files']) == 6046 and digest == pack['sha256'], 'package inventory')
    receipt.update(package=package['name'], version=package['version'], sha256=digest,
                   files=len(pack['files']), imports=imports)
    (evidence / 'rehearsal.json').write_text(json.dumps(receipt, indent=2) + '\n')
    return receipt


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--gate', action='store_true', help='only check repository history')
    if parser.parse_args().gate:
        result = gate()
        if 'GITHUB_OUTPUT' in os.environ:
            with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
                print('decision=HOLD', file=output)
    else:
        result = rehearse()
    print(json.dumps(result))
