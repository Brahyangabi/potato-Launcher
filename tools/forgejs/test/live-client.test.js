#!/usr/bin/env node
/**
 * The epilogue, run against the client that actually ships.
 *
 * Every other forgejs test uses objects shaped like the client's. This one does
 * not: it takes game/1.12.2/index.html, decodes the eagler-js-0 payload with the
 * page's own decoder, splices tools/forgejs/page/epilogue.js into it at the same
 * point the launcher splices it, and evaluates the 61 MB result in a sandbox.
 *
 * That answers the three questions a browser launch would otherwise be the only
 * way to answer, and it answers them in about two seconds:
 *
 *   1. is the splice point in the scope that holds nmc_Minecraft?
 *   2. does the client build a real java.util.ArrayList that the epilogue can
 *      append to, and does the append survive the client's own size bookkeeping?
 *   3. does GuiScreen.mouseClicked's dispatch ($this.$actionPerformed(button))
 *      reach the handler the epilogue installs?
 *
 * It is not part of `npm test`: it needs the 20 MB client (not shipped with the
 * pages) and about a gigabyte of headroom. Run it with `npm run test:live-client`
 * whenever the client or the epilogue changes.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const PAGE = path.join(ROOT, 'game', '1.12.2', 'index.html');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

function noop() {}

/* a DOM no game will notice: the client only defines classes at load time */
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
    const timers = [];
    const sb = Object.assign({
        console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
        Math, Date, JSON, Object, Array, String, Number, Boolean, Error, TypeError, RegExp,
        Map, Set, WeakMap, Promise,
        Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
        Float32Array, Float64Array, ArrayBuffer, DataView, TextDecoder, TextEncoder,
        performance: { now: () => 0 },
        requestAnimationFrame: noop, cancelAnimationFrame: noop,
        setTimeout: () => 0, setInterval: fn => { timers.push(fn); return timers.length; },
        clearTimeout: noop, clearInterval: noop,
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
        Blob: function () {},
        Worker: function () { this.postMessage = noop; this.terminate = noop; },
        WebSocket: function () { this.send = noop; this.close = noop; },
        localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
        Image: function () {}, AudioContext: function () {},
        crypto: { getRandomValues: a => a },
        matchMedia: () => ({ matches: false, addListener: noop, addEventListener: noop }),
        fetch: () => new Promise(noop),
        addEventListener: noop, removeEventListener: noop, postMessage: noop
    }, overrides || {});
    sb.window = sb;
    sb.self = sb;
    sb.globalThis = sb;
    sb.__timers = timers;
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

/* ---------- the run ---------- */

if (!fs.existsSync(PAGE)) {
    console.log('live client: game/1.12.2/index.html is not here — skipped');
    process.exit(0);
}

const client = decodeClient();
const epilogue = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'page', 'epilogue.js'), 'utf8');
const at = client.lastIndexOf('}))');

check('the client text was decoded', client.length > 10 * 1024 * 1024, client.length + ' chars');
check('it still ends the way the launcher assumes', at > 0 && /^\s*;\s*(\r?\n|$)/.test(client.slice(at + 3, at + 12)),
    JSON.stringify(client.slice(at, at + 16)));

/* the probe runs inside the client's own scope, at the same offset the epilogue
 * takes: if nmc_Minecraft is not visible from there, nothing else matters */
