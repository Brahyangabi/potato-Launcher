#!/usr/bin/env node
/* Writes the packs the repository publishes, the same way `list-jars.js` writes the jars.
 *
 * A page cannot list a directory. A zip dropped in this repository is therefore invisible to the
 * client unless something names it, and a texture pack that was uploaded and then never offered is
 * exactly the kind of silence this manifest exists to end. The deploy runs this again, so the
 * published list always matches the published files.
 *
 * Usage: node tools/forgejs/tools/list-packs.js [--out <path>]
 */
'use strict';

const fs = require('fs');
const path = require('path');

const zip = require(path.join(__dirname, '..', '..', 'mod2efi', 'lib', 'zip.js'));

const ROOT = path.resolve(__dirname, '..', '..', '..');

/** The connected-texture rule files a zip carries, read from its own table of contents. */
function ctmRules(file) {
    if (!file) return [];
    let listing;
    try { listing = zip.entries(fs.readFileSync(file)); } catch (e) { return []; }
    return listing
        .map(entry => entry.name)
        .filter(name => /\.properties$/i.test(name) && /(mcpatcher|optifine)\/ctm\//i.test(name));
}
/* a pack lives at the top of the repository, or in the folder kept for packs that ship with the
 * port — the same two roots the jar manifest reads */
const SEARCH = ['.', 'tools/forgejs/packs'];
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'build', 'dist', '_site', 'game']);

function packsUnder(dir, prefix = '') {
    const rows = [];
    let entries;
    try {
        entries = fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true });
    } catch (e) {
        return rows;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.name.startsWith('.')) continue;
        const rel = prefix ? prefix + '/' + entry.name : entry.name;
        if (entry.isDirectory()) {
            if (SKIP_DIRS.has(entry.name)) continue;
            continue;                 /* packs live in the roots above, not nested */
        }
        if (!/\.zip$/i.test(entry.name)) continue;
        let size = 0;
        let file = null;
        try {
            file = path.join(ROOT, rel);
            size = fs.statSync(file).size;
        } catch (e) { size = 0; }
        /* only a pack that actually carries connected-texture rules is published: the client
         * fetches every row, and a 13 MB zip that has nothing to say is not worth a download */
        const rules = ctmRules(file);
        if (!rules.length) continue;
        rows.push({ name: entry.name, path: rel, size, rules });
    }
    return rows;
}

function build() {
    const packs = [];
    const seen = new Set();
    for (const dir of SEARCH) {
        for (const row of packsUnder(dir, dir === '.' ? '' : dir)) {
            if (seen.has(row.path)) continue;
            seen.add(row.path);
            packs.push(row);
        }
    }
    /* de-duplicated by file name: the client keys a pack by its name */
    const byName = new Map();
    for (const row of packs) if (!byName.has(row.name)) byName.set(row.name, row);
    return { packs: [...byName.values()] };
}

if (require.main === module) {
    const at = process.argv.indexOf('--out');
    const out = at > 0 && process.argv[at + 1]
        ? path.resolve(process.cwd(), process.argv[at + 1])
        : path.join(ROOT, 'tools', 'forgejs', 'packs.json');
    const doc = build();
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
    console.log('wrote ' + path.relative(process.cwd(), out) + ': ' + doc.packs.length + ' pack(s)');
    doc.packs.forEach(row => console.log('  ' + row.path + ' (' + Math.round(row.size / 1024) + ' KB)'));
}

module.exports = { build, ROOT, SEARCH };
