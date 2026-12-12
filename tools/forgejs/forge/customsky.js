/* Custom sky: OptiFine's sky layers, read out of a resource pack.
 *
 * OptiFine's sky is not a shader and not a renderer of its own — it is a texture
 * stack with a properties file, and that is exactly the kind of thing this port can
 * carry, because everything it needs is already here: the client's own tessellator,
 * its matrices, and a resource pack the client already reads.
 *
 * The format, as OptiFine documents and ships it:
 *
 *     assets/minecraft/optifine/sky/world0/sky1.png        layer 1 (drawn first)
 *     assets/minecraft/optifine/sky/world0/sky2.png        layer 2, over layer 1
 *     assets/minecraft/optifine/sky/world0/sun.png         replaces the sun
 *     assets/minecraft/optifine/sky/world0/moon_phases.png replaces the moon
 *     assets/minecraft/optifine/sky/world0/sky.properties  blend=<add|alpha|overlay>
 *                                                          rotate=<true|false>
 *
 * `world0` is the overworld, `world-1` the nether and `world1` the end — the
 * dimension id with a `world` prefix, which is also what the client's own
 * `WorldProvider` calls its dimension.
 *
 * What this module does and does not do is deliberate:
 *
 *   * it **reads and decides** — which folder belongs to the dimension being drawn,
 *     which layers exist and in what order, what the properties say, and what is
 *     wrong with them (a `blend` nobody implements is reported, not guessed at);
 *   * it does **not draw**. Drawing is a separate seam (`bind` in the page), because
 *     that is the part that has to run inside the client's own frame.
 *
 * Nothing is invented: a pack with no `optifine/sky` folder answers "no custom sky",
 * and a layer is exactly the PNG the pack ships.
 */

const CLIENT_NS = 'minecraft';
const ROOT = 'optifine/sky/';

/** OptiFine's blend modes. `null` means the file did not say, so the renderer defaults. */
const BLENDS = ['add', 'alpha', 'overlay'];

/** `world0` / `world-1` / `world1` — the dimension the client is drawing, named the way
 *  OptiFine names it. The client's own dimension id is what decides. */
function worldFolder(dimension) {
  const id = Number(dimension);
  if (!isFinite(id) || Math.floor(id) !== id) return 'world0';
  return 'world' + (id < 0 ? '-' + Math.abs(id) : String(id));
}

/** `sky2.png` -> 2, so layers draw in the order the pack named them */
function layerIndex(name) {
  const match = /^sky(\d*)\.png$/i.exec(String(name));
  if (!match) return null;
  return match[1] === '' ? 1 : parseInt(match[1], 10);
}

