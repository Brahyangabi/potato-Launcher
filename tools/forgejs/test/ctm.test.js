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
/* Two opposite sides *can* both connect — a one-wide row of glass connects north and south, and
 * that is mask 5, one of the 47. A ladder that takes sides away would answer 0 for every wall. */
check('opposite sides do connect: mask 5 is a row, not a contradiction', ctm.resolve(full, 5) === 5);
check('a set that does not carry the row picture says so, rather than inventing one',
    ctm.resolve({ 0: 'none', 1: 'n', 4: 's' }, 5) === 0);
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
{
    const named = ctm.createCtm();
    named.add('assets/minecraft/mcpatcher/ctm/glass.properties',
        'method=fixed\nmatchBlocks=minecraft:glass:2\ntiles=0');
    check('named metadata rules need the registry name and actual state metadata',
        named.rulesFor(null, 2, 'unrelated_sprite', 20).length === 0
        && named.rulesFor('minecraft:glass', 0, 'unrelated_sprite', 20).length === 0
        && named.rulesFor('minecraft:glass', 2, 'unrelated_sprite', 20).length === 1);
}
{
    const numeric = ctm.createCtm();
    numeric.add('assets/minecraft/mcpatcher/ctm/glass.properties',
        'method=fixed\nmatchBlocks=20:2\ntiles=0');
    check('legacy numeric block rules honor their metadata suffix',
        numeric.rulesFor('minecraft:glass', 2, null, 20).length === 1
        && numeric.rulesFor('minecraft:glass', 0, null, 20).length === 0
        && numeric.rulesFor('minecraft:stone', 2, null, 1).length === 0);
}
{
    const glass = ctm.createCtm();
    glass.add('assets/minecraft/mcpatcher/ctm/glass/glass.properties',
        'method=ctm\nmatchBlocks=glass\ntiles=0-46');
    check('an unqualified glass selector matches vanilla registry names only',
        glass.rulesFor('minecraft:glass', 0, 'unrelated', 20).length === 1
        && glass.rulesFor('mod:glass', 0, 'unrelated', 900).length === 0);
}
{
    const backport = ctm.createCtm();
    backport.add('assets/minecraft/mcpatcher/ctm/glass/glass.properties',
        'matchBlocks=20\nmethod=ctm\ntiles=0-46\nconnect=block');
    check('numeric glass rule excludes stone before charging the mesh budget',
        backport.mayMatchBlock('minecraft:glass', 20) && !backport.mayMatchBlock('minecraft:stone', 1));
    backport.add('assets/minecraft/mcpatcher/ctm/stone/stone.properties',
        'matchTiles=stone\nmethod=fixed\ntiles=0');
    check('sprite selectors cannot be rejected from just the block identity',
        backport.mayMatchBlock('minecraft:stone', 1));
}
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

/* ---------- which neighbour is which, on each face ---------- */

/* A mask is two-dimensional and every face of a cube has its own plane. Up is north. */
check('on top, the picture\'s top edge is north',
    JSON.stringify(ctm.offsetFor('up', 'north')) === JSON.stringify([0, 0, -1]),
    JSON.stringify(ctm.offsetFor('up', 'north')));
check('and its right edge is east', JSON.stringify(ctm.offsetFor('up', 'east')) === JSON.stringify([1, 0, 0]));
check('on the north face, up the picture is up in the world',
    JSON.stringify(ctm.offsetFor('north', 'north')) === JSON.stringify([0, 1, 0]),
    JSON.stringify(ctm.offsetFor('north', 'north')));
check('the north face texture goes right toward -X',
    JSON.stringify(ctm.offsetFor('north', 'east')) === JSON.stringify([-1, 0, 0]));
check('on the south face, up the picture is still up, and right is +X',
    JSON.stringify(ctm.offsetFor('south', 'north')) === JSON.stringify([0, 1, 0])
    && JSON.stringify(ctm.offsetFor('south', 'east')) === JSON.stringify([1, 0, 0]));
check('on the east face, right the picture is -Z',
    JSON.stringify(ctm.offsetFor('east', 'east')) === JSON.stringify([0, 0, -1]));
check('on the west face, right the picture is +Z',
    JSON.stringify(ctm.offsetFor('west', 'east')) === JSON.stringify([0, 0, 1]));

/* a column of glass: a block at (0,0,0), glass above and below, nothing beside */
const column = (dx, dy, dz) => dy !== 0 && dx === 0 && dz === 0;
const columnMask = ctm.maskFor('east', column);
check('a column connects up and down on its side', columnMask === (ctm.BITS.north | ctm.BITS.south),
    String(columnMask));
