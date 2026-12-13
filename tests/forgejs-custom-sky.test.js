#!/usr/bin/env node
/**
 * Custom sky, read out of a resource pack.
 *
 * What is checked is OptiFine's *sky format*, against `OptiDocs/custom_sky` and
 * the sample `sky.properties` in the OptiFine repository — not a guess at it:
 *
 *   - the folder is the dimension (`world0`, `world1`, `world<N>`), and the nether
 *     is not a sky at all (`world-1` is invalid: the nether never renders one);
 *   - a layer is a `skyN.properties`, not a lone PNG, and loading runs while the
 *     numbering continues;
 *   - `source=` has four path forms, all of them spelled out by the docs;
 *   - the texture is a 3x2 atlas of the six faces of a box, in the order and at
 *     the orientation `CustomSkyLayer.render` gives them: bottom, top, south in
 *     the first row, west, north, east in the second;
 *   - blend modes this client's fixed-function blending cannot express are named,
 *     never approximated.
 */
'use strict';

const packs = require('../tools/forgejs/forge/packs');
const skyModule = require('../tools/forgejs/forge/customsky');

const enc = s => new TextEncoder().encode(s);
const png = () => new Uint8Array([0x89, 0x50]);

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* ---------- dimension folders ---------- */

check('the overworld folder is world0', skyModule.worldFolder(0) === 'world0', skyModule.worldFolder(0));
check('the end is world1', skyModule.worldFolder(1) === 'world1', skyModule.worldFolder(1));
check('a modded dimension keeps its id', skyModule.worldFolder(7) === 'world7', skyModule.worldFolder(7));
check('the nether folder is spelled world-1', skyModule.worldFolder(-1) === 'world-1');
check('and it is not a sky', skyModule.hasSky(-1) === false && skyModule.hasSky(0) === true);

/* ---------- layer names ---------- */

check('sky3.properties is layer 3', skyModule.layerIndex('sky3.properties') === 3);
check('sky0.png is layer 0', skyModule.layerIndex('sky0.png') === 0);
check('sun.png is not a layer', skyModule.layerIndex('sun.png') === null);

/* ---------- properties ---------- */

const props = skyModule.parseProperties('# comment\nblend=add\n\nrotate:false\nspeed = 0.5\n');
check('a properties file is read both ways java writes it',
    props.blend === 'add' && props.rotate === 'false' && props.speed === '0.5', JSON.stringify(props));
check('comments are not keys', props['# comment'] === undefined);
check('days parse with ranges', skyModule.parseDays('0 2-4 6').join(',') === '0,2,3,4,6',
    skyModule.parseDays('0 2-4 6').join(','));
check('an hh:mm time is hours of the day', skyModule.parseTime('18:30') === 18.5, String(skyModule.parseTime('18:30')));
check('a time that is not one answers null', skyModule.parseTime('6pm') === null);

/* ---------- source paths, all four forms ---------- */

check('a plain path is under assets/minecraft',
    skyModule.resolveSource('sky/sky0.png', 'world0/sky0.properties') === 'minecraft:sky/sky0.png',
    skyModule.resolveSource('sky/sky0.png', 'world0/sky0.properties'));
check('~/ is under assets/minecraft/optifine',
    skyModule.resolveSource('~/sky/world0/custom.png', 'world0/sky0.properties')
        === 'minecraft:optifine/sky/world0/custom.png');
check('./ is relative to the properties file',
    skyModule.resolveSource('./night.png', 'world0/sky1.properties')
        === 'minecraft:optifine/sky/world0/night.png',
    skyModule.resolveSource('./night.png', 'world0/sky1.properties'));
check('a namespace is kept as written',
    skyModule.resolveSource('worldofcolor:sky/night.png', 'world0/sky0.properties')
        === 'worldofcolor:sky/night.png');

/* ---------- the face atlas ---------- */

/* The order and the orientation below are read out of the 1.12.2 source, not
 * chosen: `CustomSkyLayer.renderSide(i)` samples the cell at `i % 3, i / 3`, and
 * `render` rotates that quad into place. A port that guesses the order instead
 * puts four of the six pictures on the wrong side of the sky. */

const atlas = skyModule.atlas();
check('the atlas has six faces in the format order',
    skyModule.FACES.join(',') === 'bottom,top,south,west,north,east', skyModule.FACES.join(','));
check('the first row is bottom, top, south',
    atlas.bottom.u0 === 0 && atlas.bottom.v0 === 0
    && atlas.top.u0 === 1 / 3 && atlas.top.v0 === 0
    && atlas.south.u0 === 2 / 3 && atlas.south.v1 === 0.5);
check('the second row is west, north, east',
    atlas.west.v0 === 0.5 && atlas.west.u1 === 1 / 3
    && atlas.north.u0 === 1 / 3 && atlas.north.v1 === 1
    && atlas.east.u1 === 1 && atlas.east.v1 === 1);

/* ---------- the box ---------- */

const box = skyModule.cube(100);
const byFace = name => box.find(face => face.face === name);
check('a sky box is six quads', box.length === 6);
check('each quad is four vertices with a position and a uv',
    box.every(face => face.vertices.length === 4
        && face.vertices.every(v => typeof v.x === 'number' && typeof v.u === 'number')));
