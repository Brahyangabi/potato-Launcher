/* What a Forge jar says about itself, read in the page.
 *
 * Forge's mod list is built from metadata, not from running anything: `mcmod.info`
 * at the root of the jar, written by the build, or — when a mod is older or was
 * built by hand — the `@Mod` annotation inside the main class. This reads the
 * first, which is what both sample jars ship and what every Forge 1.12 mod is
 * expected to have, and reports the second shape as missing instead of inventing
 * a name.
 *
 * Everything here works on a Map<name, Uint8Array>: the zip is opened by
 * `readBytes` (central directory by hand, inflate by DecompressionStream), so the
 * parsing below is the same code in the page and in the node test.
 */
(function (root) {
  'use strict';

  var SIG_CENTRAL = 0x02014b50;
  var SIG_LOCAL = 0x04034b50;
  var SIG_EOCD = 0x06054b50;

  function viewOf(bytes) {
    if (bytes instanceof DataView) return bytes;
    if (bytes.byteOffset !== undefined && bytes.buffer) {
      return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    return new DataView(bytes);
  }

  /* ---------- zip ---------- */

  function findEocd(dv, length) {
    var stop = Math.max(0, length - 66000);
    for (var at = length - 22; at >= stop; at--) {
      if (dv.getUint32(at, true) === SIG_EOCD) return at;
    }
    return -1;
  }

  function directory(bytes) {
    var dv = viewOf(bytes);
    var eocd = findEocd(dv, dv.byteLength);
    if (eocd < 0) throw new Error('not a zip: no end-of-central-directory record');
    var count = dv.getUint16(eocd + 10, true);
    var at = dv.getUint32(eocd + 16, true);
    var out = [];
    for (var i = 0; i < count; i++) {
      if (dv.getUint32(at, true) !== SIG_CENTRAL) throw new Error('corrupt central directory at ' + at);
      var method = dv.getUint16(at + 10, true);
      var compressed = dv.getUint32(at + 20, true);
      var size = dv.getUint32(at + 24, true);
      var nameLen = dv.getUint16(at + 28, true);
      var extraLen = dv.getUint16(at + 30, true);
      var commentLen = dv.getUint16(at + 32, true);
      var local = dv.getUint32(at + 42, true);
      var name = '';
      for (var c = 0; c < nameLen; c++) name += String.fromCharCode(dv.getUint8(at + 46 + c));
      out.push({ name: name, method: method, compressed: compressed, size: size, local: local });
      at += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  async function inflateRaw(chunk) {
    if (typeof DecompressionStream !== 'function') throw new Error('this browser has no DecompressionStream');
    var stream = new Blob([chunk]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Read one entry. Stored entries are sliced, deflated ones go through the browser. */
  async function entryBytes(bytes, records, entry) {
    var dv = viewOf(bytes);
    if (dv.getUint32(entry.local, true) !== SIG_LOCAL) throw new Error('bad local header for ' + entry.name);
    var nameLen = dv.getUint16(entry.local + 26, true);
    var extraLen = dv.getUint16(entry.local + 28, true);
    var start = entry.local + 30 + nameLen + extraLen;
    var raw = new Uint8Array(bytes.buffer || bytes, (bytes.byteOffset || 0) + start, entry.compressed);
    if (entry.method === 0) return raw.slice();
    if (entry.method === 8) return inflateRaw(raw);
    throw new Error('entry ' + entry.name + ' uses compression method ' + entry.method);
  }

  /** The whole jar as a Map<name, Uint8Array>. Directories and unsupported entries are skipped. */
  async function unzip(bytes) {
    var records = directory(bytes);
    var files = new Map();
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.name.charAt(r.name.length - 1) === '/') continue;
      try {
        files.set(r.name, await entryBytes(bytes, records, r));
      } catch (e) {
        /* keep the name; a mod that ships one unreadable entry still lists */
        files.set(r.name, null);
      }
    }
    return files;
  }

  /* ---------- mcmod.info ---------- */

  function text(bytes) {
    if (!bytes) return '';
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  }

  function find(files, want) {
    var names = files.keys ? Array.from(files.keys()) : Object.keys(files);
    var lower = want.toLowerCase();
    for (var i = 0; i < names.length; i++) {
      if (names[i].toLowerCase() === lower) return names[i];
    }
    for (i = 0; i < names.length; i++) {
      if (names[i].toLowerCase().slice(-lower.length - 1) === '/' + lower) return names[i];
    }
    return null;
  }

  function asText(v) {
    if (v === null || v === undefined) return '';
    if (Array.isArray(v)) return v.join('\n');
    return String(v);
  }

  function asList(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v.map(String);
    return String(v).split(/[,;]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function normalise(raw, jarName) {
    var mod = {
      id: asText(raw.modid || raw.modId || raw.id) || null,
      name: asText(raw.name) || null,
      version: asText(raw.version) || null,
      description: asText(raw.description),
      credits: asText(raw.credits),
      authors: asList(raw.authorList || raw.authors || raw.author),
      mcversion: asText(raw.mcversion || raw.acceptedMinecraftVersions) || null,
      url: asText(raw.url) || null,
      logoFile: asText(raw.logoFile) || null,
      jar: jarName
    };
    if (!mod.name) mod.name = mod.id || jarName.replace(/\.jar$/i, '');
    return mod;
  }

  /** mcmod.info in either shape: a list, `{ modList: [...] }`, or one object. */
  function modsFromInfo(json, jarName) {
    var list = [];
    if (Array.isArray(json)) list = json;
    else if (json && Array.isArray(json.modList)) list = json.modList;
    else if (json && typeof json === 'object') list = [json];
    return list.filter(function (m) { return m && typeof m === 'object'; }).map(function (m) {
      return normalise(m, jarName);
    });
  }

  function logoDataUrl(files, name) {
    if (!name) return null;
    var key = find(files, name);
    if (!key) return null;
    var bytes = files.get ? files.get(key) : files[key];
    if (!bytes || bytes.length > 65536) return null;
    var type = /\.jpe?g$/i.test(name) ? 'image/jpeg' : 'image/png';
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    try {
      return 'data:' + type + ';base64,' + btoa(binary);
    } catch (e) {
      return null;
    }
  }

  /* ---------- the entry points ---------- */

  /**
   * Metadata for one jar, from an already-opened file map.
   * @returns {{jar: string, mods: object[], note: string|null}}
   */
  /**
   * What a jar would contribute to a resource pack: the files under its own
   * namespace, counted by type. Forge exposes these to the client as one
   * `FMLFileResourcePack` per mod jar, always enabled and not shown in the
   * Resource Packs screen — so this count is what the client would gain, and it is
   * the number worth showing while nothing reads them yet.
   */
  function resourceCounts(files, namespace) {
    var ns = String(namespace || '').toLowerCase();
    if (!ns) return { assets: 0, data: 0, textures: 0, lang: 0 };
    var out = { assets: 0, data: 0, textures: 0, lang: 0 };
    var names = [];
    if (Object.prototype.toString.call(files) === '[object Array]') names = files.slice();
    else if (files && typeof files.forEach === 'function') files.forEach(function (v, k) { names.push(k); });
    else if (files && typeof files.keys === 'function') names = Array.from(files.keys());
    else if (files) names = Object.keys(files);
    names.forEach(function (name) {
      var lower = String(name).toLowerCase();
      if (lower.charAt(lower.length - 1) === '/') return;   /* directory entry, not a file */
      if (lower.indexOf('assets/' + ns + '/') === 0) {
        out.assets++;
        if (lower.indexOf('assets/' + ns + '/textures/') === 0) out.textures++;
        if (lower.indexOf('assets/' + ns + '/lang/') === 0) out.lang++;
      } else if (lower.indexOf('data/' + ns + '/') === 0) {
        out.data++;
      }
    });
    return out;
  }

  /**
   * The mod's main class, from Forge's own annotation cache.
   *
   * A jar built with ForgeGradle carries `META-INF/fml_cache_annotation.json`, which
   * is exactly what FML reads to find `@Mod` classes without opening every class
   * file. Using it means discovery here agrees with discovery in the game, and costs
   * one small entry.
   */
  function mainClassFrom(files) {
    var first = cacheModClasses(files)[0];
    return first ? first.name : null;
  }

  function metaFromFiles(files, jarName) {
    var infoName = find(files, 'mcmod.info');
    if (!infoName) {
      return {
        jar: jarName,
        mods: [{
          id: null,
          name: jarName.replace(/\.jar$/i, ''),
          version: null,
          description: '',
          credits: '',
          authors: [],
          mcversion: null,
          url: null,
          logoFile: null,
          jar: jarName,
          resources: resourceCounts(files, jarName.replace(/\.jar$/i, ''))
        }],
        note: 'no mcmod.info in this jar'
      };
    }
    var json;
    try {
      json = JSON.parse(text(files.get ? files.get(infoName) : files[infoName]));
    } catch (e) {
      return {
        jar: jarName,
        mods: [{ id: null, name: jarName.replace(/\.jar$/i, ''), version: null, description: '',
          credits: '', authors: [], mcversion: null, url: null, logoFile: null, jar: jarName,
          resources: resourceCounts(files, jarName.replace(/\.jar$/i, '')) }],
        note: 'mcmod.info is not valid JSON'
      };
    }
    var mods = modsFromInfo(json, jarName);
    var mainClass = mainClassFrom(files);
    mods.forEach(function (m) {
      m.logo = logoDataUrl(files, m.logoFile);
      m.resources = resourceCounts(files, m.id);
      m.mainClass = mainClass;
    });
    return { jar: jarName, mods: mods, note: mods.length ? null : 'mcmod.info lists no mods' };
  }

  /**
   * Read a jar's metadata without unpacking the jar.
   *
   * A mod jar is mostly classes: inflating all of them to look at one JSON file
   * would cost seconds on a large mod. So the directory is read, and only the two
   * entries that matter are inflated.
   */
  /* The @Mod annotation, as it sits in a class file's constant pool: the one fact
   * that says which class a jar's `@Mod` is. The annotation cache names it cheaply,
   * but not every jar ships one (both Mixin-built jars in this repository do not),
   * and "no main class" then means "this port will not run a jar it could run". */
  var MOD_ANNOTATION = (function () {
    var out = [];
    var text = 'Lnet/minecraftforge/fml/common/Mod;';
    for (var i = 0; i < text.length; i++) out.push(text.charCodeAt(i));
    return out;
  })();

  function containsBytes(haystack, needle) {
    var limit = haystack.length - needle.length;
    outer: for (var i = 0; i <= limit; i++) {
      for (var j = 0; j < needle.length; j++) {
        if (haystack[i + j] !== needle[j]) continue outer;
      }
      return true;
    }
    return false;
  }

  /* The `@Mod` annotation's descriptor, as a class file's constant pool holds it.
   * Class files are big-endian throughout; the zip around them is little-endian. */
  var MOD_DESC = 'Lnet/minecraftforge/fml/common/Mod;';

  /* Read one element_value from a class file's RuntimeVisibleAnnotations: returns the
   * string it holds (for `s`), and where the next element starts. Every other tag
   * is skipped by its size, so only the strings we need are decoded. */
  function readElementValue(dv, data, at, utf) {
    var tag = String.fromCharCode(dv.getUint8(at));
    if (tag === 's') return { value: utf[dv.getUint16(at + 1)] || null, next: at + 3 };
    if (tag === 'e') return { value: null, next: at + 5 };
    if (tag === '@') return { value: null, next: skipAnnotation(dv, data, at + 1, utf) };
    if (tag === '[') {
      var n = dv.getUint16(at + 1), p = at + 3;
      for (var i = 0; i < n; i++) p = readElementValue(dv, data, p, utf).next;
      return { value: null, next: p };
    }
    return { value: null, next: at + 3 };   /* B C D F I J S Z c: a constant index */
  }

  function skipAnnotation(dv, data, at, utf) {
    var pairs = dv.getUint16(at + 2), p = at + 4;
    for (var i = 0; i < pairs; i++) p = readElementValue(dv, data, p + 2, utf).next;
    return p;
  }

  /* The modid of a class's `@Mod` annotation, read from the class file itself.
   * Returns null when the class has no `@Mod` annotation (it only names the
   * descriptor, as a reference does), and { modid: null } when the bytes are not a
   * class file this reader understands: such a class may still be the mod. */
  function modAnnotationOf(data) {
    try {
      var dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      if (dv.getUint32(0, false) !== 0xCAFEBABE) return { modid: null };
      var count = dv.getUint16(8), at = 10;
      var utf = new Array(count);
      for (var i = 1; i < count; i++) {
        var tag = dv.getUint8(at); at += 1;
        if (tag === 1) { var len = dv.getUint16(at); utf[i] = text(data.subarray(at + 2, at + 2 + len)); at += 2 + len; }
        else if (tag === 3 || tag === 4 || tag === 9 || tag === 10 || tag === 11 || tag === 12 || tag === 17 || tag === 18) at += 4;
        else if (tag === 5 || tag === 6) { at += 8; i++; }
        else if (tag === 7 || tag === 8 || tag === 16 || tag === 19 || tag === 20) at += 2;
        else if (tag === 15) at += 3;
        else return { modid: null };
      }
      at += 6;                                       /* access, this, super */
      at += 2 + 2 * dv.getUint16(at);          /* interfaces */
      for (var part = 0; part < 2; part++) {         /* fields, then methods */
        var members = dv.getUint16(at); at += 2;
        for (var m = 0; m < members; m++) {
          at += 6;
          var attrs = dv.getUint16(at); at += 2;
          for (var a = 0; a < attrs; a++) at += 6 + dv.getUint32(at + 2);
        }
      }
      var classAttrs = dv.getUint16(at); at += 2;
      for (var k = 0; k < classAttrs; k++) {
        var nameIdx = dv.getUint16(at), size = dv.getUint32(at + 2), body = at + 6;
        if (utf[nameIdx] === 'RuntimeVisibleAnnotations') {
          var n = dv.getUint16(body), p = body + 2;
          for (var j = 0; j < n; j++) {
            var type = utf[dv.getUint16(p)];
            if (type === MOD_DESC) {
              var pairs = dv.getUint16(p + 2), q = p + 4, modid = null;
              for (var x = 0; x < pairs; x++) {
                var name = utf[dv.getUint16(q)];
                var v = readElementValue(dv, data, q + 2, utf);
                if (name === 'modid') modid = v.value;
                q = v.next;
              }
              return { modid: modid };
            }
            p = skipAnnotation(dv, data, p, utf);
          }
          return null;
        }
        at = body + size;
      }
      return null;
    } catch (e) {
      return { modid: null };
    }
  }

  /**
   * The `@Mod` classes in a jar, read from their class files: [{ name, modid }].
   * Only classes that carry the annotation count. A class that merely names the
   * descriptor (a reference) is not a mod, and used to be counted as one.
   * `unreadable` lists the classes that name the descriptor but could not be read,
   * so a caller can say that rather than "no @Mod class".
   */
  async function modClassEntries(bytes, records, readEntry) {
    var classes = [], unreadable = [];
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (!/\.class$/i.test(r.name) || /(^|\/)module-info\.class$/i.test(r.name)) continue;
      var data;
      try { data = await readEntry(bytes, records, r); } catch (e) { data = null; }
      if (!data) { unreadable.push(r.name); continue; }
      if (!containsBytes(data, MOD_ANNOTATION)) continue;
      var ann = modAnnotationOf(data);
      if (!ann) continue;
      classes.push({ name: r.name.replace(/\.class$/i, '').replace(/\//g, '.'), modid: ann.modid });
    }
    return { classes: classes, unreadable: unreadable };
  }

  /** The names of the `@Mod` classes in a jar (the shape this module has always had). */
  async function modClasses(bytes, records, readEntry) {
    return (await modClassEntries(bytes, records, readEntry)).classes.map(function (c) { return c.name; });
  }

  /* The `@Mod` classes the annotation cache names, with their modids. */
  function cacheModClasses(files) {
    var cacheName = find(files, 'META-INF/fml_cache_annotation.json');
    if (!cacheName) return [];
    var raw = files.get ? files.get(cacheName) : files[cacheName];
    var json;
    try { json = JSON.parse(text(raw)); } catch (e) { return []; }
    var out = [];
    Object.keys(json || {}).forEach(function (className) {
      var annotations = (json[className] && json[className].annotations) || [];
      for (var i = 0; i < annotations.length; i++) {
        if (String(annotations[i].name || '') === MOD_DESC) {
          var id = annotations[i].values && annotations[i].values.modid;
          out.push({ name: String(className).replace(/\//g, '.'), modid: id && id.value != null ? String(id.value) : null });
          break;
        }
      }
    });
    return out;
  }

  /**
   * Which `@Mod` class is which mod. FML pairs them by modid: a jar can carry more
   * than one `@Mod` class (a mod that bundles another, or a class that is annotated
   * in a helper), and the class whose modid is the mod's is that mod's class. A jar
   * with a single `@Mod` class is that mod, as it always was. Anything left over is
   * not guessed: the mod says why it has no class, and the game shows that reason.
   */
  function assignMainClasses(mods, found) {
    var listed = found.map(function (c) { return c.name; }).join(', ');
    mods.forEach(function (m) {
      var id = m.id == null ? null : String(m.id);
      if (id == null) return;
      var exact = found.filter(function (c) { return c.modid === id; });
      var loose = exact.length ? exact : found.filter(function (c) {
        return c.modid != null && c.modid.toLowerCase() === id.toLowerCase();
      });
      if (loose.length === 1) m.mainClass = loose[0].name;
      else if (loose.length > 1) m.modClassNote = 'more than one @Mod class has modid "' + id + '" (' + loose.map(function (c) { return c.name; }).join(', ') + '), so none is chosen';
    });
    if (found.length === 1 && !mods.some(function (m) { return m.mainClass; }) && mods.length) {
      mods[0].mainClass = found[0].name;
    }
    mods.forEach(function (m) {
      if (m.mainClass || m.modClassNote) return;
      m.modClassNote = found.length
        ? 'this jar has ' + found.length + ' @Mod class' + (found.length === 1 ? '' : 'es') + ' (' + listed + '), none with modid "' + m.id + '"'
        : 'no @Mod class found in this jar';
    });
    return mods;
  }

  async function readBytes(bytes, jarName) {
    var records = directory(bytes);
    var byName = new Map();
    records.forEach(function (r) { byName.set(r.name.toLowerCase(), r); });

    var pick = function (want) {
      if (byName.has(want.toLowerCase())) return byName.get(want.toLowerCase());
      var found = null;
      byName.forEach(function (r, name) {
        if (!found && name.slice(-want.length - 1) === '/' + want.toLowerCase()) found = r;
      });
      return found;
    };

    var infoEntry = pick('mcmod.info');
    if (!infoEntry) return metaFromFiles(new Map(), jarName);

    var infoBytes;
    try {
      infoBytes = await entryBytes(bytes, records, infoEntry);
    } catch (e) {
      return {
        jar: jarName,
        mods: [{ id: null, name: jarName.replace(/\.jar$/i, ''), version: null, description: '',
          credits: '', authors: [], mcversion: null, url: null, logoFile: null, jar: jarName,
          resources: resourceCounts(files, jarName.replace(/\.jar$/i, '')) }],
        note: 'mcmod.info could not be read: ' + (e && e.message ? e.message : e)
      };
    }

    var files = new Map([['mcmod.info', infoBytes]]);
    var parsed = metaFromFiles(files, jarName);

    /* metaFromFiles only had mcmod.info, so the resource counts come from the
     * directory listing, which costs nothing extra */
    var entryNames = records.map(function (r) { return r.name; });
    parsed.mods.forEach(function (m) {
      m.resources = resourceCounts(entryNames, m.id || jarName.replace(/\.jar$/i, ''));
    });

    /* the annotation cache is a few KB and names every @Mod class with its modid */
    var found = [];
    var cacheEntry = pick('META-INF/fml_cache_annotation.json');
    if (cacheEntry) {
      try {
        var cacheMap = new Map([['META-INF/fml_cache_annotation.json',
          await entryBytes(bytes, records, cacheEntry)]]);
        found = cacheModClasses(cacheMap);
      } catch (e) { /* a broken cache is not worth failing the mod over */ }
    }

    /* no cache, or a cache that names none: read the class files instead */
    var unreadable = [];
    if (!found.length) {
      try {
        var scanned = await modClassEntries(bytes, records, entryBytes);
        found = scanned.classes;
        unreadable = scanned.unreadable;
      } catch (e) { /* a scan that fails leaves mainClass unset */ }
    }

    assignMainClasses(parsed.mods, found);
    if (found.length > 1) parsed.modClasses = found.map(function (c) { return c.name; });
    /* a jar whose @Mod classes cannot be told apart is said so, once, in the notes;
     * a library with no @Mod class at all is not a problem and says nothing here */
    var stuck = parsed.mods.filter(function (m) { return !m.mainClass && m.modClassNote; });
    if (stuck.length && found.length > 1 && !parsed.note) parsed.note = stuck[0].modClassNote;
    if (!found.length && unreadable.length && !parsed.note) {
      parsed.note = unreadable.length + ' class file' + (unreadable.length === 1 ? ' names' : 's name')
        + ' the @Mod annotation but cannot be read, so no @Mod class is known';
    }

    /* A Mixin mod injects into the game's own bytecode at class-load time. This port
     * hands a jar the Forge events it asks for; it does not rewrite the client's
     * classes. Saying which of the two a jar needs is the difference between "not
     * supported yet" and "broken". */
    var mixin = false;
    var manifestEntry = pick('META-INF/MANIFEST.MF');
    if (manifestEntry) {
      try {
        var manifest = text(await entryBytes(bytes, records, manifestEntry));
        if (/MixinTweaker|MixinConfigs/.test(manifest)) mixin = true;
      } catch (e) { /* an unreadable manifest is not a verdict */ }
    }
    if (!mixin) {
      mixin = records.some(function (r) { return /\.mixins\.json$/i.test(r.name); });
    }
    if (mixin) parsed.mods.forEach(function (m) { m.mixin = true; });

    /* fetch each logo by name, one entry at a time */
    for (var i = 0; i < parsed.mods.length; i++) {
      var mod = parsed.mods[i];
      if (!mod.logoFile) continue;
      var entry = pick(mod.logoFile);
      if (!entry) continue;
      try {
        var logoBytes = await entryBytes(bytes, records, entry);
        mod.logo = logoDataUrl(new Map([[mod.logoFile, logoBytes]]), mod.logoFile);
      } catch (e) { /* a broken logo is not worth failing the mod over */ }
    }
    return parsed;
  }

  root.ForgeJarMeta = {
    unzip: unzip,
    metaFromFiles: metaFromFiles,
    readBytes: readBytes,
    directory: directory,
    modClasses: modClasses,
    modClassEntries: modClassEntries
  };
})(typeof window !== 'undefined' ? window : globalThis);
