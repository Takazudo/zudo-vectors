"""First-release Actions contract. No arguments runs the offline guard tests."""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import release_spec as spec
from release import digest, parse, require
from rehearse_release import PRIVATE, REPORTS, source
from release_spec import git

NOTES = 'notes/0.1.0.md'
MANIFEST = 'contract/releases/0.1.0.json'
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


def additions(parent, child, paths):
    require(git('show', '-s', '--format=%P', child) == parent, 'wrong or multiple parents')
    require(git('diff', '--no-renames', '--name-status', parent, child).splitlines()
            == ['A\t' + p for p in sorted(paths)], 'unexpected delta')
    for path in paths:
        require(git('ls-tree', child, '--', path).startswith('100644 blob '), 'not a data file')


def refs(base, notes, head):
    topic = 'release/0.1.0-' + notes
    require(git('rev-parse', 'refs/remotes/origin/main') == base
            and git('rev-parse', 'refs/remotes/origin/' + topic) == head, 'unexpected checkout refs')
    remote = git('ls-remote', '--refs', 'https://github.com/Takazudo/zudo-vectors.git',
                 'refs/heads/main', 'refs/heads/' + topic, 'refs/tags/*')
    require(sorted(remote.splitlines()) == sorted([base + '\trefs/heads/main',
                                                 head + '\trefs/heads/' + topic]), 'remote drift or tags')


def check_source():
    args = inputs()
    identity(**args)
    base, notes, head = args['base'], args['notes'], args['head']
    require(source()['commit'] == base == os.environ['GITHUB_SHA'] == os.environ['GITHUB_WORKFLOW_SHA'],
            'main or workflow drift')
    require(not spec.target() and not spec.manifests() and not git('tag', '--list')
            and not git('log', '-1', '--format=%H', 'HEAD', '--', 'contract/release-outcomes'),
            'expected an unconsumed first release')
    refs(base, notes, head)
    require(git('rev-parse', head + '^{tree}') == args['tree'], 'wrong tree')
    additions(base, notes, [NOTES])
    if head != notes:
        additions(notes, head, [INDEX, MANIFEST])
        require(digest(subprocess.check_output(['git', 'show', head + ':' + MANIFEST]))
                == args['manifest'], 'unreviewed manifest')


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
    require(shell['revision'] == '1260' and shell['browserVersion'] == VERSION, 'browser revision')


def shell():
    folder = Path(os.environ['PLAYWRIGHT_BROWSERS_PATH']) / 'chromium_headless_shell-1260'
    binary = folder / 'chrome-headless-shell-linux64/chrome-headless-shell'
    marker = folder / 'INSTALLATION_COMPLETE'
    require(marker.is_file() and not marker.is_symlink() and binary.resolve() == binary
            and binary.is_file() and os.access(binary, os.X_OK), 'missing or substituted headless shell')
    with binary.open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest()


def generated(base, proof):
    for path in (Path(MANIFEST), Path(INDEX), Path(NOTES)):
        require(path.resolve() == path.absolute() and path.stat().st_mode & 0o111 == 0
                and path.is_file(), 'unexpected release file')
    row, = spec.manifests()
    require(row.previous is None and row.version == '0.1.0' and row.candidate == PRIVATE
            and row.manifest['base'] == base
            and row.manifest['policy'] == digest(Path('contract/release-tag-policy.json').read_bytes())
            and Path(INDEX).read_bytes() == spec.changelog([row]), 'release binding')
    for key in ('package', 'version', 'candidate', 'sha256', 'integrity', 'installed', 'packed',
                'exports', 'files', 'inventory'):
        require(row.manifest[key] == proof[key], 'measured package drift')
    return row


def evidence():
    args = inputs()
    identity(**args)
    role = args['role']
    preparing = role == 'prepare'
    expected = sorted(['?? ' + INDEX, '?? ' + MANIFEST]) if preparing else []
    require(sorted(git('status', '--porcelain', '--untracked-files=all').splitlines()) == expected,
            'unexpected workspace changes')
    raw = Path('evidence/rehearsal.json').read_bytes()
    proof = parse(raw)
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
    require(shell() == os.environ['CHECK_SHELL_SHA256'], 'browser changed during verification')
    if not preparing:
        require(spec.target().digest == args['manifest'] == row.digest, 'candidate changed')
    if role in ('reviewer', 'manager'):
        require(digest(raw) == args['rehearsal'], 'independent evidence mismatch')
    refs(args['base'], args['notes'], args['head'])
    print('Verification only. Supplemental strict Chromium raster FAIL 8/18.')
    print(role, args['base'], args['notes'], args['head'], args['tree'])
    print('manifest', row.digest, 'changelog', digest(Path(INDEX).read_bytes()))
    print('rehearsal', digest(raw), 'package', row.sha256, 'inventory', row.manifest['inventory'])


