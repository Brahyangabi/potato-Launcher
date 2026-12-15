#!/usr/bin/env python3
import importlib.util
import io
import sqlite3
from contextlib import closing
from pathlib import Path
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('slot', Path(__file__).with_name('cloud-slot.py'))
slot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(slot)


class CloudSlotTest(unittest.TestCase):
    def test_transfer_and_restore(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            active = root / 'active'
            world = active / 'world'
            (world / 'playerdata').mkdir(parents=True)
            (world / 'level.dat').write_bytes(b'terrain A')
            (world / 'playerdata/player.dat').write_bytes(b'A inventory fixture')
            (world / 'session.lock').touch()
            archive = root / 'a.tar.gz'
            slot.checkpoint(active, archive, 'world-a')
            url = 'https://test.storage.supabase.co/storage/v1/s3/forgejs-render-realms/world-a/a.tar.gz?X-Amz-Signature=fake'
            self.assertEqual(slot.ticket(url, 'world-a', 'test'), url)
            with self.assertRaises(ValueError):
                slot.ticket(url, 'world-b', 'test')
            with self.assertRaises(ValueError):
                slot.ticket(url.replace('test.storage.supabase.co', 'test.storage.supabase.co.evil.invalid'), 'world-a', 'test')

            def accept(request, timeout):
                self.assertEqual(request.get_method(), 'PUT')
                self.assertEqual(request.data.read(), archive.read_bytes())
                self.assertEqual(int(request.get_header('Content-length')), archive.stat().st_size)
                response = io.BytesIO()
                response.status = 200
                return response

            with patch.object(slot.opener, 'open', side_effect=accept):
                slot.upload(url, archive)
            downloaded = root / 'downloaded.tar.gz'
            with patch.object(slot.opener, 'open', return_value=io.BytesIO(archive.read_bytes())):
                slot.download(url, downloaded)
            fresh = root / 'fresh'
            fresh.mkdir()
            with self.assertRaises(ValueError):
                slot.restore(downloaded, fresh, 'world-b')
            self.assertEqual(list(fresh.iterdir()), [])
            slot.restore(downloaded, fresh, 'world-a')
            self.assertEqual((fresh / 'world/level.dat').read_bytes(), b'terrain A')
            self.assertEqual((fresh / 'world/playerdata/player.dat').read_bytes(), b'A inventory fixture')
            self.assertFalse((fresh / 'world/session.lock').exists())
            with self.assertRaises(ValueError):
                slot.restore(downloaded, fresh, 'world-a')

    def test_login_security_survives_restore_without_leaking_to_next_slot(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            active = root / 'active'
            database = active / slot.AUTH_DB
            database.parent.mkdir(parents=True)
            (database.parent / 'database.yml').write_text('not checkpointed')
            (active / 'world').mkdir()
            (active / 'world/level.dat').touch()
            archive = root / 'save.tar.gz'
            with closing(sqlite3.connect(database)) as conn:
                conn.execute('PRAGMA journal_mode=WAL')
                conn.execute('CREATE TABLE accounts (name TEXT)')
                conn.execute("INSERT INTO accounts VALUES ('FixturePlayer')")
                conn.commit()
                slot.checkpoint(active, archive, 'realm-a')
            fresh = root / 'fresh'
            fresh.mkdir()
            slot.restore(archive, fresh, 'realm-a')
            restored = fresh / slot.AUTH_DB
            with closing(sqlite3.connect(restored)) as conn:
                self.assertEqual(conn.execute('SELECT name FROM accounts').fetchone(), ('FixturePlayer',))
            self.assertEqual(restored.stat().st_mode & 0o777, 0o600)
            self.assertFalse((restored.parent / 'database.yml').exists())
            slot.clear_auth(fresh)
            self.assertFalse(restored.exists())
            self.assertTrue((fresh / 'world/level.dat').exists())

    def test_rejects_traversal_and_symlinks(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            archive = root / 'test.tar.gz'
            for name, link in [('world/../escaped', False), ('world/link', True), ('plugins/LoginSecurity/database.yml', False), (slot.AUTH_ENTRY, True)]:
                with tarfile.open(archive, 'w:gz') as out:
                    entry = tarfile.TarInfo(name)
                    if link:
                        entry.type = tarfile.SYMTYPE
                        entry.linkname = '/tmp'
                    out.addfile(entry)
                with self.assertRaises(ValueError):
                    slot.restore(archive, root, 'a')
                self.assertEqual(list(root.iterdir()), [archive])


if __name__ == '__main__':
    unittest.main()
