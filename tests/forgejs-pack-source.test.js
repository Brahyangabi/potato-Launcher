#!/usr/bin/env node
/**
 * The player's resource packs, as the page finds them.
 *
 * A sky lives in a pack, and a pack lives in the client's own IndexedDB
 * filesystem — written by the launcher, read by the client. The page reads the
 * same place, so this checks the *layout* rules that decide what a pack is:
 *
 *   - `resourcepacks/<folder>.zip` is a pack (the copy the launcher keeps and the
 *     one the 26.x generation discovers);
 *   - `resourcepacks/<folder>/…` is the same pack exploded, and is used only when
 *     the zip is not there — reading both would cost twice the memory for the
 *     same bytes;
 *   - a zip that will not open is a named problem, not an empty pack;
 *   - anything outside `resourcepacks/` is not a pack at all (the store holds
 *     screenshots, options, the lot).
 */
'use strict';

const packs = require('../tools/forgejs/forge/packs');
const source = require('../tools/forgejs/forge/packsource');

const enc = s => new TextEncoder().encode(s);

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* ---------- a stand-in zip reader: the page's is a promise, and so is this ---------- */
function fakeUnzip(bytes) {
    const text = String(bytes);
    if (text === 'corrupt') throw new Error('bad central directory');
    const files = new Map();
    text.split('\n').filter(Boolean).forEach(line => {
        const at = line.indexOf('=');
        files.set(line.slice(0, at), enc(line.slice(at + 1)));
    });
    return Promise.resolve(files);
}

function rows(list) {
    return () => Promise.resolve(list);
}

/* ---------- a zip pack, and a pack the store also holds exploded ---------- */
const skyPack = [
    'assets/minecraft/optifine/sky/world0/sky0.properties=blend=add',
    'assets/minecraft/optifine/sky/world0/sky0.png=\u0089PNG',
    'pack.mcmeta={"pack":{"pack_format":3}}'
].join('\n');

const list = [
    { path: 'resourcepacks/NightSky.zip', data: skyPack },
    { path: 'resourcepacks/NightSky/assets/minecraft/optifine/sky/world0/sky0.png', data: enc('\u0089PNG') },
    { path: 'resourcepacks/Broken.zip', data: 'corrupt' },
    { path: 'screenshots/2026-01-01.png', data: enc('\u0089PNG') },
    { path: 'options.txt', data: enc('renderDistance:8') }
];

const notes = [];
const reader = source.createPackSource({
    rows: rows(list),
    unzip: fakeUnzip,
    pack: spec => packs.openPack(spec),
    note: (stage, detail) => notes.push(stage + ':' + detail)
});

