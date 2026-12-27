"""Check the promotion boundary before any package is packed."""
import hashlib
import json
import subprocess
import tarfile
import tempfile
from pathlib import Path

from check import package_paths, catalog
import sys
from package.probes import probes
from generate import ROOT, compile_package, write_package


def digest(data):
    return hashlib.sha256(data).hexdigest()


def pack(out, fixture):
    if fixture:
        probe = probes()
        ids = [s['id'] for s in probe['subjects']]
        write_package(out, compile_package(probe))
    else:
        subprocess.run(['python3', '-B', 'tools/generate.py'], check=True)
        ids = catalog()
    expected = {p.relative_to(out).as_posix(): p.read_bytes() for p in out.rglob('*') if p.is_file()}
    manifest = json.loads(expected['package.json'])
    assert manifest['private'] is True
    allowed = package_paths(ids)
    assert set(expected) == allowed, set(expected) ^ allowed
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['npm', 'pack', '--ignore-scripts', '--silent', '--pack-destination', tmp],
                       cwd=out, check=True)
        archive, = Path(tmp).glob('*.tgz')
        inventory = {}
        with tarfile.open(archive) as tar:
            for entry in tar:
                assert entry.isfile() and entry.mode == 0o644 and entry.name.startswith('package/')
                name = entry.name.removeprefix('package/')
                data = tar.extractfile(entry).read()
                assert name not in inventory and data == expected[name], name
                inventory[name] = dict(bytes=len(data), sha256=digest(data))
        assert set(inventory) == allowed, set(inventory) ^ allowed
        return archive.read_bytes(), inventory


def verify(work, fixture):
    out = work / 'dist'
    archive, files = pack(out, fixture)
    assert (archive, files) == pack(work / 'second' if fixture else out, fixture), 'pack drift'
    evidence = work / 'evidence'
    evidence.mkdir(exist_ok=True)
    (evidence / 'candidate.tgz').write_bytes(archive)
    report = dict(sha256=digest(archive), packed=len(archive), installed=sum(x['bytes'] for x in files.values()))
    print(report, flush=True)
    (evidence / 'pack.json').write_text(json.dumps(dict(**report, files=files), indent=2) + '\n')
    if fixture:
        (work / 'probes.json').write_text(json.dumps(probes()))
        subprocess.run(['node', 'tools/verify.js', str(work)], check=True)


if __name__ == '__main__':
    if sys.argv[1:] == ['--fixture']:
        print('FIXTURE ONLY: two synthetic subjects, zero admissions, release HOLD', flush=True)
        refused = subprocess.run(['node', 'tools/package/project.js'], cwd=ROOT,
                                 input=json.dumps(probes()).encode(), capture_output=True)
        assert refused.returncode and b'Expected 200 subjects' in refused.stderr and not refused.stdout
        with tempfile.TemporaryDirectory() as tmp:
            verify(Path(tmp), True)
    elif len(sys.argv) == 1:
        verify(ROOT, False)
    else:
        raise SystemExit('Expected no arguments or --fixture')
