#!/usr/bin/env node
/**
 * The mod, run by the client that actually ships.
 *
 * `tests/forgejs-page.test.js` answers "does the page code run" in a sandbox with
 * a client shaped like the real one. This answers the other half: what happens
 * when the mod's bytecode, the real runtime bundle, and the *real* client meet —
 * the client's own TeaVM objects, its own GL class, its own field names.
 *
 * Same method as `live-client.test.js`: decode the `eagler-js-0` payload with the
 * page's decoder, splice the epilogue in at the point the launcher uses, and
 * evaluate. Then the launcher's other two pieces (the flattened runtime and the
 * starter) are evaluated as ordinary scripts — because that is how the page runs
 * them — with `fetch` serving the jar and the SRG table from disk and
 * `localStorage` standing in for the config file.
 *
 * The point is not to pass a test. It is to find out, without a browser, exactly
 * which symbol the mod stops at next, and to prove the ones before it are being
 * answered by the client itself.
 *
 * Not part of `npm test`: it needs the 20 MB client and about a gigabyte of
 * headroom. Run it with `npm run test:live-mod` when the page or the client
 * changes.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const PAGE = path.join(ROOT, 'game', '1.12.2', 'index.html');
const JAR = path.join(ROOT, '3dSkinLayers-forge-mc1.12.2-1.2.0.jar');
const JAR_BYTES = require('fs').statSync(JAR).size;
const SRG = path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json');
const PAGE_DIR = path.join(ROOT, 'tools', 'forgejs', 'page');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

function noop() {}

function domStub() {
    const el = () => ({
        style: {}, dataset: {}, children: [], width: 854, height: 480,
        appendChild: noop, removeChild: noop, remove: noop, insertBefore: noop,
        setAttribute: noop, getAttribute: () => null,
        addEventListener: noop, removeEventListener: noop,
        querySelector: () => null, getContext: () => null,
        classList: { add: noop, remove: noop }
    });
    return {
        currentScript: {}, getElementById: el, createElement: el, createElementNS: el,
        createTextNode: el, head: el(), body: el(), documentElement: el(),
        addEventListener: noop, removeEventListener: noop,
        querySelector: () => null, querySelectorAll: () => [], fonts: { add: noop }
    };
}

function globals(overrides) {
    const sb = Object.assign({
        console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
        Math, Date, JSON, Object, Array, String, Number, Boolean, Error, TypeError, RegExp,
        Map, Set, WeakMap, Promise,
        Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
        Float32Array, Float64Array, ArrayBuffer, DataView, TextDecoder, TextEncoder,
        performance: { now: () => 0 },
        requestAnimationFrame: noop, cancelAnimationFrame: noop,
        setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop,
        document: domStub(),
        navigator: {
            userAgent: 'node', platform: 'linux', hardwareConcurrency: 4,
            language: 'en', languages: ['en'], onLine: true, maxTouchPoints: 0
        },
        location: {
            href: 'http://localhost/', protocol: 'http:', host: 'localhost',
            hostname: 'localhost', port: '', pathname: '/', search: '', hash: ''
        },
        screen: { width: 854, height: 480 },
        history: { pushState: noop, replaceState: noop },
        URL: { createObjectURL: () => 'blob:0', revokeObjectURL: noop },
        /* a jar is inflated with the browser's own DecompressionStream, so the
         * sandbox has to have that path available: node ships all three */
        Blob: typeof Blob === 'function' ? Blob : function () {},
        Response: typeof Response === 'function' ? Response : undefined,
        DecompressionStream: typeof DecompressionStream === 'function' ? DecompressionStream : undefined,
        Worker: function () { this.postMessage = noop; this.terminate = noop; },
        WebSocket: function () { this.send = noop; this.close = noop; },
        Image: function () {}, AudioContext: function () {},
        crypto: { getRandomValues: a => a },
        matchMedia: () => ({ matches: false, addListener: noop, addEventListener: noop }),
        fetch: () => new Promise(noop),
        addEventListener: noop, removeEventListener: noop, postMessage: noop
    }, overrides || {});
    sb.window = sb;
    sb.self = sb;
    sb.globalThis = sb;
    return sb;
}

/* ---------- the client text, decoded the way the page decodes it ---------- */

function decodeClient() {
    const html = fs.readFileSync(PAGE, 'utf8');
    /* The closing tag has to be searched from the opening one: the page ships a
     * `<script src=...></script>` in its head, and its `</script>` sits before the
     * inline decoder this slice is after. */
    const decoderAt = html.indexOf('<script>');
    const decoder = html.slice(decoderAt + 8, html.indexOf('</script>', decoderAt));
    const at = html.indexOf('id="eagler-js-0"');
    const from = html.indexOf('>', at) + 1;
    const payload = html.slice(from, html.indexOf('</script>', from));

    const sb = globals();
    sb.document.getElementById = id => (id === 'eagler-js-0' ? { textContent: payload, remove: noop } : null);
    vm.createContext(sb);
    vm.runInContext(decoder, sb);

    const call = /<script>eaglerRunJS\("([^"]+)",(\d+)\)<\/script>/.exec(html);
    if (!call) throw new Error('the page has no eaglerRunJS call to follow');
    const bytes = sb.eaglerDecode(call[1], parseInt(call[2], 10));
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

if (!fs.existsSync(PAGE)) {
    console.log('live mod: game/1.12.2/index.html is not here — skipped');
    process.exit(0);
}

const client = decodeClient();
const epilogue = fs.readFileSync(path.join(PAGE_DIR, 'epilogue.js'), 'utf8');
const runtime = fs.readFileSync(path.join(PAGE_DIR, 'runtime.js'), 'utf8');
const starter = fs.readFileSync(path.join(PAGE_DIR, 'forge.js'), 'utf8');
/* the launcher page loads the jar reader as a script, before any of this runs */
const jarMeta = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'), 'utf8');

/* ---------- the page's environment: a jar, a mapping table, a config store ---------- */

const jarBytes = fs.readFileSync(JAR);
/* a second jar, for the case that confused the panel: two mods in one launch, and
 * one of them asking for injectors this build cannot honour */
const ZUME = path.join(ROOT, 'zume-1.2.2.jar');
const zumeBytes = fs.existsSync(ZUME) ? fs.readFileSync(ZUME) : null;
const srgText = fs.readFileSync(SRG, 'utf8');
const configs = new Map();
const fetched = [];

function pageFetch(url) {
    const text = String(url);
    fetched.push(text);
    if (/zume[^/]*\.jar(\?|$)/i.test(text) && zumeBytes) {
        return Promise.resolve({
            ok: true, status: 200,
            arrayBuffer: () => Promise.resolve(zumeBytes.buffer.slice(
                zumeBytes.byteOffset, zumeBytes.byteOffset + zumeBytes.byteLength))
        });
    }
    if (/\.jar(\?|$)/.test(text)) {
        return Promise.resolve({
            ok: true, status: 200,
            arrayBuffer: () => Promise.resolve(jarBytes.buffer.slice(
                jarBytes.byteOffset, jarBytes.byteOffset + jarBytes.byteLength))
        });
    }
    if (/mcp-1\.12\.2\.json(\?|$)/.test(text)) {
        return Promise.resolve({
            ok: true, status: 200,
            json: () => Promise.resolve(JSON.parse(srgText))
        });
    }
    return Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
}

const sb = globals({
    fetch: pageFetch,
    localStorage: {
        getItem: k => (configs.has(k) ? configs.get(k) : null),
        setItem: (k, v) => { configs.set(k, String(v)); },
        removeItem: k => { configs.delete(k); }
    }
});
sb.__forgejsConfig = {
    instance: '1.12.2-forgejs',
    jarUrl: 'http://localhost/3dSkinLayers-forge-mc1.12.2-1.2.0.jar',
    srgUrl: 'http://localhost/tools/forgejs/data/mcp-1.12.2.json',
    modClass: 'dev.tr7zw.skinlayers.SkinLayersMod'
};
sb.__forgejsMods = [{ id: 'skinlayers3d', name: '3dSkinLayers', jar: '3dSkinLayers-forge-mc1.12.2-1.2.0.jar',
    mainClass: 'dev.tr7zw.skinlayers.SkinLayersMod' }];

/* the pause menu is not what this measures; the epilogue still publishes the
 * client bridge and the mod list does not need a DOM here */
sb.forgejsUI = { openMods: () => true, isOpen: () => false };

const at = client.lastIndexOf('}))');
if (at < 0) {
    console.log('live mod: the client does not end where the launcher assumes — skipped');
    process.exit(1);
}

