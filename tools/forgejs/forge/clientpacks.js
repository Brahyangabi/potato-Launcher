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
  return !!obj && typeof obj === 'object' && field(obj, 'mcResourcePackRepository') !== undefined;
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
 * The Minecraft instance, from the client's own class table and static.
 *
 * `deobf()` names every class this build has; the entry for `Minecraft` is the
 * class object, and its static `theMinecraft` is the instance. This is the route
 * that does not care how the build spells its symbols.
 *
 * @param {{lookup?: (name: string) => any, deobf?: () => any}} bridge
 * @param {Record<string, string>} classTable java name -> js name
 */
function minecraftFromClassTable(bridge, classTable) {
  try {
    if (!bridge || typeof bridge.lookup !== 'function') return null;
    const js = classTable && classTable['net.minecraft.client.Minecraft'];
    const names = [];
    if (js) names.push(js);
    /* the plain spellings, for a build whose table is not reachable yet */
    names.push('nmc_Minecraft', 'Minecraft');
    for (let i = 0; i < names.length; i++) {
      let klass;
      try { klass = bridge.lookup(names[i]); } catch (e) { continue; }
      if (!klass || (typeof klass !== 'function' && typeof klass !== 'object')) continue;
      if (isMinecraft(klass)) return klass;
      let keys = [];
      try { keys = Object.keys(klass); } catch (e) { keys = []; }
      for (let j = 0; j < keys.length; j++) {
        let value;
        try { value = klass[keys[j]]; } catch (e) { continue; }
        if (isMinecraft(value)) return value;
      }
    }
    return null;
  } catch (e) {
    return null;
  }
}

/**
 * The Minecraft instance, straight off a static name. Cheap, and the first thing
 * worth trying when the build keeps `Minecraft.theMinecraft` in its scope.
 */
function minecraftFromClient(bridge) {
  try {
    if (!bridge || typeof bridge.lookup !== 'function') return null;
    const names = ['nmc_Minecraft_theMinecraft', 'nmc_Minecraft_theMinecraft0',
      'nmc_Minecraft_theMinecraft1', 'theMinecraft'];
    for (let i = 0; i < names.length; i++) {
      let value;
      try { value = bridge.lookup(names[i]); } catch (e) { continue; }
      if (isMinecraft(value)) return value;
    }
    return null;
  } catch (e) {
    return null;
  }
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
    const mc = minecraftFromClient(bridge)
      || minecraftFromClassTable(bridge, classTable)
      || minecraftOf(renderer);
    const repository = mc && field(mc, 'mcResourcePackRepository');
    const entries = elements(repository && field(repository, 'repositoryEntries'));
    if (!entries) return null;
    const out = [];
    for (let i = 0; i < entries.length && out.length < 128; i++) {
      const entry = entries[i];
      if (!entry) continue;
      const pack = field(entry, 'reResourcePack') || field(entry, 'resourcePack') || entry;
      const file = asText(field(pack, 'resourcePackFile'));
      const name = asText(field(pack, 'displayName'))
        || asText(field(pack, 'resourcePackName'));
      if (!file && !name) continue;
      out.push({ file, name });
    }
    return out.length ? out : null;
  } catch (e) {
    return null;
  }
}

/**
 * Why the client could not be asked, in one line — so the report can say it instead
 * of leaving "some packs were read" as the only evidence.
 *
 * @returns {string|null} null when the client *can* be asked
 */
function diagnose(renderer, bridge, classTable) {
  try {
    if (minecraftFromClient(bridge)) return null;
    const js = classTable && classTable['net.minecraft.client.Minecraft'];
    const viaTable = minecraftFromClassTable(bridge, classTable);
    if (viaTable) return null;
    const viaRenderer = minecraftOf(renderer);
    if (viaRenderer) return null;
    const parts = [];
    parts.push('no Minecraft instance: static lookup '
      + (typeof (bridge && bridge.lookup) === 'function' ? 'answered nothing' : 'unavailable'));
    parts.push(js ? ('class table calls it ' + js) : 'class table has no Minecraft entry');
    if (renderer && typeof renderer === 'object') {
      let keys = [];
      try { keys = Object.keys(renderer).slice(0, 8); } catch (e) { keys = []; }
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
    const raw = String((mount && mount.file) || '');
    if (!raw) return;
    const folder = raw.replace(/^resourcepacks\//i, '').replace(/\.zip$/i, '').replace(/\/$/, '');
    if (folder && out.indexOf(folder) < 0) out.push(folder);
  });
  return out;
}

module.exports = {
  readMounts, folderNames, elements, asText, field, isMinecraft,
  minecraftOf, minecraftFromClient, minecraftFromClassTable, diagnose
};
