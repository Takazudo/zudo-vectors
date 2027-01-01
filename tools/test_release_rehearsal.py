"""0.1.1 successor Actions contract. No arguments runs the offline guard tests."""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import release_010 as legacy
import release_spec as spec
from release import digest, parse, require
from rehearse_release import REPORTS, source
from release_spec import git
from vectors_release import canonical

# The frozen 0.1.0 and 0.1.1 manifests predate later collection changes.
HISTORICAL_PRIVATE = 'f213e5b1c5f8dac24856e38fc50519c24162fb64889ce23f5f49025be3748250'
NOTES = 'notes/0.1.1.md'
MANIFEST = 'contract/releases/0.1.1.json'
PRIOR = 'contract/releases/0.1.0.json'
POLICY = 'contract/release-tag-policy.json'
OUTCOME = 'contract/release-outcomes/0.1.0.json'
TAGS = {'v0.1.0': legacy.TAG, 'zudo-vectors-attempt/0.1.0/publish': legacy.MARKER}
SHELL_SHA = 'f97d08df3502f909fdcaec1d608ae12b3e0e9b461aa9414e6335a43aa1c764ad'
FFMPEG_SHA = 'e829f7f8c497178109f4a388247b778a86637bf075d7bba5834c797a9d61a269'
INDEX = 'CHANGELOG.md'
VERSION = '161.0.8219.4'
WORKFLOW = '.github/workflows/release-rehearsal.yml'


def inputs():
    return {k: os.environ['CHECK_' + k.upper()] for k in
            ('role', 'base', 'notes', 'head', 'tree', 'manifest', 'rehearsal')}


def identity(role, base, notes, head, tree, manifest, rehearsal):
    require(role in ('prepare', 'preparer', 'reviewer', 'manager'), 'unknown role')
    require(all(re.fullmatch('[0-9a-f]{40}', s) for s in (base, notes, head, tree)), 'full object IDs')
    require((head == notes) == (role == 'prepare'), 'wrong preparation phase')
    require(manifest == '' if role == 'prepare' else spec.HEX.fullmatch(manifest), 'manifest input')
    require(spec.HEX.fullmatch(rehearsal) if role in ('reviewer', 'manager') else rehearsal == '',
            'rehearsal input')


def delta(parent, child, expected):
    require(git('show', '-s', '--format=%P', child) == parent, 'wrong or multiple parents')
    require(git('diff', '--no-renames', '--name-status', parent, child).splitlines()
            == [expected[p] + '\t' + p for p in sorted(expected)], 'unexpected delta')
    for path in expected:
        require(git('ls-tree', child, '--', path).startswith('100644 blob '), 'not a data file')


def blob(commit, path):
    return subprocess.check_output(['git', 'show', commit + ':' + path])


def refs(base, notes, head):
    topic = 'release/0.1.1-' + notes
    require(git('rev-parse', 'refs/remotes/origin/main') == base
            and git('rev-parse', 'refs/remotes/origin/' + topic) == head, 'unexpected checkout refs')
    tags = [oid + '\trefs/tags/' + name for name, oid in TAGS.items()]
    require(sorted(git('for-each-ref', '--format=%(objectname)%09%(refname)', 'refs/tags').splitlines())
            == sorted(tags), 'unexpected local tags')
    remote = git('ls-remote', '--refs', 'https://github.com/Takazudo/zudo-vectors.git',
                 'refs/heads/main', 'refs/heads/' + topic, 'refs/tags/*')
    require(sorted(remote.splitlines()) == sorted(tags + [base + '\trefs/heads/main',
                                                         head + '\trefs/heads/' + topic]), 'remote drift or tags')


def predecessor(prior):
    require(prior.version == '0.1.0' and prior.previous is None and prior.candidate == HISTORICAL_PRIVATE
            and prior.raw == blob(legacy.SOURCE, PRIOR)
            and prior.manifest['policy'] == digest(Path(POLICY).read_bytes())
            and parse(Path(POLICY).read_bytes())['stageSha256'] == legacy.STAGE, 'predecessor drift')
    for name, oid in TAGS.items():
        # Check the annotated object itself, not just the peeled commit.
        header, message = git('cat-file', 'tag', oid).split('\n\n', 1)
        require(header.splitlines()[:3] == ['object ' + legacy.SOURCE, 'type commit', 'tag ' + name],
                'historical tag identity')
        raw = parse(message)['binding']
        claim = parse(raw)
        require(message == canonical(dict(binding=raw, tagPolicySha256=prior.manifest['policy']))
                and raw == canonical(claim) and digest(raw.encode()) == legacy.BINDING
                and claim['source'] == legacy.SOURCE and claim['run'] == legacy.RUN
                and claim['attempt'] == 1 and claim['manifest'] == prior.digest, 'historical claim')


