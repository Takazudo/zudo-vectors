"""Offline package checks. Only --prepare creates review files. No release authority."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
from types import SimpleNamespace

import release_spec as spec
from release import NAME, digest, inventory, parse, require

PRIVATE = 'e14c4bf3e7307ab4479e0b65a5c5f938c721fdedbae7a7f82c7e4f22f9b34dee'
URL = 'git+https://github.com/Takazudo/zudo-vectors.git'
OUT = Path('evidence')
REPORTS = ('pack.json', 'imports.json', 'browser.json')


def source():
    require(spec.git('rev-parse', '--is-shallow-repository') == 'false', 'full history required')
    require(not spec.git('status', '--porcelain', '--untracked-files=all'), 'dirty checkout')
    work = parse(Path('package.json').read_bytes())
    require(work['name'] == 'zudo-vectors-workbench' and work['private'] is True, 'workbench')
    return dict(commit=spec.git('rev-parse', 'HEAD'), tree=spec.git('rev-parse', 'HEAD^{tree}'))


def stable(root, private, release):
    """Only the package identity and README introduction may change."""
    require(digest(private.read_bytes()) == release.candidate, 'private baseline')
    baseline, pkg = inventory(private)
    require(pkg.pop('private') is True and pkg['version'] == '0.0.0-private.0'
            and pkg['name'] == NAME and pkg['sideEffects'] is False
            and pkg['homepage'] == 'https://zudo-vectors.zudolab.dev/'
            and pkg['bugs']['url'] == 'https://github.com/Takazudo/zudo-vectors/issues'
            and not {'scripts', 'publishConfig', 'repository'}.intersection(pkg), 'private identity')
    pkg.update(version=release.version, repository=dict(type='git', url=URL),
               publishConfig=dict(access='public'))
    dist = root / 'dist'
    with tarfile.open(private) as archive:
        for member in archive:
            name = member.name.removeprefix('package/')
            data = archive.extractfile(member).read()
            if name == 'package.json':
                data = (json.dumps(pkg, indent=2) + '\n').encode()
            elif name == 'README.md':
                data = (b'# @takazudo/zudo-vectors\n\n200 subjects in ten families. '
                        b'Before the strip text fix (#151), supplemental strict Chromium raster comparisons recorded FAIL 8/18.\n\n'
                        + data.split(b'\n\n', 2)[2])
            path = dist / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(data)
            path.chmod(0o644)
    subprocess.run(['npm', 'pack', '--offline', '--ignore-scripts', '--silent',
                    '--pack-destination', '..'], cwd=dist, check=True)
    path, = root.glob('*.tgz')
    files, actual = inventory(path)
    require(actual == pkg and len(files) == 6046 and len(pkg['exports']) == 4016
            and files.keys() == baseline.keys()
            and {p for p in files if files[p] != baseline[p]} == {'package.json', 'README.md'},
            'public inventory')
    for name, info in files.items():
        require(info['sha256'] == digest((dist / name).read_bytes()), 'packed file ' + name)
    return path


def measure(path):
    raw = path.read_bytes()
    files, pkg = inventory(path)
    return dict(sha256=digest(raw), packed=len(raw), installed=sum(v['bytes'] for v in files.values()),
                integrity='sha512-' + base64.b64encode(hashlib.sha512(raw).digest()).decode(),
                files=len(files), exports=len(pkg['exports']),
                inventory=digest(json.dumps(files, sort_keys=True).encode()))


def consumer(root, path, version):
    evidence = root / 'evidence'
    evidence.mkdir()
    shutil.copyfile(path, evidence / 'candidate.tgz')
    files, _ = inventory(path)
    (evidence / 'pack.json').write_text(json.dumps(dict(files=files), sort_keys=True))
    for name in ('tools', 'contract'):
        shutil.copytree(name, root / name)
    for name in ('package.json', 'package-lock.json'):
        shutil.copyfile(name, root / name)
    env = {k: v for k, v in os.environ.items() if k in (
        'PATH', 'HOME', 'TMPDIR', 'npm_config_cache', 'PLAYWRIGHT_BROWSERS_PATH', 'LD_LIBRARY_PATH')}
    env.update(VECTORS_PUBLIC_VERSION=version, npm_config_offline='true')
    subprocess.run(['npm', 'ci', '--offline', '--ignore-scripts', '--no-audit'],
                   cwd=root, env=env, check=True)
    subprocess.run(['node', 'tools/verify.js'], cwd=root, env=env, check=True)
    imports = parse((evidence / 'imports.json').read_bytes())
    require(imports == dict(fixture=False, checked=2000, exports=4016), 'public consumer')
    return {n: digest((evidence / n).read_bytes()) for n in REPORTS}


def candidate():
    # A sync PR brings an already accepted manifest into a develop that may have moved on.
    if os.environ.get('GITHUB_EVENT_NAME') == 'pull_request' and os.environ.get('GITHUB_BASE_REF') == 'develop':
        spec.manifests()
        return None
    return spec.target()


def rehearse(version=None):
    state = source()
    target = candidate()
    if target and target.previous == "0.1.1":
        from preclaim_review import local_decision
        local_decision(spec.manifests()[-2], target.version, target.manifest["base"])
    if target and target.previous == "0.1.3":
        from release_013 import local_decision
        local_decision(spec.manifests()[-2], target.version, target.manifest["base"])
    if version:
        spec.core(version)
        require(not target, 'already prepared')
    release = target or SimpleNamespace(version=version or spec.REHEARSAL, candidate=PRIVATE)
    subprocess.run(['python3', '-B', 'tools/test_vectors_release.py'], check=True)
    subprocess.run(['python3', '-B', 'tools/test_preclaim_proposal.py'], check=True)
    subprocess.run(['npm', 'run', 'test:package'], check=True,
                   env={**os.environ, 'npm_config_offline': 'true'})
    private = OUT / 'candidate.tgz'
    require(digest(private.read_bytes()) == PRIVATE == release.candidate, 'admitted package pin')
    require(parse((OUT / 'imports.json').read_bytes()) ==
            dict(fixture=False, checked=2000, exports=4016), 'private consumer')
    with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
        path = stable(Path(a), private, release)
        require(path.read_bytes() == stable(Path(b), private, release).read_bytes(), 'public pack drift')
        report = measure(path)
        if target:
            require(all(target.manifest[k] == v for k, v in report.items()), 'manifest drift')
        reports = consumer(Path(a), path, release.version)
    require(source() == state, 'checkout changed')
    state.update(package=NAME, version=release.version, prepared=bool(target), candidate=PRIVATE,
                 decision='REVIEW' if target else 'HOLD', reports=reports,
                 notes=digest(target.notes.read_bytes()) if target else None,
                 manifest=target.digest if target else None,
                 workflow=digest(Path('.github/workflows/contract.yml').read_bytes()),
                 publisher=digest(Path('.github/workflows/publish-vectors.yml').read_bytes()), **report)
    (OUT / 'rehearsal.json').write_bytes(json.dumps(state, sort_keys=True).encode())
    return state


def prepare(version, consumed=None):
    """After a notes-only commit on a fresh topic branch, prepare two review files."""
    source()
    rows = spec.manifests()
    latest = rows[-1] if rows else None
    spec.core(version)
    if latest:
        require(spec.core(version) > spec.core(latest.version), 'version must increase')
        if latest.candidate == PRIVATE:
            require(consumed == latest.version, 'name the consumed predecessor explicitly')
        else:
            require(not consumed, 'unexpected consumption')
    else:
        require(version == '0.1.0' and not consumed, 'first version')
    base = spec.git('rev-parse', 'origin/main')
    if latest and latest.version == '0.1.1':
        from preclaim_review import local_decision
        local_decision(latest, version, base)
    if latest and latest.version == '0.1.3':
        from release_013 import local_decision
        local_decision(latest, version, base)
    notes = Path('notes') / (version + '.md')
    require(spec.git('show', '-s', '--format=%P', 'HEAD') == base
            and spec.git('diff', '--name-status', base, 'HEAD') == 'A\t' + str(notes),
            'expected one notes-only commit on current origin/main')
    policy = Path('contract/release-tag-policy.json')
    require(policy.is_file() and not policy.is_symlink(), 'missing provider and tag policy')
    path = spec.ROOT / (version + '.json')
    index = Path('CHANGELOG.md')
    require(not path.exists() and not spec.ROOT.is_symlink() and not index.is_symlink(),
            'release path conflict')
    if latest:
        require(index.read_bytes() == spec.changelog(rows), 'unexpected changelog')
    else:
        require(not index.exists(), 'unexpected first changelog')
    proof = rehearse(version)
    row = {k: proof[k] for k in ('package', 'version', 'candidate', 'sha256', 'integrity',
                                  'installed', 'packed', 'exports', 'files', 'inventory')}
    row.update(schema=1, previous=latest.version if latest else None, base=base,
               notes=str(notes), notesSha256=digest(notes.read_bytes()), policy=digest(policy.read_bytes()))
    raw = spec.manifest_bytes(row)
    spec.validate(row, raw, path.name)
    spec.ROOT.mkdir(exist_ok=True)
    with path.open('xb') as output:
        output.write(raw)
    index.write_bytes(spec.changelog(rows + [spec.Release(row, raw)]))
    print('Review only', version, digest(raw), row['sha256'], row['integrity'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--gate', action='store_true')
    mode.add_argument('--active', action='store_true')
    mode.add_argument('--prepare', metavar='VERSION')
    parser.add_argument('--consumed', metavar='PREVIOUS')
    mode.add_argument('--measure', metavar='VERSION')
    args = parser.parse_args()
    require(not args.consumed or args.prepare, '--consumed requires --prepare')
    if args.prepare:
        prepare(args.prepare, args.consumed)
    elif args.gate:
        print(dict(**source(), decision='REVIEW' if spec.target() else 'HOLD'))
    else:
        print(json.dumps(rehearse(args.measure)))
