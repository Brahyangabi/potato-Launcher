#!/usr/bin/env node
/**
 * The loader, in a page-shaped sandbox.
 *
 * Everything here is the code that ships to the browser, run with no Node APIs: the
 * jar reader, the flattened runtime bundle, and the starter that FML's phases and a
 * HUD event go through. The only things faked are the ones a real page has and a
 * test does not — `fetch` over the launcher's URLs, `localStorage`, and the client's
 * own globals.
 *
 * This is where "does it work in the page" gets an answer without a browser: if the
 * sandbox runs the phases and produces a report, the page will too.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');
const SRG = path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* ---------- a page, minus the browser ---------- */

function makeSandbox(opts = {}) {
    const store = new Map();
    const jarBytes = new Uint8Array(fs.readFileSync(JAR));
    const srgText = fs.readFileSync(SRG, 'utf8');
    const logs = [];

    const sb = {
        console: {
            log: (...a) => logs.push(a.join(' ')),
            warn: (...a) => logs.push(a.join(' ')),
            error: (...a) => logs.push('ERROR ' + a.join(' '))
        },
        setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms || 0, 5)),
        clearTimeout,
        fetch: url => {
            if (/\.jar$/.test(String(url))) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    arrayBuffer: () => Promise.resolve(jarBytes.buffer.slice(0))
                });
            }
            if (/mcp-1\.12\.2\.json$/.test(String(url))) {
                return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(srgText)) });
            }
            return Promise.resolve({ ok: false, status: 404 });
        },
        localStorage: {
            getItem: k => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => { store.set(k, String(v)); },
            removeItem: k => { store.delete(k); }
        },
        TextDecoder,
        DataView,
        Uint8Array,
        ArrayBuffer,
        Blob,
        Response,
        DecompressionStream,
        Object,
        Array,
        String,
        Number,
        Boolean,
        Symbol,
        Set,
        Map,
        WeakMap,
        Proxy,
        Error,
        TypeError,
        JSON,
        Math,
        Date,
        parseInt,
        parseFloat,
        isNaN,
        isFinite,
        Infinity,
        NaN,
        performance: { now: () => Date.now() },
        location: { href: 'https://example.test/potato-Launcher/index.html' }
    };
    sb.window = sb;
    sb.self = sb;
    sb.globalThis = sb;
    vm.createContext(sb);

    /* The client, in the shape the real one has it: TeaVM keeps a field as `$name`,
     * so the instance a mod reaches for is `$player` and the frame's resolution is
     * the client's own `$scaledResolution`.
     *
     * And it is *not* a global. The real client is one big function body, so its
     * classes are bindings in that scope and `window.nmc_Minecraft` is undefined;
     * the epilogue publishes `forgejsClient.lookup` to reach them. Standing that up
     * here is what makes this sandbox able to fail the way the browser failed. */
    const clientScope = {};
    if (opts.withClient !== false) {
        const foodStats = { $foodLevel: 20, $foodSaturationLevel: 5, $foodExhaustionLevel: 2.5 };
        const player = { $foodStats: foodStats };
        player.$getFoodStats = function () { return this.$foodStats; };
        clientScope.nmc_Minecraft_theMinecraft = {
            $scaledResolution: { $scaledWidth: 854, $scaledHeight: 480, $scaleFactor: 1 },
            $player: player,
            $ingameGUI: { $drawTexturedModalRect: function () {} },
            $getTextureManager: function () { return this.$renderEngine; },
            $renderEngine: { $bindTexture: function () {} },
            $gameSettings: { $showDebugInfo: 0 },
            $fontRendererObj: {}
        };
        clientScope.nmc_Minecraft = function () {};
        clientScope.nmc_Minecraft_getMinecraft = function () {
            throw new Error('getMinecraft is resumable and must not be called from a page callback');
        };
    }
    if (opts.withBridge !== false) {
        sb.forgejsClient = {
            lookup: name => (Object.prototype.hasOwnProperty.call(clientScope, name) ? clientScope[name] : null),
            deobf: () => null,
            wrap: () => 'not in this sandbox'
        };
    }

    /* what the launch config hands over */
    sb.__forgejsConfig = {
        instance: '1.12.2-forgejs',
        minecraft: '1.12.2',
        assetBase: 'https://example.test/resources/fonts/',
        jarUrl: 'https://example.test/potato-Launcher/AppleSkin-mc1.12-1.0.14.jar',
        srgUrl: 'https://example.test/potato-Launcher/tools/forgejs/data/mcp-1.12.2.json'
    };
    sb.__forgejsMods = [{ id: 'appleskin', name: 'AppleSkin', jar: 'AppleSkin-mc1.12-1.0.14.jar',
        mainClass: 'squeek.appleskin.AppleSkin' }];
    sb.__forgejsModClass = 'squeek.appleskin.AppleSkin';

    return { sb, logs, store };
}

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

function load(sb, relative) {
    const file = path.join(ROOT, relative);
    vm.runInContext(fs.readFileSync(file, 'utf8'), sb, { filename: relative });
}

function waitFor(sb, predicate, ms) {
    const deadline = Date.now() + (ms || 4000);
    return new Promise(resolve => {
        const tick = () => {
            if (predicate()) return resolve(true);
            if (Date.now() > deadline) return resolve(false);
            setTimeout(tick, 10);
        };
        tick();
    });
}

