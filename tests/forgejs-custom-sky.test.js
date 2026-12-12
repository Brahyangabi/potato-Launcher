#!/usr/bin/env node
/**
 * Custom sky, read out of a resource pack.
 *
 * The thing being checked is not "can a PNG be found in a zip" — the pack reader
 * does that. It is OptiFine's *sky folder format*, which is what a pack author
 * writes and what has to be read the same way or the sky comes out wrong:
 *
 *   - the folder is the dimension (`world0`, `world-1`, `world1`), not a name;
 *   - `sky1.png` draws before `sky2.png`, so the number is the order;
 *   - `sun.png` / `moon_phases.png` replace the client's sun and moon;
 *   - `sky.properties` asks for a blend mode, and only three exist.
 *
 * And the other half: what the reader does when the pack is wrong. A blend mode
 * nobody implements, a layer with no number, a folder with nothing in it — each of
 * those is named in `problems`, because a sky that silently draws nothing looks
 * exactly like a sky with nothing to draw.
 */
'use strict';

const path = require('path');
const packs = require('../tools/forgejs/forge/packs');
const skyModule = require('../tools/forgejs/forge/customsky');

const ROOT = path.join(__dirname, '..');
const enc = s => new TextEncoder().encode(s);

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* ---------- the names OptiFine uses ---------- */

check('the overworld folder is world0', skyModule.worldFolder(0) === 'world0', skyModule.worldFolder(0));
check('the nether is world-1', skyModule.worldFolder(-1) === 'world-1', skyModule.worldFolder(-1));
check('the end is world1', skyModule.worldFolder(1) === 'world1', skyModule.worldFolder(1));
check('sky2 sorts after sky1', skyModule.layerIndex('sky2.png') === 2 && skyModule.layerIndex('sky1.png') === 1);
check('bare sky.png is layer 1', skyModule.layerIndex('sky.png') === 1, String(skyModule.layerIndex('sky.png')));
check('a texture that is not a layer answers null', skyModule.layerIndex('sun.png') === null);

/* ---------- properties ---------- */
const props = skyModule.parseProperties('# comment\nblend=add\n\nrotate:false\nfancy = yes\n');
check('a properties file is read both ways java writes it',
    props.blend === 'add' && props.rotate === 'false', JSON.stringify(props));
check('comments are not keys', props['# comment'] === undefined);

/* ---------- a pack with a full sky ---------- */

const files = new Map([
    ['assets/minecraft/optifine/sky/world0/sky1.png', new Uint8Array([0x89, 0x50])],
    ['assets/minecraft/optifine/sky/world0/sky2.png', new Uint8Array([0x89, 0x50])],
    ['assets/minecraft/optifine/sky/world0/sky3.png', new Uint8Array([0x89, 0x50])],
    ['assets/minecraft/optifine/sky/world0/sun.png', new Uint8Array([0x89, 0x50])],
    ['assets/minecraft/optifine/sky/world0/moon_phases.png', new Uint8Array([0x89, 0x50])],
    ['assets/minecraft/optifine/sky/world0/sky.properties', enc('blend=add\nrotate=true\n')],
    ['assets/minecraft/optifine/sky/world-1/sky1.png', new Uint8Array([0x89, 0x50])],
    ['assets/minecraft/optifine/sky/world-1/sky.properties', enc('blend=alpha\n')],
    /* a pack that ships an unrelated file in a sky-looking place: it is not one */
    ['assets/minecraft/optifine/sky/README.txt', enc('hello')],
    ['assets/minecraft/textures/block/stone.png', new Uint8Array([0x89, 0x50])]
]);
const pack = packs.openPack({ modid: 'sky', name: 'Sky Pack', files });
const handler = new packs.ClientResourcePacks();
handler.add(pack);
const notes = [];
const sky = skyModule.createCustomSky({ packs: handler, note: (s, d) => notes.push(s + ':' + d) });

check('the pack is found with its sky folders', sky.folders().join(',') === 'world-1,world0', sky.folders().join(','));

