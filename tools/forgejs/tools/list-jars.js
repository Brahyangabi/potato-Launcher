/* Writes the list of jars the launcher offers.
 *
 * A page cannot list a directory, and a jar the user drops into the repository is
 * invisible to a browser that only knows the paths in its own source. So the list
 * is written where the files are: this script scans the repository for `*.jar`
 * files and prints `tools/forgejs/jars.json`, and the deploy runs it again so the
 * published manifest always matches the published jars.
 *
 * Usage: node tools/forgejs/tools/list-jars.js [--out <path>]
 */
const fs = require('fs');
const path = require('path');

/* the jar reader the launcher uses: the same code decides here what it will decide
 * in the page, so the manifest cannot claim a jar is readable when it is not */
require('../jar-meta.js');
const ForgeJarMeta = globalThis.ForgeJarMeta;

const ROOT = path.resolve(__dirname, '..', '..', '..');
/* the roots a mod jar lives in: the repository root, and the folder kept for jars
 * that ship with the port itself */
const SEARCH = ['.', 'tools/forgejs/mods'];
/* not mods: the Fabric build products are made by a workflow from the recipe in
 * tools/eagler-modloader, and they are already listed where that build wants them */
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'build', 'dist', '_site', 'game']);

function jarsUnder(dir, prefix = '') {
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
            continue;                 /* jars live in the roots above, not nested */
        }
        if (!/\.jar$/i.test(entry.name)) continue;
        const file = path.join(ROOT, dir, entry.name);
        let size = 0;
        let forge = false;
        let note = null;
        try {
            const bytes = new Uint8Array(fs.readFileSync(file));
            size = bytes.length;
            /* a 1.12.2 Forge mod carries mcmod.info; the Fabric build products in
             * this repository are for the other pipeline and have none */
            const names = ForgeJarMeta.directory(bytes).map(r => String(r.name).toLowerCase());
            forge = names.some(n => n === 'mcmod.info' || n.endsWith('/mcmod.info'));
            if (!forge) note = 'no mcmod.info - not a Forge 1.12.2 mod';
        } catch (e) {
            note = 'could not be read: ' + (e && e.message ? e.message : e);
        }
        rows.push({ name: entry.name, path: rel, size, forge, note });
    }
    return rows;
}

function build() {
    const jars = [];
    const seen = new Set();
    for (const dir of SEARCH) {
        for (const row of jarsUnder(dir, dir === '.' ? '' : dir)) {
            if (seen.has(row.path)) continue;
            seen.add(row.path);
            jars.push(row);
        }
    }
    /* de-duplicated by file name: two jars of the same name cannot both be launched
     * from one page, and the launcher keys them by name */
    const byName = new Map();
    for (const row of jars) if (!byName.has(row.name)) byName.set(row.name, row);
    return { jars: [...byName.values()] };
}

if (require.main === module) {
    const at = process.argv.indexOf('--out');
    const out = at > 0 && process.argv[at + 1]
        ? path.resolve(process.cwd(), process.argv[at + 1])
        : path.join(ROOT, 'tools', 'forgejs', 'jars.json');
    const doc = build();
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
    console.log('wrote ' + path.relative(process.cwd(), out) + ': ' + doc.jars.length + ' jar(s)');
    doc.jars.forEach(row => console.log('  ' + row.path + ' (' + Math.round(row.size / 1024) + ' KB)'));
}

module.exports = { build, ROOT, SEARCH };
