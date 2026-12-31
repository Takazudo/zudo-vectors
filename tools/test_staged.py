"""Attack the Git intake boundary using a disposable repository only."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import staged


class Registration(unittest.TestCase):
    def test_ordered_registration_digests(self):
        # Reproduce the JS pins with a separate encoder and the original key order.
        rows = json.loads((staged.ROOT / 'contract/subjects.json').read_text(encoding='utf8'))
        plan = [[s['id'], s['category'], s['width'], s['height'],
                 list(s['parameters']), s['connections']] for s in rows]

        def digest(value):
            encoded = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()
            return hashlib.sha256(encoded).hexdigest()

        self.assertEqual(digest(rows[:200]),
                         '3cb37018a67870bdda060adac5cb37831480d994f5ef54dc6d3910a42f4127e2')
        self.assertEqual(digest(rows[:300]),
                         '04ff17e8e6475624f7794b614b3c5e0eaa210d1f25729a4113c0e3f0ae6e340a')
        self.assertEqual(digest(plan),
                         'd1216894c420ce2ac4592a2f2949b28b7d50c6a5e6fea93de7a379aaf51e801f')
        self.assertEqual(digest(rows),
                         '1375ea78407d91cb6ca615f87c549060751a401ef86b90f84b81c578105d411c')


class Intake(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        swap = patch.object(staged, 'ROOT', self.root)
        swap.start()
        self.addCleanup(swap.stop)
        staged.git('init', '-q')
        self.base = self.commit()
        self.directory = self.root / 'contract/staged/example'
        self.directory.mkdir(parents=True)
        for i in range(50):
            (self.directory / (chr(97+i//26)+chr(97+i%26)+'.json')).write_text('{}')
        self.path = self.directory / 'aa.json'
        self.source = self.commit()

    def commit(self):
        staged.git('add', '.')
        staged.git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                   'commit', '--allow-empty', '-qm', 'test')
        return staged.git('rev-parse', 'HEAD').decode().strip()

    def read(self, sha):
        return staged.submission(sha, 'V001', self.base)

    def test_scope_limits_and_paths(self):
        self.assertEqual(staged.submission(self.source, 'V100', self.base), self.read(self.source))
        for scope in ('V000', 'V101', 'V60', 'V0100'):
            with self.assertRaisesRegex(ValueError, 'invalid assignment'):
                staged.submission(self.source, scope, self.base)
        with self.assertRaisesRegex(ValueError, 'submission size'):
            staged.submission(self.source, 'full', None)
        bad = self.directory / 'upper.JSON'
        self.path.rename(bad)
        with self.assertRaisesRegex(ValueError, 'invalid submission'):
            self.read(self.commit())
        bad.rename(self.root / 'foreign.json')
        with self.assertRaisesRegex(ValueError, 'foreign path'):
            self.read(self.commit())
        with self.assertRaisesRegex(ValueError, '50 additions'):
            self.read(self.base)

    def test_symlinks_and_transient_replacement(self):
        original = self.read(self.source)
        self.path.unlink()
        self.path.symlink_to('ab.json')
        self.assertEqual(self.read(self.source), original)
        with self.assertRaises(ValueError):
            self.read(self.commit())
        self.directory.rename(self.root/'moved')
        self.directory.symlink_to(self.root/'moved')
        with self.assertRaises(ValueError):
            self.read(str(self.directory))
        with self.assertRaises(ValueError):
            self.read(self.commit())
        self.assertEqual(self.read(self.source), original)
        with patch.object(staged, 'git', side_effect=lambda *args: b'[]' if args[0]=='cat-file' and args[1]=='blob' else git(*args)):
            with self.assertRaisesRegex(ValueError, 'changed'):
                self.read(self.source)

    def test_binding_includes_whitespace_and_parser_rejects_duplicate_keys(self):
        entries, hashes = self.read(self.source)
        self.path.write_text('{}\n')
        changed, new_hashes = self.read(self.commit())
        self.assertEqual(entries, changed)
        self.assertNotEqual(hashes, new_hashes)
        self.path.write_text('{"id":1,"id":2}')
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            self.read(self.commit())
        self.path.write_bytes(b' ' * 512001)
        with self.assertRaisesRegex(ValueError, 'oversize'):
            self.read(self.commit())


git = staged.git
if __name__ == '__main__':
    unittest.main()
