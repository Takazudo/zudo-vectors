"""Offline intake. Run the trusted checker against an isolated submission tree."""
import argparse
import json
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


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


def read(path, limit):
    if path.is_symlink() or not path.is_file() or path.stat().st_size > limit:
        raise ValueError(f'invalid file {path}')
    return json.loads(path.read_bytes().decode('utf8'), object_pairs_hook=unique,
                      parse_float=finite, parse_int=finite, parse_constant=finite)


def children(path):
    if path.is_symlink() or not path.is_dir():
        raise ValueError(f'invalid directory {path}')
    result = sorted(path.iterdir())
    if not result:
        raise ValueError(f'empty directory {path}')
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('scope', choices=['full'] + [f'V{i:03}' for i in range(1, 41)])
    parser.add_argument('directory', type=Path, help='isolated staged root')
    parser.add_argument("--review", type=Path, help="write optical evidence to a new directory")
    args = parser.parse_args()
    contract = ROOT / 'contract'
    payload = {'subjects': read(contract / 'subjects.json', 4_000_000), 'entries': []}
    if args.scope != 'full':
        payload['assignment'] = args.scope
    else:
        ledger = contract / 'admitted.json'
        if ledger.exists() or ledger.is_symlink():
            payload['admitted'] = read(ledger, 1_000_000)
    size = 0
    for directory in children(args.directory):
        for path in children(directory):
            cell = read(path, 512_000)
            size += path.stat().st_size
            if size > 128_000_000:
                raise ValueError('submission too large')
            payload['entries'].append([path.relative_to(args.directory).as_posix(), cell])
    command = ['node', str(ROOT / 'tools/contract/validate.js')]
    if args.review:
        command = ['node', str(ROOT / 'tools/review/run.js'), 'stdin', str(args.review)]
    subprocess.run(command,
                   input=json.dumps(payload).encode(), check=True)


if __name__ == '__main__':
    main()
