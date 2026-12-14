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
    let joined, finishJoin, online = true, invites = [];
    const inviteCalls = [];
    window.console.log = () => {};
    window.opener = { PotatoForgeFriends: { open: () => ({ read(beat, endpoint) {
        heartbeats.push([beat, endpoint]);
        return { ready: true, invites, friends: [
            { handle: 'alex', online, endpoint: 'wss://play.example.org/' },
            { handle: 'steve', online: false, endpoint: 'wss://play.example.org/' },
            { handle: 'local', online: true, endpoint: 'wss://127.0.0.1/' },
            { handle: 'private', online: true, endpoint: 'wss://play.example.org/?token=hidden' }
        ] };
    }, invite(action, target, endpoint, code) {
        inviteCalls.push([action, target, endpoint, code]);
        if (action === 'send') return { sent: true };
        invites = [];
        return action === 'accept' ? { endpoint: 'wss://relay.example.org/', lan_code: 'ABC12' } : {};
    } }) } };
    window.forgejsClient = { canJoinFriend: () => true, friendServer: () => 'wss://my.example.org/', joinFriend(endpoint, code) { joined = code ? [endpoint, code] : endpoint; return new Promise(resolve => { finishJoin = resolve; }); } };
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
    document.querySelector('[aria-label="Invite alex"]').click();
    await tick();
    assert.deepEqual(inviteCalls[0], ['send', 'alex', 'wss://relay.example.org/', 'ABC12']);
    assert.equal(heartbeats.at(-1)[1], 'wss://my.example.org/', 'hidden LAN code is not publicly advertised');
    invites = [{ id: 'test-invite', handle: 'alex' }];
    window.forgejsUI.openOverlay('friends');
    await tick();
    assert.match(document.querySelector('.pot-invite-toast').textContent, /alex invited you/);
    document.querySelector('.pot-invite-toast button').click();
    await tick();
    assert.deepEqual(joined, ['wss://relay.example.org/', 'ABC12']);
    finishJoin(true);
    await tick();
    assert.equal(document.querySelector('.pot-invite-toast'), null);
    dom.window.close();
    console.log('FORGEJS FRIENDS OK');
})().catch(error => { console.error(error); process.exitCode = 1; process.exit(); });
