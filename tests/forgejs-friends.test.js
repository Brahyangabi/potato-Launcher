'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const boot = fs.readFileSync(path.join(__dirname, '../tools/forgejs/page/boot.js'), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
(async () => {
    const dom = new JSDOM('<body></body>', { url: 'https://launcher.example.org/', runScripts: 'outside-only' });
    const { window } = dom;
    const { document } = window;
    const heartbeats = [];
    const intervals = new Map();
    window.setInterval = (fn, ms) => intervals.set(ms, fn);
    let guestState = null, relayCode = 'ABC12';
    let joined, finishJoin, online = true, invites = [], savedWhitelist;
    const customAvatar = 'data:image/png;base64,AAAA';
    const inviteCalls = [];
    let crisp = null, crispBusy = false, crispOnline = false, checkpointBytes = null;
    const relayCalls = [];
    const checkpointUploads = [];
    const crispCalls = [];
    window.console.log = () => {};
    window.opener = { PotatoForgeFriends: { open: () => ({ read(beat, endpoint) {
        heartbeats.push([beat, endpoint]);
        return { ready: true, invites, friends: [
            { handle: 'alex', avatar: customAvatar, online, endpoint: 'wss://play.example.org/' },
            { handle: 'steve', online: false, endpoint: 'wss://play.example.org/' },
            { handle: 'local', online: true, endpoint: 'wss://127.0.0.1/' },
            { handle: 'private', online: true, endpoint: 'wss://play.example.org/?token=hidden' }
        ] };
    }, crisps(action, value) {
        crispCalls.push([action, value]);
        if (action === 'create') crisp = { id: 'crisp-fixture', owned: true, name: value, members: [] };
        if (action === 'add') crisp.members.push(value);
        if (action === 'remove') crisp.members = crisp.members.filter(handle => handle !== value);
        return { ready: true, crisps: crisp ? [crisp] : [] };
    }, async crispRelay(action, id, lease, endpoint, code) {
        relayCalls.push([action, id, lease, endpoint, code]);
        if (action === 'acquire') { crispBusy = true; return { lease: 'test-lease' }; }
        if (action === 'publish') { crispOnline = true; return { ok: true }; }
        if (action === 'release') { crispOnline = crispBusy = false; return { ok: true }; }
        if (action === 'unpublish') { crispOnline = false; return { ok: true }; }
        return { busy: crispBusy, checkpoint_bytes: checkpointBytes, endpoint: crispOnline ? 'wss://relay.example.org/' : null, code: crispOnline ? relayCode : null };
    }, async crispUpload(id, lease, archive) {
        checkpointUploads.push([id, lease, archive.size]);
        crispOnline = crispBusy = false;
        return { ok: true };
    }, invite(action, target, endpoint, code) {
        inviteCalls.push([action, target, endpoint, code]);
        if (action === 'send') return { sent: true };
        invites = [];
        return action === 'accept' ? { endpoint: 'wss://relay.example.org/', lan_code: 'ABC12' } : {};
    } }) } };
    window.forgejsClient = { canJoinFriend: () => true, friendServer: () => 'wss://my.example.org/', joinFriend(endpoint, code) { joined = code ? [endpoint, code] : endpoint; return new Promise(resolve => { finishJoin = resolve; }); } };
    Object.assign(window.forgejsClient, { readLANWhitelist: () => ({ enabled: false, names: [] }),
        writeLANWhitelist: (enabled, names) => { savedWhitelist = [enabled, Array.from(names)]; return true; } });
    window.eval(boot);
    window.forgejsUI.openOverlay('friends');
    await tick();
    assert.deepEqual(heartbeats[0], [true, null], 'server address not published before opt-in');
    assert.equal(document.querySelectorAll('.pot-friend-marker.online').length, 3);
    assert.equal(document.querySelectorAll('.pot-friend-marker:not(.online)').length, 1);
    assert.equal(document.querySelectorAll('.pot-friend-join').length, 1);
    document.querySelector('.pot-friend-share input').click();
    await tick();
    assert.deepEqual(heartbeats.at(-1), [true, 'wss://my.example.org/']);
    assert.match(document.querySelector('.pot-friend-share-status').textContent, /public server is shared/);
    online = false;
    document.querySelector('[aria-label="Join alex"]').click();
    await tick();
    assert.equal(joined, undefined, 'stale Join button does not start a connection');
    assert.match(document.querySelector('.pot-content [role=status]').textContent, /Could not join/);
    online = true;
    window.forgejsUI.openOverlay('friends');
    await tick();
    document.querySelector('[aria-label="Join alex"]').click();
    await tick();
    assert.equal(joined, 'wss://play.example.org/');
    assert.equal(window.forgejsUI.isOverlayOpen(), true, 'wait for the native handoff');
    finishJoin(false);
    await tick();
    assert.match(document.querySelector('.pot-content [role=status]').textContent, /Could not join/);
    document.querySelector('[aria-label="Join alex"]').click();
    await tick();
    finishJoin(true);
    await tick();
    assert.equal(window.forgejsUI.isOverlayOpen(), false);
    window.forgejsClient.friendLAN = () => ({ endpoint: 'wss://relay.example.org/', code: 'ABC12', hidden: true });
    window.forgejsUI.openOverlay('invite');
    await tick();
    assert.equal(document.querySelector('[aria-label="Invite alex"]').closest('.pot-friend-row').querySelector('img').getAttribute('src'), customAvatar);
    document.querySelector('[aria-label="Invite alex"]').click();
    await tick();
    assert.deepEqual(inviteCalls[0], ['send', 'alex', 'wss://relay.example.org/', 'ABC12']);
    assert.equal(heartbeats.at(-1)[1], 'wss://my.example.org/', 'hidden LAN code is not publicly advertised');
    invites = [{ id: 'test-invite', handle: 'alex' }];
    window.forgejsUI.openOverlay('friends');
    await tick();
    assert.match(document.querySelector('.pot-invite-toast').textContent, /alex invited you/);
    assert.equal(document.querySelector('.pot-invite-toast img').getAttribute('src'), customAvatar);
    document.querySelector('.pot-invite-toast button').click();
    await tick();
    assert.deepEqual(joined, ['wss://relay.example.org/', 'ABC12']);
    finishJoin(true);
    await tick();
    assert.equal(document.querySelector('.pot-invite-toast'), null);
    window.forgejsUI.openOverlay('whitelist');
    const form = document.querySelector('.pot-whitelist');
    const namesField = form.querySelector('textarea');
    assert.equal(document.activeElement, namesField);
    let gameKeys = 0;
    for (const type of ['keydown', 'keyup']) {
        window.addEventListener(type, event => { gameKeys++; event.preventDefault(); });
        const event = new window.KeyboardEvent(type, { key: 'A', code: 'KeyA', bubbles: true, cancelable: true });
        namesField.dispatchEvent(event);
        assert.equal(event.defaultPrevented, false);
    }
    namesField.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Shift', code: 'ShiftRight', bubbles: true }));
    assert.equal(gameKeys, 0);
    assert.equal(window.forgejsUI.isOverlayOpen(), true);
    form.querySelector('input').checked = true;
    form.querySelector('textarea').value = 'Alex, alex, Steve';
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    assert.deepEqual(savedWhitelist, [true, ['Alex', 'Steve']]);
    assert.equal(window.forgejsUI.isOverlayOpen(), false);
    window.forgejsUI.openOverlay('crisps');
    await tick();
    function submitCrisp(value) {
        const form = document.querySelector('form.pot-crisp-form');
        form.querySelector('input').value = value;
        form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    }
    submitCrisp('Hash Brown Hollow');
    await tick();
    assert.match(document.querySelector('.pot-crisp-card').textContent, /Hash Brown Hollow.*No world save yet/);
    submitCrisp('alex');
    await tick();
    document.querySelector('[aria-label="Remove alex"]').click();
    await tick();
    assert.equal(document.querySelector('[aria-label="Remove alex"]'), null);
    assert.deepEqual(crispCalls, [['list', undefined], ['create', 'Hash Brown Hollow'], ['add', 'alex'], ['remove', 'alex']]);
    function crispButton(label) {
        return Array.from(document.querySelectorAll('.pot-crisp-world button')).find(button => button.textContent === label);
    }
    crispButton('Reserve Host (manual)').click();
    await tick();
    crispButton('Publish LAN').click();
    await tick();
    assert.deepEqual(relayCalls.find(call => call[0] === 'publish'), ['publish', 'crisp-fixture', 'test-lease', 'wss://relay.example.org/', 'ABC12']);
    crispButton('Release Host').click();
    await tick();
    crispOnline = crispBusy = true; // Simulate a different member starting a session.
    checkpointBytes = 17825792;
    crispButton('Refresh').click();
    await tick();
    assert.match(document.querySelector('.pot-crisp-size').textContent, /17\.00 MiB \/ 20 MiB.*Near the upload limit/);
    window.forgejsClient.crispGuest = () => guestState;
    window.forgejsClient.crispReturnTitle = async () => { guestState = null; return true; };
    crispButton('Join').click();
    await tick();
    assert.deepEqual(joined, ['wss://relay.example.org/', 'ABC12']);
    finishJoin(true);
    await tick();
    assert.equal(window.forgejsUI.isOverlayOpen(), false);
    const observeGuest = intervals.get(250), pollHandoff = intervals.get(5000);
    const switchOverlay = () => document.querySelector('.pot-crisp-switch');
    guestState = 'ABC12'; observeGuest();
    assert.equal(switchOverlay(), null);
    guestState = 'disconnected'; observeGuest();
    assert.equal(switchOverlay().textContent, 'Switching hosts...');
    await pollHandoff(); // Old host is still saving.
    assert.equal(switchOverlay().textContent, 'Switching hosts...');
    relayCode = 'XYZ98';
    const switching = pollHandoff();
    await tick();
    assert.deepEqual(joined, ['wss://relay.example.org/', 'XYZ98']);
    finishJoin(true);
    await switching;
    assert.notEqual(switchOverlay(), null, 'connection started, but terrain is not loaded yet');
    guestState = 'XYZ98'; observeGuest();
    assert.equal(switchOverlay(), null);
    guestState = null;
    await pollHandoff();
    assert.equal(switchOverlay(), null, 'voluntarily leaving does not switch hosts');
    crispOnline = crispBusy = false;
    let openedCrisp;
    const client = window.forgejsClient;
    client.crispLaunchWorld = async (id, title, archive) => {
        openedCrisp = [id, title, archive];
        return { hosted: true };
    };
    client.crispLocalWorld = id => openedCrisp && openedCrisp[0] === id;
    client.crispSaveWorld = async () => new Uint8Array([1,2,3]).buffer;
    window.forgejsUI.openOverlay('crisps');
    await tick();
    crispButton('Play').click();
    await tick();
    assert.deepEqual(openedCrisp, ['crisp-fixture', 'Hash Brown Hollow', null]);
    assert.equal(window.forgejsUI.isOverlayOpen(), false);
    assert.equal(window.forgejsUI.leaveCrisp(), true);
    await tick();
    assert.deepEqual(checkpointUploads, [['crisp-fixture', 'test-lease', 3]]);
    assert.match(document.querySelector('.pot-crisp-save-notice').textContent, /Checkpoint saved/);
    dom.window.close();
    console.log('FORGEJS FRIENDS OK');
})().catch(error => { console.error(error); process.exitCode = 1; process.exit(); });