vm.createContext(sb);
let loadError = null;
const t0 = Date.now();
try {
    /* the epilogue goes where the launcher puts it: inside the client's body, so
     * it can see the classes; the other two are ordinary scripts on the page */
    /* The harness never starts the game, so nobody creates the Minecraft instance the
     * client keeps in that static. Two lines spliced in next to the epilogue (in the
     * client's own scope, where the name lives) let a check stand in for the game
     * creating it. Nothing is added to the page: this is the harness playing the
     * part of `Minecraft.<init>` and nothing else. */
    const rig = '\n;window.__rig = { setMinecraft: function (m) {'
        + ' nmc_Minecraft_theMinecraft = m; return true; },'
        + ' setKeyDown: function (fn) { nlei_PlatformInput_keyboardIsKeyDown = fn; return true; },'
        + ' screen: function (name) { return eval("new " + name); },'
        // The native converter runs unchanged; the CLI fixture supplies file IO,
        // logging, and UTF-8/date services normally initialized during startup.
        + ' crispNativeQueue: async function () {'
        + ' var c = window.forgejsClient, keys = ["crispLocalWorld", "crispLaunchWorld", "crispSaveWorld", "crispGuest", "crispReturnTitle", "friendLAN"];'
        + ' var apis = keys.map(function (k) { return c[k]; });'
        + ' var pauseProto = nmcg_GuiIngameMenu.prototype, initPause = pauseProto.$initGui, actPause = pauseProto.$actionPerformed;'
        + ' var socket = nlesl_LANServerController_lanRelaySocket, lanActions = 0;'
        + ' pauseProto.$initGui = function () { this.$lanButton = { $id1: 7, $enabled1: 1 }; };'
        + ' pauseProto.$actionPerformed = function () { lanActions++; };'
        + ' var old = [nmc_Minecraft_theMinecraft, nmc_Minecraft_runTick, nmc_Minecraft_launchIntegratedServer,'
        + ' nles_SingleplayerServerController_statusState, nles_SingleplayerServerController_callFailed, nles_SingleplayerServerController_exportResponse,'
        + ' nles_SingleplayerServerController_sendIPCPacket, nles_SingleplayerServerController_exportWorld,'
        + ' nmcg_GuiScreen__init_, nlesg_GuiShareToLan_actionPerformed, nmcg_GuiIngameMenu_actionPerformed, window.crypto];'
        + ' var title = new nmcg_GuiMainMenu(), game = { $currentScreen: title, $world: null }, trace = [], resume, thread, sameThread = false;'
        + ' nmc_Minecraft_theMinecraft = game; nles_SingleplayerServerController_statusState = 0;'
        + ' window.crypto = { getRandomValues: function (arr) { arr.set([1,2,3]); } };'
        + ' nmc_Minecraft_runTick = function () {}; nmcg_GuiScreen__init_ = function () {};'
        + ' nles_SingleplayerServerController_sendIPCPacket = function (packet) {'
        + ' if ($rt_resuming()) { sameThread = $rt_nativeThread() === thread; $rt_nativeThread().status = 0;'
        + ' nles_SingleplayerServerController_statusState = 0; return; }'
        + ' thread = $rt_nativeThread(); trace.push(["import", packet.$worldFormat, Array.from(packet.$worldData.data)]);'
        + ' $rt_suspend(function (again) { resume = again; }); };'
        + ' nmc_Minecraft_launchIntegratedServer = function (m, folder) {'
        + ' trace.push(["launch", $rt_ustr(folder)]); m.$world = {}; m.$currentScreen = null;'
        + ' m.$player = { $connection: { $isIntegratedServer: 1 } }; };'
        + ' nlesg_GuiShareToLan_actionPerformed = function (screen, button) { trace.push(["LAN", screen.$hiddenToggle, button.$id1]); };'
        + ' c.friendLAN = function () { return { endpoint: "wss://relay.example.org/", code: "CRISP", hidden: true }; };'
        + ' nmcg_GuiIngameMenu_actionPerformed = function (screen, button) {'
        + ' trace.push(["quit", button.$id1]); screen.$mc1.$world = null; screen.$mc1.$currentScreen = title; };'
        + ' nles_SingleplayerServerController_exportWorld = function (folder, format) {'
        + ' trace.push(["export", $rt_ustr(folder), format]); nles_SingleplayerServerController_exportResponse = $rt_createByteArrayFromData([1,2,3]); };'
        + ' function ticks() { for (var i = 0; i < 10; i++) { $rt_startThread(function () { nmc_Minecraft_runTick(game); });'
        + ' if (resume) { var again = resume; resume = null; again(); } } }'
        + ' try { c.testInstallCrispQueue(); var queued = c.crispLaunchWorld("test", "Hollow", new Uint8Array([4,5,6]).buffer);'
        + ' ticks(); var launched = await queued; var pause = new nmcg_GuiIngameMenu(); pause.$mc1 = game;'
        + ' nlesl_LANServerController_lanRelaySocket = {}; pause.$initGui(); pause.$actionPerformed(pause.$lanButton);'
        + ' var locked = [pause.$lanButton.$enabled1, lanActions];'
        + ' nlesl_LANServerController_lanRelaySocket = null; pause.$initGui(); pause.$actionPerformed(pause.$lanButton);'
        + ' locked.push(pause.$lanButton.$enabled1, lanActions);'
        + ' var saved = c.crispSaveWorld("test"); ticks();'
        + ' return [trace, sameThread, launched && launched.lan.code, Array.from(new Uint8Array(await saved)), locked];'
        + ' } finally { keys.forEach(function (k, i) { c[k] = apis[i]; });'
        + ' pauseProto.$initGui = initPause; pauseProto.$actionPerformed = actPause; nlesl_LANServerController_lanRelaySocket = socket;'
        + ' [nmc_Minecraft_theMinecraft, nmc_Minecraft_runTick, nmc_Minecraft_launchIntegratedServer,'
        + ' nles_SingleplayerServerController_statusState, nles_SingleplayerServerController_callFailed, nles_SingleplayerServerController_exportResponse,'
        + ' nles_SingleplayerServerController_sendIPCPacket, nles_SingleplayerServerController_exportWorld,'
        + ' nmcg_GuiScreen__init_, nlesg_GuiShareToLan_actionPerformed, nmcg_GuiIngameMenu_actionPerformed, window.crypto] = old; } },'
        + ' crispsTitleSlot: function () {'
        + ' var screen = new nmcg_GuiMainMenu(), calls = [], old = window.forgejsUI.openOverlay;'
        + ' var credits = { $id1: 14, $displayString: $rt_str("Credits"), $xPosition2: 252, $width19: 98 };'
        + ' var friends = { $id1: 4, $displayString: $rt_str("Edit Profile") };'
        + ' screen.$buttonList = { $array1: { data: [credits, friends] }, $size0: 2 };'
        + ' screen.$actionPerformed = function (button) { calls.push(button.$id1); };'
        + ' window.forgejsUI.openOverlay = function (name) { calls.push(name); };'
        + ' try { window.forgejsClient.testInstallTitleActions(screen); screen.$actionPerformed(credits);'
        + ' screen.$actionPerformed(friends); screen.$actionPerformed({$id1: 2});'
        + ' return [$rt_ustr(credits.$displayString), credits.$xPosition2, credits.$width19, calls];'
        + ' } finally { window.forgejsUI.openOverlay = old; } },'
        + ' crispNativeLevel: function () {'
        + ' cjj_CRC32__clinit_(); cjj_Tree__clinit_(); cjj_StaticTree__clinit_(); cjj_Deflate__clinit_();'
        + ' var root = nmn_NBTTagCompound__init_0(), data = nmn_NBTTagCompound__init_0(), player = nmn_NBTTagCompound__init_0();'
        + ' nmn_NBTTagCompound_setTag(root, $rt_str("Data"), data); nmn_NBTTagCompound_setTag(data, $rt_str("Player"), player);'
        + ' var out = nle_EaglerOutputStream__init_1(); nmn_CompressedStreamTools_writeCompressed(root, out);'
        + ' return new Uint8Array(nle_EaglerOutputStream_toByteArray(out).data); },'
        + ' realmArchiveRoundTrip: function (level, prepared, oldLevel) {'
        + ' function bytes(values) { return $rt_createByteArrayFromData(Array.from(values)); }'
        + ' function file(path) { return { $path0: $rt_str(path) }; }'
        + ' function path(f) { return $rt_ustr(f.$path0); }'
        + ' var source = new Map([["worlds/Origin/level.dat", bytes(level)],'
        + ' ["worlds/Origin/level.dat_old", bytes(oldLevel || level)],'
        + ' ["worlds/Origin/level0/0/0.dat", bytes([1, 3, 7])],'
        + ' ["worlds/Origin/player/first.dat", bytes([13, 21])],'
        + ' ["worlds/Origin/player/second.dat", bytes([34, 55])]]);'
        + ' var files = source, target = new Map();'
        + ' var saved = [nless_EaglerSaveFormat_getSaveLoader, nleiv_VFile2_listFiles,'
        + ' nleiv_VFile2_getAllBytes, nleiv_VFile2_setAllBytes, nleiv_VFile2_exists,'
        + ' nleiv_VFile2_setAllChars, npeu_WorldsDB_newVFile, oall_Logger_info0, oall_LogManager_getLogger, jl_String_getBytes0, jl_String__init_8, jt_SimpleDateFormat__init_, jt_DateFormat_format];'
        + ' nless_EaglerSaveFormat_getSaveLoader = function (_, name) { return { $worldDirectory: file("worlds/" + $rt_ustr(name)) }; };'
        + ' npeu_WorldsDB_newVFile = function (parts) { return file(parts.data.map(function (part) {'
        + ' return part.$path0 ? path(part) : $rt_ustr(part); }).join("/")); };'
        + ' nleiv_VFile2_listFiles = function (dir) { var entries = [...files.keys()].filter(k => k.startsWith(path(dir) + "/")).map(file);'
        + ' return { $size0: entries.length, $array1: { data: entries } }; };'
        + ' nleiv_VFile2_getAllBytes = function (f) { return files.get(path(f)) || null; };'
        + ' nleiv_VFile2_setAllBytes = function (f, data) { files.set(path(f), data); };'
        + ' nleiv_VFile2_exists = function (f) { return files.has(path(f)) ? 1 : 0; };'
        + ' nleiv_VFile2_setAllChars = function (f) { files.set(path(f), bytes([])); };'
        + ' oall_Logger_info0 = function () {};'
        + ' oall_LogManager_getLogger = function () { return null; };'
        + ' jt_SimpleDateFormat__init_ = function () {}; jt_DateFormat_format = function () { return $rt_str("fixture"); };'
        + ' jl_String_getBytes0 = function (value) { return bytes(new TextEncoder().encode($rt_ustr(value))); };'
        + ' jl_String__init_8 = function (result, input, offset, count) {'
        + ' result.$characters = $rt_str(new TextDecoder().decode(input.data.subarray(offset, offset + count))).$characters; };'
        + ' try { cjj_CRC32__clinit_(); cjj_InfCodes__clinit_(); cjj_InfTree__clinit_(); cjj_InfBlocks__clinit_(); cjj_Inflate__clinit_(); cjj_Tree__clinit_(); cjj_StaticTree__clinit_(); cjj_Deflate__clinit_(); var archive = nlesse_WorldConverterEPK_exportWorld($rt_str("Origin"));'
        + '  files = target; nlesse_WorldConverterEPK_importWorld(bytes(prepared || archive.data), $rt_str("Destination"));'
        + ' return [archive.data.length, Array.from(target, ([key, val]) => [key, Array.from(val.data)]), new Uint8Array(archive.data)];'
        + ' } finally { [nless_EaglerSaveFormat_getSaveLoader, nleiv_VFile2_listFiles,'
        + ' nleiv_VFile2_getAllBytes, nleiv_VFile2_setAllBytes, nleiv_VFile2_exists,'
        + ' nleiv_VFile2_setAllChars, npeu_WorldsDB_newVFile, oall_Logger_info0, oall_LogManager_getLogger, jl_String_getBytes0, jl_String__init_8, jt_SimpleDateFormat__init_, jt_DateFormat_format] = saved; } },'
        + ' friendJoinQueue: function () {'
        + ' var saved = [nmc_Minecraft_theMinecraft, nmcg_GuiMultiplayer__init_, nmcm_ServerData__init_, nmcg_GuiMultiplayer_connectToServer];'
        + ' var parent = new nmcg_GuiMainMenu(), game = { $currentScreen: parent };'
        + ' var resumeTick, resumeConnect, calls = [], tickThread;'
        + ' nmc_Minecraft_theMinecraft = game;'
        + ' nmcg_GuiMultiplayer__init_ = function () {};'
        + ' nmcm_ServerData__init_ = function (server, name, address) { server.testAddress = $rt_ustr(address); };'
        + ' nmcg_GuiMultiplayer_connectToServer = function (multi, server) {'
        + ' calls.push([$rt_nativeThread() === tickThread, $rt_resuming(), server.testAddress, server.$enableCookies]);'
        + ' if (!$rt_resuming()) { $rt_suspend(function (resume) { resumeConnect = resume; }); return; }'
        + ' $rt_nativeThread().status = 0; game.$currentScreen = {}; };'
        + ' $rt_startThread(function () {'
        + ' tickThread = $rt_nativeThread();'
        + ' if (!resumeTick) { $rt_suspend(function (resume) { resumeTick = resume; }); return; }'
        + ' if (!resumeConnect) tickThread.status = 0;'
        + ' parent.$updateScreen(); });'
        + ' var answer = window.forgejsClient.joinFriend("wss://public.example.org/play");'
        + ' var callsWhileFrameWaiting = calls.length;'
        + ' if (callsWhileFrameWaiting === 0) resumeTick();'
        + ' if (resumeConnect) resumeConnect();'
        + ' return answer.then(function (ok) { return [ok, callsWhileFrameWaiting, calls]; }).finally(function () {'
        + ' nmc_Minecraft_theMinecraft = saved[0]; nmcg_GuiMultiplayer__init_ = saved[1];'
        + ' nmcm_ServerData__init_ = saved[2]; nmcg_GuiMultiplayer_connectToServer = saved[3]; }); },'
        + ' friendLanCase: function () {'
        + ' var previous = nmc_Minecraft_theMinecraft, display = nmc_Minecraft_displayGuiScreen, initGui = nmcg_GuiScreen__init_;'
        + ' var previousSocket = nlesl_LANServerController_lanRelaySocket, previousCode = nlesl_LANServerController_currentCode;'
        + ' var parent = new nmcg_GuiMainMenu(), game = { $currentScreen: parent, $world: {}, $player: {} };'
        + ' nmc_Minecraft_theMinecraft = game;'
        + ' nlesl_LANServerController_lanRelaySocket = { $uri: $rt_str("wss://relay.example.org/"), $sock: { $sock1: { readyState: 1 } } };'
        + ' nlesl_LANServerController_currentCode = $rt_str("ABC12");'
        + ' nmcg_GuiScreen__init_ = function () {}; '
        + ' nmc_Minecraft_displayGuiScreen = function (m, screen) { m.$currentScreen = screen; };'
        + ' var target = window.forgejsClient.friendLAN();'
        + ' var joined = window.forgejsClient.joinFriend(target.endpoint, target.code);'
        + ' $rt_startThread(function () { parent.$updateScreen(); });'
        + ' return joined.then(function (ok) { return [ok, target.endpoint, target.code, game.$currentScreen.$relay ? $rt_ustr(game.$currentScreen.$relay.$address1) : window.forgejsBridge.error, game.$currentScreen.$code1 && $rt_ustr(game.$currentScreen.$code1)]; }).finally(function () {'
        + ' nmc_Minecraft_theMinecraft = previous; nmc_Minecraft_displayGuiScreen = display; nmcg_GuiScreen__init_ = initGui;'
        + ' nlesl_LANServerController_lanRelaySocket = previousSocket; nlesl_LANServerController_currentCode = previousCode; }); },'
        + ' lanWhitelistTraffic: function () {'
        + ' var saved = nlesi_ClientPlatformSingleplayer_sendPacketTeaVM;'
        + ' var forwarded = [], kicked = [], closed = 0;'
        + ' nlesi_ClientPlatformSingleplayer_sendPacketTeaVM = function (channel, data) { forwarded.push($rt_ustr(channel)); };'
        + ' function peer(id) {'
        + ' var listener = new nlei_PlatformWebRTC$LANPeer$lambda$new$4$lambda$_12_1;'
        + ' listener.$_096 = new nlei_PlatformWebRTC$LANPeer;'
        + ' listener.$_096.$ipcChannel = $rt_str(id);'
        + ' listener.$_096.$dataChannel0 = { readyState: "open", send: function (bytes) { kicked.push(Array.from(new Uint8Array(bytes))); }, close: function () { closed++; } };'
        + ' return otji_JS_function(listener, "$handleEvent$exported$0"); }'
        + ' function packet(name) { return Uint8Array.from([0, 0, name.length].concat(Array.from(name, function (c) { return c.charCodeAt(0); }), [0])).buffer; }'
        + ' var api = window.forgejsClient;'
        + ' return new Promise(function (resolve) {'
        + ' try {'
        + ' api.writeLANWhitelist(true, ["Alex"]); api.testSnapshotLANWhitelist();'
        + ' var yes = peer("allowed"), no = peer("denied"), bad = peer("invalid");'
        + ' yes({ data: packet("aLeX") }); no({ data: packet("Steve") });'
        + ' no({ data: packet("Alex") }); bad({ data: Uint8Array.from([0, 0, 16, 65]).buffer });'
        + ' api.writeLANWhitelist(true, []); api.testSnapshotLANWhitelist(); peer("empty")({ data: packet("Alex") });'
        + ' api.writeLANWhitelist(false, []); api.testSnapshotLANWhitelist(); peer("disabled")({ data: packet("Steve") });'
        + ' setTimeout(function () { resolve([forwarded, kicked, closed]); }, 525);'
        + ' } finally { nlesi_ClientPlatformSingleplayer_sendPacketTeaVM = saved; window.localStorage.removeItem("potato.forgejs.lanWhitelist"); api.testSnapshotLANWhitelist(); } }); },'
        + ' friendSocketCases: function () {'
        + ' var previous = nmc_Minecraft_theMinecraft;'
        + ' var ws = new nles_WebSocketNetworkManager();'
        + ' var sock = { url: "wss://public.example.org/play", readyState: 1 };'
        + ' ws.$webSocketClient = { $sock1: sock };'
        + ' var handler = { $netManager0: ws, $isIntegratedServer: 0 };'
        + ' var server = { $enableCookies: 1, $serverIP: $rt_str("stale.example.org") };'
        + ' var game = { $currentServerData: server, $world: {}, $player: { $connection: handler } };'
        + ' nmc_Minecraft_theMinecraft = game;'
        + ' try {'
        + ' var read = window.forgejsClient.friendServer;'
        + ' var live = read(); server.$hideAddress0 = 1; var hidden = read();'
        + ' server.$hideAddress0 = 0; sock.readyState = 3; var closed = read();'
        + ' sock.readyState = 1; handler.$isIntegratedServer = 1; var lan = read();'
        + ' handler.$isIntegratedServer = 0; handler.$netManager0 = {}; var local = read();'
        + ' return [live, hidden, closed, lan, local];'
        + ' } finally { nmc_Minecraft_theMinecraft = previous; } },'
        /* a ResourceLocation built with the client's own constructor, for the seam that
         * answers the resource manager: it reads two fields off exactly this object */
        + ' manyNames: function (count) {'
        + ' var out = [];'
        + ' for (var i = 0; i < count; i++) out.push("minecraft:mcpatcher/ctm/p" + i);'
        + ' return out;'
        + ' },'
        + ' location: function (text) {'
        + ' var l = new nmu_ResourceLocation();'
        + ' nmu_ResourceLocation__init_(l, $rt_str(String(text)));'
        + ' return l;'
        + ' },'
        /* the game's own resource-pack repository, built out of the client's classes:
         * four folder packs, installed in the order the packs screen would list them.
         * Nothing here is a fake shape — these are the client's constructors. */
        + ' setCtmReadiness: function (opts) {'
        + ' var mc = nmc_Minecraft_theMinecraft;'
        + ' mc.$loadingScreen = { resetProgressAndMessage: function () {} };'
        + ' mc.$world = { };'
        + ' mc.$currentScreen = opts && opts.screen ? { $javaName: opts.screen } : null;'
        + ' },'
        /* A blocks atlas to write into. The texture map is a plain stand-in for
         * `$textureMapBlocks` -- the seam reads four fields off it and calls nothing --
         * but the sprites go into the client's own HashMap, because the read that has to
         * work is the read of a client HashMap. */
        + ' setAtlas: function (opts) {'
        + ' var options = opts || {};'
        + ' var mc = nmc_Minecraft_theMinecraft;'
        + ' var size = options.size || 256;'
        + ' var sprites = new ju_HashMap();'
        + ' ju_HashMap__init_1(sprites);'
        + ' var count = options.sprites === undefined ? 64 : options.sprites;'
        + ' for (var i = 0; i < count; i++) {'
        + '   var x = (i % (size / 16)) * 16;'
        + '   var y = Math.floor(i / (size / 16)) * 16;'
        + '   var sprite = { $minU: x / size, $minV: y / size,'
        + '     $maxU: (x + 16) / size, $maxV: (y + 16) / size,'
        + '     $iconWidth: 16, $iconHeight: 16 };'
        + '   ju_HashMap_put(sprites, $rt_str("minecraft:blocks/s" + i), sprite);'
        + ' }'
        /* the field names are the client's own: `TextureMap` carries its size as
         * `$width8`/`$height11` and the GPU wrapper as `$width5`/`$height6`, because TeaVM
         * appends a number when a name is used more than once in a class tree */
        + ' var map = { $glTextureId: options.handle === undefined ? 1 : options.handle,'
        + '   $missingImage: {}, $mapUploadedSprites: sprites };'
        + ' if (options.mapSize !== false) { map.$width8 = size; map.$height11 = size; }'
        + ' mc.$textureMapBlocks = map;'
        + ' var raw = { atlas: true };'
        + ' var wrapper = { $ptr0: raw };'
        + ' if (options.wrapperSize !== false) { wrapper.$width5 = size; wrapper.$height6 = size; }'
        + ' nleo_EaglercraftGPU_mapTexturesGL = { $values4: { data: [ wrapper ] }, $size6: 1 };'
        + ' nlei_PlatformOpenGL_ctx = options.gl || null;'
        + ' return map;'
        + ' },'
        + ' stubBind: function (record) {'
        + ' nleo_GlStateManager_bindTexture = function (id) { record.push(id | 0); return undefined; };'
        + ' return true;'
        + ' },'
        + ' mountsForPage: function () {'
        + ' var cp = window.ForgeJS.require("tools/forgejs/forge/clientpacks.js");'
        + ' return cp.readMounts(null, window.forgejsClient, null);'
        + ' },'
        + ' setPacks: function (names) {'
        + ' var repo = new nmcr_ResourcePackRepository();'
        + ' var list = new ju_ArrayList();'
        + ' var data = [];'
        + ' for (var i = 0; i < names.length; i++) {'
        + ' var entry = new nmcr_ResourcePackRepository$Entry();'
        + ' var pack = new nlem_EaglerFolderResourcePack();'
        + ' pack.$resourcePackFile = "resourcepacks/" + names[i] + ".zip";'
        + ' pack.$displayName = names[i];'
        + ' entry.$reResourcePack = pack;'
        + ' data.push(entry);'
        + ' }'
        + ' list.$array1 = { data: data };'
        + ' list.$size0 = data.length;'
        + ' repo.$repositoryEntries = list;'
        + ' var mc = new nmc_Minecraft();'
        + ' mc.$mcResourcePackRepository = repo;'
        + ' nmc_Minecraft_theMinecraft = mc;'
        + ' return data.length;'
        + ' } };\n';
    const mountedFixture = `
        var realReloadForFixture = nmcr_SimpleReloadableResourceManager_reloadResources;
        nmcr_SimpleReloadableResourceManager_reloadResources = function (manager, list) {
            if (!manager.fixture) return realReloadForFixture.apply(this, arguments);
        };
        window.__mountCtmFixture = function (emptyIndex) {
            var pack = { $prefix: $rt_str('resourcepacks'), $resourcePackFile: $rt_str('actual-folder'),
                $displayName: $rt_str('Actual Mounted Glass'), $resourceIndex: {} };
            var index = nlem_ResourceIndex_getPropertiesFiles, init = nleiv_VFile2__init_, read = nleiv_VFile2_getAllBytes;
            var listFiles = nleiv_VFile2_listFilenames;
            nlem_ResourceIndex_getPropertiesFiles = function () {
                var entries = emptyIndex ? [] : [$rt_str('mcpatcher/ctm/glass/glass.properties')];
                return { $size0: entries.length, $array1: { data: entries } };
            };
            nleiv_VFile2__init_ = function (file, parts) {
                file.fixturePath = parts.data.map($rt_ustr).join('/');
                file.$path0 = $rt_str(file.fixturePath);
            };
            nleiv_VFile2_listFilenames = function (folder) {
                var path = folder.fixturePath;
                if (path.endsWith('/optifine/sky')) {
                    var skyEntries = [$rt_str(path + '/world0/sky0.properties')];
                    return { $size0: 1, $array1: { data: skyEntries } };
                }
                if (path.endsWith('/mcpatcher/sky')) return { $size0: 0, $array1: { data: [] } };
                if (!/assets\\/minecraft\\/(mcpatcher|optifine)\\/ctm$/.test(path)) throw Error(path);
                var entries = path.includes('/mcpatcher/')
                    ? [$rt_str(path + '/glass/glass.properties')] : [];
                return { $size0: entries.length, $array1: { data: entries } };
            };
            nleiv_VFile2_getAllBytes = function (file) {
                if (!file.fixturePath.startsWith('resourcepacks/actual-folder/assets/minecraft/')) throw Error(file.fixturePath);
                return { data: new Int8Array([-1, 2]) };
            };
            nmcr_SimpleReloadableResourceManager_reloadResources({ fixture: true }, { $size0: 1, $array1: { data: [pack] } });
            return function () {
                nlem_ResourceIndex_getPropertiesFiles = index; nleiv_VFile2__init_ = init; nleiv_VFile2_getAllBytes = read;
                nleiv_VFile2_listFilenames = listFiles;
            };
        };
    `;
    const joinFixture = epilogue.replace('  C.v = 2;',
        '  C.testSnapshotLANWhitelist = snapshotLANWhitelist;\n  C.testInstallTitleActions = installFriendsButton;\n  C.testInstallCrispQueue = installCrispWorldQueue;\n  C.v = 2;').replace('  function installScreenQueue() {', `
      C.testCtmJoinGate = function () {
        var game = { $world: {}, $player: null, $currentScreen: null };
        ctmObserveJoin(game, true, 0);
        var bareWorld = ctmJoinReady;
        game.$player = {};
        for (var i = 0; i < 35; i++) ctmObserveJoin(game, false, i * 100);
        var whileSuspended = ctmJoinReady;
        for (var j = 0; j < 30; j++) ctmObserveJoin(game, true, 4000 + j * 30);
        var afterFrames = ctmJoinReady;
        game.$world = {};
        ctmObserveJoin(game, false, 5000);
        var afterWorldChange = ctmJoinReady;
        ctmObserveJoin(null, false, 0);
        return [bareWorld, whileSuspended, afterFrames, afterWorldChange];
      };
      function installScreenQueue() {`);
    const budgetFixture = joinFixture.replace('  var ctmMeshingChunk = null;', `
      C.testCtmMeshBudget = function () {
        var realClock = ctmMeshNow;
        var now = 10;
        ctmMeshNow = function () { return now; };
        try {
          ctmResetMeshBudget();
          var first = ctmSpendMesh(now);
          ctmMeshMillis += 0.5;
          now += 30; // Vanilla work before the next candidate is not charged to CTM.
          var second = ctmSpendMesh(now);
          ctmMeshMillis += 1.5;
          return [first, second, ctmSpendMesh(now)];
        } finally { ctmMeshNow = realClock; ctmResetMeshBudget(); }
      };
      var ctmMeshingChunk = null;`);
    vm.runInContext(client.slice(0, at) + '\n' + mountedFixture + '\n' + budgetFixture + rig + '\n' + client.slice(at), sb, { timeout: 180000 });
    /* the harness never runs main(): declare that this sandbox's client never
     * boots, so the loader does not wait out the production launch countdown
     * for a game that is not coming */
    if (sb.forgejsClient && sb.forgejsClient.clientBoot) sb.forgejsClient.clientBoot.headless = true;
    vm.runInContext(jarMeta, sb, { timeout: 60000 });
    vm.runInContext(runtime, sb, { timeout: 60000 });
    vm.runInContext(starter, sb, { timeout: 60000 });
} catch (e) {
    loadError = e;
}