const probe = `
;try {
  var R = { scope: typeof nmc_Minecraft, steps: [] };
  globalThis.__R = R;
  function step(n) { R.steps.push(n); }
  var L = new ju_ArrayList();
  L.$array1 = $rt_createArray(jl_Object, 0);
  var lab = $rt_s(8918);
  function __mk(id, x, y, w, h) {
    var b = new nlem_GuiButtonWithStupidIcons();
    nlem_GuiButtonWithStupidIcons__init_0(b, id, x, y, w, h, lab, null, 0, null, 0);
    return b;
  }
  /* the rows the client's own GuiIngameMenu_initGui uses, W=854 H=480 */
  ju_ArrayList_add(L, __mk(4, 327, 128, 200, 20));   /* Back to Game   H/4+24-16  */
  ju_ArrayList_add(L, __mk(0, 327, 200,  98, 20));   /* Options...     H/4+96-16  */
  ju_ArrayList_add(L, __mk(7, 429, 200,  98, 20));   /* Invite/LAN     H/4+96-16  */
  ju_ArrayList_add(L, __mk(1, 327, 224, 200, 20));   /* Save and Quit  H/4+120-16 */
  R.seeded = L.$size0; step('seeded');

  var sc = new nmcg_GuiIngameMenu();
  sc.$width7 = 854; sc.$height10 = 480; sc.$buttonList = L;
  R.menuClass = sc.constructor.$meta && sc.constructor.$meta.name; step('menu');

  /* a real Minecraft instance drags in WebRTC/platform init that wants a
   * browser; the epilogue only ever reads $currentScreen off it. It reads the
   * plain static the client keeps it in — nmc_Minecraft_theMinecraft — because
   * the getter is resumable and must never be called from a timer. */
  nmc_Minecraft_theMinecraft = { $currentScreen: sc };
  R.getterIsResumable = String(nmc_Minecraft_getMinecraft).indexOf('$rt_resuming') >= 0;
  R.getterCalls = 0;
  nmc_Minecraft_getMinecraft = function () {
    R.getterCalls++;
    throw new Error('getMinecraft() was called from outside a TeaVM thread');
  };

  step('bridge ' + !!window.forgejsBridge);
  /* watch the method the client's own handler lives on, so "the click was passed
   * through" is observed rather than inferred from an exception */
  var proto = Object.getPrototypeOf(sc);
  var realHandler = proto.$actionPerformed;
  R.forwarded = 0;
  proto.$actionPerformed = function (b) { R.forwarded++; return realHandler.call(this, b); };

  R.install = window.forgejsBridge.install();
  /* the bridge keeps one state object for the page; the title-screen pass below
   * writes into it too, so the pause-menu answer is read here and kept */
  R.pauseWhere = window.forgejsBridge.state.where;
  step('install ' + R.install);

  /* The title screen: same GuiScreen machinery and same button list, so the same
   * Mods button goes there — a launcher you can only reach from inside a world is
   * one you cannot reach before it. Built from the client's own class, not a stub. */
  try {
    /* The real rows, read out of nmcg_GuiMainMenu_initGui, W=854 H=480:
     *   j = H/4+48 = 168
     *   (327,168,200,20) (327,192,200,20) (327,216,200,20)  three full rows
     *   (327,252, 98,20) (429,252, 98,20)  the split row, (303,252,20,20) language
     * Every cell of every row is taken: there is no free slot, and the logo sits
     * above the first row. So the only honest place is a row of our own below. */
    var T = new ju_ArrayList();
    T.$array1 = $rt_createArray(jl_Object, 0);
    ju_ArrayList_add(T, __mk(0, 327, 168, 200, 20));
    ju_ArrayList_add(T, __mk(1, 327, 192, 200, 20));
    ju_ArrayList_add(T, __mk(14, 327, 216, 200, 20));
    ju_ArrayList_add(T, __mk(0, 327, 252, 98, 20));
    ju_ArrayList_add(T, __mk(4, 429, 252, 98, 20));
    ju_ArrayList_add(T, __mk(5, 303, 252, 20, 20));
    var title = new nmcg_GuiMainMenu();
    title.$width7 = 854; title.$height10 = 480; title.$buttonList = T;
    R.titleClass = title.constructor.$meta && title.constructor.$meta.name;
    R.titleSeen = window.forgejsBridge.isTitleScreen(title);
    R.pauseSeen = window.forgejsBridge.isPauseMenu(title);
    nmc_Minecraft_theMinecraft = { $currentScreen: title };
    R.titleInstall = window.forgejsBridge.install();
    var tarr = T.$array1.data, tmine = null, ti;
    for (ti = 0; ti < T.$size0; ti++) if (tarr[ti] && tarr[ti].$id1 === 4244) tmine = tarr[ti];
    R.titleSize = T.$size0;
    R.titlePos = tmine ? [tmine.$xPosition2, tmine.$yPosition, tmine.$width19, tmine.$height21] : null;
    R.titleHits = [];
    if (tmine) {
      for (ti = 0; ti < T.$size0; ti++) {
        var o = tarr[ti];
        if (!o || o === tmine || !o.$visible0) continue;
        if (tmine.$xPosition2 < o.$xPosition2 + o.$width19 && tmine.$xPosition2 + tmine.$width19 > o.$xPosition2
            && tmine.$yPosition < o.$yPosition + o.$height21 && tmine.$yPosition + tmine.$height21 > o.$yPosition) {
          R.titleHits.push(o.$id1 + '@' + o.$xPosition2 + ',' + o.$yPosition);
        }
      }
    }
    R.titleWhere = window.forgejsBridge.state && window.forgejsBridge.state.where;
    /* the row's own button, after the split */
    R.creditsPos = null;
    for (ti = 0; ti < T.$size0; ti++) {
      var rb = tarr[ti];
      if (rb && rb.$id1 === 14) R.creditsPos = [rb.$xPosition2, rb.$yPosition, rb.$width19, rb.$height21];
    }
    R.titleLabel = tmine ? String.fromCharCode.apply(null, tmine.$displayString.$characters.data) : null;
    /* put the pause menu back, so the rest of the run checks what it always did */
    nmc_Minecraft_theMinecraft = { $currentScreen: sc };
  } catch (e) {
    R.titleError = String(e && e.message || e);
  }
  R.state = JSON.parse(JSON.stringify(window.forgejsBridge.state));
  var arr = L.$array1.data, mine = null, i;
  for (i = 0; i < L.$size0; i++) if (arr[i] && arr[i].$id1 === 4244) mine = arr[i];
  R.sizeAfter = L.$size0;
  if (mine) {
    R.label = String.fromCharCode.apply(null, mine.$displayString.$characters.data);
    R.pos = [mine.$xPosition2, mine.$yPosition, mine.$width19, mine.$height21];
    R.icons = [!!mine.$leftIcon, !!mine.$rightIcon];
    /* exactly what GuiScreen.mouseClicked does after playPressSound. The real
     * openModsScreen needs the page bundle's ForgeJS modules, which this harness
     * does not load — record that the click reached it, then restore it. */
    var realOpenModsScreen = window.forgejsClient.openModsScreen;
    window.forgejsClient.openModsScreen = function (screenArg) { R.openModsScreen = screenArg === sc; return true; };
    sc.$actionPerformed(mine);
    window.forgejsClient.openModsScreen = realOpenModsScreen;
    R.afterLabel = String.fromCharCode.apply(null, mine.$displayString.$characters.data);
    R.stateAfter = JSON.parse(JSON.stringify(window.forgejsBridge.state));
    R.menuOpened = R.openModsScreen === true;
    /* a click on somebody else's button is only checked here for "it was not
     * swallowed": the client's own handler for Invite asks whether the browser
     * has WebRTC, which this sandbox does not have to answer */
    R.otherReached = false;
    try { sc.$actionPerformed(arr[2]); R.otherErr = 'no throw'; }
    catch (e) { R.otherErr = String(e && e.message); }
    R.otherReached = R.forwarded === 1;
  }
  /* the render hook: replacing a client function by name, from inside the client's
   * own body. This is the one part of it that cannot be tested anywhere else —
   * the name lives in a function scope, and only a direct eval in that scope can
   * assign to it. */
  var hits = 0;
  globalThis.forgejsRenderFrame = function (gui, pt) { hits++; };
  R.wrapReason = window.forgejsClient.hookFrame('nmcg_ScaledResolution_getScaledWidth');
  R.wrapped = !!(window.forgejsClient.wrapped && window.forgejsClient.wrapped.nmcg_ScaledResolution_getScaledWidth);
  R.originalStillAnswers = nmcg_ScaledResolution_getScaledWidth({ $scaledWidth: 42 });
  R.afterCall = hits;
  R.badWrap = window.forgejsClient.wrap('no_such_function_here', function () { return function () {}; });

  /* the two seams the mod's other handlers live on: the food row (so Pre draws
   * behind the hunger icons and Post in front of them) and the tooltip box. Both
   * are the client's own functions, found by name inside its scope. */
  R.statsFn = typeof nmcg_GuiIngame_renderPlayerStats;
  R.hoverFn = typeof nmcg_GuiScreen_drawHoveringText;
  R.tipFn = typeof nmcg_GuiScreen_renderToolTip;
  R.hookStats = window.forgejsClient.hookStats('nmcg_GuiIngame_renderPlayerStats',
    function (gui, res) { R.statsPre = (R.statsPre || 0) + 1; },
    function (gui, res) { R.statsPost = (R.statsPost || 0) + 1; });
  R.statsWrapped = !!(window.forgejsClient.wrapped && window.forgejsClient.wrapped.nmcg_GuiIngame_renderPlayerStats);
  /* the loader's line on the title screen: drawn by the client's own drawScreen,
   * with the client's own font and colour */
  R.titleDrawFn = typeof nmcg_GuiMainMenu_drawScreen;
  /* the client dispatches a screen as $currentScreen.$drawScreen(..), and that
   * method came out of $rt_wrapFunction3 at load time — so the prototype entry is
   * what has to change. Wrapping the global name would be a wrapper nothing calls,
   * which is what the first version of this did: it reported "wrapped" and drew
   * nothing on the screen. */
  R.titleProtoBefore = nmcg_GuiMainMenu.prototype.$drawScreen;
  R.setTitleLine = window.forgejsClient.setTitleLine('ForgeJS 1.0.0 (2 mods installed)');
  R.hookTitleLine = window.forgejsClient.hookTitleLine();
  R.titleProtoAfter = nmcg_GuiMainMenu.prototype.$drawScreen;
  R.titleSeam = R.titleProtoBefore !== R.titleProtoAfter;
  R.titleWrapped = !!(window.forgejsClient.wrappedMethods
    && window.forgejsClient.wrappedMethods['nmcg_GuiMainMenu.$drawScreen']);
  R.titleGlobalUntouched = !(window.forgejsClient.wrapped
    && window.forgejsClient.wrapped.nmcg_GuiMainMenu_drawScreen);
  /* and the drawing itself: the client's own getStringWidth and drawString, the
   * client's own screen size fields, Forge's yellow, one line above the copyright */
  R.titleDrawn = [];
  var realMeasureWidth = nmcg_FontRenderer_getStringWidth;
  var realDrawString = nmcg_Gui_drawString;
  nmcg_FontRenderer_getStringWidth = function (font, text) { return 156; };
  nmcg_Gui_drawString = function (gui, font, text, x, y, colour) {
    R.titleDrawn.push([String.fromCharCode.apply(null, text.$characters.data), x, y, colour]);
  };
  try {
    R.titleDrewIt = window.forgejsClient.drawTitleLine({ $width7: 854, $height10: 480, $fontRendererObj0: {} });
  } catch (e) {
    R.titleDrewIt = String(e && e.message || e);
  }
  nmcg_FontRenderer_getStringWidth = realMeasureWidth;
  nmcg_Gui_drawString = realDrawString;
  R.titleState = window.forgejsClient.titleLineState();
  /* What the mod's own frame drew: the epilogue records the blits a handler makes
   * through the client's own drawTexturedModalRect, because "drew nothing" and "drew
   * off-screen" are the same picture and the report has to tell them apart. The
   * client's real draw needs a GL context, so the name it wraps is a stand-in here;
   * what is being checked is that the wrapper records and passes the call through. */
  var realRect = nmcg_Gui_drawTexturedModalRect;
  var passedThrough = [];
  nmcg_Gui_drawTexturedModalRect = function ($this, x, y, u, v, w, h) {
    passedThrough.push([x, y, u, v, w, h]);
    return 'drawn';
  };
  R.drawTraceHook = window.forgejsClient.hookDrawTrace();
  window.forgejsClient.startTrace();
  R.traceAnswer = nmcg_Gui_drawTexturedModalRect({}, 458, 441, 21, 18, 60, 9);
  R.traced = window.forgejsClient.stopTrace();
  window.forgejsClient.startTrace();
  window.forgejsClient.stopTrace();
  R.tracedEmpty = window.forgejsClient.traceState().rects;
  nmcg_Gui_drawTexturedModalRect = realRect;
  R.tracePassedThrough = passedThrough.length === 1
    && JSON.stringify(passedThrough[0]) === JSON.stringify([458, 441, 21, 18, 60, 9]);
  R.hookTooltip = window.forgejsClient.hookTooltip();
  R.hookTooltipAgain = window.forgejsClient.hookTooltip();
  R.tooltipState = window.forgejsClient.tooltipState();
  /* Drive the real renderToolTip→drawHoveringText call chain. Replace only the
   * tooltip text producer and canvas-dependent draws. The event must report
   * the same coordinates the native font call received, including clamping. */
  R.hoverName = 'nmcg_GuiScreen_drawHoveringText';
  var lines = new ju_ArrayList();
  lines.$array1 = $rt_createArray(jl_Object, 0);
  var lineA = $rt_str('First'), lineB = $rt_str('Second');
  ju_ArrayList_add(lines, lineA);
  ju_ArrayList_add(lines, lineB);
  var tg = new nmcgi_GuiInventory();
  tg.$width7 = 100; tg.$height10 = 75;
  tg.$fontRendererObj0 = {};
  tg.$itemRender = { $zLevel0: 0 };
  var stack = new nmi_ItemStack();
  var draws = [];
  var postings = [];
  nmcg_GuiScreen_func_191927_a = function () { return lines; };
  nmcg_FontRenderer_getStringWidth = function (font, line) { return line === lineA ? 20 : 30; };
  nmcg_FontRenderer_drawStringWithShadow = function (font, line, x, y) { draws.push([x, y]); };
  nmcg_Gui_drawGradientRect = function () {};
  nleo_GlStateManager_$callClinit = function () {};
  nleo_GlStateManager_disableLighting = nleo_GlStateManager_enableLighting = function () {};
  nleo_GlStateManager_disableDepth = nleo_GlStateManager_enableDepth = function () {};
  nmcr_RenderHelper_disableStandardItemLighting = nmcr_RenderHelper_enableStandardItemLighting = function () {};
  globalThis.forgejsRenderTooltip = function (item, text, x, y, width, height, font) {
    postings.push({ item: item === stack, lines: text === lines, font: font === tg.$fontRendererObj0,
      box: [x, y, width, height], draws: draws.slice() });
  };
  nmcg_GuiScreen_drawHoveringText(tg, lines, 92, 68);
  R.postedWithNoStack = postings.length;
  draws.length = 0;
  tg.$renderToolTip(stack, 92, 68);
  R.itemTooltip = postings;
  R.tooltipAfterItem = window.forgejsClient.tooltipState();

  /* The ItemTooltipEvent seam: a listener's lines have to be on the list before
   * the client draws, and the report has to be able to tell that they are. The
   * real postItemTooltip lives in installForgeGuiEvents, which this harness does
   * not run — stand in for it so the wrapper's order and digest are exercised. */
  var postings2 = [];
  var draws2 = [];
  globalThis.forgejsRenderTooltip = function (item, text, x, y, width, height, font) {
    postings2.push({ lines: text === lines, box: [x, y, width, height], draws: draws2.slice() });
  };
  window.forgejsClient.postItemTooltip = function (stackArg, linesArg, screenArg) {
    R.postSawStack = stackArg === stack;
    R.postSawLines = linesArg === lines;
    R.postSawScreen = screenArg === tg;
    linesArg.$add3(linesArg.$size(), $rt_str('Durability: 30 / 100'));
    return true;
  };
  nmcg_FontRenderer_getStringWidth = function () { return 20; };
  nmcg_FontRenderer_drawStringWithShadow = function (font, line, x, y) { draws2.push([x, y]); };
  tg.$renderToolTip(stack, 92, 68);
  R.postChange = window.forgejsClient.tooltipState().changed;
  R.postDrawn = postings2;
  R.postDrawCount = draws2.length;
  delete window.forgejsClient.postItemTooltip;

  globalThis.__R = R;
} catch (e) { globalThis.__R = { err: e.message, stack: (e.stack || '').split(String.fromCharCode(10)).slice(0, 12) }; }
`;

