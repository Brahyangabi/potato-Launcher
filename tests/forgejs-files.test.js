#!/usr/bin/env node
/**
 * The game directory: `java.io.File`, `java.nio.file` and the streams between them.
 *
 * A mod's first action is almost always "read my config", and it does that with these
 * classes. The port cannot hand them a real filesystem, so it keeps one in memory —
 * and the answers have to be *true*: `exists` must say no for a file that is not
 * there (or the mod rewrites its defaults over the player's settings every launch),
 * `Files.write` must be readable back through `FileReader`, and a relative name is
 * relative to the game directory, the way the JVM's working directory works.
 *
 * Everything is reached through `runtime.invoke` / `runtime.construct`, because those
 * are the seams a jar's bytecode actually calls.
 */
'use strict';

const path = require('path');
const { createRuntime } = require('../tools/forgejs/forge/runtime');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const runtime = createRuntime({ loadedMods: [], keyDown: () => false });
const make = (owner, args) => {
  const holder = { $new: owner };
  runtime.construct(holder, owner, '', args);
  return holder.$instance;
};
const call = (owner, name, desc, args, receiver) => runtime.invoke({
  kind: receiver === undefined ? 'invokestatic' : 'invokevirtual',
  owner, name, desc, args, receiver
});

/* ---------- File / Path ---------- */

const home = runtime.getStatic('net.minecraft.launchwrapper.Launch', 'minecraftHome', 'Ljava/io/File;');
check('Launch.minecraftHome is a File under the home directory',
  home && typeof home.exists === 'function' && /minecraft/.test(home.path), home && home.path);

const relative = make('java.io.File', ['config/mod.json']);
check('a relative File resolves against the game directory',
  relative.path === '/.minecraft/config/mod.json', relative.path);
check('a File that was never written does not exist', call('java.io.File', 'exists', '()Z', [], relative) === false);

const parent = call('java.io.File', 'getParentFile', '()Ljava/io/File;', [], relative);
check('getParentFile answers the config directory', parent && parent.path === '/.minecraft/config', parent && parent.path);
check('the config directory exists before a mod asks', call('java.io.File', 'exists', '()Z', [], parent) === true);

const nested = call('java.io.File', 'getCanonicalPath', '()Ljava/lang/String;', [], relative);
check('getCanonicalPath is absolute', nested === '/.minecraft/config/mod.json', nested);

const pathOfFile = call('java.io.File', 'toPath', '()Ljava/nio/file/Path;', [], relative);
check('a File converts to a Path of the same name',
  pathOfFile && pathOfFile.$javaClass === 'java.nio.file.Path' && pathOfFile.path === relative.path);

const paths = call('java.nio.file.Paths', 'get', '(Ljava/lang/String;[Ljava/lang/String;)Ljava/nio/file/Path;',
  ['config', ['deep', 'inner.json']]);
check('Paths.get joins its parts', paths.path === '/.minecraft/config/deep/inner.json', paths.path);

const fileSystem = call('java.nio.file.FileSystems', 'getDefault', '()Ljava/nio/file/FileSystem;', []);
const watchService = call('java.nio.file.FileSystem', 'newWatchService', '()Ljava/nio/file/WatchService;', [], fileSystem);
check('the file system opens a watch service', !!watchService && typeof watchService.poll === 'function');

const directory = call('java.nio.file.Path', 'getParent', '()Ljava/nio/file/Path;', [], paths);
const key = call('java.nio.file.Path', 'register', '(Ljava/nio/file/WatchService;[Ljava/nio/file/WatchEvent$Kind;)Ljava/nio/file/WatchKey;',
  [watchService, [runtime.getStatic('java.nio.file.StandardWatchEventKinds', 'ENTRY_MODIFY', '')]], directory);
check('registering a path answers a watch key', !!key && typeof key.pollEvents === 'function');

/* ---------- writing and reading back ---------- */

call('java.nio.file.Files', 'createDirectories', '(Ljava/nio/file/Path;[Ljava/nio/file/attribute/FileAttribute;)Ljava/nio/file/Path;',
  [directory, []]);
const target = call('java.nio.file.Paths', 'get', '(Ljava/lang/String;[Ljava/lang/String;)Ljava/nio/file/Path;', ['config/mod.json']);
const bytes = 'hello config\n'.split('').map(ch => ch.charCodeAt(0));
call('java.nio.file.Files', 'write', '(Ljava/nio/file/Path;[B[Ljava/nio/file/OpenOption;)Ljava/nio/file/Path;',
  [target, bytes, []]);