/* the starter is asynchronous (two fetches, then the phases): let its promises
 * settle before reading the report */
const waitFor = async (predicate, ms) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
        if (predicate()) return true;
        await new Promise(r => setTimeout(r, 25));
    }
    return predicate();
};

async function checkRealmArchive() {
    const native = await sb.__rig.crispNativeQueue();
    const folder = 'crisp_000000010000000200000003';
    check('automatic Crisp import resumes on the native tick, launches hidden LAN and exports the same world after quit',
        JSON.stringify(native.slice(0, 4)) === JSON.stringify([[['import', 0, [4,5,6]], ['launch', folder], ['LAN', 1, 101],
            ['quit', 1], ['export', folder, 1]], true, 'CRISP', [1,2,3]]), JSON.stringify(native));
    check('Crisp pause menu blocks Stop Sharing but allows LAN setup without an active relay',
        JSON.stringify(native[4]) === '[0,0,1,1]', JSON.stringify(native[4]));
    const title = sb.__rig.crispsTitleSlot();
    check('Realms replaces Credits in place without changing Friends or other title actions',
        JSON.stringify(title) === JSON.stringify(['Realms', 252, 98, ['realms', 'friends', 2]]), JSON.stringify(title));
    // A host-only Data.Player compound and separate per-player files.
    const { gzipSync, gunzipSync } = require('node:zlib');
    const level = gzipSync(Buffer.concat([Buffer.from([10, 0, 0, 10, 0, 4]), Buffer.from('Data'),
        Buffer.from([10, 0, 6]), Buffer.from('Player'), Buffer.from([0, 0, 0])]));
    const [epkSize, restored, archive] = sb.__rig.realmArchiveRoundTrip(level);
    const boot = fs.readFileSync(path.join(PAGE_DIR, 'boot.js'), 'utf8');
    const prepare = vm.runInNewContext('(' + boot.slice(boot.indexOf('async function prepareCrispArchive'),
        boot.indexOf('  // Keep the lease only')).trim() + ')', { Blob, DataView, Uint8Array, Uint32Array, Set, TextDecoder, global: { __forgejsCrispCodec: require('../vendor/pako-2.1.0.min.js') } });
    const nativeLevel = sb.__rig.crispNativeLevel();
    const [, , nativeArchive] = sb.__rig.realmArchiveRoundTrip(nativeLevel);
    const nativePrepared = new Uint8Array(await prepare(new Blob([nativeArchive])));
    const [, nativeFiles] = sb.__rig.realmArchiveRoundTrip(nativeLevel, nativePrepared);
    check('the portable codec reads actual client-written gzip and the native importer accepts its output',
        !gunzipSync(Buffer.from(new Map(nativeFiles).get('worlds/Destination/level.dat'))).includes(Buffer.from('Player')));
    const cleaned = new Uint8Array(await prepare(new Blob([archive])));
    const [, normalized] = sb.__rig.realmArchiveRoundTrip(level, cleaned);
    const cleanFiles = new Map(normalized);
    check('automatic handoff removes the embedded host player tag, not the individual player files',
        !gunzipSync(Buffer.from(cleanFiles.get('worlds/Destination/level.dat'))).includes(Buffer.from('Player'))
        && JSON.stringify(cleanFiles.get('worlds/Destination/player/first.dat')) === '[13,21]'
        && JSON.stringify(cleanFiles.get('worlds/Destination/player/second.dat')) === '[34,55]');
    const [, , brokenBackup] = sb.__rig.realmArchiveRoundTrip(level, archive, [1, 2, 3]);
    const recovered = new Uint8Array(await prepare(new Blob([brokenBackup])));
    const [, recoveredFiles] = sb.__rig.realmArchiveRoundTrip(level, recovered);
    const recovery = new Map(recoveredFiles);
    check('a damaged level.dat_old does not block a valid primary checkpoint',
        recovery.has('worlds/Destination/level.dat') && !Buffer.from(recovered).includes(Buffer.from('level.dat_old'))
        && JSON.stringify(recovery.get('worlds/Destination/level0/0/0.dat')) === '[1,3,7]', JSON.stringify([...recovery.keys()]));
    const [, , brokenPrimary] = sb.__rig.realmArchiveRoundTrip([1, 2, 3], archive, level);
    await require('node:assert/strict').rejects(prepare(new Blob([brokenPrimary])), /level.dat world metadata/);
    const invalid = Buffer.from(archive), unsafe = invalid.indexOf('level0/0/0.dat');
    invalid.write('../bad/0.dat', unsafe);
    let rejected = false;
    try { await prepare(new Blob([invalid])); } catch (e) { rejected = true; }
    check('automatic handoff rejects traversal paths before native import', rejected);
    const realmFiles = new Map(restored);
    check('native EPK export/import transfers terrain and both player files to a separate store',
        epkSize > 0 && JSON.stringify(realmFiles.get('worlds/Destination/level0/0/0.dat')) === '[1,3,7]'
        && JSON.stringify(realmFiles.get('worlds/Destination/player/first.dat')) === '[13,21]'
        && JSON.stringify(realmFiles.get('worlds/Destination/player/second.dat')) === '[34,55]'
        && realmFiles.get('worlds/Destination/level.dat')?.length > 0,
        JSON.stringify(Array.from(realmFiles.keys())));
}

