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

/* One file may name `optifine`, and only as an *asset format*: the sky folder a
 * resource pack puts its textures in (`assets/minecraft/optifine/sky/world0/...`).
 * That is a documented layout any pack author can write, the same kind of data as
 * `pack.mcmeta` — reading it does not make the loader know a mod, because no jar is
 * recognised by name and nothing branches on a modid. The checks below hold that
 * file to it: the word may appear only as the path being read, never compared.
 * If that is not true, the allowance is a hole and the main check says so. */
const FORMAT_READERS = new Set([
    'forge/customsky.js',
    /* the same module, bundled: page/runtime.js is built from it, so it cannot say
     * less than the file it was built from */
    'page/runtime.js'
]);

/* The client menu writes a sentence for each of its switches, and one of those sentences
 * says which mod's custom-sky implementation this one recreates. That is copy shown to the
 * player, the same kind of data as a pack's description — not a name the loader compares.
 * Held to the same rule as the format reader: the name may be written, never branched on. */
const COPY_WRITERS = new Set(['page/boot.js']);

/* The other name is a *folder*: connected textures live under mcpatcher/ctm or optifine/ctm,
 * and the page has to look in both. That is a path being read, the same allowance the sky
 * reader gets — and the check below holds it to that. */
const FOLDER_READERS = new Set(['page/forge.js']);

const offenders = [];
sources.forEach(file => {
    const relative = path.relative(ENGINE, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8').toLowerCase();
    FORBIDDEN.forEach(name => {
        if (text.indexOf(name) < 0) return;
        if (name === 'optifine' && (FORMAT_READERS.has(relative) || COPY_WRITERS.has(relative)
            || FOLDER_READERS.has(relative))) return;
        offenders.push(path.relative(ROOT, file) + ' mentions ' + name);
    });
});

check('no engine file names a mod', offenders.length === 0, offenders.join('; '));

/* and the allowance for a folder is for a folder: every occurrence has to be the folder pair */
for (const relative of FOLDER_READERS) {
    const reader = fs.readFileSync(path.join(ENGINE, relative), 'utf8');
    const hits = [...reader.matchAll(/optifine/gi)].map(match => match.index);
    check('the folder is named only where it is being looked in (' + relative + ')',
        hits.length > 0 && hits.every(at =>
            /mcpatcher\|optifine|mcpatcher\/ctm|optifine\\\/ctm/i.test(
                reader.slice(Math.max(0, at - 30), at + 30))),
        hits.length + ' mention(s)');
}

/* the allowance for copy is for a sentence, not for a branch */
const copyWriter = fs.readFileSync(path.join(ENGINE, 'page', 'boot.js'), 'utf8');
check('the menu copy only names it in a sentence, never compares it',
    !/['"]optifine['"]\s*[=!]==?/.test(copyWriter.toLowerCase())
    && !/test\(\s*\/optifine|optifine\s*===|===\s*['"]optifine/i.test(copyWriter.toLowerCase()));

/* the allowance is for a format, not for a mod: prove the reader cannot branch on one */
const formatReader = fs.readFileSync(path.join(ENGINE, 'forge', 'customsky.js'), 'utf8');
check('the sky reader compares no mod id or name',
    !/modid\s*[=!]==?/.test(formatReader) && !/\.name\s*[=!]==?\s*['"]/i.test(formatReader));
/* In prose the format may be called by its name; in *code* the name may only be the
 * folder being read. Strip the comments and hold it to that: a comparison, a lookup
 * table keyed by it, or a branch would survive the strip and fail here. */
const readerCode = formatReader
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .filter(line => !/^\s*\/\//.test(line))
    .join('\n');
check('in code the reader only ever spells it as a folder path',
    (readerCode.match(/optifine(?!\/)/gi) || []).length === 0,
    String((readerCode.match(/optifine/gi) || []).length) + ' code mentions');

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