const spliced = client.slice(0, at) + '\n' + epilogue + '\n' + probe + client.slice(at);
const sb = globals();
sb.document.getElementById = id => (id === 'forgejs-epilogue' ? { textContent: epilogue } : null);
/* boot.js (the menu itself) is exercised in tests/forgejs-mods-menu.test.js under
 * jsdom; here the hook is stubbed so the check is "a real client click reaches
 * the menu", not "the menu renders", which would need a DOM this harness lacks */
sb.forgejsUI = {
    openMods: function () { sb.__opened = (sb.__opened || 0) + 1; return true; },
    isOpen: function () { return !!sb.__opened; }
};
vm.createContext(sb);
let loadError = null;
const t0 = Date.now();
try {
    vm.runInContext(spliced, sb, { timeout: 120000 });
} catch (e) {
    loadError = e;
}
const R = sb.__R || {};
if (process.env.FJ_STACK && R.err) console.log('  probe error: ' + R.err + '\n' + (R.stack || []).join('\n'));

check('the spliced client loads and runs', loadError === null, loadError && loadError.message);
check('the splice point sits in the scope that holds the classes',
    R.scope === 'function', JSON.stringify(R.scope));

check('the real pause menu class is the one being used',
    R.menuClass === 'net.minecraft.client.gui.GuiIngameMenu', String(R.menuClass));
