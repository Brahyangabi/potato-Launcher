/**
 * The plan for writing pictures into an atlas that somebody else built.
 *
 * `atlasfree.js` answers where one rectangle fits. This is the rest of the decision:
 * how large the atlas is when the client will not say, how to read the values out of a
 * client hash map without calling into the client, and the pass that places every
 * picture and reports what did not fit.
 *
 * Two of those are guarded by the same rule. A plan that guesses the atlas size writes
 * the picture at the wrong place; a plan that cannot read the sprites writes it on top
 * of the game's own textures. Either is worse than no connected textures at all, so
 * both answer nothing instead of guessing, and the report says which one was missing.
 */

const { occupancyOf, place, mark, boxOf } = require('./atlasfree.js');

/* the client's block atlas is 256 a side on this version and can be raised to 4096;
 * anything outside that range is not an atlas size, it is a bad number */
const MIN_ATLAS = 64;
const MAX_ATLAS = 16384;

/** a field the client spells with a `$`, and this module's own callers without one */
function field(value, name) {
  if (!value) return undefined;
  if (value['$' + name] !== undefined) return value['$' + name];
  return value[name];
}

function powerOfTwo(value) {
  const size = Math.round(value);
  if (!(size >= MIN_ATLAS && size <= MAX_ATLAS)) return 0;
  /* the atlas is a power of two: `texSubImage2D` needs whole texels, and a fractional
   * estimate is only ever one of the two numbers being wrong */
  if ((size & (size - 1)) !== 0) return 0;
  return size;
}

/**
 * The atlas's pixel size, from a sprite.
 *
 * The client records the size of the texture it uploaded, which is the first thing to
 * ask for. When it does not, a sprite still answers: it knows its own size in pixels
 * (`iconWidth`/`iconHeight`) and the fraction of the atlas it covers, and those two
 * together are the atlas. A sprite that only covers part of a pixel column, or an
 * estimate that is not a whole power of two within a percent, answers nothing — this is
 * the number every write is measured against.
 */
function atlasSize(sprites) {
  const tally = new Map();
  for (const sprite of sprites || []) {
    const iconWidth = Number(field(sprite, 'iconWidth'));
    const iconHeight = Number(field(sprite, 'iconHeight'));
    if (!(iconWidth > 0) || !(iconHeight > 0)) continue;
    /* rectOf needs the atlas to answer in texels, and the atlas is the thing being
     * looked for — so the fractions are read here, not from it */
    const minU = Number(field(sprite, 'minU'));
    const maxU = Number(field(sprite, 'maxU'));
    const minV = Number(field(sprite, 'minV'));
    const maxV = Number(field(sprite, 'maxV'));
    if (![minU, maxU, minV, maxV].every((n) => Number.isFinite(n))) continue;
    const across = maxU - minU;
    const down = maxV - minV;
    if (!(across > 0) || !(down > 0)) continue;
    const width = powerOfTwo(iconWidth / across);
    const height = powerOfTwo(iconHeight / down);
    if (!width || !height) continue;
    if (Math.abs(iconWidth / across - width) / width > 0.01) continue;
    if (Math.abs(iconHeight / down - height) / height > 0.01) continue;
    const key = width + 'x' + height;
    const seen = tally.get(key) || { width, height, votes: 0 };
    seen.votes += 1;
    tally.set(key, seen);
  }
  let best = null;
  for (const seen of tally.values()) {
    if (!best || seen.votes > best.votes) best = seen;
  }
  return best ? { width: best.width, height: best.height, votes: best.votes } : null;
}

/** a TeaVM array is an object with the real array in `.data` */
function unwrapArray(held) {
  if (!held || typeof held !== 'object') return null;
  if (Array.isArray(held)) return held;
  if (held.data && typeof held.data.length === 'number') return held.data;
  if (typeof held.length === 'number') return held;
  return null;
}

/** the value an entry holds, in whichever spelling this build gave it */
function valueOfEntry(entry) {
  if (entry.$value3 !== undefined) return entry.$value3;
  if (entry.$value !== undefined) return entry.$value;
  if (entry.value !== undefined && entry.key !== undefined) return entry.value;
  return entry;
}

