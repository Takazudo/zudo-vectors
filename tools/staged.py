"""Offline intake from immutable Git commits in a trusted checker checkout."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
PREFIX = 'contract/staged/'
SCOPES = ['full'] + [f'V{i:03}' for i in range(1, 101)]
CHECKER = ['tools/contract', 'tools/review', 'tools/staged.py', 'package.json',
           'package-lock.json', 'contract/subjects.json']


def unique(pairs):
    data = {}
    for key, value in pairs:
        if key in data:
            raise ValueError(f'duplicate key {key}')
        data[key] = value
    return data


def finite(token):
    value = float(token)
    if not math.isfinite(value) or (value.is_integer() and abs(value) > 2**53 - 1):
        raise ValueError('non-finite or unsafe number')
    return value


def parse(raw):
    return json.loads(raw.decode('utf8'), object_pairs_hook=unique,
                      parse_float=finite, parse_int=finite, parse_constant=finite)


def git(*args):
    return subprocess.check_output(['git', '--no-replace-objects', *args], cwd=ROOT)


def revision(sha):
    if not re.fullmatch('[0-9a-f]{40}', sha) or git('cat-file', '-t', sha) != b'commit\n':
        raise ValueError('expected a full Git commit SHA')
    return sha


def blobs(commit, path):
    for entry in git('ls-tree', '-rzl', commit, '--', path).split(b'\0'):
        if not entry:
            continue
        meta, name = entry.split(b'\t', 1)
        mode, kind, oid, size = meta.split()
        if mode != b'100644' or kind != b'blob':
            raise ValueError('expected a regular Git file')
        yield name.decode(), oid.decode(), int(size)


def read_blob(oid, size, limit):
    if size > limit:
        raise ValueError('oversize blob')
    raw = git('cat-file', 'blob', oid)
    if len(raw) != size or git_hash(raw) != oid:
        raise ValueError('blob changed')
    return raw


def git_hash(raw):
    return hashlib.sha1(b'blob %d\0' % len(raw) + raw, usedforsecurity=False).hexdigest()


def trusted(commit, path, limit):
    [(name, oid, size)] = blobs(commit, path)
    if name != path:
        raise ValueError('wrong trusted path')
    return parse(read_blob(oid, size, limit))


def submission(source, scope, base):
    if scope not in SCOPES:
        raise ValueError('invalid assignment')
    revision(source)
    entries, hashes = [], {}
    total = 0
    if scope == 'full':
        files = list(blobs(source, PREFIX))
    else:
        revision(base)
        git('merge-base', '--is-ancestor', base, source)
        diff = git('diff-tree', '--no-renames', '--no-commit-id', '-r', '-z',
                   '--name-status', base, source).split(b'\0')[:-1]
        if len(diff) != 100 or any(code != b'A' for code in diff[::2]):
            raise ValueError('expected exactly 50 additions')
        paths = {p.decode() for p in diff[1::2]}
        if any(not p.startswith(PREFIX) for p in paths):
            raise ValueError('foreign path')
        files = [f for f in blobs(source, PREFIX) if f[0] in paths]
    if len(files) != (5000 if scope == 'full' else 50):
        raise ValueError('incorrect submission size')
    for name, oid, size in files:
        relative = name.removeprefix(PREFIX)
        total += size
        if total > 128_000_000 or not re.fullmatch('[a-z0-9-]+/[a-z-]+[.]json', relative):
            raise ValueError('invalid submission')
        raw = read_blob(oid, size, 512_000)
        hashes[relative] = hashlib.sha256(raw).hexdigest()
        entries.append([relative, parse(raw)])
    return entries, hashes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('scope', choices=SCOPES)
    parser.add_argument('source', help='immutable submission commit SHA in this repository')
    parser.add_argument('--base', help='trusted assignment base SHA, defaults to checker HEAD')
    parser.add_argument('--review', type=Path, help='new optical evidence directory')
    args = parser.parse_args()
    head = git('rev-parse', 'HEAD').decode().strip()
    if git('status', '--porcelain', '--untracked-files=all', '--', *CHECKER, 'contract/admitted.json'):
        raise ValueError('dirty trusted checker or ledger')
    base = args.base or head
    entries, hashes = submission(args.source, args.scope, base)
    binding = dict(source=args.source, tree=git('rev-parse', args.source+'^{tree}').decode().strip(),
                   checker=git('log', '-1', '--format=%H', head, '--', *CHECKER).decode().strip(),
                   blobs=hashes)
    payload = dict(subjects=trusted(head, 'contract/subjects.json', 4_000_000),
                   entries=entries, binding=binding)
    if args.scope != 'full':
        payload['assignment'] = args.scope
        binding['base'] = base
    elif git('ls-tree', head, '--', 'contract/admitted.json'):
        payload['admitted'] = trusted(head, 'contract/admitted.json', 1_000_000)
    command = ['node', str(ROOT / 'tools/contract/validate.js')]
    if args.review:
        command = ['node', str(ROOT / 'tools/review/run.js'), 'stdin', str(args.review.resolve())]
    subprocess.run(command, cwd=ROOT, input=json.dumps(payload).encode(), check=True)


if __name__ == '__main__':
    main()