/** a `key=value` file; `#` and `!` start a comment, as java's Properties has it */
function parseProperties(text) {
  const out = {};
  String(text || '').split(/\r?\n/).forEach(line => {
    const trimmed = line.replace(/^\s+/, '');
    if (!trimmed || trimmed.charAt(0) === '#' || trimmed.charAt(0) === '!') return;
    const at = trimmed.indexOf('=');
    if (at < 0) {
      const colon = trimmed.indexOf(':');
      if (colon < 0) return;
      out[trimmed.slice(0, colon).trim()] = trimmed.slice(colon + 1).trim();
      return;
    }
    out[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim();
  });
  return out;
}

/**
 * @param {object} opts
 * @param {{listResources: function, getResource: function}} [opts.packs]
 *        a `ClientResourcePacks` (or one pack): asked what it has, in search order
 * @param {(stage: string, detail: string) => void} [opts.note]
 * @param {boolean} [opts.enabled] the player's toggle, default on — OptiFine's is on
 */
function createCustomSky(opts = {}) {
  const packs = opts.packs || null;
  const note = typeof opts.note === 'function' ? opts.note : () => {};
  let enabled = opts.enabled === undefined ? true : !!opts.enabled;
  let scanned = null;               /* { entries, folders } once the pack list is asked */

  /** every `optifine/sky` entry the packs have, in pack search order (first wins) */
  function entries() {
    if (scanned) return scanned;
    const found = new Map();        /* 'world0/sky1.png' -> { path, pack } */
    const order = packs && typeof packs.packs === 'function' ? packs.packs() : (packs ? [packs] : []);
    order.forEach(pack => {
      if (!pack || typeof pack.listResources !== 'function') return;
      let names = [];
      try { names = pack.listResources('assets') || []; } catch (e) { names = []; }
      names.forEach(name => {
        const prefix = 'assets/' + CLIENT_NS + '/' + ROOT;
        if (name.indexOf(prefix) !== 0) return;
        const rest = name.slice(prefix.length);
        /* a pack that ships a file at the root of `optifine/sky/` (no world folder) is
         * not a sky folder; there is nothing to draw from it */
        if (rest.indexOf('/') < 0) return;
        if (!found.has(rest)) found.set(rest, { path: rest, pack: pack });
      });
    });
    scanned = found;
    return found;
  }

  /** the text of one sky file, or null when no pack has it */
  function text(relative) {
    const entry = entries().get(String(relative));
    if (!entry) return null;
    let bytes = null;
    try { bytes = entry.pack.getResource('optifine/sky/' + relative, 'assets'); } catch (e) { bytes = null; }
    if (!bytes) return null;
    try {
      if (typeof bytes === 'string') return bytes;
      return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    } catch (e) {
      return null;
    }
  }

  /**
   * What to draw for a dimension: layers in order, the textures that replace the
   * sun and moon, the properties the pack asked for, and everything about it that
   * cannot be honoured — named, so the panel can say it rather than draw something
   * else.
   */
  function plan(dimension) {
    const folder = worldFolder(dimension);
    const out = {
      dimension: folder,
      layers: [], sun: null, moon: null,
      blend: null, rotate: null,
      properties: {}, unknown: [], problems: [], source: null
    };
    const all = entries();
    if (!all.size) {
      out.problems.push('no pack ships optifine/sky');
      return out;
    }

    const prefix = folder + '/';
    let any = false;
    all.forEach((entry, relative) => {
      if (relative.indexOf(prefix) !== 0) return;
      any = true;
      const name = relative.slice(prefix.length);
      const at = layerIndex(name);
      if (at !== null) {
        out.layers.push({ name: name, index: at, location: CLIENT_NS + ':optifine/sky/' + relative });
        return;
      }
      if (/^sun\.png$/i.test(name)) { out.sun = CLIENT_NS + ':optifine/sky/' + relative; return; }
      if (/^moon_phases\.png$/i.test(name)) { out.moon = CLIENT_NS + ':optifine/sky/' + relative; return; }
      if (/\.properties$/i.test(name)) return;
      /* any other PNG in the folder is drawn as a layer by OptiFine too — but only
       * named ones are ordered, so an unnamed layer is reported by name instead of
       * being guessed into the stack */
      if (/\.png$/i.test(name)) {
        out.unknown.push(name);
      }
    });

    /* sky2 draws over sky1, so the numeric suffix is the order */
    out.layers.sort((a, b) => a.index - b.index);

    const propertiesFile = text(folder + '/sky.properties');
    if (propertiesFile !== null) {
      out.properties = parseProperties(propertiesFile);
      const blend = out.properties.blend === undefined ? null : String(out.properties.blend).trim().toLowerCase();
      if (blend === null) {
        out.problems.push('sky.properties has no blend mode');
      } else if (BLENDS.indexOf(blend) < 0) {
        out.problems.push('blend "' + blend + '" is not a mode this port implements');
      } else {
        out.blend = blend;
      }
      if (out.properties.rotate !== undefined) {
        out.rotate = !/^(false|0|no)$/i.test(String(out.properties.rotate).trim());
      }
      Object.keys(out.properties).forEach(key => {
        if (key === 'blend' || key === 'rotate') return;
        out.unknown.push(key + '=' + out.properties[key]);
      });
    }

    if (!any) {
      out.problems.push('no ' + folder + ' folder in the packs');
      return out;
    }
    if (!out.layers.length && !out.sun && !out.moon) {
      out.problems.push(folder + ' has no sky layers');
    }
    out.source = folder;
    return out;
  }

  return {
    isEnabled: () => enabled,
    setEnabled(value) {
      enabled = !!value;
      note('sky', enabled ? 'custom sky on' : 'custom sky off');
      return enabled;
    },
    /** the folder a dimension's sky comes from, e.g. `world0` */
    folderFor: worldFolder,
    /** the plan for one dimension; always answers, with problems named */
    plan,
    /** every folder any pack ships, so the report can say what was found at all */
    folders() {
      const out = new Set();
      entries().forEach((entry, relative) => {
        const cut = relative.indexOf('/');
        if (cut > 0) out.add(relative.slice(0, cut));
      });
      return [...out].sort();
    },
    /** one line for the mods panel */
    summary() {
      if (!enabled) return 'off (the pack is not asked)';
      const found = this.folders();
      if (!found.length) return 'no pack ships optifine/sky';
      const overworld = plan(0);
      const parts = [];
      parts.push(found.join(', '));
      if (overworld.layers.length) {
        parts.push(overworld.layers.length + ' layer' + (overworld.layers.length === 1 ? '' : 's')
          + ' in world0' + (overworld.blend ? ' (blend ' + overworld.blend + ')' : ''));
      } else if (overworld.problems.length) {
        parts.push(overworld.problems[0]);
      }
      return parts.join(' · ');
    }
  };
}

module.exports = { createCustomSky, worldFolder, layerIndex, parseProperties, BLENDS };
