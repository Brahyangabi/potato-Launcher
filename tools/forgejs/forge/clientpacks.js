/* The packs the running client has on, read from the client's own objects.
 *
 * Everything else that decides which packs to open has to guess: the launcher keeps
 * one database per platform, the same folder name can exist in three of them, and a
 * build that is neither 1.8.8 nor 1.12.2 keeps its own under its own prefix. Reading
 * "the packs on the disk" and taking the first one is how a sky gets drawn from a
 * pack the player has never equipped. The client knows which packs it has on, and
 * that is the only answer worth using.
 *
 * Two routes, because the builds in this family are not named the same way:
 *
 *   * the class table — `deobf()` maps `net.minecraft.client.Minecraft` to whatever
 *     this build calls the class, and the class object carries the static
 *     `theMinecraft` field. This works before the first frame and does not depend on
 *     how the client spells anything.
 *   * the receiver of the sky call, when there is one: `RenderGlobal` holds the
 *     Minecraft instance, which holds the repository.
 *
 * Field names are matched with and without TeaVM's `$` prefix and with `_`, because
 * one build in this repo is `$mcResourcePackRepository` and another exposes plain
 * properties. A name that is not there is null, never a guess.
 *
 * Nothing here calls a client method. A TeaVM call may be a state machine that
 * yields, and this runs inside frames; reading fields cannot.
 *
 * Nor is any field name assumed. A build is free to rename a collided field
 * (`$mcResourcePackRepository7`), and one did: the class object here carries nothing
 * but TeaVM's own `$meta`/`$clinit`/`$array`, so the game's statics are bare scope
 * variables and the instance's fields are whatever the compiler called them. The
 * repository is therefore found by *shape*: an object with a field holding a list
 * whose elements mention a resource pack. That is what a pack repository is, in any
 * build that has one.
 */

/** A field of a TeaVM object under any of the spellings this family uses. */
function field(obj, name) {
  if (!obj || typeof obj !== 'object') return undefined;
  const spellings = ['$' + name, name, '_' + name];
  for (let i = 0; i < spellings.length; i++) {
    let value;
    try { value = obj[spellings[i]]; } catch (e) { continue; }
    if (value !== undefined) return value;
  }
  return undefined;
}

/** A TeaVM string is usually a native string and sometimes a `java.lang.String`. */
function asText(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  const inner = field(value, 'nativeString');
  if (typeof inner === 'string') return inner;
  if (typeof value.string === 'string') return value.string;
  try {
    const out = String(value);
    return out && out !== '[object Object]' ? out : null;
  } catch (e) {
    return null;
  }
}

/**
 * The elements of a TeaVM list, or null.
 *
 * `ArrayList` keeps its array in `$array1.data` (some builds `$array.data`), sized by
 * `$size0`; a plain JS array is accepted too. Anything else is "not a list", so the
 * caller falls back rather than reading `undefined[i]`.
 */
function elements(list) {
  if (!list) return null;
  if (Array.isArray(list)) return list;
  const holder = field(list, 'array1') || field(list, 'array');
  const data = holder && holder.data;
  if (!Array.isArray(data)) return null;
  const size = field(list, 'size0');
  if (typeof size === 'number' && size < data.length) return data.slice(0, size);
  return data;
}

/** Whether an object is the Minecraft instance: it is the one carrying a repository. */
function isMinecraft(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (field(obj, 'mcResourcePackRepository') !== undefined) return true;
  /* renamed fields: the repository is whatever holds the pack entries */
  return !!packEntriesOf(obj);
}

/**
 * The list of pack entries an object holds, under whatever name this build gave it.
 *
 * A repository is "the thing with a list of entries, each of which mentions a
 * resource pack" — and that is true whether the field is `$repositoryEntries`,
 * `repositoryEntries7` or something this port has never seen.
 *
 * @returns {{key: string, entries: any[]}|null}
 */