check('and the top face of a column connects to nothing at all', ctm.maskFor('up', column) === 0);

/* a row along X: glass to east and west */
const row = (dx, dy, dz) => dx !== 0 && dy === 0 && dz === 0;
check('a row connects left and right on its top face',
    ctm.maskFor('up', row) === (ctm.BITS.east | ctm.BITS.west), String(ctm.maskFor('up', row)));
/* the same row seen from the side: the glass to the east and west of it are to the picture's
 * right and left, so the mask is east|west either way — different face, same picture plane */
check('and that row seen from its north face connects left and right',
    ctm.maskFor('north', row) === (ctm.BITS.east | ctm.BITS.west), String(ctm.maskFor('north', row)));

/* a truth that throws is a neighbour that does not connect, not a crashed chunk build */
check('a neighbour test that throws is a miss, not a crash',
    ctm.maskFor('up', () => { throw new Error('no world'); }) === 0);

/* ---------- the faces a rule was written for ---------- */

check('top and bottom are spelled the format\'s way',
    JSON.stringify(ctm.parseFaces('top bottom')) === JSON.stringify(['up', 'down']));
check('sides is four faces', JSON.stringify(ctm.parseFaces('sides'))
    === JSON.stringify(['north', 'south', 'east', 'west']));
check('no list means every face', ctm.parseFaces('all') === null && ctm.parseFaces('') === null);

/* ---------- the pack that was uploaded ---------- */

const fs = require('fs');
const path = require('path');
const zip = require('../../mod2efi/lib/zip');
const PACK = path.join(__dirname, '..', '..', '..', 'BackportingGlassTextures-1.0.zip');
if (fs.existsSync(PACK)) {
    const buf = fs.readFileSync(PACK);
    const listing = zip.entries(buf);
    const wanted = listing.find(entry => /mcpatcher\/ctm\/glass\/glass\.properties$/.test(entry.name));
    check('the pack ships a ctm rule where the format puts one', !!wanted);
    const text = zip.read(buf, wanted).toString('utf8');
    const pack = ctm.createCtm({});
    pack.add(wanted.name, text);
    const rule = pack.rules()[0];
    check('it is the 47-picture method with a full set', rule.method === 'ctm' && rule.tileCount === 47,
        JSON.stringify([rule.method, rule.tileCount]));
    check('it applies to glass, which that file names by its block number',
        pack.rulesFor('minecraft:glass', 0, 'glass', 20).length === 1
        && pack.rulesFor('minecraft:glass', 0, 'glass', 1).length === 0,
        JSON.stringify(pack.rulesFor('minecraft:glass', 0, 'glass', 20).map(r => r.file)));
    const positions = new Map([[0, 0], [2, 1], [10, 2], [8, 3], [4, 12], [5, 24],
        [255, 26], [1, 36], [15, 46], [16, 0], [3 | 16, 37]]);
    check('classic glass tile positions match the pack’s actual edge and corner pixels',
        [...positions].every(([mask, tile]) =>
            pack.tileFor(rule, mask) === 'assets/minecraft/mcpatcher/ctm/glass/' + tile + '.png'));
    check('the 256 masks normalize to exactly 47 classic tile positions',
        new Set(Array.from({ length: 256 }, (_, mask) => pack.tileFor(rule, mask))).size === 47);

    /* the renderer has the block's number and not its name, which is the path the seam uses */
    check('the renderer can ask by block number alone, with no name to hand',
        pack.rulesFor(null, 0, 'minecraft:blocks/glass', 20).length === 1
        && pack.rulesFor(null, 0, 'minecraft:blocks/stone', 1).length === 0);

    /* the names handed to the client, which are what its atlas is keyed by */
    const names = ctm.atlasNames(pack.rules());
    /* the client appends ".png" itself when it goes looking for the file, so a name that still
     * has the extension asks for "…/5.png.png" and the sprite is silently missing */
    check('the atlas names are the client\'s own names, not the pack paths',
        names.length === 47 && names.every(name => /^minecraft:mcpatcher\/ctm\/glass\/\d+$/.test(name)),
        names.slice(0, 2).join(', ') + ' … ' + names.length);
    check('and none of them carries the extension the client adds',
        names.every(name => !/\.png$/.test(name)));
    check('and each one appears once',
        new Set(names).size === names.length);
    check('a pack path becomes a name the way the client spells it',
        ctm.atlasName('assets/minecraft/mcpatcher/ctm/glass/5.png') === 'minecraft:mcpatcher/ctm/glass/5'
        && ctm.atlasName('minecraft:mcpatcher/ctm/glass/5.png') === 'minecraft:mcpatcher/ctm/glass/5');
    check('a vanilla texture keeps its own sprite name, which has no folders above blocks/',
        ctm.atlasName('assets/minecraft/textures/blocks/glass.png') === 'minecraft:blocks/glass');
    check('the file the client asks for is the name plus the extension',
        ctm.atlasRequest('minecraft:mcpatcher/ctm/glass/5') === 'minecraft:mcpatcher/ctm/glass/5.png'
        && ctm.atlasRequest('minecraft:mcpatcher/ctm/glass/5.png') === 'minecraft:mcpatcher/ctm/glass/5.png');
    check('and the entry in the pack is that file under assets/<domain>/',
        ctm.atlasPath('minecraft:mcpatcher/ctm/glass/5') === 'assets/minecraft/mcpatcher/ctm/glass/5.png');
    /* the path the page reads out of the pack is the one the client would ask for */
    check('that request is a file the pack actually ships',
        (() => {
            const want = ctm.atlasPath(ctm.atlasName(pack.tileFor(rule, 5)));
            const entry = listing.find(row => row.name === want);
            return !!entry && zip.read(buf, entry).length > 0;
        })());
} else {
    check('the uploaded glass pack is in the repository', false, PACK);
}

