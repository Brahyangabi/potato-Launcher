/* Mod resources as resource packs — 1.12.2's `FMLFileResourcePack`, without the GUI.
 *
 * A mod's textures, models and lang files are ordinary resource-pack files under
 * `assets/<modid>/`, and Forge makes them work by wrapping each mod jar in an
 * `IResourcePack` and handing it to Minecraft with the other packs. Two details
 * of 1.12.2 are worth stating, because other loaders do it differently:
 *
 *  - one pack per mod jar (`FMLFileResourcePack`, or `FMLFolderResourcePack` for
 *    a dev workspace), named after the jar's mod, not a single pack for all mods;
 *  - mod packs go into Minecraft's *default* pack list, which is always enabled
 *    and **is not drawn in the Resource Packs screen at all**. (Fabric hides its
 *    per-mod packs behind one visible "Fabric Mods" marker; Forge only started
 *    showing a "Mod Resources" pack in 1.13.) So a 1.12.2 port should not add a
 *    row to that screen to look like Fabric — 1.12.2 does not have one.
 *
 * Priority, highest first: the user's own packs, then mod packs, then vanilla.
 * That is what makes a resource pack able to retexture a mod, while a mod is still
 * able to retexture vanilla.
 */

const PACK_FORMAT = 3;          /* resource pack format for 1.12.2 */
const CLIENT = 'assets';        /* client resources */
const SERVER = 'data';          /* server / datapack resources */

/**
 * `new ResourceLocation('<namespace>', 'textures/icons.png')` — and the string form.
 * A namespace-less location means `minecraft`, as in the game.
 */
function location(nsOrFull, maybePath) {
  let namespace;
  let path;
  if (maybePath === undefined) {
    const full = String(nsOrFull);
    const at = full.indexOf(':');
    if (at < 0) { namespace = 'minecraft'; path = full; }
    else { namespace = full.slice(0, at); path = full.slice(at + 1); }
  } else {
    namespace = String(nsOrFull);
    path = String(maybePath);
  }
  return {
    namespace,
    path,
    toString: () => namespace + ':' + path
  };
}

/** `assets/<namespace>/<path>` — how a location becomes a name inside a pack. */
function resourceName(loc, type) {
  const l = (loc && typeof loc === 'object') ? loc : location(loc);
  return (type || CLIENT) + '/' + l.namespace + '/' + l.path;
}

function decodeText(bytes) {
  if (!bytes) return null;
  if (typeof bytes === 'string') return bytes;
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

/**
 * One mod jar as a resource pack.
 *
 * @param {object} spec
 * @param {string} spec.modid
 * @param {string} [spec.name]
 * @param {Map<string, Uint8Array>|object} spec.files  every entry in the jar
 */
function openPack(spec = {}) {
  const files = spec.files instanceof Map ? spec.files : new Map(Object.entries(spec.files || {}));
  const modid = spec.modid || '';
  const name = spec.name || modid;
  const names = [...files.keys()];

  /* pack.mcmeta is optional; a jar without one is format 3, like Forge assumes */
  let meta = null;
  const metaEntry = names.find(n => n === 'pack.mcmeta');
  if (metaEntry) {
    try { meta = JSON.parse(decodeText(files.get(metaEntry))); } catch (e) { meta = null; }
  }

  const under = (type, ns) => names.filter(n => n.startsWith(type + '/' + ns + '/'));

  return {
    modid,
    name,
    /* Java's getPackName()/getPackDescription(): what a pack would be called in a
     * list. 1.12.2 never asks, because mod packs are not in that list. */
    getPackName: () => name,
    getPackDescription: () => 'The assets of mod ' + name,
    getPackFormat: () => (meta && meta.pack && meta.pack.pack_format) || PACK_FORMAT,
    /* true only for a pack that asked to be listed; a mod jar never does in 1.12.2 */
    isListedInResourcePacks: () => false,
    resourceCount: type => names.filter(n => n.startsWith((type || CLIENT) + '/')).length,
    namespaces: type => {
      const prefix = (type || CLIENT) + '/';
      const out = new Set();
      names.forEach(n => {
        if (!n.startsWith(prefix)) return;
        const rest = n.slice(prefix.length);
        const cut = rest.indexOf('/');
        if (cut > 0) out.add(rest.slice(0, cut));
      });
      return [...out];
    },
    /* `hasResourceName` / `getInputStream` from IResourcePack. A miss is null:
     * Forge answers null for a missing resource, it does not throw, and a pack
     * that throws takes the whole resource reload with it. */
    hasResourceName: entryName => files.has(entryName),
    getInputStream: entryName => (files.has(entryName) ? files.get(entryName) : null),
    getResource: (loc, type) => {
      const entryName = resourceName(loc, type);
      return files.has(entryName) ? files.get(entryName) : null;
    },
    hasResource: (loc, type) => files.has(resourceName(loc, type)),
    /** every resource this pack provides, as `<type>/<ns>/<path>` names */
    listResources: type => names.filter(n => n.startsWith((type || CLIENT) + '/')),
    under,
    files
  };
}

/**
 * `FMLClientHandler`'s pack list: every mod jar's pack, by modid, plus the lookup
 * order Minecraft uses.
 */
class ClientResourcePacks {
  constructor() {
    this.byModid = new Map();
    this.order = [];          /* mod packs, in load order */
    this.userPacks = [];      /* resource packs the player enabled */
    this.vanilla = [];        /* the default pack, last */
  }

  /** Add one jar. A second pack for the same modid replaces the first, as Forge's map does. */
  add(pack) {
    if (this.byModid.has(pack.modid)) {
      this.order = this.order.filter(p => p !== this.byModid.get(pack.modid));
    }
    this.byModid.set(pack.modid, pack);
    this.order.push(pack);
    return pack;
  }

  /** `FMLClientHandler.getResourcePackFor(modid)` — null when the mod has no jar. */
  getResourcePackFor(modid) {
    return this.byModid.get(modid) || null;
  }

  /** Every pack, in the order Minecraft searches them: user packs win over mods. */
  packs() {
    return this.userPacks.concat(this.order, this.vanilla);
  }

  /** First hit wins, which is how a resource pack overrides a mod texture. */
  getResource(loc, type) {
    const list = this.packs();
    for (let i = 0; i < list.length; i++) {
      const hit = list[i].getResource(loc, type);
      if (hit) return hit;
    }
    return null;
  }

  hasResource(loc, type) {
    return this.getResource(loc, type) !== null;
  }

  /** The text of a lang file, for `LanguageManager`'s merge order. */
  getText(loc, type) {
    return decodeText(this.getResource(loc, type));
  }

  /** Which packs provide any file under a namespace, for a "why is my texture missing" report. */
  providersOf(namespace, type) {
    return this.order.filter(p => p.namespaces(type).indexOf(namespace) >= 0).map(p => p.modid);
  }
}

module.exports = {
  PACK_FORMAT, CLIENT, SERVER, location, resourceName, openPack, ClientResourcePacks, decodeText
};