reader.read().then(found => {
    check('the zip is a pack', found.folders.indexOf('NightSky') >= 0, found.folders.join(','));
    check('a broken zip is a problem, not a pack', found.folders.indexOf('Broken') < 0);
    check('...and the problem says which folder and why',
        found.problems.some(p => /^Broken: the zip will not open/.test(p)), found.problems.join('; '));
    check('the exploded copy is not read twice for the same folder',
        found.folders.filter(f => f === 'NightSky').length === 1, found.folders.join(','));
    check('files outside resourcepacks/ are not packs',
        found.folders.indexOf('screenshots') < 0 && found.folders.indexOf('options') < 0,
        found.folders.join(','));

    /* the pack object is the one the sky reader asks: a real IResourcePack shape */
    const night = found.packs[0];
    check('the pack answers the name the client would show', night.getPackName() === 'NightSky',
        night.getPackName());
    check('and the sky file is readable through it',
        !!night.getResource('optifine/sky/world0/sky0.properties', 'assets'));

    /* and the sky reader finds it through the pack list the page builds */
    const sky = require('../tools/forgejs/forge/customsky');
    const handler = new packs.ClientResourcePacks();
    found.packs.forEach(pack => handler.userPacks.push(pack));
    const plan = sky.createCustomSky({ packs: handler }).plan(0);
    check('the player pack\'s sky is read as a plan', plan.layers.length === 1, JSON.stringify(plan.problems));
    check('its blend mode comes from the properties file the pack ships',
        plan.layers[0] && plan.layers[0].blend === 'add', JSON.stringify(plan.layers[0]));

    check('the pack list is reported unfiltered — the enabled list is the client\'s',
        found.filtered === true);
    check('finding packs is noted once', notes.filter(n => /^packs:/.test(n)).length === 1, notes.join('|'));

    /* ---------- no storage at all ---------- */
    return source.createPackSource({
        rows: () => Promise.reject(new Error('this browser has no IndexedDB')),
        unzip: fakeUnzip, pack: spec => packs.openPack(spec)
    }).read();
}).then(empty => {
    check('no storage is an empty list, not a throw', Array.isArray(empty.packs) && empty.packs.length === 0);
    check('and it says what was missing', /IndexedDB/.test(empty.problems[0] || ''), empty.problems.join('; '));

    /* ---------- an exploded pack only ---------- */
    return source.createPackSource({
        rows: rows([
            { path: 'resourcepacks/Loose/assets/minecraft/optifine/sky/world0/sky1.properties', data: enc('blend=alpha') },
            { path: 'resourcepacks/Loose/assets/minecraft/optifine/sky/world0/sky1.png', data: enc('\u0089PNG') }
        ]),
        unzip: fakeUnzip,
        pack: spec => packs.openPack(spec)
    }).read();
}).then(loose => {
    check('an exploded pack with no zip is still a pack', loose.folders.join(',') === 'Loose', loose.folders.join(','));
    check('and its files are the pack\'s files',
        !!loose.packs[0].getResource('optifine/sky/world0/sky1.properties', 'assets'));

    /* ---------- only the packs this build has switched on ---------- */
    /* Storage holds every pack ever installed. The client draws only the ones its
     * own list names, and the page has to agree: a pack switched off must not paint
     * the sky, and a second sky pack that happens to sort first must not take the
     * sky over from the one the player selected. */
    return source.createPackSource({
        rows: rows([
            { path: 'resourcepacks/NightSky.zip', data: skyPack },
            { path: 'resourcepacks/DaySky.zip', data: 'assets/minecraft/optifine/sky/world0/sky0.properties=blend=replace' },
            { path: 'resourcepacks/OldSky.zip', data: 'assets/minecraft/optifine/sky/world0/sky0.properties=blend=screen' }
        ]),
        unzip: fakeUnzip, pack: spec => packs.openPack(spec),
        enabled: ['daysky', 'NightSky'], note: () => {}
    }).read();
}).then(picked => {
    check('the client\'s list is the filter, not just an order',
        picked.folders.length === 2 && picked.folders.indexOf('OldSky') < 0,
        picked.folders.join(','));
    check('and its order is kept, the first pack on top',
        picked.folders[0].toLowerCase() === 'daysky', picked.folders.join(','));
    check('the packs left out are named, not silently dropped',
        picked.ignored.join(',') === 'OldSky', picked.ignored.join(','));
    check('a list that was honoured is not reported as unfiltered',
        picked.filtered === false, String(picked.filtered));

    /* the client's own list is not a hint. When it names a pack this storage does not
     * have, the answer is "no pack" — not "every pack on the disk", which is how a sky
     * from a build this player never equipped got drawn. */
    return source.createPackSource({
        rows: rows([{ path: 'resourcepacks/Better PVP.zip', data: skyPack }]),
        unzip: fakeUnzip, pack: spec => packs.openPack(spec),
        enabled: ['RemSky'], strict: true, note: () => {}
    }).read();
}).then(strictMiss => {
    /* A list whose names are all absent from storage is a spelling question, not an
     * empty pack folder: the client's names come from its own filesystem and storage is
     * allowed to spell the same pack differently. Reading what storage holds beats
     * reading nothing — a launch with two packs on reported "no pack folder", zero
     * rules and no sky — and the answer says the list was not the one used, so nothing
     * read this way is claimed to be a pack the client named. */
    check('a list whose names storage does not spell reads what storage has',
        strictMiss.folders.join(',') === 'Better PVP', strictMiss.folders.join(','));
    check('and names what the client has on but storage does not spell that way',
        strictMiss.missing.join(',') === 'RemSky', JSON.stringify(strictMiss.missing));
    check('and says that list was not the one used', strictMiss.filtered === true,
        String(strictMiss.filtered));

    /* the spelling that broke a real launch: the client names the pack with
     * underscores, the launcher's storage has dots */
    return source.createPackSource({
        rows: rows([{ path: 'resourcepacks/BackportingGlassTextures-1.0.zip', data: skyPack }]),
        unzip: fakeUnzip, pack: spec => packs.openPack(spec),
        enabled: ['BackportingGlassTextures-1_0'], strict: true, note: () => {}
    }).read();
}).then(underscored => {
    check('a pack named with underscores in the client and dots in storage is one pack',
        underscored.folders.join(',') === 'BackportingGlassTextures-1.0',
        underscored.folders.join(','));
    check('and it is read as the pack the client has on',
        underscored.filtered === false, String(underscored.filtered));

    /* the client's file name and the folder are allowed to be spelled differently */
    return source.createPackSource({
        rows: rows([{ path: 'resourcepacks/RemSky.zip', data: skyPack }]),
        unzip: fakeUnzip, pack: spec => packs.openPack(spec),
        enabled: ['Rem Sky (1.12).zip'], strict: true, note: () => {}
    }).read();
}).then(loose => {
    check('a name that only roughly matches the folder still finds the pack',
        loose.folders.join(',') === 'RemSky', loose.folders.join(','));

    /* a list that names nothing installed falls back to what is there, and says so */
    return source.createPackSource({
        rows: rows([{ path: 'resourcepacks/NightSky.zip', data: skyPack }]),
        unzip: fakeUnzip, pack: spec => packs.openPack(spec),
        enabled: ['NotInstalled'], note: () => {}
    }).read();
}).then(fallback => {
    check('a list naming no installed pack still finds the packs in storage',
        fallback.folders.join(',') === 'NightSky', fallback.folders.join(','));
    check('...and says that list was not the one used', fallback.filtered === true);

    /* An empty list is not "the player has no packs": a build can keep its choice
     * somewhere else, or write the line before the packs land. Filtering by it is a
     * sky that never loads for someone who has a pack equipped, so it falls through
     * to what is actually in storage — and says that is what it did. */
    return source.createPackSource({
        rows: rows([{ path: 'resourcepacks/NightSky.zip', data: skyPack }]),
        unzip: fakeUnzip, pack: spec => packs.openPack(spec),
        enabled: [], note: () => {}
    }).read();
}).then(off => {
    check('an empty pack list does not read nothing',
        off.folders.join(',') === 'NightSky', off.folders.join(','));
    check('and it says the list was empty rather than filtered by it',
        off.filtered === true && off.listEmpty === true,
        JSON.stringify({ filtered: off.filtered, listEmpty: off.listEmpty }));

    console.log('');
    if (failures.length) {
        failures.forEach(f => console.log('  FAIL ' + f));
        console.log('\npack source: ' + pass + ' passed, ' + failures.length + ' failed');
        process.exit(1);
    }
    console.log('pack source: ' + pass + ' passed, 0 failed');
    console.log('PACK SOURCE OK');
}).catch(error => {
    console.log('pack source: threw — ' + (error && error.stack || error));
    process.exit(1);
});
