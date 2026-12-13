#!/usr/bin/env node
/**
 * Free texels in an atlas the client built.
 *
 * A face can only draw pixels that are in the atlas texture, and the client only adds
 * pixels by rebuilding -- which is the reload that freezes this client. So the pictures
 * go into space nobody is using, and this is the arithmetic that says where.
 *
 * Wrong here is not slow, it is every texture in the game: a rectangle placed on top of
 * a sprite overwrites it for the rest of the session.
 */
'use strict';

const path = require('path');
const atlas = require(path.join(__dirname, '..', 'tools/forgejs/forge/atlasfree.js'));

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/** a sprite the client would report: 16 by 16 in a 256 atlas, at (x, y) */
const spriteAt = (x, y, w, h, size = 256) => ({
    $minU: x / size, $minV: y / size, $maxU: (x + w) / size, $maxV: (y + h) / size
});

check('a sprite box is read as the texels it covers',
    JSON.stringify(atlas.rectOf(spriteAt(32, 48, 16, 16), 256, 256)) === JSON.stringify({ x0: 32, y0: 48, x1: 48, y1: 64 }),
    JSON.stringify(atlas.rectOf(spriteAt(32, 48, 16, 16), 256, 256)));

check('an empty box is not a rectangle',
    atlas.rectOf({ $minU: 0.5, $maxU: 0.5, $minV: 0, $maxV: 0.1 }, 256, 256) === null);
check('an inverted box is not a rectangle',
    atlas.rectOf({ $minU: 0.8, $maxU: 0.2, $minV: 0, $maxV: 0.1 }, 256, 256) === null);
check('a sprite with no numbers is not a rectangle', atlas.rectOf({}, 256, 256) === null);

const occupancy = atlas.occupancyOf([spriteAt(0, 0, 16, 16), spriteAt(16, 0, 16, 16)], 256, 256);
check('the occupied texels are counted, not the sprites', occupancy.taken === 512, String(occupancy.taken));

const free = atlas.place(occupancy, 256, 256, 16, 16);
check('a 16 by 16 picture fits in a mostly empty atlas', !!free, String(free));
check('and it does not land on a sprite',
    !!free && (free.y > 0 || free.x >= 16), JSON.stringify(free));
/* two 16-wide sprites fill x 0..32; one texel of clearance puts the picture at 33 */
check('first fit is in reading order, after the texel of clearance',
    !!free && free.y === 0 && free.x === 33, JSON.stringify(free));

/* a full atlas must answer "no", not a rectangle that overwrites something */
const full = atlas.occupancyOf([spriteAt(0, 0, 256, 256)], 256, 256);
check('a full atlas has nowhere to put a picture', atlas.place(full, 256, 256, 16, 16) === null);

/* padding: a picture one texel from a sprite bleeds into it when the atlas is filtered */
const tight = atlas.occupancyOf([spriteAt(0, 0, 16, 16)], 256, 256);
const padded = atlas.place(tight, 256, 256, 16, 16, 1);
check('with padding, a picture is not placed against a sprite', !!padded && padded.x >= 17,
    JSON.stringify(padded));

/* the box a quad is pointed at is the same normalised form a sprite uses */
const box = atlas.boxOf(32, 16, 16, 16, 256, 256);
check('a placed rectangle is addressed the way a sprite is',
    box.minU === 0.125 && box.minV === 0.0625 && box.maxU === 0.1875 && box.maxV === 0.125,
    JSON.stringify(box));

/* nothing fits in a picture that is bigger than the atlas */
check('a picture larger than the atlas does not fit',
    atlas.place(occupancy, 256, 256, 512, 512) === null);

/* 1.12 atlases are 256 by default; a 4096 one must still answer in whole texels */
const big = atlas.occupancyOf([{ $minU: 0, $minV: 0, $maxU: 16 / 4096, $maxV: 16 / 4096 }], 4096, 4096);
check('a bigger atlas is measured in its own texels',
    atlas.place(big, 4096, 4096, 16, 16).x === 17, JSON.stringify(atlas.place(big, 4096, 4096, 16, 16)));

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\natlas free: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('\natlas free: ' + pass + ' passed, 0 failed');
console.log('ATLAS FREE OK');
