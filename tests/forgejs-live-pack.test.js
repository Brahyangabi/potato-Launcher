#!/usr/bin/env node
/**
 * The pack the game mounted, read through the game.
 *
 * A pack in this client answers for itself: `$getEaglerFileIndex()` lists what it
 * holds and `$getInputStream(location)` returns a file. This is the reader the
 * client's own resource manager uses, and the only one that cannot name a pack the
 * player does not have on — it *is* the mounted pack.
 *
 * Shaped like the client: `$`-prefixed methods, a TeaVM list for the index, and a
 * `ResourceLocation` built by the caller.
 */
'use strict';

const path = require('path');
const live = require(path.join(__dirname, '..', 'tools/forgejs/forge/livepack.js'));

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const bytes = (text) => new TextEncoder().encode(text);

/** a pack shaped the way this client's `EaglerFolderResourcePack` is */
function pack(files, opts = {}) {
    const map = new Map(Object.entries(files));
    const made = {
        $displayName: opts.name || 'BackportingGlassTextures-1_0',
        $resourcePackFile: opts.file || 'resourcepacks/BackportingGlassTextures-1_0.zip',
        $prefix: 'resourcepacks/BackportingGlassTextures-1_0/',
        $getEaglerFileIndex: () => [...map.keys()],
        /* the client's pack maps a location to assets/<domain>/<path> and reads that,
         * which is what `$getInputStream` is for */
        $getInputStream: (loc) => {
            const key = 'assets/' + String(loc).replace(':', '/');
            return map.has(key) ? map.get(key) : null;
        },
        $resourceExists: (loc) => map.has('assets/' + String(loc).replace(':', '/')),
        $getResourceDomains: () => ['minecraft']
    };
    if (opts.teaList) {
        made.$getEaglerFileIndex = () => {
            const data = [...map.keys()];
            return { $array1: { data }, $size0: data.length };
        };
    }
    if (opts.noIndex) delete made.$getEaglerFileIndex;
    if (opts.noRead) delete made.$getInputStream;
    return made;
}

const location = (name) => String(name);        /* the real one is the client's object */

const one = live.createLivePack(pack({
    'assets/minecraft/mcpatcher/sky/world0/sky1.properties': bytes('blend=replace'),
    'assets/minecraft/mcpatcher/ctm/glass/0.properties': bytes('matchBlocks=glass'),
    'pack.mcmeta': bytes('{}')
}), { location, name: undefined });

check('the pack is marked as the game\'s own, which is what the sky trusts',
    one.fromGame === true, String(one.fromGame));
check('its name is the client\'s own display name',
    one.name === 'BackportingGlassTextures-1_0', one.name);
check('the index it reports is the pack\'s own', one.api.index === true);
check('and the reader it reports is the pack\'s own', one.api.read === true);
check('the file the client read it from is carried through',
    one.api.file === 'resourcepacks/BackportingGlassTextures-1_0.zip', one.api.file);

const listed = one.listResources('assets');
check('every file the pack holds is listed', listed.length === 3, String(listed.length));
check('with the entry names the readers already speak',
    listed.indexOf('assets/minecraft/mcpatcher/sky/world0/sky1.properties') >= 0,
    listed.join(','));
check('the sky picture is found through the pack, not through storage',
    !!one.getResource('minecraft:mcpatcher/sky/world0/sky1.properties', 'assets'));
check('the rule file is found the same way',
    !!one.getResource('minecraft:mcpatcher/ctm/glass/0.properties', 'assets'));
check('a file the pack does not hold is null, not a throw',
    one.getResource('minecraft:mcpatcher/ctm/glass/9.properties', 'assets') === null);
check('an entry name is read the same way as a location',
    !!one.getInputStream('assets/minecraft/mcpatcher/ctm/glass/0.properties'));
check('a missing file is answered by the pack\'s own existence test',
    one.hasResource('minecraft:mcpatcher/ctm/glass/9.properties', 'assets') === false);

/* a TeaVM list is the usual shape of a Java List, and it is what the client
 * returns; reading only plain arrays would report a pack with no files at all */
const tea = live.createLivePack(pack({
    'assets/minecraft/mcpatcher/sky/world0/sky1.properties': bytes('x')
}, { teaList: true }), { location });
check('a TeaVM list from the client is read as a list',
    tea.listResources('assets').length === 1, String(tea.listResources('assets').length));

/* an index that lists paths below the pack root, which is the other spelling */
const bare = live.createLivePack({
    $getEaglerFileIndex: () => ['mcpatcher/sky/world0/sky1.properties', 'pack.mcmeta'],
    $getInputStream: () => bytes('y')
}, { location, name: 'bare' });
check('an index without the assets/ prefix is still an entry name',
    bare.listResources('assets').indexOf('assets/minecraft/mcpatcher/sky/world0/sky1.properties') >= 0,
    bare.listResources('assets').join(','));

/* a pack that cannot answer is not a pack this reports as usable */
const blind = live.createLivePack(pack({ 'assets/a': bytes('z') }, { noIndex: true }), { location });
check('a pack with no index reports that, rather than pretending to be empty',
    blind.api.index === false, JSON.stringify(blind.api));

const mounts = [
    { name: 'Good', file: 'resourcepacks/Good.zip', pack: pack({ 'assets/minecraft/mcpatcher/ctm/g/0.properties': bytes('q') }, { name: 'Good' }) },
    { name: 'Blind', file: 'resourcepacks/Blind.zip', pack: pack({ 'assets/a': bytes('z') }, { name: 'Blind', noIndex: true, noRead: true }) },
    { name: 'Nothing', file: 'resourcepacks/Nothing.zip', pack: null }
];
const fromMounts = live.fromMounts(mounts, { location });
check('only the mounted packs that can answer are used', fromMounts.length === 1,
    fromMounts.map(p => p.name).join(','));
check('and the one that can answer is the one the game named',
    fromMounts[0] && fromMounts[0].name === 'Good', fromMounts[0] && fromMounts[0].name);

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nlive pack: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('\nlive pack: ' + pass + ' passed, 0 failed');
console.log('LIVE PACK OK');
