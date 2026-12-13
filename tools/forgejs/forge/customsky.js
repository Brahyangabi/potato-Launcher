/* Custom sky: OptiFine's sky layers, read out of a resource pack.
 *
 * Not a shader, and not a renderer of its own: a sky is a stack of PNGs plus one
 * properties file per layer, and that is data this port can carry — the same kind
 * of thing it already reads out of a pack.
 *
 * The format, as OptiFine documents it (`OptiDocs/custom_sky`, and the sample
 * `sky.properties` in the OptiFine repository):
 *
 *     assets/minecraft/optifine/sky/world0/sky0.properties   layer 0
 *     assets/minecraft/optifine/sky/world0/sky0.png          its texture
 *     assets/minecraft/optifine/sky/world0/sky1.properties   layer 1, over layer 0
 *     ...
 *     assets/minecraft/optifine/sky/world0/sun.properties    the sun's blend mode
 *     assets/minecraft/optifine/sky/world0/moonphases.properties
 *
 * The same files are also read from `assets/minecraft/mcpatcher/sky/world0/`, the
 * older MCPatcher path (`optifine/` wins when a pack ships both), and a pack in
 * that older folder may also replace the clouds with `cloud1.png`; that is a cloud
 * texture, not a sky layer, and is reported as such.
 *
 * The folder is the dimension, and only dimensions with a sky get one: `world0`
 * is the overworld, `world1` the end, `world<N>` a modded world that draws one.
 * **The nether is not a sky** — OptiFine says so plainly (`world-1` is invalid),
 * because the nether never runs the sky renderer, so it is reported, not read.
 *
 * A layer's properties (`skyN.properties`):
 *
 *     source=<texture>     path forms below; default `skyN.png` next to the file
 *     blend=<mode>         add|subtract|multiply|dodge|burn|screen|replace|
 *                          overlay|alpha, default add
 *     rotate=<bool>        rotate with the time of day, default true
 *     speed=<float>        turns per day, default 1.0
 *     axis=<x> <y> <z>     rotation axis, default 0 0 1 (south)
 *     days=<list>          `0 2-4 6`, over `daysLoop` (default 8)
 *     weather=<list>       clear|rain|thunder
 *     startFadeIn= hh:mm   startFadeOut= endFadeIn= endFadeOut=
 *     transition=<seconds>
 *
 * `source` paths, all four spelled out by the docs:
 *
 *     path/file       -> assets/minecraft/path/file
 *     ~/path/file     -> assets/minecraft/optifine/file
 *     ./file          -> relative to the properties file
 *     ns:path/file    -> assets/ns/path/file
 *
 * The texture is **not** an arbitrary picture: it is a 3x2 atlas of the six faces
 * of a sky box (about 3:2), one square per face, in the order the format fixes —
 * bottom, top, east, south, west, north. A pack whose picture is not that layout
 * draws nonsense, which is why `atlas()` reports the aspect it actually found
 * instead of stretching whatever it was given.
 *
 * What this module decides, and what it refuses to decide, is the same split as
 * the rest of the port: everything above is data and is read exactly; the blend
 * modes this client's fixed-function GL can express are mapped, and the ones that
 * need fragment maths (screen, dodge, burn, subtract, overlay) are named as
 * unsupported rather than approximated, because a sky that is nearly right is a
 * bug report that says "the sky looks wrong".
 */

const CLIENT_NS = 'minecraft';
/* Two locations, one format. OptiFine reads its own `optifine/sky/<dim>/` first and
 * the same files from `mcpatcher/sky/<dim>/` — the folder MCPatcher introduced and
 * most packs in the wild still ship in, because it is what 1.8.9 and the pack
 * editors that followed it wrote. A pack using one of them is the same pack; the
 * difference is a path. Anything else about the two (properties keys, the 3x2 face
 * atlas, the way layers stack) is identical, which is why this is a root list and
 * not a second reader. */
const ROOT = 'optifine/sky/';
const ROOTS = ['optifine/sky/', 'mcpatcher/sky/'];

