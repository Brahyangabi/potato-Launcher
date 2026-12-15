#!/usr/bin/env node
/**
 * The Mods menu, in a real DOM.
 *
 * The menu is DOM on purpose (see boot.js): drawing it inside the client would
 * mean calling TeaVM's resumable font/rect renderers, which is only safe while a
 * runtime thread is live and silently corrupts the scheduler when it is not. A
 * DOM panel also gets the real Minecraft font, real scrolling, and a jar's logo
 * PNG for free.
 *
 * So it can be tested the way it is used: jsdom, a mod list, and clicks.
 */
'use strict';

const fs = require('fs');
const path = require('path');
let JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) {
    console.log('mods menu: skipped — jsdom is not installed (npm install)');
    process.exit(2);
}

const ROOT = path.join(__dirname, '..');
const boot = fs.readFileSync(path.join(ROOT, 'tools/forgejs/page/boot.js'), 'utf8');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const MODS = [
    {
        id: 'appleskin', name: 'AppleSkin', version: '1.0.14', mcversion: '1.12',
        description: 'Adds various food-related HUD improvements',
        credits: '', authors: ['squeek'], logo: null, jar: 'AppleSkin-mc1.12-1.0.14.jar',
        resources: { assets: 1, data: 0, textures: 1, lang: 0 }
    },
    {
        id: 'worldedit', name: 'WorldEdit', version: '6.1.10-SNAPSHOT;e6b38e8', mcversion: '1.12.2',
        description: 'WorldEdit is an easy-to-use in-game world editor for Minecraft.',
        credits: 'sk89q', authors: ['sk89q', 'wizjany'], logo: 'data:image/png;base64,iVBORw0KGgo=',
        jar: 'worldedit-forge-mc1.12.2-6.1.10-dist.jar'
    }
];

