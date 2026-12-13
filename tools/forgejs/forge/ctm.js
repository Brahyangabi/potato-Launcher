/* Connected textures: the rules a resource pack ships, read the way the format defines them.
 *
 * A pack puts them under `assets/<domain>/mcpatcher/ctm/<set>/<name>.properties` (the older
 * layout lets them sit directly in `ctm/`), each one naming the blocks or tiles it applies to and
 * a set of pictures indexed by which of a block's eight neighbours look the same. Nothing here
 * draws anything: this module turns that text into a decision, `which picture for this block, on
 * this face, with these neighbours`, so the renderer can ask once per face and get a sprite name
 * back.
 *
 * The internal neighbor mask (not the tile number):
 *
 *        128 | 1 | 16          north-west  north  north-east
 *        8   | . | 2     =     west        block  east
 *        64  | 4 | 32          south-west  south  south-east
 *
 * Up in the texture is north: a picture is stitched so that the tile above the block continues
 * into the block's top edge, which is why a wall's pattern lines up across a whole face.
 *
 * Methods:
 *   ctm            the classic 47 pictures, one per neighbour combination
 *   ctm_compact    the same decisions, pictures stacked in columns of one file
 *   horizontal / vertical / overlay / repeat
 *                  one picture, no neighbour test at all
 *
 * A properties file may give fewer than 47 pictures. What is missing is answered by the ladder in
 * `resolve()` below, which is what the packs rely on: a rule that only names the four sides still
 * has to answer for a block with a corner attached to it.
 */

'use strict';

/* the eight neighbours, as the format numbers them */
const BITS = {
  north: 1, east: 2, south: 4, west: 8,
  northEast: 16, southEast: 32, southWest: 64, northWest: 128
};

const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' };
const DIAGONALS = ['northWest', 'northEast', 'southEast', 'southWest'];
const SIDES = ['north', 'east', 'south', 'west'];

/**
 * A properties file, as the format writes them: `key=value`, `#` for a comment, everything else
 * ignored. Values keep their inner spacing because `tiles=` is a list.
 */
function parseProperties(text) {
  const out = {};
  String(text == null ? '' : text).split(/\r?\n/).forEach(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.charAt(0) === '#' || trimmed.charAt(0) === '!') return;
    const at = trimmed.indexOf('=');
    if (at < 0) return;
    const key = trimmed.slice(0, at).trim();
    if (!key) return;
    out[key] = trimmed.slice(at + 1).trim();
  });
  return out;
}

/** `0-11` or `0 1 2 3` or `stone dirt 4-6`, as a list of entries (numbers kept as numbers). */
function parseTiles(value) {
  const out = [];
  String(value || '').split(/[\s,]+/).filter(Boolean).forEach(part => {
    const range = /^(-?\d+)\s*-\s*(-?\d+)$/.exec(part);
    if (range) {
      const from = parseInt(range[1], 10);
      const to = parseInt(range[2], 10);
      for (let i = from; i <= to && i - from < 512; i++) out.push(String(i));
      return;
    }
    out.push(part);
  });
  return out;
}

const ALL_FACES = ['up', 'down', 'north', 'south', 'east', 'west'];
const SIDE_FACES = ['north', 'south', 'east', 'west'];

/** `faces=` in the format's spelling: bottom/top/north/south/east/west/sides/all. */
function parseFaces(value) {
  const text = String(value || '').toLowerCase().trim();
  if (!text || text === 'all') return null;              /* every face */
  const out = [];
  text.split(/[\s,]+/).filter(Boolean).forEach(entry => {
    if (entry === 'sides') { SIDE_FACES.forEach(f => { if (out.indexOf(f) < 0) out.push(f); }); return; }
    const name = entry === 'top' ? 'up' : entry === 'bottom' ? 'down' : entry;
    if (ALL_FACES.indexOf(name) >= 0 && out.indexOf(name) < 0) out.push(name);
  });
  return out.length ? out : null;
}

/** `matchBlocks`: bare names, `name:meta`, `name:*`, and `*`/`all` for everything. */
function blockKey(name) {
  return name === '*' || name === 'all' || /^\d+$/.test(name) || name.indexOf(':') >= 0
    ? name : 'minecraft:' + name;
}