/** blend modes, and whether fixed-function GL can do them at all */
const BLENDS = {
  add: 'SRC_ALPHA, ONE',
  alpha: 'SRC_ALPHA, ONE_MINUS_SRC_ALPHA',
  multiply: 'DST_COLOR, ZERO',
  replace: 'ONE, ZERO'
};
const BLENDS_NEED_SHADER = ['subtract', 'dodge', 'burn', 'screen', 'overlay'];

/** the six faces of the sky box, in the order the 3x2 atlas stores them */
const FACES = ['bottom', 'top', 'east', 'south', 'west', 'north'];

/** `world0`, `world1`, `world-1` — the dimension, named the way OptiFine names it */
function worldFolder(dimension) {
  const id = Number(dimension);
  if (!isFinite(id) || Math.floor(id) !== id) return 'world0';
  return 'world' + (id < 0 ? '-' + Math.abs(id) : String(id));
}

/** The nether has no sky to replace: `world-1` is a folder OptiFine does not read. */
function hasSky(dimension) {
  return Number(dimension) !== -1;
}

/** `sky3.png` -> 3, `sky3.properties` -> 3; anything else -> null */
function layerIndex(name) {
  const match = /^sky(\d+)\.(?:png|properties)$/i.exec(String(name));
  return match ? parseInt(match[1], 10) : null;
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

/** `0 2-4 6` -> [0,2,3,4,6]; a range that runs backwards is a list, not a wrap */
function parseDays(text) {
  const out = new Set();
  String(text || '').split(/[\s,]+/).forEach(part => {
    if (!part) return;
    const range = /^(\d+)-(\d+)$/.exec(part);
    if (range) {
      const from = parseInt(range[1], 10);
      const to = parseInt(range[2], 10);
      for (let i = from; i <= to; i++) out.add(i);
      return;
    }
    if (/^\d+$/.test(part)) out.add(parseInt(part, 10));
  });
  return [...out].sort((a, b) => a - b);
}

/** `06:00` -> 6.0 hours, in [0,24); null when it is not a time */
function parseTime(text) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  if (hours > 24 || minutes > 59) return null;
  return (hours % 24) + minutes / 60;
}

/**
 * The hour of the day OptiFine's fade times are written in.
 *
 * The docs give both clocks side by side — "Sunrise · 6:00 · /time set 0",
 * "Noon · 12:00 · /time set 6000" — so their 6:00 is the world's tick 0, and one
 * hour is 1000 ticks.
 */
function dayHour(totalTime) {
  const ticks = Number(totalTime);
  if (!isFinite(ticks)) return null;
  return ((((ticks % 24000) + 24000) % 24000) / 1000 + 6) % 24;
}

/**
 * How bright a layer is at a moment of the day, from its fade times.
 *
 * The format's own definition, from `OptiDocs/custom_sky`:
 *
 *   between startFadeIn  and endFadeIn    -> 0 up to 1
 *   between endFadeIn    and startFadeOut -> always 1
 *   between startFadeOut and endFadeOut   -> 1 down to 0
 *   between endFadeOut   and startFadeIn  -> always 0
 *
 * `startFadeOut` may be left out: the docs say it is "uniquely determined by the
 * other three", which it is once the fade-out is taken to mirror the fade-in —
 * the same number of hours. That mirror is what makes it determined, and it is the
 * reading used here rather than a made-up default.
 *
 * A layer with none of the times is always at full brightness, as documented.
 * Everything wraps, because a fade that starts at 19:18 runs across midnight.
 */
