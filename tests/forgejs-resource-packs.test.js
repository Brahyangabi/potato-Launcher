#!/usr/bin/env node
/**
 * Mod assets as resource packs, the 1.12.2 way.
 *
 * The thing being checked is not "can we read a file out of a jar" — jar-meta and
 * the zip reader do that. It is Forge's arrangement: one `IResourcePack` per mod
 * jar, registered as a *default* pack (always on, invisible in the Resource Packs
 * screen), searched after the player's own packs and before vanilla. Get the order
 * wrong and resource packs stop being able to retexture mods; get the visibility
 * wrong and the port grows a GUI row that 1.12.2 does not have.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zip = require('../tools/mod2efi/lib/zip');
const packs = require('../tools/forgejs/forge/packs');

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const files = zip.readAll(fs.readFileSync(JAR));
const pack = packs.openPack({ modid: 'appleskin', name: 'AppleSkin', files });

/* ---------- what the jar actually ships ---------- */
const assets = [...files.keys()].filter(n => n.startsWith('assets/'));
check('the jar ships resources at all', assets.length > 0, String(assets.length));

const icons = pack.getResource('appleskin:textures/icons.png');
check('a mod texture resolves through its namespace', !!icons && icons.length === 480,
    icons && String(icons.length));
check('and it is the real PNG', !!icons && icons[0] === 0x89 && icons[1] === 0x50, icons && String(icons[0]));
check('the same file by the Java spelling', pack.hasResource('appleskin:textures/icons.png'));
check('the namespace list is the modid', pack.namespaces().join(',') === 'appleskin', pack.namespaces().join(','));
check('server data is counted separately', pack.resourceCount('data') === 0);

/* ---------- a miss is null, not an exception ---------- */
let threw = null;
let miss = null;
try { miss = pack.getResource('appleskin:textures/thermometer.png'); } catch (e) { threw = e; }
check('a missing texture does not throw', threw === null, threw && threw.message);
check('it answers null, like IResourcePack', miss === null);

/* ---------- pack.smceta ---------- */
check('the jar declares its own pack format', typeof pack.getPackFormat() === 'number', String(pack.getPackFormat()));
check('a jar with no pack.mcmeta still answers a format',
    packs.openPack({ modid: 'x', files: new Map([['mcmod.info', new Uint8Array([1])]]) }).getPackFormat()
        === packs.PACK_FORMAT);
check('that default is 1.12.2s format', packs.PACK_FORMAT === 3);

/* ---------- the 1.12.2 difference from Fabric ---------- */
check('a mod pack is not listed in the Resource Packs screen', pack.isListedInResourcePacks() === false);
check('it is named after the mod, not "Mods"', pack.getPackName() === 'AppleSkin');
check('and it says what it is', /assets of mod AppleSkin/.test(pack.getPackDescription()));

/* ---------- FMLClientHandler.resourcePackMap ---------- */
const handler = new packs.ClientResourcePacks();
handler.add(pack);
check('a pack is found by modid', handler.getResourcePackFor('appleskin') === pack);
check('an unknown modid answers null', handler.getResourcePackFor('not-a-mod') === null);
check('the pack list has it', handler.packs().length === 1);

/* ---------- priority: user pack, then mods, then vanilla ---------- */
const userPack = {
    getResource: loc => (packs.location(loc).path === 'textures/icons.png' ? new Uint8Array([9, 9]) : null)
};
const vanilla = { getResource: () => new Uint8Array([1]) };
handler.userPacks = [userPack];
handler.vanilla = [vanilla];

const chosen = handler.getResource('appleskin:textures/icons.png');
check('a resource pack beats a mod', chosen && chosen.length === 2, chosen && String(chosen.length));
check('a mod beats vanilla', (() => {
    const h = new packs.ClientResourcePacks();
    h.add(pack);
    h.vanilla = [vanilla];
    const got = h.getResource('appleskin:textures/icons.png');
    return got && got.length === 480;
})());
check('vanilla answers when nothing else has it', (() => {
    const h = new packs.ClientResourcePacks();
    h.vanilla = [vanilla];
    return h.getResource('minecraft:textures/blocks/stone.png').length === 1;
})());
check('with no pack and no vanilla it is a miss', (() => {
    const h = new packs.ClientResourcePacks();
    return h.getResource('minecraft:textures/blocks/stone.png') === null;
})());

/* ---------- two jars, two packs ---------- */
const second = packs.openPack({ modid: 'other', name: 'Other', files: new Map([['assets/other/x.txt', new Uint8Array([65])]]) });
const two = new packs.ClientResourcePacks();
two.add(pack); two.add(second);
check('two jars are two packs', two.packs().length === 2);
check('they are searched in load order', two.packs().map(p => p.modid).join(',') === 'appleskin,other');
check('a mod only serves its own namespace', two.getResource('other:x.txt').length === 1
    && pack.getResource('other:x.txt') === null);
check('a re-added modid replaces the old pack', (() => {
    const h = new packs.ClientResourcePacks();
    h.add(pack);
    const replaced = packs.openPack({ modid: 'appleskin', name: 'AppleSkin 2', files: new Map() });
    h.add(replaced);
    return h.packs().length === 1 && h.getResourcePackFor('appleskin') === replaced;
})());
check('asking who provides a namespace answers modids', two.providersOf('other').join(',') === 'other');

/* ---------- locations ---------- */
check('a bare path means the minecraft namespace', packs.location('textures/x.png').namespace === 'minecraft');
check('a namespaced location splits once', (() => {
    const l = packs.location('a:b/c.png');
    return l.namespace === 'a' && l.path === 'b/c.png';
})());
check('a path containing a colon keeps it', packs.location('minecraft:a:b.png').path === 'a:b.png');
check('the name is assets/ns/path', packs.resourceName('appleskin:textures/icons.png') === 'assets/appleskin/textures/icons.png');
check('data resources live under data/', packs.resourceName('x:y', packs.SERVER) === 'data/x/y');

/* ---------- lang files, when a jar has them ---------- */
const withLang = packs.openPack({
    modid: 'l', files: new Map([['assets/l/lang/en_us.lang', new TextEncoder().encode('item.foo.name=Foo')]])
});
const viaHandler = new packs.ClientResourcePacks();
viaHandler.add(withLang);
check('the handler decodes a lang file',
    viaHandler.getText('l:lang/en_us.lang') === 'item.foo.name=Foo', viaHandler.getText('l:lang/en_us.lang'));

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nresource packs: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('resource packs: ' + pass + ' passed, 0 failed');
console.log('RESOURCE PACKS OK');
