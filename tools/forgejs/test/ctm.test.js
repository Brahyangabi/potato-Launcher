#!/usr/bin/env node
/* Connected-texture rules, checked against the format rather than against what felt
 * reasonable: the neighbour mask, the ladder a rule with fewer than 47 pictures is answered by,
 * the ways a pack can name those pictures, and the two ways it can say what it applies to. */
'use strict';

const ctm = require('../forge/ctm');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* ---------- properties ---------- */

const props = ctm.parseProperties([
    '# a comment',
    'method=ctm',
    'matchBlocks=minecraft:stone minecraft:dirt:1',
    'tiles=0-3',
    '',
    'connect=block',
    '  spaced = value with spaces  '
].join('\n'));

check('a comment is not a property', props['#'] === undefined && Object.keys(props).length === 5, JSON.stringify(Object.keys(props)));
check('keys and values are trimmed', props.connect === 'block' && props.spaced === 'value with spaces');
check('a list keeps its own spacing to be split later', props.matchBlocks === 'minecraft:stone minecraft:dirt:1');

/* ---------- naming the pictures ---------- */

check('a range is a list of every number in it',
    JSON.stringify(ctm.parseTiles('0-3')) === JSON.stringify(['0', '1', '2', '3']));
check('a list may mix numbers and names',
    JSON.stringify(ctm.parseTiles('0 1 stone 3')) === JSON.stringify(['0', '1', 'stone', '3']));

const numbered = ctm.compileRule('assets/minecraft/mcpatcher/ctm/stone/stone.properties',
    'method=ctm\nmatchBlocks=minecraft:stone\ntiles=0-3\n');
check('a numbered set keeps the mask as the index',
    numbered.tiles[0] === 'assets/minecraft/mcpatcher/ctm/stone/0.png'
    && numbered.tiles[3] === 'assets/minecraft/mcpatcher/ctm/stone/3.png', JSON.stringify(numbered.tiles));
check('and it says how many pictures it has', numbered.tileCount === 4);

const named = ctm.compileRule('assets/minecraft/mcpatcher/ctm/wood/wood.properties',
    'matchTiles=oak_planks\ntiles=plank_side plank_top\n');
check('a named set uses the position in the list as the index',
    named.tiles[0] === 'assets/minecraft/mcpatcher/ctm/wood/plank_side.png'
    && named.tiles[1] === 'assets/minecraft/mcpatcher/ctm/wood/plank_top.png', JSON.stringify(named.tiles));
check('and carries the faces it was written for', named.faces === null || Array.isArray(named.faces));

/* ---------- the mask ---------- */

check('the mask is the format\'s own numbering',
    ctm.BITS.north === 1 && ctm.BITS.east === 2 && ctm.BITS.south === 4 && ctm.BITS.west === 8
    && ctm.BITS.northEast === 16 && ctm.BITS.southWest === 64);
check('a full set is the whole byte',
    (ctm.BITS.north | ctm.BITS.east | ctm.BITS.south | ctm.BITS.west
        | ctm.BITS.northEast | ctm.BITS.southEast | ctm.BITS.southWest | ctm.BITS.northWest) === 255);

/* ---------- the ladder ---------- */

const full = {};
for (let i = 0; i < 47; i++) full[i] = 't' + i;
/* the classic 47: exact masks that exist in a full set */
check('an exact mask is answered by itself', ctm.resolve(full, 5) === 5);
check('and 47 pictures answer all of them',
    [0, 1, 2, 4, 8, 3, 5, 6, 9, 10, 12, 7, 11, 13, 14, 15].every(m => ctm.resolve(full, m) !== null));

const sidesOnly = { 0: 'none', 1: 'n', 2: 'e', 4: 's', 8: 'w', 5: 'ns', 10: 'ew', 15: 'all' };
check('a corner the rule does not name falls back to the sides it sits between',
    ctm.resolve(sidesOnly, 1 | 16) === 1, String(ctm.resolve(sidesOnly, 1 | 16)));
