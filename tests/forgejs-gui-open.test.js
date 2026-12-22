#!/usr/bin/env node
/**
 * The generic GUI-open stack, end to end on its own: a mod registers an
 * IGuiHandler, its code calls player.openGui(...), the server half opens the
 * container and ships the OpenGui payload, and the FML channel carries the
 * client half back to the screen. This is the path every GUI mod takes; before
 * it existed, registerGuiHandler and EntityPlayer.openGui did not resolve at
 * all and such a mod loaded cleanly and then never opened anything.
 *
 * What is checked here is the contract a jar's bytecode relies on — the
 * descriptor Forge compiled against, the window-id handoff, the null-handler
 * and unknown-mod shapes — not the internals of the dispatch that finds it.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { encodeFml, decodeFml } = require('../tools/forgejs/forge/runtime-network');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const OPEN_GUI_DESC = '(Ljava/lang/Object;ILnet/minecraft/world/World;III)V';
const containers = new Map();
const sent = [];
const makeRuntime = () => {
    const runtime = createRuntime({
        loadedMods: [],
        sendOpenGui: (player, bytes) => sent.push({ player, bytes })
    });
    runtime.registry.resolveContainer = mod =>
        typeof mod === 'string' ? containers.get(mod) ?? null : null;
    return runtime;
};

const handler = {
    getServerGuiElement: (id) => id === 7 ? { $windowId: 0, $listeners: [], addListener(p) { this.$listeners.push(p); } } : null,
    getClientGuiElement: (id) => id === 7 ? { $screenFor: id } : null
};
containers.set('guitest', { modid: 'guitest' });

const runtime = makeRuntime();
runtime.registry.registerGuiHandler({ modid: 'guitest' }, handler);

check('registerGuiHandler answers both sides through getRemote/getLocalGuiContainer',
    runtime.registry.getRemoteGuiContainer('guitest', {}, 7, {}, 0, 0, 0) !== null &&
    runtime.registry.getLocalGuiContainer({ modid: 'guitest' }, {}, 7, {}, 0, 0, 0) !== null);
check('a gui id the handler does not know comes back null (Forge null-handler shape)',
    runtime.registry.getRemoteGuiContainer('guitest', {}, 99, {}, 0, 0, 0) === null);
check('registering with no container behind it is Forge\'s construction-phase rejection',
    (() => { try { runtime.registry.registerGuiHandler({}, handler); return false; }
      catch (error) { return /mod construction/.test(String(error.message)); } })());

const openGui = (rt, receiver, mod, id, world, x, y, z) => rt.invoke({
    kind: 'invokevirtual', owner: 'net.minecraft.entity.player.EntityPlayer',
    name: 'openGui', desc: OPEN_GUI_DESC, receiver, args: [mod, id, world, x, y, z]
});

/* ---- the server half ---- */
const world = { $isRemote: 0 };
const player = {
    $currentWindowId: -1,
    $connection0: { tag: 'conn' },
    $getNextWindowId() { this.$currentWindowId = (this.$currentWindowId % 100 | 0) + 1 | 0; },
    closeContainer() { this.closed = (this.closed | 0) + 1; }
};
openGui(runtime, player, { modid: 'guitest' }, 7, world, 4, 5, 6);

check('server openGui ships exactly one OpenGui payload', sent.length === 1,
    'sent=' + sent.length);
const message = sent.length === 1 ? decodeFml(sent[0].bytes, null) : null;
check('the payload decodes as OpenGui with the mod id, gui id and coords',
    message && message.kind === 'openGui' && message.modId === 'guitest' &&
    message.modGuiId === 7 && message.x === 4 && message.y === 5 && message.z === 6 &&
    message.windowId === player.$currentWindowId,
    JSON.stringify(message));
check('getNextWindowId and closeContainer both ran, as FMLNetworkHandler orders them',
    player.$currentWindowId === 0 && player.closed === 1,
    'windowId=' + player.$currentWindowId + ' closed=' + player.closed);
check('the server container is open, carries that window id and has the player as listener',
    player.$openContainer && player.$openContainer.$windowId === player.$currentWindowId &&
    player.$openContainer.$listeners.includes(player));
