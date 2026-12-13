/**
 * The packs the game is actually drawing with, read through the game.
 *
 * A pack in this client is an `EaglerFolderResourcePack`, and it carries its own
 * reader: `$getEaglerFileIndex()` enumerates the files it holds and
 * `$getInputStream(location)` returns one of them. That is the same reader the
 * client's resource manager uses for every texture it loads, which is why it is
 * the one worth using: whatever the pack is made of, wherever the client got it
 * from, this answers with the bytes the game itself would see.
 *
 * It exists because a second reader is a second truth. Unzipping a copy of the
 * pack out of browser storage means reading a file that may not be the one the
 * client mounted — a different database, a stale copy, a pack the player has
 * since replaced — and then the sky or the rules come from a pack that is not on
 * screen. Reading through the pack object cannot drift that way: it *is* the pack.
 *
 * Everything here is defensive. The names are found by shape, not by spelling,
 * because the same method is `$getInputStream` in one build and something else in
 * the next, and a pack that cannot answer reports which part it could not do
 * rather than throwing into the caller's frame.
 */

/**
 * Every key of an object, inherited ones included.
 *
 * The client's pack methods are installed on the instance's prototype chain, not as
 * own properties, so `Object.keys` reports a pack with no reader at all: every
 * mounted pack came back as unreadable for exactly that reason.
 */
function keysOf(obj) {
  const seen = [];
  const add = (key) => { if (seen.indexOf(key) < 0) seen.push(key); };
  try { Object.keys(obj).forEach(add); } catch (e) { /* not enumerable as own */ }
  try { for (const key in obj) add(key); } catch (e) { /* nothing inherited */ }
  return seen;
}

/** the first method of `obj` whose name matches, or null */
function methodLike(obj, pattern) {
  if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return null;
  var keys = keysOf(obj);
  for (var i = 0; i < keys.length; i++) {
    if (!pattern.test(keys[i])) continue;
    var value;
    try { value = obj[keys[i]]; } catch (e) { continue; }
    if (typeof value === 'function') return value;
  }
  return null;
}

/** the first text field of `obj` whose key matches, or null */
function textFieldLike(obj, pattern) {
  if (!obj || typeof obj !== 'object') return null;
  var keys = keysOf(obj);
  for (var i = 0; i < keys.length; i++) {
    if (!pattern.test(keys[i])) continue;
    var value;
    try { value = obj[keys[i]]; } catch (e) { continue; }
    if (typeof value === 'string' && value) return value;
  }
  return null;
}

/** anything a client returns as a list of text, as a plain array of strings */
function textsOf(value, text) {
  if (!value) return [];
  var items = null;
  if (Array.isArray(value)) items = value;
  else {
    /* a TeaVM `ArrayList`/`JSArray`: the data is under `$array1`/`$array` and the
     * length under `$size0`, and both are read rather than assumed */
    var holder = value.$array1 || value.$array;
    var data = holder && holder.data;
    if (Array.isArray(data)) {
      var size = typeof value.$size0 === 'number' ? value.$size0 : data.length;
      items = size < data.length ? data.slice(0, size) : data;
    }
  }
  if (!items) {
    /* a plain object keyed by path is a file index too */
    try { items = Object.keys(value); } catch (e) { return []; }
  }
  var out = [];
  for (var i = 0; i < items.length; i++) {
    var one = items[i];
    var asString = null;
    if (typeof one === 'string') asString = one;
    else if (one && typeof one === 'object') {
      asString = text(one);
    }
    if (asString) out.push(asString);
  }
  return out;
}

/**
 * One live pack, in the shape the sky and the rule reader already speak.
 *
 * @param {object} pack the client's own `IResourcePack`
 * @param {{name?: string, location?: function, text?: function}} [opts]
 *   `location` turns `domain:path` into the client's `ResourceLocation`;
 *   `text` turns a client `String` into a JS string.
 */