def history(base, prior):
    predecessor(prior)
    # The only first-parent changes to these paths must be the original
    # release and a later, isolated recovery merge. No delete/re-add or edits.
    changes = git('log', '--first-parent', '--format=%H', base, '--', 'contract/releases',
                  'contract/release-outcomes', 'notes', INDEX).splitlines()
    require(len(changes) == 2 and changes[1] == legacy.SOURCE, 'unexpected release history')
    merge = changes[0]
    parent, decision = git('show', '-s', '--format=%P', merge).split()
    delta(parent, decision, {OUTCOME: 'A'})
    require(git('rev-parse', merge + '^{tree}') == git('rev-parse', decision + '^{tree}'),
            'unexpected recovery merge tree')
    raw = blob(merge, OUTCOME)
    require(raw == blob(base, OUTCOME), 'recovery decision changed')
    legacy.outcome(raw, prior, int(git('show', '-s', '--format=%ct', merge)))


def disclosure(raw):
    # Accept the plain release-note format, not arbitrary Markdown. Mask inline
    # code and simple links without creating new word boundaries. Refuse HTML,
    # fences and ambiguous multiline constructs rather than counting hidden text.
    text = raw.decode()
    require(not re.search(r'<|~~~|``|\\', text), 'unsupported disclosure markup')
    prose = re.sub(r'`[^`\n]+`|!?\[[^\[\]\n]*\]\([^()\n]*\)', '\ufffc', text)
    require(not re.search(r'[`\[\]~]', prose), 'ambiguous disclosure markup')
    headings = re.split(r'^## (.+)$', prose, flags=re.M)
    token = re.compile(r'(?:^|[ \u3000(:（：「])(\*{1,2}|_{1,2}|)FAIL 8/18\1'
                       r'(?=$|[ \u3000)）」。、]|[.,;:!?](?:$| ))')
    require(headings[1::2] == ['English', '日本語']
            and all(any(line and not line[0].isspace() and token.search(line)
                        for line in section.split('\n')) for section in headings[2::2]),
            'bilingual disclosure')


def check_source():
    args = inputs()
    identity(**args)
    base, notes, head = args['base'], args['notes'], args['head']
    require(source()['commit'] == base == os.environ['GITHUB_SHA'] == os.environ['GITHUB_WORKFLOW_SHA'],
            'main or workflow drift')
    refs(base, notes, head)
    prior, = spec.manifests()
    require(not spec.target() and Path(INDEX).read_bytes() == spec.changelog([prior]), 'wrong base')
    history(base, prior)
    require(git('rev-parse', head + '^{tree}') == args['tree'], 'wrong tree')
    delta(base, notes, {NOTES: 'A'})
    disclosure(blob(notes, NOTES))
    if head != notes:
        delta(notes, head, {INDEX: 'M', MANIFEST: 'A'})
        require(digest(blob(head, MANIFEST)) == args['manifest'], 'unreviewed manifest')


def checkout():
    args = inputs()
    identity(**args)
    require(source() == dict(commit=args['head'], tree=args['tree']), 'checkout drift')
    disclosure(Path(NOTES).read_bytes())
    if args['role'] == 'prepare':
        require(not spec.target(), 'already prepared')
    else:
        require(candidate(args['base']).digest == args['manifest'] == spec.target().digest,
                'candidate drift')


def installer():
    root = Path(os.environ['PLAYWRIGHT_BROWSERS_PATH'])
    require(root == root.resolve() and not any(root.iterdir()), 'expected a fresh browser cache')
    overrides = ('CHROMIUM_PATH', 'PLAYWRIGHT_DOWNLOAD_HOST', 'PLAYWRIGHT_CHROMIUM_DOWNLOAD_HOST',
                 'PLAYWRIGHT_HOST_PLATFORM_OVERRIDE', 'PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS',
                 'PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD', 'NODE_TLS_REJECT_UNAUTHORIZED')
    require(not any(k.upper().removeprefix('NPM_CONFIG_').removeprefix('NPM_PACKAGE_CONFIG_')
                    in overrides for k in os.environ), 'unexpected browser override')
    locked = parse(Path('package-lock.json').read_bytes())['packages']
    for name in ('playwright', 'playwright-core'):
        package = 'node_modules/' + name
        pin = locked[package]
        require(pin['version'] == parse(Path(package, 'package.json').read_bytes())['version'] == '1.66.1'
                and pin['resolved'] == f'https://registry.npmjs.org/{name}/-/{name}-1.66.1.tgz'
                and pin['integrity'].startswith('sha512-'), 'Playwright lock')
    raw = Path('node_modules/playwright-core/browsers.json').read_bytes()
    require(digest(raw) == 'd70d76f8d6962534df5511563dc88340e0e88d47482d525e2dbee2430f9a403a',
            'Playwright browser metadata drift')
    rows = parse(raw)['browsers']
    shell, = [r for r in rows if r['name'] == 'chromium-headless-shell']
    media, = [r for r in rows if r['name'] == 'ffmpeg']
    require(shell['revision'] == '1260' and shell['browserVersion'] == VERSION
            and media['revision'] == '1013', 'browser revision')