function matchBlockSpec(spec, blockName, meta, blockId) {
  const entries = String(spec || '').split(/[\s,]+/).filter(Boolean);
  if (!entries.length) return false;
  for (let i = 0; i < entries.length; i++) {
    let entry = entries[i];
    if (entry === '*' || entry === 'all') return true;
    /* packs written for 1.6-1.12 use the block's number (`matchBlocks=20` is glass), and those
     * files are still what people ship. The number is only honoured when the caller hands one
     * over, because a name and a number are not the same question. */
    if (/^\d+$/.test(entry)) {
      if (blockId !== undefined && blockId !== null && (blockId | 0) === parseInt(entry, 10)) return true;
      continue;
    }
    let wantedMeta = null;
    /* the namespace is also a colon: only a numeric or `*` tail is metadata */
    const colon = entry.lastIndexOf(':');
    if (colon > 0) {
      const tail = entry.slice(colon + 1);
      if (tail === '*') { wantedMeta = '*'; entry = entry.slice(0, colon); }
      else if (/^\d+$/.test(tail)) { wantedMeta = parseInt(tail, 10); entry = entry.slice(0, colon); }
    }
    if (/^\d+$/.test(entry)) {
      if (blockId == null || (blockId | 0) !== Number(entry)) continue;
    } else if (!blockName || blockKey(entry) !== blockKey(String(blockName))) continue;
    if (wantedMeta === null || wantedMeta === '*') return true;
    if (meta === undefined || meta === null) continue;
    if ((meta & 15) === wantedMeta) return true;
  }
  return false;
}

