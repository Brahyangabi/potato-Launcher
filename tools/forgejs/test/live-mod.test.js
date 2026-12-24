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
const jei = process.argv.includes('--jei');
const jeiPreInit = jei && process.argv.includes('--preinit-only');
const jeiThroughInit = jei && process.argv.includes('--through-init');
let jeiTextures;
const jeiMod = { id:'jei',name:'Just Enough Items',jar:'jei_1.12.2-4.24.0.1043.jar',mainClass:'mezz.jei.JustEnoughItems' };
const appleMod = { id:'appleskin',name:'AppleSkin',jar:'AppleSkin-mc1.12-1.0.14.jar',mainClass:'squeek.appleskin.AppleSkin' };
const mod = jei ? jeiMod
    : { id:'appleskin',name:'AppleSkin',jar:'AppleSkin-mc1.12-1.0.14.jar',mainClass:'squeek.appleskin.AppleSkin' };
const JAR = path.join(ROOT, mod.jar);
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
    const decoder = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1])
        .find(script => script.includes('function eaglerDecode('));
    if (!decoder) throw new Error('the page has no inline Eagler decoder');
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
const srgText = fs.readFileSync(SRG, 'utf8');
const configs = new Map();
const fetched = [];

function pageFetch(url) {
    const text = String(url);
    fetched.push(text);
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
    workerScripts: ['runtime', 'jarMeta', 'starter'],
    jars: [{ name: mod.jar, url: 'http://localhost/' + mod.jar }],
    jarUrl: 'http://localhost/' + mod.jar,
    srgUrl: 'http://localhost/tools/forgejs/data/mcp-1.12.2.json',
    modClass: mod.mainClass
};
/* FORGEJS_BOTH loads the bundled pair together — the reported glitch only
 * appeared with JEI alongside another mod (AppleSkin ships with the instance) */
sb.__forgejsMods = process.env.FORGEJS_BOTH ? [appleMod, jeiMod] : [mod];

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
        + ' tick: function (done) { $rt_startThread(function () { nmc_Minecraft_runTick({}); }, done); },'
        + ' loadFixtureWorld: function (mc, world, done) { $rt_startThread(function () { nmc_Minecraft_loadWorld0(mc, world, null); }, done); },'
        + ' fillClientChunk: function (chunk, full, done) { $rt_startThread(function () { nmwc_Chunk_fillChunk(chunk, null, 1, full); }, done); },'
        + ' unloadClientChunk: function (chunk, done) { $rt_startThread(function () { nmwc_Chunk.prototype.$onChunkUnload.call(chunk); }, done); },'
        + ' tickUnstitchedModAtlas: function () { var atlas = new nmcrt_TextureMap(); atlas.$jar = "fixture.Atlas"; atlas.$copyColorFramebuffer = null; return atlas.$tick(); },'
        + ' bindFixtureTexture: function (location) { return nmcrt_TextureManager_bindTexture(null, location); },'
        + ' reloadFixtureModels: function (manager, done) { $rt_startThread(function () { nmcrbm_ModelManager_onResourceManagerReload({}, manager); }, done); },'
        + ' modelFixture: function (item, metadata, state, done) {'
        + ' var old = nmc_Minecraft_theMinecraft, atlas = { names: [] }, fallback = {}, manager = { $texMap: atlas, $defaultModel: fallback };'
        + ' nmc_Minecraft_theMinecraft = { $textureMapBlocks: atlas }; window.__fixtureQuad = new nmcrbm_BakedQuad(); '
        + ' $rt_startThread(function () { nmcrbm_ModelManager.prototype.$onResourceManagerReload.call(manager, {});'
        + ' var model = nmcr_ItemModelMesher_getItemModel({ $modelManager2: manager }, { $item0: item, $itemDamage: metadata });'
        + ' var quads = model.$getQuads(null, null, Long_ZERO);'
        + ' var blockModel = nmcr_BlockModelShapes_getModelForState({ $modelManager0: manager }, state);'
        + ' nmcr_RenderItem_renderItemModel({}, {}, model, { name: "GUI" }, false);'
        + ' return { model: model, block: blockModel, quad: quads.$array1.data[0], names: atlas.names, transform: window.__testTransform, selected: window.__testPerspectiveModel };'
        + ' }, function (result) { nmc_Minecraft_theMinecraft = old; done(result); }); },'
        + ' captureClientPayload: function (channel, bytes, done) {'
        + ' var oldGame = nmc_Minecraft_theMinecraft, oldSend = nmcn_NetHandlerPlayClient_sendPacket;'
        + ' nmc_Minecraft_theMinecraft = { $player: { $connection: {} } };'
        + ' nmcn_NetHandlerPlayClient_sendPacket = function (handler, packet) {'
        + ' try { var buf = nmnpc_CPacketCustomPayload_getBufferData(packet), count = nmn_PacketBuffer_readableBytes(buf), out = $rt_createByteArray(count);'
        + ' nmn_PacketBuffer_getBytes(buf, nmn_PacketBuffer_readerIndex(buf), out);'
        + ' done({ channel: $rt_ustr(nmnpc_CPacketCustomPayload_getChannelName(packet)), bytes: new Uint8Array(out.data) });'
        + ' } finally { nmc_Minecraft_theMinecraft = oldGame; nmcn_NetHandlerPlayClient_sendPacket = oldSend; } };'
        + ' window.forgejsClient.sendForgePayloadToServer(channel, bytes); },'
        + ' setKeyDown: function (fn) { nlei_PlatformInput_keyboardIsKeyDown = fn; return true; },'
        + ' workerBlob: function (text, suffix) { return nlesi_ClientPlatformSingleplayer_loadIntegratedServerSourceInline$js_body$_5({ text: text }, suffix); },'
        + ' handleWire: function (mc, wire) {'
        + ' var data = new Int8Array(wire); var buf = inb_Unpooled_buffer0($rt_createByteArrayFromData(data), data.length);'
        + ' buf.$writerIndex1 = data.length; var input = nmn_PacketBuffer__init_(buf);'
        + ' jnc_CoderResult__clinit_(); jl_Integer__clinit_(); nmn_EnumConnectionState_$callClinit(); nmn_EnumPacketDirection_$callClinit();'
        + ' var id = nmn_PacketBuffer_readVarIntFromBuffer(input);'
        + ' var packet = nmn_EnumConnectionState_getPacket(nmn_EnumConnectionState_PLAY, nmn_EnumPacketDirection_CLIENTBOUND, id);'
        + ' packet.$readPacketData(input); packet.$processPacket({ $gameController: mc }); },'
        + ' initTasks: function (mc) { mc.$scheduledTasks = ju_LinkedList__init_(); },'
        + ' drainTask: function (mc) { var next = ju_AbstractSequentialList_remove(mc.$scheduledTasks, 0);'
        + ' nmu_Util_runTask(next, nmc_Minecraft_LOGGER); },'
        + ' remoteForge: function (observe, refused) {'
        + ' var handler = new nmcn_NetHandlerPlayClient(), previousSend = nmcn_NetHandlerPlayClient_sendPacket;'
        + ' var previousClose = nles_WebSocketNetworkManager_closeChannel;'
        + ' handler.$netManager0 = new nles_WebSocketNetworkManager();'
        + ' nmcn_NetHandlerPlayClient_sendPacket = function (target, packet) {'
        + ' var buf = nmnpc_CPacketCustomPayload_getBufferData(packet), size = nmn_PacketBuffer_readableBytes(buf);'
        + ' var bytes = $rt_createByteArray(size); nmn_PacketBuffer_getBytes(buf, 0, bytes);'
        + ' observe(target === handler, $rt_ustr(nmnpc_CPacketCustomPayload_getChannelName(packet)), new Uint8Array(bytes.data)); };'
        + ' nles_WebSocketNetworkManager_closeChannel = function (net, reason) { refused(net === handler.$netManager0); };'
        + ' return { receive: function (channel, bytes) {'
        + ' var buf = inb_Unpooled_buffer0($rt_createByteArrayFromData(new Int8Array(bytes)), bytes.length);'
        + ' buf.$writerIndex1 = bytes.length;'
        + ' var packet = new nmnps_SPacketCustomPayload(); packet.$channel1 = $rt_str(channel);'
        + ' packet.$data13 = nmn_PacketBuffer__init_(buf); nmnps_SPacketCustomPayload_processPacket(packet, handler); },'
        + ' earlyJoin: function () { (new nmnps_SPacketJoinGame()).$processPacket(handler); },'
        + ' restore: function () { nmcn_NetHandlerPlayClient_sendPacket = previousSend; nles_WebSocketNetworkManager_closeChannel = previousClose; } }; },'
        + ' deliverPayload: function (mc, channel, bytes) {'
        + ' var buf = inb_Unpooled_buffer0($rt_createByteArrayFromData(new Int8Array(bytes)), bytes.length);'
        + ' buf.$readerIndex1 = 1; buf.$writerIndex1 = bytes.length;'
        + ' var packet = new nmnps_SPacketCustomPayload();'
        + ' packet.$channel1 = $rt_str(channel); packet.$data13 = nmn_PacketBuffer__init_(buf);'
        + ' nmnps_SPacketCustomPayload_processPacket(packet, { $gameController: mc });'
        + ' return nmn_PacketBuffer_readerIndex(packet.$data13); } };\n';
    const localGateRig = '\n;nlesi_ClientPlatformSingleplayer_startIntegratedServer = function (forced) {'
        + ' window.__localStarted = forced; };\n';
    // Keep the compiled call sites and thread stack, but replace the vanilla
    // bodies that require graphics, disk or a connected world in this VM.
    const lifecycleRig = `
        nmc_Minecraft_runTick = function () {
            if ($rt_resuming()) { $rt_nativeThread().status = 0; return; }
            $rt_suspend(function (resume) { setTimeout(resume, 0); });
        };
        nmc_Minecraft_loadWorld0 = function (mc, world) { mc.$theWorld = world; };
        nmwc_Chunk_fillChunk = function (chunk) {
            if ($rt_resuming()) { $rt_nativeThread().status = 0; chunk.decoded = true; return; }
            $rt_suspend(function (resume) { setTimeout(resume, 0); });
        };
        nmwc_Chunk_onChunkUnload = function () {};

        nmcrt_TextureManager_bindTexture = function (_, location) { return location.$cachedPointerType; };
        nmcrbm_ModelManager_onResourceManagerReload = function (manager, resources) {
            if (manager.$texMap) nmcrt_TextureMap_loadTextureAtlas(manager.$texMap, resources);
        };
        nmcrt_TextureMap_loadTextureAtlas = function () {};
        var realTextureMapRegisterSprite = nmcrt_TextureMap_registerSprite;
        nmcrt_TextureMap_registerSprite = function (atlas, loc) {
            if (atlas && atlas.names) { atlas.names.push($rt_ustr(loc.$toString())); return; }
            /* a mod's own atlas (JEI's JeiTextureMap) is a real TextureMap with no
             * fixture names: run the client's own registration for it */
            return realTextureMapRegisterSprite(atlas, loc);
        };
        nmcrt_TextureMap_getAtlasSprite = function (atlas, name) { return $rt_ustr(name); };
        nmcr_ItemModelMesher_getItemModel = function (mesher) { return mesher.$modelManager2.$defaultModel; };
        nmcr_BlockModelShapes_getModelForState = function (shapes) { return shapes.$modelManager0.$defaultModel; };
        nmcrbm_ItemTransformVec3f_DEFAULT = { $scale3: { $x1: 1, $y1: 1, $z1: 1 } };
        nmcr_RenderItem_renderItemModel = function (_, stack, model, type) {
            var transform = nmcrbm_ItemCameraTransforms_getTransform(model.$getItemCameraTransforms(), type);
            nmcrbm_ItemCameraTransforms_applyTransformSide(transform, false);
            window.__testPerspectiveModel = model.$isGui3d();
        };
        nlev_Matrix4f_determinant = function () { return 1; };
        nleo_GlStateManager_multMatrix = function (matrix) { window.__testTransform = matrix.$m03; };
    `;
    const localStart = '\n;window.__rig.startLocal = function (done) {'
        + ' $rt_startThread(function () { nlesi_ClientPlatformSingleplayer_startIntegratedServer(1); }, done); };\n';
    // The headless harness never calls main(), which eagerly initializes these
    // TeaVM classes before native texture constructors can use the logger.
    const earlyJavaStatics = jei ? '\nju_GregorianCalendar__clinit_(); otcit_DateTimeZoneProvider__clinit_();\n' : '';
    /* a stand-in for the fork's renderer, spliced in before the epilogue so the
     * frame-tick capture wraps *this*: the real one needs WebGL, and the wrap's
     * job is only to forward what it is handed */
    const frameRig = '\n;window.__frameProbe = {};\n'
        + 'nmcr_EntityRenderer_updateCameraAndRender = function ($this, $partialTicks, $nanoTime) {\n'
        + '      window.__frameProbe.args = [$this, $partialTicks, $nanoTime];\n'
        + '      return $partialTicks;\n'
        + '    };\n';
    vm.runInContext(client.slice(0, at) + localGateRig + lifecycleRig + frameRig + epilogue + rig + localStart + earlyJavaStatics + client.slice(at), sb, { timeout: 180000 });
    if (jei) {
        // Use the compiled texture manager and its real maps. Only the outer
        // Minecraft instance is skeletal: headless tests do not start WebGL.
        const lookup = sb.forgejsClient.lookup;
        const resources = lookup('nmcr_SimpleReloadableResourceManager__init_0')(null);
        const textures = jeiTextures = lookup('nmcrt_TextureManager__init_0')(resources);
        const minecraft = new (lookup('nmc_Minecraft'))();
        minecraft.$renderEngine = textures;
        minecraft.$mcResourceManager = resources;
        sb.__rig.setMinecraft(minecraft);
        /* The headless harness never runs startGame, so the boot marker the page
         * sets would stay false and the loader would take its fixture path. The
         * instance above is exactly what a booted client leaves behind — mark the
         * boot entered so the phases take the production route: wait for the
         * TextureManager, then hold loadComplete for the first texture stitch. */
        if (sb.forgejsClient && sb.forgejsClient.clientBoot) sb.forgejsClient.clientBoot.entered = true;
    }
    /* The headless harness never runs main(), so the production wait for the
     * boot marker would sit out its whole timeout before loading: declare that
     * this sandbox's client never boots. The entered flip above still takes the
     * production route — the marker is checked first. */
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