def executable(directory, name, expected):
    folder = Path(os.environ['PLAYWRIGHT_BROWSERS_PATH']) / directory
    binary = folder / name
    marker = folder / 'INSTALLATION_COMPLETE'
    require(marker.is_file() and not marker.is_symlink() and binary.resolve() == binary
            and binary.is_file() and os.access(binary, os.X_OK), 'missing or substituted executable')
    with binary.open('rb') as handle:
        require(hashlib.file_digest(handle, 'sha256').hexdigest() == expected, 'executable digest')


def shell():
    executable('chromium_headless_shell-1260', 'chrome-headless-shell-linux64/chrome-headless-shell', SHELL_SHA)
    executable('ffmpeg-1013', 'ffmpeg-linux', FFMPEG_SHA)
    return SHELL_SHA


def candidate(base):
    for name in (PRIOR, POLICY, MANIFEST, INDEX, NOTES):
        path = Path(name)
        require(path.resolve() == path.absolute() and path.stat().st_mode & 0o111 == 0
                and path.is_file(), 'unexpected release file')
    prior, row = spec.manifests()
    predecessor(prior)
    disclosure(Path(NOTES).read_bytes())
    require(row.previous == '0.1.0' and row.version == '0.1.1' and row.candidate == HISTORICAL_PRIVATE
            and row.manifest['base'] == base and row.manifest['policy'] == prior.manifest['policy']
            and Path(INDEX).read_bytes() == spec.changelog([prior, row]), 'release binding')
    return row


def changes(preparing):
    # Preserve the leading space in " M": staged or replaced files are forbidden.
    status = subprocess.check_output(['git', 'status', '--porcelain=v1', '-z', '--untracked-files=all'])
    expected = (' M ' + INDEX + '\0?? ' + MANIFEST + '\0').encode() if preparing else b''
    require(status == expected, 'unexpected workspace changes')


def generated(base, proof):
    row = candidate(base)
    for key in ('package', 'version', 'candidate', 'sha256', 'integrity', 'installed', 'packed',
                'exports', 'files', 'inventory'):
        require(type(proof[key]) is type(row.manifest[key]) and row.manifest[key] == proof[key],
                'measured package drift')
    return row


def evidence():
    args = inputs()
    identity(**args)
    role = args['role']
    preparing = role == 'prepare'
    changes(preparing)
    raw = Path('evidence/rehearsal.json').read_bytes()
    proof = parse(raw)
    require(proof['workflow'] == digest(Path('.github/workflows/contract.yml').read_bytes())
            and proof['publisher'] == digest(Path('.github/workflows/publish-vectors.yml').read_bytes()),
            'workflow proof drift')
    row = generated(args['base'], proof)
    require(git('rev-parse', 'HEAD') == proof['commit'] == args['head']
            and git('rev-parse', 'HEAD^{tree}') == proof['tree'] == args['tree'], 'proof identity')
    require(proof['prepared'] is (not preparing)
            and proof['decision'] == ('HOLD' if preparing else 'REVIEW')
            and proof['manifest'] == (None if preparing else row.digest)
            and proof['notes'] == (None if preparing else row.manifest['notesSha256']), 'wrong proof phase')
    require(set(proof['reports']) == set(REPORTS)
            and all(spec.HEX.fullmatch(v) for v in proof['reports'].values()), 'consumer reports')
    browser = parse(Path('evidence/browser.json').read_bytes())
    require(browser['chromium'] == VERSION and browser['node'] == 'v24.19.0', 'consumer runtime')
    require(shell() == os.environ['CHECK_SHELL_SHA256'] == SHELL_SHA, 'browser changed during verification')
    if not preparing:
        require(spec.target().digest == args['manifest'] == row.digest, 'candidate changed')
    if role in ('reviewer', 'manager'):
        require(digest(raw) == args['rehearsal'], 'independent evidence mismatch')
    refs(args['base'], args['notes'], args['head'])
    print('Verification only. Supplemental strict Chromium raster FAIL 8/18.')
    print(role, os.environ['GITHUB_RUN_ID'], args['base'], args['notes'], args['head'], args['tree'])
    print('manifest', row.digest, 'changelog', digest(Path(INDEX).read_bytes()))
    print('files', row.files, 'exports', row.exports, 'packed', row.packed, 'installed', row.installed)
    print('integrity', row.integrity, 'notes', row.manifest['notesSha256'])
    print('rehearsal', digest(raw), 'package', row.sha256, 'inventory', row.manifest['inventory'])