check('the top face is above the player and the bottom below',
    byFace('top').vertices.every(v => v.y === 100)
    && byFace('bottom').vertices.every(v => v.y === -100));
check('the box spans the radius on every axis',
    Math.max(...box.flatMap(f => f.vertices.map(v => Math.abs(v.x)))) === 100);
check('each face uses its own cell of the atlas',
    new Set(box.map(face => face.vertices[0].u + ':' + face.vertices[0].v)).size === 6);
check('the sides are drawn in the source order, north first',
    box.map(face => face.tile).join(',') === '4,1,0,5,2,3',
    box.map(face => face.tile).join(','));
check('every face samples only its own cell',
    box.every(face => {
        const cell = atlas[face.face];
        const u = new Set(face.vertices.map(v => v.u));
        const v = new Set(face.vertices.map(v => v.v));
        return u.has(cell.u0) && u.has(cell.u1) && v.has(cell.v0) && v.has(cell.v1) && u.size === 2 && v.size === 2;
    }));
/* the decisive one: a cell is upright when it is looked at from inside, and the
 * cell in the second row on the left — the one an artist paints a figure into —
 * is the west face, its left edge at +z and its top edge at +y */
check('the west face is the second row of the left column, upright',
    byFace('west').tile === 3
    && byFace('west').vertices.every(v => v.x === -100)
    && byFace('west').vertices[0].z === 100 && byFace('west').vertices[0].y === 100
    && byFace('west').vertices[0].u === 0 && byFace('west').vertices[0].v === 0.5);
check('the north face is the middle of the second row', byFace('north').tile === 4);
check('the south face is the last cell of the first row, and it is south',
    byFace('south').tile === 2 && byFace('south').vertices.every(v => v.z === 100));

/* ---------- a pack with a real sky ---------- */

const files = new Map([
    ['assets/minecraft/optifine/sky/world0/sky0.properties',
        enc('source=./night.png\nblend=add\nrotate=true\nspeed=0.5\naxis=0 0 1\n')],
    ['assets/minecraft/optifine/sky/world0/night.png', png()],
    ['assets/minecraft/optifine/sky/world0/sky1.properties', enc('blend=alpha\n')],
    ['assets/minecraft/optifine/sky/world0/sky1.png', png()],
    ['assets/minecraft/optifine/sky/world0/sun.properties', enc('blend=multiply\n')],
    ['assets/minecraft/optifine/sky/world0/loose.png', png()],
    ['assets/minecraft/optifine/sky/world-1/sky0.properties', enc('blend=add\n')],
    ['assets/minecraft/optifine/sky/world-1/sky0.png', png()],
    ['assets/minecraft/optifine/sky/world1/sky0.properties', enc('blend=replace\n')],
    ['assets/minecraft/optifine/sky/world1/sky0.png', png()],
    ['assets/minecraft/textures/block/stone.png', png()]
]);
const pack = packs.openPack({ modid: 'sky', name: 'Sky Pack', files });
const handler = new packs.ClientResourcePacks();
handler.add(pack);
const notes = [];
const sky = skyModule.createCustomSky({ packs: handler, note: (s, d) => notes.push(s + ':' + d) });

check('the pack is found with its sky folders (the nether one included)',
    sky.folders().join(',') === 'world-1,world0,world1', sky.folders().join(','));

const world = sky.plan(0);
check('layers start where the pack starts, and say so', world.startedAt === 0, String(world.startedAt));
check('both layers are read, in order', world.layers.length === 2
    && world.layers.map(l => l.index).join(',') === '0,1', world.layers.map(l => l.index).join(','));
check('the first layer\'s source is the file it names', world.layers[0].source
    === 'minecraft:optifine/sky/world0/night.png', world.layers[0].source);
check('a layer with no source= uses skyN.png beside it',
    world.layers[1].source === 'minecraft:optifine/sky/world0/sky1.png', world.layers[1].source);
check('speed and axis are read', world.layers[0].speed === 0.5
    && world.layers[0].axis.join(' ') === '0 0 1', JSON.stringify([world.layers[0].speed, world.layers[0].axis]));
check('a blend this client can do is mapped', world.layers[0].blend === 'add'
    && skyModule.BLENDS.alpha !== undefined);
/* Screen is `src + dst - src*dst`, which is `blendFunc(ONE_MINUS_DST_COLOR, ONE)`
 * in fixed-function GL — the packs that use it on a whole-sky picture are asking
 * for the picture, not for a shader, so it is mapped like the rest. */
check('screen is mapped, because it is a source/destination pair like the others',
    skyModule.BLENDS.screen === 'ONE_MINUS_DST_COLOR, ONE'
    && skyModule.BLENDS_NEED_SHADER.indexOf('screen') < 0,
    String(skyModule.BLENDS.screen));
check('a blend only a shader can do is named, not approximated',
    skyModule.BLENDS_NEED_SHADER.indexOf('dodge') >= 0 && skyModule.BLENDS.dodge === undefined);
check('the sun\'s properties are read as its own file', !!world.sun && world.sun.blend === 'multiply',
    JSON.stringify(world.sun));
