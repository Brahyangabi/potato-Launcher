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


def checkpoint(root, dest, realm):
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
    if dest.stat().st_size > MAX_ARCHIVE:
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
    if any((root / world).exists() or (root / world).is_symlink() for world in WORLD_DIRS):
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
    if any((root / world).exists() or (root / world).is_symlink() for world in WORLD_DIRS):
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
