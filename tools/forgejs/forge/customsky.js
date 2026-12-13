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
 * need fragment maths (subtract, dodge, burn, overlay) are named as unsupported
 * rather than approximated, because a sky that is nearly right is a bug report
 * that says "the sky looks wrong". `screen` is *not* one of them: it factorises
 * into a source/destination pair, so it is mapped like the rest.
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
  replace: 'ONE, ZERO',
  /* Screen is `src + dst - src*dst`, which factorises into `src*(1-dst) + dst*1` —
   * exactly `blendFunc(ONE_MINUS_DST_COLOR, ONE)`. It needs no fragment maths at
   * all; the packs that use it are usually the ones carrying a whole sky picture
   * (this repo's own pack asks for it on the layer that shows the night sky), so
   * calling it undrawable leaves the sky empty for half the day. */
  screen: 'ONE_MINUS_DST_COLOR, ONE'
};
/* Left out on purpose: these are not expressible as a source/destination factor
 * pair, so fixed-function blending cannot do them. */
const BLENDS_NEED_SHADER = ['subtract', 'dodge', 'burn', 'overlay'];

/**
 * Each supported mode as the `blendFunc(src, dst)` pair the GPU wants, with GL's
 * enum values — which are the same numbers in this client's WebGL as anywhere else.
 *
 * One table, not two: the page draws with it and this module decides what a pack's
 * `blend=` means, and the two disagreeing is how a layer ends up reported as
 * drawable while the page skips it (or the reverse). Every key of `BLENDS` has a
 * pair here, and the sky test holds them together.
 */
const BLEND_GL = {
  add: [770 /* SRC_ALPHA */, 1 /* ONE */],
  alpha: [770, 771 /* ONE_MINUS_SRC_ALPHA */],
  multiply: [774 /* DST_COLOR */, 0 /* ZERO */],
  replace: [1, 0],
  screen: [773 /* ONE_MINUS_DST_COLOR */, 1 /* ONE */]
};

/**
 * The size of a PNG, from its own header.
 *
 * A pack that replaces `textures/environment/clouds.png` with a 1x1 picture is not
 * shipping a cloud, it is hiding the vanilla ones — that trick is why the file is
 * 68 bytes — and reading the header is the difference between reporting "a cloud
 * image that is not drawn" (which sounds broken) and "the pack hides vanilla
 * clouds on purpose" (which is what it did).
 */
function pngSize(bytes) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length < 24) return null;
  const at = i => (bytes[i] & 0xff) << 24 | (bytes[i + 1] & 0xff) << 16
    | (bytes[i + 2] & 0xff) << 8 | (bytes[i + 3] & 0xff);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < sig.length; i++) if ((bytes[i] & 0xff) !== sig[i]) return null;
  const width = at(16);
  const height = at(20);
  if (!(width > 0 && height > 0)) return null;
  return { width, height };
}

/**
 * The size a picture has to be uploaded at, given what the GPU will take.
 *
 * A sky picture is usually six 2048px faces — 6144x4096 — and `MAX_TEXTURE_SIZE` is
 * 4096 on a lot of hardware, 2048 on older phones. `texImage2D` with a bigger image
 * is a GL error and the sampler keeps reading whatever was there, which is what a
 * white sky is. So the picture is halved by scale until it fits, keeping its
 * proportions, and the caller is told it happened.
 */
function fitTextureSize(width, height, max) {
  const w = Math.max(1, Math.floor(Number(width) || 0));
  const h = Math.max(1, Math.floor(Number(height) || 0));
  const limit = Math.floor(Number(max) || 0);
  if (!limit || (w <= limit && h <= limit)) return { width: w, height: h, scaled: false, limit };
  const scale = Math.min(limit / w, limit / h);
  return {
    width: Math.max(1, Math.floor(w * scale)),
    height: Math.max(1, Math.floor(h * scale)),
    scaled: true,
    limit,
    from: w + 'x' + h
  };
}