check('the client list could be seeded', R.seeded === 4, String(R.seeded));
check('this client\'s getMinecraft really is a resumable function',
    R.getterIsResumable === true);
check('the epilogue installed itself', R.install === 'added', String(R.install));

/* ---------- the title screen ---------- */
check('the title screen is recognised as one', R.titleSeen === true && R.pauseSeen === false,
    JSON.stringify([R.titleClass, R.titleSeen, R.pauseSeen, R.titleError]));
check('and the Mods button goes there too', R.titleInstall === 'added' && R.titleSize === 7,
    JSON.stringify([R.titleInstall, R.titleSize, R.titleError]));
check('labelled like the pause menu one, and inside the menu',
    R.titleLabel === 'Mods' && !!R.titlePos && R.titlePos[0] >= 0 && R.titlePos[1] >= 0
    && R.titlePos[0] + R.titlePos[2] <= 854 && R.titlePos[1] + R.titlePos[3] <= 480,
    JSON.stringify(R.titlePos));
/* The defect this replaces: the button landed at a free-cell offset near the top,
 * on top of the logo. A real slot is one of two things, and both are checkable:
 * the left half of a half-width row, or a row under every row the client drew. */
check('the title-screen button is not on top of anything the client drew',
    !!R.titleHits && R.titleHits.length === 0, JSON.stringify(R.titleHits));