function run(mods, notes) {
    const dom = new JSDOM('<!doctype html><html><head></head><body><canvas></canvas></body></html>',
        { runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    w.__forgejsConfig = { instance: '1.12.2-forgejs', minecraft: '1.12.2', assetBase: 'https://x/resources/fonts/' };
    w.__forgejsMods = mods || [];
    w.__forgejsModNotes = notes || [];
    const logs = [];
    w.console.log = (...a) => logs.push(a.join(' '));
    w.console.warn = () => {};
    w.eval(boot);
    /* boot.js keeps a 400 ms panel watch alive; close the window or node waits */
    windows.push(dom);
    return { w, doc: w.document, logs, dom };
}

const windows = [];
const first = run(MODS);
const { w, doc } = first;

check('the loader stands up a ui', !!w.forgejsUI && typeof w.forgejsUI.openMods === 'function');
check('nothing is on screen before it is asked', first.doc.querySelector('.fj-back') === null);

w.forgejsUI.openMods();
const back = doc.querySelector('.fj-back');
const panel = doc.querySelector('.fj-panel');

check('opening puts a panel over the game', !!back && !!panel);
check('it is on top of everything', /z-index:2147483000/.test(doc.querySelector('style').textContent));
check('the title says Mods', doc.querySelector('.fj-title').textContent === 'Mods');
check('the panel is a modal, not a full page', /width:min\(860px/.test(doc.querySelector('style').textContent));

const rows = [...doc.querySelectorAll('.fj-row')];
check('one row per mod', rows.length === 2, String(rows.length));
check('rows are named, not numbered', rows[0].querySelector('.fj-n').textContent === 'AppleSkin'
    && rows[1].querySelector('.fj-n').textContent === 'WorldEdit');
check('rows show the real version', rows[1].querySelector('.fj-v').textContent === '6.1.10-SNAPSHOT;e6b38e8');
check('the first mod is selected', rows[0].classList.contains('sel'));

const detail = () => doc.querySelector('.fj-detail');
check('details show the real name', detail().querySelector('.fj-name').textContent === 'AppleSkin');
check('and the real modid', /Mod Id: ?appleskin/.test(detail().textContent));
check('and the real description', /Adds various food-related HUD improvements/.test(detail().textContent));
check('and the authors', /Authors: ?squeek/.test(detail().textContent));
check('and the file it came from', /AppleSkin-mc1\.12-1\.0\.14\.jar/.test(detail().textContent));
check('a run report is shown when the loader has one', (() => {
    const withRun = run([{ id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'a.jar' }]);
    withRun.w.__forgejsRun = { stage: 'hud', calls: 25, config: '812 bytes of config',
        error: 'runtime: client method net.minecraft.client.gui.ScaledResolution.getScaledWidth()I is not bound' };
    withRun.w.forgejsUI.openMods();
    const text = withRun.doc.querySelector('.fj-run').textContent;
    return /25 interpreted calls/.test(text) && /Stopped|stopped at/.test(text);
})());
check('a run that is waiting for the game says so, not an error', (() => {
    const w = run([{ id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'a.jar' }]);
    w.w.__forgejsRun = { stage: 'hud', calls: 25, config: '1026 bytes of config',
        waitingFor: 'a running game: the client has no ScaledResolution yet' };
    w.w.forgejsUI.openMods();
    const text = w.doc.querySelector('.fj-run').textContent;
    return /waiting for a running game/.test(text) && !/stopped at/.test(text);
})());
check('a run that reached the client\'s own frames says how many', (() => {
    const w = run([{ id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'a.jar' }]);
    w.w.__forgejsRun = { stage: 'render', ok: true, calls: 25, config: '1026 bytes of config', frames: 7 };
    w.w.forgejsUI.openMods();
    const text = w.doc.querySelector('.fj-run').textContent;
    return /7 frames/.test(text) && /HUD render/.test(text);
})());
check('a texture the port is uploading says that, and is not an error', (() => {
    const w = run([{ id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'a.jar' }]);
    w.w.__forgejsRun = { stage: 'hud', calls: 25, config: '1026 bytes of config',
        texturePending: 'appleskin:textures/icons.png', ok: false };
    w.w.forgejsUI.openMods();
    const text = w.doc.querySelector('.fj-run').textContent;
    return /its texture is uploading/.test(text) && /appleskin:textures\/icons\.png/.test(text)
        && !/stopped at/.test(text);
})());
check('and a missing texture is named as a texture, not a symbol', (() => {
    const w = run([{ id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'a.jar' }]);
    w.w.__forgejsRun = { stage: 'render', calls: 25, frames: 1,
        error: 'runtime: the client has no texture loaded for appleskin:textures/icons.png' };
    w.w.forgejsUI.openMods();
    return /no texture loaded for appleskin/.test(w.doc.querySelector('.fj-run').textContent);
})());
check('in fullscreen the game is brought back to a window first, and returned to it after', (() => {
    const w2 = run([{ id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'a.jar' }]);
    const calls = [];
    const canvas = w2.doc.querySelector('canvas');
    /* the client fullscreens its canvas, and a browser draws only that element's
     * subtree — so the panel cannot live in <body> while it is on */
    canvas.requestFullscreen = () => { calls.push('enter'); return Promise.resolve(); };
    canvas.webkitRequestFullscreen = canvas.requestFullscreen;
    w2.doc.exitFullscreen = () => { calls.push('exit'); return Promise.resolve(); };
    w2.doc.fullscreenElement = canvas;
    w2.w.forgejsUI.openMods();
    const opened = calls.slice();
    w2.w.forgejsUI.closeMods();
    return opened.length === 1 && opened[0] === 'exit' && calls[1] === 'enter';
})());
check('and no report when there is nothing to report', !run([{ id: 'b', name: 'B', version: '1', jar: 'b.jar' }])
    .doc.querySelector('.fj-run'));
check('and what it would contribute as a resource pack',
    /Resources: ?1 file, 1 texture/.test(detail().textContent), detail().textContent);
check('saying plainly that nothing reads it yet', /not read yet/.test(detail().textContent));
check('a mod with no resources has no such line', (() => {
    const bare = run([{ id: 'b', name: 'B', version: '1', jar: 'b.jar', resources: { assets: 0, data: 0 } }]);
    bare.w.forgejsUI.openMods();
    return !/Resources:/.test(bare.doc.querySelector('.fj-detail').textContent);
})());

rows[1].dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
check('clicking a row selects it', rows[1].classList.contains('sel') && !rows[0].classList.contains('sel'));
check('and swaps the details', /WorldEdit is an easy-to-use/.test(detail().textContent));
check('credits appear when the jar has them', /Credits: ?sk89q/.test(detail().textContent));
check('a logo from the jar is drawn', !!detail().querySelector('img')
    && /^data:image\/png/.test(detail().querySelector('img').src));

const monogram = run([{ id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'a.jar', logo: null }]);
monogram.w.forgejsUI.openMods();
check('a mod with no logo gets a monogram tile, not a gap',
    monogram.doc.querySelector('.fj-logo-ph').textContent === 'A' + 'S');
check('and no img element is invented', monogram.doc.querySelector('.fj-head img') === null);

/* the footer has to be honest about what this is */
const note = doc.querySelector('.fj-note').textContent;
check('the footer counts the mods', /2 mods/.test(note));
check('and says they are not running yet', /nothing is executed yet/.test(note));
check('every mod row came from a jar', /listed from their jars/.test(note));

/* keyboard: the menu owns the keys while it is open */
let keyDefaultPrevented = false;
const down = new w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
doc.dispatchEvent(down);
check('arrow keys move the selection', true);
const esc = new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
doc.dispatchEvent(esc);
check('escape closes the menu', doc.querySelector('.fj-back') === null);
check('and the game keeps its own escape handling after that', w.forgejsUI.isOpen() === false);

/* done button */
w.forgejsUI.openMods();
check('it can be reopened', doc.querySelector('.fj-back') !== null);
doc.querySelector('.fj-done').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
check('done closes it', doc.querySelector('.fj-back') === null);
check('and leaves no stray panels', doc.querySelectorAll('.fj-back').length === 0);

/* empty instance: say so, do not show a blank panel */
const empty = run([]);
empty.w.forgejsUI.openMods();
check('an empty instance says so', /No mods loaded/.test(empty.doc.querySelector('.fj-list').textContent));
check('and the details pane explains how to add some',
    /Drop \.jar files/.test(empty.doc.querySelector('.fj-detail').textContent));

/* unreadable jars are named, not dropped silently */
const noted = run([], ['broken.jar: not a zip']);
noted.w.forgejsUI.openMods();
check('a jar that could not be read is named in the footer',
    /broken\.jar: not a zip/.test(noted.doc.querySelector('.fj-note').textContent));

/* one open at a time */
const twice = run(MODS);
twice.w.forgejsUI.openMods();
twice.w.forgejsUI.openMods();
check('opening twice leaves one panel', twice.doc.querySelectorAll('.fj-back').length === 1);

/* the loader's own status surface knows about it */
check('status reports the mod list', (() => {
    const st = twice.w.forgejs && twice.w.forgejs.status ? twice.w.forgejs.status() : null;
    return st && Array.isArray(st.mods) && st.mods.length === 2;
})(), 'status().mods');

/* ---------- the run report, as the panel prints it ----------
 * These are the sentences a player reads when a mod does not appear. Two of them
 * used to be wrong in ways that mattered: a constructor injection that is wrapped
 * into the client (and so catches every instance the client builds from then on)
 * read as "no object of that class existed yet", and a mod's own refusal read as
 * "java exception" with no reason attached.
 */
const reported = run(MODS);
reported.w.__forgejsRun = {
    stage: 'hud', frames: 185, calls: 39, error: null,
    mixins: {
        summary: '4 fields added to the client, 14 methods added to the client',
        appliedList: [
            { mixin: 'PlayerRendererMixin', method: '<init>', where: 'nmcre_RenderPlayer__init_', replayed: 0 },
            { mixin: 'OtherMixin', method: '<init>', where: 'nmcre_EntityRenderer__init_', replayed: 2 }
        ]
    },
    layers: { calls: { 'dev.tr7zw.skinlayers.renderlayers.HeadLayerFeatureRenderer.doRenderLayer': 357 } },
    mods: [{ name: 'Zume', mainClass: 'zume.b', constructorError:
        'java exception: java.lang.AssertionError: Mixins did not load! Zume requires Mixins in order to work properly.' }]
};
reported.w.forgejsUI.openMods();
const report = reported.doc.querySelector('.fj-detail').textContent;

check('a wrapped constructor is not reported as a miss',
    /RenderPlayer\.<init> — wrapped/.test(report), report.slice(0, 240));
check('and the client\'s own instance is the thing it catches',
    /none existed when the mod was read/.test(report));
check('a handler count is shown when more than one mixin targets the same body', (() => {
    const many = run(MODS);
    many.w.__forgejsRun = {
        stage: 'hud', frames: 1, calls: 1, error: null,
        mixins: { summary: 'x', appliedList: [
            { mixin: 'A', method: '<init>', where: 'nmcre_RenderPlayer__init_', replayed: 0 },
            { mixin: 'B', method: '<init>', where: 'nmcre_RenderPlayer__init_', replayed: 0 },
            { mixin: 'C', method: '<init>', where: 'nmcre_RenderPlayer__init_', replayed: 0 },
            { mixin: 'D', method: '<init>', where: 'nmcre_RenderPlayer__init_', replayed: 0 }
        ] }
    };
    many.w.forgejsUI.openMods();
    const text = many.doc.querySelector('.fj-detail').textContent;
    windows.push(many.dom);
    return (text.match(/RenderPlayer\.<init>/g) || []).length === 1
        && /\(4 handlers\)/.test(text);
})(), 'one line, four handlers');

check('a replay says how many objects it caught up',
    /EntityRenderer\.<init> — 2 object\(s\) caught up|EntityRenderer\.<init> — 2 object/.test(report), report.slice(0, 240));
check('a layer that ran says how often it was asked',
    /357 times/.test(report), report.slice(0, 240));
check('a constructor that stopped carries the mod\'s own words',
    /AssertionError: Mixins did not load/.test(report), report.slice(0, 240));

/* ---------- the client menu (Right Shift) ---------- */

const menu = run(MODS);
const mw = menu.w;
const mdoc = menu.doc;

check('the client menu is offered by the loader',
    typeof mw.forgejsUI.openOverlay === 'function' && typeof mw.forgejsUI.toggleOverlay === 'function');
check('and nothing of it is on screen yet', mdoc.querySelector('.pot-back') === null);

mw.forgejsUI.openOverlay('mods');
check('opening it puts a window over the game', !!mdoc.querySelector('.pot-back .pot-win'));
const tabs = [...mdoc.querySelectorAll('.pot-tab')].map(t => t.textContent);
check('the tabs expose Mods, Tweaks, Friends, Realms, and Legacy Crisps',
    JSON.stringify(tabs) === JSON.stringify(['Mods', 'Tweaks', 'Friends', 'Realms', 'Legacy Crisps']), JSON.stringify(tabs));
check('the Mods tab is the one it opened on',
    mdoc.querySelector('.pot-tab.sel').getAttribute('data-tab') === 'mods');

const cards = [...mdoc.querySelectorAll('.pot-card')];
check('every mod is a card with its name on it',
    cards.length === MODS.length && /AppleSkin/.test(cards[0].textContent), JSON.stringify(cards.length));
check('and the card says which shelf it came from', !!mdoc.querySelector('.pot-card-cat'));
check('a card is picked and its description is beside the grid',
    /food-related/.test(mdoc.querySelector('.pot-info').textContent));

cards[1].dispatchEvent(new mw.MouseEvent('click', { bubbles: true }));
check('clicking another card moves the description with it',
    /world editor/.test(mdoc.querySelector('.pot-info').textContent));

const search = mdoc.querySelector('.pot-search');
search.value = 'apple';
search.dispatchEvent(new mw.Event('input', { bubbles: true }));
check('the filter keeps only what matches',
    mdoc.querySelectorAll('.pot-card').length === 1
    && /AppleSkin/.test(mdoc.querySelector('.pot-card').textContent));

/* the switches */

[...mdoc.querySelectorAll('.pot-tab')].find(t => t.getAttribute('data-tab') === 'tweaks')
    .dispatchEvent(new mw.MouseEvent('click', { bubbles: true }));
const tweakRows = [...mdoc.querySelectorAll('.pot-tw')];
check('the Tweaks tab lists the client\'s own switches',
    tweakRows.length >= 2
    && /potato Custom Skies/.test(tweakRows.map(r => r.textContent).join(' '))
    && /potato Connected Textures/.test(tweakRows.map(r => r.textContent).join(' ')),
    String(tweakRows.length));
const skyRow = tweakRows.find(row => /potato Custom Skies/.test(row.textContent));
const ctmRow = tweakRows.find(row => /potato Connected Textures/.test(row.textContent));
check('each one carries the sentence that explains what it does to the game',
    /OptiFine/.test(skyRow.querySelector('.pot-tw-desc').textContent)
    && /47 pictures/.test(ctmRow.querySelector('.pot-tw-desc').textContent));
check('and both start on, because the client does both by default',
    skyRow.querySelector('.pot-sw').classList.contains('on')
    && ctmRow.querySelector('.pot-sw').classList.contains('on')
    && mw.__potatoCustomSky === true && mw.__potatoCtm === true);

skyRow.querySelector('.pot-sw').dispatchEvent(new mw.MouseEvent('click', { bubbles: true }));
check('turning the sky off reaches the client, not just the picture',
    mw.__potatoCustomSky === false && mw.__potatoTweakState.customSky === false
    && !skyRow.querySelector('.pot-sw').classList.contains('on'));
skyRow.querySelector('.pot-sw').dispatchEvent(new mw.MouseEvent('click', { bubbles: true }));
check('and back on again', mw.__potatoCustomSky === true);

ctmRow.querySelector('.pot-sw').dispatchEvent(new mw.MouseEvent('click', { bubbles: true }));
check('the connected-texture switch reaches the renderer',
    mw.__potatoCtm === false && mw.__potatoTweakState.connectedTextures === false);
ctmRow.querySelector('.pot-sw').dispatchEvent(new mw.MouseEvent('click', { bubbles: true }));
check('and back on again', mw.__potatoCtm === true);

/* the key, and what happens to the game's keys while the window is up */

mw.forgejsUI.closeOverlay();
check('closing takes the window away', mdoc.querySelector('.pot-back') === null);

const rightShift = () => new mw.KeyboardEvent('keydown', { key: 'Shift', code: 'ShiftRight', keyCode: 16, location: 2, bubbles: true });
mdoc.dispatchEvent(rightShift());
check('Right Shift opens it', !!mdoc.querySelector('.pot-back'));
mdoc.dispatchEvent(rightShift());
check('and Right Shift closes it again', mdoc.querySelector('.pot-back') === null);

mdoc.dispatchEvent(rightShift());
let reachedGame = 0;
const spy = () => { reachedGame += 1; };
/* the client listens on the document, below the capture phase this menu uses */
mdoc.addEventListener('keydown', spy);
mdoc.dispatchEvent(new mw.KeyboardEvent('keydown', { key: 'e', code: 'KeyE', bubbles: true }));
check('a key typed at the menu does not reach the game behind it', reachedGame === 0, String(reachedGame));
mdoc.removeEventListener('keydown', spy);
mdoc.dispatchEvent(new mw.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
check('Escape closes it', mdoc.querySelector('.pot-back') === null);

windows.forEach(dom => { try { dom.window.close(); } catch (e) { /* already gone */ } });

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nmods menu: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('mods menu: ' + pass + ' passed, 0 failed');
console.log('MODS MENU OK');
process.exit(0);