/** `matchTiles`: the texture a model already chose, without its path or `.png`. */
function matchTileSpec(spec, textureName) {
  const entries = String(spec || '').split(/[\s,]+/).filter(Boolean);
  if (!entries.length) return false;
  const bare = String(textureName || '').replace(/^.*\//, '').replace(/\.png$/i, '');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry === '*' || entry === 'all') return true;
    const name = entry.replace(/^.*\//, '').replace(/\.png$/i, '');
    if (name === bare) return true;
  }
  return false;
}

/**
 * The nearest picture the rule actually has, for a neighbour mask it may not name exactly.
 *
 * The order is the one the packs were written against: a diagonal only counts when both of the
 * sides beside it connect (a corner touching a block at the far end of both edges is not a corner),
 * opposite sides cannot both connect, and the remaining diagonals are dropped one at a time before
 * the sides are. The last answer is always the plain connected-or-not picture, which every set
 * that names anything at all has.
 */
function resolve(tiles, mask) {
  const has = m => Object.prototype.hasOwnProperty.call(tiles, String(m));
  if (has(mask)) return mask;

  let candidate = mask & 0xFF;

  /* a corner needs both of the sides it sits between */
  const cornerSides = { northWest: ['north', 'west'], northEast: ['north', 'east'], southEast: ['south', 'east'], southWest: ['south', 'west'] };
  DIAGONALS.forEach(corner => {
    const sides = cornerSides[corner];
    if ((candidate & BITS[corner]) && (!(candidate & BITS[sides[0]]) || !(candidate & BITS[sides[1]]))) {
      candidate &= ~BITS[corner];
    }
  });
  if (has(candidate)) return candidate;

  /* Two opposite sides *can* both connect — a one-block-wide row of glass connects north and
   * south, and that is mask 5, one of the 47. So the ladder does not take sides away: it drops
   * corners first, then the sides. */
  let ladder = candidate;
  for (let i = 0; i < DIAGONALS.length; i++) {
    ladder &= ~BITS[DIAGONALS[i]];
    if (has(ladder)) return ladder;
  }
  if (has(0)) return 0;
  return null;
}

// Classic OptiFine/MCPatcher tile positions are not raw mask numbers.
// For example east-only is tile 1; all sides and corners is tile 26.
const CTM_MASK_BY_TILE = [
  0, 2, 10, 8, 6, 12, 7, 14, 31, 47, 207, 159,
  4, 38, 110, 76, 3, 9, 11, 13, 143, 79, 111, 63,
  5, 55, 255, 205, 39, 78, 23, 46, 223, 191, 95, 175,
  1, 19, 155, 137, 27, 141, 139, 77, 239, 127, 15
];
const CTM_TILE_BY_MASK = new Map(CTM_MASK_BY_TILE.map((mask, tile) => [mask, tile]));

function classicTile(mask) {
  let sides = mask & 15;
  if ((sides & 3) === 3) sides |= mask & BITS.northEast;
  if ((sides & 6) === 6) sides |= mask & BITS.southEast;
  if ((sides & 12) === 12) sides |= mask & BITS.southWest;
  if ((sides & 9) === 9) sides |= mask & BITS.northWest;
  return CTM_TILE_BY_MASK.get(sides);
}

/**
 * The texture plane of each face, as the client draws it.
 *
 * A mask is two-dimensional: "the block above me connects" means the neighbour on the texture's
 * *up* edge, which is a different world direction on every face of a cube. Writing those by hand
 * is how an implementation gets a wall that connects sideways on its top face and not on its
 * sides. So each face gives two world vectors — `u` to the texture's right, `v` to its bottom —
 * and every mask bit is a (du, dv) step in that plane.
 *
 * up: seen from above, right is +X and down the picture is +Z, so the picture's top edge is north.
 */
const FACE_BASIS = {
  up: { u: [1, 0, 0], v: [0, 0, 1] },
  down: { u: [1, 0, 0], v: [0, 0, -1] },
  north: { u: [-1, 0, 0], v: [0, -1, 0] },
  south: { u: [1, 0, 0], v: [0, -1, 0] },
  east: { u: [0, 0, -1], v: [0, -1, 0] },
  west: { u: [0, 0, 1], v: [0, -1, 0] }
};

/* each mask bit as a step across the picture: du to the right, dv downwards */
const PICTURE_STEPS = {
  north: [0, -1], northEast: [1, -1], east: [1, 0], southEast: [1, 1],
  south: [0, 1], southWest: [-1, 1], west: [-1, 0], northWest: [-1, -1]
};

/** The world offset of one mask bit on one face, as [dx, dy, dz]. */
function offsetFor(face, bitName) {
  const basis = FACE_BASIS[face] || FACE_BASIS.north;
  const step = PICTURE_STEPS[bitName];
  if (!step) return null;
  return [
    step[0] * basis.u[0] + step[1] * basis.v[0],
    step[0] * basis.u[1] + step[1] * basis.v[1],
    step[0] * basis.u[2] + step[1] * basis.v[2]
  ];
}

/**
 * The mask for one face.
 *
 * `same(dx, dy, dz)` answers "does the neighbour that far away connect to this block", and that
 * question is the pack's to ask: `connect=block` compares block names, `connect=tile` compares the
 * textures they are drawn with, `connect=state` compares the full block state. This does not guess
 * which one was meant — it is handed a function that already knows.
 */
function maskFor(face, same) {
  let mask = 0;
  Object.keys(PICTURE_STEPS).forEach(bit => {
    const offset = offsetFor(face, bit);
    let connects = false;
    try {
      connects = !!same(offset[0], offset[1], offset[2]);
    } catch (e) {
      connects = false;
    }
    if (connects) mask |= BITS[bit];
  });
  return mask;
}

/**
 * One rule from one properties file.
 *
 * `tiles` is a function rather than a table: a set may name its pictures `0`…`46` (the mask value
 * is the index), a range, an arbitrary list (the position is the index), or a file name per entry.
 * All of those are the same lookup, so they are normalised into one.
 */
function compileRule(file, text, opts) {
  const properties = parseProperties(text);
  const method = (properties.method || 'ctm').trim().toLowerCase();
  const entries = parseTiles(properties.tiles || '');
  const tileNames = {};

  const base = file.replace(/[^/]*$/, '');
  entries.forEach((entry, index) => {
    /* The index is the *position* in the expanded list, whatever the entry is called: the docs
     * give `tiles=1 2 3 0 name 30-35` as indices 0..11, not as the numbers written. `<skip>` and
     * `<default>` keep their position and mean "this case has no picture of its own". */
    if (index > 255) return;
    const lower = entry.toLowerCase();
    if (lower === '<skip>' || lower === '<default>') { tileNames[index] = lower; return; }
    tileNames[index] = /\.png$/i.test(entry) && entry.indexOf('/') >= 0
      ? entry                                   /* a full path is used as written */
      : base + entry.replace(/\.png$/i, '') + '.png';
  });

  return {
    file,
    method,
    properties,
    tiles: tileNames,
    tileCount: Object.keys(tileNames).length,
    matchBlocks: properties.matchBlocks || properties.blocks || null,
    matchTiles: properties.matchTiles || null,
    faces: parseFaces(properties.faces),
    connect: properties.connect === undefined ? null : String(properties.connect).trim(),
    metadata: properties.metadata === undefined ? null : String(properties.metadata),
    weight: properties.weight ? parseInt(properties.weight, 10) || 0 : 0,
    /* methods that do not look at neighbours at all, and the two that look at one axis */
    single: /^(overlay|overlay_ctm|overlay_random|overlay_repeat|overlay_fixed|repeat|random|fixed)$/.test(method),
    axis: method === 'horizontal' ? 'horizontal'
      : method === 'vertical' ? 'vertical'
        : method === 'top' ? 'top'
          : method === 'horizontal+vertical' ? 'horizontal+vertical'
            : method === 'vertical+horizontal' ? 'vertical+horizontal'
              : null,
    /* `connect` decides what "the same" means; the caller does the comparing, this only says
     * which comparison the file asked for */
    connect: (properties.connect || null) && String(properties.connect).trim().toLowerCase(),
    note: opts && opts.note ? opts.note : null
  };
}

/**
 * The name the client's atlas knows a picture by.
 *
 * A pack path is `assets/<domain>/<rest>`; the client's own name for the same file is
 * `<domain>:<rest>`, and the atlas is keyed by that name. Getting this wrong is silent — the
 * atlas simply has no sprite under the name the renderer asks for — so it lives here, with the
 * rest of the format.
 */
function atlasName(path) {
  const text = String(path || '').replace(/^\/+/, '').replace(/^assets\//, '');
  const cut = text.indexOf('/');
  const named = cut < 0 ? text
    : (text.indexOf(':') >= 0 && text.indexOf(':') < cut)
      ? text
      : text.slice(0, cut) + ':' + text.slice(cut + 1);
  /* A sprite's name is what it is called, not the file it comes from: the client appends ".png"
   * to a texture's name when it goes looking for the file, and a vanilla texture's name does not
   * carry the "textures/" folder either. A name that still has the extension asks the client for
   * "…/5.png.png", which is not a file, and the sprite is then quietly missing from the atlas. */
  return named.replace(/^([^:]+:)?textures\//, '$1').replace(/\.png$/i, '');
}

/** The file the client asks for, given a sprite's name: the name plus the extension. */
function atlasRequest(name) {
  const text = String(name || '');
  return /\.png$/i.test(text) ? text : text + '.png';
}

/** Where that file lives in a pack: `assets/<domain>/<path>`, which is the entry a zip has. */
function atlasPath(name) {
  const text = String(name || '');
  const cut = text.indexOf(':');
  const domain = cut < 0 ? 'minecraft' : text.slice(0, cut);
  const rest = cut < 0 ? text : text.slice(cut + 1);
  return 'assets/' + domain + '/' + (/\.png$/i.test(rest) ? rest : rest + '.png');
}

/** Every picture those rules name, once each, as atlas names. */
function atlasNames(rules) {
  const seen = new Set();
  const out = [];
  (rules || []).forEach(rule => {
    Object.keys(rule.tiles || {}).forEach(mask => {
      const path = rule.tiles[mask];
      if (!path || /^</.test(path)) return;
      const name = atlasName(path);
      if (seen.has(name)) return;
      seen.add(name);
      out.push(name);
    });
  });
  return out;
}


/**
 * The rule set, built from whatever the pack search found.
 *
 * Nothing is read from disk here: the caller hands over file text. That keeps this testable
 * without a pack, and keeps the pack walk in one place.
 */
function createCtm(opts) {
  const options = opts || {};
  const note = typeof options.note === 'function' ? options.note : () => {};
  const rules = [];
  const byBlock = new Map();
  const byTile = new Map();

  function index(rule) {
    if (rule.matchBlocks) {
      String(rule.matchBlocks).split(/[\s,]+/).filter(Boolean).forEach(name => {
        const bare = blockKey(name.replace(/:\*$/, '').replace(/:\d+$/, ''));
        if (!byBlock.has(bare)) byBlock.set(bare, []);
        byBlock.get(bare).push(rule);
      });
    }
    if (rule.matchTiles) {
      String(rule.matchTiles).split(/[\s,]+/).filter(Boolean).forEach(name => {
        const bare = name.replace(/^.*\//, '').replace(/\.png$/i, '');
        if (!byTile.has(bare)) byTile.set(bare, []);
        byTile.get(bare).push(rule);
      });
    }
  }

  function add(file, text) {
    if (!/@CTM|method\s*=|matchBlocks|matchTiles/i.test(String(text || ''))) return null;
    /* read once per file: the packs are re-read when a pack is added or removed, and the rules
     * from the earlier read are still right */
    const already = rules.some(rule => rule.file === file);
    if (already) return null;
    const rule = compileRule(file, text, { note });
    rules.push(rule);
    index(rule);
    return rule;
  }

  /**
   * The comparison the file asked for. `block` is the default for a block rule and `tile` for one
   * that matched by texture, which is what the format specifies.
   */
  function connectKind(rule) {
    if (!rule) return 'block';
    if (rule.connect) return rule.connect;
    return rule.matchTiles && !rule.matchBlocks ? 'tile' : 'block';
  }

  /**
   * Only the neighbours the method looks at: a horizontal rule connects left and right and must
   * not be given a mask with a top edge in it, or it would ask for a picture that does not exist.
   */
  function narrow(rule, mask) {
    if (!rule || !rule.axis) return mask;
    const keep = rule.axis === 'horizontal' ? (BITS.east | BITS.west)
      : rule.axis === 'vertical' ? (BITS.north | BITS.south)
        : rule.axis === 'top' ? BITS.north
          : 0xFF;
    return rule.axis === 'horizontal+vertical' || rule.axis === 'vertical+horizontal'
      ? mask : (mask & keep);
  }

  // A conservative prefilter: sprite selectors cannot be decided until a face
  // supplies its texture. Metadata and face restrictions are resolved later.
  function mayMatchBlock(name, id) {
    return byTile.size > 0 || byBlock.has('*') || byBlock.has(String(id))
      || (name != null && byBlock.has(blockKey(String(name))));
  }

  /** Every rule that matches this block and this texture, in the order the pack listed them. */
  function rulesFor(blockName, meta, textureName, blockId) {
    const matched = [];
    if (blockName) {
      const direct = byBlock.get(blockKey(String(blockName)));
      if (direct) direct.forEach(rule => {
        if (matchBlockSpec(rule.matchBlocks, blockName, meta, blockId)) matched.push(rule);
      });
    }
    /* a rule that names the block by its number is filed under that number, and the renderer
     * often has the number and not the name */
    if (blockId !== undefined && blockId !== null) {
      const numeric = byBlock.get(String(blockId | 0));
      if (numeric) numeric.forEach(rule => {
        if (matchBlockSpec(rule.matchBlocks, blockName, meta, blockId) && matched.indexOf(rule) < 0) matched.push(rule);
      });
    }
    if (blockName || blockId !== undefined) {
      const everything = byBlock.get('*');
      if (everything) everything.forEach(rule => { if (matched.indexOf(rule) < 0) matched.push(rule); });
    }
    if (textureName) {
      const bare = String(textureName).replace(/^.*\//, '').replace(/\.png$/i, '');
      const direct = byTile.get(bare);
      if (direct) direct.forEach(rule => { if (matched.indexOf(rule) < 0) matched.push(rule); });
    }
    /* a heavier rule wins, which is how a pack says "this one, unless that one applies" */
    matched.sort((a, b) => (b.weight || 0) - (a.weight || 0));
    return matched;
  }

  /**
   * The picture to draw, given a mask or -1 for "do not connect this face at all".
   * Answers null when no rule applies, and the caller keeps its own texture.
   */
  function tileFor(rule, mask) {
    if (!rule) return null;
    if (rule.method === 'ctm_compact' || /^overlay/.test(rule.method)) {
      /* the compact and overlay layouts number their pictures by a table this does not carry yet;
       * answering with the wrong one is worse than answering nothing, so the block keeps its own
       * texture and the summary says why */
      return null;
    }
    if (rule.single) {
      const first = Object.keys(rule.tiles).map(Number).sort((a, b) => a - b)[0];
      return first === undefined ? null : rule.tiles[first];
    }
    const normalized = mask < 0 ? 0 : mask;
    const which = rule.method === 'ctm' && rule.tileCount === 47
      ? classicTile(normalized) : resolve(rule.tiles, narrow(rule, normalized));
    if (which == null) return null;
    const tile = rule.tiles[which];
    /* `<skip>` says this case has no picture, `<default>` says use the block's own */
    if (!tile || /^</.test(tile)) return null;
    return tile;
  }

  function summary() {
    if (!rules.length) return 'no connected-texture rules in the packs';
    return rules.length + (rules.length === 1 ? ' rule' : ' rules')
      + ' from ' + new Set(rules.map(rule => rule.file.replace(/\/[^/]*$/, ''))).size + ' set(s)'
      + ' (' + rules.map(rule => rule.method).filter((m, i, all) => all.indexOf(m) === i).join(', ') + ')';
  }

  return {
    add,
    rules: () => rules,
    rulesFor,
    mayMatchBlock,
    tileFor,
    summary,
    /* for the report, and for the renderer's own cache key */
    byBlock: () => byBlock,
    byTile: () => byTile
  };
}

/**
 * Move one quad from the picture it was baked against to another picture in the same atlas.
 *
 * The client bakes a quad's texture coordinates into its vertex data: each vertex carries two
 * floats, the atlas position of the corner, not a place within the picture. That is why swapping
 * the sprite alone changes nothing on screen — the coordinates still point at the old picture.
 *
 * So the corners are read back into picture space (0..16, which is what a quad's face UVs are),
 * and written out through the new picture's own atlas box. Both pictures are in the same atlas, so
 * this is arithmetic on the numbers already there; nothing is re-uv-mapped from the model.
 *
 * `layout` is where the two texture floats live in the vertex: the block format is 8 floats — three
 * for the corner, four for the colour and light — read as an Int32Array by the buffer. Each vertex
 * is `stride` floats, the texture pair is at `offset`.
 */
function rebakeQuad(vertexData, from, to, layout) {
  const where = layout || { stride: 8, offset: 4 };
  if (!vertexData || !from || !to) return false;
  const data = vertexData.data || vertexData;
  if (!data || typeof data.length !== 'number') return false;
  const fromU = from.minU, fromV = from.minV;
  const fromWidth = from.maxU - from.minU;
  const fromHeight = from.maxV - from.minV;
  const toWidth = to.maxU - to.minU;
  const toHeight = to.maxV - to.minV;
  if (!(fromWidth > 0) || !(fromHeight > 0)) return false;

  /* the ints are the floats' bits: one view, no copy */
  const floats = (data.buffer && data.buffer.byteLength)
    ? new Float32Array(data.buffer, data.byteOffset || 0, data.length)
    : null;
  if (!floats) return false;
  const vertices = Math.floor(data.length / where.stride);
  for (let i = 0; i < vertices; i++) {
    const at = i * where.stride + where.offset;
    if (at + 1 >= floats.length) break;
    const u = floats[at];
    const v = floats[at + 1];
    floats[at] = to.minU + (u - fromU) * toWidth / fromWidth;
    floats[at + 1] = to.minV + (v - fromV) * toHeight / fromHeight;
  }
  return true;
}

/** The atlas box of a sprite, as the four numbers the re-bake needs. */
function boxOf(sprite) {
  if (!sprite) return null;
  const out = {
    minU: sprite.$minU, minV: sprite.$minV,
    maxU: sprite.$maxU, maxV: sprite.$maxV
  };
  if (typeof out.minU !== 'number' || typeof out.maxU !== 'number') return null;
  if (!(out.maxU > out.minU) || !(out.maxV > out.minV)) return null;
  return out;
}

module.exports = {
  BITS, DIAGONALS, SIDES, OPPOSITE, FACE_BASIS, PICTURE_STEPS, ALL_FACES,
  parseProperties, parseTiles, parseFaces, matchBlockSpec, matchTileSpec,
  offsetFor, maskFor, resolve, compileRule, createCtm, rebakeQuad, boxOf,
  atlasName, atlasNames, atlasRequest, atlasPath
};