/* Forge's own title-screen patch: the full-width row that has no sibling is split
 * in two and the client's button keeps the right half — that is how a modded 1.12.2
 * title screen has "Mods" beside "Minecraft Realms" instead of under the menu. */
check('it takes the left half of the split row, where Forge puts Mods',
    !!R.titlePos && R.titleWhere === 'forge-split-row'
    && R.titlePos[0] === 327 && R.titlePos[1] === 216 && R.titlePos[2] === 98 && R.titlePos[3] === 20,
    JSON.stringify([R.titlePos, R.titleWhere]));
check('and the client\'s own button keeps the right half, full size',
    R.creditsPos && R.creditsPos[0] === 429 && R.creditsPos[1] === 216
    && R.creditsPos[2] === 98 && R.creditsPos[3] === 20, JSON.stringify(R.creditsPos));
/* ---------- the other two seams: the food row, and the tooltip ---------- */
check('the client has the pass that draws the food row', R.statsFn === 'function', String(R.statsFn));
check('and Forge\'s two halves wrap around it', R.hookStats === 'wrapped' && R.statsWrapped === true,
    JSON.stringify([R.hookStats, R.statsWrapped]));
check('the tooltip seam is the client\'s own renderToolTip and drawHoveringText pair',
    R.tipFn === 'function' && R.hoverFn === 'function' && R.hookTooltip === 'wrapped (' + R.hoverName + ')',
    JSON.stringify([R.tipFn, R.hoverFn, R.hookTooltip, R.hoverName]));
