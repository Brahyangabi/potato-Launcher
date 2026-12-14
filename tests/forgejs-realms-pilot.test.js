'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

async function test() {
    const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
    const { window } = dom;
    try {
        window.eval(fs.readFileSync(path.join(__dirname, '../tools/forgejs/page/boot.js'), 'utf8'));
        const doc = window.document;
        const calls = [];
        let title = false;
        window.forgejsClient = { canJoinFriend: () => title, joinFriend: (...args) => { calls.push(args); return Promise.resolve(true); } };
        window.forgejsUI.openOverlay('mods');
        assert.ok(doc.querySelector('[data-tab=crisps]'));
        doc.querySelector('[data-tab=realms]').click();
        assert.match(doc.querySelector('.pot-content').textContent, /does not wake a specific world/);
        const address = doc.querySelector('.pot-realms-card input');
        assert.equal(address.value, 'potato-launcher.onrender.com');
        const submit = () => address.form.dispatchEvent(new window.Event('submit', { cancelable: true }));
        address.value = 'wss://test.onrender.com/?secret=do-not-accept';
        submit();
        assert.match(doc.querySelector('form [role=status]').textContent, /no path or port/);
        address.value = 'potato-launcher.onrender.com';
        submit();
        assert.match(doc.querySelector('form [role=status]').textContent, /title screen/);
        assert.equal(calls.length, 0);

        const [profile, world, difficulty, mode] = doc.querySelectorAll('.pot-realms-card select');
        const seed = doc.querySelector('section.pot-realms-card input');
        const settings = doc.querySelector('textarea');
        function set(field, value, event = 'change') {
            field.value = value;
            field.dispatchEvent(new window.Event(event));
        }
        set(seed, '-123', 'input');
        set(world, 'flat'); set(difficulty, 'hard'); set(mode, 'creative');
        assert.equal(settings.value, 'REALMS_SLOT_WORLD=world-a\nREALMS_SEED=-123\nREALMS_WORLD_TYPE=flat\nREALMS_DIFFICULTY=hard\nREALMS_GAME_MODE=creative');
        set(profile, 'world-b');
        assert.match(settings.value, /^REALMS_SLOT_WORLD=world-b\nREALMS_SEED=\nREALMS_WORLD_TYPE=default/);
        set(seed, 'x=invalid', 'input');
        assert.equal(settings.value, '');
        assert.ok(doc.querySelector('section.pot-realms-card button').disabled);
        set(profile, 'world-a');
        assert.equal(seed.value, '-123');
        title = true;
        submit(); submit();
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(calls, [['wss://potato-launcher.onrender.com/', null]]);
        assert.equal(window.forgejsUI.isOverlayOpen(), false);
    } finally {
        window.close();
    }
}

test().then(() => console.log('Realms pilot menu passed'), (error) => {
    console.error(error);
    process.exitCode = 1;
});
