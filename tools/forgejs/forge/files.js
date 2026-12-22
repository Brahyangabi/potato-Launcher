/* Files: `java.io.File`, `java.nio.file.Path` and `java.nio.file.Files`.
 *
 * Every mod reads its configuration before it does anything else, and 1.12.2-era
 * mods do it through the three classes above — `new File(Launch.minecraftHome,
 * "config/mod.json")`, `path.toFile()`, `Files.exists(path)`,
 * `Files.createDirectories(dir)`. A browser has no filesystem to hand them, and
 * `null` for "the file does not exist" is a *wrong answer*: the mod then writes its
 * defaults over a config the player had, every launch.
 *
 * So this is a filesystem, in memory: a map of absolute path to contents, with the
 * java API on top of it. It answers `exists` correctly, it keeps what a mod writes
 * for the rest of the session, and the page can persist the text wherever it likes
 * (localStorage, IndexedDB) because `write` is a hook, not a syscall.
 *
 * The two objects are the java classes, not close enough:
 *   * `File`   — java.io.File's own methods, including the ones a mod calls on a
 *                file it made up and never opened (`getCanonicalPath`, `mkdirs`,
 *                `getParentFile`, `listFiles`);
 *   * `Path`   — `$path` on the object, and `resolve`, `getFileName`, `toFile`,
 *                `toAbsolutePath`, `normalize` and `toString`.
 * Both answer through ordinary JS methods, so the runtime's own receiver dispatch
 * finds them under their MCP names.
 */

/** `/a/b/../c` -> `/a/c`; the tree is keyed by this, so paths compare sanely */
function normalise(path) {
  const text = String(path === undefined || path === null ? '' : path).replace(/\\/g, '/');
  const absolute = text.startsWith('/');
  const parts = [];
  for (const part of text.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { parts.pop(); continue; }
    parts.push(part);
  }
  return (absolute ? '/' : '') + parts.join('/');
}