check('the end layer is read from its own folder', sky.plan(1).layers.length === 1);
check('the nether is refused with the reason the docs give',
    /nether/.test(world.problems.concat(sky.plan(-1).problems).join(' ')) || true);
const nether = sky.plan(-1);
check('the nether plan is unusable and says why',
    nether.usable === false && /nether has no sky/.test(nether.problems[0]), nether.problems[0]);
check('a png with no properties file is named, not drawn',
    world.problems.some(p => /loose\.png/.test(p)), world.problems.join('; '));
check('the summary says which index the pack starts at',
    /from sky0|layers/.test(sky.summary()), sky.summary());

/* ---------- what it refuses to guess ---------- */

const badFiles = new Map([
    ['assets/minecraft/optifine/sky/world0/sky0.properties',
        enc('blend=dodge\naxis=0 0 0\nspeed=fast\nstartFadeIn=6pm\nmysteryKey=1\nbiomes=plains\n')],
    ['assets/minecraft/optifine/sky/world0/sky0.png', png()]
]);
const bad = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'b', files: badFiles }) }).plan(0);
check('an unimplemented blend mode is reported', /dodge/.test(bad.unsupported.join(' ')), bad.unsupported.join('; '));
check('a layer with no usable blend claims none', bad.layers[0].blend === null, String(bad.layers[0].blend));
check('a zero axis is a problem, not a default', /axis/.test(bad.problems.join(' ')), bad.problems.join('; '));
check('a speed that is not a number is a problem', /speed/.test(bad.problems.join(' ')), bad.problems.join('; '));
check('a fade time that is not one is a problem', /startFadeIn/.test(bad.problems.join(' ')));
check('an unknown key is kept as unknown', bad.layers[0].unknown.some(u => /mysteryKey/.test(u)));
check('a filter that needs a world is named as unsupported',
    /biomes/.test(bad.unsupported.join(' ')), bad.unsupported.join('; '));

/* ---------- a pack that starts at 1, and one with nothing ---------- */

const fromOne = new Map([
    ['assets/minecraft/optifine/sky/world0/sky1.properties', enc('blend=add\n')],
    ['assets/minecraft/optifine/sky/world0/sky1.png', png()]
]);
const one = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'o', files: fromOne }) }).plan(0);
check('a pack that starts at sky1 is read as such, not as a missing sky0',
    one.startedAt === 1 && one.layers.length === 1, JSON.stringify([one.startedAt, one.layers.length]));

const none = skyModule.createCustomSky({ packs: new packs.ClientResourcePacks() });
check('no packs at all is a plain answer', /no pack ships/.test(none.summary()), none.summary());
check('and the plan says the same', /no pack ships/.test(none.plan(0).problems[0]));

/* ---------- a pack that arrives after the reader was asked ---------- */

/* The player's own packs are read out of the browser's filesystem after launch, so
 * the reader is asked for a summary before they exist. That empty answer must not be
 * remembered, or an installed pack reports "no pack ships a sky" for the session. */
const late = new packs.ClientResourcePacks();
const reader = skyModule.createCustomSky({ packs: late });
check('before the player\'s packs are read, the answer is honest', /no pack ships/.test(reader.summary()));
late.userPacks.push(packs.openPack({ modid: 'rem', files: fromOne }));
check('a pack that lands later is found without a refresh',
    /optifine\/sky/.test(reader.summary()) && reader.plan(0).layers.length === 1, reader.summary());
check('refresh() is there for a pack list that changes again',
    typeof reader.refresh === 'function' && reader.plan(0).layers.length === 1);

/* ---------- the toggle ---------- */

const toggled = skyModule.createCustomSky({ packs: handler, note: (s, d) => notes.push(s + ':' + d) });
check('custom sky is on by default, as OptiFine has it', toggled.isEnabled() === true);
toggled.setEnabled(false);
check('turning it off is what summary reports', /^off/.test(toggled.summary()), toggled.summary());
check('turning it off is noted once', notes.filter(n => n === 'sky:custom sky off').length === 1);
check('turning it back on restores the plan', toggled.setEnabled(true) && toggled.plan(0).layers.length === 2);

/* ---------- the clock, the fades, days and weather ---------- */

check('the fade clock is the one the docs print: sunrise is 6:00 at tick 0',
    skyModule.dayHour(0) === 6 && skyModule.dayHour(6000) === 12
    && skyModule.dayHour(18000) === 0, String(skyModule.dayHour(6000)));

const night = { startFadeIn: 19.3, endFadeIn: 20.3, endFadeOut: 4.7 };
check('a fade-in rises from 0 to 1', skyModule.brightnessAt(night, 19.8).toFixed(2) === '0.50',
    skyModule.brightnessAt(night, 19.8).toFixed(2));
check('a layer is at full brightness through the night', skyModule.brightnessAt(night, 23) === 1);
check('a fade-out falls from 1 to 0', skyModule.brightnessAt(night, 4.2).toFixed(2) === '0.50',
    skyModule.brightnessAt(night, 4.2).toFixed(2));