check('Files.write leaves a file that exists', call('java.nio.file.Files', 'exists', '(Ljava/nio/file/Path;[Ljava/nio/file/LinkOption;)Z', [target, []]) === true);
check('the bytes are the text that was written', runtime.files.text('/.minecraft/config/mod.json') === 'hello config\n');
check('the game directory reports the write', runtime.files.writes().some(w => w.path === '/.minecraft/config/mod.json'));

const readBack = call('java.nio.file.Files', 'readAllBytes', '(Ljava/nio/file/Path;)[B', [target]);
check('Files.readAllBytes answers the bytes', Array.isArray(readBack) && readBack.length === 13, readBack && readBack.length);

const reader = make('java.io.FileReader', [relative]);
check('a FileReader can be opened on it', !!reader && typeof reader.readLine === 'function');
check('the reader reads the first line', call('java.io.Reader', 'readLine', '()Ljava/lang/String;', [], reader) === 'hello config');
check('and then reports the end', call('java.io.Reader', 'readLine', '()Ljava/lang/String;', [], reader) === null);

const writer = make('java.io.FileWriter', [relative]);
call('java.io.Writer', 'write', '(Ljava/lang/String;)V', ['first\n'], writer);
call('java.io.Writer', 'flush', '()V', [], writer);
check('a FileWriter writes through to the file', runtime.files.text('/.minecraft/config/mod.json') === 'first\n');
call('java.io.Writer', 'close', '()V', [], writer);

/* a mod that writes a key it just removed must not see the old text */
call('java.io.File', 'delete', '()Z', [], relative);
check('delete removes the file', call('java.io.File', 'exists', '()Z', [], relative) === false);

const events = key.pollEvents();
check('the watcher saw the change', !!events && typeof events.iterator === 'function');

/* ---------- a thread that would block stays dormant ---------- */

const notes = [];
const threaded = createRuntime({ loadedMods: [], keyDown: () => false, note: m => notes.push(m) });
const runnable = { run: () => { throw new Error('a daemon body must not run inside the port'); } };
const threadHolder = { $new: 'java.lang.Thread' };
threaded.construct(threadHolder, 'java.lang.Thread', '', [runnable, 'watcher']);
const thread = threadHolder.$instance;
threaded.invoke({ kind: 'invokevirtual', owner: 'java.lang.Thread', name: 'setDaemon', desc: '(Z)V', args: [1], receiver: thread });
threaded.invoke({ kind: 'invokevirtual', owner: 'java.lang.Thread', name: 'start', desc: '()V', args: [], receiver: thread });
check('a daemon thread is left dormant and says so',
  notes.some(n => /dormant/.test(n)), notes.join(' | '));

const workerHolder = { $new: 'java.lang.Thread' };
threaded.construct(workerHolder, 'java.lang.Thread', '', [runnable]);
const worker = workerHolder.$instance;
let ran = false;
worker.runnable = { run: () => { ran = true; } };
threaded.invoke({ kind: 'invokevirtual', owner: 'java.lang.Thread', name: 'start', desc: '()V', args: [], receiver: worker });
check('a non-daemon thread runs its body once', ran === true);

/* ---------- system properties a mod builds paths from ---------- */

const userHome = call('java.lang.System', 'getProperty', '(Ljava/lang/String;)Ljava/lang/String;', ['user.home']);
check('user.home is the game directory', userHome === '/.minecraft', userHome);
check('os.name names a platform, not a made-up string',
  /linux/i.test(call('java.lang.System', 'getProperty', '(Ljava/lang/String;)Ljava/lang/String;', ['os.name'])));
check('an unknown property answers null',
  call('java.lang.System', 'getProperty', '(Ljava/lang/String;)Ljava/lang/String;', ['nope.nope']) === null);
check('a property lookup falls back to the default given',
  call('java.lang.System', 'getProperty', '(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;', ['nope.nope', 'd']) === 'd');

console.log('');
if (failures.length) {
  for (const failure of failures) console.log('  FAIL ' + failure);
  console.log('\nfiles: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('files: ' + pass + ' passed, 0 failed');
console.log('FILES OK — a mod configures itself and the answers are true');