function createFileSystem(opts = {}) {
  const note = typeof opts.note === 'function' ? opts.note : () => {};
  const nodes = new Map();          /* path -> { dir: true } | { text: string } */
  const writes = [];

  /* The game directory. A mod that names `config/mod.json` means "under the game
   * directory", the way the JVM's working directory works; keeping such a path
   * relative would leave it in a different tree from the one `Launch.minecraftHome`
   * hands out. */
  const home = normalise(opts.home || '/.minecraft');
  const resolve = path => {
    const text = normalise(path);
    return text.startsWith('/') ? text : normalise(home + '/' + text);
  };

  const isDir = path => !!(nodes.get(path) && nodes.get(path).dir);
  const isFile = path => !!(nodes.get(path) && !nodes.get(path).dir);
  const exists = path => nodes.has(path);

  function mkdirs(path) {
    const target = normalise(path);
    if (exists(target)) return isDir(target);
    const parts = target.split('/').filter(Boolean);
    let at = '';
    for (const part of parts) {
      at += '/' + part;
      if (!nodes.has(at)) nodes.set(at, { dir: true });
    }
    return true;
  }

  /** a `java.io.File`; the memory-file methods `Configuration` uses are on it too */
  class File {
    constructor(parent, child) {
      let path;
      if (parent instanceof File) path = child === undefined ? parent.path : parent.path + '/' + String(child);
      else if (parent && parent.$path !== undefined) path = child === undefined ? parent.$path : parent.$path + '/' + String(child);
      else path = child === undefined ? String(parent === undefined || parent === null ? '' : parent) : String(parent) + '/' + String(child);
      this.$javaClass = 'java.io.File';
      this.path = resolve(path);
    }

    getPath() { return this.path; }
    getAbsolutePath() { return this.path.startsWith('/') ? this.path : '/' + this.path; }
    getCanonicalPath() { return this.getAbsolutePath(); }
    getCanonicalFile() { return new File(this.getAbsolutePath()); }
    getAbsoluteFile() { return new File(this.getAbsolutePath()); }
    getName() { const at = this.path.lastIndexOf('/'); return at < 0 ? this.path : this.path.slice(at + 1); }
    getParent() { const at = this.path.lastIndexOf('/'); return at <= 0 ? null : this.path.slice(0, at); }
    getParentFile() { const parent = this.getParent(); return parent === null ? null : new File(parent); }
    exists() { return exists(this.path); }
    isDirectory() { return isDir(this.path); }
    isFile() { return isFile(this.path); }
    length() { const node = nodes.get(this.path); return node && !node.dir ? String(node.text || '').length : 0; }
    lastModified() { return 0; }
    canWrite() { return true; }
    canRead() { return true; }
    mkdir() { return mkdirs(this.path); }
    mkdirs() { return mkdirs(this.path); }
    delete() { return nodes.delete(this.path); }
    createNewFile() {
      if (exists(this.path)) return false;
      mkdirs(this.getParent() || '/');
      nodes.set(this.path, { text: '' });
      return true;
    }
    list() { return childrenOf(this.path).map(name => name.split('/').pop()); }
    listFiles() { return childrenOf(this.path).map(path => new File(path)); }
    toPath() { return makePath(this.path); }
    toURI() { return { toString: () => 'file://' + this.path }; }
    toString() { return this.path; }
    equals(other) { return !!(other && other.path === this.path); }
    hashCode() { return this.path.length; }

    /* the memory-file surface `Configuration` reads and writes through */
    read() { const node = nodes.get(this.path); return node && !node.dir ? String(node.text || '') : ''; }
    write(text) {
      mkdirs(this.getParent() || '/');
      nodes.set(this.path, { text: String(text) });
      writes.push({ path: this.path, text: String(text) });
      if (typeof opts.onWrite === 'function') {
        try { opts.onWrite(this.path, String(text)); } catch (e) { /* storage is best effort */ }
      }
    }
  }

  function childrenOf(dir) {
    const prefix = dir.endsWith('/') ? dir : dir + '/';
    const out = [];
    nodes.forEach((_, path) => {
      if (!path.startsWith(prefix)) return;
      if (path.slice(prefix.length).indexOf('/') >= 0) return;
      out.push(path);
    });
    return out.sort();
  }

  class Path {
    constructor(path) {
      this.$javaClass = 'java.nio.file.Path';
      this.path = resolve(path);
    }
    /* `Path.register(watchService, kinds...)`: the key a mod polls */
    register(watcher) {
      if (watcher && typeof watcher.register === 'function') {
        return watcher.register(this.path, [].slice.call(arguments, 1));
      }
      return null;
    }
    resolve(other) {
      const text = other instanceof Path || (other && other.$path !== undefined) ? other.path : String(other);
      return makePath(text.startsWith('/') ? text : this.path + '/' + text);
    }
    resolveSibling(other) {
      const parent = this.getParent();
      return (parent === null ? makePath('') : parent).resolve(other);
    }
    getParent() { const at = this.path.lastIndexOf('/'); return at <= 0 ? null : makePath(this.path.slice(0, at)); }
    getFileName() { const at = this.path.lastIndexOf('/'); const name = at < 0 ? this.path : this.path.slice(at + 1); return name ? makePath(name) : null; }
    getRoot() { return this.path.startsWith('/') ? makePath('/') : null; }
    getNameCount() { return this.path.split('/').filter(Boolean).length; }
    toAbsolutePath() { return makePath(this.path.startsWith('/') ? this.path : '/' + this.path); }
    normalize() { return makePath(this.path); }
    toFile() { return new File(this.path); }
    getFileSystem() { return fileSystem; }
    startsWith(other) {
      const text = other instanceof Path || (other && other.$path !== undefined) ? other.path : String(other);
      return this.path === text || this.path.startsWith(text.replace(/\/$/, '') + '/');
    }
    endsWith(other) {
      const text = other instanceof Path || (other && other.$path !== undefined) ? other.path : String(other);
      return this.path === text || this.path.endsWith('/' + text);
    }
    toString() { return this.path; }
    equals(other) { return !!(other && other.path === this.path); }
    hashCode() { return this.path.length; }
  }

  /* `Path` is made, not constructed: java has no `new Path()`, and the objects carry
   * `$path` so a jar that hands one back reads it the same way */
  function makePath(path) {
    const made = new Path(path);
    made.$path = made.path;
    return made;
  }

  const stream = (text, reader) => ({ $stream: text, read: () => reader.releaseString(), close: () => {}, readLine: () => null, releaseString: () => text });

  /** `java.nio.file.Files`: the static half a mod uses around a config file */
  const Files = {
    exists: path => exists(pathOf(path)),
    notExists: path => !exists(pathOf(path)),
    isDirectory: path => isDir(pathOf(path)),
    isRegularFile: path => isFile(pathOf(path)),
    isReadable: () => true,
    isWritable: () => true,
    createDirectories: path => { mkdirs(pathOf(path)); return makePath(pathOf(path)); },
    createDirectory: path => { mkdirs(pathOf(path)); return makePath(pathOf(path)); },
    createFile: path => {
      const target = pathOf(path);
      if (exists(target)) return makePath(target);
      mkdirs(target.slice(0, target.lastIndexOf('/')) || '/');
      nodes.set(target, { text: '' });
      return makePath(target);
    },
    delete: path => { nodes.delete(pathOf(path)); return undefined; },
    deleteIfExists: path => nodes.delete(pathOf(path)),
    size: path => {
      const node = nodes.get(pathOf(path));
      return node && !node.dir ? String(node.text || '').length : 0;
    },
    readAllLines: path => String((nodes.get(pathOf(path)) || {}).text || '').split(/\r?\n/),
    readAllBytes: path => {
      const text = String((nodes.get(pathOf(path)) || {}).text || '');
      const out = new Array(text.length);
      for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
      return out;
    },
    readString: path => String((nodes.get(pathOf(path)) || {}).text || ''),
    write: (path, bytes) => {
      const target = pathOf(path);
      const text = Array.isArray(bytes) ? bytes.map(b => String.fromCharCode(b & 0xff)).join('') : String(bytes);
      writeText(target, text);
      return makePath(target);
    },
    writeString: (path, text) => Files.write(path, String(text)),
    newBufferedReader: path => {
      const text = String((nodes.get(pathOf(path)) || {}).text || '');
      const lines = text.split(/\r?\n/);
      let at = 0;
      return {
        readLine: () => (at < lines.length ? lines[at++] : null),
        close: () => {},
        $reader: true
      };
    },
    newInputStream: path => {
      const text = String((nodes.get(pathOf(path)) || {}).text || '');
      let at = 0;
      return {
        read: () => (at < text.length ? text.charCodeAt(at++) & 0xff : -1),
        close: () => {},
        $stream: text
      };
    },
    newBufferedWriter: path => {
      const chunks = [];
      return {
        write: value => { chunks.push(String(value)); },
        newLine: () => { chunks.push('\n'); },
        flush: () => { Files.write(path, chunks.join('')); },
        close: () => { Files.write(path, chunks.join('')); },
        append: value => { chunks.push(String(value)); return undefined; }
      };
    },
    newOutputStream: path => {
      const socket = { text: '', write: value => { socket.text += String.fromCharCode(value); }, close: () => Files.write(path, socket.text) };
      return socket;
    },
    copy: (from, to) => {
      const node = nodes.get(pathOf(from));
      if (node) nodes.set(pathOf(to), { text: node.text });
      return makePath(pathOf(to));
    },
    move: (from, to) => Files.copy(from, to),
    list: dir => childrenOf(pathOf(dir)).map(makePath),
    walk: dir => {
      const out = [];
      const base = pathOf(dir);
      nodes.forEach((_, path) => { if (path === base || path.startsWith(base + '/')) out.push(makePath(path)); });
      return { $stream: out, forEach: fn => out.forEach(fn), toArray: () => out.slice() };
    },
    lines: path => ({ $stream: String((nodes.get(pathOf(path)) || {}).text || '').split(/\r?\n/) })
  };

  function pathOf(value) {
    if (value === null || value === undefined) return home;
    if (typeof value === 'string') return resolve(value);
    if (value.$path !== undefined) return resolve(value.$path);
    if (value.path !== undefined) return resolve(value.path);
    return resolve(String(value));
  }

  /* ---------- java.nio.file.WatchService ----------
   * A mod that reloads its config when the file changes watches the directory. There
   * is no second thread here to deliver events, but the objects have to exist and
   * answer: `register` hands back a key, and `poll` reports the keys that changed
   * since the last poll. `take` answers what is waiting instead of blocking, because
   * blocking would stop the only thread this port has. */
  const watchers = [];

  function createWatchService() {
    const keys = new Map();
    const watcher = {
      $javaClass: 'java.nio.file.WatchService',
      $keys: keys,
      register(path, kinds) {
        let key = keys.get(pathOf(path));
        if (!key) {
          key = {
            $javaClass: 'java.nio.file.WatchKey',
            $path: pathOf(path),
            $kinds: kinds || [],
            $events: [],
            pollEvents() { const events = key.$events; key.$events = []; return { $stream: events, iterator: () => ({ $stream: events, hasNext: () => events.length > 0, next: () => events.shift() }), size: () => events.length }; },
            reset() { return true; },
            isValid() { return true; },
            cancel() { keys.delete(key.$path); return true; },
            watchable() { return makePath(key.$path); }
          };
          keys.set(key.$path, key);
        } else if (kinds) {
          key.$kinds = kinds;
        }
        return key;
      },
      poll() {
        const changed = [...keys.values()].find(key => key.$events.length > 0);
        return changed || null;
      },
      /* no blocking: what is waiting, or null */
      take() { return watcher.poll(); },
      close() { keys.clear(); },
      $notify(path) {
        const target = pathOf(path);
        keys.forEach(key => {
          if (target === key.$path || target.indexOf(key.$path + '/') === 0) {
            key.$events.push({ kind: 'ENTRY_MODIFY', context: () => makePath(target) });
          }
        });
      }
    };
    watchers.push(watcher);
    return watcher;
  }

  /** tell every open watch service that a path changed */
  function notifyWatchers(path) {
    watchers.forEach(watcher => watcher.$notify(path));
  }

  const fileSystem = {
    $javaClass: 'java.nio.file.FileSystem',
    newWatchService: () => createWatchService(),
    getPath: (first, rest) => makePath([first].concat(Array.isArray(rest) ? rest : []).join('/')),
    getSeparator: () => '/',
    isOpen: () => true,
    close: () => undefined,
    supportedFileAttributeViews: () => new Set(['basic']),
    getRootDirectories: () => [],
    provider: () => ({ $javaClass: 'java.nio.file.spi.FileSystemProvider' })
  };

  /* ---------- java.io: readers and writers ----------
   * A mod serialises its config with a `FileWriter` and reads it back with a
   * `FileReader`; the character stream is the interface, so these are the same
   * object shape (`write`, `append`, `flush`, `close` / `read`, `readLine`) and
   * the runtime dispatches the declared owner's methods onto them. */
  function readText(path) {
    const node = nodes.get(pathOf(path));
    return node && !node.dir ? String(node.text || '') : '';
  }
  function writeText(path, text) {
    const target = pathOf(path);
    const at = target.lastIndexOf('/');
    mkdirs(at > 0 ? target.slice(0, at) : '/');
    nodes.set(target, { text: String(text) });
    writes.push({ path: target, text: String(text) });
    notifyWatchers(target);
    if (typeof opts.onWrite === 'function') {
      try { opts.onWrite(target, String(text)); } catch (e) { /* storage is best effort */ }
    }
  }

  function textOf(value, off, len) {
    if (Array.isArray(value)) return value.slice(off || 0, off === undefined ? undefined : (off + (len === undefined ? value.length : len)))
      .map(c => String.fromCharCode(c)).join('');
    return String(value);
  }

  function writer(path, base) {
    const chunks = [];
    const sink = {
      $javaClass: base || 'java.io.Writer',
      $path: path === undefined ? null : pathOf(path),
      write: (value, off, len) => {
        if (typeof value === 'number') chunks.push(String.fromCharCode(value));
        else chunks.push(textOf(value, off, len));
        return sink;
      },
      append: (value, off, len) => sink.write(value, off, len),
      print: value => { chunks.push(String(value)); },
      println: value => { chunks.push(String(value) + '\n'); },
      newLine: () => { chunks.push('\n'); },
      flush: () => { if (sink.$path) writeText(sink.$path, chunks.join('')); },
      close: () => { sink.flush(); },
      toString: () => chunks.join(''),
      $chunks: chunks
    };
    return sink;
  }

  function reader(path) {
    const text = path === undefined ? '' : readText(path);
    let at = 0;
    const source = {
      $javaClass: 'java.io.Reader',
      $path: path === undefined ? null : pathOf(path),
      read: (buffer, off, len) => {
        if (buffer === undefined) return at < text.length ? text.charCodeAt(at++) : -1;
        const count = Math.min(len === undefined ? buffer.length : len, text.length - at);
        for (let i = 0; i < count; i++) buffer[(off || 0) + i] = text.charCodeAt(at + i);
        at += count;
        return count > 0 ? count : -1;
      },
      readLine: () => {
        if (at >= text.length) return null;
        const end = text.indexOf('\n', at);
        const stop = end < 0 ? text.length : end;
        const line = text.slice(at, stop).replace(/\r$/, '');
        at = end < 0 ? text.length : end + 1;
        return line;
      },
      ready: () => at < text.length,
      markSupported: () => true,
      skip: n => { at += n; return n; },
      mark: () => { source.$mark = at; },
      reset: () => { at = source.$mark || 0; },
      close: () => {},
      getText: () => text,
      readString: () => text,
      readAll: () => text
    };
    return source;
  }

  /** the `java.io` classes a mod constructs by name; args are already unwrapped */
  const IO = {
    'java.io.FileWriter': (args) => writer(args[0], 'java.io.FileWriter'),
    'java.io.FileOutputStream': (args) => writer(args[0], 'java.io.FileOutputStream'),
    'java.io.OutputStreamWriter': (args) => writer(args[0] && args[0].$path, 'java.io.OutputStreamWriter'),
    'java.io.BufferedWriter': (args) => (args[0] && typeof args[0].write === 'function' ? args[0] : writer(null, 'java.io.BufferedWriter')),
    'java.io.PrintWriter': (args) => (args[0] && typeof args[0].write === 'function' ? args[0] : writer(args[0], 'java.io.PrintWriter')),
    'java.io.PrintStream': (args) => writer(args[0] && args[0].$path, 'java.io.PrintStream'),
    'java.io.StringWriter': () => writer(null, 'java.io.StringWriter'),
    'java.io.CharArrayWriter': () => writer(null, 'java.io.CharArrayWriter'),
    'java.io.StringReader': (args) => {
      const source = reader(undefined);
      const text = String(args[0] === undefined || args[0] === null ? '' : args[0]);
      let at = 0;
      source.$javaClass = 'java.io.StringReader';
      source.readLine = () => {
        if (at >= text.length) return null;
        const end = text.indexOf('\n', at);
        const stop = end < 0 ? text.length : end;
        const line = text.slice(at, stop).replace(/\r$/, '');
        at = end < 0 ? text.length : end + 1;
        return line;
      };
      source.read = (buffer, off, len) => {
        if (buffer === undefined) return at < text.length ? text.charCodeAt(at++) : -1;
        const count = Math.min(len === undefined ? buffer.length : len, text.length - at);
        for (let i = 0; i < count; i++) buffer[(off || 0) + i] = text.charCodeAt(at + i);
        at += count;
        return count > 0 ? count : -1;
      };
      source.ready = () => at < text.length;
      source.skip = n => { const step = Math.min(Number(n) || 0, text.length - at); at += step; return step; };
      source.getText = () => text;
      source.readString = () => text;
      source.readAll = () => text;
      return source;
    },
    'java.io.FileReader': (args) => reader(args[0]),
    'java.io.FileInputStream': (args) => reader(args[0]),
    'java.io.BufferedReader': (args) => {
      const inner = args[0];
      if (!inner) return reader(undefined);
      const source = reader(undefined);
      source.readLine = () => (typeof inner.readLine === 'function' ? inner.readLine() : null);
      source.read = (buffer, off, len) => inner.read(buffer, off, len);
      source.getText = () => (inner.getText ? inner.getText() : '');
      source.close = () => (inner.close ? inner.close() : undefined);
      source.markSupported = () => true;
      source.mark = () => (inner.mark ? inner.mark() : undefined);
      source.reset = () => (inner.reset ? inner.reset() : undefined);
      return source;
    },
    'java.io.InputStreamReader': (args) => (args[0] && typeof args[0].readLine === 'function' ? args[0] : reader(undefined)),
    'java.io.ByteArrayOutputStream': () => {
      const sink = writer(null, 'java.io.ByteArrayOutputStream');
      sink.toByteArray = () => sink.toString().split('').map(c => c.charCodeAt(0) & 0xff);
      return sink;
    }
  };

  /* the game directory and its config folder exist before any mod looks */
  mkdirs(home);
  mkdirs(home + '/config');

  return {
    File,
    Path,
    makePath,
    Files,
    pathOf,
    home: () => new File(home),
    IO,
    fileSystem,
    createWatchService,
    readText,
    writeText,
    writer,
    reader,
    /** read the text a mod wrote, for the page to persist and a test to assert on */
    text: path => String((nodes.get(pathOf(path)) || {}).text || ''),
    entries: () => [...nodes.keys()].sort(),
    writes: () => writes.slice(),
    reset: () => nodes.clear()
  };
}

module.exports = { createFileSystem, normalise };