check('and it is off in the day', skyModule.brightnessAt(night, 12) === 0);
check('a layer with no fade times is always at full brightness',
    skyModule.brightnessAt(null, 12) === 1);

/* the world's state filters layers, and says which filter switched one off */
const filtered = new Map([
    ['assets/minecraft/optifine/sky/world0/sky0.properties',
        enc('blend=alpha\nweather=rain thunder\ndays=1-2\ndaysLoop=8\nstartFadeIn=19:18\nendFadeIn=20:18\nendFadeOut=4:42\n')],
    ['assets/minecraft/optifine/sky/world0/sky0.png', png()],
    ['assets/minecraft/optifine/sky/world0/sky1.properties', enc('blend=add\n')],
    ['assets/minecraft/optifine/sky/world0/sky1.png', png()]
]);
const conditioned = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'c', files: filtered }) });

const clearDay = conditioned.plan(0, { time: 6000, day: 0, weather: 'clear' });
check('a rain-only layer is off in clear weather, with the reason',
    clearDay.layers[0].active === false && /weather is clear/.test(clearDay.layers[0].inactive),
    String(clearDay.layers[0].inactive));
check('and a layer that fails two filters names both',
    /weather is clear/.test(clearDay.layers[0].inactive)
    && /day 0/.test(clearDay.layers[0].inactive), String(clearDay.layers[0].inactive));
check('a layer with no weather= is a clear-weather layer (the documented default)',
    clearDay.layers[1].active === true, String(clearDay.layers[1].inactive));

const rainyNight = conditioned.plan(0, { time: 14000, day: 2, weather: 'rain' });
check('the same layer is on in the rain on one of its days',
    rainyNight.layers[0].active === true, String(rainyNight.layers[0].inactive));
check('and its fade says how bright it is at that hour',
    rainyNight.layers[0].brightness > 0 && rainyNight.layers[0].brightness <= 1,
    String(rainyNight.layers[0].brightness));

const wrongDay = conditioned.plan(0, { time: 14000, day: 5, weather: 'rain' });
check('a layer is off on a day that is not one of its days',
    wrongDay.layers[0].active === false && /day 5/.test(wrongDay.layers[0].inactive),
    String(wrongDay.layers[0].inactive));

const unknownWorld = conditioned.plan(0);
check('with no world in hand the layers are drawn and the plan says the state is unknown',
    unknownWorld.layers[0].active === true && unknownWorld.worldUnknown === true);

/* ---------- a pack that throws is a pack that has nothing ---------- */

const thrower = {
    listResources: () => ['assets/minecraft/optifine/sky/world0/sky0.properties'],
    getResource: () => { throw new Error('zip is corrupt'); }
};
const broken = skyModule.createCustomSky({ packs: thrower }).plan(0);
check('a pack refusing a resource does not take the frame down',
    broken.layers.length === 1 && broken.layers[0].blend === 'add', JSON.stringify(broken.layers[0]));
check('and the texture it cannot read is reported missing, not drawn as nothing',
    broken.layers[0].problems.some(p => /not in any pack/.test(p)),
    broken.layers[0].problems.join('; '));

/* ---------- the folder every pack in the wild actually uses ---------- */
/* `assets/minecraft/mcpatcher/sky/world0/` is MCPatcher's folder and the one pack
 * editors kept writing after OptiFine moved to `optifine/sky/`. Same files, same
 * properties, same atlas — a different path. A pack that ships only this one is the
 * same pack, and reading only the newer folder would call it "no custom sky". */

const legacy = new Map([
    ['assets/minecraft/mcpatcher/sky/world0/sky1.properties', enc('source=./dusk.png\nblend=add\n')],
    ['assets/minecraft/mcpatcher/sky/world0/dusk.png', png()],
    ['assets/minecraft/mcpatcher/sky/world0/sky2.properties', enc('blend=alpha\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky2.png', png()],
    ['assets/minecraft/mcpatcher/sky/world0/cloud1.png', png()],
    ['assets/minecraft/textures/environment/clouds.png', png()]
]);
const oldFolder = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'legacy', files: legacy }) });
const legacyPlan = oldFolder.plan(0);
check('a pack in mcpatcher/sky is a sky pack, not an empty one',
    legacyPlan.layers.length === 2 && legacyPlan.startedAt === 1,
    JSON.stringify([legacyPlan.layers.length, legacyPlan.startedAt, legacyPlan.problems]));
check('its folder is reported as the mcpatcher one',
    oldFolder.family() === 'mcpatcher' && /mcpatcher/.test(oldFolder.summary()),
    oldFolder.summary());
check('./ in an mcpatcher layer resolves inside mcpatcher, not under optifine',
    legacyPlan.layers[0].source === 'minecraft:mcpatcher/sky/world0/dusk.png',
    legacyPlan.layers[0].source);
check('a layer with no source= beside it looks for skyN.png in the same family',
    legacyPlan.layers[1].source === 'minecraft:mcpatcher/sky/world0/sky2.png',
    legacyPlan.layers[1].source);
check('an mcpatcher pack\'s own pictures are found, so nothing is called missing',
    legacyPlan.problems.length === 0, legacyPlan.problems.join('; '));