check('hooking it twice does not wrap the wrapper', R.hookTooltipAgain === R.hookTooltip,
    JSON.stringify([R.hookTooltip, R.hookTooltipAgain]));
/* Plain text tooltips do not correspond to an ItemStack. */
check('a tooltip with no ItemStack behind it posts nothing',
    R.postedWithNoStack === 0 && R.tooltipState && R.tooltipState.posts === 0
    && !R.tooltipState.error, JSON.stringify([R.hoverCall, R.postedWithNoStack, R.tooltipState]));
check('the item tooltip event reports the actual font and clamped text box after native drawing',
    R.itemTooltip && R.itemTooltip.length === 1 && R.itemTooltip[0].item && R.itemTooltip[0].lines && R.itemTooltip[0].font
    && JSON.stringify(R.itemTooltip[0].box) === JSON.stringify([46, 49, 30, 20])
    && JSON.stringify(R.itemTooltip[0].draws) === JSON.stringify([[46, 49], [46, 61]])
    && R.tooltipAfterItem.posts === 1, JSON.stringify(R.itemTooltip));
check('the ItemTooltipEvent seam runs before the draw and reports the change',
    R.postSawStack === true && R.postSawLines === true && R.postSawScreen === true
    && R.postChange === true && R.postDrawCount === 3
    && R.postDrawn && R.postDrawn.length === 1 && R.postDrawn[0].lines === true
    && R.postDrawn[0].box[3] === 30,
    JSON.stringify([R.postSawStack, R.postSawLines, R.postChange, R.postDrawCount, R.postDrawn]));
