#!/usr/bin/env python3
"""Opt-in, one-run cloud checkpoint pilot. No storage account key in the image."""
import gzip
import io
import itertools
import os
import shutil
from pathlib import Path
import re
import signal
import sqlite3
from contextlib import closing
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.parse
import urllib.request

WORLD_DIRS = {'world', 'world_nether', 'world_the_end'}
MAX_ARCHIVE = 40 * 1024 * 1024
MAX_EXPANDED = 400 * 1024 * 1024
MAX_ENTRIES = 20000
ID_FILE = 'realm-id'
AUTH_DIR = Path('plugins/LoginSecurity')
AUTH_DB = AUTH_DIR / 'LoginSecurity.db'
AUTH_ENTRY = AUTH_DB.as_posix()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = urllib.request.build_opener(NoRedirect())


def ticket(value, realm, project):
    url = urllib.parse.urlsplit(value)
    expected = '/storage/v1/s3/forgejs-render-realms/' + realm + '/'
    query = urllib.parse.parse_qs(url.query)
    if (url.scheme != 'https' or url.netloc != project + '.storage.supabase.co' or url.fragment
            or not re.fullmatch(re.escape(expected) + r'[a-zA-Z0-9_-]{1,64}\.tar\.gz', url.path)
            or not query.get('X-Amz-Signature')):
        raise ValueError('invalid scoped checkpoint ticket')
    return value


def download(url, dest):
    with opener.open(url, timeout=15) as response, dest.open('wb') as out:
        total = 0
        while chunk := response.read(65536):
            total += len(chunk)
            if total > MAX_ARCHIVE:
                raise ValueError('checkpoint exceeds download limit')
            out.write(chunk)


def upload(url, source):
    with source.open('rb') as data:
        request = urllib.request.Request(url, data=data, method='PUT', headers={
            'Content-Type': 'application/gzip', 'Content-Length': str(source.stat().st_size),
        })
        with opener.open(request, timeout=15) as response:
            if not 200 <= response.status < 300:
                raise ValueError('checkpoint upload rejected')


def auth_path(root):
    for relative in (Path('plugins'), AUTH_DIR, AUTH_DB):
        if (root / relative).is_symlink():
            raise ValueError('unexpected LoginSecurity symlink')
    return root / AUTH_DB


def has_slot_state(root):
    auth_path(root)
    return any((root / name).exists() or (root / name).is_symlink()
               for name in (*WORLD_DIRS, AUTH_DIR))


def clear_auth(root):
    auth_path(root)
    folder = root / AUTH_DIR
    if folder.exists():
        shutil.rmtree(folder)


def add_auth_snapshot(root, archive, remaining):
    database = auth_path(root)
    if not database.exists():
        return
    if not database.is_file() or remaining < 0 or database.stat().st_size > remaining:
        raise ValueError('invalid or oversized LoginSecurity database')
    with tempfile.TemporaryDirectory(prefix='realm-auth-') as work:
        snapshot = Path(work) / 'auth.db'
        try:
            with closing(sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)) as source:
                page_size = source.execute('PRAGMA page_size').fetchone()[0]
                page_count = source.execute('PRAGMA page_count').fetchone()[0]
                if page_size * page_count > remaining:
                    raise ValueError('LoginSecurity database exceeds checkpoint limit')
                with closing(sqlite3.connect(snapshot)) as dest:
                    source.backup(dest)
        except sqlite3.Error as error:
            raise ValueError('could not snapshot LoginSecurity database') from error
        if snapshot.stat().st_size > remaining:
            raise ValueError('LoginSecurity snapshot exceeds checkpoint limit')
        entry = archive.gettarinfo(str(snapshot), arcname=AUTH_ENTRY)
        entry.mode = 0o600
        with snapshot.open('rb') as data:
            archive.addfile(entry, data)
        return True


class AuthSnapshotError(ValueError):
    pass


def checkpoint(root, dest, realm):
    """Commit a complete local archive; optional auth must never veto terrain."""
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix='.checkpoint-') as work:
        staged = Path(work) / 'world.tar.gz'
        try:
            _checkpoint(root, staged, realm, include_auth=True)
        except AuthSnapshotError:
            _checkpoint(root, staged, realm, include_auth=False)
            print('Realm checkpoint: LoginSecurity backup omitted; world and player data retained.', flush=True)
        staged.replace(dest)


def _checkpoint(root, dest, realm, include_auth):
    if not (root / 'world/level.dat').is_file():
        raise ValueError('Paper did not write level.dat')
    with tarfile.open(dest, 'w:gz', compresslevel=1) as archive:
        ident = realm.encode('ascii')
        entry = tarfile.TarInfo(ID_FILE)
        entry.size = len(ident)
        archive.addfile(entry, io.BytesIO(ident))
        total, count = len(ident), 1
        for world in sorted(WORLD_DIRS):
            folder = root / world
            if not folder.exists():
                continue
            for path in itertools.chain([folder], folder.rglob('*')):
                if path.is_symlink() or not (path.is_file() or path.is_dir()):
                    raise ValueError('unexpected file in Paper save')
                if path.name == 'session.lock':
                    continue
                count += 1
                total += path.stat().st_size if path.is_file() else 0
                if count > MAX_ENTRIES or total > MAX_EXPANDED:
                    raise ValueError('checkpoint exceeds pilot limits')
                archive.add(path, arcname=path.relative_to(root).as_posix(), recursive=False)
        if include_auth:
            try:
                auth_included = add_auth_snapshot(root, archive, MAX_EXPANDED - total if count < MAX_ENTRIES else -1)
            except (OSError, ValueError) as error:
                raise AuthSnapshotError('LoginSecurity backup unavailable') from error
    if dest.stat().st_size > MAX_ARCHIVE:
        if include_auth and auth_included:
            raise AuthSnapshotError('LoginSecurity backup may exceed compressed checkpoint limit')
        raise ValueError('compressed checkpoint exceeds pilot limit')