check('the OpenGui payload is addressed to the player\'s connection',
    sent[0] && sent[0].player === player);

/* ---- shapes that must not open anything ---- */
sent.length = 0;
const ghost = { $currentWindowId: -1, $getNextWindowId() {}, closeContainer() {} };
openGui(runtime, ghost, { modid: 'ghost' }, 1, world, 0, 0, 0);
check('an unknown mod is a no-op: no container, no packet, no window change',
    sent.length === 0 && ghost.$openContainer === undefined && ghost.$currentWindowId === -1);

const noHandler = { $currentWindowId: -1, $getNextWindowId() {}, closeContainer() {} };
openGui(runtime, noHandler, { modid: 'guitest' }, 99, world, 0, 0, 0);
check('a gui id with no server element opens nothing and ships nothing (Forge null path)',
    sent.length === 0 && noHandler.$openContainer === undefined);

/* FakePlayer answers through its own openGui(){} stub, which the generic
 * receiver-method check reaches before the openGui special case. */
const fake = { openGui() { this.stubbed = true; } };
openGui(runtime, fake, { modid: 'guitest' }, 7, world, 0, 0, 0);
check('a FakePlayer-style openGui(){} stub still wins over the special case',
    fake.stubbed === true && sent.length === 0);

/* ---- the client half, over the FML channel ---- */
const accepted = runtime.receiveClientPayload('FML',
    encodeFml({ kind: 'openGui', windowId: 9, modId: 'guitest', modGuiId: 7, x: 1, y: 2, z: 3 }), null);
check('the FML runtime channel accepts an OpenGui payload without a jar registered',
    accepted === true, 'accepted=' + accepted);
check('a truncated FML payload is rejected, not thrown',
    runtime.receiveClientPayload('FML', Uint8Array.of(1, 0, 0), null) === false);

/* ---- no transport: the server half still opens, as with a dropped packet ---- */
const quiet = [];
const runtimeNoTransport = createRuntime({ loadedMods: [] });
runtimeNoTransport.registry.resolveContainer = mod =>
    typeof mod === 'string' ? containers.get(mod) ?? null : null;
runtimeNoTransport.registry.registerGuiHandler({ modid: 'guitest' }, handler);
const player2 = {
    $currentWindowId: -1,
    $getNextWindowId() { this.$currentWindowId = (this.$currentWindowId % 100 | 0) + 1 | 0; },
    closeContainer() {}
};
openGui(runtimeNoTransport, player2, { modid: 'guitest' }, 7, world, 0, 0, 0);
check('without a transport the server container still opens (Forge sends first, sets after)',
    player2.$openContainer !== undefined && quiet.length === 0);

/* ---- the wiring that ships it: source pins ---- */
const read = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const runtimeSrc = read('tools/forgejs/forge/runtime.js');
check('invoke dispatches Forge\'s exact openGui descriptor to guiOpen',
    runtimeSrc.includes("spec.name === 'openGui'") &&
    runtimeSrc.includes("spec.desc === '" + OPEN_GUI_DESC + "'"));
check('the FML channel is registered with its raw OpenGui receive',
    runtimeSrc.includes("$fmlRuntime: true") && runtimeSrc.includes("message.kind === 'openGui'"));
check('the server runtime opts carry the OpenGui transport',
    read('tools/forgejs/page/forge.js').includes('sendOpenGui: bridge.sendOpenGui'));
const epilogue = read('tools/forgejs/page/epilogue.js');
check('the bridge builds the FML packet without needing an active server event',
    epilogue.includes('bridge.sendOpenGui = function') &&
    epilogue.includes("nmnps_SPacketCustomPayload__init_($rt_str('FML')"));
check('NetworkRegistry still exposes the channel APIs alongside the GUI ones',
    read('tools/forgejs/forge/network.js').includes('registerGuiHandler') &&
    read('tools/forgejs/forge/network.js').includes('getRemoteGuiContainer'));

console.log(`gui-open: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
    for (const failure of failures) console.error('FAIL: ' + failure);
    process.exit(1);
}
console.log('GUI-OPEN OK');