(async () => {
    const { sb, logs, store } = makeSandbox();

    check('the bundle is built', fs.existsSync(path.join(ROOT, 'tools/forgejs/page/runtime.js')));
    load(sb, 'tools/forgejs/jar-meta.js');
    check('the page has a jar reader', !!sb.ForgeJarMeta && typeof sb.ForgeJarMeta.unzip === 'function');

    load(sb, 'tools/forgejs/page/runtime.js');
    check('the bundle defines ForgeJS', !!sb.ForgeJS && Array.isArray(sb.ForgeJS.modules));
    check('and it carries the whole loader', sb.ForgeJS.modules.length >= 14, String(sb.ForgeJS.modules.length));
    check('with no Node in it', !/require\(\s*'(fs|path|zlib|https)'/.test(
        fs.readFileSync(path.join(ROOT, 'tools/forgejs/page/runtime.js'), 'utf8')));

    let escaped = null;
    try { load(sb, 'tools/forgejs/page/forge.js'); } catch (e) { escaped = e; }
    check('the starter loads without throwing', escaped === null, escaped && escaped.message);
    check('and installs itself', typeof sb.forgejsStart === 'function');
    check('with a report before anything runs', !!sb.__forgejsRun, JSON.stringify(sb.__forgejsRun));

    const finished = await waitFor(sb, () => {
        const r = sb.__forgejsRun;
        return r && (r.ok === true || r.error !== null || r.waitingFor);
    }, 8000);

    const run = sb.__forgejsRun || {};
    check('the run reaches a verdict instead of hanging', finished, run.stage);
    check('it got through both FML phases', run.calls > 0 && !/preInit|init failed/.test(String(run.error)),
        run.stage + ' / ' + run.error);
    check('it interpreted the jar in the page', run.calls >= 20, String(run.calls));
    check('the client symbol it knows was mounted', (run.client || []).some(c => /Minecraft\.getMinecraft/.test(c)),
        JSON.stringify(run.client));

    /* the client is reached through the bridge, because that is the only thing that
     * exists in the browser: its classes live in a function scope, not on window */
    check('the page found the client without a global', run.instance === true,
        JSON.stringify([run.instance, typeof sb.nmc_Minecraft_theMinecraft]));
    check('and nothing was put on the page global to make that work',
        typeof sb.nmc_Minecraft_theMinecraft === 'undefined' && typeof sb.nmc_Minecraft === 'undefined');
    check('the page never reads a client class off window',
        read('tools/forgejs/page/forge.js').indexOf('window.nmc_Minecraft_theMinecraft') < 0);

    /* the resolution comes off the client, not out of a second calculation */
    check('the event carried the client\'s own resolution',
        Array.isArray(run.resolution) && run.resolution[0] === 854 && run.resolution[1] === 480
        && run.resolution[2] === 1, JSON.stringify(run.resolution));
    check('and the client\'s own player', run.player === true);

    /* the HUD probe: either it ran, or it named the symbol it needed. In this
     * sandbox there is no client bridge (the epilogue is not spliced in), so the
     * answer has to be the first client *static* the render path wants. */
    const hudVerdict = run.ok === true ? 'ran' : run.stage + ': ' + run.error;
    check('the hud probe produced a real answer',
        run.ok === true || (run.stage === 'hud' && (!!run.error || !!run.waitingFor)), hudVerdict);
    if (run.ok !== true && run.error) {
        check('the answer names a client symbol, not an internal one',
            /not bound/.test(String(run.error)) && /net\.minecraft\./.test(String(run.error)),
            String(run.error));
        check('it is the GL state the overlay needs first',
            /GlStateManager\.enableBlend/.test(String(run.error)), String(run.error));
        check('and the wanted list is what a person can act on',
            Array.isArray(run.wanted) && run.wanted.some(w => /GlStateManager/.test(w.symbol)),
            JSON.stringify(run.wanted));
    }

    /* the mod wrote its config through localStorage, which is what the page has */
    const storedKeys = [...store.keys()].filter(k => k.indexOf('potato.forgejs.cfg.') === 0);
    check('the mod\'s config went to storage', storedKeys.length === 1, JSON.stringify([...store.keys()]));
    check('and it is the mod\'s own config text',
        /show\.food\.values\.in\.tooltip/.test(store.get(storedKeys[0]) || ''),
        (store.get(storedKeys[0]) || '').slice(0, 60));

    /* a page with no client should report that, not crash */
    const bare = makeSandbox({ withClient: false, withBridge: false });
    load(bare.sb, 'tools/forgejs/jar-meta.js');
    load(bare.sb, 'tools/forgejs/page/runtime.js');
    load(bare.sb, 'tools/forgejs/page/forge.js');
    const bareFinished = await waitFor(bare.sb, () => {
        const r = bare.sb.__forgejsRun;
        return r && (r.ok === true || r.error !== null || r.stage === 'waiting');
    }, 8000);
    const bareRun = bare.sb.__forgejsRun || {};
    check('without a client instance the run waits instead of pretending', bareFinished, bareRun.stage);
    check('and it says what it is waiting for', bareRun.ok !== true
        && (bareRun.stage === 'waiting' || !!bareRun.error), JSON.stringify([bareRun.stage, bareRun.error]));

    console.log('');
    if (run.log && process.env.FORGEJS_VERBOSE) run.log.forEach(l => console.log('  ' + l));
    if (failures.length) {
        failures.forEach(f => console.log('  FAIL ' + f));
        console.log('\npage: ' + pass + ' passed, ' + failures.length + ' failed');
        console.log('  stage: ' + run.stage + '  calls: ' + run.calls + '  error: ' + run.error);
        process.exit(1);
    }
    console.log('page: ' + pass + ' passed, 0 failed  (stage ' + run.stage + ', '
        + run.calls + ' interpreted calls, ' + (run.error || 'no error') + ')');
    console.log('PAGE OK');
    process.exit(0);
})();