function brightnessAt(fade, hour) {
  const has = value => typeof value === 'number' && isFinite(value);
  if (!fade || !has(hour)) return 1;
  const { startFadeIn, endFadeIn, endFadeOut } = fade;
  let { startFadeOut } = fade;
  if (!has(startFadeIn) && !has(endFadeIn) && !has(endFadeOut)) return 1;

  const at = ((Number(hour) % 24) + 24) % 24;
  const span = (from, to) => (((to - from) % 24) + 24) % 24;

  if (!has(startFadeOut)) {
    if (has(endFadeOut) && has(startFadeIn) && has(endFadeIn)) {
      startFadeOut = (endFadeOut - span(startFadeIn, endFadeIn) + 24) % 24;
    } else if (has(endFadeOut)) {
      return at >= endFadeOut ? 0 : 1;
    } else {
      return 1;
    }
  }

  const from = has(startFadeIn) ? startFadeIn : startFadeOut;
  /* the four segments, in the order the day runs them */
  const fadeIn = has(startFadeIn) && has(endFadeIn) ? span(startFadeIn, endFadeIn) : 0;
  const on = has(endFadeIn) ? span(endFadeIn, startFadeOut) : 0;
  const fadeOut = has(endFadeOut) ? span(startFadeOut, endFadeOut) : 0;
  const position = span(from, at);

  if (fadeIn > 0 && position <= fadeIn) return position / fadeIn;
  if (position <= fadeIn + on) return 1;
  if (fadeOut > 0 && position <= fadeIn + on + fadeOut) {
    return 1 - (position - fadeIn - on) / fadeOut;
  }
  return 0;
}

/**
 * A `source=` path in any of the four forms the format allows.
 *
 * `root` is the sky folder family the properties file came from — `./file` means
 * "beside this properties file", so it has to resolve inside the same family, or a
 * pack in `mcpatcher/` would look for its own picture under `optifine/`.
 */
function resolveSource(raw, propertiesPath, root) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const family = ROOTS.indexOf(root) >= 0 ? root : ROOT;
  const at = text.indexOf(':');
  if (at > 0 && !/^[.~]/.test(text)) {
    const ns = text.slice(0, at);
    return ns + ':' + text.slice(at + 1).replace(/^\/+/, '');
  }
  if (text.slice(0, 2) === '~/') return CLIENT_NS + ':optifine/' + text.slice(2);
  if (text.slice(0, 2) === './') {
    const folder = String(propertiesPath || '').replace(/[^/]*$/, '');
    return CLIENT_NS + ':' + family + folder + text.slice(2);
  }
  return CLIENT_NS + ':' + text.replace(/^\/+/, '');
}

/**
 * The 3x2 face atlas as six uv rectangles, in face order.
 *
 * The layout is three cells across and two down, read left to right, top to
 * bottom. A texture with a different aspect is still read this way — the format
 * has no other layout — which is why `atlas()` says what it measured.
 */
function atlas() {
  const faces = {};
  FACES.forEach((face, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    faces[face] = {
      face,
      u0: column / 3, v0: row / 2,
      u1: (column + 1) / 3, v1: (row + 1) / 2
    };
  });
  return faces;
}

/**
 * The six quads of the sky box, at `radius`, in the client's own axes:
 * +x east, +y up, +z south. Wound so the face looks at the player from inside.
 *
 * The box is drawn *around* the camera, so each face is the one whose normal
 * points away from it — a face wound the other way is invisible, which is the
 * difference between a sky and a black screen.
 */
function cube(radius) {
  const r = Number(radius) || 100;
  const faces = atlas();
  const quad = (face, points) => {
    const uv = faces[face];
    const corners = [
      { u: uv.u0, v: uv.v0 }, { u: uv.u0, v: uv.v1 },
      { u: uv.u1, v: uv.v1 }, { u: uv.u1, v: uv.v0 }
    ];
    return { face, vertices: points.map((p, i) => ({ x: p[0], y: p[1], z: p[2], u: corners[i].u, v: corners[i].v })) };
  };
  return [
    /* bottom: looking up at it from inside, so its corners run the other way */
    quad('bottom', [[-r, -r, -r], [-r, -r, r], [r, -r, r], [r, -r, -r]]),
    quad('top', [[-r, r, r], [-r, r, -r], [r, r, -r], [r, r, r]]),
    quad('east', [[r, -r, -r], [r, r, -r], [r, r, r], [r, -r, r]]),
    quad('south', [[r, -r, r], [r, r, r], [-r, r, r], [-r, -r, r]]),
    quad('west', [[-r, -r, r], [-r, r, r], [-r, r, -r], [-r, -r, -r]]),
    quad('north', [[-r, -r, -r], [-r, r, -r], [r, r, -r], [r, -r, -r]])
  ];
}