/**
 * The values in one structure.
 *
 * A java HashMap is an array of buckets, and a bucket is a chain: the entry at the
 * bucket and then whatever `$next` holds. Reading only the bucket and calling it the
 * map is how a read of a map with a hundred sprites finds sixteen of them -- and a
 * sprite list that is sixteen long is a list this seam should not trust.
 */
function valuesOf(held) {
  if (!held || typeof held !== 'object') return null;
  /* a JS Map, which is what a TeaVM HashMap is a thin wrapper over on some builds */
  if (typeof held.values === 'function' && typeof held.get === 'function') {
    try { return Array.from(held.values()); } catch (e) { /* not a Map */ }
  }
  const list = unwrapArray(held);
  if (list) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      let entry = list[i];
      /* a chain longer than this is not a bucket list, it is a cycle */
      for (let guard = 0; entry && typeof entry === 'object' && guard < 65536; guard++) {
        out.push(valueOfEntry(entry));
        entry = entry.$next5 !== undefined ? entry.$next5 : entry.next;
      }
    }
    const objects = out.filter((value) => value && typeof value === 'object');
    return objects.length ? objects : null;
  }
  /* a plain object keyed by name: its own fields are the values */
  const keys = Object.keys(held);
  if (!keys.length) return null;
  const objects = keys.map((key) => held[key]).filter((value) => value && typeof value === 'object');
  return objects.length ? objects : null;
}

/**
 * The values a client hash map holds, without a call into the client.
 *
 * A call would be a resumable method, and this runs inside a frame — the same reason
 * nothing else here asks the client a question. So the shapes TeaVM's HashMap takes are
 * tried in turn and the first that yields anything answers. Nothing is invented: an
 * object with no values in any of those shapes answers null, and the caller reports
 * that instead of writing over textures it could not see.
 */
function mapValues(map) {
  const names = ['$backingMap', '$map', '$backing', '$elementData', '$values', '$valueList',
    '$table', '$entries', '$slots'];
  for (const name of names) {
    const held = map ? map[name] : null;
    if (!held) continue;
    const out = valuesOf(held);
    if (out && out.length) return out;
  }
  return valuesOf(map);
}

/** only the values that are sprites: the probe above can also land on bookkeeping */
function spritesIn(values, minimum) {
  const out = [];
  for (const value of values || []) {
    if (!value || typeof value !== 'object') continue;
    if (typeof field(value, 'minU') !== 'number') continue;
    if (typeof field(value, 'maxU') !== 'number') continue;
    out.push(value);
  }
  return out.length >= (minimum | 0) ? out : null;
}

/**
 * Place every picture, in order, and say what was left out.
 *
 * `limit` is a budget rather than a rule of the format: every picture is one decode and
 * one upload, and a pack set with a thousand of them is a page writing a thousand
 * rectangles into a texture the game is drawing with. What is past the budget is counted
 * and reported, so a pack that is only partly there says so.
 */
function plan(input) {
  const options = input || {};
  const width = options.width | 0;
  const height = options.height | 0;
  const limit = options.limit === undefined ? 96 : (options.limit | 0);
  const pad = options.pad === undefined ? 1 : (options.pad | 0);
  const pictures = options.pictures || [];
  const out = { placements: [], skipped: 0, budget: 0, full: false, width, height, taken: 0 };
  if (!width || !height) return out;
  const occupancy = occupancyOf(options.sprites || [], width, height);
  for (const picture of pictures) {
    if (out.placements.length >= limit) { out.budget += 1; continue; }
    const w = picture.width | 0;
    const h = picture.height | 0;
    if (!(w > 0) || !(h > 0)) { out.skipped += 1; continue; }
    const at = place(occupancy, width, height, w, h, pad);
    if (!at) { out.skipped += 1; out.full = true; continue; }
    out.placements.push({
      name: picture.name,
      x: at.x, y: at.y, width: w, height: h,
      box: boxOf(at.x, at.y, w, h, width, height)
    });
    mark(occupancy, at.x, at.y, w, h, width, height, pad);
  }
  out.taken = occupancy.taken;
  return out;
}

module.exports = { atlasSize, mapValues, spritesIn, plan, MIN_ATLAS, MAX_ATLAS };