check('the frame report records what a handler draws, in the client\'s terms',
    /wrapped/.test(String(R.drawTraceHook))
    && R.traced && R.traced.length === 1
    && JSON.stringify(R.traced[0]) === JSON.stringify([458, 441, 21, 18, 60, 9])
    && R.tracedEmpty && R.tracedEmpty.length === 0,
    JSON.stringify([R.drawTraceHook, R.traced, R.tracedEmpty]));
check('and it hands the client its own draw back unchanged',
    R.traceAnswer === 'drawn' && R.tracePassedThrough === true,
    JSON.stringify([R.traceAnswer, R.tracePassedThrough]));
check('the loader\'s line hooks the method the client dispatches, not its global name',
    R.titleDrawFn === 'function'
    && R.hookTitleLine === 'wrapped (nmcg_GuiMainMenu.prototype.$drawScreen)'
    && R.titleSeam === true && R.titleWrapped === true && R.titleGlobalUntouched === true,
    JSON.stringify([R.hookTitleLine, R.titleSeam, R.titleWrapped, R.titleGlobalUntouched]));
check('and it carries the version and the mod count',
    R.titleState && R.titleState.text === 'ForgeJS 1.0.0 (2 mods installed)',
    JSON.stringify(R.titleState));
check('drawn with the client\'s own font, right-aligned above the copyright',
    R.titleDrewIt === true && R.titleDrawn.length === 1
    && R.titleDrawn[0][0] === 'ForgeJS 1.0.0 (2 mods installed)'
    && R.titleDrawn[0][1] === 854 - 156 - 2 && R.titleDrawn[0][2] === 480 - 20
    && R.titleDrawn[0][3] === 0xFFFF55 && R.titleState.drawn === 1,
    JSON.stringify([R.titleDrewIt, R.titleDrawn, R.titleState]));
check('through the client\'s own append function',
    R.state && R.state.how === 'ju_ArrayList_add', R.state && String(R.state.how));
check('into Forge\'s LAN row', R.pauseWhere === 'forge-lan-row', String(R.pauseWhere));
check('the list is one longer', R.sizeAfter === 5, String(R.sizeAfter));
check('the label is a java String that says Mods', R.label === 'Mods', String(R.label));
check('it is full width, above Options', R.pos && R.pos[2] === 200 && R.pos[3] === 20
    && R.pos[1] === 176 && R.pos[1] < 200, JSON.stringify(R.pos));
check('no leftover icons on the clone', R.icons && !R.icons[0] && !R.icons[1], JSON.stringify(R.icons));
check('the click handler is on $actionPerformed, where the client dispatches',
    R.state && R.state.handler === '$actionPerformed', R.state && String(R.state.handler));
check('the button keeps its name after the click', R.afterLabel === 'Mods', String(R.afterLabel));
check('and the mods menu is what opens', R.menuOpened === true, String(R.menuOpened));
check('the epilogue never called the scheduler-bound getter', R.getterCalls === 0,
    String(R.getterCalls));
check('and the click is counted', R.stateAfter && R.stateAfter.clicks === 1,
    R.stateAfter && String(R.stateAfter.clicks));
check('a click on another button is passed through to the client',
    R.otherReached === true, 'forwarded=' + R.forwarded + ' err=' + R.otherErr);

/* the per-frame hook: same scope, same assignment, one function per frame */
check('a client function can be replaced by name from inside its own scope',
    R.wrapReason === 'wrapped' && R.wrapped === true, R.wrapReason);
check('and it still answers what it used to',
    R.originalStillAnswers === 42, String(R.originalStillAnswers));
check('with the hook running after it', R.afterCall === 1, String(R.afterCall));
check('a name that is not there is refused, not created', /no function named/.test(String(R.badWrap)),
    String(R.badWrap));

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    if (R.err) console.log('  probe error: ' + R.err + '\n    ' + (R.stack || []).join('\n    ') + '\n  steps: ' + (R.steps || []).join(' -> '));
    console.log('\nlive client: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('live client: ' + pass + ' passed, 0 failed (' + (Date.now() - t0) + ' ms, '
    + Math.round(client.length / 1024) + ' KB of client)');
console.log('LIVE CLIENT OK');