function createLivePack(pack, opts) {
  const options = opts || {};
  const location = typeof options.location === 'function' ? options.location : null;
  const text = typeof options.text === 'function' ? options.text : (value) => {
    if (!value) return null;
    if (typeof value === 'string') return value;
    const native = value.$nativeString;
    return typeof native === 'string' ? native : null;
  };
  const withinFrame = typeof options.withinFrame === 'function' ? options.withinFrame : () => false;
  const defer = typeof options.defer === 'function' ? options.defer : (fn) => { setTimeout(fn, 0); };
  const read = methodLike(pack, /getInputStream$/i) || methodLike(pack, /getResource$/i);
  const exists = methodLike(pack, /resourceExists$/i) || methodLike(pack, /hasResourceName$/i);
  const index = methodLike(pack, /getEaglerFileIndex$/i) || methodLike(pack, /getFileIndex$/i);
  const name = options.name
    || textFieldLike(pack, /\$displayName$|displayname|packname/i)
    || textFieldLike(pack, /resourcePackFile/i)
    || 'pack';
  let cache = null;
  let warming = false;
  /* bytes already read out of this pack, by entry name. A file is read once, and a
   * frame only ever sees what was read outside one. */
  const bytes = new Map();

  /** do the work on the next turn, and only once at a time */
  function warmLater(work) {
    if (warming) return;
    warming = true;
    defer(() => {
      warming = false;
      try { work(); } catch (e) { /* the next ask tries again */ }
      /* whatever asked during the frame was answered with nothing; the reader that
       * asked has to be told the bytes are in hand now */
      if (typeof options.onWarm === 'function') {
        try { options.onWarm(); } catch (e) { /* a report, not a requirement */ }
      }
    });
  }

  /** `assets/<domain>/<path>` for every file the pack's own index lists */
  function entries() {
    if (cache) return cache;
    if (!index) return (cache = []);
    /* Enumerating a pack is a read of the client's own filesystem. Doing it inside a
     * draw can hold the frame open -- this client stops at the loading screen when it
     * is asked for its packs mid-frame -- so the frame gets an empty list and the read
     * happens on the next turn. */
    if (withinFrame()) {
      warmLater(() => { entries(); });
      return [];
    }
    let listed = [];
    try { listed = textsOf(index.call(pack), text) || []; } catch (e) { listed = []; }
    /* an index may list `assets/minecraft/…` whole or only the part below the
     * pack root; both spellings are accepted, and a path that is already an entry
     * name is left alone */
    cache = listed.map((one) => {
      const path = String(one);
      /* whole entry names are already entry names; anything else is a path below
       * the pack root, and the game namespace is the only one a pack root omits */
      if (path.indexOf('assets/') === 0) return path;
      return 'assets/minecraft/' + path;
    });
    return cache;
  }

  /** the client's own location object for a `domain:path` */
  function at(name2) {
    if (!location) return name2;
    try { return location(name2); } catch (e) { return name2; }
  }

  const api = {
    modid: 'live:' + name,
    name,
    live: true,
    /* the pack the game mounted, not a copy of it: this is the flag that lets the
     * sky pick it and refuse everything else */
    fromGame: true,
    api: {
      read: !!read, exists: !!exists, index: !!index,
      file: textFieldLike(pack, /resourcePackFile/i),
      prefix: textFieldLike(pack, /^\$prefix$|prefix/i)
    },
    listResources(type) {
      const prefix = (type || 'assets') + '/';
      return entries().filter((one) => one.indexOf(prefix) === 0);
    },
    getResource(loc, type) {
      if (!read) return null;
      const text2 = String(loc || '');
      const cached = bytes.get(text2);
      if (cached) return cached;
      const colon = text2.indexOf(':');
      /* `domain:path` is what the pack API takes; `domain/path` is what a zip entry
       * looks like once the `assets/` prefix is off it, and both arrive here */
      let domain;
      let path;
      if (colon >= 0) {
        domain = text2.slice(0, colon);
        path = text2.slice(colon + 1);
      } else {
        const slash = text2.indexOf('/');
        domain = slash < 0 ? 'minecraft' : text2.slice(0, slash);
        path = slash < 0 ? text2 : text2.slice(slash + 1);
      }
      const entryName = 'assets/' + domain + '/' + path;
      const held = bytes.get(entryName);
      if (held) return held;
      /* same rule as the listing: a frame may use what is already in hand, never
       * start a filesystem read of its own */
      if (withinFrame()) {
        warmLater(() => { api.getResource(text2, type); });
        return null;
      }
      let readBytes = null;
      try { readBytes = read.call(pack, at(domain + ':' + path)); } catch (e) { readBytes = null; }
      if (readBytes && readBytes.length) {
        bytes.set(text2, readBytes);
        bytes.set(entryName, readBytes);
        return readBytes;
      }
      return null;
    },
    getInputStream(entryName) {
      const path = String(entryName || '');
      if (path.indexOf('assets/') !== 0) return null;
      const rest = path.slice('assets/'.length);
      return api.getResource(rest, 'assets');
    },
    hasResource(loc, type) {
      if (exists) {
        try { return !!exists.call(pack, at(loc)); } catch (e) { /* fall through */ }
      }
      return !!api.getResource(loc, type);
    },
    files: pack,
    /** how many files have really been read out of this pack */
    readCount() { return bytes.size; },
    /** the bytes in hand, if this pack has already handed them over */
    heldBytes(entryName) { return bytes.get(entryName) || null; }
  };
  return api;
}

/**
 * The live packs among the client's mounted entries.
 *
 * @param {Array<{file?: string, name?: string, pack?: object}>} mounts
 * @param {{location?: function, text?: function}} [opts]
 * @returns {object[]} packs shaped like the sky/rule reader's `IResourcePack`
 */
function fromMounts(mounts, opts) {
  const out = [];
  (mounts || []).forEach((mount) => {
    const pack = mount && mount.pack;
    if (!pack || typeof pack !== 'object') return;
    try {
      const one = createLivePack(pack, Object.assign({}, opts, { name: mount.name || undefined }));
      if (one.api.read || one.api.index) out.push(one);
    } catch (e) { /* a pack that will not answer is not a pack this can read */ }
  });
  return out;
}

module.exports = { createLivePack, fromMounts, textsOf, methodLike, keysOf };