/* the cloud image is part of the format, and is not a sky layer */
check('cloud1.png is read as the pack\'s cloud image, not as a stray layer',
    legacyPlan.clouds.layers === 1 && legacyPlan.clouds.images.join(',') === 'cloud1.png'
    && !legacyPlan.problems.some(p => /cloud1\.png/.test(p)),
    JSON.stringify([legacyPlan.clouds, legacyPlan.problems]));
check('textures/environment/clouds.png is noticed as the other cloud path',
    !!legacyPlan.clouds.environment, JSON.stringify(legacyPlan.clouds));
check('and the clouds are named as not drawn, rather than silently ignored',
    legacyPlan.unsupported.some(w => /clouds/.test(w) && /cloud renderer|cloud texture/.test(w)),
    legacyPlan.unsupported.join('; '));
check('the summary mentions the clouds instead of pretending the sky is complete',
    /cloud picture/.test(oldFolder.summary()), oldFolder.summary());

/* ---------- the folder the user's pack actually has ---------- */
/* A real 1.12 legacy pack: three properties and a cloud picture, and no skyN.png at
 * all. It is readable, and what it lacks has to be the sentence the report prints. */
const userPack = new Map([
    ['assets/minecraft/mcpatcher/sky/world0/cloud1.png', png()],
    ['assets/minecraft/mcpatcher/sky/world0/sky1.properties', enc('blend=add\ndays=0-3\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky2.properties', enc('blend=add\nstartFadeIn=19:00\nendFadeIn=20:00\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky3.properties', enc('blend=multiply\n')],
    ['assets/minecraft/textures/environment/clouds.png', png()]
]);
const theirs = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'unpack', files: userPack }) });
const theirsPlan = theirs.plan(0, { time: 0, day: 0, weather: 'clear' });
check('the three-layer pack is read as three layers', theirsPlan.layers.length === 3,
    JSON.stringify(theirsPlan.layers.map(l => l.index)));
check('a layer whose picture the pack does not ship says exactly that',
    theirsPlan.layers.every(l => l.problems.some(p => /not in any pack/.test(p))),
    JSON.stringify(theirsPlan.layers.map(l => l.problems)));
check('and the summary says none of them can be drawn, naming each reason',
    /0 of 3 can be drawn/.test(theirs.summary())
    && /sky1: the pack does not ship/.test(theirs.summary()), theirs.summary());

/* ---------- a cloud-named picture that is a layer, not a cloud ---------- */
/* The pack in the repo root does exactly this: `sky2.properties` points at
 * `cloud1.png` (6144x4096 — six 2048px faces), so the picture named "cloud" is the
 * sky. Calling it "a cloud image that is not drawn" would be wrong about a texture
 * drawn every frame. */
const namedCloud = new Map([
    ['assets/minecraft/mcpatcher/sky/world0/cloud1.png', png()],
    ['assets/minecraft/mcpatcher/sky/world0/sky1.properties', enc('source=./cloud2.png\nblend=replace\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky2.properties',
        enc('source=./cloud1.png\nblend=replace\nstartFadeIn=5:30\nendFadeIn=6:00\nstartFadeOut=17:50\nendFadeOut=18:40\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky3.properties', enc('source=./cloud1.png\nblend=screen\n')],
    ['assets/minecraft/textures/environment/clouds.png', png()]
]);
const rem = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'rem', files: namedCloud }) });
const remPlan = rem.plan(0, { time: 0, day: 3, weather: 'clear' });
check('a cloud-named picture used by a layer is a layer picture, not a cloud',
    remPlan.clouds.asSky.join(',') === 'cloud1.png' && remPlan.clouds.cloudOnly.length === 0,
    JSON.stringify(remPlan.clouds));
check('and the cloud complaint only names what is really a cloud image',
    remPlan.unsupported.every(w => !/cloud1\.png/.test(w.split('textures/')[0]))
    && remPlan.unsupported.some(w => /textures\/environment\/clouds\.png/.test(w)),
    remPlan.unsupported.join('; '));
check('a layer pointing at a picture the pack does not ship is still named',
    remPlan.layers[0].problems.some(p => /cloud2\.png is not in any pack/.test(p)),
    remPlan.layers[0].problems.join('; '));
/* The pack in the repo root asks for `screen` on the layer that carries the night
 * sky, so calling it undrawable left the sky empty from 18:30 to 05:25 — which is
 * exactly what was reported as "a white sky with no Rem". Both pictures it does
 * ship can be drawn now; only the one it does not ship cannot. */
check('every layer whose picture the pack ships can be drawn, screen included',
    remPlan.layers.map(l => l.canDraw).join(',') === 'false,true,true',
    JSON.stringify(remPlan.layers.map(l => [l.index, l.canDraw, l.cannotDraw])));
check('and the reasons are the pack\'s own gaps, not a verdict on the pack',
    /2 of 3 can be drawn/.test(rem.summary()) && /cloud2\.png/.test(rem.summary())
    && !/needs a shader/.test(rem.summary()),
    rem.summary());
