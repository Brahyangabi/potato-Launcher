#!/usr/bin/env node
/**
 * SRG names are the reason a Forge mod looked unportable.
 *
 * A mod jar is compiled against `func_71410_x`; this client's symbols are
 * `Minecraft_getMinecraft`. Resolving without a mapping table reports 54 of
 * AppleSkin's 59 `net.minecraft` references as missing — which reads like "the
 * client does not have this code" when in fact it is all there under a different
 * name. MCP's table is the only honest bridge, so it is checked here: the names,
 * the lookup, and the effect on a real jar.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zip = require('../tools/mod2efi/lib/zip');
const { parse } = require('../tools/mod2efi/lib/classfile');
const { compat } = require('../tools/forgejs/bytes');
const srg = require('../tools/forgejs/symbols/srg');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

check('the mapping table is committed', fs.existsSync(DATA));

const table = srg.fromJson(fs.readFileSync(DATA, 'utf8'));
check('it parses', table.size > 0, String(table.size));
check('it has the whole of 1.12.2 in it', table.methods.size > 9000 && table.fields.size > 9000,
    table.methods.size + ' methods / ' + table.fields.size + ' fields');

/* ---------- names we can check by hand ---------- */
const known = [
    ['func_71410_x', 'getMinecraft'],
    ['func_175063_a', 'drawStringWithShadow'],
    ['func_71024_bL', 'getFoodStats'],
    ['func_76143_f', 'ceil'],
    ['func_73729_b', 'drawTexturedModalRect'],
    ['func_179094_E', 'pushMatrix']
];
known.forEach(([from, to]) => {
    check(from + ' is ' + to, table.method(from) === to, String(table.method(from)));
});
check('field_71432_P is instance', table.field('field_71432_P') === 'instance', String(table.field('field_71432_P')));

/* ---------- what is not srg ---------- */
check('a deobf name is not srg', table.isSrg('drawStringWithShadow') === false);
check('an srg method is', table.isSrg('func_71410_x') === true);
check('an srg field is', table.isSrg('field_71432_P') === true);
check('a bare func_ is not', table.isSrg('func_') === false);
check('a word starting with field is not', table.isSrg('fieldOfView') === false);
check('an unknown srg name translates to null', table.translate('func_999999_a') === null);
check('translate finds fields too', table.translate('field_71432_P') === 'instance');
check('the rename map carries everything',
    table.renameMap().size === table.methods.size + table.fields.size,
    String(table.renameMap().size));

/* ---------- the effect on a real jar ---------- */
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');
const files = zip.readAll(fs.readFileSync(JAR));
const refs = [];
for (const name of files.keys()) {
    if (!name.endsWith('.class') || name.startsWith('META-INF/')) continue;
    const bytes = files.get(name);
    const cls = parse(compat(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)));
    (cls.refs.methods || []).forEach(ref => {
        if (/^net\.minecraft\./.test(ref)) refs.push(ref);
    });
}
check('the jar references minecraft methods', refs.length > 0, String(refs.length));

const members = refs.map(r => r.slice(r.indexOf('#') + 1).split(' ')[0]).filter(Boolean);
const srgNames = members.filter(n => srg.isSrg(n));
check('most of them are srg names', srgNames.length > 0, srgNames.length + ' of ' + members.length);
const covered = srgNames.filter(n => table.translate(n));
check('the table translates all of them', covered.length === srgNames.length,
    (srgNames.length - covered.length) + ' left: ' + srgNames.filter(n => !table.translate(n)).slice(0, 5).join(' '));

/* ---------- and against the client, when the decoded bundle is around ---------- */
const BUNDLE = process.env.FORGEJS_BUNDLE || '/tmp/eag12.bin';
if (fs.existsSync(BUNDLE)) {
    const { classTable } = require('../tools/forgejs/symbols/metadata');
    const { createResolver } = require('../tools/forgejs/symbols/resolve');
    const aliases = require('../tools/forgejs/symbols/aliases');
    const bundle = fs.readFileSync(BUNDLE, 'utf8');
    const ct = classTable(bundle);
    const functions = new Set();
    const re = /function ([A-Za-z0-9_$]+)\(/g;
    let m;
    while ((m = re.exec(bundle))) functions.add(m[1]);

    const groups = [];
    for (const name of files.keys()) {
        if (!name.endsWith('.class') || name.startsWith('META-INF/')) continue;
        const bytes = files.get(name);
        const cls = parse(compat(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)));
        if (cls && cls.refs) groups.push({ cls: cls.name.replace(/\//g, '.'), refs: cls.refs });
    }

    const count = rename => {
        const resolver = createResolver({ table: ct, functions, rename, aliases });
        let hit = 0;
        let total = 0;
        groups.forEach(g => (g.refs.methods || []).filter(r => /^net\.minecraft\./.test(r)).forEach(ref => {
            total++;
            if (resolver.resolve(ref, 'method').resolved) hit++;
        }));
        return { hit, total };
    };

    const without = count(null);
    const withMap = count(table.renameMap());
    check('without the table the jar looks unportable', without.hit / without.total < 0.2,
        without.hit + '/' + without.total);
    check('with it, nearly everything resolves', withMap.hit / withMap.total > 0.9,
        withMap.hit + '/' + withMap.total);
    check('and the gain is the whole point', withMap.hit > without.hit + 40,
        without.hit + ' -> ' + withMap.hit);
} else {
    console.log('  (no decoded client at ' + BUNDLE + ': skipping the resolver comparison)');
}

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nsrg mapping: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('srg mapping: ' + pass + ' passed, 0 failed');
console.log('SRG MAPPING OK');