function packEntriesOf(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const keys = keysOf(obj);
  for (let i = 0; i < keys.length; i++) {
    let value;
    try { value = obj[keys[i]]; } catch (e) { continue; }
    const list = elements(value);
    if (!list || !list.length) continue;
    const first = list[0];
    if (!first || typeof first !== 'object') continue;
    const packs = [first, field(first, 'reResourcePack'), field(first, 'resourcePack')];
    const looksLikeAPack = packs.some(candidate => candidate && typeof candidate === 'object'
      && keysOf(candidate).some(key => /resourcepack/i.test(key)));
    if (!looksLikeAPack) continue;
    /* "the packs the player has on" and "every pack on disk" are two lists of the
     * same shape, and only one of them is an answer: reading "everything installed"
     * as "everything switched on" is exactly how a sky came from a pack the player
     * did not equip. A build that only offers the second is a build this reader
     * cannot ask, and says so. */
    if (/allentries|entriesall|all$/i.test(keys[i])) continue;
    return { key: keys[i], entries: list };
  }
  return null;
}

/** Own field names of an object, or [] — never throws on a hostile getter. */
function keysOf(obj) {
  if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return [];
  try { return Object.keys(obj); } catch (e) { return []; }
}

/**
 * The pack entries of the game, found from a root object: the root itself, or a
 * field of it (the repository), or a field of a field.
 *
 * @returns {{at: string, key: string, entries: any[]}|null}
 */
function entriesUnder(root) {
  const direct = packEntriesOf(root);
  if (direct) return { at: '<root>', key: direct.key, entries: direct.entries };
  const keys = keysOf(root);
  for (let i = 0; i < keys.length; i++) {
    let value;
    try { value = root[keys[i]]; } catch (e) { continue; }
    if (!value || typeof value !== 'object') continue;
    const hit = packEntriesOf(value);
    if (hit) return { at: keys[i], key: hit.key, entries: hit.entries };
    const inner = keysOf(value);
    for (let j = 0; j < inner.length && j < 24; j++) {
      /* the "everything installed" list is the same shape as the selection, and
       * reaching it one level down used to hand it back as if it were the answer */
      if (/allentries|entriesall|all$/i.test(inner[j])) continue;
      let deep;
      try { deep = value[inner[j]]; } catch (e) { continue; }
      if (!deep || typeof deep !== 'object') continue;
      const deeper = packEntriesOf(deep);
      if (deeper) return { at: keys[i] + '.' + inner[j], key: deeper.key, entries: deeper.entries };
    }
  }
  return null;
}

/**
 * The Minecraft instance behind an object: itself, one of its fields, or a field of
 * a field (`RenderGlobal.renderManager`, `RenderGlobal.mc`, …).
 */
function minecraftOf(renderer) {
  if (!renderer || typeof renderer !== 'object') return null;
  if (isMinecraft(renderer)) return renderer;
  let keys = [];
  try { keys = Object.keys(renderer); } catch (e) { return null; }
  for (let i = 0; i < keys.length; i++) {
    let value;
    try { value = renderer[keys[i]]; } catch (e) { continue; }
    if (isMinecraft(value)) return value;
  }
  /* one level deeper: the renderer reaches the game through its manager or its
   * world, and both are two fields away in some builds */
  for (let i = 0; i < keys.length; i++) {
    let value;
    try { value = renderer[keys[i]]; } catch (e) { continue; }
    if (!value || typeof value !== 'object') continue;
    let inner = [];
    try { inner = Object.keys(value); } catch (e) { continue; }
    for (let j = 0; j < inner.length && j < 32; j++) {
      let deep;
      try { deep = value[inner[j]]; } catch (e) { continue; }
      if (isMinecraft(deep)) return deep;
    }
  }
  return null;
}

/**
 * Every name worth trying for the game's own object.
 *
 * A static in this build is a bare scope variable named `<class>_<field>`, and
 * `lookup` is `eval` in the client's scope, so the name can be built from the class
 * table instead of guessed: `nmc_Minecraft` + `_theMinecraft`. The numeric suffixes
 * are tried too, because a name that collided gets one appended.
 */