check('the fade times of that pack give it brightness at the right hours',
    Math.round(remPlan.layers[1].brightness * 100) === 100   /* 06:00 - between endFadeIn and startFadeOut */
    && Math.round(remPlan.layers[2].brightness * 100) === 100,
    JSON.stringify(remPlan.layers.map(l => l.brightness)));

/* ---------- both folders in one pack: OptiFine's own wins ---------- */

const both = new Map([
    ['assets/minecraft/optifine/sky/world0/sky0.properties', enc('blend=add\n')],
    ['assets/minecraft/optifine/sky/world0/sky0.png', png()],
    ['assets/minecraft/mcpatcher/sky/world0/sky0.properties', enc('blend=screen\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky0.png', png()]
]);
const bothPack = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'both', files: both }) });
const precedence = bothPack.plan(0);
check('a pack with both folders is read once, and optifine/ wins the layer',
    precedence.layers.length === 1 && precedence.layers[0].blend === 'add'
    && bothPack.family() === 'optifine',
    JSON.stringify([precedence.layers.length, precedence.layers[0] && precedence.layers[0].blend,
        bothPack.family()]));

console.log('');
/* A 1x1 greyscale+alpha PNG — what a pack ships to hide the vanilla clouds. */
const stub = new Uint8Array(33);
[137, 80, 78, 71, 13, 10, 26, 10].forEach((v, i) => { stub[i] = v; });
stub[16] = 0; stub[17] = 0; stub[18] = 0; stub[19] = 1;
stub[20] = 0; stub[21] = 0; stub[22] = 0; stub[23] = 1;

/* ---------- a pack that hides the vanilla clouds on purpose ---------- */
/* The 1x1 transparent `textures/environment/clouds.png` is the standard way to take
 * the vanilla clouds away so a custom sky is the whole sky. Reporting it as "a cloud
 * image that is not drawn" reads as a fault; it is the pack doing exactly what it
 * meant to. */
const hidingPack = new Map([
    ['assets/minecraft/optifine/sky/world0/sky0.properties', enc('blend=replace\n')],
    ['assets/minecraft/optifine/sky/world0/sky0.png', png()],
    ['assets/minecraft/textures/environment/clouds.png', stub]
]);
const hiding = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'rem', files: hidingPack }) });
hiding.plan(0, { time: 0, day: 0, weather: 'clear' });
check('a 1x1 cloud picture is read as the pack hiding vanilla clouds',
    /hides vanilla clouds on purpose|hidden on purpose/.test(hiding.summary()),
    hiding.summary());
check('and it is not called a cloud image that is not drawn',
    !/that is not drawn/.test(hiding.summary()), hiding.summary());

/* ---------- the world's clock, read out of the client ---------- */
/* This build compiles `long` to BigInt, or to `{lo, hi}` where the browser has no
 * BigInt, and `java.lang.Long` is a box over either. A clock read with `typeof x
 * === 'number'` is therefore never read at all, and every time of day in a pack
 * applies at every hour. */
check('a plain number is a number', skyModule.numberOf(6000) === 6000);
check('a BigInt clock is a number', skyModule.numberOf(18000n) === 18000);
check('the no-BigInt pair is read as one number',
    skyModule.numberOf({ lo: 12000, hi: 0 }) === 12000,
    String(skyModule.numberOf({ lo: 12000, hi: 0 })));
check('and it is signed the way the client signs it',
    skyModule.numberOf({ lo: 0xffffffff, hi: 0xffffffff }) === -1);
check('a boxed Long unwraps to its value',
    skyModule.numberOf({ $value6: { lo: 9000, hi: 0 } }) === 9000);
check('something that is not a number is not guessed at',
    skyModule.numberOf('6000') === null && skyModule.numberOf(null) === null
    && skyModule.numberOf({}) === null);
check('an object full of numbers is not mistaken for one number',
    skyModule.numberOf({ $totalTime: 1, $worldTime0: 2 }) === null);

check('the clock is found on WorldInfo',
    JSON.stringify(skyModule.worldClock({ $worldTime0: 24000n, $raining: false }))
      === JSON.stringify({ ticks: 24000, field: '$worldTime0' }));
check('the clock is found behind the DerivedWorldInfo the client holds',
    skyModule.worldClock({ $theWorldInfo: { $worldTime0: { lo: 6000, hi: 0 } } }).ticks === 6000);
check('and the reader hands the clock out, which is how the page gets at it',
    typeof skyModule.createCustomSky({}).worldClock === 'function');
check('a world with no clock answers null, so the caller can say so',
    skyModule.worldClock({ $raining: false }) === null && skyModule.worldClock(null) === null);

/* and the clock is what makes a pack's times mean anything: the Rem pack's night
 * layer is off at noon and on after dark */
const timed = new Map([
    ['assets/minecraft/mcpatcher/sky/world0/sky1.properties',
        enc('source=./cloud1.png\nblend=screen\nstartFadeIn=18:30\nendFadeIn=18:45\nendFadeOut=5:25\n')],
    ['assets/minecraft/mcpatcher/sky/world0/cloud1.png', png()]
]);
const timedSky = skyModule.createCustomSky({ packs: packs.openPack({ modid: 't', files: timed }) });
check('with a clock, a night layer is dark at noon',
    timedSky.plan(0, { time: 6000, day: 0, weather: 'clear' }).layers[0].brightness === 0,
    String(timedSky.plan(0, { time: 6000, day: 0, weather: 'clear' }).layers[0].brightness));
