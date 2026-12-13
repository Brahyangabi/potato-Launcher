/**
 * Where a picture can live in an atlas that somebody else built.
 *
 * The client stitches its block atlas once per resource build, and every sprite in it
 * is a rectangle of one GL texture. That is why connected textures normally need a
 * rebuild: a face can only point at pixels that are already in that texture, and the
 * only way the client adds pixels is to build the atlas again -- which is the reload
 * that freezes a running world here.
 *
 * There is another way in, and it needs no rebuild: the atlas is a texture this page
 * can write to. Find a rectangle of it that no sprite occupies, upload the picture
 * there with `texSubImage2D`, and a quad pointed at those coordinates draws the new
 * picture with the atlas already bound. The client never learns a sprite was added and
 * never rebuilds anything.
 *
 * This module is the arithmetic half of that: which pixels are taken, and where a
 * rectangle of a given size fits. It reads sprite boxes as the client reports them --
 * `$minU/$maxU/$minV/$maxV`, normalised against the atlas size -- and answers in whole
 * pixels, because a texel is the unit that `texSubImage2D` takes.
 *
 * A sprite box that is empty or inverted is a sprite the client did not draw: those are
 * skipped rather than turned into a rectangle covering the whole atlas, which is the
 * one mistake here that would corrupt every texture in the game.
 */

/** the pixel rectangle a sprite's normalised box occupies, or null */
function rectOf(sprite, width, height) {
  if (!sprite || typeof sprite !== 'object') return null;
  let minU; let maxU; let minV; let maxV;
  try {
    /* `$minU` is the client's own spelling; the plain one is what a test and this
     * module's own output use, and both mean the same four numbers */
    minU = +(sprite.$minU !== undefined ? sprite.$minU : sprite.minU);
    maxU = +(sprite.$maxU !== undefined ? sprite.$maxU : sprite.maxU);
    minV = +(sprite.$minV !== undefined ? sprite.$minV : sprite.minV);
    maxV = +(sprite.$maxV !== undefined ? sprite.$maxV : sprite.maxV);
  } catch (e) {
    return null;
  }
  if (![minU, maxU, minV, maxV].every((n) => Number.isFinite(n))) return null;
  if (!(maxU > minU) || !(maxV > minV)) return null;
  const x0 = Math.round(minU * width);
  const x1 = Math.round(maxU * width);
  const y0 = Math.round(minV * height);
  const y1 = Math.round(maxV * height);
  if (x1 <= x0 || y1 <= y0) return null;
  /* clamped, because a sprite at the edge can round one texel outside */
  return {
    x0: Math.max(0, Math.min(width, x0)),
    y0: Math.max(0, Math.min(height, y0)),
    x1: Math.max(0, Math.min(width, x1)),
    y1: Math.max(0, Math.min(height, y1))
  };
}

/**
 * Every pixel the atlas already uses, as a grid of 0/1.
 *
 * `sprites` is anything iterable of client sprites; a sprite that cannot be read is
 * skipped. The grid is one byte per texel -- a 2048 square is four megabytes, which is
 * the largest this is used at and is built once per atlas.
 */
function occupancyOf(sprites, width, height) {
  const grid = new Uint8Array(width * height);
  let taken = 0;
  for (const sprite of sprites || []) {
    const rect = rectOf(sprite, width, height);
    if (!rect) continue;
    for (let y = rect.y0; y < rect.y1; y++) {
      const row = y * width;
      for (let x = rect.x0; x < rect.x1; x++) {
        if (!grid[row + x]) { grid[row + x] = 1; taken += 1; }
      }
    }
  }
  return { grid, taken };
}

/**
 * The first free place a `w` by `h` rectangle fits, with `pad` texels of clearance.
 *
 * First fit, in reading order, and deliberately not clever: an atlas this seam writes
 * to is a few hundred texels a side, the search runs once per atlas build, and a
 * packing heuristic that is wrong is a corrupted texture rather than a slow one.
 *
 * @returns {{x: number, y: number}|null} the top-left texel, or null when it does not fit
 */
function place(occupancy, width, height, w, h, pad = 1) {
  if (!occupancy || !occupancy.grid) return null;
  const need = Math.max(1, w | 0);
  const tall = Math.max(1, h | 0);
  const gap = Math.max(0, pad | 0);
  if (need > width || tall > height) return null;
  const { grid } = occupancy;
  const fits = (x, y) => {
    for (let yy = y - gap; yy < y + tall + gap; yy++) {
      if (yy < 0 || yy >= height) continue;
      const row = yy * width;
      for (let xx = x - gap; xx < x + need + gap; xx++) {
        if (xx < 0 || xx >= width) continue;
        if (grid[row + xx]) return false;
      }
    }
    return true;
  };
  for (let y = 0; y + tall <= height; y++) {
    for (let x = 0; x + need <= width; x++) {
      if (grid[y * width + x]) continue;
      if (fits(x, y)) return { x, y };
    }
  }
  return null;
}

/**
 * Mark a rectangle as used, so the next picture is not placed on top of it.
 *
 * `place` answers a free rectangle; nothing in the atlas is free until it is written,
 * so this is what keeps two pictures from sharing texels when they are placed in the
 * same pass. The same `pad` is taken as used, because a filtered sample of the atlas
 * reads one texel outside the box.
 */
function mark(occupancy, x, y, w, h, width, height, pad = 1) {
  if (!occupancy || !occupancy.grid) return 0;
  const gap = Math.max(0, pad | 0);
  let taken = 0;
  for (let yy = Math.max(0, y - gap); yy < Math.min(height, y + h + gap); yy++) {
    const row = yy * width;
    for (let xx = Math.max(0, x - gap); xx < Math.min(width, x + w + gap); xx++) {
      if (!occupancy.grid[row + xx]) { occupancy.grid[row + xx] = 1; taken += 1; }
    }
  }
  occupancy.taken += taken;
  return taken;
}

/**
 * The texture box a placed rectangle is addressed by, in the client's own units.
 *
 * The same normalised four numbers a sprite carries, so a quad re-pointed at this
 * needs nothing else: the client's vertex data holds UVs, and UVs are what this is.
 */
function boxOf(x, y, w, h, width, height) {
  return { minU: x / width, minV: y / height, maxU: (x + w) / width, maxV: (y + h) / height };
}

module.exports = { rectOf, occupancyOf, place, mark, boxOf };