class GuardTests(unittest.TestCase):
    DATED = '6eec6326471d76a69b022d8b7f7f68d037bf8cd42ad8c584465aee88969685db'

    def test_dated_pin_cannot_replace_predecessor(self):
        prior = spec.manifests()[0]
        prior.candidate = self.DATED
        with self.assertRaisesRegex(ValueError, 'predecessor drift'):
            predecessor(prior)

    def test_dated_pin_cannot_replace_successor(self):
        prior, row = spec.manifests()[:2]
        row.candidate = self.DATED
        with patch(__name__ + '.predecessor'), patch.object(spec, 'manifests', return_value=[prior, row]), \
                patch.object(spec, 'changelog', return_value=Path(INDEX).read_bytes()), \
                self.assertRaisesRegex(ValueError, 'release binding'):
            candidate(row.manifest['base'])

    def test_role_and_object_binding(self):
        args = dict(role='preparer', base='a'*40, notes='b'*40, head='c'*40,
                    tree='d'*40, manifest='e'*64, rehearsal='')
        identity(**args)
        identity(**dict(args, role='prepare', head=args['notes'], manifest=''))
        for role in ('manager', 'reviewer'):
            identity(**dict(args, role=role, rehearsal='f'*64))
        for change in (dict(role='prepare'), dict(role='manager'), dict(role='reviewer'),
                       dict(role='publish'), dict(manifest=''), dict(rehearsal='f'*64),
                       dict(head=args['notes']), dict(base='main'), dict(tree='0'*39),
                       dict(notes='--help'), dict(head='a'*40 + '\n')):
            with self.subTest(change=change), self.assertRaises(ValueError):
                identity(**dict(args, **change))

    def test_only_reviewed_deltas(self):
        for paths in ({NOTES: 'A'}, {INDEX: 'M', MANIFEST: 'A'}, {OUTCOME: 'A'}):
            diff = '\n'.join(paths[p] + '\t' + p for p in sorted(paths))
            entries = ['100644 blob ' + 'f'*40 + '\t' + p for p in sorted(paths)]
            correct = ['base', diff, *entries]
            with patch(__name__ + '.git', side_effect=correct):
                delta('base', 'head', paths)
            for replies in (['old'], ['base other'], ['base', diff + '\nA\ttools/check.py'],
                            ['base', 'D' + diff[1:]], ['base', diff, '120000 blob link'],
                            ['base', diff, '100755 blob executable'], ['base', 'A' + diff[1:]]):
                if replies == ['base', diff]:
                    continue
                with patch(__name__ + '.git', side_effect=replies), self.assertRaises(ValueError):
                    delta('base', 'head', paths)

    def test_tags_and_moved_refs_freeze_the_run(self):
        tags = '\n'.join(oid + '\trefs/tags/' + name for name, oid in TAGS.items())
        remote = 'a\trefs/heads/main\nc\trefs/heads/release/0.1.1-b\n' + tags
        with patch(__name__ + '.git', side_effect=['a', 'c', tags, remote]):
            refs('a', 'b', 'c')
        for i, value in enumerate(('a', 'c', tags, remote)):
            for bad in ('', value + '\nd\trefs/tags/other', value.splitlines()[0],
                        value.replace(legacy.MARKER, legacy.SOURCE), value.replace(legacy.TAG, legacy.MARKER),
                        value.replace('a\t', 'd\t').replace('c\t', 'd\t')):
                if bad == value:
                    continue
                replies = ['a', 'c', tags, remote]
                replies[i] = bad
                with patch(__name__ + '.git', side_effect=replies), self.assertRaises(ValueError):
                    refs('a', 'b', 'c')

    def test_historical_tags_and_binding(self):
        prior = spec.manifests()[0]
        claim = canonical(dict(source=legacy.SOURCE, run=legacy.RUN, attempt=1, manifest=prior.digest))
        body = canonical(dict(binding=claim, tagPolicySha256=prior.manifest['policy']))
        records = ['object ' + legacy.SOURCE + '\ntype commit\ntag ' + name + '\n\n' + body
                   for name in TAGS]
        with patch(__name__ + '.blob', return_value=prior.raw) as original, \
                patch.object(legacy, 'BINDING', digest(claim.encode())):
            with patch(__name__ + '.git', side_effect=records):
                predecessor(prior)
            for i, row in enumerate(records):
                for old in ('type commit', legacy.SOURCE, prior.digest, prior.manifest['policy'],
                            'tag ', str(legacy.RUN)):
                    values = records.copy()
                    values[i] = row.replace(old, 'wrong')
                    with patch(__name__ + '.git', side_effect=values), self.assertRaises(ValueError):
                        predecessor(prior)
            original.return_value += b'\n'
            with self.assertRaises(ValueError):
                predecessor(prior)

    def test_exact_recovery_history(self):
        prior = spec.manifests()[0]
        pending = dict(status='ONLY_IDENTIFIED_RESERVATION', package=spec.NAME, version='0.0.1',
                       sha1='8c8ec9341d83c4bfa27783a28aecb73baced44d7', stagedAt='2026-12-27T10:40Z',
                       ownerInspectedAt='2026-12-31T19:22:00Z', otherPending=0)
        record = dict(source=legacy.SOURCE, marker=legacy.MARKER, manifest=prior.digest,
                      receipt=legacy.BINDING, run=legacy.RUN, outcome='CONSUMED_WITHOUT_UPLOAD',
                      version='0.1.0', draft=legacy.DRAFT, revision=legacy.REVISION, pendingSubmission=pending)
        raw = (canonical(record) + '\n').encode()
        reads = ['merge\n' + legacy.SOURCE, 'main decision', 'main', 'A\t' + OUTCOME,
                 '100644 blob file', 'tree', 'tree', '1798750962']

        def replay(answers, initial=raw, current=raw):
            with patch(__name__ + '.predecessor'), patch(__name__ + '.git', side_effect=answers), \
                    patch(__name__ + '.blob', side_effect=[initial, current]):
                history('base', prior)

        replay(reads)
        for index, wrong in enumerate((['', legacy.SOURCE, 'new\n' + reads[0], 'merge\nforeign'],
                                       ['main', 'main decision other'], ['wrong', 'main other'],
                                       ['M\t' + OUTCOME, reads[3] + '\nA\tother'], ['120000 blob link'],
                                       ['different'], ['different'], ['1'])):
            for value in wrong:
                values = reads.copy()
                values[index] = value
                with self.assertRaises(ValueError):
                    replay(values)
        bad = [raw.strip(), raw + b'\n', spec.manifest_bytes(record), b'{}', raw.replace(b'{', b'{"x":1,')]
        for invalid in ('NONE', dict(pending, otherPending=1), dict(pending, otherPending=False),
                        dict(pending, unknown=True), dict(pending, ownerInspectedAt='2026-12-31T19:21:16Z')):
            bad.append((canonical(dict(record, pendingSubmission=invalid)) + '\n').encode())
        for key in pending:
            missing = pending.copy()
            missing.pop(key)
            for invalid in (missing, dict(pending, **{key: 'wrong'})):
                bad.append((canonical(dict(record, pendingSubmission=invalid)) + '\n').encode())
        for key in record:
            changed = record.copy()
            changed.pop(key)
            bad += [(canonical(item) + '\n').encode() for item in (changed, dict(record, **{key: 'wrong'}))]
        for value in bad:
            for pair in ((raw, value), (value, raw), (value, value)):
                with self.assertRaises(ValueError):
                    replay(reads, *pair)

    def test_disclosure_in_both_languages(self):
        notes = '## English\nFAIL 8/18\n## 日本語\nFAIL 8/18\n'
        disclosure(notes.encode())
        for bad in (notes[:20], notes.replace('FAIL', 'PASS', 1), notes[:-6],
                    notes.replace('日本語', 'English'), notes + '## English\n'):
            with self.assertRaises(ValueError):
                disclosure(bad.encode())

    def test_visible_disclosure_boundaries(self):
        disclosure(Path('notes/0.1.0.md').read_bytes())
        for sample in ('FAIL 8/18', 'Result: **FAIL 8/18**.', '結果（*FAIL 8/18*）。',
                       '判定は __FAIL 8/18__ です。', 'Still _FAIL 8/18_, unchanged.'):
            disclosure(f'## English\n{sample}\n## 日本語\n{sample}\n'.encode())
        for bad in ('FAIL 8/180', 'FAIL 8/18.0', 'FAIL 8/18/19', 'FAIL 08/18', 'FAIL 8/18x',
                    'NOFAIL 8/18', 'NO**FAIL 8/18**', '**FAIL 8/18**0', 'FAIL 8/18０',
                    'FAIL 8/18_foo', 'FAIL 8/18**', '**FAIL 8/18*', 'FAIL 8/18\u200b0',
                    '<!-- FAIL 8/18 -->', '<!--\n**FAIL 8/18**\n-->', '<span hidden>FAIL 8/18</span>',
                    '`FAIL 8/18`', '```\nFAIL 8/18\n```', '~~~\nFAIL 8/18\n~~~',
                    '    FAIL 8/18', '~~FAIL 8/18~~', '![result FAIL 8/18](img)',
                    '[link](url "result FAIL 8/18 here")', '[ref]: url\n  "FAIL 8/18"'):
            for en, ja in ((bad, 'FAIL 8/18'), ('FAIL 8/18', bad)):
                with self.subTest(en=en, ja=ja), self.assertRaises(ValueError):
                    disclosure(f'## English\n{en}\n## 日本語\n{ja}\n'.encode())

    def test_source_identity_and_topic(self):
        base, notes, head, tree = (c*40 for c in 'abcd')
        data = b'## English\nFAIL 8/18\n## ' + '日本語\nFAIL 8/18\n'.encode()
        args = dict(role='preparer', base=base, notes=notes, head=head, tree=tree,
                    manifest=digest(b'reviewed'), rehearsal='')
        prior = spec.manifests()[0]
        with patch.object(spec, 'target', return_value=None), patch.object(spec, 'manifests', return_value=[prior]), \
                patch.object(Path, 'read_bytes', return_value=spec.changelog([prior])), \
                patch.dict(os.environ, GITHUB_SHA=base, GITHUB_WORKFLOW_SHA=base), \
                patch(__name__ + '.source', return_value=dict(commit=base)), \
                patch(__name__ + '.refs'), patch(__name__ + '.history') as past, \
                patch(__name__ + '.git', return_value=tree), patch(__name__ + '.delta') as change, \
                patch(__name__ + '.blob', side_effect=lambda _, p: data if p == NOTES else b'reviewed'), \
                patch(__name__ + '.inputs', return_value=args) as values:
            check_source()
            past.assert_called_once()
            change.assert_called_with(notes, head, {INDEX: 'M', MANIFEST: 'A'})
            for bad in (dict(tree='0'*40), dict(manifest='f'*64), dict(base='0'*40)):
                values.return_value = dict(args, **bad)
                with self.assertRaises(ValueError):
                    check_source()
            values.return_value = dict(args, role='prepare', head=notes, manifest='')
            check_source()
            change.assert_called_with(base, notes, {NOTES: 'A'})
            with patch.dict(os.environ, GITHUB_WORKFLOW_SHA='f'*40), self.assertRaises(ValueError):
                check_source()

    def test_unstaged_changelog_and_new_manifest_only(self):
        status = (' M ' + INDEX + '\0?? ' + MANIFEST + '\0').encode()
        with patch('subprocess.check_output') as get:
            for raw in (status, b'', status[1:], b'M ' + status[2:], status + b'?? extra\0',
                        status.replace(b'??', b'A '), status.replace(b'1.1', b'1.0')):
                get.return_value = raw
                for preparing in (False, True):
                    if raw == (status if preparing else b''):
                        changes(preparing)
                    else:
                        with self.assertRaises(ValueError):
                            changes(preparing)

    def test_shell_rejects_overrides_missing_marker_and_links(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, PLAYWRIGHT_BROWSERS_PATH=tmp):
            with patch.dict(os.environ, npm_config_playwright_download_host='other'), self.assertRaises(ValueError):
                installer()
            folder = Path(tmp) / 'chromium_headless_shell-1260'
            binary = folder / 'chrome-headless-shell-linux64/chrome-headless-shell'
            binary.parent.mkdir(parents=True)
            binary.symlink_to(folder / 'missing')
            with self.assertRaises(ValueError):
                shell()
            (folder / 'INSTALLATION_COMPLETE').touch()
            with self.assertRaises(ValueError):
                shell()

    def test_exact_executable_bytes(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, PLAYWRIGHT_BROWSERS_PATH=tmp), \
                patch(__name__ + '.SHELL_SHA', digest(b'shell')), patch(__name__ + '.FFMPEG_SHA', digest(b'ffmpeg')):
            shell_path = Path(tmp, 'chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell')
            media = Path(tmp, 'ffmpeg-1013/ffmpeg-linux')
            for path, value in ((media, b'ffmpeg'), (shell_path, b'shell')):
                path.parent.mkdir(parents=True)
                Path(tmp, path.relative_to(tmp).parts[0], 'INSTALLATION_COMPLETE').touch()
                path.write_bytes(value)
                path.chmod(0o755)
            self.assertEqual(shell(), digest(b'shell'))
            for path in (media, shell_path):
                data = path.read_bytes()
                path.write_bytes(b'changed')
                with self.assertRaisesRegex(ValueError, 'executable digest'):
                    shell()
                path.write_bytes(data)

    def test_canonical_output_and_independent_digest(self):
        prior = spec.manifests()[0]
        originals = {p: Path(p).read_bytes() for p in (PRIOR, POLICY, str(prior.notes))}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            'CHECK_ROLE': 'reviewer', 'CHECK_BASE': 'a'*40, 'CHECK_NOTES': 'b'*40,
            'CHECK_HEAD': 'c'*40, 'CHECK_TREE': 'd'*40, 'CHECK_REHEARSAL': '0'*64,
            'CHECK_SHELL_SHA256': SHELL_SHA, 'GITHUB_RUN_ID': '10',
        }), patch(__name__ + '.predecessor'), patch(__name__ + '.changes'), \
                patch(__name__ + '.shell', return_value=SHELL_SHA), patch('builtins.print'):
            self.addCleanup(os.chdir, Path.cwd())
            os.chdir(tmp)
            for name in ('notes', 'contract/releases', 'evidence', '.github/workflows'):
                Path(name).mkdir(parents=True)
            for name, raw in originals.items():
                Path(name).write_bytes(raw)
            Path(NOTES).write_text('## English\nFAIL 8/18\n## 日本語\nFAIL 8/18\n')
            record = dict(prior.manifest, base='a'*40, previous='0.1.0', version='0.1.1',
                          notes=NOTES, notesSha256=digest(Path(NOTES).read_bytes()), inventory='e'*64,
                          sha256='f'*64, integrity='sha512-' + 'x'*86 + '==', packed=1, installed=2)
            Path(MANIFEST).write_bytes(spec.manifest_bytes(record))
            rows = spec.manifests()
            row = rows[1]
            Path(INDEX).write_bytes(spec.changelog(rows))
            os.environ['CHECK_MANIFEST'] = row.digest
            Path('.github/workflows/contract.yml').write_bytes(b'contract')
            Path('.github/workflows/publish-vectors.yml').write_bytes(b'publisher')
            proof = dict(record, workflow=digest(b'contract'), publisher=digest(b'publisher'),
                         commit='c'*40, tree='d'*40, prepared=True, decision='REVIEW',
                         manifest=row.digest, notes=record['notesSha256'], reports={k: 'a'*64 for k in REPORTS})
            raw = spec.manifest_bytes(proof)
            Path('evidence/browser.json').write_bytes(spec.manifest_bytes(dict(chromium=VERSION, node='v24.19.0')))
            pending = dict(proof, commit='b'*40, prepared=False, decision='HOLD', notes=None, manifest=None)
            report = Path('evidence/rehearsal.json')
            report.write_bytes(spec.manifest_bytes(pending))
            with patch.dict(os.environ, CHECK_HEAD='b'*40, CHECK_ROLE='prepare',
                            CHECK_MANIFEST='', CHECK_REHEARSAL=''), \
                    patch(__name__ + '.git', side_effect=['b'*40, 'd'*40]), patch(__name__ + '.refs'):
                evidence()
            report.write_bytes(raw)
            with patch(__name__ + '.git', side_effect=['c'*40, 'd'*40]*10), \
                    patch.object(spec, 'target', return_value=row), patch(__name__ + '.refs') as remote, \
                    patch(__name__ + '.source', return_value=dict(commit='c'*40, tree='d'*40)):
                checkout()
                with self.assertRaisesRegex(ValueError, 'independent evidence mismatch'):
                    evidence()
                remote.assert_not_called()
                for role in ('preparer', 'reviewer', 'manager'):
                    with patch.dict(os.environ, CHECK_ROLE=role,
                                    CHECK_REHEARSAL='' if role == 'preparer' else digest(raw)):
                        evidence()
                self.assertEqual(remote.call_count, 3)
                for bad in (dict(tree='0'*40), dict(notes=None), dict(prepared=False),
                            dict(decision='HOLD'), dict(manifest=None), dict(reports={})):
                    report.write_bytes(spec.manifest_bytes(dict(proof, **bad)))
                    with self.assertRaisesRegex(ValueError, 'proof|consumer'):
                        evidence()
            for key in ('package', 'version', 'candidate', 'sha256', 'integrity', 'installed', 'packed',
                        'exports', 'files', 'inventory'):
                with self.assertRaisesRegex(ValueError, 'measured package drift'):
                    generated('a'*40, dict(proof, **{key: None}))
            with self.assertRaisesRegex(ValueError, 'measured package drift'):
                generated('a'*40, dict(proof, packed=True))
            for bad in (dict(previous=None), dict(policy='b'*64), dict(base='0'*40),
                        dict(candidate='0'*64), dict(notesSha256='0'*64)):
                Path(MANIFEST).write_bytes(spec.manifest_bytes(dict(record, **bad)))
                with self.assertRaises(ValueError):
                    generated('a'*40, proof)
            Path(MANIFEST).write_bytes(row.raw)
            Path(INDEX).write_bytes(spec.changelog(rows[::-1]))
            with self.assertRaises(ValueError):
                generated('a'*40, proof)
            Path(MANIFEST).write_bytes(row.raw + b'\n')
            with self.assertRaisesRegex(ValueError, 'canonical manifest'):
                generated('a'*40, proof)

    def check_workflow(self, text):
        required = ('workflow_dispatch:', "github.ref == 'refs/heads/main'",
                    "github.repository == 'Takazudo/zudo-vectors'", 'github.event.repository.id == 1512335506',
                    "github.actor == 'Takazudo'", "github.triggering_actor == 'Takazudo'",
                    "github.actor_id == '128233'", "github.run_attempt == '1'", 'github.sha == inputs.base',
                    'permissions:\n  contents: read', 'persist-credentials: false', 'fetch-depth: 0',
                    'ubuntu-24.04', 'playwright install chromium --only-shell', 'cache: false',
                    'npm test', 'tools/test_vectors_release.py', '--prepare 0.1.1 --consumed 0.1.0',
                    '--active', 'fonts-noto-cjk fonts-noto-core', 'npm_config_offline: "true"',
                    'v24.19.0', '11.9.0', 'Python 3.12.14', 'test_release_rehearsal.py evidence')
        forbidden = ('pull_request', 'workflow_run', 'push:', 'secrets.', 'id-token:', 'OIDC',
                     ': write', 'upload-artifact', 'git push', 'git commit', 'npm publish', 'GH_TOKEN',
                     'vectors_release.py admission', 'workflow_call:', 'environment:', 'GITHUB_TOKEN',
                     'deploy.js', 'actions/cache', 'continue-on-error', 'repository_dispatch:')
        for part in required:
            self.assertIn(part, text)
        for part in forbidden:
            self.assertNotIn(part, text)
        self.assertLess(text.index('test_release_rehearsal.py source'), text.index('git switch'))
        self.assertLess(text.index('test_release_rehearsal.py checkout'), text.index('npm ci'))
        self.assertEqual(len(re.findall(r'uses: [\w/-]+@[a-f0-9]{40}\b', text)), 2)
        # Cover additional commands, triggers and alternate YAML spellings too.
        self.assertEqual(digest(text.encode()), 'e1a4d9ebdc461401d7941b68d25933bd7a2bb003afd5520ed72b21e15a8c5336')

    def test_workflow_is_verification_only(self):
        text = Path(WORKFLOW).read_text()
        self.check_workflow(text)
        for old, bad in (('workflow_dispatch:', 'push:'), ('contents: read', 'contents: write'),
                         ('contents: read', 'id-token: write'), ('persist-credentials: false', 'persist-credentials: true'),
                         ('refs/heads/main', 'refs/heads/dev'), ("run_attempt == '1'", "run_attempt != '1'"),
                         ('github.actor_id', 'github.run_id'), ('--consumed 0.1.0', ''),
                         ('npm test', 'npm publish'), ('npm test', 'echo secrets.TOKEN'),
                         ('npm test', 'git push'), ('npm test', 'node site/deploy.js'),
                         ('actions/checkout', 'actions/upload-artifact')):
            with self.subTest(bad=bad), self.assertRaises(AssertionError):
                self.check_workflow(text.replace(old, bad))


if __name__ == '__main__':
    checks = dict(source=check_source, checkout=checkout, installer=installer, shell=shell, evidence=evidence)
    if len(sys.argv) == 2 and sys.argv[1] in checks:
        result = checks[sys.argv[1]]()
        if result:
            print(result)
    else:
        unittest.main()