/**
 * The six faces of the sky box, in the order the 3x2 atlas stores them.
 *
 * This is OptiFine's own table, read out of `CustomSkyLayer` — `renderSide(i)`
 * takes the cell at `i % 3, i / 3` and the rotations in `render` put that cell
 * where this list says. Guessing the order instead (as this port did) puts four
 * of the six pictures on the wrong side of the sky, and the one that matters
 * most — the cell a sky artist paints a figure into — ends up on the face nobody
 * is looking at.
 */
const FACES = ['bottom', 'top', 'south', 'west', 'north', 'east'];

/** the order OptiFine draws the six sides in, as atlas cell numbers */
const SIDES = [4, 1, 0, 5, 2, 3];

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
 * A number out of one of the client's own fields.
 *
 * A `long` in this client is not a JavaScript number. The build compiles `long` to
 * `$rt_globals.BigInt` where the browser has BigInt, and to a `{lo, hi}` pair where
 * it does not; `java.lang.Long` over either is a box with one `$`-field inside.
 * A day clock read as if it were a plain number is therefore `null` for ever, which
 * is what made every OptiFine time of day in a pack apply at every hour: not a
 * missing layer, a clock that could not be read at all.
 *
 * Anything that cannot be unwrapped answers `null` rather than a guess, so a caller
 * can say "no clock" instead of drawing with zero.
 */
function numberOf(value, seen) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'bigint') return Number(value);
  if (!value || typeof value !== 'object') return null;
  const trail = seen || [];
  if (trail.indexOf(value) >= 0) return null;          /* a wrapper pointing at itself */
  trail.push(value);
  /* the no-BigInt `Long`: two 32-bit halves, with the high word signed — the
   * client's own `Long_toNumber` is `0x100000000*val.hi + (val.lo>>>0)` */
  if (typeof value.lo === 'number' && typeof value.hi === 'number') {
    return (value.hi | 0) * 4294967296 + (value.lo >>> 0);
  }
  if (typeof value.low === 'number' && typeof value.high === 'number') {
    return (value.high | 0) * 4294967296 + (value.low >>> 0);
  }
  /* a box: `java.lang.Long` is one field holding the 64-bit value. The field's
   * name is mangled per build, so it is found by shape, and an object with several
   * numbers in it is not a box — that is how a whole `WorldInfo` would be misread */
  const own = Object.keys(value).filter(name => name.charAt(0) === '$');
  const numbers = own.filter(name => {
    const inner = value[name];
    return typeof inner === 'number' || typeof inner === 'bigint'
      || (inner && typeof inner === 'object'
        && (typeof inner.lo === 'number' || typeof inner.low === 'number'
          || (Object.keys(inner).length > 0 && Object.keys(inner).every(k => k.charAt(0) === '$'))));
  });
  if (numbers.length === 1) {
    const inner = numberOf(value[numbers[0]], trail);
    if (inner !== null) return inner;
  }
  try {
    const primitive = typeof value.valueOf === 'function' ? value.valueOf() : null;
    if (typeof primitive === 'bigint') return Number(primitive);
    if (typeof primitive === 'number' && isFinite(primitive)) return primitive;
  } catch (e) { /* a wrapper that refuses to unwrap */ }
  return null;
}

/**
 * Whether a picture is one a sky layer draws — i.e. it lives in a sky folder.
 *
 * The page uploads every texture a mod or a pack asks for and keeps the last
 * verification for the panel; this is how it knows which of them the sky is made of
 * without spelling the folder name itself, which the port's own rule forbids outside
 * this file.
 */
function isSkyPicture(source) {
  const text = String(source || '');
  const at = text.indexOf(':');
  const path = at >= 0 ? text.slice(at + 1) : text;
  return ROOTS.some(root => path.indexOf(root) === 0);
}

