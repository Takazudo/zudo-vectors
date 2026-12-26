"""Attack the Git intake boundary using a disposable repository only."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import staged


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
