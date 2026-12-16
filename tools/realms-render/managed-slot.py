"""Render's single managed slot; Supabase serializes commands and commits saves."""
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import threading
import time
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer

spec = importlib.util.spec_from_file_location('archives', Path(__file__).with_name('cloud-slot.py'))
archives = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archives)


SERVER_FLAGS = {
    'pvp': ('REALMS_PVP', True), 'nether': ('REALMS_NETHER', True),
    'structures': ('REALMS_STRUCTURES', True), 'flight': ('REALMS_FLIGHT', False),
}
GAME_RULES = ('keepInventory', 'mobGriefing', 'doMobSpawning', 'doFireTick',
              'doDaylightCycle', 'doWeatherCycle', 'naturalRegeneration', 'showDeathMessages')


def rule_commands(settings):
    # Only send explicitly saved settings, never raw console input.
    return ''.join(f'minecraft:gamerule {rule} {json.dumps(settings[rule])}\n'
                   for rule in GAME_RULES if type(settings.get(rule)) is bool).encode('ascii')


class PlayerActivity:
    """Track Paper's login and logout records, not browser connection attempts."""
    prefix = r'^\[\d{2}:\d{2}:\d{2}(?: INFO\]|\] \[Server thread/INFO\]): '
    login = re.compile(prefix + r'([A-Za-z0-9_]{1,16})\[.*\] logged in with entity id \d+ at \(.*\)$')
    logout = re.compile(prefix + r'([A-Za-z0-9_]{1,16}) left the game$')

    def __init__(self, path):
        self.path = path
        self.players = set()
        self.empty_since = None
        self.offset = 0
        self.file_id = None

    def update(self, now):
        try:
            with self.path.open('rb') as log:
                info = os.fstat(log.fileno())
                file_id = (info.st_dev, info.st_ino)
                if self.file_id is not None and (file_id != self.file_id or info.st_size < self.offset):
                    # Don't guess that everyone left if the log was replaced.
                    self.offset = 0
                    self.empty_since = None
                self.file_id = file_id
                log.seek(self.offset)
                for raw in log:
                    if not raw.endswith(b'\n'):
                        break  # Paper hasn't finished writing this line yet.
                    self.offset += len(raw)
                    line = raw.decode('utf-8', errors='replace').rstrip('\r\n')
                    joined = self.login.fullmatch(line)
                    left = self.logout.fullmatch(line)
                    if joined:
                        self.players.add(joined[1].lower())
                        self.empty_since = None
                    elif left and left[1].lower() in self.players:
                        self.players.remove(left[1].lower())
                        if not self.players:
                            self.empty_since = now
        except FileNotFoundError:
            self.empty_since = None

    def due(self, now, delay=45):
        return not self.players and self.empty_since is not None and now - self.empty_since >= delay


class Wake(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200 if self.path == '/realms-wake' else 404)
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()

    def log_message(self, *_):
        pass


