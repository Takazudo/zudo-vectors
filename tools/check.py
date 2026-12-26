"""Cheap, offline checks. Run from any directory with Python 3.10+."""

import json
from pathlib import Path

from art import validate

ROOT = Path(__file__).resolve().parents[1]
CONTRACT = ROOT / 'contract'
FAMILIES = 'fine-line rounded chisel solid duotone folded pixel reverse copper prism'.split()


def unique(pairs):
    result = {}
    for key, value in pairs:
        assert key not in result, f'duplicate key {key}'
        result[key] = value
    return result


def read_json(source):
    return json.loads(source, object_pairs_hook=unique)


def catalog():
    raise SystemExit('HOLD: vector contract and subject catalog pending (#3, #7)')


def package_paths():
    """Every path the package may ship, computed without the generator."""
    paths = {'README.md', 'LICENSE', 'loaders.js', 'package.json'}
    modules = ['metadata', 'validate', 'build', 'svg']
    for family in FAMILIES:
        modules.append(f'styles/{family}/registry')
        for key in catalog():
            leaf = f'styles/{family}/vectors/{key}'
            modules.append(leaf)
            paths.add(leaf + '.svg')
    return paths | {path + ext for path in modules for ext in ('.js', '.d.ts')}


def luminance(color):
    assert re.fullmatch('#[a-fA-F0-9]{6}', color)
    channels = [v / 255 for v in bytes.fromhex(color[1:])]
    linear = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in channels]
    return sum(a * b for a, b in zip(linear, (.2126, .7152, .0722)))


def contrast(a, b):
    low, high = sorted(map(luminance, (a, b)))
    return (high + .05) / (low + .05)


def spot_color(proposal, surface, ink):
    return proposal if contrast(proposal, surface) >= 3 else ink


def composite(color, surface, alpha):
    values = zip(bytes.fromhex(color[1:]), bytes.fromhex(surface[1:]))
    return '#' + bytes(round(c * alpha + s * (1 - alpha)) for c, s in values).hex()


def design():
    raise SystemExit('HOLD: vector family rules pending (#6)')


def reject_bad_inputs():
    path = {'kind': 'path', 'd': [['M', 1, 1], ['L', 4, 4]], 'fill': 'ink', 'fill-rule': 'evenodd'}
    attacks = [
        {'kind': 'script'}, {'kind': 'foreignObject'}, {'kind': 'animate'},
        {'href': 'x'}, {'onload': 'x'}, {'style': 'x'}, {'fill': 'url(#x)'},
        {'opacity': True}, {'opacity': float('nan')}, {'fill': 'spot'},
        {'d': 'M0 0'}, {'d': [['M', 1]]}, {'d': [['M', 0, 0], ['L', 0, 100]]},
        {'d': [['M', 0, 0], ['A', 3, 4, 0, 2, 1, 5, 6]]},
        {'kind': 'g', 'children': [path], 'transform': [['scale', 100]]},
        {'kind': 'g', 'children': [dict(path, onclick='x')]},
    ]
    for mutation in attacks:
        node = mutation if 'children' in mutation else path | mutation
        try:
            validate([node], 'solid')
        except (AssertionError, KeyError, TypeError, ValueError, IndexError):
            continue
        raise AssertionError(f'unexpectedly allowed {mutation}')
    print(len(attacks), 'invalid vectors rejected')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run without Python optimization so assertions are active')
    reject_bad_inputs()
    rows = catalog()
    config = design()
    print(len(rows), 'bilingual subjects,', len(FAMILIES), 'families')
