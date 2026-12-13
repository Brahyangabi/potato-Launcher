#!/usr/bin/env node
/**
 * The plan for writing pictures into the client's atlas.
 *
 * Every mistake here lands on the game's own textures, so the interesting checks are
 * the refusals: an atlas of unknown size, a sprite list that cannot be read, a picture
 * that does not fit. Each of those has to answer nothing rather than a rectangle.
 */
'use strict';

const path = require('path');
const plan = require(path.join(__dirname, '..', 'tools/forgejs/forge/atlasplan.js'));

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const sprite = (x, y, w, h, size = 256, icon) => ({
    $minU: x / size, $minV: y / size, $maxU: (x + w) / size, $maxV: (y + h) / size,
    $iconWidth: icon === undefined ? w : icon, $iconHeight: icon === undefined ? h : icon
});

/* ---- the atlas size, when the client will not say ---- */
const sized = plan.atlasSize([sprite(0, 0, 16, 16), sprite(16, 0, 32, 32)]);
check('two sprites of different sizes agree on the atlas',
    !!sized && sized.width === 256 && sized.height === 256, JSON.stringify(sized));
check('a 4096 atlas is read as 4096', (function () {
    const big = plan.atlasSize([sprite(4096 - 16, 0, 16, 16, 4096)]);
    return !!big && big.width === 4096;
})(), JSON.stringify(plan.atlasSize([sprite(4096 - 16, 0, 16, 16, 4096)])));

check('with no sprite that knows its size, the answer is nothing',
    plan.atlasSize([{ $minU: 0, $minV: 0, $maxU: 0.0625, $maxV: 0.0625 }]) === null);
check('a size that is not a power of two is refused, not rounded',
    plan.atlasSize([{ $minU: 0, $minV: 0, $maxU: 100 / 300, $maxV: 100 / 300, $iconWidth: 100, $iconHeight: 100 }]) === null);
check('an empty sprite box is not a size', plan.atlasSize([{ $minU: 0.5, $minV: 0, $maxU: 0.5, $maxV: 0.1, $iconWidth: 16, $iconHeight: 16 }]) === null);

/* ---- reading a client hash map without calling the client ---- */
check('a JS Map answers its values', (function () {
    const map = new Map([['a', 1], ['b', 2]]);
    const values = plan.mapValues(map);
    return !!values && values.length === 2 && values.includes(2);
})(), JSON.stringify(plan.mapValues(new Map([['a', 1]]))));
check('a TeaVM map behind a backing JS Map answers its values', (function () {
    const map = { $backingMap: new Map([['s', { $minU: 0 }]]) };
    const values = plan.mapValues(map);
    return !!values && values.length === 1 && values[0].$minU === 0;
})());
check('a plain object map answers its values', (function () {
    const values = plan.mapValues({ $backingMap: { 'minecraft:stone': { $minU: 0 } } });
    return !!values && values.length === 1;
})());
check('Java-style entries answer their values, not their keys', (function () {
    const values = plan.mapValues({ $elementData: [null, { key: 'stone', value: { $minU: 0 } }] });
    return !!values && values.length === 1 && values[0].$minU === 0;
})());
/* the shape the shipping client actually uses: buckets, each a chain of entries */
check('the client\'s own HashMap shape is read through its bucket chains', (function () {
    const values = plan.mapValues({
        $elementData: { data: [
            { $key: 'a', $value3: { $minU: 0 }, $next5: { $key: 'b', $value3: { $minU: 1 }, $next5: null } },
            { $key: 'c', $value3: { $minU: 2 }, $next5: null }
        ] },
        $elementCount: 3
    });
    return !!values && values.length === 3 && values.map((v) => v.$minU).join(',') === '0,1,2';
})(), JSON.stringify(plan.mapValues({ $elementData: { data: [
    { $value3: { $minU: 0 }, $next5: { $value3: { $minU: 1 } } }] } })));
check('a map with nothing in it answers nothing', plan.mapValues({}) === null);
check('a map that cannot be read answers nothing rather than an empty list',
    plan.mapValues({ $nothing: 1 }) === null);
check('only sprites are taken out of a value list, and a short list is refused', (function () {
    const three = plan.spritesIn([{ $minU: 0, $maxU: 1 }, { a: 1 }, null], 1);
    const tooFew = plan.spritesIn([{ $minU: 0, $maxU: 1 }], 64);
    return !!three && three.length === 1 && tooFew === null;
})());

/* ---- placement ---- */
const occupancy = [sprite(0, 0, 16, 16), sprite(16, 0, 16, 16)];
const planned = plan.plan({
    width: 256, height: 256, sprites: occupancy,
    pictures: [{ name: 'a:ctm/1', width: 16, height: 16 }, { name: 'a:ctm/2', width: 16, height: 16 }]
});
check('two pictures are placed', planned.placements.length === 2, JSON.stringify(planned.placements));
check('the first does not land on a sprite', planned.placements.length === 2 && planned.placements[0].x >= 17,
    JSON.stringify(planned.placements[0]));
check('and the second does not land on the first',
    planned.placements.length === 2 && planned.placements[1].x >= planned.placements[0].x + 17,
    JSON.stringify(planned.placements[1]));
check('a placement carries the box a quad is pointed at',
    planned.placements.length === 2 && Math.abs(planned.placements[0].box.minU - planned.placements[0].x / 256) < 1e-9);

const full = plan.plan({ width: 256, height: 256, sprites: [sprite(0, 0, 256, 256)], pictures: [{ name: 'x', width: 16, height: 16 }] });
check('a full atlas places nothing and says it was full',
    full.placements.length === 0 && full.full === true, JSON.stringify(full));

const budget = plan.plan({ width: 256, height: 256, sprites: [], limit: 2,
    pictures: [{ name: 'a', width: 16, height: 16 }, { name: 'b', width: 16, height: 16 }, { name: 'c', width: 16, height: 16 }] });
check('the budget stops the fourth picture and counts it',
    budget.placements.length === 2 && budget.budget === 1, JSON.stringify(budget.placements));

const bad = plan.plan({ width: 256, height: 256, sprites: [], pictures: [{ name: 'a', width: 512, height: 512 }] });
check('a picture bigger than the atlas is skipped, not clamped', bad.placements.length === 0 && bad.skipped === 1);

const nothing = plan.plan({ width: 0, height: 256, sprites: [], pictures: [{ name: 'a', width: 16, height: 16 }] });
check('with no atlas size there is no plan', nothing.placements.length === 0);

/* a 16 by 16 picture in a 4096 atlas is a tiny corner of it: the box has to be right */
const big = plan.plan({ width: 4096, height: 4096, sprites: [sprite(0, 0, 16, 16, 4096)],
    pictures: [{ name: 'a', width: 16, height: 16 }] });
check('a picture in a big atlas is addressed in that atlas\'s texels', (function () {
    if (big.placements.length !== 1) return false;
    const at = big.placements[0];
    return Math.abs(at.box.minU - at.x / 4096) < 1e-12 && Math.abs(at.box.maxU - (at.x + 16) / 4096) < 1e-12;
})(), JSON.stringify(big.placements[0]));

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\natlas plan: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('\natlas plan: ' + pass + ' passed, 0 failed');
console.log('ATLAS PLAN OK');