class BoundedTar:
    def __init__(self, raw):
        self.raw = raw
        self.total = 0

    def read(self, size):
        data = self.raw.read(size)
        self.total += len(data)
        if self.total > MAX_EXPANDED + 24 * 1024 * 1024:
            raise ValueError('unpacked archive exceeds pilot limit')
        return data


def restore(source, root, realm):
    if has_slot_state(root):
        raise ValueError('refusing to replace a non-empty slot')
    with tempfile.TemporaryDirectory(dir=root, prefix='.restore-') as staging:
        stage = Path(staging)
        seen, total, valid_id = set(), 0, False
        with gzip.open(source, 'rb') as raw, tarfile.open(fileobj=BoundedTar(raw), mode='r|') as archive:
            for member in archive:
                name = member.name
                bits = name.split('/')
                total += member.size
                if (len(seen) >= MAX_ENTRIES or total > MAX_EXPANDED or name in seen
                        or any(not p or p in {'.', '..'} or '\\' in p for p in bits)
                        or not (member.isfile() or member.isdir()) or member.issparse()):
                    raise ValueError('unsafe checkpoint member')
                seen.add(name)
                if name == ID_FILE and member.isfile() and member.size <= 36:
                    valid_id = archive.extractfile(member).read() == realm.encode('ascii')
                    continue
                if name == AUTH_ENTRY and member.isfile():
                    dest = stage / AUTH_DB
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    with dest.open('xb') as out:
                        shutil.copyfileobj(archive.extractfile(member), out, length=65536)
                    dest.chmod(0o600)
                    continue
                if bits[0] not in WORLD_DIRS or bits[-1] == 'session.lock':
                    raise ValueError('unexpected checkpoint path')
                dest = stage.joinpath(*bits)
                if member.isdir():
                    dest.mkdir(parents=True, exist_ok=True)
                else:
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    with dest.open('xb') as out:
                        shutil.copyfileobj(archive.extractfile(member), out, length=65536)
        if not valid_id or not (stage / 'world/level.dat').is_file():
            raise ValueError('wrong realm or missing world metadata')
        if (stage / AUTH_DB).is_file():
            target = auth_path(root)
            target.parent.mkdir(parents=True, exist_ok=False)
            (stage / AUTH_DB).rename(target)
        for world in WORLD_DIRS:
            if (stage / world).exists():
                (stage / world).rename(root / world)


def run():
    mode = os.environ.get('REALMS_SLOT_MODE', 'off')
    if mode == "managed":
        os.execv(sys.executable, [sys.executable, "/opt/managed-slot.py"])
    if mode == 'off':
        os.execv('/opt/realms-start.sh', ['/opt/realms-start.sh'])
    realm = os.environ.get('REALMS_SLOT_WORLD', '')
    project = os.environ.get('REALMS_STORAGE_PROJECT', '')
    if mode not in {'new', 'restore'} or not re.fullmatch(r'[a-z0-9-]{1,32}', realm) or not re.fullmatch(r'[a-z0-9]{1,32}', project):
        raise ValueError('invalid cloud slot configuration')
    put = ticket(os.environ.pop('REALMS_CHECKPOINT_PUT', ''), realm, project)
    get = os.environ.pop('REALMS_CHECKPOINT_GET', '')
    if (mode == 'new' and get) or (mode == 'restore' and not get):
        raise ValueError('restore requires its GET ticket; new must not have one')
    if get:
        ticket(get, realm, project)
        if urllib.parse.urlsplit(put).path == urllib.parse.urlsplit(get).path:
            raise ValueError('use a new object for the next checkpoint')
    root = Path('/data')
    if has_slot_state(root):
        raise ValueError('cloud pilot requires a fresh data directory')
    with tempfile.TemporaryDirectory(prefix='realm-slot-') as work:
        save = Path(work) / 'checkpoint.tar.gz'
        if get:
            download(get, save)
            restore(save, root, realm)
            save.unlink()
        ready_log = root / 'logs/latest.log'
        if ready_log.exists():
            ready_log.unlink()
        stopping = False
        process = subprocess.Popen(['/opt/realms-start.sh', '-nojline'], stdin=subprocess.PIPE)

        def stop(*_):
            nonlocal stopping
            if stopping:
                return
            stopping = True
            try:
                process.stdin.write(b'stop\n')
                process.stdin.flush()
            except BrokenPipeError:
                pass

        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        result = process.wait()
        if result != 0 or not stopping or not ready_log.is_file():
            raise ValueError('Paper exited without a confirmed requested save; nothing uploaded')
        log = ready_log.read_text(errors='replace')
        if 'Saving worlds' not in log or 'Done (' not in log:
            raise ValueError('Paper did not confirm readiness and shutdown save')
        checkpoint(root, save, realm)
        upload(put, save)
        print('REALM CHECKPOINT UPLOADED', flush=True)


if __name__ == '__main__':
    try:
        run()
    except urllib.error.HTTPError as error:
        print(f'Realms checkpoint storage returned HTTP {error.code}; no success reported.', file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, tarfile.TarError) as error:
        # Only fixed messages for arbitrary I/O errors: exception URLs may contain ticket secrets.
        message = str(error) if type(error) is ValueError else 'checkpoint I/O failed'
        print(f'Realms pilot: {message}', file=sys.stderr)
        sys.exit(1)