def run(root=Path('/data')):
    project = os.environ.pop('REALMS_STORAGE_PROJECT')
    key = os.environ.pop('REALMS_STORAGE_SERVICE_KEY')
    for ticket in ('REALMS_CHECKPOINT_GET', 'REALMS_CHECKPOINT_PUT'):
        os.environ.pop(ticket, None)
    if not re.fullmatch('[a-z0-9]{1,32}', project):
        raise ValueError('Invalid storage project')
    headers = {'apikey': key, 'Authorization': 'Bearer ' + key}
    base = 'https://' + project + '.supabase.co'
    port = int(os.environ.get('PORT', '10000'))
    worker = str(uuid.uuid4())
    process = idle = realm = None
    last_contact = 0

    def rpc(event, generation=None):
        nonlocal last_contact
        data = json.dumps(dict(worker_id=worker, event=event, generation=generation)).encode()
        request = urllib.request.Request(base + '/rest/v1/rpc/render_realm_worker', data=data,
                                         headers={**headers, 'Content-Type': 'application/json'})
        with archives.opener.open(request, timeout=6) as res:
            result = json.load(res)
        last_contact = time.monotonic()
        return result

    def storage(realm, generation, read=False):
        prefix = '/storage/v1/object/authenticated/' if read else '/storage/v1/object/'
        return base + prefix + 'forgejs-render-realms/' + realm + '/' + generation + '.tar.gz'

    def clear():
        archives.clear_auth(root)
        for name in archives.WORLD_DIRS:
            path = root / name
            if path.exists() or path.is_symlink():
                shutil.rmtree(path)
        (root / 'logs/latest.log').unlink(missing_ok=True)

    def finish_process():
        nonlocal process
        if process is not None:
            if process.poll() is None:
                process.kill()
            process.wait()
            process = None

    # Never discard pre-existing saves on a manual/development deployment.
    if archives.has_slot_state(root):
        raise ValueError('Managed mode needs a fresh /data directory')
    archive = root / '.managed-save.tar.gz'
    ready = stopped_cleanly = False
    generation = None
    activity = None
    while True:
        if process is None and idle is None:
            idle = HTTPServer(('0.0.0.0', port), Wake)
            threading.Thread(target=idle.serve_forever, daemon=True).start()
        try:
            task = rpc('poll' if realm is None else 'heartbeat')
            state = task['state']
            if state in ('standby', 'idle', 'error') and realm is not None:
                finish_process()
                clear()
                archive.unlink(missing_ok=True)
                realm = None
            if state == 'starting' and realm is None:
                realm = task['realm']
                ready = stopped_cleanly = False
                generation = None
                activity = PlayerActivity(root / 'logs/latest.log')
                try:
                    if task['checkpoint']:
                        req = urllib.request.Request(storage(realm, task['checkpoint'], read=True), headers=headers)
                        archives.download(req, archive)
                        archives.restore(archive, root, realm)
                        archive.unlink()
                    if rpc('heartbeat')['state'] != 'starting':
                        raise ValueError('Lost the slot during restore')
                    idle.shutdown()
                    idle.server_close()
                    idle = None
                    settings = task['settings']
                    env = {**os.environ, 'REALMS_SEED': settings.get('seed') or '', 'REALMS_WORLD_TYPE': settings['world'],
                           'REALMS_DIFFICULTY': settings['difficulty'], 'REALMS_GAME_MODE': settings['mode']}
                    env['REALMS_WHITELIST_ENABLED'] = 'true'
                    names = settings.get('whitelist')
                    if names is not None:
                        if not isinstance(names, list) or len(names) > 100 or any(
                            not isinstance(name, str) or not re.fullmatch('[a-zA-Z0-9_]{1,16}', name) for name in names
                        ) or len({name.lower() for name in names}) != len(names):
                            raise ValueError('Invalid saved Realm whitelist')
                        env['WHITELIST'] = ','.join(names)
                        if not names:
                            env['REALMS_WHITELIST_ENABLED'] = 'false'
                    for flag, (key, default) in SERVER_FLAGS.items():
                        value = settings.get(flag)
                        env[key] = json.dumps(value if type(value) is bool else default)
                    process = subprocess.Popen(['/opt/realms-start.sh', '-nojline'], env=env, stdin=subprocess.PIPE)
                    started = time.monotonic()
                except (OSError, ValueError, archives.tarfile.TarError):
                    print('Realm restore/start failed; prior checkpoint retained', flush=True)
                    rpc('failed')
            elif state == 'starting':
                log = root / 'logs/latest.log'
                if process is None or process.poll() is not None or time.monotonic() - started > 480:
                    finish_process()
                    rpc('failed')
                elif log.exists() and 'Done (' in log.read_text(errors='replace'):
                    if not ready:
                        commands = rule_commands(task['settings'])
                        if commands:
                            process.stdin.write(commands)
                            process.stdin.flush()
                    rpc('ready')
                    ready = True
            elif state == 'ready' and (process is None or process.poll() is not None):
                finish_process()
                rpc('failed')
            elif state == 'ready' and activity is not None:
                now = time.monotonic()
                activity.update(now)
                if activity.due(now) and rpc('empty')['state'] == 'saving':
                    print('Realm empty for 45 seconds; saving and stopping.', flush=True)
            elif state == 'saving':
                stage = 'Paper shutdown'
                try:
                    if process is not None:
                        if not ready or process.poll() is not None:
                            raise ValueError('Paper stopped unexpectedly')
                        process.stdin.write(b'stop\n')
                        process.stdin.flush()
                        deadline = time.monotonic() + 45
                        next_renewal = time.monotonic() + 10
                        while process.poll() is None and time.monotonic() < deadline:
                            if time.monotonic() >= next_renewal:
                                if rpc("heartbeat")["state"] != "saving":
                                    raise ValueError("Lost slot while stopping")
                                next_renewal = time.monotonic() + 10
                            time.sleep(1)
                        if process.poll() != 0 or 'Saving worlds' not in (root / 'logs/latest.log').read_text(errors='replace'):
                            raise ValueError('Paper did not confirm save')
                        stopped_cleanly = True
                        finish_process()
                    if not stopped_cleanly:
                        raise ValueError('No clean save to upload')
                    stage = 'archive creation'
                    if generation is None:
                        archives.checkpoint(root, archive, realm)
                        generation = str(uuid.uuid4())
                    if rpc("heartbeat")["state"] != "saving":
                        raise ValueError("Lost slot before upload")
                    stage = 'storage upload'
                    with archive.open('rb') as data:
                        request = urllib.request.Request(storage(realm, generation), data=data, method='POST', headers={
                            **headers, 'Content-Type': 'application/gzip', 'Content-Length': str(archive.stat().st_size), 'x-upsert': 'true'})
                        with archives.opener.open(request, timeout=15):
                            pass
                    stage = 'checkpoint commit'
                    if rpc('saved', generation)['state'] != 'idle':
                        raise ValueError('Checkpoint was not committed')
                    print(f'Realm checkpoint committed: {generation}', flush=True)
                except (OSError, ValueError, archives.tarfile.TarError):
                    finish_process()
                    print(f'Realm save not confirmed at {stage}; retry before restarting the worker.', flush=True)
                    rpc('save_failed' if stopped_cleanly else 'failed')
        except (OSError, ValueError, KeyError):
            print('Realm controller could not complete a backend request', flush=True)
            if realm is not None and time.monotonic() - last_contact > 35:
                finish_process()
        time.sleep(2)


if __name__ == '__main__':
    run()
