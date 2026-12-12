#!/usr/bin/env node
/**
 * The port must not know any mod by name.
 *
 * Forge is a contract: a jar declares @Mod, gets handed a registry event, and
 * calls whatever Minecraft/Forge methods it likes. A loader that recognises the
 * methods AppleSkin happens to call is a demo, not a port — the next jar would
 * need its own special case, and the third would need another.
 *
 * So this checks the engine, not the fixtures: nothing under tools/forgejs/ —
 * excluding its own test directory — may mention a specific mod. Test fixtures
 * may (they are data), and the launcher may list jars to display (also data).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ENGINE = path.join(ROOT, 'tools/forgejs');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const FORBIDDEN = ['appleskin', 'worldedit', 'journeymap', 'jei', 'optifine'];

function walk(dir, out) {
    out = out || [];
    fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'test' || entry.name === 'node_modules') return;
            walk(full, out);
        } else if (/\.js$/.test(entry.name)) {
            out.push(full);
        }
    });
    return out;
}

const sources = walk(ENGINE);
check('the engine has files to check', sources.length > 5, String(sources.length));

const offenders = [];
sources.forEach(file => {
    const text = fs.readFileSync(file, 'utf8').toLowerCase();
    FORBIDDEN.forEach(name => {
        if (text.indexOf(name) >= 0) offenders.push(path.relative(ROOT, file) + ' mentions ' + name);
    });
});

check('no engine file names a mod', offenders.length === 0, offenders.join('; '));

/* the rule is about behaviour, so also check the shape it would take */
const shim = fs.readFileSync(path.join(ENGINE, 'page', 'epilogue.js'), 'utf8').toLowerCase();
check('the in-client shim has no mod-specific branch',
    !/if\s*\(\s*mod\.?(id|name)\s*===/.test(shim) && !/switch\s*\(\s*mod/.test(shim));

/* and the rule has to be written down where the work happens */
const readme = fs.readFileSync(path.join(ENGINE, 'README.md'), 'utf8');
check('the rule is stated in the README', /port the api, not the callers/i.test(readme));
check('the README says the loader is generic', /any 1\.12\.2 mod/i.test(readme));

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nno mods by name: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('no mods by name: ' + pass + ' passed, 0 failed');
console.log('GENERIC LOADER OK');