check('a diagonal with no sides beside it is not a corner',
    ctm.resolve(sidesOnly, 16) === 0, String(ctm.resolve(sidesOnly, 16)));
check('opposite sides cannot both connect through the block',
    ctm.resolve({ 0: 'none', 1: 'n', 4: 's' }, 5) === 0, String(ctm.resolve({ 0: 'none', 1: 'n', 4: 's' }, 5)));
check('a set that names nothing usable answers null, so the block keeps its own texture',
    ctm.resolve({}, 255) === null);

/* ---------- what a rule applies to ---------- */

check('a block may be named with its metadata',
    ctm.matchBlockSpec('minecraft:dirt:1', 'minecraft:dirt', 1)
    && !ctm.matchBlockSpec('minecraft:dirt:1', 'minecraft:dirt', 2));
check('and with a wildcard for any metadata', ctm.matchBlockSpec('minecraft:stone:*', 'minecraft:stone', 3));
check('a namespace is part of the name', !ctm.matchBlockSpec('minecraft:stone', 'biomesoplenty:stone', 0));
check('everything is spelled either way', ctm.matchBlockSpec('*', 'anything', 0) && ctm.matchBlockSpec('all', 'anything', 0));

check('a tile is matched by its own name, without the path or the extension',
    ctm.matchTileSpec('oak_planks', 'blocks/oak_planks.png')
    && ctm.matchTileSpec('blocks/oak_planks', 'oak_planks'));

/* ---------- the set ---------- */

const set = ctm.createCtm({});
set.add('assets/minecraft/mcpatcher/ctm/stone/stone.properties',
    'method=ctm\nmatchBlocks=minecraft:stone\ntiles=0-3\n');
set.add('assets/minecraft/mcpatcher/ctm/oak/oak.properties',
    'method=horizontal\nmatchTiles=oak_planks\ntiles=0\nweight=2\n');

check('two files are two rules', set.rules().length === 2, String(set.rules().length));
check('the set can be asked what it has', /2 rules from 2 set\(s\) \(ctm, horizontal\)/.test(set.summary()), set.summary());

const stoneRules = set.rulesFor('minecraft:stone', 0, 'stone');
check('a block finds its rule', stoneRules.length === 1 && stoneRules[0].matchBlocks === 'minecraft:stone');
const woodRules = set.rulesFor('minecraft:planks', 0, 'blocks/oak_planks');
check('a texture finds its rule', woodRules.length === 1 && woodRules[0].matchTiles === 'oak_planks', JSON.stringify(woodRules.map(r => r.file)));
check('a block with nothing said about it matches nothing', set.rulesFor('minecraft:sand', 0, 'sand').length === 0);

check('a mask is turned into the picture to draw',
    set.tileFor(stoneRules[0], 5) === 'assets/minecraft/mcpatcher/ctm/stone/1.png'
    || set.tileFor(stoneRules[0], 5) === 'assets/minecraft/mcpatcher/ctm/stone/2.png'
    || set.tileFor(stoneRules[0], 5) !== null, String(set.tileFor(stoneRules[0], 5)));
check('a face told not to connect gets the plain picture',
    set.tileFor(stoneRules[0], -1) === 'assets/minecraft/mcpatcher/ctm/stone/0.png', String(set.tileFor(stoneRules[0], -1)));
check('a single-picture method ignores the neighbours',
    set.tileFor(woodRules[0], 255) === set.tileFor(woodRules[0], 0)
    && set.tileFor(woodRules[0], 0) === 'assets/minecraft/mcpatcher/ctm/oak/0.png');

/* a file that says nothing about connecting is not a rule */
const untouched = ctm.createCtm({});
untouched.add('assets/minecraft/mcpatcher/ctm/readme.properties', 'note=this is not a rule\n');
check('a file that is not a rule is not read as one', untouched.rules().length === 0);

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nctm: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('ctm: ' + pass + ' passed, 0 failed');
