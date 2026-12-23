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

/* ---------- the client's own class table, in the shape the client hands it over ---------- */

/* Base64VarIntArray: five bits per character, continuation while there is more.
 * The alphabet is the table's own (`metadata.js` exports the *decoder*, which is
 * indexed by character code). */
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function encodeVarInts(values) {
    return values.map(value => {
        let rest = value;
        let out = '';
        do {
            const payload = rest & 31;
            rest = rest >>> 5;
            out += B64_ALPHABET[payload | (rest > 0 ? 32 : 0)];
        } while (rest > 0);
        return out;
    }).join('');
}

/**
 * `[poolA, poolB, nameIndices, jsClassName, funcIndices, …]` — **flat**, one triple
 * per class. A nested table reads as zero classes and says nothing about why.
 */
function deobfTable(classes, methods) {
    const pool = [];
    const at = new Map();
    const triples = [];
    for (const [java, js] of classes) {
        const indices = java.split('.').map(part => {
            if (!at.has(part)) { at.set(part, pool.length); pool.push(part); }
            return at.get(part);
        });
        triples.push(encodeVarInts(indices), js, '');
    }
    /* the per-class function pairs live in the second pool; the map the runtime
     * reads is global, so one class carrying them is enough */
    const poolB = [];
    const atB = new Map();
    const indexOf = name => {
        if (!atB.has(name)) { atB.set(name, poolB.length); poolB.push(name); }
        return atB.get(name);
    };
    if (triples.length) {
        triples[2] = encodeVarInts((methods || []).reduce(
            (all, [js, java]) => all.concat([indexOf(js), indexOf(java)]), []));
    }
    return [pool, poolB, ...triples];
}

/* the classes this sandbox's fake client answers, named the way the build names
 * them (the js name is the one the client's own table reports) */
const deobfClasses = [
    ['net.minecraft.util.NonNullList', 'nmu_NonNullList'],
    ['java.lang.Object', 'jl_Object'],
    ['net.minecraft.client.Minecraft', 'nmc_Minecraft'],
    ['net.minecraft.entity.EntityLivingBase', 'nme_EntityLivingBase'],
    ['net.minecraft.client.gui.Gui', 'nmcg_Gui'],
    ['net.minecraft.client.gui.GuiIngame', 'nmcg_GuiIngame'],
    ['net.minecraft.client.renderer.GlStateManager', 'nleo_GlStateManager'],
    ['net.minecraft.client.renderer.texture.TextureManager', 'nmcrt_TextureManager'],
    ['net.minecraft.entity.player.EntityPlayer', 'nmep_EntityPlayer'],
    ['net.minecraft.util.FoodStats', 'nmu_FoodStats'],
    ['net.minecraft.item.ItemStack', 'nmi_ItemStack'],
    ['net.minecraft.item.Item', 'nmi_Item'],
    ['net.minecraft.item.ItemFood', 'nmi_ItemFood']
];

/* the methods this build declares, named the way it names them: the js function,
 * then the MCP name the jar's SRG reference translates to. `getHeldItemMainhand`
 * is declared on `EntityLivingBase`, not on `EntityPlayer`, which is exactly the
 * case a jar has to be able to call. */
const deobfMethods = [
    ['gco_Ordering_from', 'from'],
    ['nmep_EntityPlayer_getFoodStats', 'getFoodStats'],
    ['nme_EntityLivingBase_getHeldItemMainhand', 'getHeldItemMainhand'],
    ['nme_EntityLivingBase_getHeldItemOffhand', 'getHeldItemOffhand'],
    ['nmu_FoodStats_getFoodLevel', 'getFoodLevel'],
    ['nmu_FoodStats_getSaturationLevel', 'getSaturationLevel'],
    ['nmc_Minecraft_getTextureManager', 'getTextureManager'],
    ['nmcrt_TextureManager_getTexture', 'getTexture'],
    ['nmi_ItemStack_getItem', 'getItem'],
    ['nmcg_Gui_drawTexturedModalRect', 'drawTexturedModalRect'],
    ['nmcg_Gui_drawTexturedModalRect0', 'drawTexturedModalRect'],
    ['nmcg_Gui_drawTexturedModalRect1', 'drawTexturedModalRect'],
    /* this build names `ItemStack.isEmpty` with the SRG name: MCP never named it,
     * because nothing inside the client called it */
    ['nmi_ItemStack_func_190926_b', 'func_190926_b']
];

/* ---------- a page, minus the browser ---------- */