function rootCandidates(bridge, classTable) {
  const names = [];
  const add = name => { if (name && names.indexOf(name) < 0) names.push(name); };
  /* `run.classTable` is java→js; a caller may hand over the reverse, so both are
   * read rather than trusting one direction */
  let minecraft = classTable && classTable['net.minecraft.client.Minecraft'];
  if (!minecraft && classTable) {
    const keys = Object.keys(classTable);
    for (let i = 0; i < keys.length && !minecraft; i++) {
      if (classTable[keys[i]] === 'net.minecraft.client.Minecraft') minecraft = keys[i];
    }
  }
  if (minecraft) {
    for (let i = 0; i < 4; i++) add(minecraft + '_theMinecraft' + (i ? i : ''));
    for (let i = 0; i < 4; i++) add(minecraft + '.$theMinecraft' + (i ? i : ''));
  }
  for (let i = 0; i < 4; i++) {
    add('nmc_Minecraft_theMinecraft' + (i ? i : ''));
    add('Minecraft_theMinecraft' + (i ? i : ''));
  }
  const roots = [];
  if (!bridge || typeof bridge.lookup !== 'function') return { names, roots };
  names.forEach(name => {
    let value;
    try { value = bridge.lookup(name); } catch (e) { return; }
    if (!value || typeof value !== 'object') return;
    if (roots.indexOf(value) < 0) roots.push(value);
  });
  return { names, roots };
}

/** The pack entries of a root, as `{ file, name }`, or null. */
function mountsOf(entries) {
  const out = [];
  for (let i = 0; i < entries.length && out.length < 128; i++) {
    const entry = entries[i];
    if (!entry || typeof entry !== 'object') continue;
    const pack = field(entry, 'reResourcePack') || field(entry, 'resourcePack') || entry;
    const file = textLike(pack, /resourcepack.*file|^file$/i);
    const name = textLike(pack, /displayname|packname|^name$/i);
    if (!file && !name) continue;
    /* Two strings and nothing else. The pack object is deliberately not carried:
     * calling into the client's own pack from here -- its index, its reader -- is a
     * call the client answers on its own schedule, and asking it from a page turn
     * stalls the game. What the client is asked for is the list; the bytes come from
     * the same storage the client itself reads. */
    out.push({ file, name });
  }
  return out.length ? out : null;
}

/**
 * The first text field of an object whose key matches, or null.
 *
 * The pack's own file and its display name are named differently in different builds
 * (`$resourcePackFile`, `resourcePackFile7`, `$displayName`…), so they are found by
 * what they are rather than by what they are called.
 */
function textLike(obj, pattern) {
  if (!obj || typeof obj !== 'object') return null;
  const keys = keysOf(obj);
  for (let i = 0; i < keys.length; i++) {
    if (!pattern.test(keys[i])) continue;
    let value;
    try { value = obj[keys[i]]; } catch (e) { continue; }
    const text = asText(value);
    if (text) return text;
  }
  return null;
}

/**
 * The ids in the client's own settings list — `GameSettings.resourcePacks`, which is
 * the "switched on" list in 1.12.2, as strings (`file/<folder>.zip`, `<folder>`).
 *
 * The repository's selected entries are built from this list, so when they are empty
 * this is still the answer the player's own menu wrote. It is found by shape too: an
 * object (the game settings) with a list of strings whose field is called
 * `resourcePacks` under any spelling — and *not* `incompatibleResourcePacks`, which
 * is the opposite list.
 *
 * @returns {string[]|null}
 */
function enabledIdsOf(root) {
  const keys = keysOf(root);
  for (let i = 0; i < keys.length; i++) {
    let settings;
    try { settings = root[keys[i]]; } catch (e) { continue; }
    if (!settings || typeof settings !== 'object') continue;
    const inner = keysOf(settings);
    for (let j = 0; j < inner.length; j++) {
      if (!/resourcepacks?$/i.test(inner[j]) || /incompatible/i.test(inner[j])) continue;
      let value;
      try { value = settings[inner[j]]; } catch (e) { continue; }
      const list = elements(value);
      if (!list || !list.length) continue;
      const ids = list.map(asText).filter(text => !!text);
      if (ids.length) return { ids, at: keys[i] + '.' + inner[j] };
    }
  }
  return null;
}

/** Every installed pack's entries, for when nothing says which are on. */
function installedEntriesOf(root) {
  const keys = keysOf(root);
  for (let i = 0; i < keys.length; i++) {
    let repo;
    try { repo = root[keys[i]]; } catch (e) { continue; }
    if (!repo || typeof repo !== 'object') continue;
    const inner = keysOf(repo);
    for (let j = 0; j < inner.length; j++) {
      if (!/allentries|entriesall|all$/i.test(inner[j])) continue;
      let value;
      try { value = repo[inner[j]]; } catch (e) { continue; }
      const list = elements(value);
      if (list && list.length) return { entries: list, at: keys[i] + '.' + inner[j] };
    }
  }
  return null;
}

