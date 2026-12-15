"""Drive the real worker state loop with fake Render/Paper and Supabase I/O."""
import importlib.util
import io
import json
from pathlib import Path
import re
import tempfile
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('managed', Path(__file__).with_name('managed-slot.py'))
managed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(managed)


class Complete(BaseException):
    pass


class Idle:
    def __init__(self, *_): pass
    def serve_forever(self): pass
    def shutdown(self): pass
    def server_close(self): pass


with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    a = '10000000-0000-0000-0000-000000000001'
    b = '10000000-0000-0000-0000-000000000002'
    sessions = iter([a, b, a])
    state, realm = 'idle', None
    checkpoints, storage, observed = {}, {}, []
    retries = 0
    settings = dict(world='flat', seed='12', difficulty='normal', mode='creative', keepInventory=True, pvp=False, mobGriefing='not-a-boolean')

    class Paper:
        def __init__(self, command, env, stdin):
            assert command == ['/opt/realms-start.sh', '-nojline']
            assert env['REALMS_SEED'] == '12' and 'REALMS_STORAGE_SERVICE_KEY' not in env
            assert env['WHITELIST'] == ('PilotOne,PilotTwo,PilotThree' if realm == a else '')
            assert env['REALMS_WHITELIST_ENABLED'] == ('true' if realm == a else 'false')
            assert env['REALMS_PVP'] == 'false' and env['REALMS_NETHER'] == 'true'
            self.stdin = io.BytesIO()
            level = root / 'world/level.dat'
            player = root / 'world/playerdata/player.dat'
            logs = root / 'logs'
            player.parent.mkdir(parents=True, exist_ok=True)
            logs.mkdir(exist_ok=True)
            if level.exists():
                observed.append((level.read_bytes(), player.read_bytes()))
            else:
                observed.append(None)
                level.write_bytes(realm.encode())
                player.write_bytes(('inventory:' + realm).encode())
            (logs / 'latest.log').write_text('Done (fixture)')

        def poll(self):
            if self.stdin.getvalue().endswith(b'stop\n'):
                assert self.stdin.getvalue() == b'minecraft:gamerule keepInventory true\nstop\n'
                (root / 'logs/latest.log').write_text('Done (fixture)\nSaving worlds')
                return 0
            return None

        def wait(self): return self.poll()
        def kill(self): raise AssertionError('unexpected kill')

    def backend(request, timeout):
        global state, realm, retries
        url = request.full_url
        assert request.get_header('Authorization') == 'Bearer fake-key'
        if url.endswith('/render_realm_worker'):
            event = json.loads(request.data)
            if event['event'] == 'poll' and state == 'idle':
                try:
                    realm = next(sessions)
                except StopIteration:
                    raise Complete()
                state = 'starting'
            elif event['event'] == 'ready':
                state = 'saving'  # emulate an authorized Save & Stop request
            elif event['event'] == 'saved':
                checkpoints[realm] = event['generation']
                assert checkpoints[realm] in storage
                state = 'idle'
            elif event['event'] == 'save_failed':
                retries += 1  # emulate pressing Retry Save & Stop
            return io.BytesIO(json.dumps(dict(state=state, realm=realm, settings={**settings, 'whitelist': ['PilotOne', 'PilotTwo', 'PilotThree'] if realm == a else []},
                                             checkpoint=checkpoints.get(realm))).encode())
        generation = re.search(r'/([a-f0-9-]+)\.tar\.gz$', url)[1]
        if request.get_method() == 'POST':
            if realm == a and not checkpoints and not retries:
                raise OSError('simulated upload failure')
            storage[generation] = request.data.read()
            return io.BytesIO()
        assert '/object/authenticated/' in url
        return io.BytesIO(storage[generation])

    with patch.dict(managed.os.environ, {'REALMS_STORAGE_PROJECT': 'test', 'REALMS_STORAGE_SERVICE_KEY': 'fake-key', 'WHITELIST': 'FallbackPlayer'}), \
         patch.object(managed, 'HTTPServer', Idle), patch.object(managed.subprocess, 'Popen', Paper), \
         patch.object(managed.time, 'sleep'), patch.object(managed.archives.opener, 'open', side_effect=backend):
        try:
            managed.run(root)
        except Complete:
            pass
    assert retries == 1
    assert observed == [None, None, (a.encode(), ('inventory:' + a).encode())], observed
    assert root.joinpath('world').exists() is False
    print('Managed worker A → B → A: restore, save retry, terrain and player data passed')