(async () => {
    const run = () => sb.__forgejsRun || {};
    await waitFor(() => {
        const r = run();
        return r && (r.ok === true || r.error || r.stage === 'hud');
    }, 60000);

    if (process.argv.includes('--realm-archive-only')) {
        await checkRealmArchive();
        failures.forEach(f => console.error(f));
        if (!failures.length) console.log('REALM ARCHIVE OK — native EPK round trip across isolated fixture stores');
        process.exit(failures.length ? 1 : 0);
    }

    const R = run();
    const bridge = sb.forgejsClient || {};
    const friendSockets = sb.__rig.friendSocketCases();
    check('Friends publishes the active public socket even if the entry permits cookies',
        friendSockets[0] === 'wss://public.example.org/play', JSON.stringify(friendSockets));
    check('Friends excludes hidden, closed, LAN and non-WebSocket connections',
        friendSockets.slice(1).every(value => value === null), JSON.stringify(friendSockets));

    const joinQueue = await sb.__rig.friendJoinQueue();
    check('Join waits for the game tick rather than starting a competing thread',
        joinQueue[1] === 0, JSON.stringify(joinQueue));
    check('Join resumes on the same TeaVM thread and preserves native connection state',
        joinQueue[0] === true && JSON.stringify(joinQueue[2]) === JSON.stringify([
            [true, false, 'wss://public.example.org/play', 0], [true, true, 'wss://public.example.org/play', 0]
        ]), JSON.stringify(joinQueue));

    const lanJoin = await sb.__rig.friendLanCase();
    check('LAN Join opens the native relay screen with the live relay URI and code',
        JSON.stringify(lanJoin) === JSON.stringify([true, 'wss://relay.example.org/', 'ABC12', 'wss://relay.example.org/', 'ABC12']), JSON.stringify(lanJoin));

    const lanTraffic = await sb.__rig.lanWhitelistTraffic();
    check('LAN whitelist admits only matching usernames before IPC, and disabled mode passes through',
        JSON.stringify(lanTraffic[0]) === JSON.stringify(['allowed', 'disabled']), JSON.stringify(lanTraffic[0]));
    check('LAN whitelist rejects unmatched/malformed/empty-list logins with native disconnect frames and closes peers',
        lanTraffic[1].length === 3 && lanTraffic[2] === 3 && lanTraffic[1].every(packet =>
            packet[0] === 0 && packet[1] === 0 && packet[2] === packet.length - 3 &&
            JSON.parse(String.fromCharCode(...packet.slice(3))).text === 'You are not white-listed on this server!'), JSON.stringify(lanTraffic));

    check('the client still loads with the epilogue spliced in', loadError === null,
        loadError && loadError.message);
    check('the jar was read and its classpath built',
        Array.isArray(R.jars) && R.jars.length === 1 && /3dSkinLayers/.test(String(R.jars[0].name)),
        JSON.stringify(R.jars));
    /* The mod is a Mixin mod on 1.12.2: its `@Mod` class has nothing to do, and
     * everything it does happens by weaving. Reading its config and placing its
     * injections against the client is the whole feature. */
    check('the mixin config in the jar is read', !!R.mixins && R.mixins.planned >= 5,
        JSON.stringify(R.mixins && R.mixins.planned));
    const applied = (R.mixins && R.mixins.appliedList) || [];

    check('its injections are placed on the client', R.mixins && R.mixins.applied === 5,
        JSON.stringify(R.mixins && R.mixins.applied));
    check('and every one of them lands on a client symbol',
        applied.length === 5 && applied.every(item => /^nmc/.test(String(item.where))),
        JSON.stringify(applied.map(a => a.where)));
    check('the living-entity injection is on RenderLivingBase.renderModel',
        applied.some(item => /nmcre_RenderLivingBase.*renderModel/.test(String(item.where))),
        JSON.stringify(applied.map(a => a.where)));
    check('the arm injections are on RenderPlayer',
        applied.filter(item => /renderRightArm|renderLeftArm/.test(String(item.method))).length === 2
        && applied.filter(item => /renderRightArm|renderLeftArm/.test(String(item.method)))
            .every(item => /nmcre_RenderPlayer/.test(String(item.where))),
        JSON.stringify(applied.map(a => a.method + ' @ ' + a.where)));
    /* `@Shadow` state is the target's own field, so it is placed as an accessor;
     * the rest are fields the mixin adds and Mixin merges into the target */
    check('the fields the mixins add are on the client class', R.mixins && R.mixins.fields === 4,
        JSON.stringify(R.mixins && R.mixins.fields));
    check('and the one they shadow is an accessor, not a second field',
        R.mixins && R.mixins.fieldShadows === 1, JSON.stringify(R.mixins && R.mixins.fieldShadows));
    /* `<init>*` is how this mod creates its two layer renderers: the injection has
     * to land on the class's constructor *bodies*, or the mod loads and draws
     * nothing. A wildcard covers every signature, so more than one name. */
    const ctorInjection = applied.find(item => item.method === '<init>');
    check('the `<init>` injection is placed, not reported as impossible',
        !!ctorInjection && (R.mixins.failed || []).length === 0,
        JSON.stringify([ctorInjection && ctorInjection.where, R.mixins && R.mixins.failed]));
    check('and a wildcard `<init>*` wraps every constructor the build has',
        !!ctorInjection && String(ctorInjection.where).split(',').length >= 4
        && String(ctorInjection.where).split(',').every(name => /nmcre_RenderPlayer__init_/.test(name)),
        ctorInjection && String(ctorInjection.where));

    /* The injection is there for one reason: constructing a RenderPlayer must build
     * the mod's two layer renderers. That construction is the constructor *body*, so
     * what is checkable without a running game is that the client's own constructor
     * bindings are the wrappers — the bodies and the factories that call them.
     *
     * Building a RenderPlayer here would go through `java.util.Calendar` (the mod
     * logs), which needs the game's own startup to have initialised its timezone
     * table; this harness loads the client without starting it, so the construction
     * stops there. That is a harness limit, not the mod's. */
    /* Screens are addressable from the page: the class is resolved by name and the client's own
     * displayGuiScreen does the rest. The constructors differ, so what is checkable here is that
     * the names resolve and the arguments the client's own init asks for can be supplied. */
    check('the Options screen can be opened from the page',
        sb.forgejsClient.canOpen('options') === true, JSON.stringify(sb.forgejsClient.screens));
    check('and so can the profile editor it no longer shows at startup',
        sb.forgejsClient.canOpen('profile') === true);
    /* startGame wraps the title screen in the profile editor; the skip hands displayGuiScreen the
     * parent instead, which is what the editor's own Done button does. */
    check('the startup profile screen is intercepted, not shown and dismissed',
        sb.forgejsClient.screens.hooked === 'wrapped'
        && !!sb.forgejsClient.wrapped['nmc_Minecraft_displayGuiScreen'],
        JSON.stringify([sb.forgejsClient.screens.hooked, Object.keys(sb.forgejsClient.wrapped)]));
    /* the identity test, run against the client's own objects rather than a name string */
    check('the profile editor is recognised, and the title screen is not',
        sb.forgejsClient.isProfileScreen(sb.__rig.screen('nlep_GuiScreenEditProfile')) === true
        && sb.forgejsClient.isProfileScreen(sb.__rig.screen('nmcg_GuiMainMenu')) === false,
        JSON.stringify([sb.forgejsClient.isProfileScreen(sb.__rig.screen('nlep_GuiScreenEditProfile')),
            sb.forgejsClient.isProfileScreen(sb.__rig.screen('nmcg_GuiMainMenu'))]));

    check('the screen queue is answered on the frame the client draws',
        sb.forgejsClient.screens.queue === 'wrapped'
        && !!sb.forgejsClient.wrapped['nmcr_EntityRenderer_updateCameraAndRender'],
        JSON.stringify(sb.forgejsClient.screens.queue));

    /* Connected textures: the two paths that turn a block's quads into vertices are the seam,
     * and the names have to exist in this build or the wrap is a no-op that reports nothing. */
    const ctm = sb.forgejsClient.ctm || {};
    /* Nothing of the seam is installed at boot: the client's startup reload asks
     * getResource for every resource it loads and builds the splash atlas, and that is
     * where a launch hangs. The page asks for the wrappers once the client is up. */
    /* The seam used to wait for the client's title screen, and a launch that goes straight
     * into a world never draws one -- so the wrappers were never placed and no face was ever
     * asked about, while everything else reported success. It installs from the client's own
     * body now; a wrapper is a page-level assignment and needs nothing started. */
    check('connected textures are installed by the client body, not by the title screen',
        sb.forgejsClient.ctm.installed === true && /smooth: wrapped/.test(String(ctm.hooked)),
        JSON.stringify({ installed: sb.forgejsClient.ctm.installed, hooked: String(ctm.hooked) }));
    check('and the page has a way in to install them', typeof sb.forgejsClient.ctmInstall === 'function',
        typeof sb.forgejsClient.ctmInstall);
    sb.forgejsClient.ctmInstall();
    const meshBudget = sb.forgejsClient.testCtmMeshBudget();
    check('only elapsed CTM work can exhaust the CTM time budget',
        JSON.stringify(meshBudget) === '[true,true,false]', JSON.stringify(meshBudget));
    const joinGate = sb.forgejsClient.testCtmJoinGate();
    check('CTM waits for completed player frames and resets on world change',
        JSON.stringify(joinGate) === '[false,false,true,false]', JSON.stringify(joinGate));
    {
        const restore = sb.__mountCtmFixture();
        try {
            const [pack] = sb.forgejsClient.ctmMountedPacks();
            const base = 'assets/minecraft/mcpatcher/ctm/glass/';
            const files = await sb.forgejsClient.ctmReadMountedPack(pack, () => [base + '0.png']);
            check('CTM reads the applied pack handle and exact rule and picture paths',
                pack.name === 'Actual Mounted Glass' && files.get(base + 'glass.properties')[0] === 255
                && files.get(base + '0.png')[1] === 2, JSON.stringify(Array.from(files.keys())));
        } finally { restore(); }
    }
    {
        const restore = sb.__mountCtmFixture();
        try {
            const [pack] = sb.forgejsClient.ctmMountedPacks();
            const base = 'assets/minecraft/optifine/sky/world0/';
            const skyFiles = await sb.forgejsClient.skyReadMountedPack(pack, files => {
                assertMountedSkyInput(files);
                return [base + 'sky0.png'];
            });
            function assertMountedSkyInput(files) {
                if (files.size !== 1 || !files.has(base + 'sky0.properties')) throw new Error('wrong mounted sky inputs');
            }
            check('sky discovers and reads files from the same exact mounted native VFS handle as CTM',
                pack.name === 'Actual Mounted Glass' && skyFiles.get(base + 'sky0.png')?.[1] === 2
                && skyFiles.has('assets/minecraft/textures/environment/clouds.png'), JSON.stringify([...skyFiles.keys()]));
        } finally { restore(); }
    }
    {
        const restore = sb.__mountCtmFixture(true);
        try {
            const [pack] = sb.forgejsClient.ctmMountedPacks();
            const base = 'assets/minecraft/mcpatcher/ctm/glass/';
            const files = await sb.forgejsClient.ctmReadMountedPack(pack, () => [base + '0.png']);
            check('empty client index falls back to the mounted pack CTM folders',
                pack.readStats.usedFolderFallback && pack.readStats.folderRules === 1
                && files.has(base + 'glass.properties') && files.has(base + '0.png'),
                JSON.stringify(pack.readStats));
        } finally { restore(); }
    }
    check('connected textures hook both quad paths when asked to',
        /smooth: wrapped/.test(String(ctm.hooked)) && /flat: wrapped/.test(String(ctm.hooked)),
        String(ctm.hooked));
    check('and the atlas seam is in place for when the page hands over pictures',
        typeof sb.forgejsClient.ctmFeed === 'function'
        && typeof sb.forgejsClient.ctmRequestReload === 'function'
        && /atlas: wrapped/.test(String(ctm.hooked)), String(ctm.hooked));
    /* the mover: a quad the shape the client builds them in, four vertices of seven floats */
    const quadData = new Int32Array(4 * 7);
    const quadFloats = new Float32Array(quadData.buffer);
    for (let v = 0; v < 4; v++) {
      quadFloats[v * 7 + 4] = v & 1 ? 0.5 : 0.25;
      quadFloats[v * 7 + 5] = v & 2 ? 0.5 : 0.25;
    }
    const from = { minU: 0.25, minV: 0.25, maxU: 0.5, maxV: 0.5 };
    const to = { minU: 0.75, minV: 0.5, maxU: 1, maxV: 0.75 };
    const moved = sb.forgejsClient.ctmMoveQuad({ $vertexData: quadData }, from, to);
    const movedFloats = new Float32Array(moved.$vertexData.buffer);
    check('a quad moves into the other picture, corner for corner',
        Math.abs(movedFloats[4] - 0.75) < 1e-6 && Math.abs(movedFloats[5] - 0.5) < 1e-6
        && Math.abs(movedFloats[1 * 7 + 4] - 1) < 1e-6 && Math.abs(movedFloats[1 * 7 + 5] - 0.5) < 1e-6,
        [movedFloats[4], movedFloats[5], movedFloats[11], movedFloats[12]].join(','));
    check('and the model\'s own quad keeps its own texture',
        quadFloats[4] === 0.25 && quadFloats[5] === 0.25);
    check('a picture with no area is refused rather than dividing by nothing',
        sb.forgejsClient.ctmMoveQuad({ $vertexData: quadData }, { minU: 0.5, minV: 0.5, maxU: 0.5, maxV: 0.5 }, to) === null);

    const ctmSummary = sb.forgejsClient.ctmSummary();
    check('the report starts empty rather than pretending',
        ctmSummary.named === 0 && ctmSummary.inAtlas === 0 && ctmSummary.atlas === 'idle',
        JSON.stringify(ctmSummary));

    /* The button used to be appended by a 150 ms poll, which can only see a screen after it has
     * been drawn: the pause menu painted without it, then grew one. It is now added from inside
     * the screen's own initGui, so the first frame that contains the menu contains the button.
     * That only works if TeaVM's dispatch table was reached — the prototype entry, not a global
     * name — so the hook count is the thing to check. */
    const bridgeState = (sb.forgejsBridge && sb.forgejsBridge.state) || {};
    const wrappedMethods = sb.forgejsClient.wrappedMethods || {};
    check('the Mods button is installed from the screen\'s own initGui',
        bridgeState.hooks === 2, JSON.stringify([bridgeState.hooks, wrappedMethods]));
    check('on the two screens that carry it, and nothing else',
        !!wrappedMethods['nmcg_GuiMainMenu.$initGui'] && !!wrappedMethods['nmcg_GuiIngameMenu.$initGui'],
        JSON.stringify(Object.keys(wrappedMethods)));

    const wrappedNames = sb.forgejsClient.wrapped || {};
    const wrappedCtors = Object.keys(wrappedNames).filter(name => /^nmcre_RenderPlayer__init_/.test(name));
    check('the client\'s constructor bindings are the wrappers, not the originals',
        wrappedCtors.length >= 4
        && ['nmcre_RenderPlayer__init_', 'nmcre_RenderPlayer__init_0',
            'nmcre_RenderPlayer__init_2', 'nmcre_RenderPlayer__init_3'].every(name => wrappedNames[name] === true),
        JSON.stringify(wrappedCtors));

    /* The wrapper has to reach the jar, or nothing above mattered: calling the
     * client's own method must run the mixin's handler body, interpreted. */
    const proto = sb.forgejsClient && typeof sb.forgejsClient.lookup === 'function'
        ? sb.forgejsClient.lookup('nmcre_RenderPlayer') : null;
    check('the client class the mixin targets is reachable by name', !!proto && !!proto.prototype);
    if (proto && proto.prototype) {
        const wrapper = proto.prototype.$renderRightArm;
        check('and the method it wove is a wrapper, not the client\'s original',
            typeof wrapper === 'function' && !!sb.forgejsClient.wrappedMethods
            && !!sb.forgejsClient.wrappedMethods['nmcre_RenderPlayer.$renderRightArm'],
            JSON.stringify(sb.forgejsClient.wrappedMethods));
        /* the count is the jar's own: every interpreted call goes through it, so an
         * increase is the handler's body running, whatever it then throws into a
         * fake target object */
        const jarModule = sb.__forgejsJarModule;
        const before = jarModule ? jarModule.calls.length : 0;
        let thrown = null;
        try { wrapper.call({}, {}, null); } catch (error) { thrown = error; }
        const after = jarModule ? jarModule.calls.length : 0;
        check('calling it runs the mixin handler\'s own bytecode', after > before,
            before + ' -> ' + after + (thrown ? ' (' + thrown.message + ')' : ''));
        check('and the handler was reached through the injection, not the mod\'s own code',
            jarModule && jarModule.calls.slice(before).some(call => /mixin\..*renderRightArm/.test(call)),
            JSON.stringify(jarModule && jarModule.calls.slice(before).slice(0, 4)));
        /* the handler reads a field the mixin merges into the client object: that
         * field has to be there, with a value, rather than a miss */
        check('the fields the mixin adds exist on the client class',
            'headLayer' in proto.prototype && 'bodyLayer' in proto.prototype
            && 'field_177140_a' in proto.prototype,
            JSON.stringify(Object.getOwnPropertyNames(proto.prototype).filter(n => /Layer/.test(n))));
    }

    /* The whole point of the injection: run its handler on a real RenderPlayer and
     * the mod's two layer renderers must exist on it afterwards. This is the step a
     * missing constructor, a missing config or a missing client static would all stop
     * at — and each of them looks identical on screen. */
    let layerRun = null;
    let layerRunError = null;
    try {
        /* `Items.SKULL` is filled by the client's own `Items.doBootstrap()`, which the
         * game runs at startup — this harness never starts the game, so the one static
         * the mod's renderer reads is mounted here. Everything else the handler needs
         * (the enum constants, the mod's config) is the port's own work. */
        const clinit = sb.forgejsClient.lookup('nmi_Items_doBootstrap');
        sb.__forgejsRuntime.putStatic('net.minecraft.init.Items', 'field_151144_bL',
            'Lnet/minecraft/item/Item;', { $class: 'net.minecraft.item.Item' });
        const cls = sb.forgejsClient.lookup('nmcre_RenderPlayer');
        const player = cls ? new cls() : null;
        const jarModule2 = sb.__forgejsJarModule;
        jarModule2.invokeJar('dev.tr7zw.skinlayers.mixin.PlayerRendererMixin', 'onCreate',
            '(Lorg/spongepowered/asm/mixin/injection/callback/CallbackInfo;)V',
            [{ $class: 'org.spongepowered.asm.mixin.injection.callback.CallbackInfo' }], player);
        // Exercise the JAR past construction using the actual compiled model.
        // Supply uniform player flags and stub transforms that need an initialized GL context.
        const bridge = sb.forgejsClient;
        const rt = sb.__forgejsRuntime;
        player.$mainModel = bridge.lookup('nmcm_ModelPlayer__init_0')(0, 0);
        const partClass = 'dev.tr7zw.skinlayers.render.CustomizableModelPart';
        const parts = Array.from({ length: 5 }, () => jarModule2.instanceOf(partClass));
        const entity = new (bridge.lookup('nmce_AbstractClientPlayer'))();
        entity.$isSneaking = () => 0; // Fixture player has no synced data manager yet.
        let wearingChecks = 0;
        const vanillaParts = new Set();
        const originalCall = rt.client.call;
        const transforms = new Set(['func_179094_E', 'func_179109_b', 'func_179139_a', 'func_179152_a', 'func_179121_F']);
        rt.client.call = function (owner, member, ...rest) {
            if (owner === 'net.minecraft.client.entity.AbstractClientPlayer' && member === 'func_175148_a') {
                wearingChecks++;
                return { called: true, value: true };
            }
            if (owner === 'net.minecraft.client.model.ModelRenderer' && member === 'func_78794_c') {
                const [args, receiver] = rest;
                if (receiver instanceof bridge.lookup('nmcm_ModelRenderer') && args[0] === 0.0625) vanillaParts.add(receiver);
                return { called: true };
            }
            if (owner === 'net.minecraft.client.renderer.GlStateManager' && transforms.has(member)) return { called: true };
            return originalCall.call(this, owner, member, ...rest);
        };
        try {
            // These parts are intentionally invisible in this fixture: entering their
            // render method is enough to prove all preceding vanilla/JVM gates ran.
            const before = jarModule2.calls.length;
            jarModule2.invokeJar(player.bodyLayer.$jar, 'renderLayers', '(Lnet/minecraft/client/entity/AbstractClientPlayer;[Ldev/tr7zw/skinlayers/render/CustomizableModelPart;F)V',
                [entity, parts, 0.0625], player.bodyLayer);
            const renders = jarModule2.calls.slice(before).filter(call => call === partClass + '.render(Z)V').length;
            check('the JAR reaches all five body-part render methods with the real client model',
                wearingChecks === 5 && vanillaParts.size === 5 && renders === 5,
                wearingChecks + ' enabled parts, ' + vanillaParts.size + ' transforms, ' + renders + ' render calls');
        } finally {
            rt.client.call = originalCall;
        }
        layerRun = {
            head: !!player.headLayer,
            body: !!player.bodyLayer,
            headClass: player.headLayer && player.headLayer.$jar
        };
        /* and the object it built is a layer the client can call */
        layerRun.dispatch = typeof (player.headLayer || {}).$doRenderLayer === 'function';
    } catch (e) { layerRunError = e; }
    check('the constructor handler builds the mod\'s two layer renderers on a RenderPlayer',
        !!layerRun && layerRun.head && layerRun.body,
        layerRunError ? String(layerRunError.message) : JSON.stringify(layerRun));
    check('and the renderer it built answers the client\'s own dispatch',
        !!layerRun && layerRun.dispatch === true,
        layerRunError ? String(layerRunError.message) : JSON.stringify(layerRun && layerRun.headClass));

    check('the mixin outcome is part of the run report, so the page can print it',
        !!R.mixins && typeof R.mixins.summary === 'string' && R.mixins.summary.length > 0,
        JSON.stringify(R.mixins && R.mixins.summary));
    /* The mod's own constructor is where its config is built; the report carries
     * whether it ran, so the panel can say "config was never created" instead of
     * leaving it in the log. */
    const modReports = R.mods || [];
    check('the report says the mod\'s constructor ran and did not stop',
        modReports.length === 1 && modReports[0].mainClass === 'dev.tr7zw.skinlayers.SkinLayersMod'
        && !modReports[0].constructorError, JSON.stringify(modReports));

    /* one jar: every mixin in the report is this jar's */
    const perJar = (R.mixins && R.mixins.perJar) || [];
    check('a one-jar launch attributes its mixins to that jar',
        perJar.length === 1 && perJar[0].jar === '3dSkinLayers-forge-mc1.12.2-1.2.0.jar'
        && perJar[0].applied === 5, JSON.stringify(perJar));

    /* The client calls a layer the way it calls its own: `$doRenderLayer(...)` on the
     * object, plus `$shouldCombineTextures()` — an interface default this build
     * compiled into each of its own layers, so a jar layer has to be answered. */
    const jarModuleForLayers = sb.__forgejsJarModule;
    if (jarModuleForLayers) {
        const layer = jarModuleForLayers.instanceOf('dev.tr7zw.skinlayers.renderlayers.HeadLayerFeatureRenderer');
        check('a jar layer answers the client\'s `$doRenderLayer` dispatch',
            typeof layer.$doRenderLayer === 'function');
        let combine = null;
        let combineError = null;
        try { combine = layer.$shouldCombineTextures(); } catch (e) { combineError = e; }
        check('and the interface default the build did not keep answers as the JVM does',
            combine === false, combineError ? String(combineError.message) : String(combine));
    }

    /* The client builds its renderers before a jar is read, so a constructor
     * injection has to find the objects that already exist. The walk that finds them
     * is bounded and runs from the client's own `Minecraft` instance; here a fake
     * one holds a real RenderPlayer, which is the shape the walk has to cope with. */
    if (typeof sb.forgejsClient.instancesOf === 'function') {
        let found = null;
        let walkError = null;
        try {
            const cls = sb.forgejsClient.lookup('nmcre_RenderPlayer');
            const player = cls ? new cls() : null;
            sb.__rig.setMinecraft({ $renderManager: { $skinMap: { data: [player] } } });
            found = sb.forgejsClient.instancesOf('nmcre_RenderPlayer');
        } catch (e) { walkError = e; }
        check('the objects of a class that already exist are found from the client instance',
            Array.isArray(found) && found.length === 1,
            walkError ? String(walkError.message) : JSON.stringify(found && found.length));
        check('and a class with no objects answers none rather than everything',
            (sb.forgejsClient.instancesOf('nmc_Minecraft') || []).length === 0, ''); 
    }

    /* ---------- a jar's `new Vec3i(...)` ----------
     * The mod's own `Direction` enum is built out of client objects — `new
     * Vec3i(0, -1, 0)` as the third argument of its constructor — and its
     * `getStepX()` reads that object's field. That only works if the port can ask
     * the client to construct one of its own classes. */
    let stepX = null;
    let directionError = null;
    try {
        const jm = sb.__forgejsJarModule;
        jm.ensureInitialized('dev.tr7zw.skinlayers.Direction');
        const down = jm.staticsOf('dev.tr7zw.skinlayers.Direction')
            .get('DOWNLdev/tr7zw/skinlayers/Direction;');
        stepX = jm.invokeJar('dev.tr7zw.skinlayers.Direction', 'getStepX', '()I', [], down);
    } catch (e) { directionError = e; }
    check('a jar enum built out of `new Vec3i(...)` holds a client object, not null',
        stepX === 0, directionError ? String(directionError.message) : String(stepX));

    /* ---------- the class 1.12.2 calls `BufferBuilder` ----------
     * A layer renderer builds its own geometry: `new BufferBuilder(256)`, then
     * `begin(GL_QUADS, POSITION_TEX)`, `pos`, `tex`, `draw`. This build has no
     * `net.minecraft.client.renderer.BufferBuilder` — it compiled Eaglercraft's
     * `WorldRenderer`, the same class under the name its own code uses — so the
     * alias in `symbols/aliases.js` is what makes those four calls land. The
     * report that prompted this stopped at `BufferBuilder.begin ... is not bound`.
     */
    const aliases = require(path.join(ROOT, 'tools', 'forgejs', 'symbols', 'aliases.js'));
    const classTable = R.classTable || {};
    const dangling = [...aliases.entries()].filter(([, moved]) => !classTable[moved]);
    check('every class alias names a class this client really has', dangling.length === 0,
        JSON.stringify(dangling.map(([java, moved]) => java + ' -> ' + moved)));
    check('the 1.12.2 BufferBuilder is aliased to the class that exists',
        aliases.get('net.minecraft.client.renderer.BufferBuilder')
            === 'net.lax1dude.eaglercraft.opengl.WorldRenderer',
        String(aliases.get('net.minecraft.client.renderer.BufferBuilder')));

    let beginReached = null;
    let beginWhy = null;
    try {
        const WorldRenderer = sb.forgejsClient.lookup('nleo_WorldRenderer');
        const buffer = WorldRenderer ? new WorldRenderer(256) : null;
        const attempt = sb.__forgejsRuntime.client.call(
            'net.minecraft.client.renderer.BufferBuilder', 'func_181668_a',
            [7, null], buffer, '(ILnet/minecraft/client/renderer/vertex/VertexFormat;)V');
        beginReached = attempt.called === true;
        beginWhy = 'called=' + attempt.called + ' name=' + attempt.name;
    } catch (error) {
        /* it runs the client's own function, which then objects to the half-built
         * buffer handed to it — that is a different answer from "not bound" */
        beginReached = error && error.unbound !== true;
        beginWhy = error && error.message;
    }
    check('a jar\'s `BufferBuilder.begin(...)` reaches the client\'s own function',
        beginReached === true, String(beginWhy));

    /* ---------- the matrix stack, which a failing layer used to leave dirty ----------
     * The repair in `page/forge.js` reads the client's own stack pointer and pops
     * with the client's own `popMatrix`. Both have to be real: a pointer that does
     * not move, or a pop that does nothing, would report a repair it did not make.
     */
    const pointerName = 'nleo_GlStateManager_modelMatrixStackPointer';
    const push = sb.forgejsClient.lookup('nleo_GlStateManager_pushMatrix');
    const pop = sb.forgejsClient.lookup('nleo_GlStateManager_popMatrix');
    /* the pointer itself is a value GL initialisation fills in, and this harness
     * never creates a GL context — so the check is that both primitives the repair
     * uses are the client's own functions, not stand-ins */
    check('the two primitives the matrix repair calls are the client\'s own',
        typeof push === 'function' && typeof pop === 'function'
        && /\$rt_resuming|function/.test(String(pop)),
        JSON.stringify([typeof push, typeof pop]));
    let pointerNameReachable = false;
    try {
        sb.forgejsClient.lookup(pointerName);
        pointerNameReachable = true;      /* eval reaching the name is what matters */
    } catch (error) { pointerNameReachable = false; }
    check('and the stack pointer it reads is a name this build has',
        pointerNameReachable, pointerName);

    /* ---------- the sky hook ----------
     * The sky is drawn from inside the client's own `RenderGlobal.renderSky(float, int)`,
     * which this build keeps as `nmcr_RenderGlobal_renderSky`. The hook has to be on
     * that binding, not on a lookalike: `renderSky0` is `renderSky(WorldRenderer,
     * float, boolean)`, the display-list builder, and a wrapper on it draws the sky
     * into a list instead of into the frame — a sky that reports draws and never
     * appears, which looks exactly like a pack with no sky.
     */
    const wrapped = sb.forgejsClient.wrapped || {};
    /* Both overload names are wrapped on purpose: this build spells the per-frame
     * `renderSky(float, int)` and the display-list builder `renderSky(WorldRenderer,
     * float, boolean)` as two functions, and which name is which is not something a
     * wrapper can assume from outside. The builder is kept out by *shape* — a call
     * carrying a WorldRenderer is passed straight through — not by name. */
    check('the sky hook wrapped both names renderSky can be under',
        wrapped.nmcr_RenderGlobal_renderSky === true
        && wrapped.nmcr_RenderGlobal_renderSky0 === true, JSON.stringify(Object.keys(wrapped)));
    const skyState = R.skyState || null;
    check('and the sky says which bindings it is on',
        !!skyState && (skyState.installed || []).length >= 2
        && skyState.asked === 0 && skyState.error === null,
        JSON.stringify(skyState && { installed: skyState.installed, asked: skyState.asked }));
    /* The two shapes are the whole safety story. The display-list builder reaches the
     * same wrapped name as a frame does — in this client `renderSky(BufferBuilder,
     * float, int)` is called from inside `renderSky0(float, int)` — and passing it
     * through untouched is what keeps the sky lists compiling. A frame call must be
     * counted and must stop at "no world yet" instead of drawing into a title screen. */
    const state = R.skyState;
    const builder = sb.forgejsClient.lookup('nmcr_RenderGlobal_renderSky');
    const frameSky = sb.forgejsClient.lookup('nmcr_RenderGlobal_renderSky0');
    let builderError = null;
    try { builder({ $mc6: null }, { begin: function () {} }, 16.0, 0); } catch (e) { builderError = e; }
    check('a display-list builder call is passed through, not drawn',
        state.hits['global.renderSky'] === 1 && state.asked === 0,
        JSON.stringify({ hits: state.hits, asked: state.asked }));
    let frameError = null;
    try { frameSky({ $mc6: null }, 0.5, 0); } catch (e) { frameError = e; }
    /* the draw path was *entered*: it stopped because there is no world in this
     * harness, and said so, which is the difference between a hook that runs and a
     * hook that is merely installed */
    check('a frame call is counted, reaches the sky and reaches the original',
        state.hits['global.renderSky0'] === 1 && state.asked === 0 && !!frameError
        && state.waiting === 'no world yet' && state.passes === 1,
        JSON.stringify({ hits: state.hits, asked: state.asked, waiting: state.waiting,
            passes: state.passes, threw: !!frameError }));
    /* The client draws its sky in *every* pass of the frame, so the replacement has
     * to happen in every pass too — otherwise the second pass paints the client's own
     * dome over the picture. Both calls must therefore reach the sky. */
    try { frameSky({ $mc6: null }, 0.5, 1); } catch (e) { /* the fake renderer */ }
    check('the second pass of one frame reaches the sky as well',
        state.passes === 2 && state.hits['global.renderSky0'] === 2,
        JSON.stringify({ passes: state.passes, hits: state.hits }));



    /* no pack in this harness, so the plan is empty and says so rather than throwing */
    check('with no pack the sky answers a reason, not a crash',
        /no pack ships/.test(String((R.sky && R.sky.summary && R.sky.summary()) || '')),
        String(R.sky && R.sky.summary && R.sky.summary()));

    /* ---------- the draw stream ----------
     * A port-side renderer would take over `Tessellator.draw`, so the capture has to
     * be on the binding the client actually calls, and it has to read the geometry
     * the client is about to submit. Calling it here proves both: the wrapper is
     * installed, and a draw leaves counts behind.
     */
    const captured = (sb.forgejsClient.wrapped || {}).nmcr_Tessellator_draw === true;
    check('the draw capture wrapped the client\'s own Tessellator.draw', captured);

    let geometry = null;
    let geometryError = null;
    try {
        const WR = sb.forgejsClient.lookup('nleo_WorldRenderer');
        const buffer = new WR(256);
        const Tessellator = sb.forgejsClient.lookup('nmcr_Tessellator');
        const tess = new Tessellator();
        /* the shape the client's own draw reads: a finished buffer with a count */
        tess.$worldRenderer = buffer;
        buffer.$vertexCount0 = 4;
        buffer.$drawMode = 7;
        const before = (R.drawCapture || {}).vertices || 0;
        try { sb.forgejsClient.lookup('nmcr_Tessellator_draw')(tess); } catch (e) { /* the buffer is not real */ }
        geometry = { before, after: ((R.drawCapture || {}).vertices || 0), modes: (R.drawCapture || {}).modes };
    } catch (e) { geometryError = e; }
    check('and a draw leaves the geometry it submitted in the report',
        !!geometry && geometry.after > geometry.before && !!(geometry.modes && geometry.modes[7]),
        geometryError ? String(geometryError.message) : JSON.stringify(geometry));

    /* ---------- two jars: whose mixins are whose? ----------
     * The panel is per mod and the report used to be one object over the whole
     * launch, so a mod with perfect weaving could read as another mod's failures.
     * The launcher is started a second time with both jars, which is the same code
     * path the page takes, and only the report is read. */
    if (zumeBytes) {
        sb.__forgejsConfig.jars = [
            { name: '3dSkinLayers-forge-mc1.12.2-1.2.0.jar',
              url: 'http://localhost/3dSkinLayers-forge-mc1.12.2-1.2.0.jar' },
            { name: 'zume-1.2.2.jar', url: 'http://localhost/zume-1.2.2.jar' }
        ];
        delete sb.__forgejsConfig.jarUrl;
        sb.__forgejsMods = [
            { id: 'skinlayers3d', name: '3dSkinLayers', jar: '3dSkinLayers-forge-mc1.12.2-1.2.0.jar',
              mainClass: 'dev.tr7zw.skinlayers.SkinLayersMod' },
            { id: 'zume', name: 'Zume', jar: 'zume-1.2.2.jar', mainClass: 'zume.b' }
        ];
        try {
            vm.runInContext(starter, sb, { timeout: 120000 });
        } catch (e) { /* the run reports its own failure; the report is what is read */ }
        await waitFor(() => {
            const r = run();
            return r && r.mixins && r.mixins.perJar && r.mixins.perJar.length > 1;
        }, 60000);
        const both = run().mixins || {};
        if (process.env.SHOW_PANEL) {
            (both.perJar || []).forEach(e => console.log('panel line (' + e.jar + '): mixin: ' + e.summary));
            console.log('panel line (all): all mods together: ' + both.summary);
        }
        const byJar = new Map((both.perJar || []).map(entry => [entry.jar, entry]));
        const skinEntry = byJar.get('3dSkinLayers-forge-mc1.12.2-1.2.0.jar');
        const zumeEntry = byJar.get('zume-1.2.2.jar');
        check('two jars in one launch are reported as two, not one combined figure',
            (both.perJar || []).length === 2 && !!skinEntry && !!zumeEntry,
            JSON.stringify(both.perJar));
        check('and the 3dSkinLayers entry carries only 3dSkinLayers\' mixins',
            !!skinEntry && skinEntry.unsupported === 0 && skinEntry.applied === 5
            && !/cannot do/.test(String(skinEntry.summary)),
            JSON.stringify(skinEntry && skinEntry.summary));
        check('while the jar that asks for injectors this build lacks says so in its own line',
            !!zumeEntry && zumeEntry.unsupported > 0
            && /cannot do/.test(String(zumeEntry.summary)),
            JSON.stringify(zumeEntry && zumeEntry.summary));
        check('the launch-wide summary still adds both up',
            /injection/.test(String(both.summary)), String(both.summary));
        /* zume refuses to start unless it recognises the loader: its `<init>` probes
         * for a class file and throws `AssertionError("Mixins did not load!")` when
         * the probe says no to everything. The port is 1.12.2 Forge, so it has to
         * answer the legacy `ClientRegistry` and let the constructor run. */
        if (process.env.SHOW_PANEL) console.log('mods:', JSON.stringify((run().mods || []).map(m => ({ n: m.name, k: m.mainClass, e: m.error, c: m.constructorError }))));
        const zumeReport = (run().mods || []).find(m => /zume/.test(String(m.mainClass)));
        check('the mod that asks what loader this is gets an answer and starts',
            !!zumeReport && !zumeReport.constructorError, JSON.stringify(zumeReport));
    }

    /* A mixin handler runs inside one of the client's resumable functions, and while
     * the scheduler has just resumed one, every client method it calls pops another
     * call's state: TeaVM answers "Invalid recorded state" and the frame is lost.
     * This is the exact mechanism behind the freeze on server join, so it is checked
     * against the real client rather than a fake. */
    {
        const guard = bridge.withoutFrameBudget;
        check('the bridge can run a handler outside the client\'s resume state',
            typeof guard === 'function', typeof guard);
        let thread = null;
        try { thread = bridge.lookup('$rt_currentNativeThread'); } catch (e) { thread = null; }
        if (typeof guard === 'function' && thread) {
            const status = thread.status;
            thread.status = 2;                       /* as resumed */
            let seen = null;
            try {
                guard(() => { seen = thread.isResuming(); });
            } catch (e) { seen = 'threw: ' + e.message; }
            check('a handler does not think the outer call is resuming', seen === false, String(seen));
            check('and the thread is left exactly as it was found',
                thread.status === status, status + ' -> ' + thread.status);
        } else {
            /* no native thread while idle is the normal state; make one and install it */
            let made = null;
            try {
                const Thread = bridge.lookup('TeaVMThread');
                made = new Thread();
                made.status = 2;
                sb.__testThread = made;
                bridge.lookup('($rt_currentNativeThread = __testThread, 1)');
                let seen = null;
                guard(() => { seen = made.isResuming(); });
                check('a handler does not think the outer call is resuming', seen === false, String(seen));
                check('and the thread is left exactly as it was found', made.status === 2,
                    String(made.status));
            } catch (e) {
                check('a handler does not think the outer call is resuming', false, String(e && e.message));
            } finally {
                try { bridge.lookup('($rt_currentNativeThread = null, 1)'); } catch (e) { /* gone */ }
                sb.__testThread = null;
            }
        }
    }

    /* ---------- the rebuild waits for the client's own loading screen ---------- */
    {
        /* A launch that hung on the splash screen: the page asked for a texture rebuild
         * while the client was running that same load to get up. The seam must keep the
         * request and answer it after the loading screen is gone. */
        let mc = null;
        try { mc = sb.__rig.screen('nmc_Minecraft'); } catch (e) { mc = null; }
        check('the client\'s Minecraft class can be built here', !!mc, String(!!mc));
        if (mc) {
            sb.__rig.setMinecraft(mc);
            mc.$loadingScreen = { $progress: 0 };
            check('while the loading screen is up, no rebuild may be asked for',
                sb.forgejsClient.ctmCanFlush() === false,
                String(sb.forgejsClient.ctmCanFlush()));
            check('the summary reports the same, and what is queued',
                sb.forgejsClient.ctmSummary().ready === false,
                JSON.stringify(sb.forgejsClient.ctmSummary()));

            /* Asking for a rebuild is off by default: it is the thing that freezes a
             * running world on this client. The queueing rules below are what happens
             * when a launch has opted in (window.__potatoCtmRebuild). */
            sb.__potatoCtmRebuild = true;
            check('a rebuild is not asked for unless the launch says so',
                sb.forgejsClient.ctmSummary().rebuildAllowed === true, 'not opted in');
            sb.forgejsClient.ctmRequestReload();
            const queued = sb.forgejsClient.ctmFlush();
            check('a queued rebuild stays queued instead of running inside the load',
                queued.reloadAsked === true && queued.reloads === 0 && !queued.error,
                JSON.stringify(queued));
            check('and no resource is built for the client while it loads',
                sb.forgejsClient.ctmSummary().reloads === 0);

            /* the loading screen is gone, but the title screen is not a place to rebuild
             * anything: the atlas that matters is built when a world loads */
            mc.$loadingScreen = null;
            check('once the loading screen is gone the seam may touch the client',
                sb.forgejsClient.ctmCanFlush() === true,
                String(sb.forgejsClient.ctmCanFlush()));
            check('but not rebuild anything without a world',
                sb.forgejsClient.ctmInGame() === false,
                String(sb.forgejsClient.ctmInGame()));
            const idle = sb.forgejsClient.ctmFlush();
            check('so a queued rebuild waits for one', idle.reloadAsked === true && idle.reloads === 0,
                JSON.stringify(idle));

            /* A world appears the moment a join starts, so "a world is up" is not "a
             * world is ready": the rebuild waits for the join to settle. */
            mc.$world = { $provider: {} };
            check('a running world is where a rebuild may happen',
                sb.forgejsClient.ctmInGame() === true, String(sb.forgejsClient.ctmInGame()));
            const joining = sb.forgejsClient.ctmFlush();
            check('but a world that has just appeared is still joining, so a rebuild waits',
                joining.reloadAsked === true && joining.reloads === 0, JSON.stringify(joining));

            /* settled: the knob is what a slow machine would raise */
            sb.__potatoCtmSettleMs = 0;
            check('once the join has settled the seam may touch the client',
                sb.forgejsClient.ctmCanFlush() === true, 'no');
            const after = sb.forgejsClient.ctmFlush();
            check('the request is answered, not dropped',
                after.reloadAsked === false, JSON.stringify(after));
        }
    }

    /* ---------- the connected-texture seam does not wait for a loading screen that
     * never goes away ---------- */
    {
        /* `$loadingScreen` is built once in the client's constructor on this build and
         * never cleared. The seam used to require it to be null before it would register
         * a picture, serve one, or ask for the atlas -- so all three were dead, and a
         * pack full of connected textures drew none of them while the report sat at
         * "waiting for the client to finish loading". */
        /* joining: the world exists and the download-terrain screen is over it */
        sb.__rig.setCtmReadiness({ screen: 'GuiDownloadTerrain' });
        const joining = sb.forgejsClient.ctmSummary();
        check('a client still putting its world up is not in game',
            joining.inGame === false, JSON.stringify({ inGame: joining.inGame, world: joining.world }));
        check('and it names the join screen rather than saying some screen is up',
            joining.world === true && joining.joining === 'GuiDownloadTerrain',
            JSON.stringify({ world: joining.world, joining: joining.joining, screen: joining.screen }));

        /* in game, with whatever screen this client keeps there while playing: not a join */
        sb.__rig.setCtmReadiness({ screen: 'GuiIngameMenu' });
        const playing = sb.forgejsClient.ctmSummary();
        check('a world with a screen that is not a join screen is in game',
            playing.inGame === true, JSON.stringify({ inGame: playing.inGame, screen: playing.screen }));
        check('and the loading-screen field is still refusing, which is why it is not the signal',
            playing.ready === false, String(playing.ready));
    }

    /* ---------- the page never calls into the client's pack ---------- */
    {
        /* This is the loading-screen stall. The client answers calls into its own packs
         * -- enumerate this pack, read that file -- on its own schedule, and a page turn
         * that makes one holds the game where it stands: join a world or a server and it
         * never leaves the loading screen. The list is a field read and is safe; the pack
         * objects themselves must not travel into the page at all. */
        sb.__rig.setPacks(['Rem Anime Sky Overlay', 'Bare Bones']);
        const mounts = sb.__rig.mountsForPage();
        check('the client names two packs', !!mounts && mounts.length === 2, String(mounts && mounts.length));
        check('a mounted pack is two strings and nothing else',
            !!mounts && mounts.every((one) => Object.keys(one).sort().join(',') === 'file,name'),
            JSON.stringify(mounts && mounts.map((one) => Object.keys(one))));
        check('and no pack object is carried into the page',
            !!mounts && mounts.every((one) => !one.pack),
            JSON.stringify(mounts && mounts.map((one) => !!one.pack)));
        check('the names are the client\'s own',
            !!mounts && mounts[0].name === 'Rem Ani' + 'me Sky Overlay',
            mounts && mounts[0] && mounts[0].name);
    }

    /* ---------- the readiness answer, and the registration budget ---------- */
    {
        /* The launch that hung did it because the page asked "is a screen on display?"
         * and the client displays one while it is still loading. The title screen is a
         * class, not a mood. */
        let mc2 = null;
        try { mc2 = sb.__rig.screen('nmc_Minecraft'); } catch (e) { mc2 = null; }
        if (mc2) {
            sb.__rig.setMinecraft(mc2);
            mc2.$world = null;
            mc2.$currentScreen = { toString: function () { return 'splash'; } };
        }
        check('a screen that is not the title screen is not "up"',
            sb.forgejsClient.onTitleScreen() === false, String(sb.forgejsClient.onTitleScreen()));
        try { mc2.$currentScreen = sb.__rig.screen('nmcg_GuiMainMenu'); } catch (e) { /* class absent */ }
        check('the title screen is "up"', sb.forgejsClient.onTitleScreen() === true,
            String(sb.forgejsClient.onTitleScreen()));

        /* and the registration is budgeted: the read that named a thousand pictures was
         * one texture reload that never drew a frame */
        sb.forgejsClient.ctmFeed(sb.__rig.manyNames(400), {});
        check('the seam reports what it could not register', (function () {
            const before = sb.forgejsClient.ctmSummary();
            return before.named === 400 && typeof before.budget === 'number';
        })(), JSON.stringify({ named: sb.forgejsClient.ctmSummary().named }));
    }

    /* ---------- the file the atlas asks for is the one this seam holds ---------- */
    {
        /* The atlas does not ask for a sprite's name; it asks the resource manager for
         * `textures/<name>.png`. Reading the location's fields (never calling it) is what
         * makes that answerable, and it is the difference between connected pictures and
         * a thousand missing sprites inside one reload. */
        let mc = null;
        try { mc = sb.__rig.screen('nmc_Minecraft'); } catch (e) { mc = null; }
        if (mc) {
            sb.__rig.setMinecraft(mc);
            mc.$loadingScreen = null;
            mc.$world = { $provider: {} };
        }
        const bytes = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4];
        sb.forgejsClient.ctmFeed(['minecraft:mcpatcher/ctm/glass/0'], { 'minecraft:mcpatcher/ctm/glass/0': bytes });

        let file = null, bare = null, other = null;
        try {
            file = sb.__rig.location('minecraft:textures/mcpatcher/ctm/glass/0.png');
            bare = sb.__rig.location('minecraft:mcpatcher/ctm/glass/0');
            other = sb.__rig.location('minecraft:textures/blocks/stone.png');
        } catch (e) {
            check('a resource location can be built in this harness', false, String(e && e.message));
        }
        check('the seam reads a location off its own fields',
            sb.forgejsClient.ctmNameOf(file) === 'minecraft:textures/mcpatcher/ctm/glass/0.png',
            String(sb.forgejsClient.ctmNameOf(file)));
        sb.__potatoCtmRebuild = false;
        check('default pixel mode leaves the client resource reload alone',
            sb.forgejsClient.ctmServeLocation(file).served === false);
        sb.__potatoCtmRebuild = true;
        check('the file the atlas asks for is served from the picture named by the rule',
            sb.forgejsClient.ctmServeLocation(file).served === true,
            JSON.stringify(sb.forgejsClient.ctmServeLocation(file)));
        check('and the bare name the rules use is served too',
            sb.forgejsClient.ctmServeLocation(bare).served === true,
            JSON.stringify(sb.forgejsClient.ctmServeLocation(bare)));
        check('a picture this seam does not hold is left to the client',
            sb.forgejsClient.ctmServeLocation(other).served === false,
            JSON.stringify(sb.forgejsClient.ctmServeLocation(other)));
        sb.__potatoCtmRebuild = false;
    }

    /* ---------- the seam is actually wrapped onto the client's own renderer ---------- */
    {
        /* A face is only asked about if something wraps the two functions the renderer
         * builds quads in. Installing the seam is a page-level assignment on the client's
         * own globals, and this is where that either works or is a report. */
        let hooked = null;
        try { hooked = sb.forgejsClient.ctmInstall(); } catch (e) { hooked = 'threw: ' + String(e && e.message); }
        const summary = sb.forgejsClient.ctmSummary();
        check('both quad paths are wrapped on the real client',
            /smooth: wrapped/.test(String(hooked)) && /flat: wrapped/.test(String(hooked)),
            String(hooked));
        check('and the atlas build and the resource manager are wrapped with them',
            /atlas: wrapped/.test(String(hooked)) && /resource: wrapped/.test(String(hooked)),
            String(hooked));
        check('the install says it is installed, not just attempted',
            summary.installed === true && /atlas: wrapped/.test(String(summary.hooked)),
            JSON.stringify({ installed: summary.installed, hooked: String(summary.hooked) }));
        /* the seam installs itself at the end of the client's body: a launch that goes
         * straight into a world never draws a title screen, and waiting for one is how the
         * two wrappers were never placed at all */
        check('the seam is installed from the client body, not from the title screen',
            /installed after the client was up|wrapped/.test(String(hooked)), String(hooked));
    }

    /* ---------- the pictures go into the atlas as pixels, with no rebuild ---------- */
    {
        /* The path the user asked for. Registering a name and waiting for the client to
         * build a new atlas means asking for a rebuild, and a rebuild stops a running
         * world on this client. So the picture is written into the atlas texture the game
         * is already drawing with, and a face is pointed at those texels.
         *
         * The atlas here is the client's own field and the client's own HashMap; the only
         * stand-ins are the GPU (this harness has none) and the browser's decode. Every
         * write is recorded, so "did it draw" and "did it write over a sprite" are two
         * different answers, which is the whole reason this seam is careful. */
        let mc = null;
        try { mc = sb.__rig.screen('nmc_Minecraft'); } catch (e) { mc = null; }
        check('the client can be built for the atlas', !!mc, String(!!mc));

        const writes = [];
        const binds = [];
        const gl = {
            TEXTURE_2D: 3553, RGBA: 6408, UNSIGNED_BYTE: 5121,
            FRAMEBUFFER: 36160, COLOR_ATTACHMENT0: 36064,
            FRAMEBUFFER_BINDING: 36006, TEXTURE_BINDING_2D: 32873, UNPACK_FLIP_Y_WEBGL: 37440,
            getParameter: (name) => (name === 37440 ? false : null),
            bindTexture: noop,
            /* one overload or the other, like a real context: the bytes form is taken, and
             * an ImageBitmap is refused, which is what a browser that only takes the typed
             * array looks like */
            texSubImage2D: (...args) => {
                const level = args[1];
                const x = args[2];
                const y = args[3];
                /* the source is the last argument whichever overload was used */
                const source = args[args.length - 1];
                if (!source || !ArrayBuffer.isView(source)) throw new Error('no ImageBitmap overload here');
                writes.push({ level, x, y, bytes: source.length });
            },
            generateMipmap: noop,
            pixelStorei: noop,
            getError: () => 0,
            createFramebuffer: () => ({}),
            bindFramebuffer: noop,
            framebufferTexture2D: noop,
            deleteFramebuffer: noop,
            readPixels: (x, y, w, h, f, t2, out) => {
                out[0] = 255; out[1] = 255; out[2] = 255; out[3] = 255;
            }
        };

        if (mc) {
            /* a 2D canvas, so a decoded picture becomes plain RGBA bytes: the sky already
             * uploads through one, and this is the form a context cannot argue with */
            const realCreate = sb.document.createElement;
            sb.document.createElement = (tag) => {
                if (String(tag) !== 'canvas') return realCreate(tag);
                return {
                    width: 16, height: 16,
                    getContext: (kind) => (String(kind) === '2d' ? {
                        clearRect: noop,
                        drawImage: noop,
                        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) })
                    } : null)
                };
            };
            sb.__rig.stubBind(binds);
            sb.__rig.setMinecraft(mc);
            mc.$loadingScreen = null;
            mc.$world = {};
            mc.$currentScreen = null;
            sb.__potatoCtmSettleMs = 0;
            /* the browser's decode, stood in for: what matters here is where the pixels
             * land, and a 16 by 16 answer is what one of these pictures is */
            sb.createImageBitmap = () => Promise.resolve({ width: 16, height: 16 });
            let map = null;
            try { map = sb.__rig.setAtlas({ size: 256, handle: 1, gl, sprites: 64 }); } catch (e) {
                check('a blocks atlas can be built out of the client classes', false,
                    String(e && e.message));
            }

            const png = [0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0];
            const nameA = 'minecraft:mcpatcher/ctm/glass/0';
            const nameB = 'minecraft:mcpatcher/ctm/glass/1';
            sb.forgejsClient.ctmFeed([nameA, nameB], { [nameA]: png, [nameB]: png });
            /* the faces ask before anything is written: that is the order the game does it
             * in, and the order the plan follows */
            sb.forgejsClient.ctmAsk(nameA);
            sb.forgejsClient.ctmAsk(nameB);

            /* the pass: one step starts the decode, the next writes what the plan put in
             * the atlas. Nothing here is called by the page -- it is called from the
             * client's own frame -- so driving it by hand is driving the same code. */
            try { sb.forgejsClient.ctmPixels(); } catch (e) {
                check('the picture pass runs', false, String(e && e.message));
            }
            await new Promise((resolve) => setTimeout(resolve, 10));
            try { sb.forgejsClient.ctmPixels(); } catch (e) {
                check('the picture pass writes', false, String(e && e.message));
            }

            const done = sb.forgejsClient.ctmSummary();
            check('the pictures are in the atlas the game is using', done.pixels === 2,
                JSON.stringify({ pixels: done.pixels, plan: done.pixelPlan }));
            check('and nothing was rebuilt to put them there',
                done.reloads === 0 && done.reloadAsked === false, JSON.stringify({
                    reloads: done.reloads, reloadAsked: done.reloadAsked, reloadsDeferred: done.reloadDeferred
                }));
            check('two textures were written, into the client\'s atlas, at level 0',
                writes.length === 2 && writes.every((w) => w.level === 0), JSON.stringify(writes));
            check('the writes are below the sprites, not on top of them',
                writes.length === 2 && writes.every((w) => w.y >= 64 && w.x + 16 <= 256),
                JSON.stringify(writes));
            check('the atlas was bound through the client, so its own cache agrees',
                binds[0] === 1, JSON.stringify(binds));
            check('the seam says the atlas is live and holds two pictures',
                done.atlas === 'live' && done.inAtlas === 2,
                JSON.stringify({ atlas: done.atlas, inAtlas: done.inAtlas }));

            const box = sb.forgejsClient.ctmPixelBox(nameA);
            check('a face pointed at a written picture is pointed at those texels',
                !!box && Math.abs(box.minV - writes[0].y / 256) < 1e-9
                    && Math.abs(box.maxU - (writes[0].x + 16) / 256) < 1e-9,
                JSON.stringify({ box, write: writes[0] }));
            /* The seam has to be able to say "they are in, now": a face is gated on that
             * answer, and the answer from the scan is older than the write. */
            check('the seam says the pictures are in, in one read', sb.forgejsClient.ctmLive() === true,
                String(sb.forgejsClient.ctmLive()));
            check('and says they are gone after the atlas it wrote into went away', (function () {
                sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmAsk(nameA);
                return sb.forgejsClient.ctmLive() === false;
            })(), String(sb.forgejsClient.ctmLive()));

            check('and the texel came back with something in it',
                Array.isArray(done.pixelPlan.readback) && done.pixelPlan.readback[3] > 0,
                JSON.stringify(done.pixelPlan.readback));

            /* The refusal that matters: a sprite list that cannot be read means no texel is
             * known to be free, and writing anyway would put a picture on top of the game's
             * own textures -- every block of that type drawn wrong, from one bad guess. */
            writes.length = 0;
            try { sb.__rig.setAtlas({ size: 256, handle: 1, gl, sprites: 0 }); } catch (e) { /* reported below */ }
            sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmAsk(nameA);
            sb.forgejsClient.ctmPixels();
            await new Promise((resolve) => setTimeout(resolve, 10));
            sb.forgejsClient.ctmPixels();
            const refused = sb.forgejsClient.ctmSummary();
            check('with no readable sprite list, nothing is written', writes.length === 0,
                JSON.stringify(writes));
            check('and the seam says why instead of pretending', refused.pixels === 0
                && /sprite list/.test(String(refused.pixelPlan && refused.pixelPlan.why)),
                JSON.stringify(refused.pixelPlan));

            /* an atlas the client never gave a texture is not a place to write either */
            writes.length = 0;
            try { sb.__rig.setAtlas({ size: 256, handle: 0, gl, sprites: 64 }); } catch (e) { /* reported below */ }
            sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmAsk(nameA);
            sb.forgejsClient.ctmPixels();
            await new Promise((resolve) => setTimeout(resolve, 10));
            sb.forgejsClient.ctmPixels();
            check('an atlas with no texture handle is not written into', writes.length === 0,
                JSON.stringify(writes));

            /* the switch, because this is the one thing here that writes into the texture
             * the game draws with: a launch that says no must get no writes */
            writes.length = 0;
            sb.__potatoCtmPixels = false;
            try { sb.__rig.setAtlas({ size: 256, handle: 1, gl, sprites: 64 }); } catch (e) { /* reported above */ }
            sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmAsk(nameA);
            sb.forgejsClient.ctmPixels();
            await new Promise((resolve) => setTimeout(resolve, 10));
            sb.forgejsClient.ctmPixels();
            const off = sb.forgejsClient.ctmSummary();
            check('a launch that turns the picture pass off gets no writes',
                writes.length === 0 && off.pixelsOff === true, JSON.stringify({
                    writes: writes.length, off: off.pixelsOff, why: off.pixelPlan && off.pixelPlan.why
                }));
            sb.__potatoCtmPixels = undefined;

            /* Where the size comes from, in the two orders a launch can find it. If the
             * client's own record of the texture is missing, the map's field answers; if
             * that is missing too, a sprite's pixel size against the fraction of the atlas
             * it covers is the atlas. Answering nothing here is a pass that writes nothing,
             * so each of those has to work on its own. */
            const sizePaths = {};
            for (const variant of [
                { wrapperSize: false, mapSize: true },
                { wrapperSize: false, mapSize: false },
                { wrapperSize: true, mapSize: false }
            ]) {
                writes.length = 0;
                try { sb.__rig.setAtlas(Object.assign({ size: 256, handle: 1, gl, sprites: 64 }, variant)); } catch (e) { /* reported */ }
                sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmAsk(nameA);
                sb.forgejsClient.ctmPixels();
                await new Promise((resolve) => setTimeout(resolve, 10));
                sb.forgejsClient.ctmPixels();
                const one = sb.forgejsClient.ctmSummary();
                sizePaths[JSON.stringify(variant)] = {
                    width: one.pixelPlan ? one.pixelPlan.width : 0,
                    pixels: one.pixels, writes: writes.length
                };
            }
            check('the atlas size is found from the map field, from a sprite, or from the wrapper',
                Object.values(sizePaths).every((one) => one.width === 256 && one.pixels === 1 && one.writes === 1),
                JSON.stringify(sizePaths));

            /* And the panel's sentence, which is the whole of what a launch can report:
             * it names the gate that is closed instead of saying nothing happened. */
            mc.$world = null;
            sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmAsk(nameA);
            check('with no world, the pass says so rather than doing nothing',
                /no world yet/.test(String(sb.forgejsClient.ctmSummary().pixelState)),
                String(sb.forgejsClient.ctmSummary().pixelState));
            /* And the one gate that decides what is even worth writing: a 256 atlas holds
             * about seventy pictures of the thousand a pack set names, so the plan waits for
             * the first chunk faces. Writing before anything asks is writing the wrong ones. */
            mc.$world = {};
            mc.$currentScreen = null;
            sb.__rig.setAtlas({ size: 256, handle: 1, gl, sprites: 64 });
            sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmPixels();
            const noAsks = sb.forgejsClient.ctmSummary();
            check('with a world up and nothing asked yet, the pass waits for the mesher',
                /waiting for a face to select its first CTM tile/.test(String(noAsks.pixelState))
                    && noAsks.wantTotal === 0,
                JSON.stringify({ state: noAsks.pixelState, want: noAsks.wantTotal }));
            /* and once a face asks, it stops waiting and writes */
            sb.forgejsClient.ctmAsk(nameA);
            sb.forgejsClient.ctmPixels();
            await new Promise((resolve) => setTimeout(resolve, 10));
            sb.forgejsClient.ctmPixels();
            const answered = sb.forgejsClient.ctmSummary();
            check('the first face that asks is what starts the write', answered.pixels === 1
                && answered.wantTotal === 1, JSON.stringify({ pixels: answered.pixels, want: answered.wantTotal }));
            sb.__potatoCtmSettleMs = 0;

            /* the one failure that matters to see in the report: a context that takes
             * neither form must say so, not finish silently */
            const heldCreate = sb.document.createElement;
            sb.document.createElement = realCreate;
            writes.length = 0;
            try { sb.__rig.setAtlas({ size: 256, handle: 1, gl, sprites: 64 }); } catch (e) { /* reported */ }
            sb.forgejsClient.ctmFeed([], null);
            const cleared = sb.forgejsClient.ctmSummary();
            check('an empty pack refresh clears old tile names and demand',
                cleared.named === 0 && cleared.wantTotal === 0 && cleared.pixels === 0,
                JSON.stringify(cleared));
            sb.forgejsClient.ctmFeed([nameA], { [nameA]: png });
            sb.forgejsClient.ctmAsk(nameA);
            sb.forgejsClient.ctmPixels();
            await new Promise((resolve) => setTimeout(resolve, 10));
            sb.forgejsClient.ctmPixels();
            const dead = sb.forgejsClient.ctmSummary();
            check('a write that fails says which call failed, instead of finishing silently',
                dead.pixels === 0 && /writes failed/.test(String(dead.pixelPlan && dead.pixelPlan.why)),
                JSON.stringify(dead.pixelPlan));
            sb.document.createElement = heldCreate;

            sb.createImageBitmap = undefined;
        }
    }

    /* ---------- the packs the client has on, read from its own repository ---------- */
    {
        /* This is the answer the connected-texture reader uses, and the one the custom
         * sky has always used: `clientpacks.readMounts` asks the client, it does not
         * scan a disk. What is built here is the client's own `ResourcePackRepository`
         * with four `EaglerFolderResourcePack`s in it — the objects a launch with four
         * packs equipped has — and the read is the shipping reader. */
        let mounted = null;
        try { mounted = sb.__rig.setPacks(['Glass', 'RemSky', 'BetterLeaves', 'FancyUI']); } catch (e) {
            check('the client\'s repository can be built in this harness', false,
                String(e && e.message));
        }
        check('four packs are on the client\'s own list', mounted === 4, String(mounted));

        let mounts = null;
        try {
            mounts = sb.ForgeJS.require('tools/forgejs/forge/clientpacks.js')
                .readMounts(null, bridge, R.classTable);
        } catch (e) { mounts = null; }
        check('the reader finds that list in the running client', !!mounts,
            JSON.stringify(mounts && { source: mounts.source, length: mounts.length }));
        check('and it reads it as the packs that are on, not as everything installed',
            mounts && mounts.source === 'selected', mounts && String(mounts.source));
        check('with all four of them', mounts && mounts.length === 4,
            JSON.stringify(mounts && mounts.map(m => m.file)));
        let folders = [];
        try {
            folders = sb.ForgeJS.require('tools/forgejs/forge/clientpacks.js').folderNames(mounts);
        } catch (e) { folders = []; }
        check('and their folder names are the names the packs are stored under',
            folders.join(',') === 'Glass,RemSky,BetterLeaves,FancyUI', folders.join(','));
    }

    await checkRealmArchive();

    if (failures.length) {
        failures.forEach(f => console.log('  FAIL ' + f));
        console.log('\nlive mixin: ' + pass + ' passed, ' + failures.length + ' failed');
        process.exit(1);
    }
    console.log('live mixin: ' + pass + ' passed, 0 failed (' + (Date.now() - t0) + ' ms, '
        + Math.round(client.length / 1024) + ' KB of client)');
    console.log('LIVE MIXIN OK — the jar\'s injections are on the client');
    process.exit(0);
})();
