/* Connected textures: the rules a resource pack ships, read the way the format defines them.
 *
 * A pack puts them under `assets/<domain>/mcpatcher/ctm/<set>/<name>.properties` (the older
 * layout lets them sit directly in `ctm/`), each one naming the blocks or tiles it applies to and
 * a set of pictures indexed by which of a block's eight neighbours look the same. Nothing here
 * draws anything: this module turns that text into a decision, `which picture for this block, on
 * this face, with these neighbours`, so the renderer can ask once per face and get a sprite name
 * back.
 *
 * The mask is the format's own:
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

function parseFaces(value) {
  const text = String(value || '').toLowerCase();
  if (!text || text === 'all') return null;              /* every face */
  if (text === 'sides') return ['north', 'east', 'south', 'west'];
  if (text.indexOf('top') >= 0 && text.indexOf('bottom') >= 0) return ['up', 'down', 'sides'];
  return text.split(/[\s,]+/).filter(Boolean);
}

/** `matchBlocks`: bare names, `name:meta`, `name:*`, and `*`/`all` for everything. */
function matchBlockSpec(spec, blockName, meta) {
  const entries = String(spec || '').split(/[\s,]+/).filter(Boolean);
  if (!entries.length) return false;
  for (let i = 0; i < entries.length; i++) {
    let entry = entries[i];
    if (entry === '*' || entry === 'all') return true;
    let wantedMeta = null;
    /* the namespace is also a colon: only a numeric or `*` tail is metadata */
    const colon = entry.lastIndexOf(':');
    if (colon > 0) {
      const tail = entry.slice(colon + 1);
      if (tail === '*') { wantedMeta = '*'; entry = entry.slice(0, colon); }
      else if (/^\d+$/.test(tail)) { wantedMeta = parseInt(tail, 10); entry = entry.slice(0, colon); }
    }
    if (entry !== blockName) continue;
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

  /* both sides of one axis cannot connect through the block */
  let axis = candidate;
  if ((axis & BITS.north) && (axis & BITS.south)) axis &= ~(BITS.north | BITS.south);
  if ((axis & BITS.east) && (axis & BITS.west)) axis &= ~(BITS.east | BITS.west);
  if (has(axis)) return axis;

  /* then the diagonals, one at a time, and the sides last */
  let ladder = axis;
  for (let i = 0; i < DIAGONALS.length; i++) {
    ladder &= ~BITS[DIAGONALS[i]];
    if (has(ladder)) return ladder;
  }
  if (has(0)) return 0;
  return null;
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
  if (entries.length) {
    entries.forEach((entry, index) => {
      const numeric = /^\d+$/.test(entry);
      /* `tiles=0-46` names pictures by number; `tiles=stone dirt` names them by file, and then
       * the position in the list is the picture's index */
      const maskKey = numeric ? parseInt(entry, 10) : index;
      if (maskKey > 255) return;
      tileNames[maskKey] = numeric ? (base + entry + '.png') : (base + entry.replace(/\.png$/i, '') + '.png');
    });
  }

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
    /* methods that do not look at neighbours at all */
    single: /^(horizontal|vertical|overlay|repeat|fixed)$/.test(method),
    note: opts && opts.note ? opts.note : null
  };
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
        const bare = name.replace(/:\*$/, '').replace(/:\d+$/, '');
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
    const rule = compileRule(file, text, { note });
    rules.push(rule);
    index(rule);
    return rule;
  }

  /** Every rule that matches this block and this texture, in the order the pack listed them. */
  function rulesFor(blockName, meta, textureName) {
    const matched = [];
    if (blockName) {
      const direct = byBlock.get(String(blockName));
      if (direct) direct.forEach(rule => {
        if (matchBlockSpec(rule.matchBlocks, blockName, meta)) matched.push(rule);
      });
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
    if (rule.single) {
      const first = Object.keys(rule.tiles).sort((a, b) => a - b)[0];
      return first === undefined ? null : rule.tiles[first];
    }
    const which = resolve(rule.tiles, mask < 0 ? 0 : mask);
    return which === null ? null : (rule.tiles[which] || null);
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
    tileFor,
    summary,
    /* for the report, and for the renderer's own cache key */
    byBlock: () => byBlock,
    byTile: () => byTile
  };
}

module.exports = {
  BITS, DIAGONALS, SIDES, OPPOSITE,
  parseProperties, parseTiles, parseFaces, matchBlockSpec, matchTileSpec,
  resolve, compileRule, createCtm
};