class GuardTests(unittest.TestCase):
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

    def test_only_regular_additions_with_one_parent(self):
        delta = 'A\t' + NOTES
        entry = '100644 blob ' + 'f'*40 + '\t' + NOTES
        with patch(__name__ + '.git', side_effect=['base', delta, entry]):
            additions('base', 'head', [NOTES])
        for replies in (['old'], ['base other'], ['base', delta + '\nA\ttools/check.py'],
                        ['base', 'M\t' + NOTES], ['base', delta, '120000 blob link'],
                        ['base', delta, '100755 blob executable']):
            with patch(__name__ + '.git', side_effect=replies), self.assertRaises(ValueError):
                additions('base', 'head', [NOTES])

    def test_tags_and_moved_refs_freeze_the_run(self):
        lines = 'a\trefs/heads/main\nc\trefs/heads/release/0.1.0-b'
        with patch(__name__ + '.git', side_effect=['a', 'c', lines]):
            refs('a', 'b', 'c')
        for result in (lines + '\nd\trefs/tags/v0.1.0', lines.replace('a\t', 'd\t'), ''):
            with patch(__name__ + '.git', side_effect=['a', 'c', result]), self.assertRaises(ValueError):
                refs('a', 'b', 'c')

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

    def test_canonical_output_and_independent_digest(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            'CHECK_ROLE': 'reviewer', 'CHECK_BASE': 'a'*40, 'CHECK_NOTES': 'b'*40,
            'CHECK_HEAD': 'c'*40, 'CHECK_TREE': 'd'*40, 'CHECK_REHEARSAL': '0'*64, 'CHECK_SHELL_SHA256': '1'*64,
        }):
            self.addCleanup(os.chdir, Path.cwd())
            os.chdir(tmp)
            for name in ('notes', 'contract/releases', 'evidence'):
                Path(name).mkdir(parents=True)
            Path(NOTES).write_text('## English\nFAIL 8/18\n## 日本語\nFAIL 8/18\n')
            policy = Path('contract/release-tag-policy.json')
            policy.write_bytes(b'fixture')
            record = dict(schema=1, base='a'*40, previous=None, package=spec.NAME, version='0.1.0',
                          notes=NOTES, notesSha256=digest(Path(NOTES).read_bytes()), candidate=PRIVATE,
                          policy=digest(policy.read_bytes()), inventory='e'*64, sha256='f'*64,
                          integrity='sha512-' + 'x'*86 + '==', files=6046, exports=4016, packed=1, installed=2)
            Path(MANIFEST).write_bytes(spec.manifest_bytes(record))
            row, = spec.manifests()
            Path(INDEX).write_bytes(spec.changelog([row]))
            os.environ['CHECK_MANIFEST'] = row.digest
            proof = dict(record, commit='c'*40, tree='d'*40, prepared=True, decision='REVIEW',
                         manifest=row.digest, notes=record['notesSha256'], reports={k: 'a'*64 for k in REPORTS})
            raw = spec.manifest_bytes(proof)
            Path('evidence/browser.json').write_bytes(spec.manifest_bytes(dict(chromium=VERSION, node='v24.19.0')))
            pending = dict(proof, commit='b'*40, prepared=False, decision='HOLD', notes=None, manifest=None)
            Path('evidence/rehearsal.json').write_bytes(spec.manifest_bytes(pending))
            changes = '?? ' + INDEX + '\n?? ' + MANIFEST
            with patch.dict(os.environ, CHECK_HEAD='b'*40, CHECK_ROLE='prepare',
                            CHECK_MANIFEST='', CHECK_REHEARSAL=''), \
                    patch(__name__ + '.git', side_effect=[changes, 'b'*40, 'd'*40, changes + '\n?? other']), \
                    patch(__name__ + '.shell', return_value='1'*64), patch(__name__ + '.refs'), patch('builtins.print'):
                evidence()
                with self.assertRaisesRegex(ValueError, 'unexpected workspace changes'):
                    evidence()
            Path('evidence/rehearsal.json').write_bytes(raw)
            with patch(__name__ + '.git', side_effect=['', 'c'*40, 'd'*40]*2), \
                    patch(__name__ + '.shell', return_value='1'*64), patch.object(spec, 'target', return_value=row), \
                    patch(__name__ + '.refs') as remote, patch('builtins.print'):
                with self.assertRaisesRegex(ValueError, 'independent evidence mismatch'):
                    evidence()
                remote.assert_not_called()
                os.environ['CHECK_REHEARSAL'] = digest(raw)
                evidence()
                remote.assert_called_once()
            with self.assertRaises(ValueError):
                generated('0'*40, proof)
            with self.assertRaises(ValueError):
                generated('a'*40, dict(proof, inventory='0'*64))
            Path(INDEX).write_text('unexpected')
            with self.assertRaises(ValueError):
                generated('a'*40, proof)
            Path(MANIFEST).write_bytes(spec.manifest_bytes(record) + b'\n')
            with self.assertRaisesRegex(ValueError, 'canonical manifest'):
                generated('a'*40, proof)

    def test_workflow_is_verification_only(self):
        text = Path(WORKFLOW).read_text()
        for required in ('workflow_dispatch:', "github.ref == 'refs/heads/main'",
                         "github.actor_id == '128233'", "github.run_attempt == '1'",
                         'permissions:\n  contents: read', 'persist-credentials: false',
                         'fetch-depth: 0', 'ubuntu-24.04', 'playwright install chromium --only-shell',
                         'npm test', 'tools/test_vectors_release.py', '--prepare 0.1.0', '--active'):
            self.assertIn(required, text)
        self.assertLess(text.index('test_release_rehearsal.py source'), text.index('git switch'))
        self.assertEqual(len(re.findall(r'uses: [\w/-]+@[a-f0-9]{40}\b', text)), 2)
        for forbidden in ('pull_request', 'workflow_run', 'push:', 'secrets.', 'id-token:',
                          ': write', 'upload-artifact', 'git push', 'git commit', 'npm publish',
                          'vectors_release.py admission', 'workflow_call:', 'environment:'):
            self.assertNotIn(forbidden, text)


if __name__ == '__main__':
    checks = dict(source=check_source, installer=installer, shell=shell, evidence=evidence)
    if len(sys.argv) == 2 and sys.argv[1] in checks:
        result = checks[sys.argv[1]]()
        if result:
            print(result)
    else:
        unittest.main()