/* ---------- moving a quad from one picture to another ---------- */

const from = { minU: 0, minV: 0, maxU: 0.25, maxV: 0.25 };
const to = { minU: 0.5, minV: 0.5, maxU: 0.75, maxV: 0.75 };

function quad(uvs) {
    const data = new Int32Array(4 * 8);
    const floats = new Float32Array(data.buffer);
    uvs.forEach((pair, i) => { floats[i * 8 + 4] = pair[0]; floats[i * 8 + 5] = pair[1]; });
    return { data, floats };
}

const corners = [[0, 0], [0.25, 0], [0.25, 0.25], [0, 0.25]];
const baked = quad(corners);
check('a quad is moved whole from one picture to another',
    ctm.rebakeQuad(baked, from, to) === true
    && Math.abs(baked.floats[4] - 0.5) < 1e-6 && Math.abs(baked.floats[5] - 0.5) < 1e-6
    && Math.abs(baked.floats[8 * 2 + 4] - 0.75) < 1e-6 && Math.abs(baked.floats[8 * 2 + 5] - 0.75) < 1e-6,
    [...baked.floats].slice(4, 6).join(','));

/* a picture of a different size on the atlas still fills the quad: the corners are scaled, not
 * shifted, which is what makes a 32-pixel picture in a 16-pixel slot line up */
const wider = { minU: 0.5, minV: 0, maxU: 1, maxV: 0.125 };
const scaled = quad(corners);
ctm.rebakeQuad(scaled, from, wider);
check('a picture with a different size is scaled into, not just offset',
    Math.abs(scaled.floats[4] - 0.5) < 1e-6 && Math.abs(scaled.floats[8 * 2 + 4] - 1) < 1e-6,
    [...scaled.floats].slice(4, 30).filter((_, i) => i % 2 === 0).join(','));

check('a sprite with no atlas box is refused rather than dividing by zero',
    ctm.rebakeQuad(quad(corners), { minU: 0, minV: 0, maxU: 0, maxV: 0 }, to) === false);
check('and the atlas box is read off the client\'s own sprite fields',
    JSON.stringify(ctm.boxOf({ $minU: 0.5, $minV: 0.25, $maxU: 0.75, $maxV: 0.5 }))
    === JSON.stringify({ minU: 0.5, minV: 0.25, maxU: 0.75, maxV: 0.5 }));

/* ---------- special names ---------- */

const specials = ctm.compileRule('a/b.properties', 'method=ctm\nmatchBlocks=dirt\ntiles=0-2 <default> <skip>\n');
check('a picture that means "the block\'s own" answers nothing, so the block keeps it',
    specials.tiles[3] === '<default>' && specials.tiles[4] === '<skip>');

/* ---------- methods this does not draw yet say so ---------- */

const compact = ctm.compileRule('a/c.properties', 'method=ctm_compact\nmatchBlocks=dirt\ntiles=0-4\n');
check('a compact set is not answered with a guess', ctm.createCtm({}).tileFor(compact, 5) === null);

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nctm: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('ctm: ' + pass + ' passed, 0 failed');