/**
 * The packs the client has mounted: `[{ file, name }]`, or null when the client
 * cannot be asked.
 *
 * @param {object} [renderer] the RenderGlobal — its receiver, or its first argument
 * @param {{lookup?: Function, deobf?: Function}} [bridge] the epilogue's client bridge
 * @param {Record<string, string>} [classTable] java name -> js name
 */
function readMounts(renderer, bridge, classTable) {
  try {
    const roots = rootCandidates(bridge, classTable).roots.slice();
    if (renderer && typeof renderer === 'object') roots.push(renderer);
    const viaRenderer = minecraftOf(renderer);
    if (viaRenderer) roots.push(viaRenderer);
    for (let i = 0; i < roots.length; i++) {
      const root = roots[i];
      /* 1. the repository's selected entries — what the client is drawing with */
      const hit = entriesUnder(root);
      if (hit) {
        const mounts = mountsOf(hit.entries);
        if (mounts) return tagged(mounts, 'selected', hit.at + '.' + hit.key);
      }
      /* 2. the settings list those entries are built from */
      const ids = enabledIdsOf(root);
      if (ids) return tagged(ids.ids.map(id => ({ file: null, name: id })),
        'settings', ids.at);
      /* 3. everything installed — a list, but not an answer, so it is marked */
      const all = installedEntriesOf(root);
      if (all) {
        const mounts = mountsOf(all.entries);
        if (mounts) return tagged(mounts, 'installed', all.at);
      }
    }
    return null;
  } catch (e) {
    return null;
  }
}

/** An array that says where it came from; `installed` is not "switched on". */
function tagged(list, source, at) {
  list.source = source;
  list.at = at;
  return list;
}

/**
 * Why the client could not be asked, in one line — so the report can say it instead
 * of leaving "some packs were read" as the only evidence.
 *
 * @returns {string|null} null when the client *can* be asked
 */
function diagnose(renderer, bridge, classTable) {
  try {
    if (readMounts(renderer, bridge, classTable)) return null;
    const tried = rootCandidates(bridge, classTable);
    const parts = [];
    parts.push('statics tried: ' + (tried.names.slice(0, 3).join(', ') || 'none')
      + ' (' + tried.roots.length + ' object' + (tried.roots.length === 1 ? '' : 's') + ')');
    if (tried.roots.length) {
      const keys = keysOf(tried.roots[0]);
      const packish = keys.filter(key => /pack|resource/i.test(key));
      parts.push('its pack-ish fields: ' + (packish.length ? packish.join(', ') : 'none of ' + keys.length));
    }
    if (renderer && typeof renderer === 'object') {
      const keys = keysOf(renderer).slice(0, 8);
      parts.push('the sky call was handed ' + (keys.length ? keys.join(', ') : 'an object with no fields'));
    } else {
      parts.push('the sky call had no receiver and no object argument');
    }
    return parts.join('; ');
  } catch (e) {
    return 'asking the client threw: ' + (e && e.message ? e.message : String(e));
  }
}

/**
 * Mounted packs as pack folder names — the thing storage rows are keyed by.
 *
 * `resourcepacks/RemSky.zip` and `RemSky` are the same pack; the launcher may keep
 * either. A name that is not a path is passed through, because a folder is a folder.
 */
function folderNames(mounts) {
  const out = [];
  (mounts || []).forEach(mount => {
    const raw = String((mount && (mount.file || mount.name)) || '').trim();
    if (!raw) return;
    /* `file/<folder>.zip`, `resourcepacks/<folder>.zip` and `<folder>` are one pack */
    const folder = raw
      .replace(/^resourcepacks\//i, '')
      .replace(/^file\//i, '')
      .replace(/\.zip$/i, '')
      .replace(/\/$/, '');
    if (folder && out.indexOf(folder) < 0) out.push(folder);
  });
  return out;
}

module.exports = {
  readMounts, folderNames, elements, asText, field, isMinecraft, keysOf,
  minecraftOf, entriesUnder, packEntriesOf, mountsOf, rootCandidates, diagnose,
  enabledIdsOf, installedEntriesOf
};