function makeSandbox(opts = {}) {
    const store = new Map();
    const jarBytes = new Uint8Array(fs.readFileSync(JAR));
    const srgText = fs.readFileSync(SRG, 'utf8');
    const logs = [];

    /* A WebGL context, in the shape the page uses to upload a jar's PNG: the pixels
     * go into the texture the *client* generated, so only the handful of calls
     * `forge/textures.js` needs are modelled, and each one is recorded. */
    const glCalls = [];
    const realTexture = { name: 'WebGLTexture' };
    const gl = {
        TEXTURE_2D: 3553, RGBA: 6408, UNSIGNED_BYTE: 5121, NEAREST: 9728, CLAMP_TO_EDGE: 33071,
        TEXTURE_BINDING_2D: 32873, TEXTURE_MIN_FILTER: 10241, TEXTURE_MAG_FILTER: 10240,
        TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243,
        getParameter: () => realTexture,
        bindTexture: () => glCalls.push('bindTexture'),
        texImage2D: (target, level, internal, format, type, image) =>
            glCalls.push('texImage2D ' + (image && image.width)),
        texParameteri: () => glCalls.push('texParameteri')
    };
    const canvas = { getContext: kind => (kind === 'webgl2' ? gl : null) };

    const sb = {
        console: {
            log: (...a) => logs.push(a.join(' ')),
            warn: (...a) => logs.push(a.join(' ')),
            error: (...a) => logs.push('ERROR ' + a.join(' '))
        },
        setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms || 0, 5)),
        /* the client tick the loader posts on: 20 a second, the rate Forge uses */
        setInterval: (fn, ms) => setInterval(fn, Math.min(ms || 0, 25)),
        clearTimeout,
        clearInterval,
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
        document: {
            getElementsByTagName: name => (name === 'canvas' ? [canvas] : [])
        },
        createImageBitmap: () => Promise.resolve({ width: 16, height: 16 }),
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
    const clientCalls = [];
    /* every textured draw, with its arguments: "it drew" is not the question a
     * placement bug asks */
    const draws = [];
    if (opts.withClient !== false) {
        /* A client *object*: TeaVM keeps every field as `$name`. */
        const foodStats = { $foodLevel: 20, $foodSaturationLevel: 5, $foodExhaustionLevel: 2.5 };
        const heldItem = { $isEmpty: 1, $item: null };
        const player = { $foodStats: foodStats, $heldItemMainhand: heldItem, $heldItemOffhand: heldItem };

        /* A client object that the port *shims*: the shim is only consulted for a
         * receiver whose constructor carries the class metadata, because that is
         * how the build marks its own objects. */
        function TextureManager() {}
        TextureManager.$meta = { name: 'net.minecraft.client.renderer.texture.TextureManager' };
        const textureManager = Object.create(TextureManager.prototype);
        /* the client's own sheet is loaded (the game binds it every frame); the mod's
         * is not, which is the case the port uploads for */
        textureManager.$textures = new Map([
            ['minecraft:textures/gui/icons.png', { $getGlTextureId: () => 3 }]
        ]);

        /* Classes, with the metadata this build gives every constructor: `$meta`
         * carries the java name and the *superclass constructor*, which is the only
         * inheritance data a jar's call can be resolved against. */
        /* named the way the build declares them, because `$meta.name` is null for a
         * class nothing has reflected on — the function's own name is what answers */
        var Gui = function nmcg_Gui() {};
        Gui.$meta = { name: 'net.minecraft.client.gui.Gui', superclass: null };
        clientScope.nmcg_Gui = Gui;
        var GuiIngame = function nmcg_GuiIngame() {};
        GuiIngame.$meta = { name: 'net.minecraft.client.gui.GuiIngame', superclass: Gui };
        clientScope.nmcg_GuiIngame = GuiIngame;

        /* the three overloads of one java name, numbered the way TeaVM numbers them,
         * with the arities the real build has */
        clientScope.nmcg_Gui_drawTexturedModalRect = function ($this, x, y, u, v, w, h) {
            clientCalls.push('drawTexturedModalRect(ints)');
            /* where, not just that: the exhaustion underlay is a *width* and a
             * place, so the test has to be able to see both */
            draws.push({ x: x, y: y, u: u, v: v, w: w, h: h });
        };
        clientScope.nmcg_Gui_drawTexturedModalRect0 = function ($this, x, y, u, v, w, h) {
            clientCalls.push('drawTexturedModalRect(floats)');
        };
        clientScope.nmcg_Gui_drawTexturedModalRect1 = function ($this, x, y, sprite, w, h) {
            clientCalls.push('drawTexturedModalRect(sprite)');
        };

        clientScope.nmc_Minecraft_theMinecraft = {
            $scaledResolution: { $scaledWidth: 854, $scaledHeight: 480, $scaleFactor: 1 },
            $player: opts.noPlayer ? null : player,
            /* the HUD object carries fields only: its methods are scope functions */
            $ingameGUI: {},
            $renderEngine: textureManager,
            $gameSettings: { $showDebugInfo: 0 },
            $fontRendererObj: {}
        };

        /* A client *method* is not a property of the object. It is a scope
         * function whose receiver is an explicit first parameter:
         *
         *     function nmep_EntityPlayer_getFoodStats($this) { return $this.$foodStats; }
         *
         * so a call has to hand the receiver over. Writing these as
         * `player.$getFoodStats = function () { return this.$foodStats; }` (the
         * shape this sandbox used to have) hides exactly that mistake: the real
         * client does not have such a property at all, it has the scope function,
         * and calling it without `$this` is a TypeError about the first field the
         * method touches. */
        const scopeMethod = (name, impl) => { clientScope[name] = function ($this) {
            clientCalls.push(name);
            return impl.apply(this, arguments);
        }; };
        function NonNullList(delegate, fallback) { Object.assign(this, { delegate, fallback }); }
        NonNullList.$meta = { name: 'net.minecraft.util.NonNullList' };
        clientScope.nmu_NonNullList = NonNullList;
        clientScope.jl_Object = Object;
        clientScope.$rt_createArrayFromData = (_type, data) => ({ data });
        clientScope.ju_Arrays_asList = nativeArray => nativeArray.data;
        clientScope.nmu_NonNullList__init_1 = (delegate, fallback) => new NonNullList(delegate, fallback);
        clientScope.nmu_NonNullList_func_191196_a = () => new NonNullList([], null);
        clientScope.nmu_NonNullList_func_191197_a = (size, fallback) => new NonNullList(Array(size).fill(fallback), fallback);
        clientScope.gco_Ordering_from = () => { throw new Error('wrong same-named method selected'); };
        scopeMethod('nmc_Minecraft_getTextureManager', $this => $this.$renderEngine);
        scopeMethod('nmep_EntityPlayer_getFoodStats', $this => $this.$foodStats);
        /* declared on the superclass, called on the player: the shape the build has */
        scopeMethod('nme_EntityLivingBase_getHeldItemMainhand', $this => $this.$heldItemMainhand);
        scopeMethod('nme_EntityLivingBase_getHeldItemOffhand', $this => $this.$heldItemOffhand);
        scopeMethod('nmu_FoodStats_getFoodLevel', $this => $this.$foodLevel);
        scopeMethod('nmu_FoodStats_getSaturationLevel', $this => $this.$foodSaturationLevel);
        scopeMethod('nmu_FoodStats_getFoodExhaustionLevel', $this => $this.$foodExhaustionLevel);
        /* an empty hand: what the food-values overlay asks about first, and the
         * method this build only answers under its SRG name */
        scopeMethod('nmi_ItemStack_getItem', $this => $this.$item);
        scopeMethod('nmi_ItemStack_func_190926_b', $this => ($this.$item === null ? 1 : 0));
        scopeMethod('nmcrt_TextureManager_getTexture', ($this, location) => {
            const at = location && typeof location.toString === 'function' ? String(location.toString()) : null;
            return ($this.$textures && $this.$textures.get(at)) || null;
        });

        /* the two client statics an upload needs: a handle the client will accept
         * afterwards, and the bind that keeps its own texture state in step */
        clientScope.nleo_GlStateManager_generateTexture = function () {
            clientCalls.push('generateTexture');
            return 7;
        };
        /* the real client keeps its bound texture in `GlStateManager.boundTexture` and
         * updates it in the same function; a fake that only records the call would let
         * the page's own idea of "what is bound" drift away from it */
        clientScope.nleo_GlStateManager_activeTexture = 0;
        clientScope.nleo_GlStateManager_boundTexture = { data: [0, 0, 0, 0] };
        clientScope.nleo_GlStateManager_bindTexture = function (id) {
            clientCalls.push('bindTexture(' + id + ')');
            clientScope.nleo_GlStateManager_boundTexture.data[clientScope.nleo_GlStateManager_activeTexture] = id|0;
        };
        /* the blend a mod drawing with alpha sets up: LWJGL's numbers arrive here */
        clientScope.nleo_GlStateManager_blendFunc = function (src, dst) {
            clientCalls.push('blendFunc(' + src + ',' + dst + ')');
        };

        /* a static *field* on a client class: `Gui.ICONS`, the location every
         * 1.12.2 overlay binds */
        clientScope.nmcg_Gui_ICONS = { toString: () => 'minecraft:textures/gui/icons.png' };

        /* items, with the prototype chain this build links along the java hierarchy
         * (`cls.prototype = Object.create(super.prototype)`), because a mod's
         * `stack.getItem() instanceof ItemFood` is answered by exactly that */
        var Item = function nmi_Item() {};
        Item.$meta = { name: 'net.minecraft.item.Item', superclass: null };
        Item.prototype = {};
        clientScope.nmi_Item = Item;
        var foodItem = function nmi_ItemFood() {};
        foodItem.$meta = { name: 'net.minecraft.item.ItemFood', superclass: Item };
        foodItem.prototype = Object.create(Item.prototype);
        clientScope.nmi_ItemFood = foodItem;
        sb.__items = { food: new foodItem(), plain: new Item() };

        clientScope.nmc_Minecraft = function () {};
        clientScope.nmc_Minecraft_getMinecraft = function () {
            throw new Error('getMinecraft is resumable and must not be called from a page callback');
        };
        sb.__clientScope = clientScope;
        sb.__clientCalls = clientCalls;
        sb.__draws = draws;
        sb.__textureManager = textureManager;
        sb.__glCalls = glCalls;
    }
    if (opts.withBridge !== false) {
        const raw = opts.withSymbols ? deobfTable(deobfClasses, deobfMethods) : null;
        sb.forgejsClient = {
            lookup: name => {
                if (Object.prototype.hasOwnProperty.call(clientScope, name)) return clientScope[name];
                /* the GL wrapper this build keeps is statics only: answered the way
                 * the client answers them, and recorded so a test can see them */
                if (opts.withSymbols && /^nleo_GlStateManager_/.test(name)) {
                    clientCalls.push(name);
                    return function () {};
                }
                return null;
            },
            deobf: () => raw,
            wrap: () => 'not in this sandbox',
            hookFrame: () => 'not in this sandbox'
        };
        /* the game's own startup gate: the client's texture manager appears only
         * once the loader releases the frozen first resource reload — the state a
         * real client is in while a mod's preInit calls
         * Minecraft.getTextureManager().loadTickableTexture(...) */
        if (opts.deferBoot) {
            /* production's shape: no opt-in startup gate, the epilogue's boot
             * marker says startGame ran, and the texture manager lands a beat
             * after the loader starts reading the jar */
            clientScope.nmc_Minecraft_theMinecraft.$renderEngine = null;
            sb.forgejsClient.clientBoot = { entered: true, finished: false };
            setTimeout(() => {
                clientScope.nmc_Minecraft_theMinecraft.$renderEngine = sb.__textureManager;
            }, 150);
        }
        if (opts.deferTextureManager) {
            clientScope.nmc_Minecraft_theMinecraft.$renderEngine = null;
            let resolveFinished;
            sb.forgejsClient.startup = {
                entered: true, released: false, error: null, clientThread: null,
                beforeResources: Promise.resolve(true),
                finished: new Promise(resolve => { resolveFinished = resolve; }),
                resourcesReady: () => {},
                release: function () {
                    if (this.released) return;
                    this.released = true;
                    clientScope.nmc_Minecraft_theMinecraft.$renderEngine = sb.__textureManager;
                    resolveFinished(true);
                }
            };
        }
        /* production's launch-countdown shape: the instance already exists —
           the constructor publishes it — but the page has not called main()
           yet, so the boot marker is unentered. Mod phases must hold for the
           marker instead of racing ahead (the loadTickableTexture-on-null
           crash the live page reported). */
        if (opts.bootRace) {
            sb.forgejsClient.clientBoot = { entered: false, finished: false };
        }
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
        /* with no class table there is nothing to look a client method up in, and
         * the overlay asks the player for its food stats before it touches GL —
         * so that is the miss, named in MCP terms */
        check('it names the first client symbol the overlay needs',
            /client method/.test(String(run.error)) && /getFoodStats/.test(String(run.error)),
            String(run.error));
        check('and the wanted list is what a person can act on',
            Array.isArray(run.wanted) && run.wanted.length > 0 && !!run.wanted[0].symbol,
            JSON.stringify(run.wanted));
    }

    /* the mod wrote its config through localStorage, which is what the page has */
    const storedKeys = [...store.keys()].filter(k => k.indexOf('potato.forgejs.cfg.') === 0);
    check('the mod\'s config went to storage', storedKeys.length === 1, JSON.stringify([...store.keys()]));
    check('and it is the mod\'s own config text',
        /show\.food\.values\.in\.tooltip/.test(store.get(storedKeys[0]) || ''),
        (store.get(storedKeys[0]) || '').slice(0, 60));

    /* the same page, with the client answering its own class table: this is the
     * path the game takes, where the overlay's own methods are called */
    const rich = makeSandbox({ withSymbols: true });
    load(rich.sb, 'tools/forgejs/jar-meta.js');
    load(rich.sb, 'tools/forgejs/page/runtime.js');
    load(rich.sb, 'tools/forgejs/page/forge.js');
    await waitFor(rich.sb, () => {
        const r = rich.sb.__forgejsRun;
        return r && (r.ok === true || r.error !== null || r.waitingFor);
    }, 8000);
    const richRun = rich.sb.__forgejsRun || {};
    const richRuntime = rich.sb.__forgejsRuntime;
    const fmlClientOwner = 'net.minecraftforge.fml.client.FMLClientHandler';
    const fmlClient = richRuntime?.invoke({ kind:'invokestatic', owner:fmlClientOwner,
        name:'instance', desc:'()Lnet/minecraftforge/fml/client/FMLClientHandler;' });
    const richPack = richRuntime?.invoke({ kind:'invokevirtual', owner:fmlClientOwner, receiver:fmlClient,
        name:'getResourcePackFor', desc:'(Ljava/lang/String;)Lnet/minecraft/client/resources/IResourcePack;', args:['appleskin'] });
    check('FMLClientHandler exposes the launched mod archive by its declared ID',
        richPack?.getFMLContainer().getModId() === 'appleskin' && richPack.hasResource('appleskin:textures/icons.png'));

    {
        const assert = require('node:assert/strict');
        const NNL = 'net.minecraft.util.NonNullList';
        const type = 'Lnet/minecraft/util/NonNullList;';
        const obj = 'Ljava/lang/Object;';
        const factory = (name, desc, args = []) => rich.sb.__forgejsRuntime.invoke({ kind: 'invokestatic', owner: NNL, name, desc, args });
        const empty = factory('func_191196_a', '()' + type);
        const fill = { native: 'default' };
        const fixed = factory('func_191197_a', '(I' + obj + ')' + type, [2, fill]);
        const source = [{ native: 'first' }, { native: 'second' }];
        const backed = factory('func_193580_a', '(' + obj + '[' + obj + ')' + type, [fill, source]);
        source[1] = fill;
        check('all NonNullList factory descriptors return native lists, not a same-named foreign method',
            [empty, fixed, backed].every(value => value.constructor.$meta.name === NNL) && empty.delegate.length === 0 &&
            fixed.delegate.every(value => value === fill) && backed.delegate.length === 2 && backed.delegate[1] === fill && backed.fallback === fill);
        assert.throws(() => factory('func_193580_a', '(' + obj + '[' + obj + ')' + type, [fill, null]),
            { $throwable: 'java.lang.NullPointerException' });
        assert.throws(() => factory('func_191197_a', '(I' + obj + ')' + type, [-1, fill]),
            { $throwable: 'java.lang.NegativeArraySizeException' });
        assert.throws(() => factory('from', '()' + type), /not bound/);

    }

    const richCalls = rich.sb.__clientCalls || [];
    if (process.env.FORGEJS_DEBUG) {
        console.log('  rich: ' + JSON.stringify({ stage: richRun.stage, error: richRun.error, ok: richRun.ok,
            classes: richRun.classes, calls: richCalls, gl: rich.sb.__glCalls,
            pending: richRun.texturePending }));
    }
    check('the client\'s own class table is read as classes', (richRun.classes || 0) >= 7, String(richRun.classes));
    check('the run got past the overlay\'s first call instead of dying inside the client',
        !richRun.error || !/^Cannot read properties/.test(String(richRun.error)), String(richRun.error));

    /* The receiver: a client method is a scope function taking `$this` first, so a
     * call that drops it reads a field of `undefined`. This is the check that
     * fails if `client.call` forgets it again. */
    check('an instance method of the client was called with its receiver',
        richCalls.indexOf('nmep_EntityPlayer_getFoodStats') >= 0, JSON.stringify(richCalls));
    check('and the whole chain from the mod reached the texture manager',
        richCalls.indexOf('nmc_Minecraft_getTextureManager') >= 0
        && richCalls.indexOf('nmcrt_TextureManager_getTexture') >= 0, JSON.stringify(richCalls));

    /* The resolver itself, on the case a jar hits constantly: the jar names the
     * class it called, this build declares the method on the class that owns it. */
    const clientRuntime = rich.sb.__forgejsRuntime;
    const sentinel = { $heldItemMainhand: 'the main hand', $heldItemOffhand: 'the other hand' };
    const answer = clientRuntime && clientRuntime.client.call(
        'net.minecraft.entity.player.EntityPlayer', 'getHeldItemMainhand', [], sentinel);
    check('the resolver finds a method the client declares on a superclass',
        !!answer && answer.called === true && answer.value === 'the main hand', JSON.stringify(answer));
    check('and records the substitution so the report can show it',
        (richRun.inherited || []).some(line =>
            /EntityPlayer\.getHeldItemMainhand -> nme_EntityLivingBase_getHeldItemMainhand/.test(line)),
        JSON.stringify(richRun.inherited));

    /* Drawing: 1.12.2 calls `drawTexturedModalRect` on the HUD object, which is a
     * `GuiIngame` — the method is declared on `Gui`, so it is only findable through
     * the client's own superclass metadata. Asserts the *ints* overload ran, not the
     * float or sprite one that share its java name. */
    check('the overlay drew through the HUD\'s inherited drawTexturedModalRect',
        richCalls.indexOf('drawTexturedModalRect(ints)') >= 0
        && richCalls.indexOf('drawTexturedModalRect(floats)') < 0
        && richCalls.indexOf('drawTexturedModalRect(sprite)') < 0, JSON.stringify(richCalls));
    check('and the substitution is in the report, with the class that declares it',
        (richRun.inherited || []).some(line =>
            /GuiIngame\.drawTexturedModalRect -> nmcg_Gui_drawTexturedModalRect$/.test(line)),
        JSON.stringify(richRun.inherited));

    /* `instanceof`, which decides whether a mod draws anything at all: for a client
     * object the answer is the client's own prototype chain, not "yes". */
    check('a client object answers instanceof against the class the jar named',
        clientRuntime.isInstance(rich.sb.__items.food, 'net.minecraft.item.ItemFood') === true
        && clientRuntime.isInstance(rich.sb.__items.plain, 'net.minecraft.item.ItemFood') === false,
        JSON.stringify([clientRuntime.isInstance(rich.sb.__items.food, 'net.minecraft.item.ItemFood'),
            clientRuntime.isInstance(rich.sb.__items.plain, 'net.minecraft.item.ItemFood')]));
    check('and a superclass still answers for its subclass',
        clientRuntime.isInstance(rich.sb.__items.food, 'net.minecraft.item.Item') === true,
        String(clientRuntime.isInstance(rich.sb.__items.food, 'net.minecraft.item.Item')));

    /* the descriptor decides between overloads of one name */
    const spriteCall = clientRuntime && clientRuntime.client.call(
        'net.minecraft.client.gui.GuiIngame', 'drawTexturedModalRect',
        [0, 0, { $texture: true }, 16, 16], rich.sb.__clientScope.nmc_Minecraft_theMinecraft.$ingameGUI,
        '(IILnet/minecraft/client/renderer/texture/TextureAtlasSprite;II)V');
    check('a five-parameter descriptor picks the five-parameter overload',
        !!spriteCall && spriteCall.called === true && richCalls.indexOf('drawTexturedModalRect(sprite)') >= 0,
        JSON.stringify(spriteCall));

    /* The mod's own asset: the client has never had it, so the page uploads the
     * jar's PNG into a texture the *client* generated. The first frame that asks is
     * told "not this frame"; the upload is what fixes it. */
    check('the port uploaded the mod\'s own texture into the client',
        (rich.sb.__glCalls || []).some(call => /^texImage2D 16$/.test(call)),
        JSON.stringify(rich.sb.__glCalls));
    check('through a handle the client generated, and bound it',
        richCalls.indexOf('generateTexture') >= 0 && richCalls.indexOf('bindTexture(7)') >= 0,
        JSON.stringify(richCalls));
    /* it says it is waiting, once — and it does not throw: a throw here aborts the
     * mod's handler inside the client's frame, which is a frozen game, not a retry */
    check('the frame that asked before the upload finished was told to wait, not failed',
        (richRun.log || []).some(line => /waiting for the upload of/.test(line)),
        JSON.stringify((richRun.log || []).slice(-4)));

    /* and once it is there, the overlay draws on the client's own frame */
    if (typeof rich.sb.forgejsRenderFrame === 'function') rich.sb.forgejsRenderFrame({}, 0);
    const drawn = await waitFor(rich.sb, () => {
        const r = rich.sb.__forgejsRun;
        return r && r.stage === 'render' && r.ok === true;
    }, 4000);
    check('the overlay then runs on the client\'s own frame', drawn
        && rich.sb.__forgejsRun.frames >= 1,
        JSON.stringify([rich.sb.__forgejsRun.stage, rich.sb.__forgejsRun.frames, rich.sb.__forgejsRun.error]));
    check('with nothing pending and no error left over',
        !rich.sb.__forgejsRun.texturePending && !rich.sb.__forgejsRun.error,
        JSON.stringify([rich.sb.__forgejsRun.texturePending, rich.sb.__forgejsRun.error]));

    /* The exhaustion underlay: the dark bar behind the hunger icons that grows as
     * the player gets closer to losing a hunger point. It is drawn by the mod's own
     * method from `Pre(FOOD)`, from the player's exhaustion read through the
     * client's own FoodStats field, so this is the check that the *darkening* is
     * real: a bar of a width that comes from the number, in the food row. */
    const stats = rich.sb.__clientScope.nmc_Minecraft_theMinecraft.$player.$foodStats;
    stats.$foodExhaustionLevel = 3.0;
    const beforeDraws = (rich.sb.__draws || []).length;
    let preError = null;
    try {
        rich.sb.__forgejsRuntime.bus.post(rich.sb.__forgejsRuntime.makeEvent(
            'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre', {
                elementType: rich.sb.__forgejsRuntime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'].FOOD,
                partialTicks: 1,
                resolution: { getScaledWidth: () => 854, getScaledHeight: () => 480 }
            }));
    } catch (error) { preError = error; }
    const underlay = (rich.sb.__draws || []).slice(beforeDraws).pop();
    check('the exhaustion underlay draws when the player has exhaustion', !preError && !!underlay,
        preError ? preError.message : JSON.stringify((rich.sb.__draws || []).slice(beforeDraws)));
    /* 3.0 of the 4.0 the mod treats as full: 81 * 0.75 = 60.75 -> 60 pixels wide,
     * ending at the right edge of the food row (scaledWidth/2 + 91 = 518) */
    check('and its width is the exhaustion, not a constant',
        !!underlay && underlay.w === 60 && underlay.h === 9
        && underlay.x === 518 - 60 && underlay.y === 480 - 39 && underlay.u === 81 - 60 && underlay.v === 18,
        JSON.stringify(underlay));
    /* the underlay is the one draw in this mod that blends: its alpha is set with
     * GlStateManager.blendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA), so
     * those two names have to be bound for it to draw at all */
    check('the alpha path used LWJGL\'s own blend factors',
        (rich.sb.__clientCalls || []).indexOf('blendFunc(770,771)') >= 0,
        JSON.stringify((rich.sb.__clientCalls || []).slice(-6)));

    stats.$foodExhaustionLevel = 0;
    const beforeZero = (rich.sb.__draws || []).length;
    try {
        rich.sb.__forgejsRuntime.bus.post(rich.sb.__forgejsRuntime.makeEvent(
            'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre', {
                elementType: rich.sb.__forgejsRuntime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'].FOOD,
                partialTicks: 1,
                resolution: { getScaledWidth: () => 854, getScaledHeight: () => 480 }
            }));
    } catch (error) { /* the mod stops when there is nothing to draw */ }
    /* at zero the mod still makes the call — with a zero-width bar, which draws
     * nothing. That is the feature working, not a missing bar: the dark strip is
     * the *remaining* distance to the next hunger point. */
    const empty = (rich.sb.__draws || []).slice(beforeZero).pop();
    check('with no exhaustion the bar is empty, not somewhere else',
        !!empty && empty.w === 0 && empty.x === 518 && empty.y === 441,
        JSON.stringify((rich.sb.__draws || []).slice(beforeZero)));

    /* The client's texture map is keyed by java ResourceLocations; the location in a
     * mod's hand was made by the *jar*, so asking the client's own HashMap for it can
     * throw inside the client. A lookup that cannot answer means "not in the map" —
     * which is exactly when the mod's own asset gets bound — and it must not take the
     * frame down with it. */
    const savedTextures = rich.sb.__textureManager.$textures;
    rich.sb.__textureManager.$textures = {
        get(at) {
            /* the location the jar made is the one the client's map chokes on */
            if (/appleskin/.test(String(at))) {
                throw new TypeError("Cannot read properties of undefined (reading '$elementData')");
            }
            return savedTextures.get(at);
        }
    };
    stats.$foodExhaustionLevel = 3.0;
    const beforeHostile = (rich.sb.__draws || []).length;
    let hostileError = null;
    try {
        rich.sb.__forgejsRuntime.bus.post(rich.sb.__forgejsRuntime.makeEvent(
            'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre', {
                elementType: rich.sb.__forgejsRuntime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'].FOOD,
                partialTicks: 1,
                resolution: { getScaledWidth: () => 854, getScaledHeight: () => 480 }
            }));
    } catch (error) { hostileError = error; }
    const hostileDraw = (rich.sb.__draws || []).slice(beforeHostile).pop();
    check('a client map that cannot answer still lets the mod\'s own texture through',
        !hostileError && !!hostileDraw && hostileDraw.w === 60
        && hostileDraw.x === 458 && hostileDraw.y === 441 && hostileDraw.u === 21,
        hostileError ? hostileError.message : JSON.stringify(hostileDraw));
    rich.sb.__textureManager.$textures = savedTextures;

    /* a location no loaded jar ships is still a miss that names itself — as a line
     * in the report, not as an exception crossing a client frame */
    const missLogFrom = (richRun.log || []).length;
    let assetMiss = null;
    try {
        rich.sb.__forgejsRuntime.invoke({
            kind: 'invokevirtual',
            owner: 'net.minecraft.client.renderer.texture.TextureManager',
            name: 'bindTexture',
            desc: '(Lnet/minecraft/util/ResourceLocation;)V',
            args: [{ toString: () => 'appleskin:textures/missing.png' }],
            receiver: rich.sb.__textureManager
        });
    } catch (error) { assetMiss = error; }
    check('a texture no loaded jar ships is still a named miss',
        assetMiss === null
        && (richRun.log || []).slice(missLogFrom).some(line => /no texture loaded for appleskin:textures\/missing\.png/.test(line)),
        assetMiss ? 'threw: ' + assetMiss.message : JSON.stringify((richRun.log || []).slice(missLogFrom)));

    /* The other half of that rule: when the client's bind *does not land* — it is a
     * resumable TeaVM function and can return before it has done anything — its own
     * state still names the previous texture. Uploading into "whatever is bound"
     * there is how one picture lands inside another texture the client is drawing
     * with, so that case has to be a refusal that names itself. */
    const cache = rich.sb.__forgejsRun && rich.sb.__forgejsRun.textures
        ? rich.sb.__forgejsRun.textures.entries() : new Map();
    const savedBind = rich.sb.__clientScope.nleo_GlStateManager_bindTexture;
    const savedBound = rich.sb.__clientScope.nleo_GlStateManager_boundTexture;
    cache.delete('appleskin:textures/icons.png');
    rich.sb.__clientScope.nleo_GlStateManager_boundTexture = { data: [4, 0, 0, 0] };
    rich.sb.__clientScope.nleo_GlStateManager_bindTexture = function (id) {
        rich.sb.__clientCalls.push('bindTexture(' + id + ') did not land');
    };
    let stolen = null;
    try {
        rich.sb.__forgejsRuntime.invoke({
            kind: 'invokevirtual',
            owner: 'net.minecraft.client.renderer.texture.TextureManager',
            name: 'bindTexture',
            desc: '(Lnet/minecraft/util/ResourceLocation;)V',
            args: [{ toString: () => 'appleskin:textures/icons.png' }],
            receiver: rich.sb.__textureManager
        });
    } catch (error) { stolen = error; }
    /* the upload is a promise: the refusal lands in the cache entry, not in a throw */
    await new Promise(done => setTimeout(done, 80));
    const afterUpload = cache.get('appleskin:textures/icons.png') || {};
    check('a bind that did not land is refused, not uploaded over another texture',
        afterUpload.state === 'failed'
        && /neither its map nor its bound texture/.test(String(afterUpload.message)),
        JSON.stringify([afterUpload.state, afterUpload.message, stolen && stolen.message]));
    rich.sb.__clientScope.nleo_GlStateManager_bindTexture = savedBind;
    rich.sb.__clientScope.nleo_GlStateManager_boundTexture = savedBound;
    cache.delete('appleskin:textures/icons.png');

    const { createHash, webcrypto } = require('node:crypto');
    const pin = createHash('sha256').update(fs.readFileSync(JAR)).digest('hex');
    for (const mode of ['old-bundle', 'valid-pin', 'bad-pin']) {
        const { sb: page } = makeSandbox({ withSymbols: true });
        load(page, 'tools/forgejs/jar-meta.js');
        load(page, 'tools/forgejs/page/runtime.js');
        if (mode === 'old-bundle') {
            const originalRequire = page.ForgeJS.require;
            page.ForgeJS = { ...page.ForgeJS, require: name => name.endsWith('/startup-services.js') ? {} : originalRequire(name) };
        } else {
            const config = page.__forgejsConfig;
            page.crypto = webcrypto;
            config.jars = [{ name: path.basename(JAR), url: config.jarUrl, sha256: mode === 'bad-pin' ? '0'.repeat(64) : pin }];
            config.requireJarSha256 = true;
        }
        load(page, 'tools/forgejs/page/forge.js');
        await waitFor(page, () => page.__forgejsRun.error || page.__forgejsRun.mods?.[0]?.calls > 0, 8000);
        const result = page.__forgejsRun;
        if (mode === 'bad-pin') {
            check('bad pin prevents AppleSkin startup', /SHA-256 mismatch/.test(result.error)
                && !page.__forgejsRuntime && result.jars[0].integrity.status === 'rejected', result.error);
        } else {
            check(mode + ' activates AppleSkin', !result.error && !result.mods?.[0]?.error && result.mods?.[0]?.calls > 0
                && result.jars?.[0]?.integrity.status === (mode === 'old-bundle' ? 'unpinned' : 'verified'), result.error);
        }
    }

    /* a client that has a resolution but no player: not a failure, just early */
    const early = makeSandbox({ noPlayer: true });
    load(early.sb, 'tools/forgejs/jar-meta.js');
    load(early.sb, 'tools/forgejs/page/runtime.js');
    load(early.sb, 'tools/forgejs/page/forge.js');
    await waitFor(early.sb, () => {
        const r = early.sb.__forgejsRun;
        return r && (r.ok === true || r.error !== null || !!r.waitingFor);
    }, 8000);
    const earlyRun = early.sb.__forgejsRun || {};
    check('a client with no player yet is reported as waiting, not as stopped',
        earlyRun.stage === 'hud' && /no player yet/.test(String(earlyRun.waitingFor))
        && !earlyRun.error,
        JSON.stringify([earlyRun.stage, earlyRun.waitingFor, earlyRun.error]));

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

    /* the load-order gate: with the client's texture manager installed only on
     * release, construction must run after it — a mod's preInit calls
     * Minecraft.getTextureManager().loadTickableTexture(...) and a null receiver
     * there is the crash this order exists to prevent */
    const gated = makeSandbox({ withSymbols: true, deferTextureManager: true });
    /* the page's whole load pipeline runs in microtasks — a wrap installed after
     * `load` would land after the phases — so the runtime is caught at the moment
     * the starter publishes it, before any phase can run */
    let renderEngineAtConstruction = null;
    const lifecycleCalls = [];
    let publishedRuntime = null;
    Object.defineProperty(gated.sb, '__forgejsRuntime', {
        configurable: true,
        get() { return publishedRuntime; },
        set(value) {
            publishedRuntime = value;
            const original = value.postInjectedLifecycle.bind(value);
            value.postInjectedLifecycle = name => {
                lifecycleCalls.push(name);
                if (name === 'FMLConstructionEvent') {
                    renderEngineAtConstruction =
                        !!gated.sb.__clientScope.nmc_Minecraft_theMinecraft.$renderEngine;
                }
                return original(name);
            };
        }
    });
    load(gated.sb, 'tools/forgejs/jar-meta.js');
    load(gated.sb, 'tools/forgejs/page/runtime.js');
    load(gated.sb, 'tools/forgejs/page/forge.js');
    const gatedFinished = await waitFor(gated.sb, () => {
        const r = gated.sb.__forgejsRun;
        return r && (r.ok === true || r.error !== null || !!r.waitingFor);
    }, 8000);
    const gatedRun = gated.sb.__forgejsRun || {};
    check('the gated run reaches a verdict', gatedFinished, JSON.stringify([gatedRun.stage, gatedRun.error]));
    check('mod construction waits for the client\'s texture manager',
        renderEngineAtConstruction === true, JSON.stringify({
            renderEngineAtConstruction, lifecycleCalls, hasRuntime: !!publishedRuntime,
            preInitBeforeAtlas: gatedRun.preInitBeforeInitialAtlas,
            hasStartup: !!(gated.sb.forgejsClient && gated.sb.forgejsClient.startup),
            released: !!(gated.sb.forgejsClient.startup || {}).released,
            state: [gatedRun.stage, gatedRun.ok, gatedRun.error, gatedRun.waitingFor, gatedRun.calls],
            phaseNotes: (gatedRun.log || []).filter(l => /^\[(instance|constructor|preInit|init|fingerprint)/.test(l))
        }));

    /* the production shape: no startup gate at all — only the epilogue's boot
     * marker — with the texture manager appearing just after the jar starts */
    const bootGated = makeSandbox({ withSymbols: true, deferBoot: true });
    let renderEngineAtBootConstruction = null;
    let bootPublished = null;
    Object.defineProperty(bootGated.sb, '__forgejsRuntime', {
        configurable: true,
        get() { return bootPublished; },
        set(value) {
            bootPublished = value;
            const original = value.postInjectedLifecycle.bind(value);
            value.postInjectedLifecycle = name => {
                if (name === 'FMLConstructionEvent') {
                    renderEngineAtBootConstruction =
                        !!bootGated.sb.__clientScope.nmc_Minecraft_theMinecraft.$renderEngine;
                }
                return original(name);
            };
        }
    });
    load(bootGated.sb, 'tools/forgejs/jar-meta.js');
    load(bootGated.sb, 'tools/forgejs/page/runtime.js');
    load(bootGated.sb, 'tools/forgejs/page/forge.js');
    const bootFinished = await waitFor(bootGated.sb, () => {
        const r = bootGated.sb.__forgejsRun;
        return r && (r.ok === true || r.error !== null || !!r.waitingFor);
    }, 8000);
    const bootRun = bootGated.sb.__forgejsRun || {};
    check('the boot-gated run reaches a verdict', bootFinished && !bootRun.error,
        JSON.stringify([bootRun.stage, bootRun.error, bootRun.waitingFor]));
    check('without the startup gate, construction still waits for the texture manager',
        renderEngineAtBootConstruction === true, JSON.stringify({
            renderEngineAtBootConstruction, hasMarker: !!(bootGated.sb.forgejsClient || {}).clientBoot,
            state: [bootRun.stage, bootRun.ok, bootRun.error, bootRun.calls]
        }));

    /* the launch-countdown race: the constructor has already published the
     * instance, but the page has not called main() yet — the marker is
     * unentered. Mod phases must hold for the marker instead of racing into a
     * client whose boot never ran (the live page's loadTickableTexture-on-null). */
    const race = makeSandbox({ withSymbols: true, bootRace: true });
    let racePublished = null;
    let raceConstructedWithEngine = null;
    Object.defineProperty(race.sb, '__forgejsRuntime', {
        configurable: true,
        get() { return racePublished; },
        set(value) {
            racePublished = value;
            const original = value.postInjectedLifecycle.bind(value);
            value.postInjectedLifecycle = name => {
                if (name === 'FMLConstructionEvent') {
                    raceConstructedWithEngine =
                        !!race.sb.__clientScope.nmc_Minecraft_theMinecraft.$renderEngine;
                }
                return original(name);
            };
        }
    });
    load(race.sb, 'tools/forgejs/jar-meta.js');
    load(race.sb, 'tools/forgejs/page/runtime.js');
    load(race.sb, 'tools/forgejs/page/forge.js');
    /* the old fixture shortcut released the bare instance within a beat — give
     * it several and assert nothing has been constructed yet */
    await new Promise(resolve => setTimeout(resolve, 700));
    const raceHeld = race.sb.__forgejsRun || {};
    check('with an unentered boot marker, mod phases hold instead of racing the client',
        raceConstructedWithEngine === null && raceHeld.ok !== true,
        JSON.stringify({ constructed: raceConstructedWithEngine, stage: raceHeld.stage, ok: raceHeld.ok, error: raceHeld.error }));
    /* the countdown ends: main() runs, startGame enters — the marker releases */
    race.sb.forgejsClient.clientBoot.entered = true;
    const raceFinished = await waitFor(race.sb, () => {
        const r = race.sb.__forgejsRun;
        return r && (r.ok === true || r.error !== null || !!r.waitingFor);
    }, 8000);
    const raceRun = race.sb.__forgejsRun || {};
    check('the boot marker releases the held phases', raceFinished && raceConstructedWithEngine !== null,
        JSON.stringify({ constructed: raceConstructedWithEngine, stage: raceRun.stage, error: raceRun.error }));
    check('and the released run loads its mods cleanly', raceFinished && !raceRun.error,
        JSON.stringify([raceRun.stage, raceRun.ok, raceRun.error]));

    /* the 1.12.2 API methods this build pruned: JEI's loadComplete reports
     * through Minecraft.isCallingFromMinecraftThread and stopped on the miss */
    const apiBound = await waitFor(race.sb, () => {
        const rt = race.sb.__forgejsRuntime;
        return !!(rt && rt.client && rt.client.has('net.minecraft.client.Minecraft', 'isCallingFromMinecraftThread'));
    }, 4000);
    const bindings = race.sb.__forgejsRuntime.client;
    const threadGate = bindings.call('net.minecraft.client.Minecraft', 'func_152345_ab', [], {}, '()Z');
    check('the thread assertion JEI reports through answers for the single-threaded port',
        apiBound && threadGate.called === true && threadGate.value === true,
        JSON.stringify({ apiBound, threadGate }));

    const domainSpelling = bindings.translate('func_110624_b');
    const smeltingMarker = { marker: 'smelting-list' };
    const smelting = bindings.call('net.minecraft.item.crafting.FurnaceRecipes', 'getSmeltingList',
        [], { $smeltingList: smeltingMarker }, '()Ljava/util/Map;');
    const realms = bindings.call('net.minecraft.client.Minecraft', 'func_181540_al', [], {}, '()Z');
    check('the pruned accessors answer with the port\u2019s own values',
        domainSpelling === 'getResourceDomain'
        && smelting.called === true && smelting.value === smeltingMarker
        && realms.called === true && realms.value === false,
        JSON.stringify({ domainSpelling, smelting, realms }));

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
