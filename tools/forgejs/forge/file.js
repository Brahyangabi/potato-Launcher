/* A `java.io.File` the loader can hand to `Configuration`.
 *
 * Forge's Configuration reads and writes a real file synchronously. The page
 * has IndexedDB, which is asynchronous, so the split is: the caller loads the
 * text before constructing the configuration, and every write is handed back
 * through `onWrite` (which may be an IndexedDB put that nobody awaits, exactly
 * like a filesystem flush). Tests use a plain object instead and assert on the
 * text directly.
 */

function memoryFile(name, content = '') {
  let text = String(content);
  let exists = !!content;
  const writes = [];
  return {
    name,
    exists: () => exists,
    createNewFile: () => { exists = true; return true; },
    canWrite: () => true,
    getAbsolutePath: () => name,
    /* sync read, like BufferedReader over a File that already exists */
    read: () => text,
    write: next => {
      text = String(next);
      exists = true;
      writes.push(text);
    },
    written: () => writes,
    lastWrite: () => (writes.length ? writes[writes.length - 1] : null)
  };
}

/**
 * File backed by whatever the page uses for storage: `read()` returns the
 * content the store gave us before construction, `write(text)` calls `onWrite`
 * so the store can persist it.
 *
 *   const store = { get: k => idb.get(k), set: (k, v) => idb.put(v, k) };
 *   const file = storeFile('config/appleskin.cfg', await store.get(key),
 *                          text => store.set(key, text));
 */
function storeFile(name, content, onWrite) {
  const file = memoryFile(name, content == null ? '' : content);
  const write = file.write;
  file.write = next => {
    write(next);
    if (typeof onWrite === 'function') onWrite(String(next));
  };
  return file;
}

module.exports = { memoryFile, storeFile };