(async () => {
    const run = () => sb.__forgejsRun || {};
    /* loadComplete waits for the first TextureStitchEvent before it runs (that
     * is what JEI's loadComplete reads). The harness has no native resource
     * reload, so once the wait is visible, drive the rig's ModelManager seam:
     * it reaches the wrapped TextureMap.loadTextureAtlas and fires Pre/Post. */
    let droveStitch = false;
    const stitchDriver = jei ? setInterval(() => {
        const r = run();
        const waiting = r && (r.log || []).some(line => line.indexOf('waiting for the first texture stitch') >= 0);
        if (droveStitch || !waiting) return;
        droveStitch = true;
        clearInterval(stitchDriver);
        /* the epilogue exposes the stitch seam the native TextureMap wrap calls:
         * firing it here is exactly what a resource reload would do */
        const stitchBridge = sb.forgejsClient || {};
        if (typeof stitchBridge.fireTextureStitch === 'function') {
            stitchBridge.fireTextureStitch('Pre', { names: [] });
            stitchBridge.fireTextureStitch('Post', { names: [] });
        } else {
            console.log('driver: forgejsClient.fireTextureStitch is missing');
        }
    }, 100) : null;
    if (stitchDriver && stitchDriver.unref) stitchDriver.unref();
    await waitFor(() => {
        const r = run();
        return r && (r.ok === true || r.error || r.stage === 'hud');
    }, 60000);

    const R = run();
    const bridge = sb.forgejsClient || {};
    if (jei) {
        const result = (R.mods || []).find(entry => entry.id === mod.id);
        const tickables = jeiTextures ? bridge.lookup('ju_ArrayList_size')(jeiTextures.$listTickables) : 0;
        const busLast = sb.__forgejsRuntime?.bus?.lastFailure;
        console.log(JSON.stringify({ stage:R.stage, error:R.error, mod:result, nativeTickableTextures:tickables,
            stitches:R.textureStitches || null,
            busLast:busLast ? { event:busLast.event, error:String(busLast.error && busLast.error.message || busLast.error),
                stack:String(busLast.error && busLast.error.stack || '').split('\n').slice(0, 6) } : null,
            recentCalls:sb.__forgejsJarModule?.calls.slice(-8), wanted:R.wanted?.slice(0,8), log:R.log?.slice(-12) },null,2));
        /* JEI ships lang files, so the page's jar-language pass runs for it: the
         * LanguageMap read has to be wrapped, and a key the jar holds has to
         * answer without the native map (this probe passes a null receiver,
         * which the native read would not survive). AppleSkin carries no lang
         * files, so the pass never runs there and neither does this. The jei
         * branch returns before the summary, so these two are reported here. */
        const langFailures = failures.length;
        check('the page wrapped the language read for the jar keys',
            !!(bridge.wrapped && bridge.wrapped['nmutt_LanguageMap_tryTranslateKey']),
            String(Object.keys(bridge.wrapped || {}).join(',')));
        const tryKey = bridge.lookup('nmutt_LanguageMap_tryTranslateKey');
        let jarAnswer = null, jarAnswerError = null;
        try {
            jarAnswer = typeof tryKey === 'function' ? tryKey(null, 'jei.tooltip.show.recipes') : 'missing';
        } catch (error) { jarAnswerError = String(error); }
        check('a key the jar holds answers from the jar',
            jarAnswer !== null && jarAnswer !== 'missing' && jarAnswerError === null,
            jarAnswerError || (jarAnswer && jarAnswer.$characters
                ? String.fromCharCode.apply(null, jarAnswer.$characters.data)
                : String(jarAnswer)));
        if (failures.length > langFailures) {
            failures.slice(langFailures).forEach(f => console.error('  FAIL ' + f));
            process.exitCode = 1;
        }
        if (jeiThroughInit) {
            if (loadError || !result?.completedPhases?.includes('preInit') || !result.completedPhases.includes('init') || tickables < 1) {
                console.error('JEI initialization or native tickable-texture registration did not complete.');
                process.exitCode = 1;
            } else {
                /* the reported regression: loadComplete NPE'd because it ran
                 * before TextureStitchEvent.Pre had set JEI's Textures. The fix
                 * holds the event for the stitch; JEI's own starter.start then
                 * needs a fully initialised game, which this headless harness
                 * does not have — anything but the NPE is out of this check. */
                const waitedForStitch = (R.log || []).some(line => line.indexOf('waiting for the first texture stitch') >= 0);
                const npe = !!result.error && /NullPointerException/.test(result.error);
                if (!waitedForStitch || npe) {
                    console.error('JEI loadComplete ordering regression: '
                        + (waitedForStitch ? '' : 'the stitch wait never engaged; ')
                        + (result.error || 'loadComplete missing from completed phases'));
                    process.exitCode = 1;
                } else if (result.error) {
                    console.log('JEI loadComplete ran after the first texture stitch without the NullPointerException'
                        + ' (its starter then needs a full game: ' + result.error + ').');
                } else console.log('JEI preInit, init and loadComplete passed; loadComplete waited for the first texture stitch. Recipe UI not covered.');
            }
            return;
        }
        if (jeiPreInit) {
            if (loadError || !result?.completedPhases?.includes('preInit')) {
                console.error('JEI preInit regression: the callback did not complete.');
                process.exitCode = 1;
            } else console.log('JEI preInit passed; init and recipe UI are not covered by this check.');
            return;
        }
        if (loadError || !R.ok || R.error || !result || result.error || !(result.calls > 0)) {
            console.error('JEI did not complete ForgeJS startup. This test does not exercise the recipe UI.');
            process.exitCode = 1;
        } else console.log('JEI completed ForgeJS startup; recipe UI not exercised.');
        return;
    }


    check('the client loads with the epilogue spliced in', loadError === null, loadError && loadError.message);
    let atlasTickError;
    try { sb.__rig.tickUnstitchedModAtlas(); } catch (error) { atlasTickError = error; }
    check('native texture tick defers an unstitched interpreted atlas', !atlasTickError, atlasTickError?.message);
    check('the epilogue publishes a symbol lookup', typeof bridge.lookup === 'function');
    check('and it finds the client own functions by name',
        typeof bridge.lookup('nleo_GlStateManager_enableBlend') === 'function',
        String(typeof bridge.lookup('nleo_GlStateManager_enableBlend')));
    /* The two things a jar's call depends on, against the client's *real* functions.
     *
     * A client method is a scope function whose receiver is its first parameter
     * (`nmep_EntityPlayer_getFoodStats($this)`), so a call that drops it is a raw
     * TypeError about the first field the method touches — which is exactly what a
     * launch reported (`stopped at Cannot read properties of undefined (reading
     * '$foodStats')`) before the seam handed the receiver over. */
    const foodStats = { $foodLevel: 20, $foodSaturationLevel: 5, $foodExhaustionLevel: 2.5 };
    const player = { $foodStats: foodStats };
    const getFoodStats = bridge.lookup('nmep_EntityPlayer_getFoodStats');
    check('the client answers the player\'s food stats from its own scope',
        typeof getFoodStats === 'function', String(typeof getFoodStats));
    if (typeof getFoodStats === 'function') {
        let handed = null;
        try { handed = getFoodStats(player); } catch (error) { handed = error; }
        check('and reads the receiver the call hands it', handed === foodStats,
            handed && handed.message);
        let dropped = null;
        try { getFoodStats(); } catch (error) { dropped = error; }
        check('called without one, the client itself throws about the field it touches',
            !!dropped && dropped.name === 'TypeError' && /\$foodStats/.test(dropped.message),
            dropped && dropped.message);
    }
    /* the two statics the page's texture upload goes through: the client has to
     * generate the texture (its bindTexture(int) only knows handles it made) */
    /* Inheritance, from the client's own metadata: the HUD object is a `GuiIngame`,
     * and `drawTexturedModalRect` is declared on `Gui`, so the only way to answer a
     * jar's call is to walk `$meta.superclass`. */
    const guiIngame = bridge.lookup('nmcg_GuiIngame');
    const gui = guiIngame && guiIngame.$meta && guiIngame.$meta.superclass;
    check('the client carries its own superclass links', !!gui && !!gui.$meta,
        String(!!gui));
    /* `$meta.name` is the *java* name and this build leaves it null for classes no
     * jar has reflected on, so the superclass is identified by its declaration */
    check('and GuiIngame\'s superclass is the Gui class function',
        !!gui && gui.name === 'nmcg_Gui', gui && gui.name);
    check('the HUD draw method is declared on Gui, not on GuiIngame',
        typeof bridge.lookup('nmcg_GuiIngame_drawTexturedModalRect') !== 'function'
        && typeof bridge.lookup('nmcg_Gui_drawTexturedModalRect') === 'function',
        typeof bridge.lookup('nmcg_Gui_drawTexturedModalRect'));
    check('and its six-parameter overload is the unsuffixed one',
        bridge.lookup('nmcg_Gui_drawTexturedModalRect').length === 7
        && bridge.lookup('nmcg_Gui_drawTexturedModalRect1').length === 6,
        bridge.lookup('nmcg_Gui_drawTexturedModalRect').length + '/'
        + bridge.lookup('nmcg_Gui_drawTexturedModalRect1').length);

    /* A `@Redirect` in a jar edits one call inside a method. This build has no
     * instructions, but it has late-bound names: the client's method bodies call
     * `nmcg_GuiScreen_renderToolTip($this, ...)` by name, so the honest equivalent is
     * to put another function under that name while the target method runs. What
     * that has to mean, against the client's real function: the swap is visible to
     * the client's own lookup, and the original is back afterwards. */
    const drawnName = 'nmcg_Gui_drawTexturedModalRect';
    const originalDraw = bridge.lookup(drawnName);
    check('the client has a binding a rewrite could swap',
        typeof bridge.swap === 'function' && typeof originalDraw === 'function',
        typeof bridge.swap + '/' + typeof originalDraw);
    if (typeof bridge.swap === 'function' && typeof originalDraw === 'function') {
        const seen = [];
        const replacement = function () { seen.push(Array.prototype.slice.call(arguments).length); return 'swapped'; };
        const restore = bridge.swap({ kind: 'static', name: drawnName, where: drawnName, fn: originalDraw }, replacement);
        check('the swapped binding is the one the client looks up', bridge.lookup(drawnName) === replacement,
            String(bridge.lookup(drawnName) === replacement));
        const answer = bridge.lookup(drawnName)({}, 1, 2, 3, 4, 5, 6);
        check('and the rewrite decides what the call returns', answer === 'swapped', String(answer));
        check('with the arguments the client would have passed', seen.length === 1 && seen[0] === 7,
            JSON.stringify(seen));
        restore();
        check('the client\'s own function is back when the method returns',
            bridge.lookup(drawnName) === originalDraw, String(bridge.lookup(drawnName) === originalDraw));
        restore();
        check('and restoring twice is not a second edit for the client to undo',
            bridge.lookup(drawnName) === originalDraw);
    }

    /* `instanceof`, which is what decides whether a food overlay draws at all: for a
     * client object the answer is the client's own prototype chain. */
    const liveRuntime = sb.__forgejsRuntime;
    /* `flag.isAdvanced()` — invokeinterface ITooltipFlag, code on the enum that
     * implements it: the call DurabilityTooltip's handler makes, against the
     * page's real class table and the real client object. */
    const flagClinit = bridge.lookup('nmcu_ITooltipFlag$TooltipFlags_$callClinit');
    if (typeof flagClinit === 'function') flagClinit();
    const flagReceiver = bridge.lookup('nmcu_ITooltipFlag$TooltipFlags_ADVANCED');
    let flagAnswer = null, flagError = null;
    try {
        flagAnswer = liveRuntime.invoke({ kind: 'invokeinterface',
            owner: 'net.minecraft.client.util.ITooltipFlag', name: 'func_194127_a',
            desc: '()Z', receiver: flagReceiver, args: [] });
    } catch (error) { flagError = String(error && error.message || error); }
    check('ITooltipFlag.isAdvanced answers through the interface',
        flagError === null && flagReceiver != null && (flagAnswer === true || flagAnswer === 1),
        flagError || String(flagAnswer));

    /* the frame-tick capture must forward the fork's nanoTime argument:
     * dropping it put undefined into Long_sub and crashed the first in-world
     * frame with "Cannot mix BigInt and other types" */
    const frameFn = bridge.lookup('nmcr_EntityRenderer_updateCameraAndRender');
    const frameProbeReceiver = { probe: true };
    let frameResult = null, frameError = null;
    try {
        frameResult = typeof frameFn === 'function'
            ? frameFn(frameProbeReceiver, 0.5, 123n) : null;
    } catch (error) { frameError = String(error && error.message || error); }
    const forwarded = sb.__frameProbe && sb.__frameProbe.args;
    check('the wrapped renderer forwards every argument (nanoTime reaches Long_sub)',
        frameError === null && !!forwarded && forwarded.length === 3
        && forwarded[0] === frameProbeReceiver && forwarded[1] === 0.5 && forwarded[2] === 123n
        && frameResult === 0.5,
        frameError || JSON.stringify({ forwarded: !!forwarded, len: forwarded && forwarded.length,
            partial: forwarded && forwarded[1], nano: forwarded && String(forwarded && forwarded[2]),
            frameResult: String(frameResult) }));
    /* the capture is what the fallback mount and any page-side consumer read —
     * the GuiContainer-gated render-clock mount answers in production, so the
     * harness asserts the stored value rather than dispatching through it */
    check('the captured partial tick is stored for getRenderPartialTicks consumers',
        bridge.partialTicks === 0.5, String(bridge.partialTicks));

    /* godrays: the sun's position relative to where the player faces, and the
     * guards that keep the frame read-back off the critical path */
    check('the godrays module rides along for the settings row and the tests',
        !!bridge.godrays && typeof bridge.godrays.sunDirection === 'function'
        && typeof bridge.godrays.projectSun === 'function'
        && typeof bridge.godrays.draw === 'function');
    if (bridge.godrays) {
        const near = (a, b) => Math.abs(a - b) < 1e-9;
        const up = bridge.godrays.sunDirection(0);
        const west = bridge.godrays.sunDirection(0.25);
        const down = bridge.godrays.sunDirection(0.5);
        const east = bridge.godrays.sunDirection(0.75);
        check('noon hangs straight up, sunset slides west, midnight sits below, sunrise answers east',
            near(up.y, 1) && near(west.x, -1) && near(down.y, -1) && near(east.x, 1),
            JSON.stringify({ up, west, down, east }));
        const facing = bridge.godrays.projectSun(east, -90, 0, 70, 1280, 720);
        const away = bridge.godrays.projectSun(east, 90, 0, 70, 1280, 720);
        check('facing the sunrise puts it dead ahead and turning away culls it',
            !!facing && near(facing.x, 640) && near(facing.y, 360) && away === null,
            JSON.stringify({ facing, away }));
        /* looking up 60°: the zenith sits 30° off the view axis — inside a 70°
         * FOV, so it lands high in frame instead of past the top edge */
        const zenith = bridge.godrays.projectSun(up, 0, -60, 70, 1280, 720);
        check('the noon sun rides the upper frame when you look up toward it',
            !!zenith && Math.abs(zenith.x - 640) < 5 && zenith.y > 0 && zenith.y < 360,
            JSON.stringify(zenith));
        configs.set('godrays', '1');
        const on = bridge.godrays.poll();
        configs.delete('godrays');
        const off = bridge.godrays.poll();
        check('the toggle flips through localStorage the way the settings row writes it',
            on === true && off === false && bridge.godrays.isEnabled() === false,
            JSON.stringify({ on, off }));
        configs.set('godrays', '1');
        bridge.godrays.poll();
        check('with the toggle on, the draw still refuses without a world behind the renderer',
            bridge.godrays.draw(null) === false && bridge.godrays.draw({ $mc0: {} }) === false);
        configs.delete('godrays');
        bridge.godrays.poll();
    }

    /* the wrap itself: without it the module exists and nothing ever draws */
    check('the world pass is wrapped so the draw can run at all',
        !!(bridge.wrapped && bridge.wrapped['nmcr_EntityRenderer_renderWorld']),
        Object.keys(bridge.wrapped || {}).join(','));

    const listOwner = 'net.minecraft.util.NonNullList', objectDesc = 'Ljava/lang/Object;';
    const listCall = (name,desc,receiver,args=[]) => liveRuntime.invoke({owner:listOwner,name,desc,receiver,args,
        kind:receiver===undefined?'invokestatic':'invokevirtual'});
    const rows = [{rank:2},{rank:1},{rank:2}];
    const list = listCall('func_191197_a','(I'+objectDesc+')Lnet/minecraft/util/NonNullList;',undefined,[rows.length,rows[0]]);
    rows.forEach((row,i)=>listCall('set','(I'+objectDesc+')'+objectDesc,list,[i,row]));
    const compareInt = (a,b) => liveRuntime.invoke({owner:'java.lang.Integer',name:'compare',desc:'(II)I',kind:'invokestatic',args:[a,b]});
    check('Integer.compare orders signed int extremes without subtraction overflow',
        compareInt(-2147483648,2147483647) === -1 && compareInt(2147483647,-2147483648) === 1 && compareInt(42,42) === 0);
    listCall('sort','(Ljava/util/Comparator;)V',list,[{compare:(left,right)=>compareInt(left.rank,right.rank)}]);
    check('native NonNullList.sort keeps native storage and preserves tied item order',
        [rows[1], rows[0], rows[2]].every((row,i)=>listCall('get','(I)'+objectDesc,list,[i])===row));
    const resourceOwner = 'net.minecraft.util.ResourceLocation';
    const location = liveRuntime.client.construct(resourceOwner,'(Ljava/lang/String;)V',['jei:textures/gui/gui.png']);
    const locationPart = name => liveRuntime.invoke({kind:'invokevirtual',owner:resourceOwner,name,
        desc:'()Ljava/lang/String;',receiver:location.value,args:[]});
    check('native resource locations support Forge SRG path and namespace accessors',location.ok &&
        locationPart('func_110623_a') === 'textures/gui/gui.png' && locationPart('func_110624_b') === 'jei');

    if (liveRuntime) {
        const fml = liveRuntime.hostedServices.handshake;
        const packets = [], rejected = [];
        const remote = sb.__rig.remoteForge((same, channel, bytes) => packets.push({ same, channel, bytes }), x => rejected.push(x));
        const delay = () => new Promise(resolve => setTimeout(resolve, 25));
        const incoming = (kind, fields = {}) => remote.receive('FML|HS', fml.encode({ kind, ...fields }));
        try {
            incoming('serverHello', { dimension: 0 });
            incoming('modList', { mods: new Map([['forge', '14.23.5.2860']]) });
            incoming('registry', { name: 'minecraft:villagerprofessions', more: false,
                ids: new Map([['minecraft:farmer', 0]]), dummied: [], overrides: [] });
            incoming('ack', { phase: 2 }); incoming('ack', { phase: 3 });
            for (let wait = 0; packets.length < 7 && wait < 20; wait++) await delay();
            check('remote WebSocket play handler emits ordered native FML registration, mods, and acknowledgements',
                packets.length === 7 && packets.every(packet => packet.same) && packets[0].channel === 'REGISTER' &&
                packets.slice(1).map(packet => fml.decode(packet.bytes).phase ?? fml.decode(packet.bytes).kind).join(',') ===
                    'clientHello,modList,2,3,4,5' && fml.decode(packets[2].bytes).mods.has('appleskin') && !rejected.length,
                JSON.stringify({ packets, error: bridge.error, rejected }));
        } finally { remote.restore(); }
        const early = sb.__rig.remoteForge(() => {}, x => rejected.push(x));
        try {
            early.receive('FML|HS', fml.encode({ kind: 'serverHello', dimension: 0 }));
            try { early.earlyJoin(); } catch (error) { check("early Forge join does not invoke vanilla", false, String(error)); } await delay();
            check('native virtual Join Game rejects a remote connection with unfinished FML', rejected.length === 1 && rejected[0]);
        } finally { early.restore(); }
    }
    const itemFoodCtor = bridge.lookup('nmi_ItemFood');
    const itemCtor = bridge.lookup('nmi_Item');
    check('the client has the item classes a mod tests against',
        typeof itemFoodCtor === 'function' && typeof itemCtor === 'function',
        typeof itemFoodCtor + '/' + typeof itemCtor);
    if (liveRuntime && typeof itemFoodCtor === 'function' && typeof itemCtor === 'function') {
        check('a client object answers instanceof against ItemFood',
            liveRuntime.isInstance(Object.create(itemFoodCtor.prototype), 'net.minecraft.item.ItemFood') === true);
        check('and a plain Item does not',
            liveRuntime.isInstance(Object.create(itemCtor.prototype), 'net.minecraft.item.ItemFood') === false);
    }

    /* A method this build pruned, asked for by a mod. `DefaultPlayerSkin.getDefaultSkin
     * (UUID)` is public 1.12.2 API; the client kept only `getDefaultSkinLegacy()`, so
     * the call has to be answered in the client's own terms. The check is that the
     * answer is a ResourceLocation the client made, and that the method a jar names
     * really is absent — otherwise this test would pass on a build that has it. */
    if (liveRuntime && typeof liveRuntime.invoke === 'function') {
        const skinOwner = 'net.minecraft.client.resources.DefaultPlayerSkin';
        check('the method the jar names is not in this build',
            typeof bridge.lookup('nmcr_DefaultPlayerSkin_getDefaultSkin') !== 'function',
            String(typeof bridge.lookup('nmcr_DefaultPlayerSkin_getDefaultSkin')));
        check('but the method it was replaced by is',
            typeof bridge.lookup('nmcr_DefaultPlayerSkin_getDefaultSkinLegacy') === 'function',
            String(typeof bridge.lookup('nmcr_DefaultPlayerSkin_getDefaultSkinLegacy')));
        let skin = null;
        let skinError = null;
        try {
            skin = liveRuntime.invoke({
                kind: 'invokestatic', owner: skinOwner, name: 'func_177334_a',
                desc: '(Ljava/util/UUID;)Lnet/minecraft/util/ResourceLocation;',
                args: [{ $mostSigBits: 1, $leastSigBits: 2 }]
            });
        } catch (error) { skinError = String(error && error.message || error); }
        check('a mod asking for a default skin gets one', !!skin, skinError || String(skin));
        /* The strongest claim available: the object handed to the mod is the very
         * field the client keeps as its default skin — not a location rebuilt here
         * out of a string. (A TeaVM ResourceLocation keeps `$resourceDomain` and
         * `$resourcePath`, and its strings are objects, hence `String()`.) */
        const clientSkin = bridge.lookup('nmcr_DefaultPlayerSkin_Skin');
        check('and it is the very object the client keeps as its default skin',
            !!skin && skin === clientSkin, String(!!clientSkin));
        const shown = skin ? String(skin.$resourceDomain) + ':' + String(skin.$resourcePath) : '';
        check('which is one of the skins this build actually ships',
            /(^|:)skins\/\d*\.?default_steve\.png$/.test(shown), shown);
    }

    /* A name the client lists but the build pruned: the report has to be able to say
     * that, because "this build never had it" and "this build removed it" are
     * different answers about a mixin that cannot be placed. Both of these are real
     * — one stopped a launch, the other is the mixin Zume names. */
    const lookup = sb.__forgejsLookup;
    check('the client lookup can say a method was pruned from this build',
        !!lookup && typeof lookup.pruned === 'function', typeof (lookup && lookup.pruned));
    if (lookup && typeof lookup.pruned === 'function') {
        check('and it says so for a method this port had to shim',
            lookup.pruned('net.minecraft.client.resources.DefaultPlayerSkin', 'getDefaultSkin') === true,
            String(lookup.pruned('net.minecraft.client.resources.DefaultPlayerSkin', 'getDefaultSkin')));
        check('and for the ActiveRenderInfo name a mixin targets',
            lookup.pruned('net.minecraft.client.renderer.ActiveRenderInfo', 'projectViewFromEntity') === true,
            String(lookup.pruned('net.minecraft.client.renderer.ActiveRenderInfo', 'projectViewFromEntity')));
        check('but not for a method that is simply not in the class',
            lookup.pruned('net.minecraft.client.resources.DefaultPlayerSkin', 'noSuchMethodHere') === false,
            String(lookup.pruned('net.minecraft.client.resources.DefaultPlayerSkin', 'noSuchMethodHere')));
        check('and not for a class this build does not have at all',
            lookup.pruned('net.minecraft.client.NoSuchClass', 'anything') === false,
            String(lookup.pruned('net.minecraft.client.NoSuchClass', 'anything')));
    }

    /* The GL seam, over the client's *own* GPU state. There is no WebGL context in
     * this harness, so a read cannot complete — which is exactly why the checks are
     * about the two things that make one possible: the bound texture is read from
     * the client's state, and a read that cannot happen says why instead of
     * returning a black texture. */
    const glSeam = R.gl;
    check('the page built a GL seam for the jar', !!glSeam && typeof glSeam.functions.glGetTexImage === 'function',
        String(!!glSeam));
    if (glSeam) {
        const bound = glSeam.boundTexture();
        check('it reads the bound texture from the client\'s own GlStateManager',
            typeof bound === 'number', typeof bound);
        check('and it says there is no context to read through, if there is none',
            glSeam.context() === null || typeof glSeam.context() === 'object',
            String(glSeam.context() === null));
        const pixels = liveRuntime.invoke({
            kind: 'invokestatic', owner: 'java.nio.ByteBuffer', name: 'allocateDirect',
            desc: '(I)Ljava/nio/ByteBuffer;', args: [4 * 4 * 4]
        });
        check('a jar can allocate the buffer it reads a skin into', !!pixels && pixels.capacity() === 64,
            String(pixels && pixels.capacity()));
        let glError = null;
        try {
            liveRuntime.invoke({ kind: 'invokestatic', owner: 'org.lwjgl.opengl.GL11',
                name: 'glGetTexImage', desc: '(IIIILjava/nio/ByteBuffer;)V',
                args: [0x0de1, 0, 0x1908, 0x1401, pixels] });
        } catch (error) { glError = String(error && error.message || error); }
        check('and a read with nothing bound is refused by name, not by drawing black',
            !!glError && /texture/.test(glError), String(glError));
    }

    check('the client answers the statics a texture upload needs',
        typeof bridge.lookup('nleo_GlStateManager_generateTexture') === 'function'
        && typeof bridge.lookup('nleo_GlStateManager_bindTexture') === 'function',
        typeof bridge.lookup('nleo_GlStateManager_generateTexture') + '/'
        + typeof bridge.lookup('nleo_GlStateManager_bindTexture'));
    check('a method called on a subclass is declared by one class in this build',
        typeof bridge.lookup('nme_EntityLivingBase_getHeldItemMainhand') === 'function',
        String(typeof bridge.lookup('nme_EntityLivingBase_getHeldItemMainhand')));

    check('the client ships its own class table', Array.isArray(bridge.deobf && bridge.deobf()),
        bridge.deobf && typeof bridge.deobf());
    /* The events the page posts have to have the mod's own handlers on them. The
     * client has no Minecraft instance in this harness, so each handler runs until
     * it asks for one and stops there — which is the proof that it ran at all, and
     * it names both handlers rather than asserting they exist. */
    const posted = {};
    if (liveRuntime && typeof liveRuntime.makeEvent === 'function') {
        const food = liveRuntime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'].FOOD;
        const resolution = { getScaledWidth: () => 854, getScaledHeight: () => 480 };
        const events = [
            ['Pre(FOOD)', 'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre',
                { elementType: food, partialTicks: 1, resolution: resolution }],
            ['Post(FOOD)', 'net.minecraftforge.client.event.RenderGameOverlayEvent$Post',
                { elementType: food, partialTicks: 1, resolution: resolution }],
            ['PostText', 'net.minecraftforge.client.event.RenderTooltipEvent$PostText',
                { stack: { $item: null }, x: 1, y: 2, width: 3, height: 4 }],
            ['ClientTick', 'net.minecraftforge.fml.common.gameevent.TickEvent$ClientTickEvent',
                { phase: liveRuntime.ENUMS['net.minecraftforge.fml.common.gameevent.TickEvent$Phase'].END }]
        ];
        for (const [label, name, init] of events) {
            try {
                liveRuntime.bus.post(liveRuntime.makeEvent(name, init));
                posted[label] = 'no handler ran';
            } catch (error) {
                posted[label] = String(error && error.message || error);
            }
        }
    }
    check('the mod\'s own food handlers are on the page\'s events',
        /has not made that object yet/.test(posted['Pre(FOOD)'] || '')
        && /has not made that object yet/.test(posted['Post(FOOD)'] || ''),
        JSON.stringify(posted));
    /* it reached the mod and stopped inside it (this harness has no Minecraft and
     * no real ItemStack): "no handler ran" is the one answer that would mean the
     * event the page posts is not the one the mod subscribed to */
    check('and so is its tooltip handler',
        !!posted.PostText && !/no handler ran/.test(posted.PostText), JSON.stringify(posted.PostText));

    /* The HUD handler object, as the bus holds it: one target with the three
     * methods the page's three events go to — the two food halves and the tick the
     * flash animation steps in. */
    const targets = liveRuntime && liveRuntime.bus && liveRuntime.bus.listeners
        ? [...liveRuntime.bus.listeners.keys()] : [];
    const hooks = t => ((t && t.$handlers) || []).map(h => h && h.name);
    const hudTarget = targets.find(t => hooks(t).indexOf('onPreRender') >= 0);
    check('the mod\'s HUD handler is registered for both food halves and the tick',
        !!hudTarget && ['onPreRender', 'onRender', 'onClientTick'].every(n => hooks(hudTarget).indexOf(n) >= 0),
        JSON.stringify(targets.map(hooks)));
    check('and its tooltip handler for the tooltip event',
        targets.some(t => hooks(t).indexOf('onRenderTooltip') >= 0), JSON.stringify(targets.map(hooks)));
    let tickError = null;
    try {
        liveRuntime.bus.post(liveRuntime.makeEvent(
            'net.minecraftforge.fml.common.gameevent.TickEvent$ClientTickEvent',
            { phase: liveRuntime.ENUMS['net.minecraftforge.fml.common.gameevent.TickEvent$Phase'].END }));
    } catch (error) { tickError = String(error && error.message || error); }
    check('the client tick the page posts runs the handler without an error', tickError === null, String(tickError));

    try {
        const phases = [], worlds = [], priority = sb.ForgeJS.require('tools/forgejs/eventbus.js').EventPriority.NORMAL;
        const watch = (name, receive) => liveRuntime.bus.registerOne(liveRuntime.eventType(name), {}, receive, { priority });
        watch('net.minecraftforge.fml.common.gameevent.TickEvent$ClientTickEvent', event => phases.push(event.phase.name));
        for (const phase of ['Load', 'Unload']) watch('net.minecraftforge.event.world.WorldEvent$' + phase,
            event => worlds.push([phase, event.getWorld()]));
        const startTicks = R.ticks;
        await new Promise(resolve => sb.__rig.tick(resolve));
        check('compiled tick wrapper posts once per phase across native suspension',
            R.nativeTicks && R.ticks === startTicks + 1 && phases.join(',') === 'START,END', JSON.stringify(phases));
        const world = {}, mc = { $theWorld: null };
        await new Promise(resolve => sb.__rig.loadFixtureWorld(mc, world, resolve));
        await new Promise(resolve => sb.__rig.loadFixtureWorld(mc, world, resolve));
        await new Promise(resolve => sb.__rig.loadFixtureWorld(mc, null, resolve));
        check('compiled client world transitions emit load and unload without duplicates',
            worlds.length === 2 && worlds[0][0] === 'Load' && worlds[1][0] === 'Unload' && worlds.every(pair => pair[1] === world));
        const remote = { $isRemote: true }, chunkEvents = [];
        const first = { $worldObj2: remote, $xPosition: 2, $zPosition: -3 };
        const replacement = { ...first }, retained = { ...first, $xPosition: 4 };
        for (const phase of ['Load', 'Unload']) watch('net.minecraftforge.event.world.ChunkEvent$' + phase, event => {
            if (event.getWorld() === remote) chunkEvents.push([phase, event.getChunk(), !!event.getChunk().decoded]);
        });
        watch('net.minecraftforge.event.world.WorldEvent$Unload', event => {
            if (event.getWorld() === remote) chunkEvents.push(['world unload']);
        });
        await new Promise(resolve => sb.__rig.loadFixtureWorld(mc, remote, resolve));
        await new Promise(resolve => sb.__rig.fillClientChunk(first, 0, resolve));
        check('partial client chunk packets do not post load', chunkEvents.length === 0);
        for (const chunk of [first, first, replacement, retained]) {
            chunk.decoded = false;
            await new Promise(resolve => sb.__rig.fillClientChunk(chunk, 1, resolve));
        }
        await new Promise(resolve => sb.__rig.unloadClientChunk(first, resolve));
        await new Promise(resolve => sb.__rig.unloadClientChunk(replacement, resolve));
        await new Promise(resolve => sb.__rig.loadFixtureWorld(mc, null, resolve));
        check('streamed chunks load after decoding and unload once on replacement, removal or world exit',
            chunkEvents.map(event => event[0]).join(',') === 'Load,Unload,Load,Load,Unload,Unload,world unload' &&
            chunkEvents.slice(0, 6).every(event => event[2]) &&
            chunkEvents[0]?.[1] === first && chunkEvents[1]?.[1] === first && chunkEvents[2]?.[1] === replacement &&
            chunkEvents[4]?.[1] === replacement && chunkEvents[5]?.[1] === retained, JSON.stringify(chunkEvents));
        check('compiled texture bind discards only cached misses',
            sb.__rig.bindFixtureTexture({ $cachedPointerType: 1, $cachedPointer: null }) === 0 &&
            sb.__rig.bindFixtureTexture({ $cachedPointerType: 1, $cachedPointer: {} }) === 1);
        const reload = liveRuntime.nativeModelReload, manager = {};
        let reloaded;
        liveRuntime.nativeModelReload = resources => { reloaded = resources; reload(resources); };
        try { await new Promise(resolve => sb.__rig.reloadFixtureModels(manager, resolve)); }
        finally { liveRuntime.nativeModelReload = reload; }
        check('compiled model reload hook passes the native resource manager', reloaded === manager);
        const modelItem = { $maxDamage: 0 }, modelBlock = {}, blockState = {}, calls = [];
        const matrix = {};
        for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) matrix['m'+row+col] = row === col ? 1 : 0;
        matrix.m03 = 0.25;
        const resourceLocation = text => ({ getPath: () => text.split(':')[1], getNamespace: () => text.split(':')[0], toString: () => text });
        const model = { $javaClass: 'net.minecraftforge.client.model.IModel',
            getTextures: () => new (sb.ForgeJS.require('tools/forgejs/forge/jdk.js').JavaList)([resourceLocation('fixture:items/model')]),
            bake: (state, format, texture) => { calls.push(texture.apply(resourceLocation('fixture:items/model'))); return { func_177556_c: () => true,
                handlePerspective: () => ({ getLeft: () => ({ func_177556_c: () => false }), getRight: () => matrix }),
                func_188616_a: () => new (sb.ForgeJS.require('tools/forgejs/forge/jdk.js').JavaList)([sb.__fixtureQuad]) }; } };
        const staticCall = (owner, name, desc, args) => liveRuntime.invoke({ owner, name, desc, args, kind: 'invokestatic' });
        staticCall('net.minecraftforge.client.model.ModelLoaderRegistry', 'registerLoader', '(Lnet/minecraftforge/client/model/ICustomModelLoader;)V',
            [{ accepts: loc => loc.toString() === 'fixture:models/item', loadModel: () => model, onResourceManagerReload() {} }]);
        staticCall('net.minecraftforge.client.model.ModelLoader', 'setCustomModelResourceLocation', '(Lnet/minecraft/item/Item;ILnet/minecraft/client/renderer/block/model/ModelResourceLocation;)V',
            [modelItem, 2, resourceLocation('fixture:item')]);
        staticCall('net.minecraftforge.client.model.ModelLoader', 'setCustomStateMapper', '(Lnet/minecraft/block/Block;Lnet/minecraft/client/renderer/block/statemap/IStateMapper;)V',
            [modelBlock, {func_178130_a: () => new (sb.ForgeJS.require('tools/forgejs/forge/jdk.js').JavaMap)([[blockState,resourceLocation('fixture:item')]])}]);
        const stitches = [];
        const SubscribeEvent = sb.ForgeJS.require('tools/forgejs/eventbus.js').SubscribeEvent;
        class StitchObserver { pre(event) { stitches.push(['Pre',event.getMap()]); } post(event) { stitches.push(['Post',event.getMap()]); } }
        for (const phase of ['Pre','Post']) SubscribeEvent(StitchObserver.prototype,phase.toLowerCase(),
            liveRuntime.eventType('net.minecraftforge.client.event.TextureStitchEvent$'+phase));
        const observer = new StitchObserver();
        liveRuntime.bus.register(observer);
        const rendered = await new Promise(resolve => sb.__rig.modelFixture(modelItem, 2, blockState, resolve));
        liveRuntime.bus.unregister(observer);
        check('native atlas emits ordered Forge Pre and Post events for the same atlas',
            stitches.length === 2 && stitches[0][0] === 'Pre' && stitches[1][0] === 'Post' &&
            stitches[0][1]?.names === rendered.names && stitches[1][1] === stitches[0][1],stitches.map(entry=>entry[0]).join(','));
        check('native atlas and item mesher hand custom model textures and baked result to the renderer',
            rendered.model.$isGui3d() && rendered.quad === sb.__fixtureQuad && JSON.stringify(rendered.names) === '["fixture:items/model"]' && calls.join(',') === 'fixture:items/model,fixture:items/model', JSON.stringify(calls));
        check('native block-state lookup selects the baked state-mapper model', rendered.block.$isGui3d());
        check('native render path applies the perspective matrix and renders the selected replacement', rendered.transform === 0.25 && rendered.selected === false);
    } catch (error) {
        check('the compiled lifecycle fixture completes', false, String(error && error.stack || error));
    }

    check('the starter ran', !!R.stage, JSON.stringify(Object.keys(R)));
    check('it read the jar from the launcher', fetched.some(u => /\.jar$/.test(u)), fetched.join(' '));
    check('both phases finished', !/^(preInit|init)$/.test(String(R.stage)), R.error || R.stage);

    console.log('');
    console.log('  stage:      ' + R.stage);
    console.log('  calls:      ' + R.calls);
    console.log('  classes:    ' + R.classes);
    console.log('  config:     ' + R.config);
    console.log('  resolution: ' + JSON.stringify(R.resolution));
    console.log('  player:     ' + R.player);
    console.log('  client:     ' + JSON.stringify(R.client));
    if (R.error) console.log('  stopped at: ' + R.error);
    if (R.jarProblems && R.jarProblems.length) console.log('  jar:        ' + JSON.stringify(R.jarProblems));
    if (R.wanted && R.wanted.length) console.log('  wanted:     ' + JSON.stringify(R.wanted.slice(0, 8)));
    console.log('  log:        ' + (R.log || []).join(' | '));
    console.log('');

    const real = R.stage === 'hud' && R.ok;
    check('the report says what it did', typeof R.calls === 'number' && R.calls > 20, String(R.calls));
    check('both FML phases ran against the real client with nothing unbound',
        /* 25 phase calls, plus the `<init>` the loader replays so the mod's own
         * constructor runs (`SkinLayersMod.<init>` builds its config) */
        R.calls >= 25 && (R.unbound || []).length === 0,
        R.calls + ' calls, unbound ' + JSON.stringify(R.unbound));
    check('the mod wrote its config through the page store', /bytes of config/.test(String(R.config)),
        String(R.config));
    /* a launch can carry more than one jar, so the report is per mod: which jar it
     * came from, which class was instanced, and how many calls it made. One number
     * for the whole launch cannot say which mod stopped. */
    check('the report says which jar and which mod ran',
        Array.isArray(R.jars) && R.jars.length === 1 && /AppleSkin/.test(String(R.jars[0].name))
        && R.jars[0].bytes === JAR_BYTES, JSON.stringify(R.jars));
    check('and what each mod did', Array.isArray(R.mods) && R.mods.length === 1
        && R.mods[0].mainClass === 'squeek.appleskin.AppleSkin' && R.mods[0].error === null
        && R.mods[0].calls > 20, JSON.stringify(R.mods));
    check('the class table came from the client itself, not a file', R.classes > 5000, String(R.classes));
    /* Forge fires Pre(FOOD) before the client draws the food row and Post(FOOD)
     * after it, which is why the exhaustion underlay belongs behind the hunger
     * icons. The hook is therefore on the pass that draws that row, and it has to
     * hand the page two callbacks rather than one. */
    check('the HUD hook is on the pass that draws the food row',
        /renderPlayerStats/.test(String(R.frameHook)), JSON.stringify(R.frameHook));
    check('and the client reports it as wrapped',
        !!(bridge.wrapped && bridge.wrapped.nmcg_GuiIngame_renderPlayerStats),
        JSON.stringify(bridge.wrapped));
    check('the page left the two halves for it to call',
        typeof sb.forgejsRenderHalf === 'function' && typeof sb.forgejsRenderFrame === 'function',
        typeof sb.forgejsRenderHalf + '/' + typeof sb.forgejsRenderFrame);
    check('and the tooltip seam is wrapped on the client\'s own drawHoveringText',
        !!(bridge.wrapped && (bridge.wrapped.nmcg_GuiScreen_drawHoveringText
            || bridge.wrapped.nmcg_GuiScreen_drawHoveringText0)),
        JSON.stringify(bridge.wrapped));

    /* the regression this test exists for: the real client's classes live in its own
     * function scope, so `window.nmc_Minecraft_theMinecraft` is undefined — the page
     * used to read it and sat at "waiting for a running game" while the game ran */
    check('the client instance is not a page global', typeof sb.nmc_Minecraft_theMinecraft === 'undefined',
        typeof sb.nmc_Minecraft_theMinecraft);
    /* this harness never starts the game, so there is no instance to find — what
     * matters is that the page asks the epilogue and says so, rather than reading a
     * global that is never there */
    check('and the page asks the epilogue for it', bridge.lookup('nmc_Minecraft_theMinecraft') === null
        && /not created yet/.test(JSON.stringify(R.client)), JSON.stringify(R.client));
    check('and names what is missing, in the client\'s own terms',
        R.instance === false && /Minecraft instance/.test(String(R.waitingFor)),
        JSON.stringify([R.instance, R.waitingFor]));

    /* At this point the client has loaded but no world has: there is no
     * `ScaledResolution` and no player, so Forge would not have fired an overlay
     * event either. The run has to say that, not hand the mod a null. */
    check('the overlay probe waits for a game instead of inventing one',
        R.waitingFor ? /(ScaledResolution|Minecraft instance)/.test(R.waitingFor) : R.ok === true,
        JSON.stringify([R.waitingFor, R.error]));
    check('and it reports the missing game, not a stack trace',
        R.ok === true || !R.error || !/Cannot read properties/.test(R.error), String(R.error));

    /* ---------- the exhaustion bar, bytecode to blit ----------
     *
     * Everything above stops where a game has not been started yet. Give the mod
     * the objects Forge gives it — a Minecraft with a player, a hunger bar and a
     * texture manager — and its own handler runs all the way to the client's
     * drawTexturedModalRect. The numbers that come out are the bar: left of the
     * hunger row, `ScaledResolution.getScaledHeight() - GuiIngameForge.right_height`
     * down, `exhaustion / 4 * 81` wide, sampled from the mod's icons.png.
     *
     * A miss here is not "the harness is incomplete": every symbol between the
     * event and the blit is answered by the real client, and a name it cannot
     * answer is the same named miss the browser would report.
     */
    const seam = liveRuntime && liveRuntime.client;
    const rects = [];
    const binds = [];
    const glCalls = [];
    let fakeTextureManager = {};      /* filled in below, once the class is known */
    const fakeIcons = { toString: () => 'minecraft:textures/gui/icons.png' };
    if (seam && typeof seam.mount === 'function') {
        /* NOT mounted: the client's own getTexture has to be the one that answers,
         * with a hash map and a ResourceLocation the jar made */
        seam.mount('net.minecraft.client.renderer.GlStateManager', 'bindTexture',
            (receiver, handle) => { binds.push(handle); });
        seam.mount('net.minecraft.client.renderer.GlStateManager', 'enableBlend',
            () => { glCalls.push('enableBlend'); });
        seam.mount('net.minecraft.client.renderer.GlStateManager', 'disableBlend',
            () => { glCalls.push('disableBlend'); });
        seam.mount('net.minecraft.client.renderer.GlStateManager', 'blendFunc',
            (receiver, src, dst) => { glCalls.push('blendFunc(' + src + ',' + dst + ')'); });
        seam.mount('net.minecraft.client.renderer.GlStateManager', 'color',
            (receiver, r, g, b, a) => { glCalls.push('color(' + [r, g, b, a].join(',') + ')'); });
        seam.mount('net.minecraft.client.gui.GuiIngame', 'drawTexturedModalRect',
            (receiver, x, y, u, v, w, h) => { rects.push([x, y, u, v, w, h]); });
        seam.mount('net.minecraft.client.Minecraft', 'getTextureManager', () => fakeTextureManager);
        seam.mount('net.minecraft.client.gui.Gui', 'ICONS', () => fakeIcons);
    }
    /* the two textures the underlay binds: the mod's own (uploaded by the page in a
     * browser, already bound here) and the vanilla icons it rebinds afterwards */
    if (R.textures && typeof R.textures.entries === 'function') {
        const entries = R.textures.entries();
        entries.set('appleskin:textures/icons.png',
            { state: 'bound', handle: 12, location: 'appleskin:textures/icons.png' });
        entries.set('minecraft:textures/gui/icons.png',
            { state: 'bound', handle: 13, location: 'minecraft:textures/gui/icons.png' });
    }
    const exhaustion = 3.0;
    /* the texture manager has to be one of the client's own objects: the page's
     * shim for bindTexture(ResourceLocation) is keyed on the receiver being a
     * client class (that is how it tells the two overloads apart), and a bare {}
     * falls through to the client's bindTexture(ITextureObject) instead */
    const tmClass = bridge.lookup ? bridge.lookup('nmcrt_TextureManager') : null;
    fakeTextureManager = (typeof tmClass === 'function' && tmClass.prototype)
        ? Object.create(tmClass.prototype) : {};
    if (process.env.FJ_STACK) console.log('  tm class: ' + typeof tmClass + ' meta=' + (tmClass && !!tmClass.$meta) + ' protoMeta=' + !!(tmClass && tmClass.prototype && tmClass.prototype.constructor && tmClass.prototype.constructor.$meta));
    const fakeMinecraft = {
        $player: { $foodStats: { $foodLevel: 20, $foodSaturationLevel: 5, $foodExhaustionLevel: exhaustion } },
        $ingameGUI: {},
        $renderEngine: fakeTextureManager,
        $world: {}
    };
    let underlayError = null;
    if (sb.__rig && typeof sb.__rig.setMinecraft === 'function' && liveRuntime) {
        sb.__rig.setMinecraft(fakeMinecraft);
        const foodType = liveRuntime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'].FOOD;
        try {
            liveRuntime.bus.post(liveRuntime.makeEvent(
                'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre',
                { elementType: foodType, partialTicks: 1,
                    resolution: { getScaledWidth: () => 854, getScaledHeight: () => 480 } }));
        } catch (error) {
            underlayError = String(error && error.message || error);
            if (process.env.FJ_STACK) console.log('  stack: ' + String(error && error.stack).slice(0, 2500));
        }
    }
    check('the mod\'s own exhaustion handler reaches the client\'s blit with no miss',
        underlayError === null, String(underlayError));
    check('and the bar is where the hunger row is: 518-60, 480-39, from 81-60',
        JSON.stringify(rects) === JSON.stringify([[458, 441, 21, 18, 60, 9]]),
        JSON.stringify(rects));
    /* the rectangle alone cannot say why a strip is zero wide on a live client:
     * the width is exhaustion/max*81, and a resting player has none */
    check('and the report carries the number the strip came from',
        !!R.underlay && R.underlay.width === 60 && R.underlay.exhaustion === 3
        && R.underlay.max === 4 && R.underlay.x === 458 && R.underlay.y === 441,
        JSON.stringify(R && R.underlay));
    check('behind it, the blend AppleSkin asks for, on its own texture',
        binds[0] === 12 && glCalls.indexOf('blendFunc(770,771)') >= 0
        && glCalls.indexOf('enableBlend') >= 0 && glCalls.indexOf('disableBlend') >= 0,
        JSON.stringify([binds, glCalls]));
    check('and it puts the vanilla icons texture back afterwards',
        binds[binds.length - 1] === 13, JSON.stringify(binds));
    /* LWJGL's keyboard, which is what gates AppleSkin's tooltip: the mod asks
     * `Keyboard.isKeyDown(42)` and no JS build ships LWJGL's input class. The page
     * answers from the client's own input layer, so this must not be a miss. */
    if (sb.__rig && typeof sb.__rig.setKeyDown === 'function') {
        sb.__rig.setKeyDown(key => key === 42);
    }
    let shiftAnswer = null;
    let otherAnswer = null;
    try {
        shiftAnswer = liveRuntime.invoke({
            kind: 'invokestatic', owner: 'org.lwjgl.input.Keyboard',
            name: 'isKeyDown', desc: '(I)Z', args: [42]
        });
        otherAnswer = liveRuntime.invoke({
            kind: 'invokestatic', owner: 'org.lwjgl.input.Keyboard',
            name: 'isKeyDown', desc: '(I)Z', args: [43]
        });
    } catch (error) {
        shiftAnswer = String(error && error.message || error);
    }
    check('the shift key a tooltip gate asks for is answered by the client\'s input state',
        (shiftAnswer === 1 || shiftAnswer === true) && (otherAnswer === 0 || otherAnswer === false),
        JSON.stringify([shiftAnswer, otherAnswer]));
    // Run the JAR's tooltip subscriber with a real client ItemFood/ItemStack.
    // Replace the final GUI blit, not how the food values are computed.
    const tooltipRects = [];
    let foodTooltipError = null;
    try {
        const food = new (bridge.lookup('nmi_ItemFood'))();
        food.$healAmount = 4; food.$saturationModifier = 0.3;
        const stack = new (bridge.lookup('nmi_ItemStack'))();
        stack.$item0 = food; stack.$stackSize = 1;
        // The fixture does not run the item registry bootstrap that provides AIR.
        seam.mount("net.minecraft.item.ItemStack", "func_190926_b", item => item.$stackSize === 0);
        fakeMinecraft.$currentScreen = new (bridge.lookup('nmcg_GuiScreen'))();
        fakeMinecraft.$currentScreen.$width7 = 854;
        fakeMinecraft.$currentScreen.$height10 = 480;
        fakeMinecraft.$displayWidth = 854;
        fakeMinecraft.$displayHeight = 480;
        fakeMinecraft.$gameSettings = { $guiScale: 1 };
        fakeMinecraft.$fontRendererObj = new (bridge.lookup("nmcg_FontRenderer"))();
        seam.mount("net.minecraft.client.gui.FontRenderer", "getStringWidth", () => 0);
        seam.mount("net.minecraft.client.gui.FontRenderer", "drawStringWithShadow", () => 0);
        seam.mount("net.minecraft.client.gui.Gui", "drawRect", () => {});
        ["disableLighting", "enableLighting", "disableDepth", "enableDepth", "disableRescaleNormal",
            "pushMatrix", "popMatrix", "scale"].forEach(name =>
            seam.mount("net.minecraft.client.renderer.GlStateManager", name, () => {}));
        seam.mount('net.minecraft.client.gui.GuiScreen', 'drawTexturedModalRect',
            (receiver, x, y, u, v, w, h) => { tooltipRects.push([x, y, u, v, w, h]); });
        liveRuntime.bus.post(liveRuntime.makeEvent('net.minecraftforge.client.event.RenderTooltipEvent$PostText',
            { stack, x: 40, y: 40, width: 50, height: 8, font: null }));
    } catch (error) {
        foodTooltipError = String(error && error.message || error);
        if (process.env.FJ_STACK) console.log(error.stack);
    }
    check('the real food tooltip subscriber reaches a GUI blit', !foodTooltipError && tooltipRects.length > 0,
        JSON.stringify({ foodTooltipError, tooltipRects }));
    // Exercise the server JAR subscriber and encoder in an isolated runtime.
    // The fixture boundary is the integrated server transport, not the codec.
    const initialExhaustion = fakeMinecraft.$player.$foodStats.$foodExhaustionLevel;
    const channel = liveRuntime.registry.getChannel('appleskin');
    try {
        const { createRuntime } = sb.ForgeJS.require('tools/forgejs/forge/runtime.js');
        const { JarModule } = sb.ForgeJS.require('tools/forgejs/jvm/bind.js');
        const outgoing = [];
        const server = createRuntime({ srg: sb.ForgeJS.require('tools/forgejs/symbols/srg.js').fromJson(JSON.parse(srgText)), side: 'SERVER',
            sendToPlayer(channel, player, bytes) { outgoing.push({ channel, player, bytes }); } });
        const jar = new JarModule({ files: R.files, runtime: server });
        server.useJar(jar);
        const Player = bridge.lookup('nmep_EntityPlayerMP');
        const player = new Player();
        const stats = new (bridge.lookup('nmu_FoodStats'))();
        stats.$foodExhaustionLevel = 2.75;
        stats.$foodSaturationLevel = 4;
        server.useClassResolver(name => name === 'net.minecraft.entity.player.EntityPlayerMP' ? Player : null);
        const owner = 'net.minecraft.entity.player.EntityPlayerMP';
        server.client.mount(owner, 'func_110124_au', () => 'fixture-player');
        server.client.mount(owner, 'func_71024_bL', () => stats);
        server.client.mount('net.minecraft.entity.player.EntityPlayer', 'func_71024_bL', () => stats);
        server.client.mount('net.minecraft.util.FoodStats', 'func_75115_e', food => food.$foodSaturationLevel);
        jar.invokeJar('squeek.appleskin.network.SyncHandler', 'init', '()V', []);
        const update = () => server.bus.post(server.makeEvent(
            'net.minecraftforge.event.entity.living.LivingEvent$LivingUpdateEvent', { entity: player }));
        update();
        update();
        const packet = outgoing.find(item => item.bytes[0] === 1);
        check('the server JAR emits its own targeted packets only when stats change',
            outgoing.length === 2 && packet && packet.player === player && packet.channel === 'appleskin');
        const bytes = new Uint8Array(1 + packet.bytes.length);
        bytes[0] = 0xff; // consumed prefix must not be decoded as the discriminator
        bytes.set(packet.bytes, 1);
        sb.__rig.initTasks(fakeMinecraft);
        sb.__rig.deliverPayload(fakeMinecraft, 'unregistered', bytes);
        check('an unregistered custom payload is ignored', channel.received === 0);
        const index = sb.__rig.deliverPayload(fakeMinecraft, 'appleskin', bytes);
        check('the native payload remains unread and the JAR schedules its own task',
            index === 1 && channel.received === 1 && fakeMinecraft.$player.$foodStats.$foodExhaustionLevel === initialExhaustion,
            JSON.stringify({ index, received: channel.received, error: R.customPayloadError }));
        sb.__rig.drainTask(fakeMinecraft);
        check('the JAR, not the transport, applies the server-supplied exhaustion',
            fakeMinecraft.$player.$foodStats.$foodExhaustionLevel === 2.75,
            JSON.stringify(fakeMinecraft.$player.$foodStats));
        rects.length = 0;
        liveRuntime.bus.post(liveRuntime.makeEvent('net.minecraftforge.client.event.RenderGameOverlayEvent$Pre', {
            elementType: liveRuntime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'].FOOD,
            partialTicks: 1, resolution: { getScaledWidth: () => 854, getScaledHeight: () => 480 }
        }));
        check('the HUD draws the exhaustion applied by the JAR client handler',
            JSON.stringify(rects) === JSON.stringify([[463, 441, 26, 18, 55, 9]]), JSON.stringify(rects));
        sb.__rig.deliverPayload(fakeMinecraft, 'appleskin', bytes.subarray(0, 3));
        check('a truncated registered payload cannot enqueue an update', channel.received === 1
            && /truncated message/.test(R.customPayloadError));
    } catch (error) {
        check('the JAR payload fixture completes', false, String(error && error.stack || error));
    }
    try {
        const wire = [];
        const errors = [];
        const listeners = new Map();
        const worker = globals({ fetch: pageFetch, postMessage: msg => wire.push(msg),
            console: { log: noop, error: (...args) => errors.push(args.join(' ')) },
            addEventListener: (type, fn) => listeners.set(type, fn) });
        delete worker.window;
        delete worker.document;
        vm.createContext(worker);
        const assets = { runtime, jarMeta, starter };
        worker.importScripts = (...names) => names.forEach(name => {
            if (name === 'starter') {
                const use = worker.forgejsClient.useSingleplayerRuntime;
                worker.forgejsClient.useSingleplayerRuntime = value => { worker.server = value; use(value); };
            }
            vm.runInContext(assets[name], worker);
        });
        const serverLifecycleRig = `
            nms_MinecraftServer_tick = function () {
                if ($rt_resuming()) { $rt_nativeThread().status = 0; return; }
                $rt_suspend(function (resume) { setTimeout(resume, 0); });
            };
            nms_MinecraftServer_setUserMessage = function () {};
            nless_EaglerMinecraftServer_startServer = function (server) {
                server.$worldServers = { data: [server.fixtureWorld] };
                server.$playerList = { $playerNBTManagerObj: {} };
                nms_MinecraftServer_setUserMessage(server, null);
                nms_MinecraftServer_setUserMessage(server, null);
                server.$serverRunning = 1;
                return 1;
            };
            nms_MinecraftServer_stopServer = function (server) { server.$worldServers = null; };
            nmw_WorldServer_saveAllChunks = function () {};
            nmwc_Chunk_onChunkLoad = function () {};
            nmwc_Chunk_onChunkUnload = function () {};
            nmwb_BiomeDecorator_genStandardOre1 = function () { self.oreRan = (self.oreRan || 0) + 1; };
            nmwb_BiomeDecorator_generateOres = function (decorator, world, rand) {
                nmwb_BiomeDecorator_genStandardOre1(decorator, world, rand, 1, decorator.$ironGen);
                nmwb_BiomeDecorator_genStandardOre1(decorator, world, rand, 1, decorator.$coalGen);
            };
            nmb_BlockSapling_generateTree = function () { self.treeRan = true; };
            nmwg_ChunkGeneratorOverworld__init_ = function (target) { target.$caveGenerator = new nmwg_MapGenCaves(); };
            nmwb_BiomeDecorator_genDecorations = function (decorator, biome, world, rand) {
                nmwgf_WorldGenFlowers_generate({}, world, rand, decorator.$chunkPos);
                nmwgf_WorldGenFlowers_generate({}, world, rand, decorator.$chunkPos);
                nmwgf_WorldGenCactus_generate({}, world, rand, decorator.$chunkPos);
            };
            nmwgf_WorldGenFlowers_generate = function () { self.flowersRan = true; };
            nmwgf_WorldGenCactus_generate = function () { self.cactusRan = true; };
            nmwg_ChunkGeneratorHell_populate = function (generator) {
                if ($rt_resuming()) $rt_nativeThread().status = 0;
                else {
                    nmwgf_WorldGenFire_generate({}, generator.$world13, generator.$rand10, {});
                    $rt_suspend(function (resume) { setTimeout(resume, 0); });
                    return;
                }
                nmwgf_WorldGenGlowStone1_generate({}, generator.$world13, generator.$rand10, {});
            };
            nmwg_ChunkGeneratorEnd_populate = function (generator) {
                nmwgf_WorldGenEndIsland_generate({}, generator.$worldObj12, generator.$rand8, {});
            };
            nmwg_ChunkGeneratorOverworld_populate = function (generator, x, z) {
                nmwgs_MapGenStructure_generateStructure(new nmwgs_MapGenVillage(), generator.$worldObj15, generator.$rand9, {});
                nmwgf_WorldGenDungeons_generate({}, generator.$worldObj15, generator.$rand9, {});
            };
            nmwgs_MapGenStructure_generateStructure = function () { return 1; };
            nmwgf_WorldGenFire_generate = function () { self.netherFire = true; };
            nmwgf_WorldGenGlowStone1_generate = function () { self.netherGlowstone = true; };
            nmwgf_WorldGenEndIsland_generate = function () { self.endIsland = true; };
            nmwgf_WorldGenDungeons_generate = function () { self.overworldDungeon = true; };
            nmb_BlockFarmland_updateTick = function () { self.vanillaFarmland = (self.vanillaFarmland || 0) + 1; };
            var vanillaWithProperty = nmbs_BlockStateContainer$StateImplementation_withProperty;
            nmbs_BlockStateContainer$StateImplementation_withProperty = function (state, prop, moisture) {
                return state.forgejsFarmlandFixture ? { moisture: moisture.$value } : vanillaWithProperty.apply(null, arguments);
            };
        `;
        const workerRig = `
            self._startGate = function (fn) { nlessit_WorkerMain_setOnMessage$js_body$_3(fn); };
            self._clientPayload = function (channel, bytes, done, capture) {
                var packet, handler = new nmn_NetHandlerPlayServer();
                handler.$playerEntity = { $connection0: handler, $dimension: 0, $posX: 0, $posY: 0, $posZ: 0 };
                handler.fixtureId = 'sender';
                var roster = iudfo_ObjectArrayList__init_2(8);
                var players = [handler.$playerEntity,
                    { $connection0: { fixtureId: 'near' }, $dimension: 0, $posX: 2, $posY: 0, $posZ: 0 },
                    { $connection0: { fixtureId: 'edge' }, $dimension: 0, $posX: 3, $posY: 0, $posZ: 0 },
                    { $connection0: { fixtureId: 'nether' }, $dimension: -1, $posX: 0, $posY: 0, $posZ: 0 }];
                players.forEach(function (player, index) { roster.$a0.data[index] = player; });
                roster.$size4 = players.length;
                handler.$serverController = { $playerList: { $playerEntityList: roster } };
                if (capture) {
                    var watchers = iudfo_ObjectArrayList__init_2(4);
                    watchers.$a0.data[0] = players[2]; watchers.$size4 = 1;
                    var chunks = iudfl_Long2ObjectOpenHashMap__init_3(4);
                    iudfl_Long2ObjectOpenHashMap_put(chunks, nmsm_PlayerChunkMap_getIndex(-1, 0), { $players4: watchers });
                    var tracked = nmu_IntHashMap__init_0();
                    var world = { $playerChunkMap: { $playerInstances: chunks },
                        $theEntityTracker: { $trackedEntityHashTable: tracked } };
                    handler.fixtureEntity = { $entityId: 55, $world0: world };
                    var set = ju_HashSet__init_();
                    var entityWatcher = new nmep_EntityPlayerMP();
                    entityWatcher.$connection0 = players[1].$connection0;
                    ju_HashSet_add(set, entityWatcher);
                    nmu_IntHashMap_addKey(tracked, 55, { $trackedEntity: handler.fixtureEntity, $trackingPlayers: set });
                    handler.$serverController.$worldServers = { data: [world] };
                }

                var send = nmn_NetHandlerPlayServer_sendPacket, replies = [];
                if (capture) nmn_NetHandlerPlayServer_sendPacket = function (target, response) {
                    if (!$rt_resuming()) {
                        $rt_suspend(function (resume) { setTimeout(resume, 0); });
                        return;
                    }
                    $rt_nativeThread().status = 0;
                    var buf = nmnps_SPacketCustomPayload_getBufferData(response);
                    var out = $rt_createByteArray(nmn_PacketBuffer_readableBytes(buf));
                    nmn_PacketBuffer_getBytes(buf, nmn_PacketBuffer_readerIndex(buf), out);
                    replies.push({ sameHandler: target === handler, recipient: target.fixtureId,
                        channel: $rt_ustr(nmnps_SPacketCustomPayload_getChannelName(response)), bytes: new Uint8Array(out.data) });
                };

                $rt_startThread(function () {
                    if (!packet) {
                        var raw = inb_Unpooled_buffer0($rt_createByteArrayFromData(new Int8Array(bytes)), bytes.length);
                        if ($rt_suspending()) return;
                        raw.$writerIndex1 = bytes.length;
                        packet = nmnpc_CPacketCustomPayload__init_1($rt_str(channel), nmn_PacketBuffer__init_(raw));
                    }
                    nmnpc_CPacketCustomPayload_processPacket(packet, handler);
                    if (!$rt_suspending()) return nmn_PacketBuffer_readerIndex(nmnpc_CPacketCustomPayload_getBufferData(packet));
                }, function (value) {
                    if (capture) nmn_NetHandlerPlayServer_sendPacket = send;
                    done(capture ? { value: value, replies: replies } : value);
                });
            };

            self._serverLifecycle = function (world, chunk, done) {
                var server = { fixtureWorld: world };
                nless_EaglerMinecraftServer_startServer(server);
                nmwc_Chunk_onChunkLoad(chunk);
                $rt_startThread(function () { nms_MinecraftServer_tick(server); }, function (result) {
                    nmw_WorldServer_saveAllChunks(world);
                    nmwc_Chunk.prototype.$onChunkUnload.call(chunk);
                    nms_MinecraftServer_stopServer(server);
                    done(result);
                });
            };
            self._terrain = function (world, done) {
                var pos = { $x0: 16, $z0: -16 }, rand = {}, decorator = { $chunkPos: pos, $ironGen: {}, $coalGen: {} };
                nmwb_BiomeDecorator.prototype.$generateOres.call(decorator, world, rand);
                nmb_BlockSapling_generateTree({}, world, pos, {}, rand);
                var gen = {};
                self.newCaves = new nmwg_MapGenCaves();
                nmwg_ChunkGeneratorOverworld__init_(gen, world);
                self.cavesReplaced = gen.$caveGenerator === self.newCaves;
                $rt_startThread(function () { nmwb_BiomeDecorator.prototype.$genDecorations.call(decorator, {}, world, rand); }, done);
            };
            self._populate = function (world, done) {
                var noise = new nmwg_NoiseGeneratorOctaves(), next = self._replacementNoise = new nmwg_NoiseGeneratorOctaves();
                var nether = { $world13: world, $rand10: {}, dimension: 'nether', $lperlinNoise10: noise,
                    $lperlinNoise20: noise, $perlinNoise10: noise, $slowsandGravelNoiseGen: noise,
                    $netherrackExculsivityNoiseGen: noise, $scaleNoise0: noise, $depthNoise0: noise };
                var end = { $worldObj12: world, $rand8: {}, dimension: 'end' };
                var overworld = { $worldObj15: world, $rand9: {}, dimension: 'overworld' };
                $rt_startThread(function () { nmwg_ChunkGeneratorHell.prototype.$populate.call(nether, -2, 3); }, function () {
                    $rt_startThread(function () { nmwg_ChunkGeneratorEnd.prototype.$populate.call(end, -2, 3); }, function () {
                        $rt_startThread(function () {
                            nmwg_ChunkGeneratorOverworld.prototype.$populate.call(overworld, -2, 3);
                            return nether.$lperlinNoise10 === next;
                        }, done);
                    });
                });
            };
            self._testFarmland = function (done) {
                jl_Integer__clinit_();
                var pos = nmum_BlockPos__init_0(16, 64, 1), calls = 0;
                var world = { $isRemote: 0, $setBlockState: function (p, s, flags) {
                    if ($rt_resuming()) { $rt_nativeThread().status = 0; }
                    else { $rt_suspend(function (resume) { setTimeout(resume, 0); }); return; }
                    if (p === pos && s.moisture === 7 && flags === 2) calls++;
                } };
                var primordial = self.__nativeWaterProbe;
                self.server.nativeFarmlandWater = function (w, p) { return primordial && w === world && p === pos; };
                $rt_startThread(function () { nmb_BlockFarmland.prototype.$updateTick0.call({}, world, pos, { forgejsFarmlandFixture: true }, {}); },
                    function () { done(calls); });
            };
            self._update = function (exhaustion, done) {
                jl_Integer__clinit_();
                jl_Float__clinit_();
                jl_Character__clinit_();
                jnc_CoderResult__clinit_();
                iudf_HashCommon__clinit_();
                cgcc_ImmutableMap__clinit_();
                ju_Collections__clinit_();
                nless_EaglerIntegratedServerWorker_openChannels = ju_HashMap__init_();
                nless_EaglerIntegratedServerWorker_$callClinit = function () {};
                nlessi_ServerPlatformSingleplayer_$callClinit = function () {};
                nmn_EnumConnectionState_$callClinit();
                var player = new nmep_EntityPlayerMP();
                player.$world0 = { $isRemote: 0 };
                player.$entityUniqueID = nle_EaglercraftUUID__init_0(Long_ZERO, Long_ZERO);
                player.$foodStats = new nmu_FoodStats();
                player.$foodStats.$foodSaturationLevel = 5;
                player.$capabilities = new nmep_PlayerCapabilities();
                nmep_EntityPlayer_addExhaustion(player, exhaustion);
                var net = new nlesss_IntegratedServerPlayerNetworkManager();
                net.$playerChannel = $rt_str('fixture-local-channel');
                net.$packetState = nmn_EnumConnectionState_PLAY;
                ju_HashMap_put(nless_EaglerIntegratedServerWorker_openChannels, net.$playerChannel, net);
                nlesss_IntegratedServerPlayerNetworkManager_temporaryBuffer = nmn_PacketBuffer__init_(inb_Unpooled_buffer(256));
                player.$connection0 = new nmn_NetHandlerPlayServer();
                player.$connection0.$netManager = net;
                // Yield at the IPC boundary once, without replacing native packet framing.
                var post = nlessi_ServerPlatformSingleplayer_sendPacketTeaVM$js_body$_7;
                var yielded = false;
                nlessi_ServerPlatformSingleplayer_sendPacketTeaVM$js_body$_7 = function (channel, bytes) {
                    if ($rt_resuming()) $rt_nativeThread().status = 0;
                    else if (!yielded) {
                        yielded = true;
                        $rt_suspend(function (resume) { setTimeout(resume, 0); });
                        return;
                    }
                    post(channel, bytes);
                };
                $rt_startThread(function () { nme_EntityLivingBase_onUpdate(player); }, done);
            };
        `;
        const source = client.slice(0, at) + '\n' + serverLifecycleRig + epilogue + workerRig + '\n' + client.slice(at);
        const blob = sb.__rig.workerBlob(source, '\n');
        vm.runInContext(await blob.text(), worker, { timeout: 60000 });
        let readyAtStart = false;
        worker._startGate(() => { readyAtStart = !!worker.server; });
        listeners.get('message')({ data: { msg: 'native-start' } });
        await worker.__forgejsServerReady;
        await Promise.resolve();
        check('the worker blob loads the JAR before native startup continues', readyAtStart && worker.__forgejsRun.ok,
            JSON.stringify({ errors, log: worker.__forgejsRun && worker.__forgejsRun.log }));
        const serverEvents = [], world = { $isRemote: 0 }, chunk = { $worldObj2: world, $xPosition: 1, $zPosition: -1 };
        const watchServer = (name, receive) => worker.server.bus.registerOne(worker.server.eventType(name), {}, receive,
            { priority: worker.ForgeJS.require('tools/forgejs/eventbus.js').EventPriority.NORMAL });
        for (const phase of ['Load', 'Save', 'Unload']) watchServer('net.minecraftforge.event.world.WorldEvent$' + phase,
            event => { if (event.getWorld() === world) serverEvents.push('world:' + phase); });
        for (const phase of ['Load', 'Unload']) watchServer('net.minecraftforge.event.world.ChunkEvent$' + phase,
            event => { if (event.getWorld() === world && event.getChunk() === chunk) serverEvents.push('chunk:' + phase); });
        watchServer('net.minecraftforge.fml.common.gameevent.TickEvent$ServerTickEvent', event => serverEvents.push(event.phase.name));
        const lifecycleEvents = [];
        worker.server.installServerLifecycle((name, server) => lifecycleEvents.push([name, server.fixtureWorld === world, !!server.$serverRunning]));
        await new Promise(resolve => worker._serverLifecycle(world, chunk, resolve));
        check('native worker delivers FML server startup and shutdown phases in order',
            lifecycleEvents.map(([name, sameWorld]) => sameWorld ? name : 'wrong server').join(',') ===
            'FMLServerAboutToStartEvent,FMLServerStartingEvent,FMLServerStartedEvent,FMLServerStoppingEvent,FMLServerStoppedEvent' &&
            lifecycleEvents[1]?.[2] === false && lifecycleEvents[2]?.[2] === true,
            JSON.stringify(lifecycleEvents));
        check('integrated-worker hooks preserve world, chunk and tick order across suspension',
            serverEvents.join(',') === 'world:Load,chunk:Load,START,END,world:Save,chunk:Unload,world:Unload', JSON.stringify(serverEvents));
        const generation = [], priority = worker.ForgeJS.require('tools/forgejs/eventbus.js').EventPriority.NORMAL;
        const oreBus = worker.server.getStatic('net.minecraftforge.common.MinecraftForge', 'ORE_GEN_BUS', 'Lnet/minecraftforge/fml/common/eventhandler/EventBus;');
        for (const phase of ['Pre','GenerateMinable','Post']) oreBus.registerOne(
            worker.server.eventType('net.minecraftforge.event.terraingen.OreGenEvent$' + phase), {}, event => {
                generation.push(phase === 'GenerateMinable' ? event.getType().$enumName : phase);
                if (phase === 'GenerateMinable' && event.getType().$enumName === 'IRON') event.setResult('DENY');
            }, { priority });
        worker.server.terrainBus.registerOne(worker.server.eventType('net.minecraftforge.event.terraingen.SaplingGrowTreeEvent'), {},
            event => event.setResult('DENY'), { priority });
        const decoration = [];
        for (const phase of ['Pre','Decorate','Post']) worker.server.terrainBus.registerOne(
            worker.server.eventType('net.minecraftforge.event.terraingen.DecorateBiomeEvent$' + phase), {}, event => {
                decoration.push(phase === 'Decorate' ? event.getType().$enumName : phase);
                if (phase === 'Decorate' && event.getType().$enumName === 'FLOWERS') event.setResult('DENY');
            }, { priority });
        worker.server.terrainBus.registerOne(worker.server.eventType('net.minecraftforge.event.terraingen.InitMapGenEvent'), {},
            event => { if (event.getType().$enumName === 'CAVE') event.setNewGen(worker.newCaves); }, { priority });
        await new Promise(resolve => worker._terrain(world, resolve));
        check('native decoration scopes denial and accepts compatible replacement map generators',
            decoration.join(',') === 'Pre,FLOWERS,CACTUS,Post' && !worker.flowersRan && worker.cactusRan && worker.cavesReplaced,
            JSON.stringify(decoration));
        check('native ore and sapling sites honor denial without suppressing allowed ore',
            generation.join(',') === 'Pre,IRON,COAL,Post' && worker.oreRan === 1 && !worker.treeRan, JSON.stringify(generation));
        const population = [];
        worker.server.terrainBus.registerOne(worker.server.eventType('net.minecraftforge.event.terraingen.InitNoiseGensEvent'), {}, event => {
            event.getNewValues().setLPerlin1(worker._replacementNoise);
        }, { priority });
        for (const phase of ['Pre','Populate','Post']) worker.server.terrainBus.registerOne(
            worker.server.eventType('net.minecraftforge.event.terraingen.PopulateChunkEvent$' + phase), {}, event => {
                const type = phase === 'Populate' ? event.getType().$enumName : phase;
                population.push([event.getGen().dimension, type, event.getChunkX(), event.getChunkZ(), event.isHasVillageGenerated()]);
                if (type === 'FIRE' || type === 'CUSTOM') event.setResult('DENY');
            }, { priority });
        const replacedNoise = await new Promise(resolve => worker._populate(world, resolve));
        check('native Nether, End and Overworld population call Forge decisions with scoped coordinates and village results',
            JSON.stringify(population) === JSON.stringify([
                ['nether','Pre',-2,3,false],['nether','FIRE',-2,3,false],['nether','GLOWSTONE',-2,3,false],['nether','Post',-2,3,false],
                ['end','Pre',-2,3,false],['end','CUSTOM',-2,3,false],['end','Post',-2,3,false],
                ['overworld','Pre',-2,3,false],['overworld','DUNGEON',-2,3,true],['overworld','Post',-2,3,true]
            ]) && !worker.netherFire && worker.netherGlowstone && !worker.endIsland && worker.overworldDungeon, JSON.stringify(population));
        check('native Nether generation accepts the noise context replacement', replacedNoise === true, JSON.stringify(errors));
        const nativeWater = worker.server.nativeFarmlandWater;
        try {
            worker.__nativeWaterProbe = true;
            const hydrated = await new Promise(resolve => worker._testFarmland(resolve));
            worker.__nativeWaterProbe = false;
            const vanilla = await new Promise(resolve => worker._testFarmland(resolve));
            check('native farmland hydrates once across suspension and delegates unticketed blocks',
                hydrated === 1 && vanilla === 0 && worker.vanillaFarmland === 1);
        } finally { worker.server.nativeFarmlandWater = nativeWater; }
        const serverChannel = worker.server.registry.newEventDrivenChannel('forgejs:fixture');
        const serverPacket = worker.server.eventType('net.minecraftforge.fml.common.network.FMLNetworkEvent$ServerCustomPacketEvent');
        let rawSeen;
        serverChannel.registerOne(serverPacket, {}, event => {
            rawSeen = [event.getPacket().channel(), event.getPacket().payload().readUnsignedByte(), event.getHandler()];
        }, { priority: worker.ForgeJS.require('tools/forgejs/eventbus.js').EventPriority.NORMAL });
        const runPayload = start => new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('native custom payload timed out')), 2000);
            start(value => { clearTimeout(timer); resolve(value); });
        });
        const outbound = await runPayload(done => sb.__rig.captureClientPayload('forgejs:fixture', Uint8Array.of(219), done));
        const readerIndex = await runPayload(done => worker._clientPayload(outbound.channel, outbound.bytes, done));
        check('client native custom payload reaches the integrated server channel without consuming the buffer',
            outbound.channel === 'forgejs:fixture' && outbound.bytes[0] === 219 && rawSeen?.[0] === outbound.channel &&
            rawSeen?.[1] === 219 && !!rawSeen?.[2] && readerIndex === 0, JSON.stringify({ outbound, rawSeen: rawSeen && [rawSeen[0], rawSeen[1], !!rawSeen[2]], readerIndex }));
        const updateType = worker.server.eventType('net.minecraftforge.event.entity.living.LivingEvent$LivingUpdateEvent');
        // Stop vanilla beyond the Forge seam: the fixture has no loaded world.
        worker.server.bus.registerOne(updateType, {}, event => { worker.seenUpdate = (worker.seenUpdate || 0) + 1; event.setCanceled(true); }, { priority: worker.ForgeJS.require('tools/forgejs/eventbus.js').EventPriority.LOWEST });
        const result = await Promise.race([new Promise(resolve => { worker._done = resolve; vm.runInContext("_update(1.5, _done)", worker, { timeout: 3000 }); }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('server tick stalled')), 2000))]);
        if (result && result.stack) throw result;
        check('the native integrated connection resumes and frames both JAR messages once', worker.seenUpdate === 1 && wire.length === 2 &&
            wire.every(packet => packet.ch === 'fixture-local-channel'), JSON.stringify({ wire: wire.map(packet => packet.ch), seen: worker.seenUpdate, result: String(result), unbound: worker.server.unbound(), failure: worker.server.bus.lastFailure }));
        for (const frame of wire) sb.__rig.handleWire(fakeMinecraft, frame.dat);
        for (const frame of wire) sb.__rig.drainTask(fakeMinecraft);
        check('the worker JAR updates both stats over the native packet codec',
            fakeMinecraft.$player.$foodStats.$foodExhaustionLevel === 1.5 &&
            fakeMinecraft.$player.$foodStats.$foodSaturationLevel === 5,
            JSON.stringify({ stats: fakeMinecraft.$player.$foodStats, failures: worker.server.bus.lastFailure, errors }));
        rects.length = 0;
        liveRuntime.bus.post(liveRuntime.makeEvent('net.minecraftforge.client.event.RenderGameOverlayEvent$Pre', {
            elementType: liveRuntime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'].FOOD,
            partialTicks: 1, resolution: { getScaledWidth: () => 854, getScaledHeight: () => 480 }
        }));
        check('the HUD displays exhaustion produced by the native server player',
            JSON.stringify(rects) === JSON.stringify([[488, 441, 51, 18, 30, 9]]), JSON.stringify(rects));
        // Substitute only the interpreter boundary; packet dispatch and the
        // resumable native send still run through the compiled worker.
        const replyChannel = worker.server.registry.newSimpleChannel('forgejs:reply');
        const requestClass = { $class: 'fixture.Request' }, replyClass = { $class: 'fixture.Reply' };
        replyChannel.registerMessage('fixture.Handler', requestClass, 3, worker.server.SIDE.SERVER);
        replyChannel.registerMessage('fixture.Handler', replyClass, 8, worker.server.SIDE.CLIENT);
        let calls = 0;
        worker.server.useJar({
            classes: { has: () => true },
            instanceOf: name => ({ $jar: name }),
            invokeJar(owner, name, desc, args, obj) {
                if (name === 'fromBytes') obj.value = args[0].readUnsignedByte();
                if (name === 'onMessage') {
                    calls++;
                    if (args[1].getServerHandler() !== args[1].netHandler) throw new Error('Wrong server handler');
                    try {
                        args[1].getClientHandler();
                        throw new Error('Expected wrong-side MessageContext accessor to throw');
                    } catch (error) {
                        if (error.$throwable !== 'java.lang.ClassCastException') throw error;
                    }
                    if (args[0].value === 99) {
                        const packet = value => ({ $jar: replyClass.$class, value });
                        const { TargetPoint } = worker.ForgeJS.require('tools/forgejs/forge/network.js');
                        replyChannel.sendToAll(packet(1));
                        replyChannel.sendToDimension(packet(2), -1);
                        replyChannel.sendToAllAround(packet(3), new TargetPoint(0, 0, 0, 0, 3));
                        replyChannel.sendToAllTracking(packet(4), new TargetPoint(0, -0.1, 10000, 0, 0));
                        replyChannel.sendToAllTracking(packet(5), args[1].getServerHandler().fixtureEntity);
                        replyChannel.sendToAllTracking(packet(6), new TargetPoint(7, -0.1, 0, 0, 99));
                        replyChannel.sendToAllTracking(packet(7), new TargetPoint(0, 0, 0, 0, 99));
                        return null;
                    }
                    return { $jar: replyClass.$class, value: args[0].value + 1 };
                }
                if (name === 'toBytes') args[0].writeByte(obj.value);
            }
        });
        const response = await runPayload(done => worker._clientPayload('forgejs:reply', Uint8Array.of(3, 42), done, true));
        const reply = response.replies[0];
        check('a returned IMessage resumes once and replies only to the requesting player', calls === 1 &&
            response.value === 0 && response.replies.length === 1 && reply.sameHandler && reply.channel === 'forgejs:reply' &&
            String(reply.bytes) === '8,43', JSON.stringify({ calls, response }));
        const broadcast = await runPayload(done => worker._clientPayload('forgejs:reply', Uint8Array.of(3, 99), done, true));
        check('native broadcasts select roster, radius, and actual chunk/entity watchers exactly once', calls === 2 &&
            broadcast.replies.every(packet => packet.channel === 'forgejs:reply' && packet.bytes[0] === 8) &&
            broadcast.replies.map(packet => packet.bytes[1] + ':' + packet.recipient).join(',') ===
                '1:sender,1:near,1:edge,1:nether,2:nether,3:sender,3:near,4:edge,5:near', JSON.stringify(broadcast));
    } catch (error) {
        check('the integrated worker fixture completes', false, String(error && error.stack || error));
    }
    try {
        let localRuntime;
        const install = bridge.useSingleplayerRuntime;
        bridge.useSingleplayerRuntime = runtime => { localRuntime = runtime; install(runtime); };
        const started = new Promise(resolve => sb.__rig.startLocal(resolve));
        check('forced same-thread startup waits for server-side JAR initialization', !sb.__localStarted);
        const result = await started;
        if (result && result.stack) throw result;
        check('same-thread startup keeps its server registry separate from the client',
            sb.__localStarted === 1 && localRuntime && localRuntime.initEvent([]).getSide().isServer()
            && localRuntime.registry !== liveRuntime.registry && sb.__forgejsRuntime === liveRuntime
            && localRuntime.registry.getChannel('appleskin').discriminators.size === 2);
    } catch (error) {
        check('the same-thread startup fixture completes', false, String(error && error.stack || error));
    }
    sb.__rig && typeof sb.__rig.setMinecraft === 'function' && sb.__rig.setMinecraft(null);

    /* one full draw with the platform GL stubbed to a recorder: the guards say
     * why in words, the readback and the taps actually run, and every
     * GlStateManager flag is back where the draw found it */
    if (bridge.godrays && typeof bridge.lookup === 'function' && typeof bridge.wrap === 'function') {
        const readState = () => ({
            blend: bridge.lookup('nleo_GlStateManager_stateBlend'),
            depth: bridge.lookup('nleo_GlStateManager_stateDepthTest'),
            depthMask: bridge.lookup('nleo_GlStateManager_stateDepthMask'),
            alpha: bridge.lookup('nleo_GlStateManager_stateAlphaTest'),
            alphaRef: bridge.lookup('nleo_GlStateManager_stateAlphaTestRef'),
            lighting: bridge.lookup('nleo_GlStateManager_stateLighting'),
            fog: bridge.lookup('nleo_GlStateManager_stateFog'),
            cull: bridge.lookup('nleo_GlStateManager_stateCull'),
            texture: bridge.lookup('nleo_GlStateManager_stateTexture'),
            colorR: bridge.lookup('nleo_GlStateManager_stateColorR'),
            colorA: bridge.lookup('nleo_GlStateManager_stateColorA')
        });
        const stub = (name, value) => bridge.wrap(name, () => value);
        const realCelestial = bridge.lookup('nmw_World_getCelestialAngle');
        const realRain = bridge.lookup('nmw_World_getRainStrength');
        const realFov = bridge.lookup('nmcr_EntityRenderer_getFOVModifier');
        const realMc = bridge.lookup('nmc_Minecraft_getMinecraft');
        const realRes = bridge.lookup('nle_EagRuntime_getRequiredResourceString');
        const prevCtx = bridge.lookup('nlei_PlatformOpenGL_ctx');
        const grCalls = [];
        let grSeq = 1;
        const grCtx = new Proxy({ canvas: { width: 320, height: 240, style: {} },
            drawingBufferWidth: 320, drawingBufferHeight: 240 }, {
            get(target, prop) {
                if (prop in target) return target[prop];
                if (typeof prop !== 'string') return undefined;
                if (/^[A-Z0-9_]+$/.test(prop)) return prop;
                const rec = function () {
                    grCalls.push(prop);
                    if (prop === 'getError') return 0;
                    if (prop === 'isContextLost') return false;
                    if (prop === 'getShaderParameter' || prop === 'getProgramParameter') return true;
                    if (prop === 'getAttribLocation') return 0;
                    if (prop === 'getUniformLocation') return null;
                    if (prop === 'getParameter') return 4096;
                    if (/InfoLog$/.test(prop)) return '';
                    if (prop === 'getSupportedExtensions') return [];
                    if (/^create/.test(prop)) return { __gr: grSeq++ };
                    return undefined;
                };
                target[prop] = rec;
                return rec;
            }
        });
        const world = { $provider: { $isSurfaceWorld: () => true } };
        const renderer = {
            $mc0: {
                $world: world,
                $renderViewEntity: { $rotationYaw: 90, $rotationPitch: 0 },
                $gameSettings: { $thirdPersonView: 0, $anaglyph: false },
                $displayWidth: 320, $displayHeight: 240
            }
        };
        try {
            stub('nmw_World_getCelestialAngle', () => 0.24); /* the sun just above the western horizon */
            stub('nmw_World_getRainStrength', () => 0);
            stub('nmcr_EntityRenderer_getFOVModifier', () => 70);
            stub('nmc_Minecraft_getMinecraft', () => ({ $gameSettings: { $anaglyph: false } }));
            /* the harness has no EPK archive; an empty shader source still goes
             * through the real compile/link path against the recorder — and it
             * has to be a real jl_String, the shader builder appends it as one */
            const emptyJlStr = bridge.lookup('(function(){ var sb = new jl_StringBuilder();'
                + ' jl_AbstractStringBuilder__init_(sb); return jl_StringBuilder_toString(sb); })()');
            stub('nle_EagRuntime_getRequiredResourceString', () => emptyJlStr);
            /* and the GL bootstrap that fills the shader headers never ran */
            bridge.lookup('nleo_GLSLHeader_$callClinit()');
            bridge.lookup('(function(){ var sb = new jl_StringBuilder();'
                + ' jl_AbstractStringBuilder__init_(sb); var s = jl_StringBuilder_toString(sb);'
                + ' nleo_GLSLHeader_header = s; nleo_GLSLHeader_gles2CompatFile = s; })()');
            configs.set('godrays', '1');
            bridge.godrays.poll();

            stub('nmw_World_getCelestialAngle', () => 0.5); /* midnight */
            check('at midnight the draw stops at the horizon and says so',
                bridge.godrays.draw(renderer, 0.5) === false
                && bridge.godrays.status() === 'the sun is below the horizon',
                bridge.godrays.status());
            stub('nmw_World_getCelestialAngle', () => 0.24);
            renderer.$mc0.$renderViewEntity.$rotationYaw = -90; /* facing east, sun in the west */
            check('facing away from the sun it stops and says so',
                bridge.godrays.draw(renderer, 0.5) === false
                && bridge.godrays.status() === 'the sun is behind you',
                bridge.godrays.status());
            renderer.$mc0.$renderViewEntity.$rotationYaw = 90;
            renderer.$mc0.$gameSettings.$thirdPersonView = 1;
            check('in third person it stays out of the way',
                bridge.godrays.draw(renderer, 0.5) === false
                && bridge.godrays.status() === 'first person only',
                bridge.godrays.status());
            renderer.$mc0.$gameSettings.$thirdPersonView = 0;
            renderer.$mc0.$gameSettings.$anaglyph = true;
            check('with anaglyph3D on it stands down',
                bridge.godrays.draw(renderer, 0.5) === false
                && bridge.godrays.status() === 'anaglyph3D is on',
                bridge.godrays.status());
            renderer.$mc0.$gameSettings.$anaglyph = false;
            world.$provider.$isSurfaceWorld = () => false;
            check('outside the surface world it does not run',
                bridge.godrays.draw(renderer, 0.5) === false
                && bridge.godrays.status() === 'not in this dimension',
                bridge.godrays.status());
            world.$provider.$isSurfaceWorld = () => true;

            const before = readState();
            sb.__grCtx = grCtx;
            bridge.lookup('nlei_PlatformOpenGL_$callClinit()');
            /* extension detection never ran here; claim the native VAO path */
            bridge.lookup('nlei_PlatformOpenGL_vertexArrayImpl = 0');
            bridge.lookup('nlei_PlatformOpenGL_ctx = __grCtx');
            let drew = null, drawErr = null;
            try { drew = bridge.godrays.draw(renderer, 0.5); }
            catch (e) { drawErr = e; }
            const after = readState();
            check('facing the sun, the draw runs the whole pipeline',
                drew === true && !drawErr && bridge.godrays.status() === 'drawing',
                drawErr ? String(drawErr && drawErr.stack || drawErr)
                        : JSON.stringify({ drew, status: bridge.godrays.status() }));
            check('the frame was read back and the taps were drawn',
                grCalls.includes('readPixels')
                && (grCalls.includes('drawArrays') || grCalls.includes('drawElements')),
                JSON.stringify([...new Set(grCalls)]));
            const safe = obj => Object.entries(obj).map(([k, v]) => {
                if (v === null || typeof v !== 'object') return k + '=' + (v === true ? 1 : v === false ? 0 : v);
                try { return k + '=' + JSON.stringify(Array.from(v.data || v)); }
                catch (e) { return k + '=OBJ(' + Object.keys(v).join('/') + ')'; }
            }).join(' ');
            check('every GlStateManager flag is back where the draw found it',
                safe(before) === safe(after), safe(before) + ' vs ' + safe(after));
        } finally {
            /* the rest of the suite runs on the real client — put it all back */
            try { bridge.wrap('nmw_World_getCelestialAngle', () => realCelestial); } catch (e) {}
            try { bridge.wrap('nmw_World_getRainStrength', () => realRain); } catch (e) {}
            try { bridge.wrap('nmcr_EntityRenderer_getFOVModifier', () => realFov); } catch (e) {}
            try { bridge.wrap('nmc_Minecraft_getMinecraft', () => realMc); } catch (e) {}
            try { bridge.wrap('nle_EagRuntime_getRequiredResourceString', () => realRes); } catch (e) {}
            try { bridge.lookup('nleo_GLSLHeader_header = null; nleo_GLSLHeader_gles2CompatFile = null'); } catch (e) {}
            try {
                sb.__grPrevCtx = prevCtx;
                bridge.lookup('nlei_PlatformOpenGL_ctx = __grPrevCtx');
            } catch (e) {}
            configs.delete('godrays');
            bridge.godrays.poll();
        }
        check('switched off, the status says off again',
            bridge.godrays.status() === 'off' && bridge.godrays.isEnabled() === false,
            bridge.godrays.status());
    }

    if (failures.length) {
        failures.forEach(f => console.log('  FAIL ' + f));
        console.log('\nlive mod: ' + pass + ' passed, ' + failures.length + ' failed');
        process.exit(1);
    }
    console.log('live mod: ' + pass + ' passed, 0 failed (' + (Date.now() - t0) + ' ms, '
        + Math.round(client.length / 1024) + ' KB of client)');
    console.log(real ? 'LIVE MOD OK — the overlay ran' : 'LIVE MOD OK — stopped where the report says');
    process.exit(0);
})();