const world = sky.plan(0);
check('layers are all three, in number order',
    world.layers.map(l => l.name).join(',') === 'sky1.png,sky2.png,sky3.png',
    world.layers.map(l => l.name).join(','));
check('a layer carries a resource location the client can load',
    world.layers[0].location === 'minecraft:optifine/sky/world0/sky1.png', world.layers[0].location);
check('the sun and the moon are named separately', world.sun && world.moon, JSON.stringify([world.sun, world.moon]));
check('the blend mode is the one the file asked for', world.blend === 'add', String(world.blend));
check('rotate is honoured as a boolean', world.rotate === true, String(world.rotate));
check('a clean folder has no problems', world.problems.length === 0, world.problems.join('; '));
check('a top-level file in the sky folder is not a world folder',
    sky.folders().indexOf('README.txt') < 0, sky.folders().join(','));

const nether = sky.plan(-1);
check('each dimension reads its own folder', nether.layers.length === 1 && nether.blend === 'alpha',
    nether.layers.length + '/' + nether.blend);

const end = sky.plan(1);
check('a dimension with no folder says so instead of drawing nothing',
    end.layers.length === 0 && /no world1 folder/.test(end.problems[0]), end.problems[0]);

check('the summary names the folders and the layer count',
    /world0/.test(sky.summary()) && /3 layers/.test(sky.summary()), sky.summary());

/* ---------- what it refuses to guess ---------- */

const badFiles = new Map([
    ['assets/minecraft/optifine/sky/world0/sky1.png', new Uint8Array([0x89])],
    ['assets/minecraft/optifine/sky/world0/sky.properties', enc('blend=screen\nskyType=moon\n')],
    ['assets/minecraft/optifine/sky/world0/clouds.png', new Uint8Array([0x89])]
]);
const bad = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'b', files: badFiles }) }).plan(0);
check('an unimplemented blend mode is reported, not silently swapped for add',
    /blend "screen"/.test(bad.problems.join(' ')), bad.problems.join('; '));
check('...and no blend is claimed', bad.blend === null, String(bad.blend));
check('an unknown properties key is kept as unknown', bad.unknown.some(u => u.startsWith('skyType')), bad.unknown.join(','));
check('an unnumbered png in the folder is reported, not ordered into the stack',
    bad.unknown.indexOf('clouds.png') >= 0 && bad.layers.length === 1,
    bad.unknown.join(',') + ' layers=' + bad.layers.length);

const empty = skyModule.createCustomSky({ packs: new packs.ClientResourcePacks() });
check('no packs at all is a plain answer', /no pack ships/.test(empty.summary()), empty.summary());
check('and the plan says the same', /no pack ships/.test(empty.plan(0).problems[0]), empty.plan(0).problems[0]);

/* ---------- the toggle ---------- */

const toggled = skyModule.createCustomSky({ packs: handler, note: (s, d) => notes.push(s + ':' + d) });
check('custom sky is on by default, as OptiFine has it', toggled.isEnabled() === true);
toggled.setEnabled(false);
check('turning it off is what summary reports', /^off/.test(toggled.summary()), toggled.summary());
check('turning it off is noted once', notes.filter(n => n === 'sky:custom sky off').length === 1, notes.join('|'));
check('turning it back on restores the plan', toggled.setEnabled(true) && toggled.plan(0).layers.length === 3);

/* ---------- a pack that throws is a pack that has nothing ---------- */

const thrower = {
    listResources: () => ['assets/minecraft/optifine/sky/world0/sky1.png'],
    getResource: () => { throw new Error('zip is corrupt'); }
};
const broken = skyModule.createCustomSky({ packs: thrower });
check('a pack refusing a resource does not take the frame down',
    broken.plan(0).properties !== undefined && broken.plan(0).layers.length === 1);

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\ncustom sky: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('custom sky: ' + pass + ' passed, 0 failed');
console.log('CUSTOM SKY OK');