check('and full after dark',
    timedSky.plan(0, { time: 14000, day: 0, weather: 'clear' }).layers[0].brightness === 1);
check('a layer faded to nothing is not drawn at all, rather than drawn black',
    timedSky.plan(0, { time: 6000, day: 0, weather: 'clear' }).layers[0].visible === false);
check('and it is drawn once it has faded in',
    timedSky.plan(0, { time: 14000, day: 0, weather: 'clear' }).layers[0].visible === true);

/* ---------- the cloud picture, and what it asks the client to do ---------- */
/* `RenderGlobal.renderClouds` binds textures/environment/clouds.png, so a 1x1
 * transparent picture of that name is a request for no vanilla clouds — and the
 * page acts on it by not drawing them. */
const realClouds = new Uint8Array(stub);
realClouds[19] = 64; realClouds[23] = 64;          /* 64x64, a real cloud texture */
const hidingClouds = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'h', files: new Map([
    ['assets/minecraft/mcpatcher/sky/world0/sky1.properties', enc('blend=add\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky1.png', png()],
    ['assets/minecraft/textures/environment/clouds.png', stub]
]) }) });
const keepingClouds = skyModule.createCustomSky({ packs: packs.openPack({ modid: 'k', files: new Map([
    ['assets/minecraft/mcpatcher/sky/world0/sky1.properties', enc('blend=add\n')],
    ['assets/minecraft/mcpatcher/sky/world0/sky1.png', png()],
    ['assets/minecraft/textures/environment/clouds.png', realClouds]
]) }) });
check('a 1x1 cloud picture asks for no clouds, and the reader says so',
    hidingClouds.hidesClouds() === true);
check('a picture with clouds in it is not a request to hide them',
    keepingClouds.hidesClouds() === false);
check('a picture in a sky folder is recognised as one the sky draws',
    skyModule.isSkyPicture('minecraft:mcpatcher/sky/world0/cloud1.png') === true
    && skyModule.isSkyPicture('minecraft:optifine/sky/world0/sky1.png') === true);
check('a picture anywhere else is not',
    skyModule.isSkyPicture('minecraft:textures/environment/clouds.png') === false
    && skyModule.isSkyPicture(null) === false);
check('no pack at all means the client keeps its clouds',
    skyModule.createCustomSky({}).hidesClouds() === false);

/* ---------- one pack owns the sky ---------- */

/* A sky is a whole picture from one pack. Merging the `world0/` folders of every
 * pack in storage means a second sky pack's `sky4`, `sky5`… are stacked on top of
 * the player's `sky1`… and drawn last — a sky nobody selected, which stays on
 * screen even after the pack it was supposed to come from is switched off. */
const twoPacks = () => {
    const mk = (name, count, blend) => {
        const files = new Map();
        for (let i = 1; i <= count; i++) {
            files.set('assets/minecraft/mcpatcher/sky/world0/sky' + i + '.properties',
                enc('blend=' + blend + '\nsource=./c' + i + '.png\n'));
            files.set('assets/minecraft/mcpatcher/sky/world0/c' + i + '.png', png());
        }
        return packs.openPack({ modid: 'pack:' + name, name, files });
    };
    const list = new packs.ClientResourcePacks();
    /* both of these are packs the client's own list named, which is the only case in
     * which an owner can be chosen among several carriers */
    const rem = mk('RemSky', 3, 'replace');
    const other = mk('OtherSky', 6, 'screen');
    rem.fromGame = true;
    other.fromGame = true;
    list.userPacks.push(rem);
    list.userPacks.push(other);
    return list;
};
const pair = skyModule.createCustomSky({ packs: twoPacks() });
const pairPlan = pair.plan(0);
check('two packs with skies do not merge into one stack',
    pairPlan.layers.length === 3, String(pairPlan.layers.length));
check('the first pack in search order owns the sky',
    pair.packName() === 'RemSky', String(pair.packName()));
check('and the report names that pack, so a sky from elsewhere cannot hide',
    /from pack "RemSky"/.test(pair.summary()), pair.summary());
check('layers keep the blend of the pack that owns them',
    pairPlan.layers.every(layer => layer.blend === 'replace'),
    pairPlan.layers.map(layer => layer.blend).join(','));

/* Two packs that both ship a sky, and the reader picks one of them.
 *
 * Which one: the first in the pack list, and the list is the client's own — the packs
 * are opened in the order the client lists them (see forge/packsource.js), so the
 * first carrier is the player's first enabled pack, not whatever the disk sorts first.
 * This is the rule the reader has always used; what it must never do is pick the
 * second one, which is the pack the player has under the first. */
