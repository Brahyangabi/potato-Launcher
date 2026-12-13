#!/usr/bin/env node
/**
 * Every forge module the page asks for is in the page's bundle.
 *
 * `window.ForgeJS.require('tools/forgejs/forge/ctm.js')` only works if the bundle was built with
 * that file as an entry point or reachable from one. When it is not, the require throws — and the
 * call site catches it, so the feature is simply never installed and nothing says why. That is how
 * connected textures shipped without ever running: the reader was written, tested, and not bundled.
 *
 * So: the page's own source is read, every `require('tools/…')` it makes is collected, and the
 * bundle is asked whether it carries each one.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'tools/forgejs/page');
const BUNDLE = path.join(PAGE, 'runtime.js');
const BUILDER = path.join(ROOT, 'tools/forgejs/tools/build-page-bundle.js');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const bundle = fs.readFileSync(BUNDLE, 'utf8');
const builder = fs.readFileSync(BUILDER, 'utf8');

/* the page's scripts, which are not in the bundle themselves */
const pageFiles = fs.readdirSync(PAGE)
    .filter(name => /\.js$/.test(name) && name !== 'runtime.js')
    .map(name => path.join(PAGE, name));

const wanted = new Set();
pageFiles.forEach(file => {
    const source = fs.readFileSync(file, 'utf8');
    const re = /ForgeJS\.require\(\s*'([^']+)'\s*\)/g;
    let match;
    while ((match = re.exec(source))) wanted.add(match[1]);
});

check('the page asks the bundle for modules at all', wanted.size > 0, String(wanted.size));

const missing = [...wanted].filter(id => !bundle.includes(JSON.stringify(id)) && !bundle.includes(id));
check('every module the page asks for is in the bundle', missing.length === 0, missing.join(', '));

/* the reader the connected-texture seam needs, by name, so the check is not a coincidence */
const ctm = 'tools/forgejs/forge/ctm.js';
check('the connected-texture reader the page asks for is one of them', wanted.has(ctm));
check('and the bundle carries it', bundle.includes(ctm));
check('with the naming rule the atlas seam depends on', bundle.includes('atlasNames'));

/* A module reachable only from a page file is never bundled: the builder's roots are the engine
 * modules, and the page files are not in the bundle themselves. The check above catches the
 * result — it is absent — and this one catches the cause for the module that was affected: the
 * reader has to be a root, because nothing else in the engine requires it. */
const entries = builder.slice(builder.indexOf('const ENTRIES = ['), builder.indexOf('];', builder.indexOf('const ENTRIES = [')));
check('the connected-texture reader is a root of the build', entries.includes("'" + ctm + "'"));

console.log('');
if (failures.length) {
    failures.forEach(label => console.log('  FAIL ' + label));
    console.log('\npage modules: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('page modules: ' + pass + ' passed, 0 failed');
console.log('PAGE MODULES OK');