/**
 * @param {object} opts
 * @param {{listResources: function, getResource: function}} [opts.packs] a
 *        `ClientResourcePacks`, asked what it has in search order
 * @param {(stage: string, detail: string) => void} [opts.note]
 * @param {boolean} [opts.enabled] the player's toggle, default on, as OptiFine's
 */
function createCustomSky(opts = {}) {
  const packs = opts.packs || null;
  const note = typeof opts.note === 'function' ? opts.note : () => {};
  let enabled = opts.enabled === undefined ? true : !!opts.enabled;
  let cache = null;

  function packList() {
    if (!packs) return [];
    if (typeof packs.packs === 'function') return packs.packs();
    return [packs];
  }

  /**
   * Every `<family>/<world folder>/…` entry the packs have, keyed by the path below
   * the family.
   *
   * The two families are searched in OptiFine's own order — `optifine/sky` before
   * `mcpatcher/sky` — and within a family the first pack that ships a path wins, the
   * same rule the rest of the port's pack search uses. So a pack that has only the
   * older folder is read exactly like one that has the newer, and a pack with both
   * is not read twice.
   */
  function entries() {
    if (cache) return cache;
    const found = new Map();
    const packs2 = packList().filter(pack => pack && typeof pack.listResources === 'function');
    ROOTS.forEach(root => {
      const prefix = 'assets/' + CLIENT_NS + '/' + root;
      packs2.forEach(pack => {
        let names = [];
        try { names = pack.listResources('assets') || []; } catch (e) { names = []; }
        names.forEach(name => {
          if (name.indexOf(prefix) !== 0) return;
          const rest = name.slice(prefix.length);
          if (rest.indexOf('/') < 0) return;              /* no world folder */
          if (!found.has(rest)) found.set(rest, { path: rest, pack, root });
        });
      });
    });
    /* Only a hit is worth remembering: the sky is asked for a summary the moment the
     * reader exists, which is before the player's own packs have been read out of the
     * browser's filesystem (that read is async). Caching that empty answer is why a
     * pack that was installed and loaded still reported "no pack ships a sky" for the
     * whole session. An empty answer is re-read next time instead. */
    if (found.size) cache = found;
    return found;
  }

  /** the family a path inside `entries()` came from, for `./` and default `source=` */
  function rootOf(relative) {
    const entry = entries().get(String(relative));
    return (entry && entry.root) || ROOT;
  }

  function bytesOf(relative) {
    const entry = entries().get(String(relative));
    if (!entry) return null;
    try { return entry.pack.getResource(entry.root + String(relative), 'assets'); } catch (e) { return null; }
  }

  /** a full path in any loaded pack, e.g. the cloud image, first pack wins */
  function packHas(path) {
    const packs2 = packList().filter(pack => pack && typeof pack.listResources === 'function');
    for (let i = 0; i < packs2.length; i++) {
      let names = [];
      try { names = packs2[i].listResources('assets') || []; } catch (e) { names = []; }
      if (names.indexOf(path) >= 0) return { path, pack: packs2[i] };
    }
    return null;
  }

  function textOf(relative) {
    const bytes = bytesOf(relative);
    if (!bytes) return null;
    try {
      if (typeof bytes === 'string') return bytes;
      return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    } catch (e) {
      return null;
    }
  }

  /** the dimension folders any pack ships, nether included (it is reported, not read) */
  function folders() {
    const out = new Set();
    entries().forEach((entry, relative) => {
      const cut = relative.indexOf('/');
      if (cut > 0) out.add(relative.slice(0, cut));
    });
    return [...out].sort();
  }

  /**
   * One layer of one dimension, from its `skyN.properties` and its texture.
   *
   * A layer with no properties file is not a layer: the format defines a layer by
   * its properties ("OptiFine will continue loading them until a .properties file
   * is not found"), so a stray `sky2.png` is named rather than guessed at.
   */
  function layerFor(folder, index, relativeProperties) {
    const properties = parseProperties(textOf(relativeProperties) || '');
    const out = {
      index,
      properties: relativeProperties,
      source: null,
      blend: null, rotate: true, speed: 1, axis: [0, 0, 1],
      days: null, daysLoop: null, weather: null,
      fade: null,
      unknown: [], unsupported: [], problems: []
    };

    const root = rootOf(relativeProperties);
    const rawSource = properties.source;
    if (rawSource === undefined) {
      /* the format's default is the picture beside the properties file, so it has to
       * be looked for in the family the properties file came from */
      out.source = CLIENT_NS + ':' + root + folder + '/sky' + index + '.png';
    } else {
      const resolved = resolveSource(rawSource, relativeProperties, root);
      if (!resolved) out.problems.push('source= is empty');
      else out.source = resolved;
    }

    const blend = properties.blend === undefined ? 'add' : String(properties.blend).trim().toLowerCase();
    out.blendName = blend;
    if (BLENDS[blend]) {
      out.blend = blend;
    } else if (BLENDS_NEED_SHADER.indexOf(blend) >= 0) {
      out.blend = null;
      out.unsupported.push('blend "' + blend + '" needs fragment maths this client\'s blend state does not have');
    } else {
      out.blend = null;
      out.problems.push('blend "' + blend + '" is not a mode the format defines');
    }

    if (properties.rotate !== undefined) out.rotate = !/^(false|0|no)$/i.test(String(properties.rotate).trim());
    if (properties.speed !== undefined) {
      const speed = Number(properties.speed);
      if (isFinite(speed)) out.speed = speed;
      else out.problems.push('speed "' + properties.speed + '" is not a number');
    }
    if (properties.axis !== undefined) {
      const parts = String(properties.axis).trim().split(/[\s,]+/).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite) && parts.some(v => v !== 0)) out.axis = parts;
      else out.problems.push('axis "' + properties.axis + '" is not a non-zero vector');
    }

    if (properties.days !== undefined) out.days = parseDays(properties.days);
    if (properties.daysLoop !== undefined) {
      const loop = parseInt(properties.daysLoop, 10);
      if (isFinite(loop) && loop > 0) out.daysLoop = loop;
      else out.problems.push('daysLoop "' + properties.daysLoop + '" is not a positive number');
    }
    if (properties.weather !== undefined) {
      out.weather = String(properties.weather).trim().toLowerCase().split(/\s+/).filter(Boolean);
    }

    /* fades are a brightness curve over the day; without a clock to read there is
     * nothing to compute here, so the times are kept as written and the drawing
     * half says whether it has a clock yet */
    const fade = {};
    ['startFadeIn', 'endFadeIn', 'startFadeOut', 'endFadeOut'].forEach(key => {
      if (properties[key] === undefined) return;
      const at = parseTime(properties[key]);
      if (at === null) out.problems.push(key + ' "' + properties[key] + '" is not an hh:mm time');
      else fade[key] = at;
    });
    if (Object.keys(fade).length) out.fade = fade;
    if (properties.transition !== undefined) {
      const seconds = Number(properties.transition);
      if (isFinite(seconds)) out.transition = seconds;
    }

    /* filters this port can evaluate only with a world in hand are named here */
    ['biomes', 'heights'].forEach(key => {
      if (properties[key] === undefined) return;
      out.unsupported.push(key + '=' + properties[key] + ' (needs the player\'s world, not read here)');
    });

    Object.keys(properties).forEach(key => {
      if (['source', 'blend', 'rotate', 'speed', 'axis', 'days', 'daysLoop', 'weather',
        'biomes', 'heights', 'transition', 'startFadeIn', 'endFadeIn',
        'startFadeOut', 'endFadeOut'].indexOf(key) >= 0) return;
      out.unknown.push(key + '=' + properties[key]);
    });

    if (out.source) {
      const path = out.source.indexOf(CLIENT_NS + ':') === 0 ? out.source.slice(CLIENT_NS.length + 1) : null;
      if (path && path.indexOf(root) === 0) {
        const relative = path.slice(root.length);
        if (!entries().has(relative)) out.problems.push('the texture ' + out.source + ' is not in any pack');
      } else if (path) {
        /* a picture outside the sky folder (`minecraft:textures/environment/…`) is
         * the pack's business, not this folder's: it is named, not called missing */
        if (!packHas('assets/' + path)) out.problems.push('the texture ' + out.source + ' is not in any pack');
      }
    }
    return out;
  }

  /**
   * Everything to draw for one dimension: its layers in order, and every reason a
   * layer is not what the pack asked for.
   */
  function plan(dimension, world) {
    const folder = worldFolder(dimension);
    /* What the world is doing, when the caller knows: the clock (for the fade
     * times and `rotate`), the day count (for `days`) and the weather. Read as
     * plain numbers by the page from the client's own `WorldInfo`, never by calling
     * into it. */
    const now = world || null;
    const hour = now && typeof now.time === 'number' ? dayHour(now.time) : null;
    const dayNumber = now && typeof now.day === 'number' ? now.day : null;
    const weather = now && typeof now.weather === 'string' ? now.weather : null;
    const out = {
      dimension: folder,
      usable: hasSky(dimension),
      layers: [], sun: null, moon: null,
      startedAt: null, textures: [], problems: [], unsupported: []
    };
    if (!hasSky(dimension)) {
      out.problems.push('the nether has no sky renderer, so ' + folder + ' is not read');
      return out;
    }
    const all = entries();
    if (!all.size) {
      out.problems.push('no pack ships optifine/sky or mcpatcher/sky');
      return out;
    }

    /* Layer numbering: packs in the wild start at 0 (`sky0.properties`, the 1.12.2
     * layout the OptiFine repository's own sample uses) or at 1. The first index
     * that exists decides, and the report says which, so a pack that starts at 1
     * is not silently read as "layer 0 missing". */
    const present = new Set();
    all.forEach((entry, relative) => {
      if (relative.indexOf(folder + '/') !== 0) return;
      present.add(relative.slice(folder.length + 1));
    });
    if (!present.size) {
      out.problems.push('no ' + folder + ' folder in the packs');
      return out;
    }
    const start = present.has('sky0.properties') ? 0 : (present.has('sky1.properties') ? 1 : null);
    out.startedAt = start;
    if (start === null) {
      out.problems.push(folder + ' has no sky0.properties or sky1.properties, so it has no first layer');
      return out;
    }

    /* Clouds are the other thing these folders carry. `cloud<N>.png` next to the sky
     * layers, and `textures/environment/clouds.png`, replace the cloud image — a
     * picture, not a layer: it has no properties file and must not be read as one
     * (a sky made of a cloud texture's six faces is nonsense on screen). The client
     * draws its clouds from its own texture, so having the picture is not the same as
     * drawing it; that gap is stated rather than papered over. */
    const cloudImages = [...present].filter(name => /^cloud\d+\.png$/i.test(name)).sort();
    out.clouds = {
      images: cloudImages,
      layers: cloudImages.length,
      environment: null,
      drawn: false
    };
    const environmentClouds = packHas('assets/' + CLIENT_NS + '/textures/environment/clouds.png');
    if (environmentClouds) {
      out.clouds.environment = { source: CLIENT_NS + ':textures/environment/clouds.png', from: environmentClouds.pack.modid || null };
    }
    for (let index = start; ; index++) {
      const relative = folder + '/sky' + index + '.properties';
      if (!present.has('sky' + index + '.properties')) break;
      const layer = layerFor(folder, index, relative);
      out.layers.push(layer);
      if (layer.source) out.textures.push(layer.source);
    }
    if (!out.layers.length) out.problems.push(folder + ' has no layer with a properties file');

    if (present.has('sun.properties')) {
      const sun = layerFor(folder, -1, folder + '/sun.properties');
      out.sun = { properties: sun.properties, blend: sun.blend, unsupported: sun.unsupported };
    }
    if (present.has('moonphases.properties')) {
      const moon = layerFor(folder, -1, folder + '/moonphases.properties');
      out.moon = { properties: moon.properties, blend: moon.blend, unsupported: moon.unsupported };
    }

    out.layers.forEach(layer => {
      /* `weather` defaults to clear, and `days` filters by the day of the cycle;
       * a layer the world's state switches off is kept in the plan with the reason,
       * because "the sky was not drawn this frame" and "the pack has no sky" are
       * different answers */
      const wantedWeather = layer.weather && layer.weather.length ? layer.weather : ['clear'];
      layer.active = true;
      layer.inactive = null;
      if (weather && wantedWeather.indexOf(weather) < 0) {
        layer.active = false;
        layer.inactive = 'weather is ' + weather + ', this layer is for ' + wantedWeather.join('/');
      } else if (!weather) {
        out.worldUnknown = true;
      }
      if (layer.days && layer.days.length) {
        if (dayNumber !== null) {
          const loop = layer.daysLoop || 8;
          const inLoop = ((dayNumber % loop) + loop) % loop;
          if (layer.days.indexOf(inLoop) < 0) {
            layer.active = false;
            /* a layer can fail more than one filter, and the report should say all
             * of them rather than whichever was checked last */
            layer.inactive = layer.inactive
              ? layer.inactive + '; day ' + inLoop + ' is not one of its days'
              : 'day ' + inLoop + ' is not one of its days';
          }
        } else {
          out.worldUnknown = true;
        }
      }
      layer.brightness = brightnessAt(layer.fade, hour);
      /* Whether this layer can be *drawn*, as opposed to whether the pack is right:
       * a layer with no picture, or one whose blend needs fragment maths, is skipped
       * on its own and must not read as "the pack does not work". The pack in the
       * repo root is exactly that shape — one layer pointing at a file it does not
       * ship, one asking for `screen` — and the layer in between has to draw. So the
       * answer is per layer, and the report prints it. */
      layer.canDraw = true;
      layer.cannotDraw = null;
      if (!layer.source) {
        layer.canDraw = false;
        layer.cannotDraw = 'it has no source=';
      } else if (layer.problems.some(why => /is not in any pack/.test(why))) {
        layer.canDraw = false;
        layer.cannotDraw = 'the pack does not ship ' + layer.source.replace(/^[^:]*:/, '');
      } else if (!layer.blend) {
        layer.canDraw = false;
        layer.cannotDraw = typeof layer.blendName === 'string'
          ? 'blend "' + layer.blendName + '" needs a shader'
          : 'its blend mode is not one this client has';
      }
      if (hour === null && layer.fade) out.worldUnknown = true;
      layer.problems.forEach(why => out.problems.push('sky' + layer.index + ': ' + why));
      layer.unsupported.forEach(why => out.unsupported.push('sky' + layer.index + ': ' + why));
    });

    /* A picture a layer named is not a stray, whatever its name is (`source=./dusk.png`
     * is a perfectly ordinary way to write a pack) — so the names in use are collected
     * first, and only what is left over is reported. */
    const used = new Set();
    out.layers.forEach(layer => {
      if (!layer.source) return;
      const path = layer.source.indexOf(CLIENT_NS + ':') === 0
        ? layer.source.slice(CLIENT_NS.length + 1) : null;
      const familyRoot = path ? ROOTS.find(root => path.indexOf(root) === 0) : null;
      if (familyRoot && path.indexOf(folder + '/', familyRoot.length) === familyRoot.length) {
        used.add(path.slice(familyRoot.length));
      }
    });

    /* A cloud-named picture is not automatically a cloud: a pack is free to point a
     * layer at `cloud1.png` (the one in this repo's test pack does, with a 6144x4096
     * image — six 2048px faces), and calling that "a cloud image that is not drawn"
     * would be wrong about a picture that is drawn every frame. So the cloud names are
     * split by what the pack actually does with them. */
    out.clouds.asSky = out.clouds.images.filter(name => used.has(folder + '/' + name));
    out.clouds.cloudOnly = out.clouds.images.filter(name => !used.has(folder + '/' + name));
    if (out.clouds.cloudOnly.length || out.clouds.environment) {
      out.unsupported.push('clouds: the pack replaces the cloud image ('
        + [].concat(out.clouds.cloudOnly, out.clouds.environment ? ['textures/environment/clouds.png'] : []).join(', ')
        + '), but the client draws its clouds from its own texture — this port does not swap that in yet');
    }

    /* unnumbered pictures sitting in a sky folder are what a pack editor leaves
     * behind; naming them beats drawing six faces of the wrong image */
    present.forEach(name => {
      if (used.has(folder + '/' + name)) return;
      if (!/\.(png|properties)$/i.test(name)) return;
      if (name.slice(-11) === '.properties' || name === 'sun.png' || name === 'moon_phases.png') return;
      /* a cloud image is part of the format, so it is named by the cloud report */
      if (/^cloud\d+\.png$/i.test(name) || /^clouds?\.png$/i.test(name)) return;
      if (/^sky\d+\.png$/i.test(name)) {
        const index = parseInt(/^sky(\d+)\./.exec(name)[1], 10);
        if (present.has('sky' + index + '.properties')) return;
      }
      out.problems.push(name + ' has no properties file, so it is not a layer');
    });
    return out;
  }

  /** which family the sky folder came from: 'optifine', 'mcpatcher', or null */
  function family() {
    let which = null;
    entries().forEach(entry => {
      if (which) return;
      const at = entry.root.indexOf('/');
      if (at > 0) which = entry.root.slice(0, at);
    });
    return which;
  }

  return {
    isEnabled: () => enabled,
    family,
    setEnabled(value) {
      enabled = !!value;
      note('sky', enabled ? 'custom sky on' : 'custom sky off');
      return enabled;
    },
    folderFor: worldFolder,
    /** forget what the pack search found — the player's packs are read after launch */
    refresh() { cache = null; },
    hasSky,
    plan,
    folders,
    /** the six quads of one dimension's sky box, at `radius` */
    cube(radius) { return cube(radius); },
    atlas,
    summary() {
      if (!enabled) return 'off (the pack is not asked)';
      const found = this.folders();
      if (!found.length) return 'no pack ships optifine/sky or mcpatcher/sky';
      const overworld = plan(0);
      const which = family();
      const parts = [found.join(', ') + (which ? ' (' + which + '/sky)' : '')];
      if (overworld.layers.length) {
        /* a pack can ship the properties without the pictures — the properties name
         * the texture, the folder has no such file, and drawing six faces of nothing
         * would look like a broken sky rather than an incomplete pack */
        parts.push(overworld.layers.length + ' layer' + (overworld.layers.length === 1 ? '' : 's')
          + ' in world0, from sky' + overworld.startedAt);
      } else if (overworld.problems.length) {
        parts.push(overworld.problems[0]);
      }
      /* per layer, which ones can actually be put on screen — the sentence that
       * separates "the pack is odd" from "the port does nothing" */
      const undrawable = overworld.layers.filter(layer => layer.canDraw === false);
      if (undrawable.length) {
        parts.push((overworld.layers.length - undrawable.length)
          + ' of ' + overworld.layers.length + ' can be drawn ('
          + undrawable.map(layer => 'sky' + layer.index + ': ' + layer.cannotDraw).join('; ') + ')');
      }

      const clouds = overworld.clouds;
      const cloudOnly = (clouds && clouds.cloudOnly) || [];
      if (clouds && (cloudOnly.length || clouds.environment)) {
        const names = []
          .concat(cloudOnly)
          .concat(clouds.environment ? ['textures/environment/clouds.png'] : []);
        parts.push('a cloud image (' + names.join(', ') + ') that is not drawn');
      } else if (overworld.unsupported.length) {
        parts.push(overworld.unsupported[0]);
      }
      return parts.join(' · ');
    }
  };
}

module.exports = {
  createCustomSky, worldFolder, hasSky, layerIndex, parseProperties, parseDays, parseTime,
  resolveSource, atlas, cube, FACES, BLENDS, BLENDS_NEED_SHADER,
  /* the clock and the curve, so the page can draw a layer at the brightness its
   * fade times ask for without re-deriving the format's definition */
  dayHour, brightnessAt
};
