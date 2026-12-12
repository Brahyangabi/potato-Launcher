/* The launcher's own "Add jar": a button, a picker, and a list that says where each
 * jar came from.
 *
 * What must be true, and is checked here against the real panel code, the real jar
 * reader and a real (fake) IndexedDB:
 *   * a jar added from the UI is stored and then *listed*, so the thing the user
 *     clicked is visible;
 *   * a jar the repository publishes is listed without being fetched, and a Fabric
 *     build product in the same repository is listed with the reason it is not
 *     offered instead of vanishing;
 *   * removing a jar really removes it;
 *   * a file that is not a jar is refused by name.
 * Anything less is a button that looks like it worked.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
require('fake-indexeddb/auto');

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const dom = new JSDOM(`<!doctype html><html><body>
  <section class="instance-mods" id="instance-mods" hidden>
    <span id="instance-mods-count"></span>
    <ul id="instance-jar-list"></ul>
    <p id="instance-jar-note" hidden></p>
    <input id="instance-jar-input" type="file" multiple>
  </section>
</body></html>`, { runScripts: 'outside-only', url: 'https://example.invalid/index.html' });

const win = dom.window;
win.indexedDB = indexedDB;
win.document.defaultView.indexedDB = indexedDB;
win.eval(fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'), 'utf8'));
win.eval(fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-store.js'), 'utf8'));
/* the launcher's jar-list reader, which script.js owns: the panel only needs the
 * one function, so the test hands it over the same shape script.js gives it */
win.eval(`
  function repoJarRows() {
    return Promise.resolve({ rows: [
      { name: 'AppleSkin-mc1.12-1.0.14.jar', path: 'AppleSkin-mc1.12-1.0.14.jar', size: 33683, forge: true, note: null },
      { name: 'fabric-api-0.161.0+26.2.jar', path: 'fabric-api-0.161.0+26.2.jar', size: 2566123, forge: false,
        note: 'no mcmod.info - not a Forge 1.12.2 mod' }
    ], note: null });
  }
  function showToast() {}
`);
win.eval(fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-panel.js'), 'utf8'));

const panel = win.ForgeJsJars;
const rowsInPage = () => [...win.document.querySelectorAll('#instance-jar-list li')]
    .map(li => ({
        name: li.querySelector('.instance-jar-name').textContent,
        meta: li.querySelector('.instance-jar-meta').textContent,
        user: li.classList.contains('is-user'),
        canRemove: !!li.querySelector('.instance-jar-remove')
    }));

const jarBytes = new Uint8Array(fs.readFileSync(JAR));

(async () => {
    check('the panel is exported to the page', !!panel && typeof panel.addFiles === 'function');

    await win.ForgeJarStore.clear();
    await panel.show(true);
    check('the panel is shown for an instance that takes jars',
        win.document.getElementById('instance-mods').hidden === false);
    let rows = rowsInPage();
    check('the repository jars are listed before anything is added', rows.length === 2, JSON.stringify(rows));
    check('a Forge jar in the repository is listed by name',
        rows[0].name === 'AppleSkin-mc1.12-1.0.14.jar' && !rows[0].user, JSON.stringify(rows[0]));
    check('the Fabric build product is listed too, with the reason',
        rows[1].name === 'fabric-api-0.161.0+26.2.jar' && /not a Forge 1\.12\.2 mod/.test(rows[1].meta),
        JSON.stringify(rows[1]));
    check('a repository jar carries no Remove button', rows.every(r => !r.canRemove), JSON.stringify(rows));

    /* the file the user picks, in the shape the picker hands it over */
    const picked = {
        name: 'AppleSkin-mc1.12-1.0.14-copy.jar',
        arrayBuffer: async () => jarBytes.slice().buffer
    };
    const added = await panel.addFiles([picked]);
    check('a jar picked in the panel is stored', added.length === 1 && added[0].name === picked.name,
        JSON.stringify(added));
    check('and the reader named the mod inside it',
        added[0].mods.length === 1 && /AppleSkin/.test(added[0].mods[0].name), JSON.stringify(added[0].mods));

    rows = rowsInPage();
    check('and it appears in the list as an added jar',
        rows.some(r => r.name === picked.name && r.user), JSON.stringify(rows));
    const addedRow = rows.find(r => r.name === picked.name);
    check('the row says what is inside it', /AppleSkin/.test(addedRow.meta), addedRow.meta);
    check('an added jar can be removed from the page', addedRow.canRemove);
    check('the count says how many jars are listed',
        win.document.getElementById('instance-mods-count').textContent === '3',
        win.document.getElementById('instance-mods-count').textContent);
    const note = win.document.getElementById('instance-jar-note');
    check('the page says the jar was added, by name', !note.hidden && note.textContent.indexOf(picked.name) >= 0,
        note.textContent);

    /* what a launch carries: the stored bytes, which is what makes the list real */
    const stored = await win.ForgeJarStore.get(picked.name);
    check('the stored jar keeps the bytes a launch would carry',
        stored && stored.size === jarBytes.length, stored && stored.size);

    /* something that is not a jar */
    const wrong = await panel.addFiles([{ name: 'notes.txt', arrayBuffer: async () => new ArrayBuffer(4) }]);
    check('a file that is not a jar is refused by name', wrong.length === 0, JSON.stringify(wrong));
    check('and the refusal names the file', /notes\.txt/.test(note.textContent), note.textContent);

    await panel.remove(picked.name);
    rows = rowsInPage();
    check('removing an added jar takes it out of the list',
        !rows.some(r => r.name === picked.name) && rows.length === 2, JSON.stringify(rows));
    check('and the store no longer has it', (await win.ForgeJarStore.get(picked.name)) === null);

    await panel.show(false);
    check('the panel hides for an instance that cannot take jars',
        win.document.getElementById('instance-mods').hidden === true);

    if (failures.length) {
        failures.forEach(f => console.log('  FAIL ' + f));
        console.log('\njar panel: ' + pass + ' passed, ' + failures.length + ' failed');
        process.exit(1);
    }
    console.log('jar panel: ' + pass + ' passed, 0 failed');
})().catch(error => {
    console.log('jar panel: crashed — ' + (error && error.stack || error));
    process.exit(1);
});
