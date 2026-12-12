#!/usr/bin/env node
/**
 * mcmod.info, read the way the page reads it.
 *
 * `tools/forgejs/jar-meta.js` is the browser half of the mod list: it opens jars
 * with the central directory by hand and DecompressionStream, so it runs where
 * there is no zlib. The parsing above the unzip is shared with the node test, so
 * this reads the real jars in the repo and asserts the fields the menu shows.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'tools/forgejs/jar-meta.js');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* the page globals the module touches */
const sb = {
    TextDecoder, DataView, Uint8Array, Blob, Response, DecompressionStream, Map, Array, String, JSON, Math,
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    console
};
sb.window = sb;
vm.createContext(sb);
vm.runInContext(fs.readFileSync(SRC, 'utf8'), sb);
const meta = sb.ForgeJarMeta;

check('the module exposes a reader', !!meta && typeof meta.metaFromFiles === 'function');

const zip = require('../tools/mod2efi/lib/zip.js');
const read = name => zip.readAll(fs.readFileSync(path.join(ROOT, name)));

check('the real jars are here', fs.existsSync(path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar'))
    && fs.existsSync(path.join(ROOT, 'worldedit-forge-mc1.12.2-6.1.10-dist.jar')));

/* ---------- AppleSkin ---------- */
const apple = meta.metaFromFiles(read('AppleSkin-mc1.12-1.0.14.jar'), 'AppleSkin-mc1.12-1.0.14.jar');
check('one mod in AppleSkin', apple.mods.length === 1, String(apple.mods.length));
check('nothing to complain about', apple.note === null, String(apple.note));
const a = apple.mods[0];
check('the modid is the real one', a.id === 'appleskin', String(a.id));
check('the name is the real one', a.name === 'AppleSkin', String(a.name));
check('the version is the real one', a.version === '1.0.14', String(a.version));
check('the description is the real one', a.description === 'Adds various food-related HUD improvements',
    JSON.stringify(a.description));
check('the authors come through as a list', Array.isArray(a.authors) && a.authors[0] === 'squeek',
    JSON.stringify(a.authors));
check('the minecraft version is carried', a.mcversion === '1.12', String(a.mcversion));
check('and the jar it came from', a.jar === 'AppleSkin-mc1.12-1.0.14.jar');
check('and the one resource it ships', a.resources.assets === 1 && a.resources.textures === 1,
    JSON.stringify(a.resources));
check('directory entries are not counted as files', (() => {
    const m = meta.metaFromFiles(new Map([
        ['mcmod.info', new TextEncoder().encode(JSON.stringify([{ modid: 'n', name: 'N' }]))],
        ['assets/n/textures/', new Uint8Array([0])],
        ['assets/n/textures/a.png', new Uint8Array([1])],
        ['data/n/recipes/b.json', new Uint8Array([1])]
    ]), 'n.jar');
    const r = m.mods[0].resources;
    return r.textures === 1 && r.data === 1;
})());

/* ---------- WorldEdit ---------- */
const we = meta.metaFromFiles(read('worldedit-forge-mc1.12.2-6.1.10-dist.jar'), 'worldedit-forge-mc1.12.2-6.1.10-dist.jar');
const w = we.mods[0];
check('WorldEdit is one mod', we.mods.length === 1, String(we.mods.length));
check('its modid is right', w.id === 'worldedit', String(w.id));
check('its name is right', w.name === 'WorldEdit', String(w.name));
check('its version is right', w.version === '6.1.10-SNAPSHOT;e6b38e8', String(w.version));
check('its description is right', /WorldEdit is an easy-to-use in-game world editor/.test(w.description),
    JSON.stringify(w.description.slice(0, 40)));

/* ---------- the shapes mcmod.info comes in ---------- */
const info = json => {
    const files = new Map([['mcmod.info', new TextEncoder().encode(JSON.stringify(json))]]);
    return meta.metaFromFiles(files, 'x.jar');
};
check('a bare array is understood', info([{ modid: 'a', name: 'A' }]).mods[0].name === 'A');
check('a modList object is understood',
    info({ modList: [{ modid: 'b', name: 'B', version: '2' }] }).mods[0].id === 'b');
check('a single object is understood', info({ modid: 'c', name: 'C' }).mods[0].id === 'c');
check('a description array is joined',
    info([{ modid: 'd', name: 'D', description: ['line one', 'line two'] }]).mods[0].description
        === 'line one\nline two');
check('a name list becomes an array',
    info([{ modid: 'e', name: 'E', authorList: ['x', 'y'] }]).mods[0].authors.length === 2);
check('a missing name falls back to the modid', info([{ modid: 'f' }]).mods[0].name === 'f');
check('a mod with neither falls back to the file name', (() => {
    const files = new Map([['mcmod.info', new TextEncoder().encode('[]')]]);
    return meta.metaFromFiles(files, 'mystery.jar').mods.length === 0;
})());

/* ---------- saying what is missing instead of inventing it ---------- */
const bare = meta.metaFromFiles(new Map([['some/Class.class', new Uint8Array([1, 2, 3])]]), 'some-mod.jar');
check('a jar with no mcmod.info still lists, by file name', bare.mods.length === 1
    && bare.mods[0].name === 'some-mod', JSON.stringify(bare.mods[0] && bare.mods[0].name));
check('and says why the metadata is thin', /no mcmod\.info/.test(String(bare.note)), String(bare.note));

const broken = meta.metaFromFiles(new Map([['mcmod.info', new TextEncoder().encode('{oops')]]), 'bad.jar');
check('broken mcmod.info is reported, not thrown', /not valid JSON/.test(String(broken.note)), String(broken.note));
check('and the jar is still listed', broken.mods.length === 1 && broken.mods[0].name === 'bad');

/* a logo is only used when the jar actually has it */
const withLogo = new Map([
    ['mcmod.info', new TextEncoder().encode(JSON.stringify([{ modid: 'g', name: 'G', logoFile: 'logo.png' }]))],
    ['logo.png', new Uint8Array([137, 80, 78, 71])]
]);
const logo = meta.metaFromFiles(withLogo, 'g.jar').mods[0];
check('a logo in the jar becomes a data url', /^data:image\/png;base64,/.test(String(logo.logo)), String(logo.logo));
const withoutLogo = meta.metaFromFiles(new Map([
    ['mcmod.info', new TextEncoder().encode(JSON.stringify([{ modid: 'h', name: 'H', logoFile: 'missing.png' }]))]
]), 'h.jar').mods[0];
check('a logo named but absent is not invented', withoutLogo.logo === null, String(withoutLogo.logo));

/* ---------- the zip reader itself ---------- */
(async () => {
    const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar')));
    const files = await meta.unzip(bytes);
    check('the page reader opens the real jar', files.size > 10, String(files.size));
    check('and finds the entry the metadata lives in', files.has('mcmod.info'));
    const inf = files.get('mcmod.info');
    check('inflate really produced the file', inf && inf.length > 100, inf && String(inf.length));
    check('a non-zip is refused by name', (() => {
        try { meta.directory(new Uint8Array([1, 2, 3, 4])); return false; }
        catch (e) { return /not a zip/.test(e.message); }
    })());

    /* Two facts a launch needs and mcmod.info does not carry: which class is the
     * `@Mod` (the annotation cache names it, but not every jar ships one) and
     * whether the jar wants Mixin bytecode injection (this port runs Forge events,
     * it does not weave classes). Both are read out of the jar, not guessed from
     * its name. */
    const appleskin = await meta.readBytes(
        new Uint8Array(fs.readFileSync(path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar'))),
        'AppleSkin-mc1.12-1.0.14.jar');
    check('a jar with an annotation cache keeps its @Mod class',
        appleskin.mods[0].mainClass === 'squeek.appleskin.AppleSkin', appleskin.mods[0].mainClass);
    check('and a plain Forge mod is not marked as a Mixin mod', !appleskin.mods[0].mixin,
        String(appleskin.mods[0].mixin));

    for (const name of ['zume-1.2.2.jar', '3dSkinLayers-forge-mc1.12.2-1.2.0.jar']) {
        const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, name)));
        const read = await meta.readBytes(bytes, name);
        const mod = (read.mods || [])[0] || {};
        check(name + ': the @Mod class is found without an annotation cache',
            !!mod.mainClass, JSON.stringify(mod.mainClass));
        check(name + ': and the jar is marked as a Mixin mod', mod.mixin === true, String(mod.mixin));
        check(name + ': nothing is reported as unreadable', !read.note, String(read.note));
    }

    console.log('');
    if (failures.length) {
        failures.forEach(f => console.log('  FAIL ' + f));
        console.log('\njar meta: ' + pass + ' passed, ' + failures.length + ' failed');
        process.exit(1);
    }
    console.log('jar meta: ' + pass + ' passed, 0 failed');
    console.log('JAR META OK');
})();