/* The fields a world's clock lives in, in the order the client itself reads them:
 * `getWorldTime()` is the one the sky's angle and OptiFine's times are written
 * against, and `getWorldTotalTime()` never wraps. The names carry the build's own
 * collision suffix (`$worldTime0`), which is why more than one is tried. */
const CLOCK_FIELDS = ['$worldTime0', '$worldTime', '$totalTime', '$totalWorldTime'];

/**
 * The world's clock, as ticks.
 *
 * `WorldInfo` keeps it; the client usually holds a `DerivedWorldInfo` in front of it
 * (`world.$worldInfo`), which delegates every getter to `$theWorldInfo` — so the
 * wrapper is followed, not just read. Answers `{ ticks, field }` naming the field
 * that answered, or `null` when the object has none of them, which is the case a
 * caller has to report rather than paper over.
 */
function worldClock(info) {
  let node = info;
  for (let depth = 0; node && typeof node === 'object' && depth < 4; depth++) {
    for (let i = 0; i < CLOCK_FIELDS.length; i++) {
      const name = CLOCK_FIELDS[i];
      if (!(name in node)) continue;
      const ticks = numberOf(node[name]);
      if (ticks !== null) return { ticks, field: name };
    }
    node = node.$theWorldInfo || null;
  }
  return null;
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
 * The 3x2 face atlas as six uv rectangles, keyed by face.
 *
 * The layout is three cells across and two down, read left to right, top to
 * bottom, and the cell each face lives in is OptiFine's: bottom, top, south in
 * the first row and west, north, east in the second. A texture with a different
 * aspect is still read this way — the format has no other layout.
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
 * The six quads of the sky box, at `radius`, in the client's own axes — +x east,
 * +y up, +z south.
 *
 * Transcribed from OptiFine 1.12.2 rather than reasoned about, because the
 * layout is not something the format document spells out and getting it wrong
 * looks like a working sky made of the wrong pictures:
 *
 *   `renderSide(i)` draws one quad on the plane `y = -r` spanning `x, z` in
 *   `[-r, r]`, with `u` running along `x` and `v` along `z`, and the cell
 *   `(i % 3) / 3, (i / 3) / 2`. `render` then rotates it into place:
 *
 *     RenderGlobal.renderSky:  push, color, rotate(-90 about Y)   <- here
 *                              rotate(celestialAngle * 360 about X) ...
 *     CustomSkyLayer.render:   rotate( 90 about X), rotate(-90 about Z)
 *                              side 4
 *                              push, rotate( 90 about X), side 1, pop
 *                              push, rotate(-90 about X), side 0, pop
 *                              rotate(90 about Z), side 5
 *                              rotate(90 about Z), side 2
 *                              rotate(90 about Z), side 3
 *
 * The rotations are folded into the coordinates here — including the
 * `rotate(-90 about Y)` of the frame the client is in when it calls this, which
 * the page reproduces by drawing at the top of the same method — so what comes
 * out is the world-space quad and the uv each of its corners carries. Checked
 * against the source: cell 0 is the bottom face, 1 the top, 2 south, 3 west,
 * 4 north, 5 east, and every cell is upright when it is looked at from inside.
 *
 * The `SIDES` order matters for the blend modes: `screen` and `add` are drawn
 * over what is already there, so a box drawn in a different order is a
 * different picture.
 */
function cube(radius) {
  const r = Number(radius) || 100;
  const faces = atlas();
  /* one side of the box, its four corners given as (x, y, z) unit signs and the
   * corner of the cell each of them samples */
  const side = (face, corners) => {
    const cell = faces[face];
    const uv = [
      { u: cell.u0, v: cell.v0 }, { u: cell.u0, v: cell.v1 },
      { u: cell.u1, v: cell.v1 }, { u: cell.u1, v: cell.v0 }
    ];
    return {
      face,
      tile: FACES.indexOf(face),
      vertices: corners.map((corner, i) => ({
        x: corner[0] * r, y: corner[1] * r, z: corner[2] * r,
        u: uv[i].u, v: uv[i].v
      }))
    };
  };
  /* the six sides, each with the corner order `renderSide` uses: the cell's top
   * left, its bottom left, its bottom right, its top right */
  const box = {
    north: side('north', [[-1, 1, -1], [-1, -1, -1], [1, -1, -1], [1, 1, -1]]),
    top: side('top', [[-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1]]),
    bottom: side('bottom', [[-1, -1, -1], [-1, -1, 1], [1, -1, 1], [1, -1, -1]]),
    east: side('east', [[1, 1, -1], [1, -1, -1], [1, -1, 1], [1, 1, 1]]),
    south: side('south', [[1, 1, 1], [1, -1, 1], [-1, -1, 1], [-1, 1, 1]]),
    west: side('west', [[-1, 1, 1], [-1, -1, 1], [-1, -1, -1], [-1, 1, -1]])
  };
  return SIDES.map(tile => box[FACES[tile]]);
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
    /* ONE pack owns the sky — the first in the client's own search order that ships
     * a sky folder at all.
     *
     * A sky is a whole picture, not a set of patches: its layers are numbered from
     * one and each says which hours it covers, so two packs' layers are not a stack
     * of anything, they are two skies interleaved. Reading every pack in storage and
     * merging their `world0/` folders meant a *second* sky pack — an old one, one
     * the player had switched off, one a mod jar ships — contributed `sky4`…`sky9`
     * beside the player's `sky1`…`sky3`, and those later layers, drawn last over the
     * player's picture, were what ended up on screen. Which is why the sky did not
     * change when the pack it was supposed to come from was turned off. */
    let names = [];
    let owner = null;
    /* the first carrier the game itself named, which beats the first one in the list */
    let verified = null;
    let verifiedNames = [];
    /* every pack that ships a sky at all, and whether any of them is known to be one
     * the client has on */
    const carriers = [];
    let anyVerified = false;
    for (let i = 0; i < packs2.length; i++) {
      let list = [];
      try { list = packs2[i].listResources('assets') || []; } catch (e) { list = []; }
      const sky = list.filter(name => {
        for (let r = 0; r < ROOTS.length; r++) {
          const prefix = 'assets/' + CLIENT_NS + '/' + ROOTS[r];
          if (name.indexOf(prefix) === 0 && name.slice(prefix.length).indexOf('/') >= 0) return true;
        }
        return false;
      });
      if (!sky.length) continue;
      carriers.push(packs2[i]);
      if (packs2[i].fromGame === true) {
        anyVerified = true;
        if (!verified) { verified = packs2[i]; verifiedNames = list; }
      }
      if (!owner) { owner = packs2[i]; names = list; }
    }
    /* Two packs ship a sky and nothing says which one the player has on: drawing the
     * first is how a pack from another version ends up on screen. Refusing is a sky
     * that does not appear, and a line that says why — which is a bug report, not a
     * mystery. One carrier is unambiguous and is used. */
    /* A pack the game named is the only one that may be drawn when one exists: the
     * first carrier in storage order is not the player's pack, it is whichever pack
     * happens to sort first — which is how a sky came to be drawn out of a pack that
     * was never equipped. */
    if (verified) { owner = verified; names = verifiedNames; }
    if (carriers.length > 1 && !anyVerified) {
      cache = [];
      cache.waiting = carriers.length + ' packs in storage ship a sky and the game\'s own '
        + 'pack list could not be read, so none of them is drawn';
      return cache;
    }
    if (owner) {
      ROOTS.forEach(root => {
        const prefix = 'assets/' + CLIENT_NS + '/' + root;
        names.forEach(name => {
          if (name.indexOf(prefix) !== 0) return;
          const rest = name.slice(prefix.length);
          if (rest.indexOf('/') < 0) return;            /* no world folder */
          if (!found.has(rest)) found.set(rest, { path: rest, pack: owner, root });
        });
      });
    }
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

  /**
   * A full path in a loaded pack, e.g. the cloud image.
   *
   * The pack that owns the sky is asked first, so a pack's cloud picture is read
   * from the pack its sky came from — otherwise a second pack's `clouds.png` could
   * decide whether the *first* pack's clouds are hidden.
   */
  function packHas(path) {
    const packs2 = packList().filter(pack => pack && typeof pack.listResources === 'function');
    let owner = null;
    entries().forEach(entry => { if (!owner && entry.pack) owner = entry.pack; });
    if (owner) {
      let own = [];
      try { own = owner.listResources('assets') || []; } catch (e) { own = []; }
      if (own.indexOf(path) >= 0) return { path, pack: owner };
    }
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
     * (a sky made of a cloud texture's six faces is nonsense on screen). The client's
     * `RenderGlobal.renderClouds` really does bind `textures/environment/clouds.png`,
     * so a picture of that name is a request about the client's own clouds; a
     * `cloud<N>.png` in the sky folder is OptiFine's extra cloud layer, which this
     * port has no renderer for. The two are told apart below. */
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
      /* the size says what the pack *meant*: a 1x1 picture is the standard way to
       * take the vanilla clouds away so a custom sky can be the whole sky, and it is
       * not a cloud anyone should expect to see drawn */
      let size = null;
      try { size = pngSize(environmentClouds.pack.getResource(CLIENT_NS + ':textures/environment/clouds.png', 'assets')); }
      catch (e) { size = null; }
      if (size) out.clouds.environment.size = size;
      out.clouds.environment.hidesVanilla = !!size && size.width <= 1 && size.height <= 1;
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
       * repo root is exactly that shape — a layer pointing at a file the pack does
       * not ship — and the layers around it have to draw. So the answer is per
       * layer, and the report prints it. */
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
        layer.cannotDraw = BLENDS_NEED_SHADER.indexOf(String(layer.blendName)) >= 0
          ? 'blend "' + layer.blendName + '" needs a shader'
          : 'blend "' + layer.blendName + '" is not one this client has';
      }
      /* A layer faded to nothing draws nothing — and "draws nothing" has to mean
       * skipped, not drawn black. A `replace` layer at zero brightness would paint
       * its picture black over the whole sky, which is not the pack fading out, it
       * is the pack switching the stars off. */
      layer.visible = layer.canDraw === true && layer.brightness !== 0;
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
    if (out.clouds.cloudOnly.length) {
      out.unsupported.push('clouds: the pack ships ' + out.clouds.cloudOnly.join(', ')
        + ' in the sky folder — the custom-sky format draws those as extra cloud layers, and'
        + ' this port has no cloud renderer of its own, so they are not drawn');
    }
    if (out.clouds.environment && !out.clouds.environment.hidesVanilla) {
      /* an *empty* cloud picture is applied as "no clouds" by the page (see
       * `hidesClouds`); a picture with clouds in it would have to be uploaded into
       * the client's own texture, which is the one thing the page cannot do safely */
      out.unsupported.push('clouds: the pack replaces textures/environment/clouds.png with an image,'
        + ' and this port cannot put new pixels into the client\'s own cloud texture, so the client'
        + ' keeps its clouds');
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
    /** the world's clock out of the client's own `WorldInfo`, as ticks (or null) */
    worldClock,
    /**
     * Whether the packs replace the vanilla cloud picture with an empty one.
     *
     * The client's `RenderGlobal.renderClouds` binds `locationCloudsPng` — the same
     * `textures/environment/clouds.png` a pack overrides — so this is a real request
     * about the client's own clouds, not a picture lying around. A 1x1 fully
     * transparent picture is the standard way to ask for *no* clouds, and that is
     * what the answer means.
     */
    hidesClouds() {
      try {
        const overworld = plan(0);
        const environment = overworld.clouds && overworld.clouds.environment;
        return !!(environment && environment.hidesVanilla);
      } catch (e) {
        return false;
      }
    },
    /** the six quads of one dimension's sky box, at `radius` */
    cube(radius) { return cube(radius); },
    /**
     * Which pack the sky is coming from, by name.
     *
     * It is one pack (see `entries()`), and saying which one is the difference
     * between "the sky is wrong" and "the sky is not the pack you think it is":
     * a second sky pack in storage, or one a jar ships, is invisible otherwise.
     */
    /** every pack the reader was given, by name — so "no sky here" lists what was read */
    packNames() {
      const out = [];
      packList().forEach(pack => {
        if (!pack) return;
        const name = pack.name || pack.modid || null;
        if (name && out.indexOf(name) < 0) out.push(name);
      });
      return out;
    },
    /**
     * What the loaded packs have whose name looks like a sky, when the sky folder
     * itself was not found.
     *
     * A pack that ships `world0/sky1.properties` somewhere the reader does not look
     * — a different namespace, a nested archive, a different folder spelling — says
     * "no sky" exactly like a pack with no sky at all. Printing the paths that do
     * mention a sky turns that into a fact about the pack instead of a silent miss.
     */
    skyNamed() {
      const out = [];
      packList().forEach(pack => {
        let names = [];
        try { names = pack && pack.listResources ? (pack.listResources('assets') || []) : []; } catch (e) { names = []; }
        names.forEach(name => {
          if (out.length < 3 && /sky/i.test(name) && out.indexOf(name) < 0) out.push(name);
        });
      });
      return out;
    },
    packName() {
      let name = null;
      entries().forEach(entry => {
        if (name === null && entry.pack) name = entry.pack.name || entry.pack.modid || 'unnamed pack';
      });
      return name;
    },
    atlas,
    FACES,
    summary() {
      if (!enabled) return 'off (the pack is not asked)';
      const found = this.folders();
      /* "no pack ships a sky" and "several do and none is known to be yours" are
       * different answers, and the second one has to name itself */
      const why = entries().waiting;
      if (why) return why;
      if (!found.length) {
        const read = this.packNames();
        const odd = this.skyNamed();
        return 'no pack ships optifine/sky or mcpatcher/sky'
          + (read.length ? ' (packs read: ' + read.join(', ') + ')' : ' (no pack is loaded at all)')
          + (odd.length ? ' — but these paths mention a sky: ' + odd.join(', ') : '');
      }
      const overworld = plan(0);
      const which = family();
      const parts = [found.join(', ') + (which ? ' (' + which + '/sky)' : '')];
      const owner = this.packName();
      if (owner) parts.push('from pack "' + owner + '"');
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
      if (clouds && clouds.environment && clouds.environment.hidesVanilla && !cloudOnly.length) {
        /* the common case, and the one that has been reported as a fault twice: a
         * 1x1 cloud image is the pack asking for no vanilla clouds at all */
        parts.push('the pack replaces the cloud image with a 1x1 picture, so vanilla clouds are hidden on purpose'
          + ' (the client\'s own cloud draw is skipped)');
      } else if (clouds && (cloudOnly.length || clouds.environment)) {
        const names = []
          .concat(cloudOnly)
          .concat(clouds.environment ? ['textures/environment/clouds.png'] : []);
        parts.push('the pack ships a cloud picture (' + names.join(', ')
          + ') that this build does not draw from — the client\'s clouds stay the client\'s');
      } else if (overworld.unsupported.length) {
        parts.push(overworld.unsupported[0]);
      }
      return parts.join(' · ');
    }
  };
}

module.exports = {
  createCustomSky, worldFolder, hasSky, layerIndex, parseProperties, parseDays, parseTime,
  resolveSource, atlas, cube, FACES, BLENDS, BLENDS_NEED_SHADER, BLEND_GL, pngSize, fitTextureSize,
  numberOf, worldClock, isSkyPicture,
  /* the clock and the curve, so the page can draw a layer at the brightness its
   * fade times ask for without re-deriving the format's definition */
  dayHour, brightnessAt
};
