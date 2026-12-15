'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

async function test() {
    const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
    const { window } = dom;
    const tick = () => new Promise((resolve) => setImmediate(resolve));
    try {
        const calls = [], joins = [], wakes = [];
        let state = 'idle', active = null, realms = [];
        let confirmDelete = false;
        window.confirm = () => confirmDelete;
        window.fetch = async (url) => { wakes.push(url); };
        window.opener = { PotatoForgeFriends: { open: () => ({
            async realms(action, id, title, settings) {
                calls.push({ action, id, title, settings });
                if (action === 'create') realms.push({ id: 'a', name: title, saved: false, settings });
                if (action === 'edit') realms[0] = { ...realms[0], name: title, settings };
                if (action === 'play') { state = 'queued'; active = id; }
                if (action === 'delete') realms = realms.filter((realm) => realm.id !== id);
                if (action === 'stop') state = 'saving';
                return { realms, state, active };
            }
        }) } };
        window.forgejsClient = { canJoinFriend: () => true, joinFriend: async (url) => { joins.push(url); return true; } };
        window.eval(fs.readFileSync(path.join(__dirname, '../tools/forgejs/page/boot.js'), 'utf8'));
        const doc = window.document;
        const button = (label) => Array.from(doc.querySelectorAll('.pot-content button')).find((b) => b.textContent === label);
        window.forgejsUI.openOverlay('mods');
        assert.ok(doc.querySelector('[data-tab=crisps]'));
        doc.querySelector('[data-tab=realms]').click();
        await tick();
        const form = doc.querySelector('.pot-content form');
        const [title, seed] = form.querySelectorAll('input');
        title.value = 'World A'; seed.value = '123';
        form.dispatchEvent(new window.Event('submit', { cancelable: true }));
        await tick();
        assert.equal(calls.at(-1).settings.seed, '123');
        assert.equal(calls.at(-1).settings.keepInventory, false);
        button('Edit settings').click();
        assert.equal(seed.disabled, true);
        assert.equal(form.elements.structures.disabled, true);
        form.elements.keepInventory.checked = true;
        const whitelist = form.querySelector('textarea');
        whitelist.value = 'PilotOne, pilotone';
        form.dispatchEvent(new window.Event('submit', { cancelable: true }));
        assert.match(doc.querySelector('.pot-content [role=status]').textContent, /distinct Minecraft usernames/);
        assert.equal(calls.at(-1).action, 'create');
        whitelist.value = 'PilotOne, PilotTwo\nPilotThree';
        form.dispatchEvent(new window.Event('submit', { cancelable: true }));
        await tick();
        assert.equal(calls.at(-1).action, 'edit');
        assert.equal(calls.at(-1).id, 'a');
        assert.equal(calls.at(-1).settings.keepInventory, true);
        assert.deepEqual(Array.from(calls.at(-1).settings.whitelist), ['PilotOne', 'PilotTwo', 'PilotThree']);
        button('Edit settings').click();
        whitelist.value = '';
        form.dispatchEvent(new window.Event('submit', { cancelable: true }));
        await tick();
        assert.deepEqual(Array.from(calls.at(-1).settings.whitelist), []);
        assert.match(doc.querySelector('.pot-content').textContent, /Access: anyone with the server address/);
        button('Play').click();
        await tick();
        assert.deepEqual(wakes, ['https://potato-launcher.onrender.com/realms-wake']);
        assert.equal(button('Join'), undefined);
        assert.equal(button('Delete Realm'), undefined);
        state = 'ready';
        window.forgejsUI.openOverlay('realms'); await tick();
        button('Join').click(); await tick();
        assert.deepEqual(joins, ['wss://potato-launcher.onrender.com']);
        assert.equal(window.forgejsUI.isOverlayOpen(), false);
        window.forgejsUI.openOverlay('realms'); await tick();
        button('Save & Stop').click(); await tick();
        assert.equal(calls.at(-1).action, 'stop');
        assert.match(doc.querySelector('.pot-content [role=status]').textContent, /Saving the world/);
        state = 'idle'; active = null;
        window.forgejsUI.openOverlay('realms'); await tick();
        button('Delete Realm').click();
        assert.equal(calls.at(-1).action, 'list');
        confirmDelete = true;
        button('Delete Realm').click(); await tick();
        assert.equal(calls.at(-1).action, 'delete');
        assert.equal(button('Delete Realm'), undefined);
        assert.match(doc.querySelector('.pot-content [role=status]').textContent, /Realm deleted/);
    } finally { window.close(); }
}

test().then(() => console.log('Managed Realms menu passed'), (error) => {
    console.error(error);
    process.exitCode = 1;
});