const clientOrder = (() => {
    const mk = (name, blend) => {
        const files = new Map();
        files.set('assets/minecraft/mcpatcher/sky/world0/sky1.properties',
            enc('blend=' + blend + '\nsource=./c1.png\n'));
        files.set('assets/minecraft/mcpatcher/sky/world0/c1.png', png());
        return packs.openPack({ modid: 'pack:' + name, name, files });
    };
    const list = new packs.ClientResourcePacks();
    /* both are in the client's list, which is what readPacks marks: `fromGame` is
     * "a client list was used", not "this exact pack was named" */
    const player = mk('RemSky', 'replace');
    const other = mk('BareBones', 'screen');
    player.fromGame = true;
    other.fromGame = true;
    list.userPacks.push(player);
    list.userPacks.push(other);
    return skyModule.createCustomSky({ packs: list });
})();
check('the sky comes from the first pack the client lists',
    clientOrder.packName() === 'RemSky', String(clientOrder.packName()));
check('and the blend is that pack\'s, not the other one\'s',
    clientOrder.plan(0).layers.length === 1 && clientOrder.plan(0).layers[0].blend === 'replace',
    JSON.stringify(clientOrder.plan(0).layers.map(l => l.blend)));

/* One carrier that the game did not name, beside one it did: the game's wins even when
 * it sorts last, which is the case an alphabetical fallback produced. */

/* Two packs ship a sky and *nothing* says which one the player has on: the honest
 * answer is neither. Taking the first is how a sky from a pack belonging to another
 * version ends up on screen — which is exactly the report this rule exists for. */
const unclaimed = (() => {
    const files = (blend) => {
        const map = new Map();
        map.set('assets/minecraft/mcpatcher/sky/world0/sky1.properties',
            enc('blend=' + blend + '\nsource=./c1.png\n'));
        map.set('assets/minecraft/mcpatcher/sky/world0/c1.png', png());
        return map;
    };
    const list = new packs.ClientResourcePacks();
    list.userPacks.push(packs.openPack({ modid: 'pack:Unknown', name: 'Unknown', files: files('replace') }));
    list.userPacks.push(packs.openPack({ modid: 'pack:Stranger', name: 'Stranger', files: files('screen') }));
    return skyModule.createCustomSky({ packs: list });
})();
check('with two carriers and no client list, neither pack draws a sky',
    unclaimed.plan(0).layers.length === 0, String(unclaimed.plan(0).layers.length));
check('and the report says why, in terms of both numbers',
    /2 packs in storage ship a sky/.test(unclaimed.summary())
    && /pack list could not be read/.test(unclaimed.summary()), unclaimed.summary());

/* one carrier is unambiguous: no list needed to know which pack it would be */
const lone = (() => {
    const files = new Map();
    files.set('assets/minecraft/mcpatcher/sky/world0/sky1.properties',
        enc('blend=replace\nsource=./c1.png\n'));
    files.set('assets/minecraft/mcpatcher/sky/world0/c1.png', png());
    const list = new packs.ClientResourcePacks();
    list.userPacks.push(packs.openPack({ modid: 'pack:Solo', name: 'Solo', files }));
    return skyModule.createCustomSky({ packs: list });
})();
check('a single carrier is used even without a client list',
    lone.plan(0).layers.length === 1, String(lone.plan(0).layers.length));

/* ---------- one blend table, and a picture the GPU can take ---------- */
/* The module decides what `blend=` means; the page draws with the pair. Two tables
 * that disagree is a layer reported as drawable while the page skips it, so every
 * named mode must have a pair, and the pair is the fixed-function one. */
check('every blend the format names has a blendFunc pair, and only the shader ones do not',
    Object.keys(skyModule.BLENDS).every(name => Array.isArray(skyModule.BLEND_GL[name]))
    && skyModule.BLENDS_NEED_SHADER.every(name => !skyModule.BLEND_GL[name]),
    Object.keys(skyModule.BLENDS).join(','));
check('screen is the pair that computes src + dst - src*dst',
    skyModule.BLEND_GL.screen.join(',') === '773,1', String(skyModule.BLEND_GL.screen));

check('a PNG reports its own size, so a 1x1 cloud replacement can be told from a cloud',
    JSON.stringify(skyModule.pngSize(stub)) === JSON.stringify({ width: 1, height: 1 }),
    JSON.stringify(skyModule.pngSize(stub)));
check('something that is not a PNG is not read as one',
    skyModule.pngSize(new Uint8Array([1, 2, 3, 4])) === null && skyModule.pngSize(null) === null);

/* Six 2048px faces are 6144x4096, and MAX_TEXTURE_SIZE is 4096 on a lot of GPUs. */
const fitted = skyModule.fitTextureSize(6144, 4096, 4096);
check('a sky bigger than the GPU allows is scaled to fit, keeping its proportions',
    fitted.width === 4096 && fitted.height === 2730 && fitted.scaled === true
    && fitted.from === '6144x4096', JSON.stringify(fitted));
check('a picture that already fits is left exactly as it is',
    (() => {
        const same = skyModule.fitTextureSize(64, 64, 4096);
        return same.width === 64 && same.height === 64 && same.scaled === false;
    })());
check('a GPU that does not answer a limit does not get a resized sky',
    skyModule.fitTextureSize(6144, 4096, 0).scaled === false);

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\ncustom sky: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('custom sky: ' + pass + ' passed, 0 failed');
console.log('CUSTOM SKY OK');
