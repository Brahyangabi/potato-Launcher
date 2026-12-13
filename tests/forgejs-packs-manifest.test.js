#!/usr/bin/env node
/**
 * The packs the repository publishes, end to end through the path the page takes.
 *
 * A texture pack that is uploaded and then never read is the sort of silence that looks like the
 * feature is broken. So this walks the whole page-side chain over the real file:
 *
 *   the manifest lists the pack
 *   the zip carries a rule file the format allows
 *   the rule parses, and names 47 pictures
 *   every one of those pictures is an entry in the zip, at the path the page reads
 *   and the atlas name is the name the client is told, not the pack path
 */
'use strict';

const fs = require('fs');
const path = require('path');
const ctm = require(path.join(__dirname, '..', 'tools', 'forgejs', 'forge', 'ctm.js'));
const zip = require(path.join(__dirname, '..', 'tools', 'mod2efi', 'lib', 'zip.js'));
const listing = require(path.join(__dirname, '..', 'tools', 'forgejs', 'tools', 'list-packs.js'));

const ROOT = path.join(__dirname, '..');
const MANIFEST = path.join(ROOT, 'tools', 'forgejs', 'packs.json');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const fresh = listing.build();
const committed = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));

check('the manifest is a list of packs', Array.isArray(committed.packs) && committed.packs.length > 0,
    String(committed.packs && committed.packs.length));
check('and it is current with the zips on disk',
    JSON.stringify(fresh.packs.map(row => row.path)) === JSON.stringify(committed.packs.map(row => row.path)),
    fresh.packs.map(row => row.path).join(', ') + ' vs ' + committed.packs.map(row => row.path).join(', '));

const glass = committed.packs.find(row => /BackportingGlass/i.test(row.name));
check('the pack that was uploaded is published', !!glass, committed.packs.map(r => r.name).join(', '));

if (glass) {
    const buffer = fs.readFileSync(path.join(ROOT, glass.path));
    const entries = zip.entries(buffer);
    const names = entries.map(entry => entry.name);

    check('the manifest says which rule files it carries',
        Array.isArray(glass.rules) && glass.rules.length > 0 && glass.rules.every(name => names.indexOf(name) >= 0),
        JSON.stringify(glass.rules));

    const rules = [];
    glass.rules.forEach(name => {
        const text = zip.read(buffer, entries.find(entry => entry.name === name)).toString('utf8');
        const rule = ctm.compileRule(name, text, {});
        if (rule) rules.push(rule);
    });
    check('the rule parses the way the format says', rules.length === 1 && rules[0].method === 'ctm',
        JSON.stringify(rules.map(rule => rule.method)));

    const pictures = ctm.atlasNames(rules);
    check('the rule names 47 pictures', pictures.length === 47, String(pictures.length));

    /* this is the page's own step: name -> the file the client asks for -> the entry in the zip */
    const missing = pictures.filter(name => names.indexOf(ctm.atlasPath(name)) < 0);
    check('every picture is an entry in the pack, at the path the page reads', missing.length === 0,
        missing.slice(0, 3).join(', '));

    check('and the names handed to the client carry no extension',
        pictures.every(name => !/\.png$/.test(name)));
    check('the renderer can ask about glass by its block number alone',
        (() => {
            const pack = ctm.createCtm({});
            glass.rules.forEach(name => pack.add(name, zip.read(buffer, entries.find(e => e.name === name)).toString('utf8')));
            return pack.rulesFor(null, 0, 'minecraft:blocks/glass', 20).length === 1;
        })());
}

console.log('');
if (failures.length) {
    failures.forEach(label => console.log('  FAIL ' + label));
    console.log('\npacks manifest: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('packs manifest: ' + pass + ' passed, 0 failed');
console.log('PACKS MANIFEST OK');
