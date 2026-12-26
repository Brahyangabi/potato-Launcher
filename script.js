/* ============================================================
   POTATO-LAUNCHER 2.5 SCRIPT
   ============================================================ */

// ===== STORAGE HELPERS =====
const _memStore = {};
function _lsGet(name) {
    try { return localStorage.getItem(name); } catch(e) { return _memStore[name] ?? null; }
}
function _lsSet(name, value) {
    try { localStorage.setItem(name, value); } catch(e) { _memStore[name] = value; }
}
function getCookie(name)            { return _lsGet(name); }
function setCookie(name, value, _d) { _lsSet(name, String(value)); }

// ===== TOAST =====
let _toastTimer;
function showToast(msg, isError, ms) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast' + (isError ? ' error' : '') + ' show';
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => t.classList.remove('show'), ms || 3000);
}

// ===== STATUS LINE =====
function setStatus(html) {
    const el = document.getElementById('status-line');
    if (el) el.innerHTML = html;
}

// ===== LOADING OVERLAY =====
function showLoading(msg) {
    const ov = document.getElementById('loading-overlay');
    const tx = document.getElementById('loading-text');
    if (ov) ov.classList.add('active');
    if (tx) tx.textContent = msg || 'LOADING...';
    setLoadingBar(0);
}
function hideLoading() {
    const ov = document.getElementById('loading-overlay');
    if (ov) ov.classList.remove('active');
}
function setLoadingBar(pct) {
    const bar = document.getElementById('loading-bar');
    if (bar) bar.style.width = pct + '%';
}

// ===== THEME SYSTEM =====
const GX_THEMES = {
    'default':  { '--accent':'#cc0000','--accent-hi':'#ff2222','--accent-dim':'#7a0000','--accent-glow':'rgba(200,0,0,0.22)','--border':'#2a2a2a','--border2':'#8a0000','--bg':'#070707','--bg2':'#0b0b0b','--bg3':'#101010','--panel':'#0d0d0d' },
    'green':    { '--accent':'#00cc44','--accent-hi':'#00ff55','--accent-dim':'#006622','--accent-glow':'rgba(0,180,60,0.18)','--border':'#2a2a2a','--border2':'#00802b','--bg':'#070707','--bg2':'#0b0b0b','--bg3':'#101010','--panel':'#0d0d0d' },
    'blood':    { '--accent':'#cc0000','--accent-hi':'#ff4444','--accent-dim':'#800000','--accent-glow':'rgba(200,0,0,0.22)','--border2':'#4a0000','--bg':'#080000','--bg2':'#0d0000','--bg3':'#120000','--panel':'#0f0000' },
    'midnight': { '--accent':'#5566ff','--accent-hi':'#7788ff','--accent-dim':'#2233bb','--accent-glow':'rgba(80,100,255,0.18)','--border2':'#1a2050','--bg':'#070710','--bg2':'#0c0c1a','--bg3':'#111125','--panel':'#0e0e1e' },
    'ash':      { '--accent':'#999999','--accent-hi':'#cccccc','--accent-dim':'#555555','--accent-glow':'rgba(150,150,150,0.15)','--border2':'#404040' },
    'amber':    { '--accent':'#cc7700','--accent-hi':'#ffaa00','--accent-dim':'#7a4400','--accent-glow':'rgba(200,120,0,0.18)','--border2':'#3a2200','--bg':'#090600','--bg2':'#100d00','--bg3':'#181200','--panel':'#130f00' },
    'blue':       { '--accent':'#3d8bff','--accent-hi':'#6aa8ff','--accent-dim':'#1c4a99','--accent-glow':'rgba(60,130,255,0.18)','--border':'#2a2a2a','--border2':'#2563c4','--bg':'#070707','--bg2':'#0b0b0b','--bg3':'#101010','--panel':'#0d0d0d' },
    'amber-grey': { '--accent':'#e07b00','--accent-hi':'#ffa326','--accent-dim':'#8a4a00','--accent-glow':'rgba(224,123,0,0.18)','--border':'#2a2a2a','--border2':'#a85a00','--bg':'#070707','--bg2':'#0b0b0b','--bg3':'#101010','--panel':'#0d0d0d' },
    'matrix':     { '--accent':'#00cc44','--accent-hi':'#00ff55','--accent-dim':'#006622','--accent-glow':'rgba(0,180,60,0.15)','--bg':'#010a04','--bg2':'#04110a','--bg3':'#07180e','--panel':'#05130a','--border':'#12331f','--border2':'#003318','--text':'#9fd9b0','--text-dim':'#2f6b44','--text-bright':'#d6ffe3' },
    'light':      { '--accent':'#cc0000','--accent-hi':'#e01010','--accent-dim':'#e8a0a0','--accent-glow':'rgba(200,0,0,0.12)','--bg':'#f1f1f1','--bg2':'#e7e7e7','--bg3':'#dddddd','--panel':'#fafafa','--border':'#cfcfcf','--border2':'#b5b5b5','--scroll':'#b5b5b5','--line2':'#b5b5b5','--text':'#333333','--text-dim':'#7a7a7a','--text-bright':'#111111','--hover':'rgba(0,0,0,0.05)' },
};
const GX_DEFAULTS = {
    '--accent':'#cc0000','--accent-hi':'#ff2222','--accent-dim':'#7a0000',
    '--accent-glow':'rgba(180,0,0,0.18)','--bg':'#0a0a0a','--bg2':'#111111',
    '--bg3':'#181818','--panel':'#141414','--border2':'#404040',
    '--border':'#2a2a2a','--scroll':'#404040','--line2':'#404040','--text':'#cccccc','--text-dim':'#555555','--text-bright':'#eeeeee','--hover':'rgba(255,255,255,0.035)'
};

function applyTheme(name) {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(GX_DEFAULTS)) root.style.setProperty(k, v);
    const t = GX_THEMES[name] || {};
    for (const [k, v] of Object.entries(t)) root.style.setProperty(k, v);
    setCookie('launcherTheme', name, 365);
    document.querySelectorAll('.theme-swatch').forEach(s => {
        s.classList.toggle('selected', s.dataset.themeName === name);
    });
}

function updateNavVisibility() {}
function toggleModMaker() {}

// ===== VERSION SELECTOR =====
let _selectedVersion = '';

function toggleVersionDropdown() {
    const dd  = document.getElementById('version-dropdown');
    const sel = document.getElementById('version-select');
    if (!dd) return;
    const isOpen = dd.classList.toggle('open');
    sel.classList.toggle('open', isOpen);
    const search = document.getElementById('version-search');
    if (search) {
        if (isOpen) {
            search.value = '';
            filterVersionDropdown(search);
            setTimeout(() => search.focus(), 0);
        }
    }
}

function filterVersionDropdown(input) {
    const dd = document.getElementById('version-dropdown');
    if (!dd) return;
    const query = input.value.trim().toLowerCase();
    let currentGroup = null;
    let groupHasMatch = false;
    const groups = [];
    dd.querySelectorAll('.version-group-label, .version-option').forEach(el => {
        if (el.classList.contains('version-group-label')) {
            if (currentGroup) groups.push([currentGroup, groupHasMatch]);
            currentGroup = el;
            groupHasMatch = false;
        } else {
            const text = el.textContent.toLowerCase();
            const match = !query || text.includes(query);
            el.style.display = match ? '' : 'none';
            if (match) groupHasMatch = true;
        }
    });
    if (currentGroup) groups.push([currentGroup, groupHasMatch]);
    groups.forEach(([label, hasMatch]) => { label.style.display = hasMatch ? '' : 'none'; });
}

document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        const dd = document.getElementById('version-dropdown');
        const sel = document.getElementById('version-select');
        if (dd && dd.classList.contains('open')) {
            dd.classList.remove('open');
            sel.classList.remove('open');
        }
    }
});

// ===== ENVIRONMENT DETECTION =====
// Cloudflare Workers deployments are served from *.workers.dev. On Cloudflare,
// 'regular' and 'popup' launch modes don't work reliably, so the badge and the
// actual launch logic both force 'blob' there. Everything else (GitHub Pages,
// custom domains, local file) behaves normally using the saved setting.
function isRunningOnCloudflare() {
    return location.hostname.endsWith('.workers.dev')
        || location.hostname.endsWith('.bitbucket.io');
}

function getEffectiveLaunchMethod() {
    if (isRunningOnCloudflare()) return 'blob';
    return getCookie('launchMethod') || 'regular';
}

function selectVersion(path, label, isWasm, sourceEl) {
    window._customActive = false;
    // Picking a catalog version must not leave an imported build staged behind it.
    window._customBuildId = null;
    window._customHtml = null;
    _selectedVersion = path;
    const lbl = document.getElementById('version-label');
    if (lbl) lbl.textContent = label;
    document.getElementById('version-dropdown')?.classList.remove('open');
    document.getElementById('version-select')?.classList.remove('open');
    const btn = document.getElementById('play-btn');
    if (btn) btn.disabled = false;
    document.querySelectorAll('.version-option').forEach(o => o.classList.remove('active-ver'));
    // Inline onclick handlers can rely on window.event; programmatic calls pass sourceEl.
    const originEl = sourceEl || (window.event && window.event.currentTarget) || null;
    if (originEl && originEl.classList) originEl.classList.add('active-ver');
    let method = getEffectiveLaunchMethod();
    const modeLabels = { regular:'REGULAR', 'about-blank':'ABOUT:BLANK', 'data-uri':'DATA URI', blob:'BLOB URL', popup:'POPUP' };
    const badge = document.getElementById('mode-badge-text');
    if (badge) badge.textContent = modeLabels[method] || method.toUpperCase();
    setStatus('VERSION: <span class="hl">' + label + '</span>');
    // Home screen hook (hero panel + shelf highlight)
    if (typeof onHomeVersionSelected === 'function') onHomeVersionSelected(path);
}

document.addEventListener('click', e => {
    if (!e.target.closest('.version-wrapper')) {
        document.getElementById('version-dropdown')?.classList.remove('open');
        document.getElementById('version-select')?.classList.remove('open');
    }
});

// ===== WISP INJECTION =====

// Checks if WISP injection is enabled in settings
function isWispEnabled() {
    return getCookie('wispEnabled') === 'true';
}

// Returns the configured WISP URL, or the default
function getWispUrl() {
    return getCookie('wispUrl') || 'wss://anura.pro/';
}

// Injects the wispcraft bundle script into a raw HTML string
// Returns the modified HTML string
async function injectWispIntoHtml(html) {
    // Lazy-load the bundle from wisp-bundle.js if not already loaded
    if (typeof getWispBundle !== 'function') {
        await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'wisp-bundle.js';
            s.onload = resolve;
            s.onerror = () => reject(new Error('Failed to load wisp-bundle.js'));
            document.head.appendChild(s);
        });
    }

    const b64 = getWispBundle();
    const wispUrl = getWispUrl();

    // Build the injected script:
    // 1. Sets wispcraft_wispurl in localStorage so wispcraft uses our configured server
    // 2. Decodes and executes the wispcraft bundle
    const injectedScript = `<script>
(function(){
  try { localStorage.setItem('wispcraft_wispurl', ${JSON.stringify(wispUrl)}); } catch(e){}
  var s=document.createElement('script');
  s.textContent=atob(${JSON.stringify(b64)});
  document.currentScript.parentNode.insertBefore(s,document.currentScript);
})();
<\/script>`;

    // Prepend into <head> if present, else prepend to <html>, else prepend to document
    if (/<head[\s>]/i.test(html)) {
        return html.replace(/(<head[^>]*>)/i, '$1\n' + injectedScript);
    } else if (/<html[\s>]/i.test(html)) {
        return html.replace(/(<html[^>]*>)/i, '$1\n<head>' + injectedScript + '</head>');
    } else {
        return injectedScript + html;
    }
}

// ===== SERVER INJECTION =====
const GX_SERVERS = [
    { name: "mc.arch.lol",                    addr: "mc.arch.lol" },
    { name: "Zentic",                          addr: "wss://zentic.cc" },
    { name: "Zyth",                            addr: "wss://mc.zyth.me" },
    { name: "AsianF4rmer",                     addr: "wss://asianf4rmer.minecraft.pe" },
    { name: "shhnowisnottheti.me",             addr: "wss://sus.shhnowisnottheti.me" },
    { name: "Aeon Network",                    addr: "wss://aeon-network.net/1.8" },
    { name: "Adderall",                        addr: "wss://adderall.ir" },
    { name: "Lamp Lifesteal",                  addr: "wss://mc.lamplifesteal.xyz" },
    { name: "VanillaMC",                       addr: "wss://vanillamc.org" },
    { name: "Voidsent",                        addr: "wss://mc.voidsent.net" },
    { name: "Dumbshit Survival X",             addr: "wss://mc.dssx.uk" },
    { name: "Mytheria MC",                     addr: "wss://play.mytheriamc.net" },
    { name: "CMC",                             addr: "wss://cmc.tf" },
];

function injectServersIntoHtml(html) {
    const fullscreen = typeof installPotatoGameFullscreen === 'function'
        ? `(${installPotatoGameFullscreen.toString()})(window);` : '';
    const injection = `<script>
${fullscreen}
(function(){
  var toAdd = ${JSON.stringify(GX_SERVERS)};
  function doInject() {
    var existing = (window.eaglercraftXOpts && window.eaglercraftXOpts.servers) || [];
    var existingAddrs = existing.map(function(s){ return s.addr; });
    toAdd.forEach(function(s){
      if (existingAddrs.indexOf(s.addr) === -1) existing.push(s);
    });
    if (window.eaglercraftXOpts) window.eaglercraftXOpts.servers = existing;
  }
  if (window.eaglercraftXOpts) {
    doInject();
  } else {
    var poll = setInterval(function(){
      if (window.eaglercraftXOpts) { clearInterval(poll); doInject(); }
    }, 50);
  }
})();
<\/script>`;

    if (/<head[\s>]/i.test(html)) {
        return html.replace(/(<head[^>]*>)/i, '$1\n' + injection);
    } else if (/<html[\s>]/i.test(html)) {
        return html.replace(/(<html[^>]*>)/i, '$1\n<head>' + injection + '</head>');
    } else {
        return injection + html;
    }
}

// Writes the launcher profile into the game document itself, before the
// client boots. Same-origin launches already see the keys directly, but this
// keeps the hand-off working when a build is loaded from a mirror.
function injectProfileIntoHtml(html, versionId) {
    if (typeof EaglerProfileBridge === 'undefined') return html;
    const b64 = EaglerProfileBridge.preparedProfile ? EaglerProfileBridge.preparedProfile() : null;
    if (!b64) return html;
    const keys = EaglerProfileBridge.profileKeys ? EaglerProfileBridge.profileKeys(versionId) : [];
    if (!keys.length) return html;
    const injection = `<script>
(function(){
  try {
    var v = ${JSON.stringify(b64)}, s = window.localStorage;
    ${JSON.stringify(keys)}.forEach(function (k) {
      if (s && s.getItem(k) !== v) s.setItem(k, v);
    });
  } catch (e) {}
})();
<\/script>`;

    if (/<head[\s>]/i.test(html)) {
        return html.replace(/(<head[^>]*>)/i, '$1\n' + injection);
    } else if (/<html[\s>]/i.test(html)) {
        return html.replace(/(<html[^>]*>)/i, '$1\n<head>' + injection + '</head>');
    } else {
        return injection + html;
    }
}

// ===== ASSET SOURCE (round-robin across GitHub mirrors) =====
// Each entry is the root of a repo/fork that hosts an identical copy of game/. Tried in order; if
// one fails (rate limit, down, etc.) the next is used automatically.
//
//   cors — the host sends `Access-Control-Allow-Origin`, so the file's *text* can be read and
//          rewritten. Blob mode, about:blank and WISP injection all need that.
//   nav  — the file is served as HTML when navigated to. A host that sends `text/plain`
//          (raw.githubusercontent.com) may be fetched but must never be opened.
//
// raw.githack serves these files and sends no CORS header at all. That is not a broken mirror — it
// is a mirror that can only be navigated to, and a plain `fetch()` of it fails with
// "blocked by CORS policy" even though the file is right there.
const GX_SOURCES = [
    // this repository first: `game/` lives here, and the Pages deploy no longer carries it
    // (2.4 GB against a 10-minute publish cap), so a mirror is what actually serves it.
    { base: 'https://raw.githack.com/Brahyangabi/potato-Launcher/main',      cors: false, nav: true  },
    { base: 'https://raw.githubusercontent.com/Brahyangabi/potato-Launcher/main', cors: true, nav: false },
    { base: 'https://raw.githack.com/XENOTECH-X/GX-Launcher/main',           cors: false, nav: true  },
    { base: 'https://raw.githack.com/GX-Launcher/GX-Launcher.github.io/main', cors: false, nav: true  }
    // add more fork URLs here as you create them, e.g.:
    // { base: 'https://raw.githack.com/SOME-OTHER-ACCOUNT/GX-Launcher/main', cors: false, nav: true },
];

/* ===== FORGEJS INSTANCE PATCH =====
 * A ForgeJS instance is not a separate client. Its catalog entry carries `base`
 * (the build whose files it uses) and `patch: 'forgejs'`, so `game/` never needs
 * a `1.12.2-forgejs` folder and nothing has to be copied or kept in sync: the
 * launcher fetches the base build through the same mirror path as every other
 * version, then adds the loader script to the HTML it already rewrote.
 *
 * This is also why the instance needs a rewritten page rather than a plain
 * `window.open`: the loader has to exist inside the document the client runs in.
 */
function forgeJsPatchFor(versionId) {
    const item = (typeof catalogById === 'function') ? catalogById(versionId) : null;
    if (!item || item.patch !== 'forgejs') return null;
    return { instance: item.id, minecraft: item.base || item.id };
}

/* The client does not ship its classes as text: it keeps them in a
 * `<script type="text/plain" id="eagler-js-0">` payload and decompresses them at
 * runtime with `eaglerDecode` / `eaglerRunJS`. A script appended at `</body>`
 * therefore cannot see `nmc_Minecraft` — which is why the first version of this
 * patch changed nothing at all. The fix is to splice the epilogue into the
 * decoded text, at the one place in `eaglerRunJS` where it exists. */
// Patch the native call sites, not a whole screen method: TeaVM can suspend
// inside clear/init/actionPerformed and must resume without posting Pre twice.
function forgeJsGuiCallSites(text) {
    text = text.replace(/\r\n/g, '\n');
    /* Each edit is [needle, replacement, occurrenceCount]: the needle must
     * appear exactly that many times in the function body (default 1) or the
     * whole patch is skipped. A client rebuild that moves these call sites
     * must fail loudly in the tests, not half-apply here. */
    function patch(name, edits) {
        const start = text.indexOf('function ' + name + '(');
        if (start < 0) return;
        const end = text.indexOf('\n    function ', start);
        if (end < 0) return;
        let body = text.slice(start, end);
        if (edits.length && typeof edits[0] === 'string') edits = [edits];
        for (const [needle, replacement, count = 2] of edits) {
            if (body.split(needle).length !== count) return;
        }
        for (const [needle, replacement] of edits) {
            body = body.split(needle).join(replacement);
        }
        text = text.slice(0, start) + body + text.slice(end);
    }
    const bridge = 'window.forgejsClient';
    /* Forge patches GuiScreen.setWorldAndResolution: InitGuiEvent.Pre is
     * posted after mc/font/width/height are set and before clear+initGui;
     * a cancel skips exactly those two lines (Post is posted by the wrapper
     * either way, as Forge does). */
    patch('nmcg_GuiScreen_setWorldAndResolution', [[
        '$mc = $this.$buttonList;',
        'if (' + bridge + '?.cancelGuiInit?.($this)) return; $mc = $this.$buttonList;'
    ]]);
    /* Forge patches GuiScreen.mouseClicked around actionPerformed: a Pre
     * event may cancel the press (skip sound and action) or swap in a
     * different button; Post fires only while this screen is still current. */
    patch('nmcg_GuiScreen_mouseClicked', [[
        '$this.$selectedButton = $guibutton;',
        'if (' + bridge + '?.beforeGuiAction) { $guibutton = ' + bridge + '.beforeGuiAction($this, $guibutton); if ($guibutton === undefined) return; } $this.$selectedButton = $guibutton;'
    ], [
        '$this.$actionPerformed($guibutton);\n            if ($rt_suspending()) {\n                break main;\n            }',
        '$this.$actionPerformed($guibutton);\n            if ($rt_suspending()) {\n                break main;\n            }\n            ' + bridge + '?.afterGuiAction?.($this, $guibutton);'
    ]]);
    /* batch10: GuiScreen remainder. ClientChatEvent runs at
     * sendChatMessage0 entry before the addToChat split: canceled (empty
     * string) drops the message, a rewritten string replaces it; the
     * ClientCommandHandler dispatch line is skipped (no client command
     * infra, vanilla fall-through). getItemToolTip gains the guarded
     * getForgeRarity override for the first-line color. */
    patch('nmcg_GuiScreen_sendChatMessage0', [[
        '        case 0:\n            if (!$addToChat) {',
        '        case 0:\n            if (window.forgejsClient?.onClientSendMessage) {\n                $tmp = window.forgejsClient.onClientSendMessage($msg);\n                if (typeof $tmp === \'string\') {\n                    if ($tmp === \'\')\n                        return;\n                    $msg = $tmp;\n                }\n            }\n            if (!$addToChat) {'
    ]]);
    patch('nmcg_GuiScreen_func_191927_a', [[
        '            var$3 = $tmp;\n            var$3 = var$3.$rarityColor;',
        '            var$3 = $tmp;\n            $tmp = nmi_ItemStack_getItem($p_191927_1_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (typeof $tmp.$getForgeRarity === \'function\') {\n                $tmp = $tmp.$getForgeRarity($p_191927_1_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined && $tmp !== null)\n                    var$3 = $tmp;\n            }\n            var$3 = var$3.$rarityColor;'
    ]]);

    /* Forge's Minecraft.displayGuiScreen patch: GuiOpenEvent is posted after
     * the null->MainMenu/GameOver substitution and before the old screen is
     * closed. The native early close is removed and re-added at every
     * assignment site right after the event, so a cancel leaves the old
     * screen open and re-showing the same screen does not close it. */
    const showScreen = 'if (' + bridge + '?.beforeGuiShow) { var $guiEventScreen = ' + bridge + '.beforeGuiShow($this, $guiScreenIn); if ($guiEventScreen === undefined) return; $guiScreenIn = $guiEventScreen; }\n';
    const closeOld = 'if ($this.$currentScreen !== null && $this.$currentScreen !== $guiScreenIn) { $this.$currentScreen.$onGuiClosed(); if ($rt_suspending()) { break main; } }\n';
    patch('nmc_Minecraft_displayGuiScreen', [
        ['var$2.$onGuiClosed();', '/* Forge: the old screen closes after GuiOpenEvent */'],
        ['\n                $this.$currentScreen = $guiScreenIn;',
         '\n                ' + showScreen + '                ' + closeOld + '                $this.$currentScreen = $guiScreenIn;', 6],
        ['\n            $this.$currentScreen = $guiScreenIn;',
         '\n            ' + showScreen + '            ' + closeOld + '            $this.$currentScreen = $guiScreenIn;']
    ]);
    return text;
}

/* The world-side call sites, taken from Forge's own World.java.patch on the
 * 1.12.x branch: every hook below is the exact insertion the patch writes at
 * that vanilla method, with the patch's own return shape (cancel skips exactly
 * the lines Forge skips). The bridge never sees a mod, a class name, or an
 * asset path — it only builds the contracted event and hands back the patch's
 * decision. A needle that no longer appears exactly once makes patch() skip
 * the whole method, and the instance test counts the native sites, so a client
 * rebuild that moves a call site fails loudly instead of half-applying. */
function forgeJsWorldCallSites(text) {
    text = text.replace(/\r\n/g, '\n');
    function patch(name, edits) {
        const start = text.indexOf('function ' + name + '(');
        if (start < 0) return;
        const end = text.indexOf('\n    function ', start);
        if (end < 0) return;
        let body = text.slice(start, end);
        /* A single [needle, replacement, count] triple is a one-edit list:
         * iterating it directly would destructure the needle string into
         * characters and skip the patch (flat calls are written all over
         * the world section). Wrap first so both shapes work. */
        const flatPair = edits.length && typeof edits[0] === 'string';
        if (flatPair) edits = [edits];
        /* Two flat families stay dormant after activation trials: the
         * chunk-storage family (setBits force-bits + fillChunk/getTileEntity
         * rewrites) corrupts section storage — crop age writes stop landing
         * and an undefined.$block tick crash appears — and the WorldGen*
         * family destroys crops mid-step (growth attempts cancel before
         * CropGrow.Post). Both need family-specific fixes before re-enable. */
        // batch4a quarantine LIFTED (w486-491): fillChunk guarded; A/D halves all clean
        for (const [needle, replacement, count = 2] of edits) {
            if (body.split(needle).length !== count) return;
        }
        for (const [needle, replacement] of edits) {
            body = body.split(needle).join(replacement);
        }
        text = text.slice(0, start) + body + text.slice(end);
        changed = true;
    }
    const bridge = 'forgejsWorldBridge()';
    let changed = false;
    const guard = 'if ($rt_suspending()) {\n                break main;\n            }';
    /* EntityJoinWorldEvent fires at all four joins Forge patched:
     * addWeatherEffect, spawnEntityInWorld (cancel is ignored for force-spawned
     * entities and players), loadEntities — which Forge rewrote from one bulk
     * addAll into a per-entity join — and joinEntityInSurroundings. */
    patch('nmw_World_addWeatherEffect', [[
        '        iudfo_ObjectArrayList_add($this.$weatherEffects, $entityIn);',
        '        if (' + bridge + '?.beforeEntityJoin($entityIn, $this)) return 0;\n        iudfo_ObjectArrayList_add($this.$weatherEffects, $entityIn);'
    ]]);
    patch('nmw_World_spawnEntityInWorld', [
        ['        }\n        main: while (true) { switch ($ptr) {',
         '        }\n        if (!$this.$isRemote && ($entityIn === null || ($entityIn instanceof nmei_EntityItem && $this.$restoringBlockSnapshots))) return 0;\n        main: while (true) { switch ($ptr) {'],
        ['        case 4:\n            $tmp = nmw_World_getChunkFromChunkCoords($this, $i, $j);',
        '        case 4:\n            if (' + bridge + '?.beforeEntityJoin($entityIn, $this) && !(var$6 || $entityIn.$forceSpawn)) return 0;\n            ' + guard + '\n            $tmp = nmw_World_getChunkFromChunkCoords($this, $i, $j);'
    ]]);
    patch('nmw_World_loadEntities', [
        ['            iudfo_AbstractObjectList_addAll($entity, $entityCollection);',
         '            /* Forge: the collection joins one entity at a time below, not in bulk */'],
        ['        case 5:\n            $this.$onEntityAdded($entity);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 3;\n            continue main;',
         '        case 5:\n            var $join = !' + bridge + '?.beforeEntityJoin($entity, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($join) {\n                iudfo_ObjectArrayList_add($this.$loadedEntityList, $entity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $this.$onEntityAdded($entity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $ptr = 3;\n            continue main;']
    ]);
    patch('nmw_World_joinEntityInSurroundings', [[
        '        case 4:\n            iudfo_ObjectArrayList_add(var$9, $entityIn);',
        '        case 4:\n            if (' + bridge + '?.beforeEntityJoin($entityIn, $this)) return;\n            iudfo_ObjectArrayList_add(var$9, $entityIn);'
    ]]);
    /* PlaySoundAtEntityEvent sits where Forge put it — the doubles overload
     * every other playSound funnels into — and a cancel or a null sound skips
     * the broadcast, exactly as ForgeEventFactory.onPlaySoundAtEntity does. */
    patch('nmw_World_playSound1', [[
        '        case 0:\n            $i = 0;',
        '        case 0:\n            var $soundMod = ' + bridge + '?.beforePlaySound($player, $soundIn, $category, $volume, $pitch);\n            if ($soundMod === null) return;\n            if ($soundMod) { $soundIn = $soundMod.sound; $category = $soundMod.category; $volume = $soundMod.volume; $pitch = $soundMod.pitch; }\n            $i = 0;'
    ]]);
    /* NeighborNotifyEvent at both notify methods. Forge reads the state at the
     * call site, so the state read is a real state-machine step with the
     * client's own suspension guard: a chunk that has to load retries the whole
     * case, and the event is posted once, after the read succeeds. */
    patch('nmw_World_notifyNeighborsOfStateChange', [[
        '        case 0:\n            var$4 = nmum_BlockPos_west($pos);',
        '        case 0:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (' + bridge + '?.cancelNeighborNotify($this, $pos, $tmp, $p_175685_3_)) return;\n            var$4 = nmum_BlockPos_west($pos);'
    ]]);
    patch('nmw_World_notifyNeighborsOfStateExcept', [[
        '            if ($skipSide !== nmu_EnumFacing_WEST) {',
        '            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (' + bridge + '?.cancelNeighborNotify($this, $pos, $tmp, 0, $skipSide)) return;\n            if ($skipSide !== nmu_EnumFacing_WEST) {'
    ]]);
    /* ExplosionEvent.Start: cancel returns the Explosion without detonating it. */
    patch('nmw_World_newExplosion', [[
        '        case 2:\n            nmw_Explosion_doExplosionA($explosion);',
        '        case 2:\n            if (' + bridge + '?.onExplosionStart($this, $explosion)) return $explosion;\n            nmw_Explosion_doExplosionA($explosion);'
    ]]);
    /* EntityEvent.CanUpdate: Forge lets the event rescue exactly the update
     * the range check was about to skip; the contract's default is false, so
     * with no listener the vanilla skip stands. */
    patch('nmw_World_updateEntityWithOptionalForce', [[
        '            if (!$i3)\n                return;',
        '            if (!$i3) {\n                var $canUpdate = ' + bridge + '?.canEntityUpdate($entityIn);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if (!$canUpdate) return;\n            }'
    ]]);
    /* GetCollisionBoxesEvent two ways, as Forge does it: the four exits of
     * getCollisionBoxes post before returning the list (the null-entity early
     * return does not — Forge leaves it alone), and gatherCollisionBoxes posts
     * at both of the emptiness checks inside the block gather, returning
     * list.isEmpty() afterwards so mods can add or remove boxes. */
    patch('nmw_World_getCollisionBoxes', [[
        '            if ($i >= $list1.$size4)\n                return $list;',
        '            if ($i >= $list1.$size4) {\n                ' + bridge + '?.postCollisionBoxes($this, $entityIn, $aabb, $list);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                return $list;\n            }', 5]
    ]);
    /* Forge's World fields: the snapshot capture trio (BlockSnapshot.revert
     * flips restoringBlockSnapshots so restoring a block cannot drop the item
     * it replaced) and the capability slot initCapabilities fills. */
    patch('nmw_World__init_', [[
        '        case 0:\n            $this.$seaLevel = 63;',
        '        case 0:\n            $this.$seaLevel = 63;\n            $this.$restoringBlockSnapshots = false;\n            $this.$captureBlockSnapshots = false;\n            $this.$capturedBlockSnapshots = null;\n            $this.$capabilities = null;'
    ]]);
    /* mayPlace (func_190527_a): Forge fires EntityPlaceEvent for non-player
     * placers and checks collision without the placer — the 1-arg overload.
     * The collision call moved to its own case so a chunk-loading resume
     * re-enters past the event (suspension rule: the bridge stays last before
     * a resume point). */
    patch('nmw_World_func_190527_a', [
        ['        case 6:\n            $tmp = nmw_World_checkNoEntityCollision($this, $axisalignedbb, $p_190527_5_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $p_190527_3_ = $tmp;\n            if (!$p_190527_3_)\n                return 0;\n            $ptr = 4;\n            continue main;',
         '        case 6:\n            var $againstPos = nmum_BlockPos_offset($p_190527_2_, nmu_EnumFacing_getOpposite($p_190527_4_));\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $against = nmw_World_getBlockState($this, $againstPos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!($p_190527_5_ instanceof nmep_EntityPlayer) && ' + bridge + '?.onBlockPlace($this, $p_190527_5_, $p_190527_2_, $p_190527_1_.$defaultBlockState, $p_190527_4_, $against)) return 0;\n            $ptr = 9;\n            continue main;\n        case 9:\n            $tmp = nmw_World_checkNoEntityCollision0($this, $axisalignedbb);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $p_190527_3_ = $tmp;\n            if (!$p_190527_3_)\n                return 0;\n            $ptr = 4;\n            continue main;'],
    ]);
    /* GetCollisionBoxesEvent inside func_191504_a. Two null-bridge contracts
     * (the integrated-server worker never installs world events, so
     * forgejsWorldBridge() is null there and `bridge?.hook()` yields
     * undefined):
     *  - the section-entry early-out must return 1 when the list is NOT
     *    empty — gatherCollisionBoxes answers isEmpty, so the guard reads
     *    `if (!$empty)` (the original `if ($empty)` claimed "collides"
     *    whenever the list was empty — inverted);
     *  - case 13 is the per-block emptiness check feeding `if (!$flag5)
     *    return 1`. With a null bridge the optional chain left $tmp
     *    undefined, which read as "not empty" and made
     *    collidesWithAnyBlock() return true for EVERY call. Only the server
     *    realm runs Entity.pushOutOfBlocks, so that turned into an
     *    every-tick ±(0.1..0.3) motion nudge plus noClip per item — the
     *    perpetual item-glitch energy source. Fall back to the vanilla
     *    isEmpty when the bridge is absent. */
    patch('nmw_World_func_191504_a', [
        ['            $blockpos$pooledmutableblockpos = nmum_BlockPos__init_();',
         '            $blockpos$pooledmutableblockpos = nmum_BlockPos__init_();\n            if ($p_191504_3_) {\n                var $empty = ' + bridge + '?.gatherCollisionBoxes($this, $p_191504_1_, $p_191504_2_, $p_191504_4_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($empty === undefined) $empty = ju_AbstractCollection_isEmpty($p_191504_4_);\n                if (!$empty) return 1;\n            }', 3],
        ['        case 13:\n            $tmp = ju_AbstractCollection_isEmpty($p_191504_4_);',
         '        case 13:\n            $tmp = ' + bridge + '?.gatherCollisionBoxes($this, $p_191504_1_, $p_191504_2_, $p_191504_4_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) $tmp = ju_AbstractCollection_isEmpty($p_191504_4_);']
    ]);
    /* The integrated server runs these same World methods inside a worker,
     * where there is no window and the worker's own forgejsClient has no event
     * hooks — resolving the bridge through window-or-self keeps the server on
     * the vanilla path instead of throwing ReferenceError out of World. */
    if (changed && text.indexOf('function forgejsWorldBridge()') < 0) {
        text = 'function forgejsWorldBridge() {\n'
             + '  try {\n'
             + '    var scope = typeof window !== \'undefined\' ? window : (typeof self !== \'undefined\' ? self : null);\n'
             + '    var client = scope && scope.forgejsClient;\n'
             + '    return (client && client.__forgejsWorldEvents === 1) ? client : null;\n'
             + '  } catch (error) {\n'
             + '    return null;\n'
             + '  }\n'
             + '}\n' + text;
    }
    /* batch17: the tick hooks (removeErroring flags, visibility distance)
     * must answer inside the integrated-server worker too, where the
     * bridge has no world-events install — gate on the hook set
     * singleplayer() lays on both realms' forgejsClient instead. */
    if (changed && text.indexOf('function forgejsTickBridge()') < 0) {
        text = 'function forgejsTickBridge() {\n'
             + '  try {\n'
             + '    var scope = typeof window !== \'undefined\' ? window : (typeof self !== \'undefined\' ? self : null);\n'
             + '    var client = scope && scope.forgejsClient;\n'
             + '    return (client && client.__forgejsTickHooks === 1) ? client : null;\n'
             + '  } catch (error) {\n'
             + '    return null;\n'
             + '  }\n'
             + '}\n' + text;
    }
    /* batch16: fresh World fns the payload never carried (tree-shaken
     * callers) plus the BlockSnapshot factory setBlockState's capture
     * branch builds — prepended like the world bridge so the
     * integrated-server worker sees them too. */
    if (changed && text.indexOf('function nmw_World_markAndNotifyBlock(') < 0) {
        var injAnchor = '    function nmw_World_setBlockState0(';
        var injAt = text.indexOf(injAnchor);
        if (injAt >= 0)
            text = text.slice(0, injAt) + '    function nmw_World_markAndNotifyBlock($this, $pos, $chunk, $iblockstate, $newState, $flags) {\n        var $block, var$7, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$7 = $thread.pop();$block = $thread.pop();$flags = $thread.pop();$newState = $thread.pop();$iblockstate = $thread.pop();$chunk = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $block = $newState.$block;\n            b: {\n                if ($flags & 2) {\n                    if (!$this.$isRemote)\n                        break b;\n                    if (!($flags & 4))\n                        break b;\n                }\n                var$7 = $this.$isRemote;\n                if (!var$7 && $flags & 1) {\n                    $chunk = $iblockstate.$block;\n                    $flags = 1;\n                    $ptr = 9;\n                    continue main;\n                }\n                if (!var$7 && !($flags & 16)) {\n                    $ptr = 12;\n                    continue main;\n                }\n                return;\n            }\n            $ptr = 8;\n        case 8:\n            if ($chunk === null) {\n                $ptr = 11;\n                continue main;\n            }\n            $tmp = nmwc_Chunk_isPopulated($chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            if (var$7) {\n                $ptr = 11;\n                continue main;\n            }\n            var$7 = $this.$isRemote;\n            if (!var$7 && $flags & 1) {\n                $chunk = $iblockstate.$block;\n                $flags = 1;\n                $ptr = 9;\n                continue main;\n            }\n            if (!var$7 && !($flags & 16)) {\n                $ptr = 12;\n                continue main;\n            }\n            return;\n        case 9:\n            nmw_World_notifyNeighborsRespectDebug($this, $pos, $chunk, $flags);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 10;\n        case 10:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_hasComparatorInputOverride($newState);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flags = $tmp;\n            if (!$flags)\n                return;\n            $ptr = 13;\n            continue main;\n        case 11:\n            nmw_World_notifyBlockUpdate($this, $pos, $iblockstate, $newState, $flags);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $this.$isRemote;\n            if (!var$7 && $flags & 1) {\n                $chunk = $iblockstate.$block;\n                $flags = 1;\n                $ptr = 9;\n                continue main;\n            }\n            if (!var$7 && !($flags & 16)) {\n                $ptr = 12;\n                continue main;\n            }\n            return;\n        case 12:\n            nmw_World_func_190522_c($this, $pos, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;\n        case 13:\n            nmw_World_updateComparatorOutputLevel($this, $pos, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $chunk, $iblockstate, $newState, $flags, $block, var$7, $ptr);\n    }\n    function nmw_World_func_175666_e($this, $pos, $block) {\n        var $i, $size, $facings, $enumfacing, $blockpos1, $iblockstate1, $b1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$b1 = $thread.pop();$iblockstate1 = $thread.pop();$blockpos1 = $thread.pop();$enumfacing = $thread.pop();$facings = $thread.pop();$size = $thread.pop();$i = $thread.pop();$block = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            nmu_EnumFacing$Plane_$callClinit();\n            $facings = nmu_EnumFacing$Plane_HORIZONTAL.$facingsArray.data;\n            $size = $facings.length;\n            $i = 0;\n            $ptr = 1;\n        case 1:\n            if ($i >= $size)\n                return;\n            $enumfacing = $facings[$i];\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_BlockPos_offset($pos, $enumfacing);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos1 = $tmp;\n            $ptr = 3;\n        case 3:\n            $tmp = nmw_World_getBlockState($this, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate1 = $tmp;\n            $b1 = $iblockstate1.$block;\n            $tmp = $b1.$onNeighborChange($this, $blockpos1, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 4;\n        case 4:\n            if (typeof $b1.$isNormalCube === \'function\') {\n                $tmp = $b1.$isNormalCube($iblockstate1, $this, $blockpos1);\n            } else {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isNormalCube($iblockstate1);\n            }\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $i = $i + 1 | 0;\n                $ptr = 1;\n                continue main;\n            }\n            $ptr = 5;\n        case 5:\n            $tmp = nmum_BlockPos_offset($blockpos1, $enumfacing);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos1 = $tmp;\n            $ptr = 6;\n        case 6:\n            $tmp = nmw_World_getBlockState($this, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate1 = $tmp;\n            $b1 = $iblockstate1.$block;\n            $tmp = $b1.$getWeakChanges($this, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $i = $i + 1 | 0;\n                $ptr = 1;\n                continue main;\n            }\n            $tmp = $b1.$onNeighborChange($this, $blockpos1, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $i + 1 | 0;\n            $ptr = 1;\n            continue main;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $block, $i, $size, $facings, $enumfacing, $blockpos1, $iblockstate1, $b1, $ptr);\n    }\n    function forgejsMakeBlockSnapshot($world, $pos, $state, $flag) {\n        /* Shape mirrors tools/forgejs/forge/world-host-adapters.js BlockSnapshot.\n         * nbt stays null until ITileEntity.serializeNBT exists payload-side (cat3);\n         * restore()/restoreToLocation() land with the PlaceEvent consumer. */\n        return { world: $world, pos: $pos, state: $state, flag: $flag, nbt: null,\n            dimId: ($world.$provider && $world.$provider.$dimension != null) ? $world.$provider.$dimension : 0,\n            $javaClass: \'net.minecraftforge.common.util.BlockSnapshot\',\n            getWorld: function () { return this.world; },\n            getPos: function () { return this.pos; },\n            getFlag: function () { return this.flag; },\n            setFlag: function (f) { this.flag = f; },\n            getNbt: function () { return this.nbt; },\n            getDimId: function () { return this.dimId; },\n            getReplacedBlock: function () { return this.state; },\n            setReplacedBlock: function (s) { this.state = s; } };\n    }\n' + text.slice(injAt);
    }
    /* batch18: Forge-added Block.isLadder — the default answers false and
     * the ladder block answers true; World.__init__ binds both onto the
     * prototypes, and ForgeHooks.isLivingOnLadder / canCreatureSpawn read
     * them through payload method dispatch. */
    if (changed && text.indexOf('function nmb_Block_isLadder(') < 0) {
        var b18Anchor = '    function nmw_World_setBlockState0(';
        var b18At = text.indexOf(b18Anchor);
        if (b18At >= 0)
            text = text.slice(0, b18At)
                 + '    function nmb_Block_isLadder($this, $state, $world, $pos, $entity) {\n        return 0;\n    }\n'
                 + '    function nmb_BlockLadder_isLadder($this, $state, $world, $pos, $entity) {\n        return 1;\n    }\n'
                 + text.slice(b18At);
    }
    /* batch19: getExpDrop overrides — Block default0, ores re-derive the
     * vanilla xp roll from a World rand (or a fresh one off-world), and the
     * BreakEvent constructor path reaches them through the prototype regs. */
    if (changed && text.indexOf('function nmb_Block_getExpDrop(') < 0) {
        var b19Anchor = '    function nmw_World_setBlockState0(';
        var b19At = text.indexOf(b19Anchor);
        if (b19At >= 0)
            text = text.slice(0, b19At)
                 + '    function nmb_Block_getExpDrop($this, $state, $world0, $pos, $fortune) {\n        return 0;\n    }' +
                 '    function nmb_BlockOre_getExpDrop($this, $state, $world0, $pos, $fortune) {\n        var $rand, $item1, $item2, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$item2 = $thread.pop();$item1 = $thread.pop();$rand = $thread.pop();$fortune = $thread.pop();$pos = $thread.pop();$world0 = $thread.pop();$state = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            if ($world0 instanceof nmw_World) {\n                $rand = $world0.$rand;\n                $ptr = 1;\n                continue main;\n            }\n            $tmp = nle_EaglercraftRandom__init_0();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $ptr = 1;\n            continue main;\n        case 1:\n            $tmp = nmb_BlockOre_getItemDropped($this, $state, $rand, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $item1 = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmi_Item_getItemFromBlock($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $item2 = $tmp;\n            if ($item1 === $item2)\n                return 0;\n            if ($this === nmi_Blocks_COAL_ORE) {\n                $ptr = 3;\n                continue main;\n            }\n            if ($this === nmi_Blocks_DIAMOND_ORE) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($this === nmi_Blocks_EMERALD_ORE) {\n                $ptr = 5;\n                continue main;\n            }\n            if ($this === nmi_Blocks_LAPIS_ORE) {\n                $ptr = 6;\n                continue main;\n            }\n            if ($this === nmi_Blocks_QUARTZ_ORE) {\n                $ptr = 7;\n                continue main;\n            }\n            return 0;\n        case 3:\n            $tmp = nmum_MathHelper_getInt($rand, 0, 2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        case 4:\n        case 5:\n            $tmp = nmum_MathHelper_getInt($rand, 3, 7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        case 6:\n        case 7:\n            $tmp = nmum_MathHelper_getInt($rand, 2, 5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $state, $world0, $pos, $fortune, $rand, $item1, $item2, $ptr);\n    }' +
                 '    function nmb_BlockRedstoneOre_getExpDrop($this, $state, $world0, $pos, $fortune) {\n        var $rand, $item1, $item2, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$item2 = $thread.pop();$item1 = $thread.pop();$rand = $thread.pop();$fortune = $thread.pop();$pos = $thread.pop();$world0 = $thread.pop();$state = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            if ($world0 instanceof nmw_World) {\n                $rand = $world0.$rand;\n                $ptr = 1;\n                continue main;\n            }\n            $tmp = nle_EaglercraftRandom__init_0();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $ptr = 1;\n            continue main;\n        case 1:\n            $tmp = nmb_BlockRedstoneOre_getItemDropped($this, $state, $rand, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $item1 = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmi_Item_getItemFromBlock($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $item2 = $tmp;\n            if ($item1 === $item2)\n                return 0;\n            $ptr = 3;\n        case 3:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, 5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp + 1 | 0;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $state, $world0, $pos, $fortune, $rand, $item1, $item2, $ptr);\n    }' +
                 '    function nmb_BlockMobSpawner_getExpDrop($this, $state, $world0, $pos, $fortune) {\n        var $rand, $i, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$i = $thread.pop();$rand = $thread.pop();$fortune = $thread.pop();$pos = $thread.pop();$world0 = $thread.pop();$state = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            if ($world0 instanceof nmw_World) {\n                $rand = $world0.$rand;\n                $ptr = 1;\n                continue main;\n            }\n            $tmp = nle_EaglercraftRandom__init_0();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $ptr = 1;\n            continue main;\n        case 1:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, 15);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = 15 + $tmp | 0;\n            $ptr = 2;\n        case 2:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, 15);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $i + $tmp | 0;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $state, $world0, $pos, $fortune, $rand, $i, $ptr);\n    }'
                 + text.slice(b19At);
    }
    /* TimeTracker wraps exactly the two ticks Forge wraps: the entity update and
     * the tile-entity update. Each hook pair straddles the tick with the
     * suspension guard in between, so a resume re-enters the case and trackStart
     * overwrites the pending sample instead of double-counting. */
    patch('nmw_World_updateEntities', [
        ['                    nmw_World_updateEntity($this, $entity2);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    break a;',
         '                    ' + bridge + "?.trackTick('ENTITY_UPDATE', 'start', $entity2);\n                    nmw_World_updateEntity($this, $entity2);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    " + bridge + "?.trackTick('ENTITY_UPDATE', 'end', $entity2);\n                    break a;"],
        ['                    $tileentity1.$update();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    break a;',
         '                    ' + bridge + "?.trackTick('TILE_ENTITY_UPDATE', 'start', $tileentity1);\n                    $tileentity1.$update();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    " + bridge + "?.trackTick('TILE_ENTITY_UPDATE', 'end', $tileentity1);\n                    break a;"]
    ]);
    /* World.java: Forge's behavioral fixes — MC-103516 in
     * checkNoEntityCollision, the client TE extra-tick gate and the set/remove
     * desync in updateEntities, setWorld-early plus deferred adds in the
     * tile-entity lifecycle, the immutable-pos copy in setTileEntity, and the
     * neighbor notify removeTileEntity ends with. */
    patch('nmw_World_updateEntities', [
        ['        case 39:\n            $tmp = nmw_World_isBlockLoaded($this, $blockpos);',
         '        case 39:\n            $tmp = nmw_World_isBlockLoaded0($this, $blockpos, 0);'],
        ['        case 45:\n            $tileentity1.$removeTileEntity($chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 23;\n            continue main;',
         '        case 45:\n            $tmp = nmwc_Chunk_getTileEntity($tileentity1, $chunk, nmwc_Chunk$EnumCreateEntityType_CHECK);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === $tileentity) {\n                $tileentity1.$removeTileEntity($chunk);\n            }\n            $ptr = 23;\n            continue main;']
    ]);
    patch('nmw_World_addTileEntity', [[
        'function nmw_World_addTileEntity($this, $tile) {\n        var $flag;\n        $flag = iudfo_ObjectArrayList_add($this.$loadedTileEntityList, $tile);',
        'function nmw_World_addTileEntity($this, $tile) {\n        var $flag;\n        if ($tile.$world1 !== $this)\n            $tile.$world1 = $this;\n        if ($this.$processingLoadedTiles)\n            return iudfo_ObjectArrayList_add($this.$addedTileEntityList, $tile);\n        $flag = iudfo_ObjectArrayList_add($this.$loadedTileEntityList, $tile);'
    ]]);
    patch('nmw_World_addTileEntities', [[
        '        case 2:\n            iudfo_AbstractObjectList_addAll($tileentity2, $tileEntityCollection);',
        '        case 2:\n            $tmp = iudfo_Object2ObjectOpenHashMap$1_iterator($tileEntityCollection);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            $ptr = 12;\n        case 12:\n            $tmp = iudfo_Object2ObjectOpenHashMap$MapIterator_hasNext(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $ptr = 13;\n                continue main;\n            }\n            $tmp = iudfo_Object2ObjectOpenHashMap$ValueIterator_next(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp.$world1 !== $this)\n                $tmp.$world1 = $this;\n            $ptr = 12;\n            continue main;\n        case 13:\n            iudfo_AbstractObjectList_addAll($tileentity2, $tileEntityCollection);'
    ]]);
    patch('nmw_World_setTileEntity', [
        ['var $tileentity2, $iterator1, var$5, var$6, $ptr, $tmp;',
         'var $tileentity2, $iterator1, var$5, var$6, $toInv, $ptr, $tmp;'],
        ['$ptr = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();$iterator1 = $thread.pop();$tileentity2 = $thread.pop();$tileEntityIn = $thread.pop();$pos = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();$toInv = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();$iterator1 = $thread.pop();$tileentity2 = $thread.pop();$tileEntityIn = $thread.pop();$pos = $thread.pop();$this = $thread.pop();'],
        ['$rt_nativeThread().push($this, $pos, $tileEntityIn, $tileentity2, $iterator1, var$5, var$6, $ptr);',
         '$rt_nativeThread().push($this, $pos, $tileEntityIn, $tileentity2, $iterator1, var$5, var$6, $toInv, $ptr);'],
        ['        case 0:\n            if (!nmw_World_isOutsideBuildHeight($this, $pos) &&',
         '        case 0:\n            var $posI = new nmum_BlockPos;\n            nmum_Vec3i__init_($posI, $pos.$x0, $pos.$y0, $pos.$z0);\n            $pos = $posI;\n            if (!nmw_World_isOutsideBuildHeight($this, $pos) &&'],
        ['        case 3:\n            nmt_TileEntity_setPos($tileEntityIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tileentity2 = $this.$addedTileEntityList;',
         '        case 3:\n            nmt_TileEntity_setPos($tileEntityIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tileEntityIn.$world1 !== $this)\n                $tileEntityIn.$world1 = $this;\n            $toInv = [];\n            $tileentity2 = $this.$addedTileEntityList;'],
        ['        case 9:\n            $tileentity2.$invalidate0();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 10;\n        case 10:\n            iudfo_ObjectArrayList$1_remove($iterator1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 5;\n            continue main;',
         '        case 9:\n            iudfo_ObjectArrayList$1_remove($iterator1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 10;\n        case 10:\n            $toInv.push($tileentity2);\n            $ptr = 5;\n            continue main;'],
        ['            $pos = $this.$addedTileEntityList;\n            $ptr = 6;',
         '            $pos = $this.$addedTileEntityList;\n            $ptr = 14;\n        case 14:\n            if ($toInv.length === 0) {\n                $ptr = 6;\n                continue main;\n            }\n            $toInv.pop().$invalidate0();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 14;\n            continue main;'],
        ['        case 2:\n            $tileentity2.$addTileEntity($pos, $tileEntityIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmw_World_addTileEntity($this, $tileEntityIn);\n            return;',
         '        case 2:\n            if ($tileentity2 !== null) {\n                $tileentity2.$addTileEntity($pos, $tileEntityIn);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            nmw_World_addTileEntity($this, $tileEntityIn);\n            return;']
    ]);
    patch('nmw_World_removeTileEntity', [
        ['        case 3:\n            $tileentity2.$removeTileEntity($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 3:\n            $tileentity2.$removeTileEntity($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 15;\n            continue main;'],
        ['        case 8:\n            iudfo_ObjectArrayList_remove($pos, $tileentity2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 8:\n            iudfo_ObjectArrayList_remove($pos, $tileentity2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$rt_isInstance($tileentity2, nmu_ITickable))\n                iudfo_ObjectArrayList_remove($this.$loadedTileEntityList, $tileentity2);\n            $ptr = 15;\n            continue main;\n        case 15:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp.$block;\n            $ptr = 16;\n        case 16:\n            nmw_World_updateComparatorOutputLevel($this, $pos, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    patch('nmw_World_checkNoEntityCollision', [[
        '            var$6 = $tmp;\n            if (var$6)\n                return 0;',
        '            var$6 = $tmp;\n            if (!var$6)\n                return 0;'
    ]]);
    /* Weak-change notifier: Forge replaced updateComparatorOutputLevel's
     * isSameDiode gate with Block.onNeighborChange on every loaded horizontal
     * neighbor and Block.getWeakChanges on the block beyond a normal cube.
     * The defaults and the comparator overrides live in the epilogue. */
    patch('nmw_World_updateComparatorOutputLevel', [
        ['        case 3:\n            $tmp = nmb_BlockRedstoneDiode_isSameDiode(var$10, $iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            if (!var$8) {\n                $ptr = 4;\n                continue main;\n            }\n            $ptr = 5;\n            continue main;',
         '        case 3:\n            if (typeof $iblockstate1.$block.$onNeighborChange === \'function\') {\n                $iblockstate1.$block.$onNeighborChange($this, $blockpos1, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $ptr = 4;\n            } else {\n                $tmp = nmb_BlockRedstoneDiode_isSameDiode(var$10, $iblockstate1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n                if (!var$8) {\n                    $ptr = 4;\n                    continue main;\n                }\n                $ptr = 5;\n                continue main;\n            }'],
        ['        case 7:\n            $tmp = nmb_BlockRedstoneDiode_isSameDiode($iblockstate1, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            if (var$8) {\n                $ptr = 8;\n                continue main;\n            }',
         '        case 7:\n            if (typeof $blockpos1.$block.$getWeakChanges === \'function\') {\n                $tmp = $blockpos1.$block.$getWeakChanges($this, $enumfacing);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n            } else {\n                $tmp = nmb_BlockRedstoneDiode_isSameDiode($iblockstate1, $blockpos1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n            }\n            if (var$8) {\n                $ptr = 8;\n                continue main;\n            }'],
        ['        case 8:\n            nmbs_BlockStateContainer$StateImplementation_neighborChanged($blockpos1, $this, $enumfacing, $blockIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }',
         '        case 8:\n            if (typeof $blockpos1.$block.$onNeighborChange === \'function\') {\n                $blockpos1.$block.$onNeighborChange($this, $enumfacing, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            } else {\n                nmbs_BlockStateContainer$StateImplementation_neighborChanged($blockpos1, $this, $enumfacing, $blockIn, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }']
    ]);
    /* WorldEntitySpawner: spawn-order shuffle and the LivingSpawn events.
     * countEntities(type, true) stays vanilla's Class count — isCreatureType
     * is exactly persistenceRequired plus the same isAssignableFrom, so the
     * swap is equivalent. The biome newInstance API and SpawnPlacementType
     * canSpawnAt restructure are API-only. */
    patch('nmw_WorldEntitySpawner_findChunksForSpawning', [
        ['        case 9:\n            $tmp = ju_HashSet_iterator($blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $lst = $tmp;\n            $ptr = 10;',
         '        case 9:\n            $tmp = cgcc_Lists_newArrayList1($blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $lst = $tmp;\n            ju_Collections_shuffle($lst, $worldServerIn.$rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = ju_AbstractList_iterator($lst);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $lst = $tmp;\n            $ptr = 10;'],
        ['        case 42:\n            $tmp = $entityliving.$getCanSpawnHere();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $n = $tmp;\n            if ($n) {\n                $ptr = 43;\n                continue main;\n            }\n            $j4 = $j4 + $j2 | 0;\n            $i4 = $i4 + 1 | 0;\n            if ($i4 < $l3) {\n                $blockpos = $worldServerIn.$rand;\n                $n = 6;\n                $ptr = 27;\n                continue main;\n            }\n            $k2 = $k2 + 1 | 0;\n            if ($k2 >= 3) {\n                $ptr = 10;\n                continue main;\n            }\n            $biome$spawnlistentry = null;\n            $ientitylivingdata = null;\n            var$16 = jl_Math_random() * 4.0;\n            $ptr = 26;\n            continue main;',
         '        case 42:\n            $tmp = forgejsWorldBridge()?.canEntitySpawn($entityliving, $worldServerIn, var$16, var$39, var$40);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === 1) {\n                $blockpos = new nmum_BlockPos;\n                $ptr = 44;\n                continue main;\n            }\n            if ($tmp === 2) {\n            $j4 = $j4 + $j2 | 0;\n            $i4 = $i4 + 1 | 0;\n            if ($i4 < $l3) {\n                $blockpos = $worldServerIn.$rand;\n                $n = 6;\n                $ptr = 27;\n                continue main;\n            }\n            $k2 = $k2 + 1 | 0;\n            if ($k2 >= 3) {\n                $ptr = 10;\n                continue main;\n            }\n            $biome$spawnlistentry = null;\n            $ientitylivingdata = null;\n            var$16 = jl_Math_random() * 4.0;\n            $ptr = 26;\n            continue main;            }\n            $tmp = $entityliving.$getCanSpawnHere();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $n = $tmp;\n            if ($n) {\n                $ptr = 43;\n                continue main;\n            }\n            $j4 = $j4 + $j2 | 0;\n            $i4 = $i4 + 1 | 0;\n            if ($i4 < $l3) {\n                $blockpos = $worldServerIn.$rand;\n                $n = 6;\n                $ptr = 27;\n                continue main;\n            }\n            $k2 = $k2 + 1 | 0;\n            if ($k2 >= 3) {\n                $ptr = 10;\n                continue main;\n            }\n            $biome$spawnlistentry = null;\n            $ientitylivingdata = null;\n            var$16 = jl_Math_random() * 4.0;\n            $ptr = 26;\n            continue main;'],
        ['        case 45:\n            $tmp = nmw_World_getDifficultyForLocation($worldServerIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            $ptr = 46;',
         '        case 45:\n            $tmp = nmw_World_getDifficultyForLocation($worldServerIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            $ptr = 51;\n            continue main;'],
        ['            $ptr = 10;\n            continue main;\n        default: $rt_invalidPointer();',
         '            $ptr = 10;\n            continue main;\n        case 51:\n            $tmp = forgejsWorldBridge()?.doSpecialSpawn($entityliving, $worldServerIn, var$16, var$39, var$40);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                $ptr = 47;\n                continue main;\n            }\n            $ptr = 46;\n            continue main;\n        default: $rt_invalidPointer();']
    ]);
    patch('nmw_WorldEntitySpawner_performWorldGenSpawning', [[
        '        case 16:\n            nme_Entity_setLocationAndAngles($entityliving, var$27, var$28, var$29, var$13, var$14);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 17;',
        '        case 16:\n            nme_Entity_setLocationAndAngles($entityliving, var$27, var$28, var$29, var$13, var$14);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 25;\n        case 25:\n            $tmp = forgejsWorldBridge()?.canEntitySpawn($entityliving, $worldIn, var$27, var$28, var$29);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === 2) {\n                var$10 = 5;\n                $ptr = 11;\n                continue main;\n            }\n            $ptr = 17;'
    ]]);
    /* WorldEntitySpawner: the ground-block spawn check goes through
     * Block.canCreatureSpawn (Forge's hook) instead of the bare
     * isFullyOpaque test; the placement type is stashed in $block before
     * case 3 clobbers the parameter. */
    patch('nmw_WorldEntitySpawner_canCreatureTypeSpawnAtLocation', [
        ['            if ($spawnPlacementTypeIn === nme_EntityLiving$SpawnPlacementType_IN_WATER) {\n                $ptr = 5;\n                continue main;\n            }\n            $blockpos = nmum_BlockPos_down($pos);',
         '            if ($spawnPlacementTypeIn === nme_EntityLiving$SpawnPlacementType_IN_WATER) {\n                $ptr = 5;\n                continue main;\n            }\n            $block = $spawnPlacementTypeIn;\n            $blockpos = nmum_BlockPos_down($pos);'],
        ['        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($spawnPlacementTypeIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;',
         '        case 4:\n            if (typeof $spawnPlacementTypeIn.$block.$canCreatureSpawn !== \'function\') {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($spawnPlacementTypeIn);\n            } else {\n                $tmp = $spawnPlacementTypeIn.$block.$canCreatureSpawn($spawnPlacementTypeIn, $worldIn, $blockpos, $block);\n            }\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;']
    ]);
    /* Explosion: Forge posts Detonate with the gathered entity list so mods
     * can strip blast victims before the damage loop; radius and the
     * affected-blocks view ride the explosion object itself. */
    patch('nmw_Explosion_doExplosionA', [[
        '        case 8:\n            $tmp = nmw_World_getEntitiesWithinAABBExcludingEntity($set, $entity, $entityplayer);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $list = $tmp;\n            $vec3d = nmum_Vec3d__init_($this.$explosionX, $this.$explosionY, $this.$explosionZ);',
        '        case 8:\n            $tmp = nmw_World_getEntitiesWithinAABBExcludingEntity($set, $entity, $entityplayer);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $list = $tmp;\n            $tmp = forgejsWorldBridge()?.onExplosionDetonate($set, $this, $list);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $vec3d = nmum_Vec3d__init_($this.$explosionX, $this.$explosionY, $this.$explosionZ);'
    ]]);
    /* WorldServer: the two spawn-list entry points route through Forge's
     * PotentialSpawns event, createSpawnPosition honors the cancellable
     * CreateSpawnPosition event, scheduleBlockUpdate refuses null blocks,
     * and the ice/snow roll only runs when the neighborhood is loaded. */
    patch('nmw_WorldServer_getSpawnListEntryForTypeAt', [[
        '        case 2:\n            $tmp = nmwg_ChunkProviderServer_getPossibleCreatures($list, $creatureType, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $list = $tmp;\n            if ($list === null)\n                return null;',
        '        case 2:\n            $tmp = nmwg_ChunkProviderServer_getPossibleCreatures($list, $creatureType, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $list = $tmp;\n            $tmp = forgejsWorldBridge()?.getPotentialSpawns($this, $creatureType, $pos, $list);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined)\n                $list = $tmp;\n            if ($list === null)\n                return null;'
    ]]);
    patch('nmw_WorldServer_canCreatureTypeSpawnHere', [[
        '        case 2:\n            $tmp = nmwg_ChunkProviderServer_getPossibleCreatures($list, $creatureType, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $list = $tmp;\n            if ($list === null)\n                return 0;',
        '        case 2:\n            $tmp = nmwg_ChunkProviderServer_getPossibleCreatures($list, $creatureType, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $list = $tmp;\n            $tmp = forgejsWorldBridge()?.getPotentialSpawns($this, $creatureType, $pos, $list);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined)\n                $list = $tmp;\n            if ($list === null)\n                return 0;'
    ]]);
    patch('nmw_WorldServer_createSpawnPosition', [[
        '                if ($list !== nmw_WorldType_DEBUG_WORLD) {\n                    $this.$findingSpawnPoint = 1;',
        '                if ($list !== nmw_WorldType_DEBUG_WORLD) {\n                    $tmp = forgejsWorldBridge()?.onCreateWorldSpawn($this, $settings);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    if ($tmp)\n                        return;\n                    $this.$findingSpawnPoint = 1;'
    ]]);
    patch('nmw_WorldServer_scheduleBlockUpdate', [[
        '        case 0:\n            $nextticklistentry = nmw_NextTickListEntry__init_0($pos, $blockIn);',
        '        case 0:\n            if ($blockIn === null)\n                return;\n            $nextticklistentry = nmw_NextTickListEntry__init_0($pos, $blockIn);'
    ]]);
    patch('nmw_WorldServer_updateBlocks', [[
        '            $blockpos1 = $tmp;\n            $blockpos2 = nmum_BlockPos_down($blockpos1);\n            $ptr = 12;',
        '            $blockpos1 = $tmp;\n            $blockpos2 = nmum_BlockPos_down($blockpos1);\n            $ptr = 40;\n        case 40:\n            $tmp = nmw_World_isAreaLoaded0($this, $blockpos2, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $n = $n + 1 | 0;\n                if ($n >= $o)\n                    return;\n                $ptr = 5;\n                continue main;\n            }\n            $ptr = 12;'
    ]]);
    /* ChunkCache: reads never mutate the world (CHECK instead of
     * IMMEDIATE tile-entity creation) and every chunk-array index is
     * bounds- and null-checked, returning null / plains instead of
     * throwing outside the cached region. */
    patch('nmw_ChunkCache_getTileEntity', [[
        '        case 0:\n            nmwc_Chunk$EnumCreateEntityType_$callClinit();\n            var$2 = nmwc_Chunk$EnumCreateEntityType_IMMEDIATE;',
        '        case 0:\n            nmwc_Chunk$EnumCreateEntityType_$callClinit();\n            var$2 = nmwc_Chunk$EnumCreateEntityType_CHECK;'
    ]]);
    patch('nmw_ChunkCache_getTileEntity0', [[
        '        case 0:\n            $i = ($p_190300_1_.$x0 >> 4) - $this.$chunkX1 | 0;\n            $j = ($p_190300_1_.$z0 >> 4) - $this.$chunkZ1 | 0;\n            var$5 = $this.$chunkArray.data[$i].data[$j];',
        '        case 0:\n            $i = ($p_190300_1_.$x0 >> 4) - $this.$chunkX1 | 0;\n            $j = ($p_190300_1_.$z0 >> 4) - $this.$chunkZ1 | 0;\n            if ($i < 0 || $i >= $this.$chunkArray.data.length || $j < 0 || $j >= $this.$chunkArray.data[$i].data.length || $this.$chunkArray.data[$i].data[$j] === null)\n                return null;\n            var$5 = $this.$chunkArray.data[$i].data[$j];'
    ]]);
    patch('nmw_ChunkCache_getBiome', [[
        '        case 0:\n            $i = ($pos.$x0 >> 4) - $this.$chunkX1 | 0;\n            $j = ($pos.$z0 >> 4) - $this.$chunkZ1 | 0;\n            var$4 = $this.$chunkArray.data[$i].data[$j];\n            var$5 = nmw_World_getBiomeProvider($this.$worldObj19);',
        '        case 0:\n            $i = ($pos.$x0 >> 4) - $this.$chunkX1 | 0;\n            $j = ($pos.$z0 >> 4) - $this.$chunkZ1 | 0;\n            if ($i < 0 || $i >= $this.$chunkArray.data.length || $j < 0 || $j >= $this.$chunkArray.data[$i].data.length || $this.$chunkArray.data[$i].data[$j] === null)\n                return nmi_Biomes_PLAINS;\n            var$4 = $this.$chunkArray.data[$i].data[$j];\n            var$5 = nmw_World_getBiomeProvider($this.$worldObj19);'
    ]]);
    /* WorldServerMulti: keep a reference to the overworld-border
     * listener this world registers, and unlink it when the world is
     * saved at shutdown so the derived world can be collected. */
    patch('nless_EaglerMinecraftServer_startServer', [[
        '            var$4 = new nmw_WorldServerMulti$1;\n            var$4.$this$025 = var$11;\n            nmwb_WorldBorder_addListener(var$3, var$4);',
        '            var$4 = new nmw_WorldServerMulti$1;\n            var$4.$this$025 = var$11;\n            nmwb_WorldBorder_addListener(var$3, var$4);\n            var$11.$borderListener = var$4;'
    ]]);
    patch('nmw_WorldServerMulti_saveLevel', [[
        'function nmw_WorldServerMulti_saveLevel($this) {}',
        'function nmw_WorldServerMulti_saveLevel($this) {\n        var $border, $listeners, $arr, $k;\n        if ($this.$borderListener !== null && $this.$borderListener !== undefined && $this.$delegate !== null) {\n            $border = $this.$delegate.$worldBorder;\n            if ($border !== null) {\n                $listeners = $border.$listeners1;\n                $arr = $listeners.$array1.data;\n                for ($k = 0; $k < $listeners.$size0; $k++) {\n                    if ($arr[$k] === $this.$borderListener) {\n                        ju_ArrayList_remove($listeners, $k);\n                        break;\n                    }\n                }\n            }\n        }\n        $this.$borderListener = null;\n    }'
    ]]);
    /* TerrainGen.decorate gates: the decorator's dispatch chain is gated
     * at every copy (one path executes per chunk; the genDecorations
     * window's allow-cache dedupes per kind), and biome-subclass features
     * are gated at their entry so a canceled event also skips the random
     * draws Forge skips. Jungle's nextInt(0) height crash is clamped. */
    patch('nmwb_BiomeDecorator_genDecorations', [
        ['if ($i < $this.$sandPerChunk2) {',
         'if ($i < $this.$sandPerChunk2 && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'SAND\') !== false) {', 3],
        ['if ($i1 < $this.$clayPerChunk) {',
         'if ($i1 < $this.$clayPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'CLAY\') !== false) {', 4],
        ['if ($j1 < $this.$sandPerChunk) {',
         'if ($j1 < $this.$sandPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'SAND_PASS2\') !== false) {', 5],
        ['if ($j2 < $k1) {',
         'if ($j2 < $k1 && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'TREE\') !== false) {', 7],
        ['if ($k2 < $this.$bigMushroomsPerChunk) {',
         'if ($k2 < $this.$bigMushroomsPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'BIG_SHROOM\') !== false) {', 8],
        ['if ($l2 < $this.$flowersPerChunk) {',
         'if ($l2 < $this.$flowersPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'FLOWERS\') !== false) {', 11],
        ['if ($i3 < $this.$grassPerChunk) {',
         'if ($i3 < $this.$grassPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'GRASS\') !== false) {', 13],
        ['if ($j3 < $this.$deadBushPerChunk) {',
         'if ($j3 < $this.$deadBushPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'DEAD_BUSH\') !== false) {', 15],
        ['if ($k3 < $this.$waterlilyPerChunk) {',
         'if ($k3 < $this.$waterlilyPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'LILYPAD\') !== false) {', 17],
        ['if ($l3 >= $this.$mushroomsPerChunk) {',
         'if ($l3 >= $this.$mushroomsPerChunk || forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'SHROOM\') === false) {', 20],
        ['if ($k4 < $this.$reedsPerChunk) {',
         'if ($k4 < $this.$reedsPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'REED\') !== false) {', 6],
        ['if ($j5 < $this.$cactiPerChunk) {',
         'if ($j5 < $this.$cactiPerChunk && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'CACTUS\') !== false) {', 6],
        ['if (!$k7) {\n                $k7 = 16;\n                $ptr = 84;',
         'if (!$k7 && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'PUMPKIN\') !== false) {\n                $k7 = 16;\n                $ptr = 84;', 2],
        ['if ($k5 < 50) {',
         'if ($k5 < 50 && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'LAKE_WATER\') !== false) {', 8],
        ['if ($l5 < 20) {',
         'if ($l5 < 20 && forgejsWorldBridge()?.canDecorate($worldIn, $random, $this.$chunkPos, \'LAKE_LAVA\') !== false) {', 6]
    ]);
    patch('nmwb_BiomeSavanna_decorate', [
        ['$i = 0;\n            if ($i >= 7) {\n                $ptr = 2;',
         '$i = 0;\n            if ($i >= 7 || forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'GRASS\') === false) {\n                $ptr = 2;', 2]
    ]);
    patch('nmwb_BiomeSnow_decorate', [
        ['if ($this.$superIcy) {',
         'if ($this.$superIcy && forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'ICE\') !== false) {', 2]
    ]);
    patch('nmwb_BiomeJungle_decorate', [
        ['$k = $worldgenvines.$y0 * 2 | 0;\n            $ptr = 5;',
         '$k = $worldgenvines.$y0 * 2 | 0;\n            if ($k < 1) $k = 1;\n            $ptr = 5;', 2],
        ['$k = $tmp;\n            nmwgf_WorldGenerator__init_(new nmwgf_WorldGenMelon);',
         '$k = $tmp;\n            if (forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'PUMPKIN\') === false) {\n                nmwgf_WorldGenerator__init_(new nmwgf_WorldGenVines);\n                $j1 = 0;\n                if ($j1 >= 50 || forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'GRASS\') === false)\n                    return;\n                $j = 16;\n                $ptr = 14;\n                continue main;\n            }\n            nmwgf_WorldGenerator__init_(new nmwgf_WorldGenMelon);', 2],
        ['nmwgf_WorldGenerator__init_(new nmwgf_WorldGenVines);\n            $j1 = 0;\n            if ($j1 >= 50)\n                return;',
         'nmwgf_WorldGenerator__init_(new nmwgf_WorldGenVines);\n            $j1 = 0;\n            if ($j1 >= 50 || forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'GRASS\') === false)\n                return;', 5]
    ]);
    patch('nmwb_BiomeDesert_decorate', [
        ['$i = 16;\n            $ptr = 4;',
         'if (forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'DESERT_WELL\') === false) {\n                $i = 64;\n                $ptr = 3;\n                continue main;\n            }\n            $i = 16;\n            $ptr = 4;', 2],
        ['if ($i)\n                return;',
         'if ($i || forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'FOSSIL\') === false)\n                return;', 2]
    ]);
    patch('nmwb_BiomeSwamp_decorate', [
        ['if (var$4)\n                return;',
         'if (var$4 || forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'FOSSIL\') === false)\n                return;', 2]
    ]);
    patch('nmwb_BiomeTaiga_decorate', [
        ['$i = 3;\n            $ptr = 1;',
         'if (forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'ROCK\') === false) {\n                $ptr = 2;\n                continue main;\n            }\n            $i = 3;\n            $ptr = 1;', 2],
        ['$i1 = 0;\n            if ($i1 >= 7) {\n                $ptr = 7;',
         '$i1 = 0;\n            if ($i1 >= 7 || forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'FLOWERS\') === false) {\n                $ptr = 7;', 2]
    ]);
    patch('nmwb_BiomePlains_decorate', [
        ['$i = 0;\n                if ($i < 7) {\n                    $j = 16;',
         '$i = 0;\n                if ($i < 7 && forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'GRASS\') !== false) {\n                    $j = 16;', 2],
        ['$i1 = 0;\n                if ($i1 < 10) {\n                    $i = 16;',
         '$i1 = 0;\n                if ($i1 < 10 && forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'FLOWERS\') !== false) {\n                    $i = 16;', 3]
    ]);
    patch('nmwb_BiomeForest_decorate', [
        ['case 1:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, $i);',
         'case 1:\n            if (forgejsWorldBridge()?.canDecorate($worldIn, $rand, $pos, \'FLOWERS\') === false) {\n                $ptr = 4;\n                continue main;\n            }\n            $tmp = nle_EaglercraftRandom_nextInt($rand, $i);', 2]
    ]);
    patch('nmwb_BiomeForest_addMushrooms', [
        ['$worldgenbigmushroom = nmwgf_WorldGenBigMushroom__init_2();\n            $ptr = 7;\n            continue main;',
         'if (forgejsWorldBridge()?.canDecorate($p_185379_1_, $p_185379_2_, $p_185379_3_, \'BIG_SHROOM\') === false) {\n                $ptr = 5;\n                continue main;\n            }\n            $worldgenbigmushroom = nmwgf_WorldGenBigMushroom__init_2();\n            $ptr = 7;\n            continue main;', 2],
        ['case 5:\n            $tmp = $this.$genBigTreeChance($p_185379_2_);',
         'case 5:\n            if (forgejsWorldBridge()?.canDecorate($p_185379_1_, $p_185379_2_, $p_185379_3_, \'TREE\') === false) {\n                $j = $j + 1 | 0;\n                while (true) {\n                    if ($j < 4) {\n                        $k = (($i * 4 | 0) + 1 | 0) + 8 | 0;\n                        var$7 = 3;\n                        $ptr = 1;\n                        continue main;\n                    }\n                    $i = $i + 1 | 0;\n                    if ($i >= 4)\n                        break;\n                    $j = 0;\n                }\n                return;\n            }\n            $tmp = $this.$genBigTreeChance($p_185379_2_);', 2]
    ]);


/* ================ world7: BiomeEvent color + flower system ================ */
    /* Biome flowers (Forge Biome.addFlower / addDefaultFlowers / plantFlower):
     * the Biome ctor now seeds the default weighted list (subclass overrides
     * dispatch virtually), getSpawnableList grows the modSpawnableLists map
     * for the CreatureType not covered by the four vanilla lists, and
     * Get{Grass,Foliage,Water}Color result events wrap every color return
     * (base Biome + Mesa/Swamp overrides). BlockGrass' bonemeal flower path
     * collapses to the biome-level weighted pick + canBlockStay + place. */
    patch('nmwb_Biome__init_', [
        ['        case 16:\n            ju_ArrayList_add($properties, var$2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 16:\n            ju_ArrayList_add($properties, var$2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $this.$modSpawnableLists = ju_HashMap__init_();\n            if (typeof $this.$addDefaultFlowers === \'function\')\n                $this.$addDefaultFlowers();\n            return;', 2]
    ]);
    patch('nmwb_Biome_getSpawnableList', [
        ['                default:\n                    return ju_Collections_EMPTY_LIST;',
         '                default:\n                    if ($this.$modSpawnableLists === undefined || $this.$modSpawnableLists === null)\n                        $this.$modSpawnableLists = ju_HashMap__init_();\n                    if (!ju_HashMap_containsKey($this.$modSpawnableLists, $creatureType))\n                        ju_HashMap_put($this.$modSpawnableLists, $creatureType, ju_ArrayList__init_());\n                    return ju_HashMap_get($this.$modSpawnableLists, $creatureType);', 2]
    ]);
    patch('nmwb_Biome_getGrassColorAtPos', [
        ['            var$4 = $tmp;\n            return nmw_ColorizerGrass_getGrassColor($d0, var$4);',
         '            var$4 = $tmp;\n            var$2 = nmw_ColorizerGrass_getGrassColor($d0, var$4);\n            return forgejsWorldBridge()?.biomeColor($this, \'Grass\', var$2) ?? var$2;', 2]
    ]);
    patch('nmwb_Biome_getFoliageColorAtPos', [
        ['            return nmw_ColorizerFoliage_foliageBuffer.data[var$8 << 8 | var$7];',
         '            var$2 = nmw_ColorizerFoliage_foliageBuffer.data[var$8 << 8 | var$7];\n            return forgejsWorldBridge()?.biomeColor($this, \'Foliage\', var$2) ?? var$2;', 2]
    ]);
    patch('nmwb_Biome_getWaterColor', [
        ['            return $this.$waterColor;',
         '            return forgejsWorldBridge()?.biomeColor($this, \'Water\', $this.$waterColor) ?? $this.$waterColor;', 2]
    ]);
    patch('nmwb_BiomeMesa_getFoliageColorAtPos', [
        ['            return 10387789;',
         '            return forgejsWorldBridge()?.biomeColor($this, \'Foliage\', 10387789) ?? 10387789;', 2]
    ]);
    patch('nmwb_BiomeMesa_getGrassColorAtPos', [
        ['            return 9470285;',
         '            return forgejsWorldBridge()?.biomeColor($this, \'Grass\', 9470285) ?? 9470285;', 2]
    ]);
    patch('nmwb_BiomeSwamp_getGrassColorAtPos', [
        ['            return nmwg_NoiseGeneratorPerlin_getValue(nmwb_Biome_GRASS_COLOR_NOISE, $pos.$x0 * 0.0225, $pos.$z0 * 0.0225) >= (-0.1) ? 6975545 : 5011004;',
         '            $tmp = nmwg_NoiseGeneratorPerlin_getValue(nmwb_Biome_GRASS_COLOR_NOISE, $pos.$x0 * 0.0225, $pos.$z0 * 0.0225) >= (-0.1) ? 6975545 : 5011004;\n            return forgejsWorldBridge()?.biomeColor($this, \'Grass\', $tmp) ?? $tmp;', 2]
    ]);
    patch('nmwb_BiomeSwamp_getFoliageColorAtPos', [
        ['            return 6975545;',
         '            return forgejsWorldBridge()?.biomeColor($this, \'Foliage\', 6975545) ?? 6975545;', 2]
    ]);
    patch('nmwb_BiomeForest__init_', [
        ['                    $this.$theBiomeDecorator.$treesPerChunk = (-999);\n                return;',
         '                    $this.$theBiomeDecorator.$treesPerChunk = (-999);\n                if ($this.$type8 === nmwb_BiomeForest$Type_FLOWER)\n                    if (typeof $this.$initFlowerForestFlowers === \'function\')\n                        $this.$initFlowerForestFlowers();\n                return;', 3]
    ]);
    patch('nmb_BlockGrass_grow', [
        ['        case 14:\n            $tmp = nmw_World_getBiome($worldIn, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 15;\n        case 15:\n            $tmp = $pos.$pickRandomFlower($rand, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockflower$enumflowertype = $tmp;\n            $blockflower = nmb_BlockFlower$EnumFlowerColor_getBlock($blockflower$enumflowertype.$blockType0);\n            $state = $blockflower.$defaultBlockState;\n            $ptr = 16;\n        case 16:\n            $tmp = nmb_BlockFlower_getTypeProperty($blockflower);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 17;\n        case 17:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_withProperty($state, $pos, $blockflower$enumflowertype);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $ptr = 18;\n        case 18:\n            $tmp = nmb_BlockBush_canBlockStay($blockflower, $worldIn, var$8, $iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$9 = $tmp;\n            if (var$9) {\n                var$9 = 3;\n                $ptr = 20;\n                continue main;\n            }\n            $i = $i + 1 | 0;\n            if ($i >= 128)\n                return;\n            $j = 0;\n            var$8 = $blockpos;\n            if ($j >= ($i / 16 | 0)) {\n                $ptr = 6;\n                continue main;\n            }\n            var$9 = 3;\n            $ptr = 1;\n            continue main;\n',
         '        case 14:\n            $tmp = nmw_World_getBiome($worldIn, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            if (typeof $pos.$plantFlower !== \'function\') {\n                $ptr = 15;\n                continue main;\n            }\n            $pos.$plantFlower($worldIn, $rand, var$8);\n            $i = $i + 1 | 0;\n            if ($i >= 128)\n                return;\n            $j = 0;\n            var$8 = $blockpos;\n            if ($j >= ($i / 16 | 0)) {\n                $ptr = 6;\n                continue main;\n            }\n            var$9 = 3;\n            $ptr = 1;\n            continue main;\n        case 15:\n            $tmp = $pos.$pickRandomFlower($rand, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockflower$enumflowertype = $tmp;\n            $blockflower = nmb_BlockFlower$EnumFlowerColor_getBlock($blockflower$enumflowertype.$blockType0);\n            $state = $blockflower.$defaultBlockState;\n            $ptr = 16;\n        case 16:\n            $tmp = nmb_BlockFlower_getTypeProperty($blockflower);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 17;\n        case 17:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_withProperty($state, $pos, $blockflower$enumflowertype);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $ptr = 18;\n        case 18:\n            $tmp = nmb_BlockBush_canBlockStay($blockflower, $worldIn, var$8, $iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$9 = $tmp;\n            if (var$9) {\n                var$9 = 3;\n                $ptr = 20;\n                continue main;\n            }\n            $i = $i + 1 | 0;\n            if ($i >= 128)\n                return;\n            $j = 0;\n            var$8 = $blockpos;\n            if ($j >= ($i / 16 | 0)) {\n                $ptr = 6;\n                continue main;\n            }\n            var$9 = 3;\n            $ptr = 1;\n            continue main;\n        ', 2]
    ]);

/* ================ world7: BiomeHills ore pass + InitBiomeGens ================ */
    /* BiomeHills decorate gains Forge's ORE_GEN Pre/Post around the local
     * emerald + silverfish pass: the emerald loop becomes one gated
     * TerrainGen.generateOre(EMERALD) with isReplaceableOreGen + flags 16|2,
     * and each silverfish iteration gates on SILVERFISH with Forge's own
     * (j1,k1,l1) gate position. BiomeProvider posts InitBiomeGens after the
     * GenLayer array is built so world types can swap generators. */
    patch('nmwb_BiomeHills_decorate', [
        ['            nmwb_Biome_decorate($this, $worldIn, $rand, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = 3;',
         '            nmwb_Biome_decorate($this, $worldIn, $rand, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsWorldBridge()?.oreGenPhase($worldIn, $rand, $pos, \'Pre\');\n            $j = 3;', 2],
        ['        case 2:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, $j1);',
         '        case 2:\n            if (forgejsWorldBridge()?.canGenerateOre($worldIn, $rand, $pos, {}, \'EMERALD\') === false) {\n                $j1 = 0;\n                $j = 16;\n                $ptr = 8;\n                continue main;\n            }\n            $tmp = nle_EaglercraftRandom_nextInt($rand, $j1);', 2],
        ['            if (var$11.$block === nmi_Blocks_STONE) {',
         '            if ((typeof var$11.$block.$isReplaceableOreGen === \'function\' ? var$11.$block.$isReplaceableOreGen(var$11, $worldIn, $blockpos, nmbsp_BlockMatcher_forBlock(nmi_Blocks_STONE)) : var$11.$block === nmi_Blocks_STONE)) {', 2],
        ['                var$11 = nmi_Blocks_EMERALD_ORE.$defaultBlockState;\n                $j1 = 2;',
         '                var$11 = nmi_Blocks_EMERALD_ORE.$defaultBlockState;\n                $j1 = 18;', 2],
        ['        case 11:\n            nmwgf_WorldGenMinable_generate($blockpos, $worldIn, $rand, var$11);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j1 = $j1 + 1 | 0;',
         '        case 11:\n            if (forgejsWorldBridge()?.canGenerateOre($worldIn, $rand, nmum_BlockPos_add($pos, $j1, $k1, $l1), $blockpos, \'SILVERFISH\') !== false) {\n                nmwgf_WorldGenMinable_generate($blockpos, $worldIn, $rand, var$11);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $j1 = $j1 + 1 | 0;', 2],
        ['            $j1 = $j1 + 1 | 0;\n            if ($j1 >= 7)\n                return;',
         '            $j1 = $j1 + 1 | 0;\n            if ($j1 >= 7) {\n                forgejsWorldBridge()?.oreGenPhase($worldIn, $rand, $pos, \'Post\');\n                return;\n            }', 2]
    ]);
    patch('nmwb_BiomeProvider__init_', [
        ['            var$4 = $tmp;\n            var$4 = var$4.data;',
         '            var$4 = $tmp;\n            var$4 = forgejsWorldBridge()?.initBiomeGens(var$3, var$2, var$4) ?? var$4;\n            var$4 = var$4.data;', 2]
    ]);
/* CHUNK batch: AnvilChunkLoader TE fixes + RegionFile extended save + chunk TE/pos semantics (spec /tmp/wspec2/chunk/) */
patch('nmwc_BlockStateContainer_setBits', ['function nmwc_BlockStateContainer_setBits($this, $bitsIn) {', 'function nmwc_BlockStateContainer_setBits($this, $bitsIn, $forceBits) {', 2]);
patch('nmwc_BlockStateContainer_setBits', ['        case 2:\n            nmb_Block_$callClinit();', '        case 2:\n            var$7 = $bitsIn;\n            nmb_Block_$callClinit();', 2]);
patch('nmwc_BlockStateContainer_setBits', ['            $bitsIn = $tmp;\n            $this.$bits1 = $bitsIn;\n            var$2 = $this.$palette;', '            $bitsIn = $tmp;\n            $this.$bits1 = $bitsIn;\n            if ($forceBits)\n                $this.$bits1 = var$7;\n            var$2 = $this.$palette;', 2]);
patch('nmwc_BlockStateContainer_setBits', ['push($this, $bitsIn, var$2, var$3, var$4, var$5, var$6, var$7, $ptr);', 'push($this, $bitsIn, $forceBits, var$2, var$3, var$4, var$5, var$6, var$7, $ptr);', 2]);
patch('nmwc_BlockStateContainer_setBits', ['$bitsIn = $thread.pop();$this = $thread.pop();', '$forceBits = $thread.pop();$bitsIn = $thread.pop();$this = $thread.pop();', 2]);
patch('nmwc_Chunk_fillChunk', ['nmwc_BlockStateContainer_setBits($tileentity, $j);', 'nmwc_BlockStateContainer_setBits($tileentity, $j, 1);', 2]);
patch('nmwc_Chunk_addEntity', ['            if (!$k)\n                return;', '            if (!$k) {\n                $this.$isModified = 1;\n                return;\n            }', 2]);
patch('nmwc_Chunk_removeEntityAtIndex', ['            if (!$index)\n                return;', '            if (!$index) {\n                $this.$isModified = 1;\n                return;\n            }', 2]);
patch('nmwc_Chunk_getTileEntity', ['                    $p_177424_2_ = $this.$chunkTileEntityMap;\n                    $ptr = 2;\n                    continue main;', '                    $ptr = 2;\n                    continue main;', 2]);
patch('nmwc_Chunk_getTileEntity', ['        case 2:\n            iudfo_Object2ObjectOpenHashMap_remove($p_177424_2_, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return null;', '        case 2:\n            iudfo_Object2ObjectOpenHashMap_remove($this.$chunkTileEntityMap, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tileentity = $this.$chunkTileEntityMap;\n            $ptr = 1;\n            continue main;', 2]);
patch('nmwc_Chunk_getTileEntity', ['            ju_AbstractList_add($p_177424_2_, $pos);', '            ju_AbstractList_add($p_177424_2_, nmum_BlockPos__init_0($pos.$x0, $pos.$y0, $pos.$z0));', 2]);
patch('nmwc_Chunk_onChunkLoad', ['            $axisDir.$loadEntities(var$2);', '            $axisDir.$loadEntities(cgcc_ImmutableList_copyOf0(var$2));', 2]);
patch('nmwc_Chunk_getBiome', ['                $biome = nmi_Biomes_PLAINS;\n                $ptr = 1;\n                continue main;', '                $biome = nmi_Biomes_PLAINS;\n                if ($this.$worldObj2.$isRemote) {\n                    $ptr = 2;\n                    continue main;\n                }\n                $ptr = 1;\n                continue main;', 2]);
patch('nmwc_Chunk_setBlockState', ['        case 7:\n            $block1.$breakBlock($tileentity1, $pos, $iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 5;\n            continue main;\n        case 8:', '        case 7:\n            $block1.$breakBlock($tileentity1, $pos, $iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 19;\n            continue main;\n        case 19:\n            nmwc_Chunk$EnumCreateEntityType_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = $this.$getTileEntity1($pos, nmwc_Chunk$EnumCreateEntityType_CHECK);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tileentity = $tmp;\n            if ($tileentity !== null && $iblockstate.$block !== $state.$block) {\n                nmw_World_removeTileEntity($this.$worldObj2, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $ptr = 5;\n            continue main;\n        case 8:', 2]);
patch('nmwcs_AnvilChunkLoader_checkedReadChunkFromNBT', ['        case 11:\n            nmn_NBTTagCompound_setInteger($nbttagcompound, $compound, $z);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 12;', '        case 11:\n            nmn_NBTTagCompound_setInteger($nbttagcompound, $compound, $z);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 13;\n            continue main;\n        case 13:\n            $tmp = nmn_NBTTagCompound_getTagList($nbttagcompound, \'TileEntities\', 10);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $compound = $tmp;\n            if ($compound === null) {\n                $ptr = 12;\n                continue main;\n            }\n            var$9 = 0;\n            $ptr = 14;\n            continue main;\n        case 14:\n            $tmp = nmn_NBTTagList_tagCount($compound);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$9 >= $tmp) {\n                $ptr = 12;\n                continue main;\n            }\n            $ptr = 15;\n            continue main;\n        case 15:\n            $tmp = nmn_NBTTagList_getCompoundTagAt($compound, var$9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            $ptr = 16;\n            continue main;\n        case 16:\n            $tmp = nmn_NBTTagCompound_getInteger(var$7, \'x\');\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$6 = $x * 16 + ($tmp - $chunk.$xPosition * 16) | 0;\n            $ptr = 17;\n            continue main;\n        case 17:\n            nmn_NBTTagCompound_setInteger(var$7, \'x\', var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 18;\n            continue main;\n        case 18:\n            $tmp = nmn_NBTTagCompound_getInteger(var$7, \'z\');\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$6 = $z * 16 + ($tmp - $chunk.$zPosition * 16) | 0;\n            $ptr = 19;\n            continue main;\n        case 19:\n            nmn_NBTTagCompound_setInteger(var$7, \'z\', var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$9 = var$9 + 1 | 0;\n            $ptr = 14;\n            continue main;\n        case 12:', 2]);
patch('nmwcs_AnvilChunkLoader_writeChunkToNBT', ['        case 36:\n            $tmp = $entity.$writeToNBTOptional($nbttagcompound2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$6 = $tmp;', '        case 36:\n            try {\n                $tmp = $entity.$writeToNBTOptional($nbttagcompound2);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$6 = $tmp;\n            } catch (e) {\n                global.console.error(\'[forgejs] entity NBT write failed\', e);\n                var$6 = 0;\n            }', 2]);
patch('nmwcs_AnvilChunkLoader_writeChunkToNBT', ['        case 32:\n            $tmp = $tileentity.$writeToNBT($entity);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $nbttagcompound3 = $tmp;\n            $ptr = 33;\n        case 33:\n            nmn_NBTTagList_appendTag($nbttaglist2, $nbttagcompound3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (iudfo_Object2ObjectOpenHashMap$MapIterator_hasNext($nbttagcompound2)) {\n                $ptr = 30;\n                continue main;\n            }\n            $entity = $rt_s(3663);\n            $ptr = 28;\n            continue main;', '        case 32:\n            try {\n                $tmp = $tileentity.$writeToNBT($entity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $nbttagcompound3 = $tmp;\n                nmn_NBTTagList_appendTag($nbttaglist2, $nbttagcompound3);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            } catch (e) {\n                global.console.error(\'[forgejs] tile entity NBT write failed\', e);\n            }\n            if (iudfo_Object2ObjectOpenHashMap$MapIterator_hasNext($nbttagcompound2)) {\n                $ptr = 30;\n                continue main;\n            }\n            $entity = $rt_s(3663);\n            $ptr = 28;\n            continue main;', 2]);
patch('nmwcs_RegionFile_setupRegionFile', ['                    $k = $tmp;\n                    $this.$offsets.data[$j1] = $k;\n                    if ($k) {\n                        $i1 = $k >> 8;\n                        $j = $k & 255;\n                        $k1 = $i1 + $j | 0;', '                    $k = $tmp;\n                    $this.$offsets.data[$j1] = $k;\n                    if ($k) {\n                        $i1 = $k >> 8;\n                        $j = $k & 255;\n                        if ($j === 255) {\n                            nlesse_RandomAccessMemoryFile_seek($this.$dataFile, $i1 * 4096 | 0);\n                            $tmp = nlesse_RandomAccessMemoryFile_readInt($this.$dataFile);\n                            if ($rt_suspending()) {\n                                break main;\n                            }\n                            $j = ($tmp + 4) / 4096 + 1 | 0;\n                            nlesse_RandomAccessMemoryFile_seek($this.$dataFile, $j1 * 4 + 4 | 0);\n                        }\n                        $k1 = $i1 + $j | 0;', 2]);
patch('nmwcs_RegionFile_getChunkDataInputStream', ['                        $j = $i >> 8;\n                        $k = $i & 255;\n                        $x = $j + $k | 0;', '                        $j = $i >> 8;\n                        $k = $i & 255;\n                        if ($k === 255) {\n                            nlesse_RandomAccessMemoryFile_seek($this.$dataFile, $j * 4096 | 0);\n                            $tmp = nlesse_RandomAccessMemoryFile_readInt($this.$dataFile);\n                            if ($rt_suspending()) {\n                                break main;\n                            }\n                            $k = ($tmp + 4) / 4096 + 1 | 0;\n                        }\n                        $x = $j + $k | 0;', 2]);
patch('nmwcs_RegionFile_write', ['                            $i = nmwcs_RegionFile_getOffset($this, $x, $z);\n                            $j = $i >> 8;\n                            $k = $i & 255;\n                            $l = (($length + 5 | 0) / 4096 | 0) + 1 | 0;\n                            if ($l < 256)\n                                break b;', '                            $i = nmwcs_RegionFile_getOffset($this, $x, $z);\n                            $j = $i >> 8;\n                            $k = $i & 255;\n                            if ($k === 255) {\n                                nlesse_RandomAccessMemoryFile_seek($this.$dataFile, $j * 4096 | 0);\n                                $tmp = nlesse_RandomAccessMemoryFile_readInt($this.$dataFile);\n                                if ($rt_suspending()) {\n                                    break main;\n                                }\n                                $k = ($tmp + 4) / 4096 + 1 | 0;\n                            }\n                            $l = (($length + 5 | 0) / 4096 | 0) + 1 | 0;\n                            break b;', 2]);
patch('nmwcs_RegionFile_write', ['nmwcs_RegionFile_setOffset($this, $x, $z, $l1 << 8 | $l);', 'nmwcs_RegionFile_setOffset($this, $x, $z, $l1 << 8 | ($l > 255 ? 255 : $l));', 5]);
patch('nmwcs_RegionFile_write', ['nmwcs_RegionFile_setOffset($this, $x, $z, $k << 8 | $l);', 'nmwcs_RegionFile_setOffset($this, $x, $z, $k << 8 | ($l > 255 ? 255 : $l));', 3]);

/* CHUNK batch2: fillChunk TE cache-prime loop (spec h22) + shouldRefresh-default TE invalidation (spec h23) */
patch('nmwc_Chunk_fillChunk', ['        case 0:\n            $flag = $this.$worldObj2.$provider.$field_191067_f;', '        case 0:\n            $extendedblockstorage = iudfo_Object2ObjectOpenHashMap_values($this.$chunkTileEntityMap);\n            $tileentity = iudfo_Object2ObjectOpenHashMap$1_iterator($extendedblockstorage);\n            if ($rt_suspending()) {\n                break main;\n            }\n            while (iudfo_Object2ObjectOpenHashMap$MapIterator_hasNext($tileentity)) {\n                $tmp = iudfo_Object2ObjectOpenHashMap$ValueIterator_next($tileentity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $flag = $tmp;\n                try {\n                    $flag.$updateContainingBlockInfo();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    $flag.$getBlockMetadata();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    $flag.$getBlockType();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                } catch (e) {\n                }\n            }\n            $flag = $this.$worldObj2.$provider.$field_191067_f;', 2]);;
patch('nmwc_Chunk_fillChunk', ['        case 13:\n            $tileentity.$updateContainingBlockInfo();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!iudfo_Object2ObjectOpenHashMap$MapIterator_hasNext($buf))\n                return;', '        case 13:\n            $tileentity.$updateContainingBlockInfo();\n            if ($rt_suspending()) {\n                break main;\n            }\n            try {\n                $tmp = $tileentity.$getBlockType();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$10 = $tmp;\n                $tmp = $tileentity.$getBlockMetadata();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$10 = var$10.$getStateFromMeta($tmp);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = $tileentity.$getPos();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$11 = $tmp;\n                $tmp = nmwc_Chunk_getBlockState($this, var$11);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$11 = $tmp;\n                if (var$10 === undefined || var$11 === undefined || var$10.$block !== var$11.$block) {\n                    $tileentity.$invalidate();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                }\n            } catch (e) {\n                try {\n                    $tileentity.$invalidate();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                } catch (e2) {\n                }\n            }\n            if (!iudfo_Object2ObjectOpenHashMap$MapIterator_hasNext($buf))\n                return;', 2]);;

/* END batch: DragonFightManager scanForLegacyFight NBT persistence (MC-105080); addPlayer/removePlayer deferred (no native caller yet) */
patch('nmwe_DragonFightManager__init_', ['        case 10:\n            $tmp = nmn_NBTTagCompound_getBoolean($compound, $nbttaglist);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $tmp;\n            $this.$previouslyKilled = $i;\n            $nbttaglist = $rt_s(9925);\n            $ptr = 11;', '        case 10:\n            $tmp = nmn_NBTTagCompound_getBoolean($compound, $nbttaglist);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $tmp;\n            $this.$previouslyKilled = $i;\n            $nbttaglist = $rt_str(\'LegacyScanPerformed\');\n            $ptr = 32;\n            continue main;\n        case 32:\n            $tmp = nmn_NBTTagCompound_getBoolean($compound, $nbttaglist);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $this.$scanForLegacyFight = $tmp ? 0 : 1;\n            $nbttaglist = $rt_s(9925);\n            $ptr = 11;\n            continue main;', 2]);
patch('nmw_WorldProviderEnd_onWorldSave', ['        case 4:\n            nmn_NBTTagCompound_setBoolean(var$5, var$3, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$6 = var$2.$exitPortalLocation;', '        case 4:\n            nmn_NBTTagCompound_setBoolean(var$5, var$3, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $rt_str(\'LegacyScanPerformed\');\n            var$7 = var$2.$scanForLegacyFight ? 0 : 1;\n            nmn_NBTTagCompound_setBoolean(var$5, var$3, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$6 = var$2.$exitPortalLocation;', 2]);
/* batch30: raw JS-string NBT key guard - coerce to boxed string before $hashCode0 (fixes deployed $k.$hashCode0 crash) */
patch('iudfo_Object2ObjectOpenHashMap_get', ['        case 1:\n            $tmp = $k.$hashCode0();', '        case 1:\n            if (typeof $k === \'string\') { $k = $rt_str($k); }\n            $tmp = $k.$hashCode0();', 2]);
patch('iudfo_Object2ObjectOpenHashMap_put', ['        case 1:\n            $tmp = $k.$hashCode0();', '        case 1:\n            if (typeof $k === \'string\') { $k = $rt_str($k); }\n            $tmp = $k.$hashCode0();', 2]);
patch('iudfo_Object2ObjectOpenHashMap_remove', ['        case 1:\n            $tmp = $k.$hashCode0();', '        case 1:\n            if (typeof $k === \'string\') { $k = $rt_str($k); }\n            $tmp = $k.$hashCode0();', 2]);
patch('iudfo_Object2ObjectOpenHashMap_containsKey', ['        case 1:\n            $tmp = $k.$hashCode0();', '        case 1:\n            if (typeof $k === \'string\') { $k = $rt_str($k); }\n            $tmp = $k.$hashCode0();', 2]);

/* GEN batch1: ReplaceBiomeBlocks Result guards (Overworld provideChunk seam,
   Hell buildSurfaces, End provideChunk) + InitNoiseField DENY guards (Hell/End
   getHeights) + End chunkX/chunkZ fields (set in provideChunk; JS dynamic props
   make the field-decl hunk a no-op) + Flat BlockFalling.fallInstantly set/reset.
   Equiv-skipped: onChunkPopulate pre/post (hookPopulation), TerrainGen.populate
   guards (populationFeature), InitNoiseGens/getModdedMapGen (nativeNoise/
   nativeMapGenerator), ChunkProviderServer ForgeChunkManager family (API absent). */
patch('nmwg_ChunkGeneratorOverworld_provideChunk', ['            $this.$depthBuffer0 = $abyte;\n            var$8 = 0;\n            while (true) {', '            $this.$depthBuffer0 = $abyte;\n            $tmp = forgejsWorldBridge()?.replaceBiomeBlocks($this, $x, $z, $chunkprimer, $this.$worldObj15);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp === false ? 16 : 0;\n            while (true) {', 2]);
patch('nmwg_ChunkGeneratorHell_buildSurfaces', ['        case 0:\n            $i = $this.$world13.$seaLevel + 1 | 0;', '        case 0:\n            $tmp = forgejsWorldBridge()?.replaceBiomeBlocks($this, $p_185937_1_, $p_185937_2_, $primer, $this.$world13);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === false) {\n                return;\n            }\n            $i = $this.$world13.$seaLevel + 1 | 0;', 2]);
patch('nmwg_ChunkGeneratorHell_getHeights', ['        case 0:\n            if ($p_185938_1_ === null)', '        case 0:\n            $tmp = forgejsWorldBridge()?.initNoiseField($this, $p_185938_1_, $p_185938_2_, $p_185938_3_, $p_185938_4_, $p_185938_5_, $p_185938_6_, $p_185938_7_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== null && $tmp !== undefined) {\n                return $tmp;\n            }\n            if ($p_185938_1_ === null)', 2]);
patch('nmwg_ChunkGeneratorEnd_getHeights', ['        case 0:\n            if ($p_185963_1_ === null)', '        case 0:\n            $tmp = forgejsWorldBridge()?.initNoiseField($this, $p_185963_1_, $p_185963_2_, $p_185963_3_, $p_185963_4_, $p_185963_5_, $p_185963_6_, $p_185963_7_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== null && $tmp !== undefined) {\n                return $tmp;\n            }\n            if ($p_185963_1_ === null)', 2]);
patch('nmwg_ChunkGeneratorEnd_provideChunk', ['        case 0:\n            nle_EaglercraftRandom_setSeed($this.$rand8,', '        case 0:\n            $this.$chunkX = $x; $this.$chunkZ = $z;\n            nle_EaglercraftRandom_setSeed($this.$rand8,', 2]);
patch('nmwg_ChunkGeneratorEnd_provideChunk', ['        case 3:\n            nmwg_ChunkGeneratorEnd_setBlocksInChunk($this, $x, $z, $chunkprimer);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = 0;', '        case 3:\n            nmwg_ChunkGeneratorEnd_setBlocksInChunk($this, $x, $z, $chunkprimer);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.replaceBiomeBlocks($this, $this.$chunkX, $this.$chunkZ, $chunkprimer, $this.$worldObj12);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === false) {\n                if (!$this.$mapFeaturesEnabled1) {\n                    $chunk = new nmwc_Chunk;\n                    var$10 = $this.$worldObj12;\n                    $ptr = 4;\n                    continue main;\n                }\n                $chunk = $this.$endCityGen;\n                var$10 = $this.$worldObj12;\n                $ptr = 5;\n                continue main;\n            }\n            $i = 0;', 2]);
patch('nmwg_ChunkGeneratorFlat_populate', ['        case 0:\n            $i = $x * 16 | 0;\n            $j = $z * 16 | 0;', '        case 0:\n            nmb_BlockFalling_fallInstantly = 1;\n            $i = $x * 16 | 0;\n            $j = $z * 16 | 0;', 2]);
patch('nmwg_ChunkGeneratorFlat_populate', ['        case 12:\n            $biome.$decorate0($chunkpos, $blockpos1, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;', '        case 12:\n            $biome.$decorate0($chunkpos, $blockpos1, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmb_BlockFalling_fallInstantly = 0;\n            return;', 2]);

/* GEN batch2: tree-soil family — canSustainPlant guards + onPlantGrow hooks
   (11 spec hunks: Trees h3, Birch h2, Swamp h2, Savanna h2, Taiga1 h2, Taiga2 h3,
   Canopy h1+h2, HugeTrees h2, BigTree h3+h4). Vanilla GRASS/DIRT/FARMLAND soil reads
   become Forge canSustainPlant (bridge default≡ BlockBush for saplings; mod
   $canSustainPlant hooks answer); setDirtAt calls become Block.onPlantGrow (bridge
   default = grass→dirt like BlockGrass; farmland stays — the real Forge delta).
   Deferred: Shrub h1 air-loop (needs isLeaves bridge), HugeTrees h1 + AbstractTree
   isReplaceable family, remaining isAir/isLeaves state-form hunks (batch3). */
patch('nmwgf_WorldGenTrees_generate', ['        case 2:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            if (!($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_FARMLAND) && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $block = $this.$tempBlockPos;\n                $ptr = 3;\n                continue main;\n            }\n            return 0;\n        case 3:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }', '        case 2:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($block, $worldIn, $this.$tempBlockPos, nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            if ($tmp === undefined)\n                $tmp = !($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_FARMLAND);\n            if ($tmp && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $block = $this.$tempBlockPos;\n                $ptr = 3;\n                continue main;\n            }\n            return 0;\n        case 3:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $block, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 2]);
patch('nmwgf_WorldGenBirchTree_generate', ['        case 3:\n            $tmp = nmw_World_getBlockState($worldIn, $material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $block = $material1.$block;\n            if (!($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_FARMLAND) && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $material1 = nmum_BlockPos_down($position);\n                $ptr = 4;\n                continue main;\n            }\n            return 0;\n        case 4:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $material1);\n            if ($rt_suspending()) {\n                break main;\n            }', '        case 3:\n            $tmp = nmw_World_getBlockState($worldIn, $material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($material1, $worldIn, nmum_BlockPos_down($position), nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $material1.$block;\n            if ($tmp === undefined)\n                $tmp = !($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_FARMLAND);\n            if ($tmp && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $material1 = nmum_BlockPos_down($position);\n                $ptr = 4;\n                continue main;\n            }\n            return 0;\n        case 4:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $material1, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $material1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 2]);
patch('nmwgf_WorldGenSwamp_generate', ['        case 5:\n            $tmp = nmw_World_getBlockState($worldIn, $block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            $block1 = nmbs_BlockStateContainer$StateImplementation_getBlock($block1);\n            if (!($block1 !== nmi_Blocks_GRASS && $block1 !== nmi_Blocks_DIRT) && nmum_Vec3i_getY($position) < ((256 - $i | 0) - 1 | 0)) {\n                $block1 = nmum_BlockPos_down($position);\n                $ptr = 6;\n                continue main;\n            }\n            return 0;\n        case 6:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block1);\n            if ($rt_suspending()) {\n                break main;\n            }', '        case 5:\n            $tmp = nmw_World_getBlockState($worldIn, $block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($block1, $worldIn, nmum_BlockPos_down($position), nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = nmbs_BlockStateContainer$StateImplementation_getBlock($block1);\n            if ($tmp === undefined)\n                $tmp = !($block1 !== nmi_Blocks_GRASS && $block1 !== nmi_Blocks_DIRT);\n            if ($tmp && nmum_Vec3i_getY($position) < ((256 - $i | 0) - 1 | 0)) {\n                $block1 = nmum_BlockPos_down($position);\n                $ptr = 6;\n                continue main;\n            }\n            return 0;\n        case 6:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $block1, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 2]);
patch('nmwgf_WorldGenSavannaTree_generate', ['        case 3:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            if (!($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT) && nmum_Vec3i_getY($position) < ((256 - $i | 0) - 1 | 0)) {\n                $block = nmum_BlockPos_down($position);\n                $ptr = 4;\n                continue main;\n            }\n            return 0;\n        case 4:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }', '        case 3:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($block, $worldIn, nmum_BlockPos_down($position), nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            if ($tmp === undefined)\n                $tmp = !($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT);\n            if ($tmp && nmum_Vec3i_getY($position) < ((256 - $i | 0) - 1 | 0)) {\n                $block = nmum_BlockPos_down($position);\n                $ptr = 4;\n                continue main;\n            }\n            return 0;\n        case 4:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $block, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 2]);
patch('nmwgf_WorldGenTaiga1_generate', ['        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $block = $rand.$block;\n            if (!($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT) && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $rand = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            return 0;\n        case 5:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }', '        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($rand, $worldIn, nmum_BlockPos_down($position), nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $rand.$block;\n            if ($tmp === undefined)\n                $tmp = !($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT);\n            if ($tmp && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $rand = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            return 0;\n        case 5:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $rand, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 2]);
patch('nmwgf_WorldGenTaiga2_generate', ['        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = $block.$block;\n            if (!($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_FARMLAND) && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $block = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            return 0;\n        case 5:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }', '        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($block, $worldIn, nmum_BlockPos_down($position), nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $block.$block;\n            if ($tmp === undefined)\n                $tmp = !($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_FARMLAND);\n            if ($tmp && $position.$y0 < ((256 - $i | 0) - 1 | 0)) {\n                $block = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            return 0;\n        case 5:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $block, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $block);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 2]);
patch('nmwgf_WorldGenCanopyTree_generate', ['        case 3:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            if ($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT)\n                return 0;\n            $ptr = 4;', '        case 3:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($block, $worldIn, $blockpos, nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            if ($tmp === undefined)\n                $tmp = !($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT);\n            if (!$tmp)\n                return 0;\n            $ptr = 4;', 2]);
patch('nmwgf_WorldGenCanopyTree_generate', ['        case 5:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }', '        case 5:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $blockpos, nmum_BlockPos_up($blockpos));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $blockpos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 2]);
patch('nmwgf_WorldGenCanopyTree_generate', ['            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }', '            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $position, nmum_BlockPos_up($blockpos));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $position);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }', 4]);
patch('nmwgf_WorldGenHugeTrees_ensureGrowable', ['            var$13 = $tmp;\n            var$14 = var$13.$block;\n            if (!(var$14 !== nmi_Blocks_GRASS && var$14 !== nmi_Blocks_DIRT) && $treePos.$y0 >= 2) {\n                $ptr = 2;\n                continue main;\n            }\n            return !0 ? 0 : 1;', '            var$13 = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant(var$13, $worldIn, $rand, nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$14 = var$13.$block;\n            if ($tmp === undefined)\n                $tmp = !(var$14 !== nmi_Blocks_GRASS && var$14 !== nmi_Blocks_DIRT);\n            if ($tmp && $treePos.$y0 >= 2) {\n                $ptr = 2;\n                continue main;\n            }\n            return !0 ? 0 : 1;', 2]);
patch('nmwgf_WorldGenHugeTrees_ensureGrowable', ['        case 2:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $treePos = nmum_BlockPos_east($rand);\n            $ptr = 3;\n        case 3:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $treePos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $treePos = nmum_BlockPos_south($rand);\n            $ptr = 4;\n        case 4:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $treePos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = nmum_BlockPos_east(nmum_BlockPos_south($rand));\n            $ptr = 5;\n        case 5:\n            nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return !1 ? 0 : 1;', '        case 2:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, $rand, $treePos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, $rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $ptr = 3;\n        case 3:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, nmum_BlockPos_east($rand), $treePos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, nmum_BlockPos_east($rand));\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $ptr = 4;\n        case 4:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, nmum_BlockPos_south($rand), $treePos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, nmum_BlockPos_south($rand));\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $ptr = 5;\n        case 5:\n            $tmp = forgejsWorldBridge()?.onPlantGrow($worldIn, nmum_BlockPos_east(nmum_BlockPos_south($rand)), $treePos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                nmwgf_WorldGenAbstractTree_setDirtAt($this, $worldIn, nmum_BlockPos_east(nmum_BlockPos_south($rand)));\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            return !1 ? 0 : 1;', 2]);
patch('nmwgf_WorldGenBigTree_generate', ['            $worldIn = $tmp;\n            $rand = $worldIn.$block;\n            if ($rand !== nmi_Blocks_DIRT && $rand !== nmi_Blocks_GRASS && $rand !== nmi_Blocks_FARMLAND) {\n                if (!0)\n                    return 0;\n                $ptr = 4;\n                continue main;\n            }', '            $worldIn = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($worldIn, $this.$world7, $rand, nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $worldIn.$block;\n            if ($tmp === undefined)\n                $tmp = !($rand !== nmi_Blocks_DIRT && $rand !== nmi_Blocks_GRASS && $rand !== nmi_Blocks_FARMLAND);\n            if (!$tmp) {\n                $this.$world7 = null;\n                return 0;\n            }', 2]);
patch('nmwgf_WorldGenBigTree_generate', ['            $worldIn = $this.$foliageCoords;\n            var$4 = 0;\n            var$8 = $worldIn.$size4;\n            if (var$4 >= var$8)\n                return 1;', '            $worldIn = $this.$foliageCoords;\n            var$4 = 0;\n            var$8 = $worldIn.$size4;\n            if (var$4 >= var$8) {\n                $this.$world7 = null;\n                return 1;\n            }', 3]);
patch('nmwgf_WorldGenBigTree_generate', ['            var$4 = var$4 + 1 | 0;\n            if (var$4 >= var$8)\n                return 1;', '            var$4 = var$4 + 1 | 0;\n            if (var$4 >= var$8) {\n                $this.$world7 = null;\n                return 1;\n            }', 3]);

/* GEN batch3: Shrub — state-form isAir/isLeaves air-loop + canSustainPlant
   soil guard + canBeReplacedByLeaves leaf-fill (epilogue gains
   C.canBeReplacedByLeaves; C.isAir/C.isLeaves already ship). */
patch('nmwgf_WorldGenShrub_generate', ['        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($blockpos !== nmbm_Material_AIR) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 <= 0) {\n                $ptr = 5;\n                continue main;\n            }\n            $position = nmum_BlockPos_down($position);\n            $ptr = 6;\n            continue main;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            if ($blockpos === nmbm_Material_LEAVES && $position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 6;\n                continue main;\n            }\n            $ptr = 5;\n        case 5:\n            $tmp = nmw_World_getBlockState($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            $block = $blockpos.$block;\n            if ($block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_GRASS)\n                return 1;\n            $position = nmum_BlockPos_up($position);\n            $blockpos = $this.$woodMetadata;\n            $ptr = 7;\n            continue main;', '        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $blockpos === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 <= 0) {\n                $ptr = 5;\n                continue main;\n            }\n            $position = nmum_BlockPos_down($position);\n            $ptr = 6;\n            continue main;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            $tmp = forgejsWorldBridge()?.isLeaves($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $blockpos === nmbm_Material_LEAVES;\n            if ($tmp && $position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 6;\n                continue main;\n            }\n            $ptr = 5;\n        case 5:\n            $tmp = nmw_World_getBlockState($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            $tmp = forgejsWorldBridge()?.canSustainPlant($blockpos, $worldIn, $position, nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $blockpos.$block;\n            if ($tmp === undefined)\n                $tmp = !($block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_GRASS);\n            if (!$tmp)\n                return 1;\n            $position = nmum_BlockPos_up($position);\n            $blockpos = $this.$woodMetadata;\n            $ptr = 7;\n            continue main;', 2]);
patch('nmwgf_WorldGenShrub_generate', ['        case 8:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 9;\n        case 9:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES) {', '        case 8:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $block = forgejsWorldBridge()?.canBeReplacedByLeaves($material, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 9;\n        case 9:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            if ($block === undefined)\n                $block = !($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES);\n            if (!$block) {', 2]);

/* GEN batch3b: ground/liquid air checks — World.isAirBlock -> Block.isAir
   (World.java hunk: the linchpin GlowStone/HellLava route through),
   GlowStone1/2 + HellLava call-site swaps, Liquids + DeadBush/TallGrass
   state-form isAir/isLeaves guards. Bush h1 EQUIV-skipped (255 ==
   getHeight()-1, getHeight1 returns constant 256). */
patch('nmw_World_isAirBlock', ['function nmw_World_isAirBlock($this, $pos) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 3;\n        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $pos !== nmbm_Material_AIR ? 0 : 1;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $ptr);\n    }', 'function nmw_World_isAirBlock($this, $pos) {\n        var $ptr, $tmp, $air;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$air = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $air = forgejsWorldBridge()?.isAir($tmp, $this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 3;\n        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($air === undefined)\n                $air = $pos !== nmbm_Material_AIR ? 0 : 1;\n            return $air ? 1 : 0;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $air, $ptr);\n    }', 2]);
patch('nmwgf_WorldGenGlowStone1_generate', ['        case 9:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = $tmp;\n            $ptr = 10;\n        case 10:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($enumfacing);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = $tmp;\n            $ptr = 11;\n        case 11:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($enumfacing === nmbm_Material_AIR) {\n                $j = 0;\n                $ptr = 12;\n                continue main;\n            }\n            $i = $i + 1 | 0;\n            if ($i >= 1500)\n                return 1;\n            $j = 8;\n            $ptr = 4;\n            continue main;', '        case 9:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                $j = 0;\n                $ptr = 12;\n                continue main;\n            }\n            $i = $i + 1 | 0;\n            if ($i >= 1500)\n                return 1;\n            $j = 8;\n            $ptr = 4;\n            continue main;', 2]);
patch('nmwgf_WorldGenGlowStone2_generate', ['        case 9:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = $tmp;\n            $ptr = 10;\n        case 10:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($enumfacing);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = $tmp;\n            $ptr = 11;\n        case 11:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($enumfacing === nmbm_Material_AIR) {\n                $j = 0;\n                $ptr = 12;\n                continue main;\n            }\n            $i = $i + 1 | 0;\n            if ($i >= 1500)\n                return 1;\n            $j = 8;\n            $ptr = 4;\n            continue main;', '        case 9:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                $j = 0;\n                $ptr = 12;\n                continue main;\n            }\n            $i = $i + 1 | 0;\n            if ($i >= 1500)\n                return 1;\n            $j = 8;\n            $ptr = 4;\n            continue main;', 2]);
patch('nmwgf_WorldGenHellLava_generate', ['        case 4:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($iblockstate !== nmbm_Material_AIR) {\n                $ptr = 6;\n                continue main;\n            }', '        case 4:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_isAirBlock($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $ptr = 6;\n                continue main;\n            }', 2]);
patch('nmwgf_WorldGenLiquids_generate', ['        case 5:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($iblockstate1 !== nmbm_Material_AIR && $iblockstate.$block !== nmi_Blocks_STONE)\n                return 0;', '        case 5:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $iblockstate1 === nmbm_Material_AIR;\n            if ((!$tmp) && $iblockstate.$block !== nmi_Blocks_STONE)\n                return 0;', 2]);
patch('nmwgf_WorldGenDeadBush_generate', ['        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($blockpos !== nmbm_Material_AIR) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            $i = 0;\n            if ($i >= 4)\n                return 1;\n            var$7 = 8;\n            $ptr = 6;\n            continue main;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            if ($blockpos === nmbm_Material_LEAVES && $position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }', '        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $blockpos === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            $i = 0;\n            if ($i >= 4)\n                return 1;\n            var$7 = 8;\n            $ptr = 6;\n            continue main;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            $tmp = forgejsWorldBridge()?.isLeaves($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $blockpos === nmbm_Material_LEAVES;\n            if ($tmp && $position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }', 2]);
patch('nmwgf_WorldGenTallGrass_generate', ['        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$5 !== nmbm_Material_AIR) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            $i = 0;\n            if ($i >= 128)\n                return 1;\n            var$7 = 8;\n            $ptr = 6;\n            continue main;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            if ($blockpos === nmbm_Material_LEAVES && $position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }', '        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = var$5 === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            $i = 0;\n            if ($i >= 128)\n                return 1;\n            var$7 = 8;\n            $ptr = 6;\n            continue main;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $blockpos = $tmp;\n            $tmp = forgejsWorldBridge()?.isLeaves($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $blockpos === nmbm_Material_LEAVES;\n            if ($tmp && $position.$y0 > 0) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }', 2]);

/* GEN batch3c: ice/bonus-chest/huge-mushroom — IceSpike x3 state-form isAir
   guards, BonusChest air-loop (isAir/isLeaves) + 5 isSideSolid swaps
   (isFullyOpaque fallback, per Block-patch pattern), BigMushroom isAir+isLeaves
   chain + canBeReplacedByLeaves stem/cap (func_185913_b == isFullBlock). */
patch('nmwgf_WorldGenIceSpike_generate', ['        case 12:\n            $tmp = nmw_World_getBlockState($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $block = $iblockstate.$block;\n            $ptr = 13;\n        case 13:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $position = $tmp;\n            $ptr = 14;\n        case 14:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($position !== nmbm_Material_AIR && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_SNOW && $block !== nmi_Blocks_ICE) {', '        case 12:\n            $tmp = nmw_World_getBlockState($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = forgejsWorldBridge()?.isAir($tmp, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $block = $iblockstate.$block;\n            $ptr = 13;\n        case 13:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $position = $tmp;\n            $ptr = 14;\n        case 14:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($block1 === undefined)\n                $block1 = $position === nmbm_Material_AIR;\n            if ((!$block1) && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_SNOW && $block !== nmi_Blocks_ICE) {', 2]);
patch('nmwgf_WorldGenIceSpike_generate', ['        case 22:\n            $tmp = nmw_World_getBlockState($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $position = $tmp;\n            $iblockstate = $position.$block;\n            $ptr = 23;\n        case 23:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $position = $tmp;\n            if ($position !== nmbm_Material_AIR && $iblockstate !== nmi_Blocks_DIRT && $iblockstate !== nmi_Blocks_SNOW && $iblockstate !== nmi_Blocks_ICE) {', '        case 22:\n            $tmp = nmw_World_getBlockState($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = forgejsWorldBridge()?.isAir($tmp, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $position = $tmp;\n            $iblockstate = $position.$block;\n            $ptr = 23;\n        case 23:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $position = $tmp;\n            if ($block1 === undefined)\n                $block1 = $position === nmbm_Material_AIR;\n            if ((!$block1) && $iblockstate !== nmi_Blocks_DIRT && $iblockstate !== nmi_Blocks_SNOW && $iblockstate !== nmi_Blocks_ICE) {', 2]);
patch('nmwgf_WorldGenIceSpike_generate', ['        case 17:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($position !== nmbm_Material_AIR && $block1 !== nmi_Blocks_DIRT && $block1 !== nmi_Blocks_SNOW && $block1 !== nmi_Blocks_ICE && $block1 !== nmi_Blocks_PACKED_ICE) {', '        case 17:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate1, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $position === nmbm_Material_AIR;\n            if ((!$tmp) && $block1 !== nmi_Blocks_DIRT && $block1 !== nmi_Blocks_SNOW && $block1 !== nmi_Blocks_ICE && $block1 !== nmi_Blocks_PACKED_ICE) {', 2]);
patch('nmwgf_WorldGeneratorBonusChest_generate', ['        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($blockpos !== nmbm_Material_AIR) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 > 1) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            if ($position.$y0 < 1)\n                return 0;\n            $position = nmum_BlockPos_up($position);\n            $i = 0;\n            if ($i >= 4)\n                return 0;\n            var$7 = 4;\n            $ptr = 6;\n            continue main;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            if ($iblockstate === nmbm_Material_LEAVES && $position.$y0 > 1) {', '        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $blockpos === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($position.$y0 > 1) {\n                $position = nmum_BlockPos_down($position);\n                $ptr = 5;\n                continue main;\n            }\n            if ($position.$y0 < 1)\n                return 0;\n            $position = nmum_BlockPos_up($position);\n            $i = 0;\n            if ($i >= 4)\n                return 0;\n            var$7 = 4;\n            $ptr = 6;\n            continue main;\n        case 4:\n            $blockpos = forgejsWorldBridge()?.isLeaves($iblockstate, $worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            if ($blockpos === undefined)\n                $blockpos = $iblockstate === nmbm_Material_LEAVES;\n            if ($blockpos && $position.$y0 > 1) {', 2]);
patch('nmwgf_WorldGeneratorBonusChest_generate', ['        case 14:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;', '        case 14:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isSideSolid($iblockstate, $worldIn, nmum_BlockPos_down($blockpos), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($iblockstate);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            var$7 = $tmp;', 2]);
patch('nmwgf_WorldGeneratorBonusChest_generate', ['        case 21:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;', '        case 21:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isSideSolid($rand, $worldIn, nmum_BlockPos_down($blockpos2), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            var$7 = $tmp;', 2]);
patch('nmwgf_WorldGeneratorBonusChest_generate', ['        case 24:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;', '        case 24:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isSideSolid($rand, $worldIn, nmum_BlockPos_down($blockpos1), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            var$7 = $tmp;', 2]);
patch('nmwgf_WorldGeneratorBonusChest_generate', ['        case 28:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;', '        case 28:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isSideSolid($rand, $worldIn, nmum_BlockPos_down($blockpos3), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            var$7 = $tmp;', 2]);
patch('nmwgf_WorldGeneratorBonusChest_generate', ['        case 31:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;', '        case 31:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isSideSolid($rand, $worldIn, nmum_BlockPos_down($blockpos4), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            var$7 = $tmp;', 2]);
patch('nmwgf_WorldGenBigMushroom_generate', ['        case 12:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES)\n                $flag = 0;', '        case 12:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($rand, $worldIn, $this.$tempBlockPos9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($rand, $worldIn, $this.$tempBlockPos9);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n                if (!$tmp)\n                    $flag = 0;\n            }', 2]);
patch('nmwgf_WorldGenBigMushroom_generate', ['        case 5:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if (!$flag) {\n                $material = $this.$tempBlockPos9;', '        case 5:\n            $tmp = forgejsWorldBridge()?.canBeReplacedByLeaves($iblockstate, $worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($iblockstate);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $flag = $tmp;\n            } else {\n                $flag = !$tmp;\n            }\n            if (!$flag) {\n                $material = $this.$tempBlockPos9;', 2]);
patch('nmwgf_WorldGenBigMushroom_generate', ['        case 14:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if (!$flag) {\n                $rand = $this.$tempBlockPos9;', '        case 14:\n            $tmp = forgejsWorldBridge()?.canBeReplacedByLeaves($rand, $worldIn, $this.$tempBlockPos9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $flag = $tmp;\n            } else {\n                $flag = !$tmp;\n            }\n            if (!$flag) {\n                $rand = $this.$tempBlockPos9;', 2]);

/* GEN batch3d: isReplaceable family — AbstractTree.isReplaceable
   (isAir || isLeaves || isWood || canGrowInto) via epilogue bridge at the
   7 spec call sites; bridge answers the first three terms, null verdict
   falls through to the original canGrowInto (the fourth OR term). */
patch('nmwgf_WorldGenBirchTree_generate', ['        case 16:\n            $tmp = nmw_World_getBlockState($worldIn, $material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $material1 = $material1.$block;\n            $ptr = 17;\n        case 17:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i2 = $tmp;\n            if (!$i2)\n                $flag = 0;\n', '        case 16:\n            $tmp = nmw_World_getBlockState($worldIn, $material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isReplaceable($tmp, $worldIn, $material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $material1 = $material1.$block;\n            $ptr = 17;\n        case 17:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $material1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $i2 = $tmp;\n            } else {\n                $i2 = $rep;\n            }\n            if (!$i2)\n                $flag = 0;\n', 2]);
patch('nmwgf_WorldGenTrees_generate', ['        case 21:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            $ptr = 22;\n        case 22:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i3 = $tmp;\n            if (!$i3)\n                $flag = 0;\n', '        case 21:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isReplaceable($tmp, $worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            $ptr = 22;\n        case 22:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $block);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $i3 = $tmp;\n            } else {\n                $i3 = $rep;\n            }\n            if (!$i3)\n                $flag = 0;\n', 2]);
patch('nmwgf_WorldGenSavannaTree_generate', ['        case 21:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            $ptr = 22;\n        case 22:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k2 = $tmp;\n            if (!$k2)\n                $flag = 0;\n', '        case 21:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isReplaceable($tmp, $worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = nmbs_BlockStateContainer$StateImplementation_getBlock($block);\n            $ptr = 22;\n        case 22:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $block);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $k2 = $tmp;\n            } else {\n                $k2 = $rep;\n            }\n            if (!$k2)\n                $flag = 0;\n', 2]);
patch('nmwgf_WorldGenTaiga1_generate', ['        case 15:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $rand = $rand.$block;\n            $ptr = 16;\n        case 16:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i2 = $tmp;\n            if (!$i2)\n                $flag = 0;\n', '        case 15:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isReplaceable($tmp, $worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $rand = $rand.$block;\n            $ptr = 16;\n        case 16:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $i2 = $tmp;\n            } else {\n                $i2 = $rep;\n            }\n            if (!$i2)\n                $flag = 0;\n', 2]);
patch('nmwgf_WorldGenCanopyTree_placeTreeOfHeight', ['        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $pos = $pos.$block;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $height = $tmp;\n            if (!$height)\n                return 0;\n', '        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isReplaceable($tmp, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $pos = $pos.$block;\n            $ptr = 2;\n        case 2:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $height = $tmp;\n            } else {\n                $height = $rep;\n            }\n            if (!$height)\n                return 0;\n', 2]);
patch('nmwgf_WorldGenHugeTrees_ensureGrowable', ['        case 6:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $rand = $rand.$block;\n            $ptr = 7;\n        case 7:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$12 = $tmp;\n            if (!var$12)\n                var$5 = 0;\n', '        case 6:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isReplaceable($tmp, $worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $rand = $rand.$block;\n            $ptr = 7;\n        case 7:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$12 = $tmp;\n            } else {\n                var$12 = $rep;\n            }\n            if (!var$12)\n                var$5 = 0;\n', 2]);
patch('nmwgf_WorldGenBigTree_checkBlockLine', ['        case 3:\n            $tmp = nmw_World_getBlockState(var$9, $posTwo);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $posTwo = $tmp;\n            $posTwo = $posTwo.$block;\n            $ptr = 4;\n        case 4:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $posTwo);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$14 = $tmp;\n            if (!var$14)\n                return $j;\n', '        case 3:\n            $tmp = nmw_World_getBlockState(var$9, $posTwo);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isReplaceable($tmp, var$9, $posTwo);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $posTwo = $tmp;\n            $posTwo = $posTwo.$block;\n            $ptr = 4;\n        case 4:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, $posTwo);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$14 = $tmp;\n            } else {\n                var$14 = $rep;\n            }\n            if (!var$14)\n                return $j;\n', 2]);

    /* GEN batch3e: Birch h3/h4 - leaf & trunk material checks ->
   state-form isAir/isLeaves (spec h3 = isAir||isAir, h4 = isAir||isLeaves);
   bridge-undefined keeps the vanilla material compare (worker). */
patch('nmwgf_WorldGenBirchTree_generate', ['        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 7;\n        case 7:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material1 !== nmbm_Material_AIR && $material1 !== nmbm_Material_LEAVES) {', '        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 7;\n        case 7:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = forgejsWorldBridge()?.isAir($rand, $worldIn, nmum_BlockPos_up0($position, $j2));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material === undefined)\n                $material = $material1 === nmbm_Material_AIR;\n            if (!$material) {\n                $material = forgejsWorldBridge()?.isLeaves($rand, $worldIn, nmum_BlockPos_up0($position, $j2));\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($material === undefined)\n                    $material = $material1 === nmbm_Material_LEAVES;\n            }\n            if (!$material) {', 2],
    ['        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 12;\n        case 12:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES) {', '        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 12;\n        case 12:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($material1, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isAir($material1, $worldIn, $blockpos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2]);
    /* GEN batch3f: Canopy h3 - leaf material check -> state-form
   isAir/isLeaves (spec); bridge-undefined keeps vanilla material compare. */
patch('nmwgf_WorldGenCanopyTree_generate', ['        case 12:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 13;\n        case 13:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES) {', '        case 12:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 13;\n        case 13:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($position, $worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($position, $worldIn, $blockpos1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2]);
    /* GEN batch3g: Taiga1 h3/h4 - leaf isFullBlock -> canBeReplacedByLeaves
   (negation-preserving) and trunk material -> isAir/isLeaves; bridge-gated
   with vanilla fallbacks (worker). */
patch('nmwgf_WorldGenTaiga1_generate', ['        case 12:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j2 = $tmp;\n            if (!$j2) {', '        case 12:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j2 = $tmp;\n            $tmp = forgejsWorldBridge()?.canBeReplacedByLeaves($rand, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined)\n                $j2 = $tmp ? 0 : 1;\n            if (!$j2) {', 2],
    ['        case 7:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 8;\n        case 8:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES) {', '        case 7:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 8;\n        case 8:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($rand, $worldIn, nmum_BlockPos_up0($position, $i3));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($rand, $worldIn, nmum_BlockPos_up0($position, $i3));\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2]);
    /* GEN batch3h: Taiga2 h2/h4/h5 - canopy material -> isAir/isLeaves,
   leaf isFullBlock -> canBeReplacedByLeaves (negation-preserving), trunk
   material -> isAir/isLeaves; bridge-gated with vanilla fallbacks.
   h1 256->getHeight EQUIV per curated skip (payload height constant). */
patch('nmwgf_WorldGenTaiga2_generate', ['        case 8:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $ptr = 9;\n        case 9:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 10;\n        case 10:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material1 !== nmbm_Material_AIR && $material1 !== nmbm_Material_LEAVES) {', '        case 8:\n            $tmp = nmw_World_getBlockState($worldIn, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $ptr = 9;\n        case 9:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 10;\n        case 10:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($rand, $worldIn, nmum_BlockPos_up0($position, $k4));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material1 === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($rand, $worldIn, nmum_BlockPos_up0($position, $k4));\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material1 === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2],
    ['        case 14:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if (!$flag) {', '        case 14:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            $tmp = forgejsWorldBridge()?.canBeReplacedByLeaves($block, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined)\n                $flag = $tmp ? 0 : 1;\n            if (!$flag) {', 2],
    ['        case 18:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 19;\n        case 19:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES)\n                $flag = 0;', '        case 18:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 19;\n        case 19:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($block, $worldIn, nmum_BlockPos_setPos($blockpos$mutableblockpos, $k1, $i1, $l1));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($block, $worldIn, nmum_BlockPos_setPos($blockpos$mutableblockpos, $k1, $i1, $l1));\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n            }\n            if (!$tmp)\n                $flag = 0;', 2]);
    /* GEN batch3i: Trees h4/h5/h6 + h7 - leaf/trunk AIR||LEAVES||VINE ->
   state-form isAir/isLeaves with VINE material term kept (spec), vine
   section LEAVES -> isLeaves and 4x AIR -> nmw_World_isAirBlock
   (batch3b bridge-aware fn), addHangingVine loop -> isAirBlock.
   h1/h2 256->getHeight EQUIV, isReplaceable batch3d, h3 prior. */
patch('nmwgf_WorldGenTrees_generate', ['        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 5;\n        case 5:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 6;\n        case 6:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material1 !== nmbm_Material_AIR && $material1 !== nmbm_Material_LEAVES && $material1 !== nmbm_Material_VINE) {', '        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 5;\n        case 5:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 6;\n        case 6:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($block, $worldIn, nmum_BlockPos_offset0(nmum_BlockPos_setPos1($this.$tempBlockPos, $position), 0, $j3, 0));\n            if ($rt_suspending()) {\n                break main;\n            }            if ($tmp === undefined)\n                $tmp = $material1 === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($block, $worldIn, nmum_BlockPos_offset0(nmum_BlockPos_setPos1($this.$tempBlockPos, $position), 0, $j3, 0));\n                if ($rt_suspending()) {\n                    break main;\n                }                if ($tmp === undefined)\n                    $tmp = $material1 === nmbm_Material_LEAVES;\n            }\n            if (!$tmp)\n                $tmp = $material1 === nmbm_Material_VINE;\n            if (!$tmp) {', 2],
    ['        case 10:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 11;\n        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 12;\n        case 12:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES && $material !== nmbm_Material_VINE) {', '        case 10:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 11;\n        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 12;\n        case 12:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($block, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($block, $worldIn, $blockpos);\n                if ($rt_suspending()) {\n                    break main;\n                }                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n            }\n            if (!$tmp)\n                $tmp = $material === nmbm_Material_VINE;\n            if (!$tmp) {', 2],
    ['        case 29:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 30;\n        case 30:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($block === nmbm_Material_LEAVES) {', '        case 29:\n            $tmp = forgejsWorldBridge()?.isLeaves($block, $worldIn, nmum_BlockPos_setPos($this.$tempBlockPos, $l4, $k3, $i5));\n            if ($rt_suspending()) {\n                break main;\n            }            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n                if ($rt_suspending()) {\n                    break main;\n                }                $block = $tmp;\n                nmbm_Material_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }                $tmp = $block === nmbm_Material_LEAVES;\n            }\n            $ptr = 30;\n        case 30:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {', 2]);
patch('nmwgf_WorldGenTrees_addHangingVine', ['        case 2:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 3;\n        case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 4;\n        case 4:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pos === nmbm_Material_AIR && $i > 0) {', '        case 2:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 3;\n        case 3:\n            $ptr = 4;\n        case 4:\n            if ($pos && $i > 0) {', 2]);
    /* GEN batch3j: Savanna h3/h4/h5 - canopy+trunk material checks and
   placeLeafAt -> state-form isAir/isLeaves; bridge-gated with vanilla
   material fallbacks (worker). h1 isReplaceable batch3d, h2 prior. */
patch('nmwgf_WorldGenSavannaTree_generate', ['        case 7:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 8;\n        case 8:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 9;\n        case 9:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES) {', '        case 7:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 8;\n        case 8:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 9;\n        case 9:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($block, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($block, $worldIn, $blockpos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2],
    ['        case 25:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $ptr = 26;\n        case 26:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 27;\n        case 27:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material1 !== nmbm_Material_AIR && $material1 !== nmbm_Material_LEAVES) {', '        case 25:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $ptr = 26;\n        case 26:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material1 = $tmp;\n            $ptr = 27;\n        case 27:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($rand, $worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material1 === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($rand, $worldIn, $blockpos1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material1 === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2]);
patch('nmwgf_WorldGenSavannaTree_placeLeafAt', ['        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 3;\n        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES)\n                return;', '        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 3;\n        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($material, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $material === nmbm_Material_AIR;\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($material, $worldIn, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined)\n                    $tmp = $material === nmbm_Material_LEAVES;\n            }\n            if (!$tmp)\n                return;', 2]);
            /* GEN batch3k-guard2: EntityAIEatGrass null-$this races (client
   crash: null.$eatingGrassTimer) - null-safe early returns in
   continueExecuting (read) + updateTask (read). */
patch('nmea_EntityAIEatGrass_continueExecuting', ['        case 0:\n            return $this.$eatingGrassTimer <= 0 ? 0 : 1;', '        case 0:\n            if (!$this)\n                return 0;\n            return $this.$eatingGrassTimer <= 0 ? 0 : 1;', 2]);
patch('nmea_EntityAIEatGrass_updateTask', ['        case 0:\n            var$1 = jl_Math_max(0, $this.$eatingGrassTimer - 1 | 0);\n            $this.$eatingGrassTimer = var$1;', '        case 0:\n            if (!$this)\n                return;\n            var$1 = jl_Math_max(0, $this.$eatingGrassTimer - 1 | 0);\n            $this.$eatingGrassTimer = var$1;', 2]);
/* GEN batch3k-guard: EntitySheep.updateAITasks null-AI race (client
   crash: null.$eatingGrassTimer when $entityAIEatGrass unset) - guard
   mirror assignment; vanilla keeps last sheepTimer. */
patch('nmep_EntitySheep_updateAITasks', ['        case 0:\n            $this.$sheepTimer = $this.$entityAIEatGrass.$eatingGrassTimer;\n            $ptr = 1;\n        case 1:\n            nmep_EntityAnimal_updateAITasks($this);', '        case 0:\n            if ($this.$entityAIEatGrass)\n                $this.$sheepTimer = $this.$entityAIEatGrass.$eatingGrassTimer;\n            $ptr = 1;\n        case 1:\n            nmep_EntityAnimal_updateAITasks($this);', 2]);
/* GEN batch3k: Swamp h1/h3/h4/h5/h6 - canopy+trunk material split
   (air term case8/18, leaves+water term case11/21), leaf isFullBlock ->
   canBeReplacedByLeaves, 4x vine AIR -> nmw_World_isAirBlock (bridge-aware
   fn), addVine hang loop -> isAirBlock. Bridge-gated; worker keeps vanilla
   material compares. h2 soil prior. */
patch('nmwgf_WorldGenSwamp_generate', ['        case 18:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            if ($block1 !== nmbm_Material_AIR) {\n                $ptr = 21;\n                continue main;\n            }', '        case 18:\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate, $worldIn, $block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $block1 = $tmp;\n                $tmp = $block1 === nmbm_Material_AIR;\n            }\n            if (!$tmp) {\n                $ptr = 21;\n                continue main;\n            }', 2],
    ['        case 21:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            if ($block1 !== nmbm_Material_LEAVES) {', '        case 21:\n            $tmp = forgejsWorldBridge()?.isLeaves($iblockstate, $worldIn, nmum_BlockPos_setPos($blockpos$mutableblockpos, $l, $j, $i1));            if ($rt_suspending()) {\n                break main;\n            }            if ($tmp === undefined) {            if ($rt_suspending()) {\n                break main;\n            }                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);    if ($rt_suspending()) {\n        break main;\n    }                $block1 = $tmp;\n                $tmp = $block1 !== nmbm_Material_LEAVES;    if ($rt_suspending()) {\n        break main;\n    }            } else if ($tmp)\n                $tmp = 0;\n            else\n                $tmp = 1;\n            if ($tmp) {', 2],
    ['        case 13:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;\n            if (!$j) {', '        case 13:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($block1);            if ($rt_suspending()) {\n                break main;\n            }            $j = $tmp;\n            $tmp = forgejsWorldBridge()?.canBeReplacedByLeaves($block1, $worldIn, $blockpos);            if ($rt_suspending()) {\n                break main;\n            }            if ($tmp !== undefined)\n                $j = $tmp ? 0 : 1;\n            if (!$j) {', 2],
    ['        case 8:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            if ($block1 !== nmbm_Material_AIR) {\n                $ptr = 11;\n                continue main;\n            }', '        case 8:\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate1, $worldIn, $block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $block1 = $tmp;\n                $tmp = $block1 === nmbm_Material_AIR;\n            }\n            if (!$tmp) {\n                $ptr = 11;\n                continue main;\n            }', 2],
    ['        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            if ($block1 !== nmbm_Material_LEAVES && $block2 !== nmi_Blocks_FLOWING_WATER && $block2 !== nmi_Blocks_WATER) {', '        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate1);            if ($rt_suspending()) {\n                break main;\n            }            $block1 = $tmp;\n            $tmp = forgejsWorldBridge()?.isLeaves($iblockstate1, $worldIn, nmum_BlockPos_up0($position, $l1));            if ($rt_suspending()) {\n                break main;\n            }            if ($tmp === undefined)\n                $tmp = $block1 === nmbm_Material_LEAVES;\n            if (!$tmp && $block2 !== nmi_Blocks_FLOWING_WATER && $block2 !== nmi_Blocks_WATER) {', 2],
    ['        case 24:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            $ptr = 25;\n        case 25:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            if ($block1 === nmbm_Material_AIR) {\n                $ptr = 29;\n                continue main;\n            }\n            $j = 4;\n            $ptr = 23;\n            continue main;', '        case 24:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos3);            if ($rt_suspending()) {\n                break main;\n            }            $block1 = $tmp;\n            $ptr = 25;\n        case 25:\n            if ($block1) {\n                $ptr = 29;\n                continue main;\n            }\n            $j = 4;\n            $ptr = 23;\n            continue main;', 2],
    ['        case 27:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            $ptr = 28;\n        case 28:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            if ($block1 === nmbm_Material_AIR) {\n                $ptr = 34;\n                continue main;\n            }\n            $j = 4;\n            $ptr = 26;\n            continue main;', '        case 27:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos4);            if ($rt_suspending()) {\n                break main;\n            }            $block1 = $tmp;\n            $ptr = 28;\n        case 28:\n            if ($block1) {\n                $ptr = 34;\n                continue main;\n            }\n            $j = 4;\n            $ptr = 26;\n            continue main;', 2],
    ['        case 32:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            $ptr = 33;\n        case 33:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate1 = $tmp;\n            if ($iblockstate1 === nmbm_Material_AIR) {\n                $ptr = 38;\n                continue main;\n            }\n            $j = 4;\n            $ptr = 31;\n            continue main;', '        case 32:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos1);            if ($rt_suspending()) {\n                break main;\n            }            $iblockstate1 = $tmp;\n            $ptr = 33;\n        case 33:\n            if ($iblockstate1) {\n                $ptr = 38;\n                continue main;\n            }\n            $j = 4;\n            $ptr = 31;\n            continue main;', 2],
    ['        case 36:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            $ptr = 37;\n        case 37:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block1 = $tmp;\n            if ($block1 === nmbm_Material_AIR) {\n                $ptr = 40;\n                continue main;\n            }', '        case 36:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos2);            if ($rt_suspending()) {\n                break main;\n            }            $block1 = $tmp;\n            $ptr = 37;\n        case 37:\n            if ($block1) {\n                $ptr = 40;\n                continue main;\n            }', 2]);
patch('nmwgf_WorldGenSwamp_addVine', ['        case 3:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 4;\n        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 5;\n        case 5:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pos === nmbm_Material_AIR && $i > 0) {', '        case 3:\n            $tmp = nmw_World_isAirBlock($worldIn, $blockpos);            if ($rt_suspending()) {\n                break main;\n            }            $pos = $tmp;\n            $ptr = 4;\n        case 4:\n            $ptr = 5;\n        case 5:\n            if ($pos && $i > 0) {', 2]);
    /* GEN batch3l: Trees h6b - 4 vine-attach AIR checks (hunk169
   nextInt(4)+isAirBlock chain: sites -X/+X/-Z/+Z) -> direct
   nmw_World_isAirBlock (bridge-aware fn), material guards flipped to
   isAir polarity (neg sites -> if (!$block), pos site -> if ($block)).
   h6a isLeaves outer prior; cocoa sites not spec-listed. */
patch('nmwgf_WorldGenTrees_generate', [['        case 41:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 42;\n        case 42:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            if ($block !== nmbm_Material_AIR) {\n                $i3 = 4;\n                $ptr = 40;\n                continue main;\n            }', '        case 41:\n            $tmp = nmw_World_isAirBlock($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 42;\n        case 42:\n            if (!$block) {\n                $i3 = 4;\n                $ptr = 40;\n                continue main;\n            }', 2],
    ['        case 49:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 50;\n        case 50:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            if ($block !== nmbm_Material_AIR) {\n                $i3 = 4;\n                $ptr = 48;\n                continue main;\n            }', '        case 49:\n            $tmp = nmw_World_isAirBlock($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 50;\n        case 50:\n            if (!$block) {\n                $i3 = 4;\n                $ptr = 48;\n                continue main;\n            }', 2],
    ['        case 54:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 55;\n        case 55:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            if ($block !== nmbm_Material_AIR) {\n                $i3 = 4;\n                $ptr = 53;\n                continue main;\n            }', '        case 54:\n            $tmp = nmw_World_isAirBlock($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 55;\n        case 55:\n            if (!$block) {\n                $i3 = 4;\n                $ptr = 53;\n                continue main;\n            }', 2],
    ['        case 58:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 59;\n        case 59:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            if ($block === nmbm_Material_AIR) {', '        case 58:\n            $tmp = nmw_World_isAirBlock($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $ptr = 59;\n        case 59:\n            if ($block) {', 2]]);
    /* GEN batch3m: Swamp polarity fix (case18/case8 jump-on-NOT-air was
   inverted by not-X normalization + if (!$tmp); rebuilt X-native) +
   HugeTrees h3 growLeavesLayerStrict AIR/LEAVES -> bridge isAir/isLeaves
   (state kept in $material; case2 material pre-fetch inlined into
   fallbacks). h4 growLeavesLayer pruned (0 refs) = EQUIV-SKIP. */
patch('nmwgf_WorldGenHugeTrees_growLeavesLayerStrict', ['        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 3;\n        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($material !== nmbm_Material_AIR && $material !== nmbm_Material_LEAVES) {', '        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $material = $tmp;\n            $ptr = 2;\n        case 2:\n            $ptr = 3;\n        case 3:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($material, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = $tmp === nmbm_Material_AIR;\n            }\n            if (!$tmp) {\n                $tmp = forgejsWorldBridge()?.isLeaves($material, $worldIn, $blockpos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined) {\n                    $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($material);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    $tmp = $tmp === nmbm_Material_LEAVES;\n                }\n            }\n            if (!$tmp) {', 2]);
    /* GEN batch3n: MegaJungle h1-h4 - 4 canGrowInto sites -> Forge
   isAirLeaves shape: eager bridge isAir/isLeaves on the getState temp
   ($rep/$rep2), defined -> $j = $rep || $rep2, undefined (worker) ->
   orig canGrowInto. h5 helper fn pruned (0 refs) = inlined here. */
patch('nmwgf_WorldGenMegaJungle_generate', [['        case 6:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 7;\n        case 7:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;', '        case 6:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isAir($tmp, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep2 = forgejsWorldBridge()?.isLeaves($tmp, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 7;\n        case 7:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $j = $tmp;\n            } else {\n                $j = $rep || $rep2;\n            }', 2],
    ['        case 13:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 14;\n        case 14:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;', '        case 13:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isAir($tmp, $worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep2 = forgejsWorldBridge()?.isLeaves($tmp, $worldIn, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 14;\n        case 14:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $j = $tmp;\n            } else {\n                $j = $rep || $rep2;\n            }', 2],
    ['        case 19:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 20;\n        case 20:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;', '        case 19:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isAir($tmp, $worldIn, $blockpos2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep2 = forgejsWorldBridge()?.isLeaves($tmp, $worldIn, $blockpos2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 20;\n        case 20:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $j = $tmp;\n            } else {\n                $j = $rep || $rep2;\n            }', 2],
    ['        case 22:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 23;\n        case 23:\n            $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;', '        case 22:\n            $tmp = nmw_World_getBlockState($worldIn, $blockpos3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isAir($tmp, $worldIn, $blockpos3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep2 = forgejsWorldBridge()?.isLeaves($tmp, $worldIn, $blockpos3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            var$8 = var$8.$block;\n            $ptr = 23;\n        case 23:\n            if ($rep === undefined) {\n                $tmp = nmwgf_WorldGenAbstractTree_canGrowInto($this, var$8);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $j = $tmp;\n            } else {\n                $j = $rep || $rep2;\n            }', 2]]);
    /* GEN batch3o: MegaPine h1 - 4 trunk-column AIR + 4 LEAVES checks ->
   bridge isAir/isLeaves (X-native fallback; AIR jump sites if (!$tmp),
   leaves guards: site1/4 positive if ($tmp), site2/3 negative if (!$tmp))
   + h2 placePodzolCircle GRASS/DIRT -> bridge.canSustainPlant (fallback
   native double-negative, jump-on-NOT-soil). h3 helper inlined here. */
patch('nmwgf_WorldGenMegaPineTree_generate', [['        case 6:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($rand !== nmbm_Material_AIR) {\n                $ptr = 9;\n                continue main;\n            }', '        case 6:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsWorldBridge()?.isAir($iblockstate, $worldIn, nmum_BlockPos_up0($position, $j));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $rand === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 9;\n                continue main;\n            }', 2],
    ['        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            if ($iblockstate !== nmbm_Material_AIR) {\n                $ptr = 13;\n                continue main;\n            }', '        case 11:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $tmp = forgejsWorldBridge()?.isAir($rand, $worldIn, nmum_BlockPos_add($position, 1, $j, 0));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $iblockstate === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 13;\n                continue main;\n            }', 2],
    ['        case 15:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            if ($iblockstate !== nmbm_Material_AIR) {\n                $ptr = 17;\n                continue main;\n            }', '        case 15:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $tmp = forgejsWorldBridge()?.isAir($rand, $worldIn, nmum_BlockPos_add($position, 1, $j, 1));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $iblockstate === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 17;\n                continue main;\n            }', 2],
    ['        case 19:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            if ($iblockstate !== nmbm_Material_AIR) {\n                $ptr = 21;\n                continue main;\n            }', '        case 19:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $tmp = forgejsWorldBridge()?.isAir($rand, $worldIn, nmum_BlockPos_add($position, 0, $j, 1));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $iblockstate === nmbm_Material_AIR;\n            if (!$tmp) {\n                $ptr = 21;\n                continue main;\n            }', 2],
    ['        case 9:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            if ($rand === nmbm_Material_LEAVES) {', '        case 9:\n            $tmp = forgejsWorldBridge()?.isLeaves($iblockstate, $worldIn, nmum_BlockPos_up0($position, $j));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $rand = $tmp;\n                $tmp = $rand === nmbm_Material_LEAVES;\n            }\n            if ($tmp) {', 2],
    ['        case 13:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            if ($rand !== nmbm_Material_LEAVES) {', '        case 13:\n            $tmp = forgejsWorldBridge()?.isLeaves($rand, $worldIn, nmum_BlockPos_add($position, 1, $j, 0));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $rand = $tmp;\n                $tmp = $rand === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2],
    ['        case 17:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            if ($rand !== nmbm_Material_LEAVES) {', '        case 17:\n            $tmp = forgejsWorldBridge()?.isLeaves($rand, $worldIn, nmum_BlockPos_add($position, 1, $j, 1));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $rand = $tmp;\n                $tmp = $rand === nmbm_Material_LEAVES;\n            }\n            if (!$tmp) {', 2],
    ['        case 21:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            if ($rand === nmbm_Material_LEAVES) {', '        case 21:\n            $tmp = forgejsWorldBridge()?.isLeaves($rand, $worldIn, nmum_BlockPos_add($position, 0, $j, 1));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($rand);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $rand = $tmp;\n                $tmp = $rand === nmbm_Material_LEAVES;\n            }\n            if ($tmp) {', 2]]);
patch('nmwgf_WorldGenMegaPineTree_placePodzolCircle', ['            var$9 = var$8.$block;\n            if (var$9 !== nmi_Blocks_GRASS && var$9 !== nmi_Blocks_DIRT) {\n                $ptr = 4;\n                continue main;\n            }', '            var$9 = var$8.$block;\n            $tmp = forgejsWorldBridge()?.canSustainPlant(var$8, $worldIn, var$7, nmu_EnumFacing_UP, nmi_Blocks_SAPLING);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = !(var$9 !== nmi_Blocks_GRASS && var$9 !== nmi_Blocks_DIRT);\n            if (!$tmp) {\n                $ptr = 4;\n                continue main;\n            }', 2]);
    /* GEN batch3p: BigTree h1 - leaf-ring AIR/LEAVES guard (state-form
   uses field world: re-fetch state at case17 via $this.$world7,
   eager bridge isAir/isLeaves $rep/$rep2; worker -> orig material
   compare, bridge -> !(isAir || isLeaves)). All in case17 =
   resume-safe. h2/h3/h4 prior. */
patch('nmwgf_WorldGenBigTree_generate', ['        case 17:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($rand !== nmbm_Material_AIR && $rand !== nmbm_Material_LEAVES) {', '        case 17:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_getBlockState($this.$world7, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep = forgejsWorldBridge()?.isAir($tmp, $this.$world7, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $rep2 = forgejsWorldBridge()?.isLeaves($tmp, $this.$world7, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($rep === undefined) {\n                $tmp = $rand !== nmbm_Material_AIR && $rand !== nmbm_Material_LEAVES;\n            } else {\n                $tmp = !($rep || $rep2);\n            }\n            if ($tmp) {', 2]);
    /* GEN batch3q: Template h1 - early BB-skip before processor/chance
   (Forge cascading-worldgen fix: outside-BB blocks never processed);
   StructureStart h2 - null-guard on component load (Forge NPE fix).
   EQUIV-SKIP this batch: GenLayer h1 (getModdedBiomeSize/getBiomeLayer =
   InitNoiseGens family), GenLayer h2 (oceanBiomes default == vanilla3),
   MapGenStructure h1 (perWorldStorage plumbing). */
patch('nmwgst_Template_addBlocksToWorld', ['            $template$blockinfo1 = $block1;\n            $blockpos = nmum_BlockPos_add1(nmwgst_Template_transformedBlockPos($p_189960_4_, $template$blockinfo1.$pos2), $p_189960_2_);\n            if ($p_189960_3_ !== null && $p_189960_3_.$chance < 1.0 && nle_EaglercraftRandom_nextFloat($p_189960_3_.$random0) > $p_189960_3_.$chance)\n                $template$blockinfo1 = null;', '            $template$blockinfo1 = $block1;\n            $blockpos = nmum_BlockPos_add1(nmwgst_Template_transformedBlockPos($p_189960_4_, $template$blockinfo1.$pos2), $p_189960_2_);\n            if ($structureboundingbox !== null && !nmwgs_StructureBoundingBox_isVecInside($structureboundingbox, $blockpos)) {\n                $ptr = 4;\n                continue main;\n            }\n            if ($p_189960_3_ !== null && $p_189960_3_.$chance < 1.0 && nle_EaglercraftRandom_nextFloat($p_189960_3_.$random0) > $p_189960_3_.$chance)\n                $template$blockinfo1 = null;', 2]);
patch('nmwgs_StructureStart_readStructureComponentsFromNBT', ['        case 19:\n            ju_AbstractList_add(var$8, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $i + 1 | 0;\n            $ptr = 6;\n            continue main;', '        case 19:\n            if (var$5 !== null) {\n                ju_AbstractList_add(var$8, var$5);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $i = $i + 1 | 0;\n            $ptr = 6;\n            continue main;', 2]);
/* GEN batch3r: Caves h2/h3 + Ravine h2/h3 - biome-aware isTopBlock/digBlock/floor.
   (Forge: BEACH/DESERT caves + BEACH/DESERT/MUSHROOM_ISLAND(_SHORE) ravine
   exception-biomes use GRASS top instead of biome.topBlock; dig/floor compare
   biome top/filler instead of GRASS/DIRT. h1 isOceanBlock = EQUIV-SKIP.) */
patch('nmwg_MapGenCaves_addTunnel', [
    ['        case 21:\n            nmwg_MapGenCaves_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate2 = cgcb_MoreObjects_firstNonNull($iblockstate2, nmwg_MapGenCaves_BLK_AIR);\n            if (!(nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmi_Blocks_GRASS && nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmi_Blocks_MYCELIUM))\n                $flag1 = 1;\n            $ptr = 22;', '        case 21:\n            nmwg_MapGenCaves_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate2 = cgcb_MoreObjects_firstNonNull($iblockstate2, nmwg_MapGenCaves_BLK_AIR);\n            nmum_BlockPos_setPos($this.$tempBlockPos12, $i, 0, $l1);\n            $tmp = nmw_World_getBiome($this.$worldObj16, $this.$tempBlockPos12);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k1 = $tmp === nmi_Biomes_BEACH || $tmp === nmi_Biomes_DESERT;\n            $flag1 = ($k1 ? nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmi_Blocks_GRASS : nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmbs_BlockStateContainer$StateImplementation_getBlock($tmp.$topBlock)) ? 1 : 0;\n            $ptr = 22;', 2],
    ['            $tmp = nmwg_MapGenCaves_canReplaceBlock($this, $iblockstate1, $iblockstate2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k1 = $tmp;\n            if ($k1) {', '            $tmp = nmwg_MapGenCaves_canReplaceBlock($this, $iblockstate1, $iblockstate2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k1 = $tmp;\n            if (!$k1) {\n                nmum_BlockPos_setPos($this.$tempBlockPos12, $i, 0, $l1);\n                $tmp = nmw_World_getBiome($this.$worldObj16, $this.$tempBlockPos12);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $iblockstate2 = $tmp;\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate2.$topBlock);\n                $k1 = nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === $tmp;\n                if (!$k1) {\n                    $tmp = nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate2.$fillerBlock);\n                    $k1 = nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === $tmp;\n                }\n            }\n            if ($k1) {', 2],
    ['            $iblockstate1 = $tmp;\n            if (nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmi_Blocks_DIRT) {\n                nmum_BlockPos_setPos($this.$tempBlockPos12, $i, 0, $l1);', '            $iblockstate1 = $tmp;\n            nmum_BlockPos_setPos($this.$tempBlockPos12, $i, 0, $l1);\n            $tmp = nmw_World_getBiome($this.$worldObj16, $this.$tempBlockPos12);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate2 = $tmp;\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate2.$fillerBlock);\n            if (nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === $tmp) {\n                nmum_BlockPos_setPos($this.$tempBlockPos12, $i, 0, $l1);', 2]
]);
patch('nmwg_MapGenRavine_addTunnel', [
    ['            $iblockstate1 = $tmp;\n            if (nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmi_Blocks_GRASS)\n                $flag = 1;\n            if (nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmi_Blocks_STONE && nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmi_Blocks_DIRT && nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmi_Blocks_GRASS) {', '            $iblockstate1 = $tmp;\n            nmum_BlockPos_setPos($this.$tempBlockPos13, $i, 0, $p_180707_3_);\n            $tmp = nmw_World_getBiome($this.$worldObj16, $this.$tempBlockPos13);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag2 = $tmp === nmi_Biomes_BEACH || $tmp === nmi_Biomes_DESERT || $tmp === nmi_Biomes_MUSHROOM_ISLAND || $tmp === nmi_Biomes_MUSHROOM_ISLAND_SHORE;\n            if (($flag2 ? nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmi_Blocks_GRASS : nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmbs_BlockStateContainer$StateImplementation_getBlock($tmp.$topBlock)))\n                $flag = 1;\n            if (nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmi_Blocks_STONE && nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmbs_BlockStateContainer$StateImplementation_getBlock($tmp.$topBlock) && nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) !== nmbs_BlockStateContainer$StateImplementation_getBlock($tmp.$fillerBlock)) {', 2],
    ['            $iblockstate1 = $tmp;\n            if (nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmi_Blocks_DIRT) {\n                nmum_BlockPos_setPos($this.$tempBlockPos13, $i, 0, $p_180707_3_);', '            $iblockstate1 = $tmp;\n            nmum_BlockPos_setPos($this.$tempBlockPos13, $i, 0, $p_180707_3_);\n            $tmp = nmw_World_getBiome($this.$worldObj16, $this.$tempBlockPos13);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (nmbs_BlockStateContainer$StateImplementation_getBlock($iblockstate1) === nmbs_BlockStateContainer$StateImplementation_getBlock($tmp.$fillerBlock)) {\n                nmum_BlockPos_setPos($this.$tempBlockPos13, $i, 0, $p_180707_3_);', 2]
]);
/* GEN batch3s: Hell h6/h8 remainder - TerrainGen.decorate(SHROOM) gate on the
   brown/red mushroom blocks (single event per chunk: $l1 caches the decision at
   each tail-copy, push-listed so case23-26 resumes keep it; case26 red-if reads
   the cache from the dispatching tail) + MC-117810 fixVanillaCascading offset
   (+8 x/z) on the NETHER_LAVA2 trap loop. EQUIV-SKIP this batch: h6
   DecorateBiomeEvent Pre/Post (already fired once per nether chunk by the
   epilogue genDecorations wrap - an explicit populate copy would double-fire),
   h7 quartz generateOre (epilogue Minable QUARTZ gate), h5/h8 populate guards
   (hookPopulation + populationFeature). */
patch('nmwg_ChunkGeneratorHell_populate', [
    ['            if (nle_EaglercraftRandom_nextBoolean($this.$rand10)) {\n                $chunkpos = $this.$brownMushroomFeature;', '            $l1 = forgejsWorldBridge()?.canDecorate($this.$world13, $this.$rand10, $blockpos, \'SHROOM\') !== false ? 1 : 0;\n            if ($l1 && nle_EaglercraftRandom_nextBoolean($this.$rand10)) {\n                $chunkpos = $this.$brownMushroomFeature;', 3],
    ['            if (nle_EaglercraftRandom_nextBoolean($this.$rand10)) {\n                $chunkpos = $this.$redMushroomFeature;', '            if ($l1 && nle_EaglercraftRandom_nextBoolean($this.$rand10)) {\n                $chunkpos = $this.$redMushroomFeature;', 4],
    ['        case 40:\n            $tmp = nle_EaglercraftRandom_nextInt(var$9, $x);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $x = $tmp;', '        case 40:\n            $tmp = nle_EaglercraftRandom_nextInt(var$9, $x);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $x = $tmp;\n            $x = $x + 8 | 0;', 2],
    ['        case 42:\n            $tmp = nle_EaglercraftRandom_nextInt(var$10, $k1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k1 = $tmp;\n            var$10 = nmum_BlockPos_add($blockpos, $x, $z, $k1);', '        case 42:\n            $tmp = nle_EaglercraftRandom_nextInt(var$10, $k1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k1 = $tmp;\n            $k1 = $k1 + 8 | 0;\n            var$10 = nmum_BlockPos_add($blockpos, $x, $z, $k1);', 2]
]);
/* batch4b: LivingPackSizeEvent - the natural-spawn pack loop consults the
   listener's cap (ALLOW) and otherwise keeps the vanilla per-species
   getMaxSpawnedInChunk answer via the undefined fallback. */
patch('nmw_WorldEntitySpawner_findChunksForSpawning', [
        ['        case 50:\n            $tmp = $entityliving.$getMaxSpawnedInChunk();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $n = $tmp;',
         '        case 50:\n            $tmp = forgejsWorldBridge()?.getMaxSpawnPackSize($entityliving);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined || $tmp === null) {\n                $tmp = $entityliving.$getMaxSpawnedInChunk();\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $n = $tmp;', 2]
]);

    /* batch14: World (isAir destroy, observer hook, sky light, updateBlocked,
     * onChunkUnload, onLoad, liquid/material hooks, normal cube, weak power). */

patch('nmw_World_destroyBlock', [
        ['            if (var$5 === nmbm_Material_AIR)\n                return 0;',
         '            if ((typeof $block.$isAir === \'function\' ? $block.$isAir($iblockstate, $this, $pos) : (var$5 === nmbm_Material_AIR)))\n                return 0;']
    ]);

patch('nmw_World_func_190529_b', [
        ['            if ($iblockstate.$block !== nmi_Blocks_OBSERVER)\n                return;',
         '            if ($iblockstate.$block !== nmi_Blocks_OBSERVER && typeof $iblockstate.$block.$observedNeighborChange !== \'function\')\n                return;'],
        ['                    nmb_BlockObserver_func_190962_b($crashreport, $iblockstate, $this, $p_190529_1_, $p_190529_2_, $p_190529_3_);',
         '                    if (typeof $crashreport.$observedNeighborChange === \'function\')\n                        $crashreport.$observedNeighborChange($iblockstate, $this, $p_190529_1_, $p_190529_2_, $p_190529_3_);\n                    else\n                        nmb_BlockObserver_func_190962_b($crashreport, $iblockstate, $this, $p_190529_1_, $p_190529_2_, $p_190529_3_);']
    ]);

patch('nmw_World_canBlockSeeSky', [
        ['            $tmp = nmbs_BlockStateContainer$StateImplementation_getLightOpacity($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $tmp;\n            if (var$2 > 0) {',
         '            if (typeof $iblockstate.$block.$getLightOpacity === \'function\') {\n                $tmp = $iblockstate.$block.$getLightOpacity($iblockstate, $this, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$2 = $tmp;\n            } else {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getLightOpacity($iblockstate);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$2 = $tmp;\n            }\n            if (var$2 > 0) {']
    ]);

patch('nmw_World_updateEntities', [
        ['            $entity = $tileentity1;\n            try {\n                $entity.$ticksExisted = $entity.$ticksExisted + 1 | 0;',
         '            $entity = $tileentity1;\n            if ($entity.$updateBlocked) {\n                $k = $i;\n                $i = $k + 1 | 0;\n                $tileentity1 = $this.$weatherEffects;\n                if ($i < $tileentity1.$size4) {\n                    $ptr = 2;\n                    continue main;\n                }\n                $tileentity1 = $this.$loadedEntityList;\n                $chunk = $this.$unloadedEntityList;\n                $ptr = 1;\n                continue main;\n            }\n            try {\n                $entity.$ticksExisted = $entity.$ticksExisted + 1 | 0;']
    ]);

patch('nmw_World_updateEntities', [
        ['            if (!$i) {\n                $tileentity1 = $this.$tickableTileEntities;\n                $chunk = $this.$tileEntitiesToBeRemoved;\n                $ptr = 20;\n                continue main;\n            }',
         '            if (!$i) {\n                $this.$processingLoadedTiles = 1;\n                for (var $ueI = 0; $ueI < $this.$tileEntitiesToBeRemoved.$size4; $ueI++) {\n                    var $ueTe = iudfo_ObjectArrayList_get($this.$tileEntitiesToBeRemoved, $ueI);\n                    if (typeof $ueTe.$onChunkUnload === \'function\')\n                        $ueTe.$onChunkUnload();\n                }\n                $tileentity1 = $this.$tickableTileEntities;\n                $chunk = $this.$tileEntitiesToBeRemoved;\n                $ptr = 20;\n                continue main;\n            }']
    ]);

patch('nmw_World_addTileEntity', [
        ['        if ($flag && $rt_isInstance($tile, nmu_ITickable))\n            iudfo_ObjectArrayList_add($this.$tickableTileEntities, $tile);\n        return $flag;',
         '        if ($flag && $rt_isInstance($tile, nmu_ITickable))\n            iudfo_ObjectArrayList_add($this.$tickableTileEntities, $tile);\n        if (typeof $tile.$onLoad === \'function\')\n            $tile.$onLoad();\n        return $flag;']
    ]);

patch('nmw_World_handleMaterialAcceleration', [
        ['        var $d0, $l3, $k2, $l2, $i3, $j3, $k3, $i4, $flag, $vec3d, $blockpos$pooledmutableblockpos, var$15, $j4, $iblockstate1, $block, var$19, var$20, var$21, $ptr, $tmp;',
         '        var $d0, $l3, $k2, $l2, $i3, $j3, $k3, $i4, $flag, $vec3d, $blockpos$pooledmutableblockpos, var$15, $j4, $iblockstate1, $block, var$19, var$20, var$21, $bbOrig, $ptr, $tmp;'],
        ['$rt_nativeThread().push($this, $bb, $materialIn, $entityIn, $d0, $l3, $k2, $l2, $i3, $j3, $k3, $i4, $flag, $vec3d, $blockpos$pooledmutableblockpos, var$15, $j4, $iblockstate1, $block, var$19, var$20, var$21, $ptr);',
         '$rt_nativeThread().push($bbOrig, $this, $bb, $materialIn, $entityIn, $d0, $l3, $k2, $l2, $i3, $j3, $k3, $i4, $flag, $vec3d, $blockpos$pooledmutableblockpos, var$15, $j4, $iblockstate1, $block, var$19, var$20, var$21, $ptr);'],
        ['$ptr = $thread.pop();var$21 = $thread.pop();var$20 = $thread.pop();var$19 = $thread.pop();$block = $thread.pop();$iblockstate1 = $thread.pop();$j4 = $thread.pop();var$15 = $thread.pop();$blockpos$pooledmutableblockpos = $thread.pop();$vec3d = $thread.pop();$flag = $thread.pop();$i4 = $thread.pop();$k3 = $thread.pop();$j3 = $thread.pop();$i3 = $thread.pop();$l2 = $thread.pop();$k2 = $thread.pop();$l3 = $thread.pop();$d0 = $thread.pop();$entityIn = $thread.pop();$materialIn = $thread.pop();$bb = $thread.pop();$this\n            = $thread.pop();',
         '$ptr = $thread.pop();var$21 = $thread.pop();var$20 = $thread.pop();var$19 = $thread.pop();$block = $thread.pop();$iblockstate1 = $thread.pop();$j4 = $thread.pop();var$15 = $thread.pop();$blockpos$pooledmutableblockpos = $thread.pop();$vec3d = $thread.pop();$flag = $thread.pop();$i4 = $thread.pop();$k3 = $thread.pop();$j3 = $thread.pop();$i3 = $thread.pop();$l2 = $thread.pop();$k2 = $thread.pop();$l3 = $thread.pop();$d0 = $thread.pop();$entityIn = $thread.pop();$materialIn = $thread.pop();$bb = $thread.pop();$this\n            = $thread.pop();$bbOrig = $thread.pop();'],
        ['        case 0:\n            $d0 = $bb.$minX;',
         '        case 0:\n            $bbOrig = $bb;\n            $d0 = $bb.$minX;'],
        ['            $bb = $tmp;\n            if ($bb === $materialIn) {\n                var$19 = $i4 + 1 | 0;',
         '            $bb = $tmp;\n            if (typeof $block.$isAABBInsideLiquid === \'function\') {\n                $tmp = $block.$isAABBInsideLiquid($this, $blockpos$pooledmutableblockpos, $iblockstate1, $bbOrig);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === true)\n                    return 1;\n                if ($tmp === false)\n                    $bb = null;\n            }\n            if ($bb === $materialIn) {\n                var$19 = $i4 + 1 | 0;'],
        ['            var$21 = $tmp;\n            if (var$15 >= var$19 - var$21) {\n                $flag = 1;\n                $ptr = 16;\n                continue main;\n            }',
         '            var$21 = $tmp;\n            if (var$15 >= var$19 - var$21) {\n                $flag = 1;\n                $ptr = 16;\n                continue main;\n            }\n            if (typeof $block.$isBurning === \'function\') {\n                var $burnPos = nmum_BlockPos__init_0($l3, $i4, $j4);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = $block.$isBurning($this, $burnPos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp)\n                    return 1;\n            }']
    ]);

patch('nmw_World_isMaterialInBB', [
        ['        var var$3, $l3, $k2, $l2, $i3, $j3, $k3, $blockpos$pooledmutableblockpos, $i4, $j4, $ptr, $tmp;',
         '        var var$3, $l3, $k2, $l2, $i3, $j3, $k3, $blockpos$pooledmutableblockpos, $i4, $j4, $bbOrig, $ptr, $tmp;'],
        ['$rt_nativeThread().push($this, $bb, $materialIn, var$3, $l3, $k2, $l2, $i3, $j3, $k3, $blockpos$pooledmutableblockpos, $i4, $j4, $ptr);',
         '$rt_nativeThread().push($bbOrig, $this, $bb, $materialIn, var$3, $l3, $k2, $l2, $i3, $j3, $k3, $blockpos$pooledmutableblockpos, $i4, $j4, $ptr);'],
        ['$ptr = $thread.pop();$j4 = $thread.pop();$i4 = $thread.pop();$blockpos$pooledmutableblockpos = $thread.pop();$k3 = $thread.pop();$j3 = $thread.pop();$i3 = $thread.pop();$l2 = $thread.pop();$k2 = $thread.pop();$l3 = $thread.pop();var$3 = $thread.pop();$materialIn = $thread.pop();$bb = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();$j4 = $thread.pop();$i4 = $thread.pop();$blockpos$pooledmutableblockpos = $thread.pop();$k3 = $thread.pop();$j3 = $thread.pop();$i3 = $thread.pop();$l2 = $thread.pop();$k2 = $thread.pop();$l3 = $thread.pop();var$3 = $thread.pop();$materialIn = $thread.pop();$bb = $thread.pop();$this = $thread.pop();$bbOrig = $thread.pop();'],
        ['        case 0:\n            var$3 = $bb.$minX;',
         '        case 0:\n            $bbOrig = $bb;\n            var$3 = $bb.$minX;'],
        ['        case 8:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($bb);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $bb = $tmp;\n            if ($bb === $materialIn)\n                return 1;',
         '        case 8:\n            var $st8 = $bb;\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($bb);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $bb = $tmp;\n            if (typeof $st8.$block.$isAABBInsideMaterial === \'function\') {\n                $tmp = $st8.$block.$isAABBInsideMaterial($this, $blockpos$pooledmutableblockpos, $st8, $materialIn, $bbOrig);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === true)\n                    return 1;\n                if ($tmp === false)\n                    $bb = null;\n            }\n            if ($bb === $materialIn)\n                return 1;']
    ]);

patch('nmw_World_isBlockNormalCube', [
        ['        var $chunk1, var$4, var$5, $iblockstate1, $ptr, $tmp;',
         '        var $chunk1, var$4, var$5, $iblockstate1, $posN, $ptr, $tmp;'],
        ['$rt_nativeThread().push($this, $pos, $_default, $chunk1, var$4, var$5, $iblockstate1, $ptr);',
         '$rt_nativeThread().push($posN, $this, $pos, $_default, $chunk1, var$4, var$5, $iblockstate1, $ptr);'],
        ['$ptr = $thread.pop();$iblockstate1 = $thread.pop();var$5 = $thread.pop();var$4 = $thread.pop();$chunk1 = $thread.pop();$_default = $thread.pop();$pos = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();$iblockstate1 = $thread.pop();var$5 = $thread.pop();var$4 = $thread.pop();$chunk1 = $thread.pop();$_default = $thread.pop();$pos = $thread.pop();$this = $thread.pop();$posN = $thread.pop();'],
        ['        case 0:\n            if (nmw_World_isOutsideBuildHeight($this, $pos))',
         '        case 0:\n            $posN = $pos;\n            if (nmw_World_isOutsideBuildHeight($this, $pos))'],
        ['            $_default = $tmp;\n            if (!$_default)\n                return 0;\n            $ptr = 5;',
         '            $_default = $tmp;\n            if (!$_default && typeof $iblockstate1.$block.$isNormalCube !== \'function\')\n                return 0;\n            $ptr = 5;'],
        ['        case 5:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullCube($iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $_default = $tmp;\n            return !$_default ? 0 : 1;',
         '        case 5:\n            if (typeof $iblockstate1.$block.$isNormalCube === \'function\') {\n                $tmp = $iblockstate1.$block.$isNormalCube($iblockstate1, $this, $posN);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                return $tmp ? 1 : 0;\n            }\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullCube($iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $_default = $tmp;\n            return !$_default ? 0 : 1;']
    ]);

patch('nmw_World_getRedstonePower', [
        ['        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isNormalCube($iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;',
         '        case 2:\n            if (typeof $iblockstate1.$block.$shouldCheckWeakPower === \'function\') {\n                $tmp = $iblockstate1.$block.$shouldCheckWeakPower($iblockstate1, $this, $pos, $facing);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$4 = $tmp;\n            } else {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isNormalCube($iblockstate1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$4 = $tmp;\n            }']
    ]);

    /* batch15: WorldProvider delegation family — World methods delegate
     * to provider defaults; moved vanilla math lives in *Body methods on
     * World, registered from the epilogue after $rt_metadata. */

patch('nmw_World_getBiome', [        ['function nmw_World_getBiome($this, $pos) {\n        var var$2, $throwable, $chunk, $crashreport, $crashreportcategory, $$je, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$crashreportcategory = $thread.pop();$crashreport = $thread.pop();$chunk = $thread.pop();$throwable = $thread.pop();var$2 = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_isBlockLoaded($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $tmp;\n            if (var$2) {\n                $ptr = 3;\n                continue main;\n            }\n            $throwable = $this.$provider.$biomeProvider;\n            $chunk = nmi_Biomes_PLAINS;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_BiomeProvider_getBiome($throwable, $pos, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            return $pos;\n        case 3:\n            $tmp = nmw_World_getChunkFromBlockCoords($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $chunk = $tmp;\n            try {\n                $throwable = nmw_WorldProvider_getBiomeProvider($this.$provider);\n                $ptr = 4;\n                continue main;\n            } catch ($$e) {\n                $$je = $rt_wrapException($$e);\n                if ($$je instanceof jl_Throwable) {\n                    $throwable = $$je;\n                } else {\n                    throw $$e;\n                }\n            }\n            $chunk = $rt_s(6406);\n            $ptr = 5;\n            continue main;\n        case 4:\n            a: {\n                try {\n                    $tmp = nmwc_Chunk_getBiome($chunk, $pos, $throwable);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    $chunk = $tmp;\n                } catch ($$e) {\n                    $$je = $rt_wrapException($$e);\n                    if ($$je instanceof jl_Throwable) {\n                        $throwable = $$je;\n                        break a;\n                    } else {\n                        throw $$e;\n                    }\n                }\n                return $chunk;\n            }\n            $chunk = $rt_s(6406);\n            $ptr = 5;\n        case 5:\n            $tmp = nmc_CrashReport_makeCrashReport($throwable, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $crashreport = $tmp;\n            $chunk = $rt_s(6407);\n            $ptr = 6;\n        case 6:\n            $tmp = nmc_CrashReport_makeCategory($crashreport, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $crashreportcategory = $tmp;\n            $chunk = $rt_s(6408);\n            $throwable = new nmw_World$1;\n            $throwable.$this$0163 = $this;\n            $throwable.$val$pos1 = $pos;\n            $ptr = 7;\n        case 7:\n            nmc_CrashReportCategory_setDetail($crashreportcategory, $chunk, $throwable);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rt_throw(nmu_ReportedException__init_($crashreport));\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, var$2, $throwable, $chunk, $crashreport, $crashreportcategory, $ptr);\n    }',
         'function nmw_World_getBiome($this, $pos) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$getBiomeForCoords($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $ptr);\n    }\n\n    function nmw_World_getBiomeForCoordsBody($this, $pos) {\n        var var$2, $throwable, $chunk, $crashreport, $crashreportcategory, $$je, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$crashreportcategory = $thread.pop();$crashreport = $thread.pop();$chunk = $thread.pop();$throwable = $thread.pop();var$2 = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_isBlockLoaded($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $tmp;\n            if (var$2) {\n                $ptr = 3;\n                continue main;\n            }\n            $throwable = $this.$provider.$biomeProvider;\n            $chunk = nmi_Biomes_PLAINS;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_BiomeProvider_getBiome($throwable, $pos, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            return $pos;\n        case 3:\n            $tmp = nmw_World_getChunkFromBlockCoords($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $chunk = $tmp;\n            try {\n                $throwable = nmw_WorldProvider_getBiomeProvider($this.$provider);\n                $ptr = 4;\n                continue main;\n            } catch ($$e) {\n                $$je = $rt_wrapException($$e);\n                if ($$je instanceof jl_Throwable) {\n                    $throwable = $$je;\n                } else {\n                    throw $$e;\n                }\n            }\n            $chunk = $rt_s(6406);\n            $ptr = 5;\n            continue main;\n        case 4:\n            a: {\n                try {\n                    $tmp = nmwc_Chunk_getBiome($chunk, $pos, $throwable);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    $chunk = $tmp;\n                } catch ($$e) {\n                    $$je = $rt_wrapException($$e);\n                    if ($$je instanceof jl_Throwable) {\n                        $throwable = $$je;\n                        break a;\n                    } else {\n                        throw $$e;\n                    }\n                }\n                return $chunk;\n            }\n            $chunk = $rt_s(6406);\n            $ptr = 5;\n        case 5:\n            $tmp = nmc_CrashReport_makeCrashReport($throwable, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $crashreport = $tmp;\n            $chunk = $rt_s(6407);\n            $ptr = 6;\n        case 6:\n            $tmp = nmc_CrashReport_makeCategory($crashreport, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $crashreportcategory = $tmp;\n            $chunk = $rt_s(6408);\n            $throwable = new nmw_World$1;\n            $throwable.$this$0163 = $this;\n            $throwable.$val$pos1 = $pos;\n            $ptr = 7;\n        case 7:\n            nmc_CrashReportCategory_setDetail($crashreportcategory, $chunk, $throwable);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rt_throw(nmu_ReportedException__init_($crashreport));\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, var$2, $throwable, $chunk, $crashreport, $crashreportcategory, $ptr);\n    }']
    ]);

patch('nmw_World_getSunBrightness', [        ['function nmw_World_getSunBrightness($this, $p_72971_1_) {\n        var $f, var$3, $f1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f1 = $thread.pop();var$3 = $thread.pop();$f = $thread.pop();$p_72971_1_ = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $p_72971_1_);\n            var$3 = 1.0;\n            $f1 = $f * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($f1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n            $f1 = var$3 - ($f1 * 2.0 + 0.20000000298023224);\n            $f = 0.0;\n            var$3 = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $f, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n            return (1.0 - $f1) * (1.0 - nmw_World_getRainStrength($this, $p_72971_1_) * 5.0 / 16.0) * (1.0 - nmw_World_getThunderStrength($this, $p_72971_1_) * 5.0 / 16.0) * 0.800000011920929 + 0.20000000298023224;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $p_72971_1_, $f, var$3, $f1, $ptr);\n    }',
         'function nmw_World_getSunBrightness($this, $p_72971_1_) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$p_72971_1_ = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$getSunBrightness($p_72971_1_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $p_72971_1_, $ptr);\n    }\n\n    function nmw_World_getSunBrightnessBody($this, $p_72971_1_) {\n        var $f, var$3, $f1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f1 = $thread.pop();var$3 = $thread.pop();$f = $thread.pop();$p_72971_1_ = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $p_72971_1_);\n            var$3 = 1.0;\n            $f1 = $f * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($f1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n            $f1 = var$3 - ($f1 * 2.0 + 0.20000000298023224);\n            $f = 0.0;\n            var$3 = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $f, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n            return (1.0 - $f1) * (1.0 - nmw_World_getRainStrength($this, $p_72971_1_) * 5.0 / 16.0) * (1.0 - nmw_World_getThunderStrength($this, $p_72971_1_) * 5.0 / 16.0) * 0.800000011920929 + 0.20000000298023224;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $p_72971_1_, $f, var$3, $f1, $ptr);\n    }']
    ]);

patch('nmw_World_getSkyColor', [        ['function nmw_World_getSkyColor($this, $entityIn, $partialTicks) {\n        var $f, $f1, $f3, var$6, $i, $j, $k, $blockpos, $biome, $f2, $l, $f4, $f5, $f6, $f7, $f8, $f10, $f11, $f9, $f12, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f12 = $thread.pop();$f9 = $thread.pop();$f11 = $thread.pop();$f10 = $thread.pop();$f8 = $thread.pop();$f7 = $thread.pop();$f6 = $thread.pop();$f5 = $thread.pop();$f4 = $thread.pop();$l = $thread.pop();$f2 = $thread.pop();$biome = $thread.pop();$blockpos = $thread.pop();$k = $thread.pop();$j = $thread.pop();$i = $thread.pop();var$6 = $thread.pop();$f3 = $thread.pop();$f1 = $thread.pop();$f = $thread.pop();$partialTicks = $thread.pop();$entityIn = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $partialTicks) * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($f);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            $f1 = $f * 2.0 + 0.5;\n            $f3 = 0.0;\n            $f = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $f3, $f);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            var$6 = $entityIn.$posX;\n            $ptr = 3;\n        case 3:\n            $tmp = nmum_MathHelper_floor(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $tmp;\n            var$6 = $entityIn.$posY;\n            $ptr = 4;\n        case 4:\n            $tmp = nmum_MathHelper_floor(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;\n            var$6 = $entityIn.$posZ;\n            $ptr = 5;\n        case 5:\n            $tmp = nmum_MathHelper_floor(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k = $tmp;\n            $blockpos = new nmum_BlockPos;\n            nmum_Vec3i__init_($blockpos, $i, $j, $k);\n            $ptr = 6;\n        case 6:\n            $tmp = nmw_World_getBiome($this, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 7;\n        case 7:\n            $tmp = nmwb_Biome_getFloatTemperature($biome, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f2 = $tmp;\n            $ptr = 8;\n        case 8:\n            $tmp = $biome.$getSkyColorByTemp($f2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $l = $tmp;\n            $f3 = ($l >> 16 & 255) / 255.0;\n            $f4 = ($l >> 8 & 255) / 255.0;\n            $f5 = ($l & 255) / 255.0;\n            $f1 = $f3 * $f;\n            $f3 = $f4 * $f;\n            $f = $f5 * $f;\n            $f6 = nmw_World_getRainStrength($this, $partialTicks);\n            if ($f6 > 0.0) {\n                $f7 = ($f1 * 0.30000001192092896 + $f3 * 0.5899999737739563 + $f * 0.10999999940395355) * 0.6000000238418579;\n                $f8 = 1.0 - $f6 * 0.75;\n                $f1 = $f1 * $f8;\n                $f4 = $f7 * (1.0 - $f8);\n                $f1 = $f1 + $f4;\n                $f3 = $f3 * $f8 + $f4;\n                $f = $f * $f8 + $f4;\n            }\n            $f10 = nmw_World_getThunderStrength($this, $partialTicks);\n            if ($f10 > 0.0) {\n                $f11 = ($f1 * 0.30000001192092896 + $f3 * 0.5899999737739563 + $f * 0.10999999940395355) * 0.20000000298023224;\n                $f9 = 1.0 - $f10 * 0.75;\n                $f1 = $f1 * $f9;\n                $f4 = $f11 * (1.0 - $f9);\n                $f1 = $f1 + $f4;\n                $f3 = $f3 * $f9 + $f4;\n                $f = $f * $f9 + $f4;\n            }\n            $i = $this.$lastLightningBolt;\n            if ($i > 0) {\n                $f12 = $i - $partialTicks;\n                if ($f12 > 1.0)\n                    $f12 = 1.0;\n                $partialTicks = $f12 * 0.44999998807907104;\n                $f4 = 1.0 - $partialTicks;\n                $f1 = $f1 * $f4;\n                $f5 = 0.800000011920929 * $partialTicks;\n                $f1 = $f1 + $f5;\n                $f3 = $f3 * $f4 + $f5;\n                $f = $f * $f4 + 1.0 * $partialTicks;\n            }\n            return nmum_Vec3d__init_($f1, $f3, $f);\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $entityIn, $partialTicks, $f, $f1, $f3, var$6, $i, $j, $k, $blockpos, $biome, $f2, $l, $f4, $f5, $f6, $f7, $f8, $f10, $f11, $f9, $f12, $ptr);\n    }',
         'function nmw_World_getSkyColor($this, $entityIn, $partialTicks) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$partialTicks = $thread.pop();$entityIn = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$getSkyColor($entityIn, $partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $entityIn, $partialTicks, $ptr);\n    }\n\n    function nmw_World_getSkyColorBody($this, $entityIn, $partialTicks) {\n        var $f, $f1, $f3, var$6, $i, $j, $k, $blockpos, $biome, $f2, $l, $f4, $f5, $f6, $f7, $f8, $f10, $f11, $f9, $f12, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f12 = $thread.pop();$f9 = $thread.pop();$f11 = $thread.pop();$f10 = $thread.pop();$f8 = $thread.pop();$f7 = $thread.pop();$f6 = $thread.pop();$f5 = $thread.pop();$f4 = $thread.pop();$l = $thread.pop();$f2 = $thread.pop();$biome = $thread.pop();$blockpos = $thread.pop();$k = $thread.pop();$j = $thread.pop();$i = $thread.pop();var$6 = $thread.pop();$f3 = $thread.pop();$f1 = $thread.pop();$f = $thread.pop();$partialTicks = $thread.pop();$entityIn = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $partialTicks) * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($f);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            $f1 = $f * 2.0 + 0.5;\n            $f3 = 0.0;\n            $f = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $f3, $f);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            var$6 = $entityIn.$posX;\n            $ptr = 3;\n        case 3:\n            $tmp = nmum_MathHelper_floor(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $tmp;\n            var$6 = $entityIn.$posY;\n            $ptr = 4;\n        case 4:\n            $tmp = nmum_MathHelper_floor(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;\n            var$6 = $entityIn.$posZ;\n            $ptr = 5;\n        case 5:\n            $tmp = nmum_MathHelper_floor(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $k = $tmp;\n            $blockpos = new nmum_BlockPos;\n            nmum_Vec3i__init_($blockpos, $i, $j, $k);\n            $ptr = 6;\n        case 6:\n            $tmp = nmw_World_getBiome($this, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 7;\n        case 7:\n            $tmp = nmwb_Biome_getFloatTemperature($biome, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f2 = $tmp;\n            $ptr = 8;\n        case 8:\n            $tmp = $biome.$getSkyColorByTemp($f2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $l = $tmp;\n            $f3 = ($l >> 16 & 255) / 255.0;\n            $f4 = ($l >> 8 & 255) / 255.0;\n            $f5 = ($l & 255) / 255.0;\n            $f1 = $f3 * $f;\n            $f3 = $f4 * $f;\n            $f = $f5 * $f;\n            $f6 = nmw_World_getRainStrength($this, $partialTicks);\n            if ($f6 > 0.0) {\n                $f7 = ($f1 * 0.30000001192092896 + $f3 * 0.5899999737739563 + $f * 0.10999999940395355) * 0.6000000238418579;\n                $f8 = 1.0 - $f6 * 0.75;\n                $f1 = $f1 * $f8;\n                $f4 = $f7 * (1.0 - $f8);\n                $f1 = $f1 + $f4;\n                $f3 = $f3 * $f8 + $f4;\n                $f = $f * $f8 + $f4;\n            }\n            $f10 = nmw_World_getThunderStrength($this, $partialTicks);\n            if ($f10 > 0.0) {\n                $f11 = ($f1 * 0.30000001192092896 + $f3 * 0.5899999737739563 + $f * 0.10999999940395355) * 0.20000000298023224;\n                $f9 = 1.0 - $f10 * 0.75;\n                $f1 = $f1 * $f9;\n                $f4 = $f11 * (1.0 - $f9);\n                $f1 = $f1 + $f4;\n                $f3 = $f3 * $f9 + $f4;\n                $f = $f * $f9 + $f4;\n            }\n            $i = $this.$lastLightningBolt;\n            if ($i > 0) {\n                $f12 = $i - $partialTicks;\n                if ($f12 > 1.0)\n                    $f12 = 1.0;\n                $partialTicks = $f12 * 0.44999998807907104;\n                $f4 = 1.0 - $partialTicks;\n                $f1 = $f1 * $f4;\n                $f5 = 0.800000011920929 * $partialTicks;\n                $f1 = $f1 + $f5;\n                $f3 = $f3 * $f4 + $f5;\n                $f = $f * $f4 + 1.0 * $partialTicks;\n            }\n            return nmum_Vec3d__init_($f1, $f3, $f);\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $entityIn, $partialTicks, $f, $f1, $f3, var$6, $i, $j, $k, $blockpos, $biome, $f2, $l, $f4, $f5, $f6, $f7, $f8, $f10, $f11, $f9, $f12, $ptr);\n    }']
    ]);

patch('nmw_World_getCurrentMoonPhaseFactor', [        ['function nmw_World_getCurrentMoonPhaseFactor($this) {\n        return nmw_WorldProvider_MOON_PHASE_FACTORS.data[nmw_WorldProvider_getMoonPhase($this.$provider, $this.$worldInfo.$getWorldTime())];\n    }',
         'function nmw_World_getCurrentMoonPhaseFactor($this) {\n        return $this.$provider.$getCurrentMoonPhaseFactor();\n    }\n\n    function nmw_World_getCurrentMoonPhaseFactorBody($this) {\n        return nmw_WorldProvider_MOON_PHASE_FACTORS.data[nmw_WorldProvider_getMoonPhase($this.$provider, $this.$worldInfo.$getWorldTime())];\n    }']
    ]);

patch('nmw_World_getStarBrightness', [        ['function nmw_World_getStarBrightness($this, $partialTicks) {\n        var $f, $f1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f1 = $thread.pop();$f = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $partialTicks);\n            $f1 = 1.0;\n            $partialTicks = $f * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $partialTicks = $tmp;\n            $f1 = $f1 - ($partialTicks * 2.0 + 0.25);\n            $partialTicks = 0.0;\n            $f = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $partialTicks, $f);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $partialTicks = $tmp;\n            return $partialTicks * $partialTicks * 0.5;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $f, $f1, $ptr);\n    }',
         'function nmw_World_getStarBrightness($this, $partialTicks) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$getStarBrightness($partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $ptr);\n    }\n\n    function nmw_World_getStarBrightnessBody($this, $partialTicks) {\n        var $f, $f1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f1 = $thread.pop();$f = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $partialTicks);\n            $f1 = 1.0;\n            $partialTicks = $f * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $partialTicks = $tmp;\n            $f1 = $f1 - ($partialTicks * 2.0 + 0.25);\n            $partialTicks = 0.0;\n            $f = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $partialTicks, $f);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $partialTicks = $tmp;\n            return $partialTicks * $partialTicks * 0.5;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $f, $f1, $ptr);\n    }']
    ]);

patch('nmw_World_calculateInitialWeather', [        ['function nmw_World_calculateInitialWeather($this) {\n        if ($this.$worldInfo.$isRaining()) {\n            $this.$rainingStrength = 1.0;\n            if ($this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = 1.0;\n        }\n    }',
         'function nmw_World_calculateInitialWeather($this) {\n        $this.$provider.$calculateInitialWeather();\n    }\n\n    function nmw_World_calculateInitialWeatherBody($this) {\n        if ($this.$worldInfo.$isRaining()) {\n            $this.$rainingStrength = 1.0;\n            if ($this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = 1.0;\n        }\n    }']
    ]);

patch('nmw_World_updateWeather', [        ['function nmw_World_updateWeather($this) {\n        var var$1, var$2, $flag, $j2, $k2, $l2, var$7, var$8, var$9, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$9 = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();$l2 = $thread.pop();$k2 = $thread.pop();$j2 = $thread.pop();$flag = $thread.pop();var$2 = $thread.pop();var$1 = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            if ($this.$provider.$field_191067_f && !$this.$isRemote) {\n                var$1 = nmw_World_getGameRules($this);\n                var$2 = $rt_s(5605);\n                $ptr = 1;\n                continue main;\n            }\n            return;\n        case 1:\n            $tmp = nmw_GameRules_getBoolean(var$1, var$2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if ($flag) {\n                var$2 = $this.$worldInfo;\n                $j2 = var$2.$cleanWeatherTime;\n                if ($j2 > 0) {\n                    var$2.$cleanWeatherTime = $j2 + (-1) | 0;\n                    var$2.$setThunderTime(!var$2.$isThundering() ? 2 : 1);\n                    var$2 = $this.$worldInfo;\n                    var$2.$setRainTime(!var$2.$isRaining() ? 2 : 1);\n                }\n                $k2 = $this.$worldInfo.$getThunderTime();\n                if ($k2 <= 0) {\n                    if (!$this.$worldInfo.$isThundering()) {\n                        var$2 = $this.$worldInfo;\n                        var$1 = $this.$rand;\n                        $flag = 168000;\n                        $ptr = 3;\n                        continue main;\n                    }\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 12000;\n                    $ptr = 4;\n                    continue main;\n                }\n                $flag = $k2 + (-1) | 0;\n                $this.$worldInfo.$setThunderTime($flag);\n                if ($flag <= 0) {\n                    var$2 = $this.$worldInfo;\n                    var$2.$setThundering(var$2.$isThundering() ? 0 : 1);\n                }\n                $l2 = $this.$worldInfo.$getRainTime();\n                if ($l2 <= 0) {\n                    if (!$this.$worldInfo.$isRaining()) {\n                        var$2 = $this.$worldInfo;\n                        var$1 = $this.$rand;\n                        $flag = 168000;\n                        $ptr = 6;\n                        continue main;\n                    }\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 12000;\n                    $ptr = 7;\n                    continue main;\n                }\n                $flag = $l2 + (-1) | 0;\n                $this.$worldInfo.$setRainTime($flag);\n                if ($flag <= 0) {\n                    var$2 = $this.$worldInfo;\n                    var$2.$setRaining(var$2.$isRaining() ? 0 : 1);\n                }\n            }\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp(var$7, var$8, var$9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            $this.$thunderingStrength = var$8;\n            $this.$prevRainingStrength = $this.$rainingStrength;\n            if (!$this.$worldInfo.$isRaining())\n                $this.$rainingStrength = $this.$rainingStrength - 0.01;\n            else\n                $this.$rainingStrength = $this.$rainingStrength + 0.01;\n            var$8 = $this.$rainingStrength;\n            var$7 = 0.0;\n            var$9 = 1.0;\n            $ptr = 5;\n            continue main;\n        case 3:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setThunderTime($flag + 12000 | 0);\n            $l2 = $this.$worldInfo.$getRainTime();\n            if ($l2 <= 0) {\n                if (!$this.$worldInfo.$isRaining()) {\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 168000;\n                    $ptr = 6;\n                    continue main;\n                }\n                var$2 = $this.$worldInfo;\n                var$1 = $this.$rand;\n                $flag = 12000;\n                $ptr = 7;\n                continue main;\n            }\n            $flag = $l2 + (-1) | 0;\n            $this.$worldInfo.$setRainTime($flag);\n            if ($flag <= 0) {\n                var$2 = $this.$worldInfo;\n                var$2.$setRaining(var$2.$isRaining() ? 0 : 1);\n            }\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        case 4:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setThunderTime($flag + 3600 | 0);\n            $l2 = $this.$worldInfo.$getRainTime();\n            if ($l2 <= 0) {\n                if (!$this.$worldInfo.$isRaining()) {\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 168000;\n                    $ptr = 6;\n                    continue main;\n                }\n                var$2 = $this.$worldInfo;\n                var$1 = $this.$rand;\n                $flag = 12000;\n                $ptr = 7;\n                continue main;\n            }\n            $flag = $l2 + (-1) | 0;\n            $this.$worldInfo.$setRainTime($flag);\n            if ($flag <= 0) {\n                var$2 = $this.$worldInfo;\n                var$2.$setRaining(var$2.$isRaining() ? 0 : 1);\n            }\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        case 5:\n            $tmp = nmum_MathHelper_clamp(var$8, var$7, var$9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            $this.$rainingStrength = var$8;\n            return;\n        case 6:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setRainTime($flag + 12000 | 0);\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        case 7:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setRainTime($flag + 12000 | 0);\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, var$1, var$2, $flag, $j2, $k2, $l2, var$7, var$8, var$9, $ptr);\n    }',
         'function nmw_World_updateWeather($this) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $this.$provider.$updateWeather();\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $ptr);\n    }\n\n    function nmw_World_updateWeatherBody($this) {\n        var var$1, var$2, $flag, $j2, $k2, $l2, var$7, var$8, var$9, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$9 = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();$l2 = $thread.pop();$k2 = $thread.pop();$j2 = $thread.pop();$flag = $thread.pop();var$2 = $thread.pop();var$1 = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            if ($this.$provider.$field_191067_f && !$this.$isRemote) {\n                var$1 = nmw_World_getGameRules($this);\n                var$2 = $rt_s(5605);\n                $ptr = 1;\n                continue main;\n            }\n            return;\n        case 1:\n            $tmp = nmw_GameRules_getBoolean(var$1, var$2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if ($flag) {\n                var$2 = $this.$worldInfo;\n                $j2 = var$2.$cleanWeatherTime;\n                if ($j2 > 0) {\n                    var$2.$cleanWeatherTime = $j2 + (-1) | 0;\n                    var$2.$setThunderTime(!var$2.$isThundering() ? 2 : 1);\n                    var$2 = $this.$worldInfo;\n                    var$2.$setRainTime(!var$2.$isRaining() ? 2 : 1);\n                }\n                $k2 = $this.$worldInfo.$getThunderTime();\n                if ($k2 <= 0) {\n                    if (!$this.$worldInfo.$isThundering()) {\n                        var$2 = $this.$worldInfo;\n                        var$1 = $this.$rand;\n                        $flag = 168000;\n                        $ptr = 3;\n                        continue main;\n                    }\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 12000;\n                    $ptr = 4;\n                    continue main;\n                }\n                $flag = $k2 + (-1) | 0;\n                $this.$worldInfo.$setThunderTime($flag);\n                if ($flag <= 0) {\n                    var$2 = $this.$worldInfo;\n                    var$2.$setThundering(var$2.$isThundering() ? 0 : 1);\n                }\n                $l2 = $this.$worldInfo.$getRainTime();\n                if ($l2 <= 0) {\n                    if (!$this.$worldInfo.$isRaining()) {\n                        var$2 = $this.$worldInfo;\n                        var$1 = $this.$rand;\n                        $flag = 168000;\n                        $ptr = 6;\n                        continue main;\n                    }\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 12000;\n                    $ptr = 7;\n                    continue main;\n                }\n                $flag = $l2 + (-1) | 0;\n                $this.$worldInfo.$setRainTime($flag);\n                if ($flag <= 0) {\n                    var$2 = $this.$worldInfo;\n                    var$2.$setRaining(var$2.$isRaining() ? 0 : 1);\n                }\n            }\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp(var$7, var$8, var$9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            $this.$thunderingStrength = var$8;\n            $this.$prevRainingStrength = $this.$rainingStrength;\n            if (!$this.$worldInfo.$isRaining())\n                $this.$rainingStrength = $this.$rainingStrength - 0.01;\n            else\n                $this.$rainingStrength = $this.$rainingStrength + 0.01;\n            var$8 = $this.$rainingStrength;\n            var$7 = 0.0;\n            var$9 = 1.0;\n            $ptr = 5;\n            continue main;\n        case 3:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setThunderTime($flag + 12000 | 0);\n            $l2 = $this.$worldInfo.$getRainTime();\n            if ($l2 <= 0) {\n                if (!$this.$worldInfo.$isRaining()) {\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 168000;\n                    $ptr = 6;\n                    continue main;\n                }\n                var$2 = $this.$worldInfo;\n                var$1 = $this.$rand;\n                $flag = 12000;\n                $ptr = 7;\n                continue main;\n            }\n            $flag = $l2 + (-1) | 0;\n            $this.$worldInfo.$setRainTime($flag);\n            if ($flag <= 0) {\n                var$2 = $this.$worldInfo;\n                var$2.$setRaining(var$2.$isRaining() ? 0 : 1);\n            }\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        case 4:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setThunderTime($flag + 3600 | 0);\n            $l2 = $this.$worldInfo.$getRainTime();\n            if ($l2 <= 0) {\n                if (!$this.$worldInfo.$isRaining()) {\n                    var$2 = $this.$worldInfo;\n                    var$1 = $this.$rand;\n                    $flag = 168000;\n                    $ptr = 6;\n                    continue main;\n                }\n                var$2 = $this.$worldInfo;\n                var$1 = $this.$rand;\n                $flag = 12000;\n                $ptr = 7;\n                continue main;\n            }\n            $flag = $l2 + (-1) | 0;\n            $this.$worldInfo.$setRainTime($flag);\n            if ($flag <= 0) {\n                var$2 = $this.$worldInfo;\n                var$2.$setRaining(var$2.$isRaining() ? 0 : 1);\n            }\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        case 5:\n            $tmp = nmum_MathHelper_clamp(var$8, var$7, var$9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            $this.$rainingStrength = var$8;\n            return;\n        case 6:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setRainTime($flag + 12000 | 0);\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        case 7:\n            $tmp = nle_EaglercraftRandom_nextInt(var$1, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var$2.$setRainTime($flag + 12000 | 0);\n            $this.$prevThunderingStrength = $this.$thunderingStrength;\n            if (!$this.$worldInfo.$isThundering())\n                $this.$thunderingStrength = $this.$thunderingStrength - 0.01;\n            else\n                $this.$thunderingStrength = $this.$thunderingStrength + 0.01;\n            var$7 = $this.$thunderingStrength;\n            var$8 = 0.0;\n            var$9 = 1.0;\n            $ptr = 2;\n            continue main;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, var$1, var$2, $flag, $j2, $k2, $l2, var$7, var$8, var$9, $ptr);\n    }']
    ]);

patch('nmw_World_canBlockFreeze', [        ['function nmw_World_canBlockFreeze($this, $pos, $noWaterAdj) {\n        var $biome, $f, var$5, $flag, $iblockstate1, $block, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$block = $thread.pop();$iblockstate1 = $thread.pop();$flag = $thread.pop();var$5 = $thread.pop();$f = $thread.pop();$biome = $thread.pop();$noWaterAdj = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBiome($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_Biome_getFloatTemperature($biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            if ($f >= 0.15000000596046448)\n                return 0;\n            var$5 = $pos.$y0;\n            if (var$5 >= 0 && var$5 < 256) {\n                nmw_EnumSkyBlock_$callClinit();\n                $biome = nmw_EnumSkyBlock_BLOCK;\n                $ptr = 3;\n                continue main;\n            }\n            return 0;\n        case 3:\n            $tmp = nmw_World_getLightFor($this, $biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if ($flag >= 10)\n                return 0;\n            $ptr = 4;\n        case 4:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate1 = $tmp;\n            $block = $iblockstate1.$block;\n            if ($block !== nmi_Blocks_WATER && $block !== nmi_Blocks_FLOWING_WATER)\n                return 0;\n            $ptr = 5;\n        case 5:\n            nmb_BlockLiquid_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = nmb_BlockLiquid_LEVEL;\n            $ptr = 6;\n        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($iblockstate1, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            if ($biome.$value)\n                return 0;\n            if (!$noWaterAdj)\n                return 1;\n            $biome = nmum_BlockPos_west($pos);\n            $ptr = 7;\n        case 7:\n            $tmp = nmw_World_isWater($this, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj) {\n                if (0)\n                    return 0;\n                return 1;\n            }\n            $biome = nmum_BlockPos_east($pos);\n            $ptr = 8;\n        case 8:\n            $tmp = nmw_World_isWater($this, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj) {\n                if (0)\n                    return 0;\n                return 1;\n            }\n            $biome = nmum_BlockPos_north($pos);\n            $ptr = 9;\n        case 9:\n            $tmp = nmw_World_isWater($this, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj) {\n                if (0)\n                    return 0;\n                return 1;\n            }\n            $pos = nmum_BlockPos_south($pos);\n            $ptr = 10;\n        case 10:\n            $tmp = nmw_World_isWater($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj ? 0 : 1)\n                return 0;\n            return 1;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $noWaterAdj, $biome, $f, var$5, $flag, $iblockstate1, $block, $ptr);\n    }',
         'function nmw_World_canBlockFreeze($this, $pos, $noWaterAdj) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$noWaterAdj = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$canBlockFreeze($pos, $noWaterAdj);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $noWaterAdj, $ptr);\n    }\n\n    function nmw_World_canBlockFreezeBody($this, $pos, $noWaterAdj) {\n        var $biome, $f, var$5, $flag, $iblockstate1, $block, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$block = $thread.pop();$iblockstate1 = $thread.pop();$flag = $thread.pop();var$5 = $thread.pop();$f = $thread.pop();$biome = $thread.pop();$noWaterAdj = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBiome($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_Biome_getFloatTemperature($biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            if ($f >= 0.15000000596046448)\n                return 0;\n            var$5 = $pos.$y0;\n            if (var$5 >= 0 && var$5 < 256) {\n                nmw_EnumSkyBlock_$callClinit();\n                $biome = nmw_EnumSkyBlock_BLOCK;\n                $ptr = 3;\n                continue main;\n            }\n            return 0;\n        case 3:\n            $tmp = nmw_World_getLightFor($this, $biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if ($flag >= 10)\n                return 0;\n            $ptr = 4;\n        case 4:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate1 = $tmp;\n            $block = $iblockstate1.$block;\n            if ($block !== nmi_Blocks_WATER && $block !== nmi_Blocks_FLOWING_WATER)\n                return 0;\n            $ptr = 5;\n        case 5:\n            nmb_BlockLiquid_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = nmb_BlockLiquid_LEVEL;\n            $ptr = 6;\n        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($iblockstate1, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            if ($biome.$value)\n                return 0;\n            if (!$noWaterAdj)\n                return 1;\n            $biome = nmum_BlockPos_west($pos);\n            $ptr = 7;\n        case 7:\n            $tmp = nmw_World_isWater($this, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj) {\n                if (0)\n                    return 0;\n                return 1;\n            }\n            $biome = nmum_BlockPos_east($pos);\n            $ptr = 8;\n        case 8:\n            $tmp = nmw_World_isWater($this, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj) {\n                if (0)\n                    return 0;\n                return 1;\n            }\n            $biome = nmum_BlockPos_north($pos);\n            $ptr = 9;\n        case 9:\n            $tmp = nmw_World_isWater($this, $biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj) {\n                if (0)\n                    return 0;\n                return 1;\n            }\n            $pos = nmum_BlockPos_south($pos);\n            $ptr = 10;\n        case 10:\n            $tmp = nmw_World_isWater($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $noWaterAdj = $tmp;\n            if (!$noWaterAdj ? 0 : 1)\n                return 0;\n            return 1;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $noWaterAdj, $biome, $f, var$5, $flag, $iblockstate1, $block, $ptr);\n    }']
    ]);

patch('nmw_World_canSnowAt', [        ['function nmw_World_canSnowAt($this, $pos, $checkLight) {\n        var $biome, $f, var$5, $iblockstate1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$iblockstate1 = $thread.pop();var$5 = $thread.pop();$f = $thread.pop();$biome = $thread.pop();$checkLight = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBiome($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_Biome_getFloatTemperature($biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            if ($f >= 0.15000000596046448)\n                return 0;\n            if (!$checkLight)\n                return 1;\n            var$5 = $pos.$y0;\n            if (var$5 >= 0 && var$5 < 256) {\n                nmw_EnumSkyBlock_$callClinit();\n                $biome = nmw_EnumSkyBlock_BLOCK;\n                $ptr = 3;\n                continue main;\n            }\n            return 0;\n        case 3:\n            $tmp = nmw_World_getLightFor($this, $biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $checkLight = $tmp;\n            if ($checkLight >= 10)\n                return 0;\n            $ptr = 4;\n        case 4:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate1 = $tmp;\n            $ptr = 5;\n        case 5:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 6;\n        case 6:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($biome !== nmbm_Material_AIR)\n                return 0;\n            $biome = nmi_Blocks_SNOW_LAYER;\n            $ptr = 7;\n        case 7:\n            $tmp = $biome.$canPlaceBlockAt($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $checkLight = $tmp;\n            if (!$checkLight)\n                return 0;\n            return 1;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $checkLight, $biome, $f, var$5, $iblockstate1, $ptr);\n    }',
         'function nmw_World_canSnowAt($this, $pos, $checkLight) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$checkLight = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$canSnowAt($pos, $checkLight);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $checkLight, $ptr);\n    }\n\n    function nmw_World_canSnowAtBody($this, $pos, $checkLight) {\n        var $biome, $f, var$5, $iblockstate1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$iblockstate1 = $thread.pop();var$5 = $thread.pop();$f = $thread.pop();$biome = $thread.pop();$checkLight = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBiome($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_Biome_getFloatTemperature($biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f = $tmp;\n            if ($f >= 0.15000000596046448)\n                return 0;\n            if (!$checkLight)\n                return 1;\n            var$5 = $pos.$y0;\n            if (var$5 >= 0 && var$5 < 256) {\n                nmw_EnumSkyBlock_$callClinit();\n                $biome = nmw_EnumSkyBlock_BLOCK;\n                $ptr = 3;\n                continue main;\n            }\n            return 0;\n        case 3:\n            $tmp = nmw_World_getLightFor($this, $biome, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $checkLight = $tmp;\n            if ($checkLight >= 10)\n                return 0;\n            $ptr = 4;\n        case 4:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate1 = $tmp;\n            $ptr = 5;\n        case 5:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 6;\n        case 6:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($biome !== nmbm_Material_AIR)\n                return 0;\n            $biome = nmi_Blocks_SNOW_LAYER;\n            $ptr = 7;\n        case 7:\n            $tmp = $biome.$canPlaceBlockAt($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $checkLight = $tmp;\n            if (!$checkLight)\n                return 0;\n            return 1;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $checkLight, $biome, $f, var$5, $iblockstate1, $ptr);\n    }']
    ]);

patch('nmw_World_calculateSkylightSubtracted', [        ['function nmw_World_calculateSkylightSubtracted($this, $partialTicks) {\n        var $f, var$3, $f1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f1 = $thread.pop();var$3 = $thread.pop();$f = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $partialTicks);\n            var$3 = 1.0;\n            $f1 = $f * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($f1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n            $f1 = var$3 - ($f1 * 2.0 + 0.5);\n            $f = 0.0;\n            var$3 = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $f, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n            return (1.0 - (1.0 - $f1) * (1.0 - nmw_World_getRainStrength($this, $partialTicks) * 5.0 / 16.0) * (1.0 - nmw_World_getThunderStrength($this, $partialTicks) * 5.0 / 16.0)) * 11.0 | 0;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $f, var$3, $f1, $ptr);\n    }',
         'function nmw_World_calculateSkylightSubtracted($this, $partialTicks) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$getSunBrightnessFactor($partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return (1.0 - $tmp) *11.0 | 0;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $ptr);\n    }\n\n    function nmw_World_getSunBrightnessFactor($this, $partialTicks) {\n        var $f, var$3, $f1, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$f1 = $thread.pop();var$3 = $thread.pop();$f = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $f = nmw_World_getCelestialAngle($this, $partialTicks);\n            var$3 = 1.0;\n            $f1 = $f * 6.2831854820251465;\n            $ptr = 1;\n        case 1:\n            $tmp = nmum_MathHelper_cos($f1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n            $f1 = var$3 - ($f1 * 2.0 + 0.5);\n            $f = 0.0;\n            var$3 = 1.0;\n            $ptr = 2;\n        case 2:\n            $tmp = nmum_MathHelper_clamp($f1, $f, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $f1 = $tmp;\n        return (1.0 - $f1) * (1.0 - nmw_World_getRainStrength($this, $partialTicks) * 5.0 / 16.0) * (1.0 - nmw_World_getThunderStrength($this, $partialTicks) * 5.0 / 16.0);\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $f, var$3, $f1, $ptr);\n    }']
    ]);

patch('nmw_World_isDaytime', [        ['function nmw_World_isDaytime($this) {\n        return $this.$skylightSubtracted >= 4 ? 0 : 1;\n    }',
         'function nmw_World_isDaytime($this) {\n        return $this.$provider.$isDaytime();\n    }']
    ]);

patch('nmw_World_getSeed', [        ['function nmw_World_getSeed($this) {\n        return $this.$worldInfo.$getSeed0();\n    }',
         'function nmw_World_getSeed($this) {\n        return $this.$provider.$getSeed();\n    }']
    ]);

patch('nmw_World_getWorldTime', [        ['function nmw_World_getWorldTime($this) {\n        return $this.$worldInfo.$getWorldTime();\n    }',
         'function nmw_World_getWorldTime($this) {\n        return $this.$provider.$getWorldTime();\n    }']
    ]);

patch('nmw_World_setWorldTime', [        ['function nmw_World_setWorldTime($this, $time) {\n        $this.$worldInfo.$setWorldTime($time);\n    }',
         'function nmw_World_setWorldTime($this, $time) {\n        $this.$provider.$setWorldTime($time);\n    }']
    ]);

patch('nmw_World_setSpawnPoint', [        ['function nmw_World_setSpawnPoint($this, $pos) {\n        $this.$worldInfo.$setSpawn($pos);\n    }',
         'function nmw_World_setSpawnPoint($this, $pos) {\n        $this.$provider.$setSpawnPoint($pos);\n    }']
    ]);

patch('nmw_World_setAllowedSpawnTypes', [        ['function nmw_World_setAllowedSpawnTypes($this, $hostile, $peaceful) {\n        $this.$spawnHostileMobs = $hostile;\n        $this.$spawnPeacefulMobs = $peaceful;\n    }',
         'function nmw_World_setAllowedSpawnTypes($this, $hostile, $peaceful) {\n        $this.$provider.$setAllowedSpawnTypes($hostile, $peaceful);\n    }']
    ]);

patch('nmw_World_getActualHeight', [        ['function nmw_World_getActualHeight($this) {\n        return !$this.$provider.$hasNoSky ? 256 : 128;\n    }',
         'function nmw_World_getActualHeight($this) {\n        return $this.$provider.$getActualHeight();\n    }']
    ]);

patch('nmw_World_getHorizon', [        ['function nmw_World_getHorizon($this) {\n        var var$1;\n        var$1 = $this.$worldInfo.$getTerrainType();\n        nmw_WorldType_$callClinit();\n        return var$1 !== nmw_WorldType_FLAT ? 63.0 : 0.0;\n    }',
         'function nmw_World_getHorizon($this) {\n        return $this.$provider.$getHorizon();\n    }']
    ]);

patch('nmw_World_isBlockinHighHumidity', [        ['function nmw_World_isBlockinHighHumidity($this, $pos) {\n        var $biome, var$3, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$3 = $thread.pop();$biome = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBiome($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_Biome_isHighHumidity($biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            return var$3;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $biome, var$3, $ptr);\n    }',
         'function nmw_World_isBlockinHighHumidity($this, $pos) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$provider.$isBlockHighHumidity($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $ptr);\n    }']
    ]);

patch('nmw_World_getSpawnPoint', [        ['        case 0:\n            $blockpos1 = new nmum_BlockPos;\n            nmum_Vec3i__init_($blockpos1, $this.$worldInfo.$getSpawnX(), $this.$worldInfo.$getSpawnY(), $this.$worldInfo.$getSpawnZ());',
         '        case 0:\n            $blockpos1 = $this.$provider.$getSpawnPoint();']
    ]);

patch('nmw_World_getCelestialAngle', [        ['return $this.$provider.$calculateCelestialAngle($this.$worldInfo.$getWorldTime(), $partialTicks);',
         'return $this.$provider.$calculateCelestialAngle($this.$getWorldTime(), $partialTicks);']
    ]);

patch('nmw_World_getMoonPhase', [        ['return nmw_WorldProvider_getMoonPhase($this.$provider, $this.$worldInfo.$getWorldTime());',
         'return nmw_WorldProvider_getMoonPhase($this.$provider, $this.$getWorldTime());']
    ]);

patch('nmw_WorldProvider_canDropChunk', [        ['function nmw_WorldProvider_canDropChunk($this, $x, $z) {\n        return 1;\n    }',
         'function nmw_WorldProvider_canDropChunk($this, $x, $z) {\n        return 1;\n    }\n\n    function nmw_WorldProvider_isDaytime($this) {\n        return $this.$worldObj8.$skylightSubtracted >= 4 ? 0 : 1;\n    }\n\n    function nmw_WorldProvider_getSeed($this) {\n        return $this.$worldObj8.$worldInfo.$getSeed0();\n    }\n\n    function nmw_WorldProvider_getWorldTime($this) {\n        return $this.$worldObj8.$worldInfo.$getWorldTime();\n    }\n\n    function nmw_WorldProvider_setWorldTime($this, $time) {\n        $this.$worldObj8.$worldInfo.$setWorldTime($time);\n    }\n\n    function nmw_WorldProvider_setSpawnPoint($this, $pos) {\n        $this.$worldObj8.$worldInfo.$setSpawn($pos);\n    }\n\n    function nmw_WorldProvider_setAllowedSpawnTypes($this, $hostile, $peaceful) {\n        $this.$worldObj8.$spawnHostileMobs = $hostile;\n        $this.$worldObj8.$spawnPeacefulMobs = $peaceful;\n    }\n\n    function nmw_WorldProvider_getActualHeight($this) {\n        return $this.$hasNoSky ? 128 : 256;\n    }\n\n    function nmw_WorldProvider_getHorizon($this) {\n        var var$1;\n        var$1 = $this.$worldObj8.$worldInfo.$getTerrainType();\n        nmw_WorldType_$callClinit();\n        return var$1 !== nmw_WorldType_FLAT ? 63.0 : 0.0;\n    }\n\n    function nmw_WorldProvider_getSpawnPoint($this) {\n        var $blockpos;\n        $blockpos = new nmum_BlockPos;\n        nmum_Vec3i__init_($blockpos, $this.$worldObj8.$worldInfo.$getSpawnX(), $this.$worldObj8.$worldInfo.$getSpawnY(), $this.$worldObj8.$worldInfo.$getSpawnZ());\n        return $blockpos;\n    }\n\n    function nmw_WorldProvider_calculateInitialWeather($this) {\n        $this.$worldObj8.$calculateInitialWeatherBody();\n    }\n\n    function nmw_WorldProvider_getCurrentMoonPhaseFactor($this) {\n        return $this.$worldObj8.$getCurrentMoonPhaseFactorBody();\n    }\n\n    function nmw_WorldProvider_getBiomeForCoords($this, $pos) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$worldObj8.$getBiomeForCoordsBody($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $ptr);\n    }\n\n    function nmw_WorldProvider_getSunBrightnessFactor($this, $partialTicks) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$worldObj8.$getSunBrightnessFactor($partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $ptr);\n    }\n\n    function nmw_WorldProvider_getSunBrightness($this, $p_72971_1_) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$p_72971_1_ = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$worldObj8.$getSunBrightnessBody($p_72971_1_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $p_72971_1_, $ptr);\n    }\n\n    function nmw_WorldProvider_getSkyColor($this, $entityIn, $partialTicks) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$partialTicks = $thread.pop();$entityIn = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$worldObj8.$getSkyColorBody($entityIn, $partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $entityIn, $partialTicks, $ptr);\n    }\n\n    function nmw_WorldProvider_getStarBrightness($this, $partialTicks) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$partialTicks = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$worldObj8.$getStarBrightnessBody($partialTicks);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $partialTicks, $ptr);\n    }\n\n    function nmw_WorldProvider_canBlockFreeze($this, $pos, $noWaterAdj) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$noWaterAdj = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$worldObj8.$canBlockFreezeBody($pos, $noWaterAdj);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $noWaterAdj, $ptr);\n    }\n\n    function nmw_WorldProvider_canSnowAt($this, $pos, $checkLight) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$checkLight = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $tmp = $this.$worldObj8.$canSnowAtBody($pos, $checkLight);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $checkLight, $ptr);\n    }\n\n    function nmw_WorldProvider_updateWeather($this) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $this.$worldObj8.$updateWeatherBody();\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $ptr);\n    }\n\n    function nmw_WorldProvider_isBlockHighHumidity($this, $pos) {\n        var $biome, var$3, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$3 = $thread.pop();$biome = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmw_World_getBiome($this.$worldObj8, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $biome = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmwb_Biome_isHighHumidity($biome);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            return var$3;\n        default: $rt_invalidPointer();\n        }}\n        $rt_nativeThread().push($this, $pos, $biome, var$3, $ptr);\n    }']
    ]);



    /* batch15b: register the delegation family on the prototypes at world
     * construction — the integrated-server worker never runs the page
     * epilogue (no DOM to source it from), so this must live in the payload. */

patch('nmw_World__init_', [
        ['function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        var var$5, var$6, var$7, var$8, $ptr, $tmp;',
         'function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        var var$5, var$6, var$7, var$8, $ptr, $tmp;\n        if (typeof nmw_World_getBiomeForCoordsBody === \'function\') nmw_World.prototype.$getBiomeForCoordsBody = $rt_wrapFunction1(nmw_World_getBiomeForCoordsBody);\n        if (typeof nmw_World_getSunBrightnessBody === \'function\') nmw_World.prototype.$getSunBrightnessBody = $rt_wrapFunction1(nmw_World_getSunBrightnessBody);\n        if (typeof nmw_World_getSkyColorBody === \'function\') nmw_World.prototype.$getSkyColorBody = $rt_wrapFunction2(nmw_World_getSkyColorBody);\n        if (typeof nmw_World_getCurrentMoonPhaseFactorBody === \'function\') nmw_World.prototype.$getCurrentMoonPhaseFactorBody = $rt_wrapFunction0(nmw_World_getCurrentMoonPhaseFactorBody);\n        if (typeof nmw_World_getStarBrightnessBody === \'function\') nmw_World.prototype.$getStarBrightnessBody = $rt_wrapFunction1(nmw_World_getStarBrightnessBody);\n        if (typeof nmw_World_calculateInitialWeatherBody === \'function\') nmw_World.prototype.$calculateInitialWeatherBody = $rt_wrapFunction0(nmw_World_calculateInitialWeatherBody);\n        if (typeof nmw_World_updateWeatherBody === \'function\') nmw_World.prototype.$updateWeatherBody = $rt_wrapFunction0(nmw_World_updateWeatherBody);\n        if (typeof nmw_World_canBlockFreezeBody === \'function\') nmw_World.prototype.$canBlockFreezeBody = $rt_wrapFunction2(nmw_World_canBlockFreezeBody);\n        if (typeof nmw_World_canSnowAtBody === \'function\') nmw_World.prototype.$canSnowAtBody = $rt_wrapFunction2(nmw_World_canSnowAtBody);\n        if (typeof nmw_World_getSunBrightnessFactor === \'function\') nmw_World.prototype.$getSunBrightnessFactor = $rt_wrapFunction1(nmw_World_getSunBrightnessFactor);\n        if (typeof nmw_WorldProvider_isDaytime === \'function\') nmw_WorldProvider.prototype.$isDaytime = $rt_wrapFunction0(nmw_WorldProvider_isDaytime);\n        if (typeof nmw_WorldProvider_getSeed === \'function\') nmw_WorldProvider.prototype.$getSeed = $rt_wrapFunction0(nmw_WorldProvider_getSeed);\n        if (typeof nmw_WorldProvider_getWorldTime === \'function\') nmw_WorldProvider.prototype.$getWorldTime = $rt_wrapFunction0(nmw_WorldProvider_getWorldTime);\n        if (typeof nmw_WorldProvider_setWorldTime === \'function\') nmw_WorldProvider.prototype.$setWorldTime = $rt_wrapFunction1(nmw_WorldProvider_setWorldTime);\n        if (typeof nmw_WorldProvider_setSpawnPoint === \'function\') nmw_WorldProvider.prototype.$setSpawnPoint = $rt_wrapFunction1(nmw_WorldProvider_setSpawnPoint);\n        if (typeof nmw_WorldProvider_setAllowedSpawnTypes === \'function\') nmw_WorldProvider.prototype.$setAllowedSpawnTypes = $rt_wrapFunction2(nmw_WorldProvider_setAllowedSpawnTypes);\n        if (typeof nmw_WorldProvider_getActualHeight === \'function\') nmw_WorldProvider.prototype.$getActualHeight = $rt_wrapFunction0(nmw_WorldProvider_getActualHeight);\n        if (typeof nmw_WorldProvider_getHorizon === \'function\') nmw_WorldProvider.prototype.$getHorizon = $rt_wrapFunction0(nmw_WorldProvider_getHorizon);\n        if (typeof nmw_WorldProvider_getSpawnPoint === \'function\') nmw_WorldProvider.prototype.$getSpawnPoint = $rt_wrapFunction0(nmw_WorldProvider_getSpawnPoint);\n        if (typeof nmw_WorldProvider_calculateInitialWeather === \'function\') nmw_WorldProvider.prototype.$calculateInitialWeather = $rt_wrapFunction0(nmw_WorldProvider_calculateInitialWeather);\n        if (typeof nmw_WorldProvider_getCurrentMoonPhaseFactor === \'function\') nmw_WorldProvider.prototype.$getCurrentMoonPhaseFactor = $rt_wrapFunction0(nmw_WorldProvider_getCurrentMoonPhaseFactor);\n        if (typeof nmw_WorldProvider_getBiomeForCoords === \'function\') nmw_WorldProvider.prototype.$getBiomeForCoords = $rt_wrapFunction1(nmw_WorldProvider_getBiomeForCoords);\n        if (typeof nmw_WorldProvider_getSunBrightnessFactor === \'function\') nmw_WorldProvider.prototype.$getSunBrightnessFactor = $rt_wrapFunction1(nmw_WorldProvider_getSunBrightnessFactor);\n        if (typeof nmw_WorldProvider_getSunBrightness === \'function\') nmw_WorldProvider.prototype.$getSunBrightness = $rt_wrapFunction1(nmw_WorldProvider_getSunBrightness);\n        if (typeof nmw_WorldProvider_getSkyColor === \'function\') nmw_WorldProvider.prototype.$getSkyColor = $rt_wrapFunction2(nmw_WorldProvider_getSkyColor);\n        if (typeof nmw_WorldProvider_getStarBrightness === \'function\') nmw_WorldProvider.prototype.$getStarBrightness = $rt_wrapFunction1(nmw_WorldProvider_getStarBrightness);\n        if (typeof nmw_WorldProvider_canBlockFreeze === \'function\') nmw_WorldProvider.prototype.$canBlockFreeze = $rt_wrapFunction2(nmw_WorldProvider_canBlockFreeze);\n        if (typeof nmw_WorldProvider_canSnowAt === \'function\') nmw_WorldProvider.prototype.$canSnowAt = $rt_wrapFunction2(nmw_WorldProvider_canSnowAt);\n        if (typeof nmw_WorldProvider_updateWeather === \'function\') nmw_WorldProvider.prototype.$updateWeather = $rt_wrapFunction0(nmw_WorldProvider_updateWeather);\n        if (typeof nmw_WorldProvider_isBlockHighHumidity === \'function\') nmw_WorldProvider.prototype.$isBlockHighHumidity = $rt_wrapFunction1(nmw_WorldProvider_isBlockHighHumidity);\n        if (typeof nmw_World_getWorldTime === \'function\') nmw_World.prototype.$getWorldTime = $rt_wrapFunction0(nmw_World_getWorldTime);']
    ]);

    /* batch15c: WorldClient constructs setSpawnPoint before registerWorld,
     * but the Forge provider defaults read provider.worldObj — run
     * registerWorld first so the provider is attached (end state unchanged). */

patch('nmcm_WorldClient__init_', [
        ['            $this.$worldInfo.$setDifficulty($difficulty);\n            $settings = new nmum_BlockPos;\n            nmum_Vec3i__init_($settings, 8, 64, 8);\n            nmw_World_setSpawnPoint($this, $settings);\n            $settings = $this.$provider;\n            $ptr = 8;\n        case 8:\n            nmw_WorldProvider_registerWorld($settings, $this);\n            if ($rt_suspending()) {\n                break main;\n            }',
         '            $this.$worldInfo.$setDifficulty($difficulty);\n            $settings = $this.$provider;\n            $ptr = 8;\n        case 8:\n            nmw_WorldProvider_registerWorld($settings, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $settings = new nmum_BlockPos;\n            nmum_Vec3i__init_($settings, 8, 64, 8);\n            nmw_World_setSpawnPoint($this, $settings);']
    ]);

    /* batch16: Forge World/Block/Entity surface — setBlockState captures
     * a BlockSnapshot while captureBlockSnapshots is set and routes the
     * notify tail through the new markAndNotifyBlock split; removeTileEntity
     * ends with the neighbor notify (fresh func_175666_e — tree-shaken from
     * the client); onEntityAdded/Removed drive Entity.onAddedToWorld/
     * onRemovedFromWorld; the Block onNeighborChange/getWeakChanges defaults
     * and the Entity flag accessors register from World.__init__ so the
     * worker sees them too. */

patch('nmw_World_setBlockState0', [        ['var $chunk, $block, $iblockstate, var$7, var$8, $ptr, $tmp;',
         'var $chunk, $block, $iblockstate, $blockSnapshot, var$7, var$8, $ptr, $tmp;'],
        ['$ptr = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();$iblockstate = $thread.pop();$block = $thread.pop();$chunk = $thread.pop();$flags = $thread.pop();$newState = $thread.pop();$pos = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();$blockSnapshot = $thread.pop();$iblockstate = $thread.pop();$block = $thread.pop();$chunk = $thread.pop();$flags = $thread.pop();$newState = $thread.pop();$pos = $thread.pop();$this = $thread.pop();'],
        ['$rt_nativeThread().push($this, $pos, $newState, $flags, $chunk, $block, $iblockstate, var$7, var$8, $ptr);',
         '$rt_nativeThread().push($this, $pos, $newState, $flags, $chunk, $block, $iblockstate, $blockSnapshot, var$7, var$8, $ptr);'],
        ['                if ($chunk === nmw_WorldType_DEBUG_WORLD)\n                    return 0;\n            }\n            $ptr = 1;',
         '                if ($chunk === nmw_WorldType_DEBUG_WORLD)\n                    return 0;\n            }\n            $blockSnapshot = null;\n            $ptr = 1;'],
        ['            if ($iblockstate === null)\n                return 0;\n            $ptr = 3;',
         '            if ($iblockstate === null)\n                return 0;\n            if ($this.$captureBlockSnapshots && !$this.$isRemote) {\n                $blockSnapshot = forgejsMakeBlockSnapshot($this, $pos, $iblockstate, $flags);\n                if ($this.$capturedBlockSnapshots === null)\n                    $this.$capturedBlockSnapshots = [];\n                $this.$capturedBlockSnapshots.push($blockSnapshot);\n            }\n            $ptr = 3;'],
        ['            a: {\n                if ($flags & 2) {\n                    if (!$this.$isRemote)\n                        break a;\n                    if (!($flags & 4))\n                        break a;\n                }\n                var$7 = $this.$isRemote;\n                if (!var$7 && $flags & 1) {\n                    $chunk = $iblockstate.$block;\n                    $flags = 1;\n                    $ptr = 9;\n                    continue main;\n                }\n                if (!var$7 && !($flags & 16)) {\n                    $ptr = 12;\n                    continue main;\n                }\n                return 1;\n            }\n            $ptr = 8;\n            continue main;',
         '            if ($blockSnapshot !== null)\n                return 1;\n            $ptr = 14;\n            continue main;'],
        ['            b: {\n                if ($flags & 2) {\n                    if (!$this.$isRemote)\n                        break b;\n                    if (!($flags & 4))\n                        break b;\n                }\n                var$7 = $this.$isRemote;\n                if (!var$7 && $flags & 1) {\n                    $chunk = $iblockstate.$block;\n                    $flags = 1;\n                    $ptr = 9;\n                    continue main;\n                }\n                if (!var$7 && !($flags & 16)) {\n                    $ptr = 12;\n                    continue main;\n                }\n                return 1;\n            }\n            $ptr = 8;',
         '            if ($blockSnapshot !== null)\n                return 1;\n            $ptr = 14;\n            continue main;'],
        ['        case 8:\n            $tmp = nmwc_Chunk_isPopulated($chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            if (var$7) {\n                $ptr = 11;\n                continue main;\n            }\n            var$7 = $this.$isRemote;\n            if (!var$7 && $flags & 1) {\n                $chunk = $iblockstate.$block;\n                $flags = 1;\n                $ptr = 9;\n                continue main;\n            }\n            if (!var$7 && !($flags & 16)) {\n                $ptr = 12;\n                continue main;\n            }\n            return 1;\n        case 9:\n            nmw_World_notifyNeighborsRespectDebug($this, $pos, $chunk, $flags);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 10;\n        case 10:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_hasComparatorInputOverride($newState);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flags = $tmp;\n            if (!$flags)\n                return 1;\n            $ptr = 13;\n            continue main;\n        case 11:\n            nmw_World_notifyBlockUpdate($this, $pos, $iblockstate, $newState, $flags);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $this.$isRemote;\n            if (!var$7 && $flags & 1) {\n                $chunk = $iblockstate.$block;\n                $flags = 1;\n                $ptr = 9;\n                continue main;\n            }\n            if (!var$7 && !($flags & 16)) {\n                $ptr = 12;\n                continue main;\n            }\n            return 1;\n        case 12:\n            nmw_World_func_190522_c($this, $pos, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return 1;\n        case 13:\n            nmw_World_updateComparatorOutputLevel($this, $pos, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return 1;\n',
         '        case 14:\n            nmw_World_markAndNotifyBlock($this, $pos, $chunk, $iblockstate, $newState, $flags);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return 1;\n']
    ]);

patch('nmw_World_removeTileEntity', [        ['var $tileentity2, var$3, $ptr, $tmp;',
         'var $tileentity2, $list, var$3, $ptr, $tmp;'],
        ['$ptr = $thread.pop();var$3 = $thread.pop();$tileentity2 = $thread.pop();$pos = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();var$3 = $thread.pop();$list = $thread.pop();$tileentity2 = $thread.pop();$pos = $thread.pop();$this = $thread.pop();'],
        ['$rt_nativeThread().push($this, $pos, $tileentity2, var$3, $ptr);',
         '$rt_nativeThread().push($this, $pos, $tileentity2, $list, var$3, $ptr);'],
        ['$pos = $this.$addedTileEntityList;',
         '$list = $this.$addedTileEntityList;'],
        ['iudfo_ObjectArrayList_remove($pos, $tileentity2);',
         'iudfo_ObjectArrayList_remove($list, $tileentity2);'],
        ['            $tileentity2.$removeTileEntity($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '            $tileentity2.$removeTileEntity($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 9;\n            continue main;'],
        ['            iudfo_ObjectArrayList_remove($list, $tileentity2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '            iudfo_ObjectArrayList_remove($list, $tileentity2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 9;\n            continue main;'],
        ['        default: $rt_invalidPointer();',
         '        case 9:\n            $tmp = nmw_World_getBlockState($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 10;\n        case 10:\n            nmw_World_func_175666_e($this, $pos, $tmp.$block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;\n        default: $rt_invalidPointer();']
    ]);

patch('nmw_World_onEntityAdded', [        ['            $i = 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0)\n                return;',
         '            $i = 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0) {\n                $entityIn.$onAddedToWorld();\n                return;\n            }'],
        ['            $i = $i + 1 | 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0)\n                return;',
         '            $i = $i + 1 | 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0) {\n                $entityIn.$onAddedToWorld();\n                return;\n            }']
    ]);

patch('nmw_World_onEntityRemoved', [        ['            $i = 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0)\n                return;',
         '            $i = 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0) {\n                $entityIn.$onRemovedFromWorld();\n                return;\n            }'],
        ['            $i = $i + 1 | 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0)\n                return;',
         '            $i = $i + 1 | 0;\n            var$3 = $this.$eventListeners;\n            if ($i >= var$3.$size0) {\n                $entityIn.$onRemovedFromWorld();\n                return;\n            }']
    ]);

patch('nmw_World__init_', [        ['function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        var var$5, var$6, var$7, var$8, $ptr, $tmp;',
         'function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        var var$5, var$6, var$7, var$8, $ptr, $tmp;\n        nmb_Block.prototype.$onNeighborChange = function ($world, $pos, $neighbor) {};\n        nmb_Block.prototype.$getWeakChanges = function ($world, $pos) { return false; };\n        nme_Entity.prototype.$onAddedToWorld = function () { this.$isAddedToWorld0 = true; };\n        nme_Entity.prototype.$onRemovedFromWorld = function () { this.$isAddedToWorld0 = false; };\n        nme_Entity.prototype.$isAddedToWorld = function () { return this.$isAddedToWorld0 === true; };']
    ]);

    /* batch17: Forge World surface — removeErroringEntities/
     * removeErroringTileEntities branches in updateEntities\u2019 three
     * crash paths (@@1587/1708), MAX_ENTITY_RADIUS replacing the eight
     * AABB literals (@@2791/2847), and ForgeHooks.getPlayerVisibilityDistance
     * in getNearestAttackablePlayer0 (@@3208); forgejsTickBridge carries
     * the flag reads and the PlayerEvent.Visibility post into both realms. */

patch('nmw_World_updateEntities', [        ['        case 8:\n            $entity.$addEntityCrashInfo($crashreportcategory);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rt_throw(nmu_ReportedException__init_($crashreport));\n        case 9:\n            nmc_CrashReportCategory_addCrashSection($crashreportcategory, $tileentity1, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rt_throw(nmu_ReportedException__init_($crashreport));\n',
         '        case 8:\n            $entity.$addEntityCrashInfo($crashreportcategory);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmc_CrashReport_getCompleteReport($crashreport);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (forgejsTickBridge()?.removeErroringTick(\'removeErroringEntities\', $tmp)) {\n                nmw_World_removeEntity($this, $entity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($entity.$isDead) {\n                    $tileentity1 = $this.$weatherEffects;\n                    $k = $i + (-1) | 0;\n                    $ptr = 10;\n                    continue main;\n                }\n                $k = $i;\n                $i = $k + 1 | 0;\n                $tileentity1 = $this.$weatherEffects;\n                if ($i < $tileentity1.$size4) {\n                    $ptr = 2;\n                    continue main;\n                }\n                $tileentity1 = $this.$loadedEntityList;\n                $chunk = $this.$unloadedEntityList;\n                $ptr = 1;\n                continue main;\n            } else {\n                $rt_throw(nmu_ReportedException__init_($crashreport));\n            }\n        case 9:\n            nmc_CrashReportCategory_addCrashSection($crashreportcategory, $tileentity1, $chunk);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmc_CrashReport_getCompleteReport($crashreport);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (forgejsTickBridge()?.removeErroringTick(\'removeErroringEntities\', $tmp)) {\n                nmw_World_removeEntity($this, $entity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($entity.$isDead) {\n                    $tileentity1 = $this.$weatherEffects;\n                    $k = $i + (-1) | 0;\n                    $ptr = 10;\n                    continue main;\n                }\n                $k = $i;\n                $i = $k + 1 | 0;\n                $tileentity1 = $this.$weatherEffects;\n                if ($i < $tileentity1.$size4) {\n                    $ptr = 2;\n                    continue main;\n                }\n                $tileentity1 = $this.$loadedEntityList;\n                $chunk = $this.$unloadedEntityList;\n                $ptr = 1;\n                continue main;\n            } else {\n                $rt_throw(nmu_ReportedException__init_($crashreport));\n            }\n'],
        ['        case 35:\n            $entity2.$addEntityCrashInfo($crashreportcategory1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rt_throw(nmu_ReportedException__init_($crashreport1));\n',
         '        case 35:\n            $entity2.$addEntityCrashInfo($crashreportcategory1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmc_CrashReport_getCompleteReport($crashreport1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (forgejsTickBridge()?.removeErroringTick(\'removeErroringEntities\', $tmp)) {\n                nmw_World_removeEntity($this, $entity2);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($entity2.$isDead) {\n                    $l1 = $entity2.$chunkCoordX;\n                    $i2 = $entity2.$chunkCoordZ;\n                    if ($entity2.$addedToChunk) {\n                        $i = 1;\n                        $ptr = 32;\n                        continue main;\n                    }\n                    $tileentity1 = $this.$loadedEntityList;\n                    $i = $i1 + (-1) | 0;\n                    $ptr = 30;\n                    continue main;\n                }\n                $i1 = $i1 + 1 | 0;\n                $tileentity1 = $this.$loadedEntityList;\n                if ($i1 < $tileentity1.$size4) {\n                    $ptr = 18;\n                    continue main;\n                }\n                $tileentity1 = $this.$tileEntitiesToBeRemoved;\n                $ptr = 17;\n                continue main;\n            } else {\n                $rt_throw(nmu_ReportedException__init_($crashreport1));\n            }\n'],
        ['        case 52:\n            nmt_TileEntity_addInfoToCrashReport($tileentity, $crashreportcategory2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rt_throw(nmu_ReportedException__init_($crashreport2));\n',
         '        case 52:\n            nmt_TileEntity_addInfoToCrashReport($tileentity, $crashreportcategory2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmc_CrashReport_getCompleteReport($crashreport2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (forgejsTickBridge()?.removeErroringTick(\'removeErroringTileEntities\', $tmp)) {\n                nmt_TileEntity_invalidate($tileentity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = nmt_TileEntity_getPos($tileentity);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                nmw_World_removeTileEntity($this, $tmp);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tileentity.$tileEntityInvalid) {\n                    $ptr = 36;\n                    continue main;\n                }\n                $ptr = 23;\n                continue main;\n            } else {\n                $rt_throw(nmu_ReportedException__init_($crashreport2));\n            }\n']
    ]);

patch('nmw_World_getEntitiesInAABBexcluding', [        ['- 2.0) / 16.0',
         '- nmw_World.MAX_ENTITY_RADIUS) / 16.0', 3],
        ['+ 2.0) / 16.0',
         '+ nmw_World.MAX_ENTITY_RADIUS) / 16.0', 3]
    ]);

patch('nmw_World_getEntitiesWithinAABB0', [        ['- 2.0) / 16.0',
         '- nmw_World.MAX_ENTITY_RADIUS) / 16.0', 3],
        ['+ 2.0) / 16.0',
         '+ nmw_World.MAX_ENTITY_RADIUS) / 16.0', 3]
    ]);

patch('nmw_World__init_', [        ['function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        var var$5, var$6, var$7, var$8, $ptr, $tmp;',
         'function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        var var$5, var$6, var$7, var$8, $ptr, $tmp;\n        nmw_World.MAX_ENTITY_RADIUS = 2.0;']
    ]);

patch('nmw_World_getNearestAttackablePlayer0', [        ['            $maxYDistance = $maxYDistance * (cgcb_MoreObjects_firstNonNull(var$20, jl_Double_valueOf(1.0))).$value17;',
         '            $maxYDistance = $maxYDistance * (cgcb_MoreObjects_firstNonNull(var$20, jl_Double_valueOf(1.0))).$value17;\n            $maxYDistance = forgejsTickBridge()?.getPlayerVisibilityDistance($entityplayer1, $maxYDistance, var$12 < 0 ? -jl_Math_sqrt(var$13) : jl_Math_sqrt(var$13)) ?? $maxYDistance;']
    ]);
    /* batch18: DEFER wave — EntityItem pickup clone + ItemPickupEvent
     * (clone captured at both entry tails, onItemPickup moved into the
     * emptied branch per Forge), updateActiveHand canContinueUsing/onItemUseTick,
     * setPosition isAddedToWorld gates, and the World.__init__ method regs. */
    patch('nmei_EntityItem_onCollideWithPlayer', [['var $itemstack, $item, $i, var$5, var$6, var$7, $ptr, $tmp;',
        'var $itemstack, $item, $i, var$5, var$6, var$7, $clone, $ptr, $tmp;'],
        ['$rt_nativeThread().push($this, $entityIn, $itemstack, $item, $i, var$5, var$6, var$7, $ptr);',
        '$rt_nativeThread().push($this, $entityIn, $itemstack, $item, $i, var$5, var$6, var$7, $clone, $ptr);'],
        ['$ptr = $thread.pop();var$7 = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();$i = $thread.pop();$item = $thread.pop();$itemstack = $thread.pop();$entityIn = $thread.pop();$this = $thread.pop();',
        '$ptr = $thread.pop();$clone = $thread.pop();var$7 = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();$i = $thread.pop();$item = $thread.pop();$itemstack = $thread.pop();$entityIn = $thread.pop();$this = $thread.pop();'],
        ['            var$6 = $entityIn.$inventory;',
        '            var$6 = $entityIn.$inventory;\n            $tmp = nmi_ItemStack_copy($itemstack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $clone = $tmp;', 3],
        ['            var$7 = $tmp;\n            if (!var$7)\n                return;\n            $ptr = 5;',
        '            var$7 = $tmp;\n            if (!var$7)\n                return;\n            $tmp = nmi_ItemStack_func_190916_E($clone);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            $tmp = nmei_EntityItem_getEntityItem($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmi_ItemStack_func_190916_E($tmp);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = var$7 - $tmp | 0;\n            $tmp = nmi_ItemStack_func_190920_e($clone, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = forgejsEntityBridge()?.onPlayerItemPickup($entityIn, $this, $clone);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 5;'],
        ['        case 5:\n            $entityIn.$onItemPickup($this, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 6;',
        '        case 5:\n            $ptr = 6;'],
        ['        case 11:\n            nme_Entity_setDead($this);',
        '        case 11:\n            $entityIn.$onItemPickup($this, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nme_Entity_setDead($this);']]);
    patch('nme_EntityLivingBase_updateActiveHand', [['            $itemstack = $tmp;\n            var$3 = $this.$activeItemStack;',
        '            $itemstack = $tmp;\n            $tmp = forgejsEntityBridge()?.canContinueUsing($this.$activeItemStack, $itemstack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp)\n                $this.$activeItemStack = $itemstack;\n            var$3 = $this.$activeItemStack;'],
        ['            if ($itemstack !== var$3) {\n                $ptr = 4;\n                continue main;\n            }\n            var$4 = $this.$activeItemStackUseCount;',
        '            if ($itemstack !== var$3) {\n                $ptr = 4;\n                continue main;\n            }\n            $tmp = nmi_ItemStack_func_190926_b($this.$activeItemStack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $tmp = forgejsEntityBridge()?.onItemUseTick($this, $this.$activeItemStack, $this.$activeItemStackUseCount);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined)\n                    $this.$activeItemStackUseCount = $tmp;\n                if ($this.$activeItemStackUseCount > 0) {\n                    $tmp = nmi_ItemStack_getItem($this.$activeItemStack);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    if (typeof $tmp.$onUsingTick === \'function\') {\n                        $tmp.$onUsingTick($this.$activeItemStack, $this, $this.$activeItemStackUseCount);\n                        if ($rt_suspending()) {\n                            break main;\n                        }\n                    }\n                }\n            }\n            var$4 = $this.$activeItemStackUseCount;']]);
    patch('nme_Entity_setPosition', [['            $this.$posX = $x;\n            $this.$posY = $y;\n            $this.$posZ = $z;\n            $f = $this.$width1 / 2.0;',
        '            $this.$posX = $x;\n            $this.$posY = $y;\n            $this.$posZ = $z;\n            if ($this.$isAddedToWorld() && !$this.$world0.$isRemote) {\n                $tmp = nmw_World_updateEntityWithOptionalForce($this.$world0, $this, 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $f = $this.$width1 / 2.0;']]);
    patch('nme_Entity_resetPositionToBB', [['            $this.$posX = ($axisalignedbb.$minX + $axisalignedbb.$maxX) / 2.0;\n            $this.$posY = $axisalignedbb.$minY;\n            $this.$posZ = ($axisalignedbb.$minZ + $axisalignedbb.$maxZ) / 2.0;\n            return;',
        '            $this.$posX = ($axisalignedbb.$minX + $axisalignedbb.$maxX) / 2.0;\n            $this.$posY = $axisalignedbb.$minY;\n            $this.$posZ = ($axisalignedbb.$minZ + $axisalignedbb.$maxZ) / 2.0;\n            if ($this.$isAddedToWorld() && !$this.$world0.$isRemote) {\n                $tmp = nmw_World_updateEntityWithOptionalForce($this.$world0, $this, 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            return;']]);
    patch('nmw_World__init_', [['function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {',
        'function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        nmb_Block.prototype.$isLadder = nmb_Block_isLadder;\n        nmb_BlockLadder.prototype.$isLadder = nmb_BlockLadder_isLadder;']]);
    /* batch19: getExpDrop family — xp moved out of the three vanilla drop
     * fns into injected getExpDrop overrides, tryHarvestBlock posts
     * BreakEvent at entry (cancel = -1) and drops the returned exp on
     * every flag1 exit, World.__init__ binds the prototypes. */
    patch('nmsm_PlayerInteractionManager_tryHarvestBlock', [['var $iblockstate, $itemstack, $tileentity, $block, var$6, $flag1, $flag, $itemstack2, $itemstack1, var$11, $ptr, $tmp;',
        'var $iblockstate, $itemstack, $tileentity, $block, var$6, $flag1, $flag, $itemstack2, $itemstack1, var$11, $exp, $ptr, $tmp;'],
        ['$ptr = $thread.pop();var$11 = $thread.pop();',
        '$ptr = $thread.pop();$exp = $thread.pop();var$11 = $thread.pop();'],
        ['$rt_nativeThread().push($this, $pos, $iblockstate, $itemstack, $tileentity, $block, var$6, $flag1, $flag, $itemstack2, $itemstack1, var$11, $ptr);',
        '$rt_nativeThread().push($this, $pos, $iblockstate, $itemstack, $tileentity, $block, var$6, $flag1, $flag, $itemstack2, $itemstack1, var$11, $exp, $ptr);'],
        ['        case 0:\n            if (!nmw_GameType_isCreative($this.$gameType)) {',
        '        case 0:\n            $tmp = nmw_World_getBlockState($this.$theWorld1, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $tmp = forgejsEntityBridge()?.onBlockBreakEvent($this.$theWorld1, $this.$gameType, $this.$thisPlayerMP, $pos, $iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $exp = $tmp;\n            if ($exp === -1)\n                return 0;\n            if (!nmw_GameType_isCreative($this.$gameType)) {'],
        ['            if ($iblockstate instanceof nmi_ItemSword)\n                return 0;\n            $iblockstate = $this.$theWorld1;',
        '            $iblockstate = $this.$theWorld1;'],
        ['return $flag1;',
        '            if (!nmsm_PlayerInteractionManager_isCreative($this) && $flag1 && $exp > 0) {\n                nmb_Block_dropXpOnBlockBreak($iblockstate.$block, $this.$theWorld1, $pos, $exp);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            return $flag1;', 5],
        ["                if (!nmw_GameType_isAdventure($this.$gameType)) {\n                    $itemstack = $this.$theWorld1;\n                    var$6 = $this.$thisPlayerMP;\n                    $flag1 = 2001;\n                    $ptr = 9;\n                    continue main;\n                }\n                if ($this.$gameType === nmw_GameType_SPECTATOR)\n                    return 0;\n                $itemstack = $this.$thisPlayerMP;\n                $ptr = 15;\n                continue main;\n            }\n            $itemstack = $this.$thisPlayerMP;\n            $ptr = 5;", "                $itemstack = $this.$theWorld1;\n                var$6 = $this.$thisPlayerMP;\n                $flag1 = 2001;\n                $ptr = 9;\n                continue main;\n            }\n            $itemstack = $this.$thisPlayerMP;\n            $ptr = 5;"],
        ["            if (!nmw_GameType_isAdventure($this.$gameType)) {\n                $itemstack = $this.$theWorld1;\n                var$6 = $this.$thisPlayerMP;\n                $flag1 = 2001;\n                $ptr = 9;\n                continue main;\n            }\n            if ($this.$gameType === nmw_GameType_SPECTATOR)\n                return 0;\n            $itemstack = $this.$thisPlayerMP;\n            $ptr = 15;\n            continue main;", "            $itemstack = $this.$theWorld1;\n            var$6 = $this.$thisPlayerMP;\n            $flag1 = 2001;\n            $ptr = 9;\n            continue main;"],
        ["            $itemstack = $this.$theWorld1;\n            $ptr = 11;\n", "            if (!nmsm_PlayerInteractionManager_isCreative($this)) {\n                $itemstack = $this.$thisPlayerMP;\n                $ptr = 16;\n                continue main;\n            }\n            $flag = -1;\n            $itemstack = $this.$theWorld1;\n            $ptr = 11;\n            continue main;"],
        ["        case 11:\n            $tmp = nmw_World_getBlockState($itemstack, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $tmp;\n            $itemstack2 = $itemstack.$block;\n            var$6 = $this.$theWorld1;\n            $block = $this.$thisPlayerMP;\n            $ptr = 12;", "        case 11:\n            $tmp = nmw_World_getBlockState($itemstack, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $tmp;\n            $itemstack2 = $itemstack.$block;\n            var$6 = $this.$theWorld1;\n            $block = $itemstack2;\n            $tmp = $itemstack2.$removedByPlayer($itemstack, var$6, $pos, $this.$thisPlayerMP, $flag === -1 ? 0 : $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag1 = $tmp;\n            if ($flag1) {\n                $ptr = 14;\n            } else {\n                $ptr = 13;\n            }\n            continue main;"],
        ["        case 13:\n            $tmp = nmw_World_setBlockToAir(var$6, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag1 = $tmp;\n            if ($flag1) {\n                $block = $itemstack.$block;\n                var$6 = $this.$theWorld1;\n                $ptr = 14;\n                continue main;\n            }\n", "        case 13:"],
        ["            if (!nmsm_PlayerInteractionManager_isCreative($this)) {\n                $itemstack = $this.$thisPlayerMP;\n                $ptr = 16;\n                continue main;\n            }\n            $iblockstate = $this.$thisPlayerMP.$connection0;\n            $itemstack = new nmnps_SPacketBlockChange;\n            var$6 = $this.$theWorld1;\n            $ptr = 18;\n            continue main;", "            if ($flag === -1) {\n                $iblockstate = $this.$thisPlayerMP.$connection0;\n                $itemstack = new nmnps_SPacketBlockChange;\n                var$6 = $this.$theWorld1;\n                $ptr = 18;\n                continue main;\n            }\n            if ($flag1 && $flag) {\n                $block = $iblockstate.$block;\n                $itemstack = $this.$theWorld1;\n                var$6 = $this.$thisPlayerMP;\n                $ptr = 27;\n                continue main;\n            }\n            if (!nmsm_PlayerInteractionManager_isCreative($this) && $flag1 && $exp > 0) {\n                nmb_Block_dropXpOnBlockBreak($iblockstate.$block, $this.$theWorld1, $pos, $exp);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            return $flag1;", 3],
        ["        case 26:\n            nmi_ItemStack_onBlockDestroyed($itemstack1, $itemstack, $iblockstate, $pos, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($flag1 && $flag) {\n                $block = $iblockstate.$block;\n                $itemstack = $this.$theWorld1;\n                var$6 = $this.$thisPlayerMP;\n                $ptr = 27;\n                continue main;\n            }\n                        if (!nmsm_PlayerInteractionManager_isCreative($this) && $flag1 && $exp > 0) {\n                nmb_Block_dropXpOnBlockBreak($iblockstate.$block, $this.$theWorld1, $pos, $exp);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            return $flag1;", "        case 26:\n            nmi_ItemStack_onBlockDestroyed($itemstack1, $itemstack, $iblockstate, $pos, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmi_ItemStack_func_190926_b($itemstack1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                $tmp = forgejsEntityBridge()?.onPlayerDestroyItem($this.$thisPlayerMP, $itemstack2, nmu_EnumHand_MAIN_HAND);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $itemstack = $this.$theWorld1;\n            $ptr = 11;\n            continue main;"],
        ["            if ($flag1 && $flag) {\n                $block = $iblockstate.$block;\n                $itemstack = $this.$theWorld1;\n                var$6 = $this.$thisPlayerMP;\n                $ptr = 27;\n                continue main;\n            }\n                        if (!nmsm_PlayerInteractionManager_isCreative($this) && $flag1 && $exp > 0) {\n                nmb_Block_dropXpOnBlockBreak($iblockstate.$block, $this.$theWorld1, $pos, $exp);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            return $flag1;", "            $itemstack = $this.$theWorld1;\n            $ptr = 11;\n            continue main;", 2],
        ["        case 24:\n            $tmp = nmep_EntityPlayer_canHarvestBlock($itemstack, $iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            $ptr = 25;", "        case 24:\n            $tmp = $iblockstate.$block.$canHarvestBlock($iblockstate, $this.$theWorld1, $pos, $this.$thisPlayerMP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            $ptr = 25;"],
        ["        case 1:\n            $tmp = nmw_World_getBlockState($iblockstate, $pos);", "        case 1:\n            $tmp = nme_EntityLivingBase_getHeldItemMainhand($this.$thisPlayerMP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = nmi_ItemStack_func_190926_b($tmp);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$flag) {\n                $itemstack = $tmp;\n                $tmp = nmi_ItemStack_getItem($itemstack);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if (typeof $tmp.$onBlockStartBreak === 'function') {\n                    $flag = $tmp.$onBlockStartBreak($itemstack, $pos, $this.$thisPlayerMP);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    if ($flag)\n                        return 0;\n                }\n            }\n            $tmp = nmw_World_getBlockState($iblockstate, $pos);"]]);
    patch('nmep_EntityPlayerMP_onUpdate', [
        ['        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iterator);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            $ptr = 3;\n',
         '        case 2:\n            $tmp = $iterator.$block.$isAir($iterator, $entity.$theWorld1, var$4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            $ptr = 3;\n'],
        ['            if (var$4 !== nmbm_Material_AIR) {',
         '            if (!var$4) {'],
        ['        case 5:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iterator);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            $ptr = 6;\n',
         '        case 5:\n            $tmp = $iterator.$block.$isAir($iterator, $entity.$theWorld1, var$4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            $ptr = 6;\n'],
        ['            if (var$4 === nmbm_Material_AIR) {',
         '            if (var$4) {'],
        ['            var$6 = $entity.$delayedDestroyPos;\n            $ptr = 9;',
         '            var$6 = $entity.$destroyPos;\n            $ptr = 9;']
]);
    patch('nmn_NetHandlerPlayServer_processPlayerDigging', [
        ['        case 22:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($itemstack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            $ptr = 23;\n',
         '        case 22:\n            $tmp = $itemstack.$block.$isAir($itemstack, $worldserver.$theWorld1, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            $ptr = 23;\n'],
        ['            if (var$7 === nmbm_Material_AIR) {',
         '            if (var$7) {']
,
        ['        var $worldserver, var$3, $blockpos, $itemstack, var$6, var$7, $d0, $d1, var$10, $d2, var$12, var$13, var$14, $ptr, $tmp;',
         '        var $worldserver, var$3, $blockpos, $itemstack, var$6, var$7, $d0, $d1, var$10, $d2, var$12, var$13, var$14, $ptr, $tmp, $lcbUseBlockDenied, $lcbUseItemDenied;'],
        ['            $ptr = $thread.pop();var$14 = $thread.pop();',
         '            $ptr = $thread.pop();$lcbUseItemDenied = $thread.pop();$lcbUseBlockDenied = $thread.pop();var$14 = $thread.pop();'],
        ['$rt_nativeThread().push($this, $packetIn, $worldserver, var$3, $blockpos, $itemstack, var$6, var$7, $d0, $d1, var$10, $d2, var$12, var$13, var$14, $ptr);',
         '$rt_nativeThread().push($this, $packetIn, $worldserver, var$3, $blockpos, $itemstack, var$6, var$7, $d0, $d1, var$10, $d2, var$12, var$13, var$14, $lcbUseBlockDenied, $lcbUseItemDenied, $ptr);'],
        ['            var$12 = $packetIn.$facing1;\n            if (!nmsm_PlayerInteractionManager_isCreative($worldserver)) {',
         '            var$12 = $packetIn.$facing1;\n            $tmp = forgejsEntityBridge()?.onLeftClickBlock($this.$playerEntity, $blockpos, var$12);\nif ($rt_suspending()) {\n    break main;\n}\nif ($tmp && $tmp.canceled) {\n                $lcbUseBlockDenied = 0;\n                $lcbUseItemDenied = 0;\n                $d1 = 1;\n                $ptr = 44;\n                continue main;\n            }\n            $lcbUseBlockDenied = $tmp && $tmp.useBlockDenied ? 1 : 0;\n            $lcbUseItemDenied = $tmp && $tmp.useItemDenied ? 1 : 0;\n            if (!nmsm_PlayerInteractionManager_isCreative($worldserver)) {'],
        ['        case 29:\n            nmw_World_extinguishFire($itemstack, var$7, $blockpos, var$12);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $worldserver.$initialDamage = $worldserver.$curblockDamage;',
         '        case 29:\n            $worldserver.$initialDamage = $worldserver.$curblockDamage;'],
        ['        case 30:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($packetIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $tmp;\n            $ptr = 31;\n        case 31:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($itemstack === nmbm_Material_AIR) {\n                $ptr = 38;\n                continue main;\n            }\n            $itemstack = $worldserver.$theWorld1;\n            var$7 = $worldserver.$thisPlayerMP;\n            $ptr = 35;\n            continue main;',
         '        case 30:\n            $tmp = $packetIn.$block.$isAir($packetIn, $worldserver.$theWorld1, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $tmp;\n            $ptr = 31;\n        case 31:\n            if ($itemstack) {\n                $ptr = 38;\n                continue main;\n            }\n            if ($lcbUseBlockDenied) {\n                $d1 = 0;\n                $ptr = 44;\n                continue main;\n            }\n            $itemstack = $worldserver.$theWorld1;\n            var$7 = $worldserver.$thisPlayerMP;\n            $ptr = 35;\n            continue main;'],
        ['        case 35:\n            var$13.$onBlockClicked($itemstack, $blockpos, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $worldserver.$thisPlayerMP;\n            var$7 = $itemstack.$world0;\n            $ptr = 36;',
         '        case 35:\n            var$13.$onBlockClicked($itemstack, $blockpos, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 49;\n            continue main;\n        case 49:\n            nmw_World_extinguishFire($worldserver.$theWorld1, null, $blockpos, var$12);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $worldserver.$thisPlayerMP;\n            var$7 = $itemstack.$world0;\n            $ptr = 36;\n            continue main;'],
        ['        case 38:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($packetIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $packetIn = $tmp;\n            if ($packetIn !== nmbm_Material_AIR && var$14 >= 1.0) {',
         '        case 38:\n            if ($lcbUseItemDenied) {\n                if (var$14 >= 1.0) {\n                    $d1 = 1;\n                    $ptr = 44;\n                    continue main;\n                }\n                return;\n            }\n            $d1 = 0;\n            $tmp = $packetIn.$block.$isAir($packetIn, $worldserver.$theWorld1, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $packetIn = $tmp;\n            if (!$packetIn && var$14 >= 1.0) {'],
        ['        case 43:\n            nmsm_PlayerInteractionManager_tryHarvestBlock($worldserver, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;\n        default: $rt_invalidPointer();',
         '        case 43:\n            nmsm_PlayerInteractionManager_tryHarvestBlock($worldserver, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;\n        case 44:\n            var$7 = $this.$playerEntity.$connection0;\n            $d0 = new nmnps_SPacketBlockChange;\n            $ptr = 45;\n            continue main;\n        case 45:\n            nmnps_SPacketBlockChange__init_($d0, $worldserver.$theWorld1, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 46;\n            continue main;\n        case 46:\n            nmn_NetHandlerPlayServer_sendPacket(var$7, $d0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 47;\n            continue main;\n        case 47:\n            $d0 = nmw_World_getBlockState($worldserver.$theWorld1, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 48;\n            continue main;\n        case 48:\n            nmw_World_notifyBlockUpdate($worldserver.$theWorld1, $blockpos, $d0, $d0, 3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $worldserver.$thisPlayerMP;\n            var$7 = $itemstack.$world0;\n            if ($d1) {\n                return;\n            }\n            $ptr = 36;\n            continue main;\n        default: $rt_invalidPointer();']]);
    patch('nmnpc_CPacketPlayerTryUseItem_processPacket', [
['            var$3 = $tmp;\n            if (var$3) {\n                nmu_EnumActionResult_$callClinit();\n                return;\n            }\n            $ptr = 7;',
         '            var$3 = $tmp;\n            if (var$3) {\n                nmu_EnumActionResult_$callClinit();\n                return;\n            }\n            $tmp = forgejsEntityBridge()?.onRightClickItem(var$1, var$4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp && $tmp.canceled) {\n                return $tmp.cancellationResult;\n            }\n            $ptr = 7;'],
        ['            var$3 = $tmp;\n            var$9 = var$5.$itemDamage;\n            $ptr = 8;',
         '            var$3 = $tmp;\n            var$9 = var$5.$itemDamage;\n            var$7 = nmi_ItemStack_copy(var$5);\n            $ptr = 8;'],
        ['            var$3 = $tmp;\n            if (!var$3) {\n                $ptr = 17;\n                continue main;\n            }\n            var$2 = nmi_ItemStack_field_190927_a;\n            $ptr = 18;\n            continue main;',
         '            var$3 = $tmp;\n            if (!var$3) {\n                $ptr = 17;\n                continue main;\n            }\n            $tmp = forgejsEntityBridge()?.onPlayerDestroyItem(var$1, var$7, var$4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = nmi_ItemStack_field_190927_a;\n            $ptr = 18;\n            continue main;']]);
    patch('nmnpc_CPacketPlayerTryUseItemOnBlock_processPacket', [
['            var$11 = var$16.$gameType;\n            nmw_GameType_$callClinit();\n            if (var$11 !== nmw_GameType_SPECTATOR) {\n                $ptr = 15;\n                continue main;\n            }\n            $ptr = 16;\n            continue main;',
         '            var$11 = var$16.$gameType;\n            nmw_GameType_$callClinit();\n            if (var$11 !== nmw_GameType_SPECTATOR) {\n                $tmp = forgejsEntityBridge()?.onRightClickBlock(var$17, var$4, var$7, var$8, null);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$14 = $tmp;\n                if (var$14 && var$14.canceled) {\n                    return var$14.cancellationResult;\n                }\n                nmu_EnumActionResult_$callClinit();\n                var$15 = nmu_EnumActionResult_PASS;\n                $ptr = 15;\n                continue main;\n            }\n            $ptr = 16;\n            continue main;'],
        ['        case 15:\n            $tmp = nme_Entity_isSneaking(var$17);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (!var$3) {\n                $ptr = 17;\n                continue main;\n            }\n            $ptr = 19;\n            continue main;',
         '        case 15:\n            $tmp = nme_Entity_isSneaking(var$17);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (!var$3) {\n                $ptr = 17;\n                continue main;\n            }\n            if (var$14 && var$14.useBlockAllowed) {\n                $ptr = 17;\n                continue main;\n            }\n            $ptr = 19;\n            continue main;'],
        ['        case 18:\n            $tmp = var$11.$onBlockActivated(var$2, var$7, var$5, var$17, var$4, var$8, var$18, var$19, var$20);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (!var$3) {\n                $ptr = 22;\n                continue main;\n            }\n            nmu_EnumActionResult_$callClinit();\n            var$5 = var$1.$playerEntity.$connection0;\n            var$11 = new nmnps_SPacketBlockChange;\n            $ptr = 5;\n            continue main;',
         '        case 18:\n            if (var$14 && var$14.useBlockDenied) {\n                $ptr = 22;\n                continue main;\n            }\n            $tmp = var$11.$onBlockActivated(var$2, var$7, var$5, var$17, var$4, var$8, var$18, var$19, var$20);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (!var$3) {\n                $ptr = 22;\n                continue main;\n            }\n            nmu_EnumActionResult_$callClinit();\n            var$15 = nmu_EnumActionResult_SUCCESS;\n            $ptr = 22;\n            continue main;'],
        ['        case 33:\n            $tmp = nmi_ItemStack_func_190916_E(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            $ptr = 34;',
         '        case 33:\n            $tmp = nmi_ItemStack_func_190916_E(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            $tmp = var$15 !== nmu_EnumActionResult_SUCCESS && !(var$14 && var$14.useItemDenied) || var$15 === nmu_EnumActionResult_SUCCESS && var$14 && var$14.useItemAllowed;\n            if (!$tmp) {\n                return var$15;\n            }\n            $ptr = 34;'],
        ['        case 32:\n            nmi_ItemStack_onItemUse(var$6, var$17, var$2, var$7, var$4, var$8, var$18, var$19, var$20);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$5 = var$1.$playerEntity.$connection0;\n            var$11 = new nmnps_SPacketBlockChange;\n            $ptr = 5;\n            continue main;',
         '        case 32:\n            $tmp = var$15 !== nmu_EnumActionResult_SUCCESS && !(var$14 && var$14.useItemDenied) || var$15 === nmu_EnumActionResult_SUCCESS && var$14 && var$14.useItemAllowed;\n            if (!$tmp) {\n                return var$15;\n            }\n            var$9 = nmi_ItemStack_copy(var$6);\n            $ptr = 40;\n            continue main;\n        case 40:\n            nmi_ItemStack_onItemUse(var$6, var$17, var$2, var$7, var$4, var$8, var$18, var$19, var$20);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 41;\n            continue main;\n        case 41:\n            $tmp = nmi_ItemStack_func_190926_b(var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                $tmp = forgejsEntityBridge()?.onPlayerDestroyItem(var$17, var$9, var$4);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            var$5 = var$1.$playerEntity.$connection0;\n            var$11 = new nmnps_SPacketBlockChange;\n            $ptr = 5;\n            continue main;']]);
    patch('nmb_BlockOre_dropBlockAsItemWithChance', [['            nmb_Block_dropXpOnBlockBreak($this, $worldIn, $pos, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
        '            return;']]);
    patch('nmb_BlockRedstoneOre_dropBlockAsItemWithChance', [['            nmb_Block_dropXpOnBlockBreak($this, $worldIn, $pos, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
        '            return;']]);
    patch('nmb_BlockMobSpawner_dropBlockAsItemWithChance', [['            nmb_Block_dropXpOnBlockBreak($this, $worldIn, $pos, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
        '            return;']]);
    patch('nmw_World__init_', [['function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {',
        'function nmw_World__init_($this, $saveHandlerIn, $info, $providerIn, $client) {\n        nmb_Block.prototype.$getExpDrop = nmb_Block_getExpDrop;\n        nmb_BlockOre.prototype.$getExpDrop = nmb_BlockOre_getExpDrop;\n        nmb_BlockRedstoneOre.prototype.$getExpDrop = nmb_BlockRedstoneOre_getExpDrop;\n        nmb_BlockMobSpawner.prototype.$getExpDrop = nmb_BlockMobSpawner_getExpDrop;']]);
    return text;
}

/* Entity-side call sites, spec'd from Forge's Entity/EntityLivingBase/
 * EntityPlayer/EntityItem patches: every post below sits exactly where the
 * patch writes it — at the top of the method for the ForgeHooks posts, at the
 * single tail return for jump. The bridge answers only the patch's own
 * decision (a cancel boolean, a replacement value) and a missing bridge —
 * the installer has not run yet — reads as undefined so the vanilla path
 * continues unchanged. */
function forgeJsEntityCallSites(text) {
    text = text.replace(/\r\n/g, '\n');
    function patch(name, edits) {
        const start = text.indexOf('function ' + name + '(');
        if (start < 0) return;
        const end = text.indexOf('\n    function ', start);
        if (end < 0) return;
        let body = text.slice(start, end);
        if (edits.length && typeof edits[0] === 'string') edits = [edits];
        for (const [needle, replacement, count = 2] of edits) {
            if (body.split(needle).length !== count) return;
        }
        for (const [needle, replacement] of edits) {
            body = body.split(needle).join(replacement);
        }
        text = text.slice(0, start) + body + text.slice(end);
        changed = true;
    }
    const bridge = 'forgejsEntityBridge()';
    let changed = false;
    const guard = 'if ($rt_suspending()) {\n                break main;\n            }';

    /* LivingHealEvent: Forge rewrites the amount before any health is read and
     * lets the event zero it out; a non-positive amount skips the heal. */
    patch('nme_EntityLivingBase_heal', [[
        '        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nme_EntityLivingBase_getHealth($this);',
        '        case 0:\n'
      + '            var $healBridge = ' + bridge + ';\n'
      + '            if ($healBridge) {\n'
      + '                $healAmount = $healBridge.onLivingHeal($this, $healAmount);\n'
      + '                ' + guard + '\n'
      + '                if (!($healAmount > 0))\n'
      + '                    return;\n'
      + '            }\n'
      + '            $ptr = 1;\n'
      + '        case 1:\n            $tmp = nme_EntityLivingBase_getHealth($this);'
    ]]);

    /* LivingAttackEvent: the very first line of attackEntityFrom, before the
     * invulnerable check, exactly as ForgeHooks.onLivingAttack writes it. */
    patch('nme_EntityLivingBase_attackEntityFrom', [[
        '        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = $this.$isEntityInvulnerable($source);',
        '        case 0:\n'
      + '            if (' + bridge + '?.onLivingAttack($this, $source, $amount))\n'
      + '                return 0;\n'
      + '            $ptr = 1;\n'
      + '        case 1:\n            $tmp = $this.$isEntityInvulnerable($source);'
    ]]);

    /* LivingDeathEvent: onDeath returns before the vanilla dead-flag is set. */
    patch('nme_EntityLivingBase_onDeath', [[
        '        case 0:\n            if ($this.$dead)\n                return;\n            $entity = $cause.$getEntity();',
        '        case 0:\n'
      + '            if (' + bridge + '?.onLivingDeath($this, $cause))\n'
      + '                return;\n'
      + '            if ($this.$dead)\n'
      + '                return;\n'
      + '            $entity = $cause.$getEntity();'
    ]]);

    /* LivingFallEvent: Forge replaces the distance and the multiplier (or
     * cancels the whole fall) before super.fall runs. */
    patch('nme_EntityLivingBase_fall', [[
        '        case 0:\n            $ptr = 1;\n        case 1:\n            nme_Entity_fall($this, $distance, $damageMultiplier);',
        '        case 0:\n'
      + '            var $fallBridge = ' + bridge + ';\n'
      + '            if ($fallBridge) {\n'
      + '                var $fallRet = $fallBridge.onLivingFall($this, $distance, $damageMultiplier);\n'
      + '                ' + guard + '\n'
      + '                if ($fallRet === null)\n'
      + '                    return;\n'
      + '                if ($fallRet !== undefined) {\n'
      + '                    $distance = $fallRet[0];\n'
      + '                    $damageMultiplier = $fallRet[1];\n'
      + '                }\n'
      + '            }\n'
      + '            $ptr = 1;\n'
      + '        case 1:\n            nme_Entity_fall($this, $distance, $damageMultiplier);'
    ]]);

    /* LivingJumpEvent fires after isAirBorne is set, on the single return the
     * patch wraps; the event is not cancelable, so the call is fire-and-forget. */
    patch('nme_EntityLivingBase_jump', [[
        '            $this.$isAirBorne = 1;\n            return;\n        default: $rt_invalidPointer();',
        '            $this.$isAirBorne = 1;\n'
      + '            ' + bridge + '?.onLivingJump($this);\n'
      + '            return;\n        default: $rt_invalidPointer();'
    ]]);

    /* LivingUpdateEvent replaces the first statement of onLivingUpdate; a
     * cancel skips the whole vanilla update for this tick. */
    patch('nme_EntityLivingBase_onLivingUpdate', [[
        '        case 0:\n            var$1 = $this.$jumpTicks;',
        '        case 0:\n'
      + '            if (' + bridge + '?.onLivingUpdate($this))\n'
      + '                return;\n'
      + '            var$1 = $this.$jumpTicks;'
    ]]);

    /* damageEntity carries two posts: LivingHurtEvent on the amount before the
     * armor pass, LivingDamageEvent on the final amount after absorption —
     * both cancel by driving the amount to zero, which is what skips the rest
     * of the vanilla method. */
    patch('nme_EntityLivingBase_damageEntity', [
        ['        case 1:\n            $tmp = $this.$isEntityInvulnerable($damageSrc);\n'
         + '            if ($rt_suspending()) {\n                break main;\n            }\n'
         + '            var$3 = $tmp;\n            if (var$3)\n                return;\n            $ptr = 2;',
         '        case 1:\n            $tmp = $this.$isEntityInvulnerable($damageSrc);\n'
         + '            if ($rt_suspending()) {\n                break main;\n            }\n'
         + '            var$3 = $tmp;\n            if (var$3)\n                return;\n'
         + '            var $hurtBridge = ' + bridge + ';\n'
         + '            if ($hurtBridge) {\n'
         + '                $damageAmount = $hurtBridge.onLivingHurt($this, $damageSrc, $damageAmount);\n'
         + '                ' + guard + '\n'
         + '                if (!($damageAmount > 0))\n'
         + '                    return;\n'
         + '            }\n'
         + '            $ptr = 2;'],
        ['        case 6:\n            $this.$setAbsorptionAmount($damageAmount);\n'
         + '            if ($rt_suspending()) {\n                break main;\n            }\n'
         + '            if (var$4 === 0.0)\n                return;',
         '        case 6:\n            $this.$setAbsorptionAmount($damageAmount);\n'
         + '            if ($rt_suspending()) {\n                break main;\n            }\n'
         + '            var $damageBridge = ' + bridge + ';\n'
         + '            if ($damageBridge) {\n'
         + '                var$4 = $damageBridge.onLivingDamage($this, $damageSrc, var$4);\n'
         + '                ' + guard + '\n'
         + '            }\n'
         + '            if (var$4 === 0.0)\n                return;']
    ]);

    /* LivingKnockBackEvent: Forge posts before the resistance roll and hands
     * back the (possibly edited) strength and ratios. The bridge answers with
     * null on cancel and the three replacement values otherwise. */
    patch('nme_EntityLivingBase_knockBack', [[
        '        case 0:\n            var$5 = nle_EaglercraftRandom_nextDouble($this.$rand0);',
        '        case 0:\n'
      + '            var $kbBridge = ' + bridge + ';\n'
      + '            if ($kbBridge) {\n'
      + '                var $kbRet = $kbBridge.onLivingKnockBack($this, $entityIn, $strength, $xRatio, $zRatio);\n'
      + '                ' + guard + '\n'
      + '                if ($kbRet === null)\n'
      + '                    return;\n'
      + '                if ($kbRet !== undefined) {\n'
      + '                    $strength = $kbRet[0];\n'
      + '                    $xRatio = $kbRet[1];\n'
      + '                    $zRatio = $kbRet[2];\n'
      + '                }\n'
      + '            }\n'
      + '            var$5 = nle_EaglercraftRandom_nextDouble($this.$rand0);'
    ]]);

    /* EntityStruckByLightningEvent posts with the original bolt, before the
     * method reuses the parameter slot for the lightning DamageSource. */
    patch('nme_Entity_onStruckByLightning', [[
        '        case 0:\n            nmu_DamageSource_$callClinit();\n            $lightningBolt = nmu_DamageSource_lightningBolt;',
        '        case 0:\n'
      + '            if (' + bridge + '?.onStruckByLightning($this, $lightningBolt))\n'
      + '                return;\n'
      + '            nmu_DamageSource_$callClinit();\n'
      + '            $lightningBolt = nmu_DamageSource_lightningBolt;'
    ]]);

    /* AttackEntityEvent: the first line of the player's melee swing. */
    patch('nmep_EntityPlayer_attackTargetEntityWithCurrentItem', [[
        '        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = $targetEntity.$canBeAttackedWithItem();',
        '        case 0:\n'
      + '            if (' + bridge + '?.onAttackEntity($this, $targetEntity))\n'
      + '                return;\n'
      + '            $ptr = 1;\n'
      + '        case 1:\n            $tmp = $targetEntity.$canBeAttackedWithItem();'
    ]]);

    /* EntityItemPickupEvent: after the pickup-delay gate and before any owner
     * or inventory check, so a cancel stops the pickup itself. */
    patch('nmei_EntityItem_onCollideWithPlayer', [[
        '            if ($this.$delayBeforeCanPickup)\n                return;\n            var$5 = $this.$owner1;',
        '            if ($this.$delayBeforeCanPickup)\n                return;\n'
      + '            if (' + bridge + '?.onItemPickup($this, $entityIn))\n'
      + '                return;\n'
      + '            var$5 = $this.$owner1;'
    ]]);
    /* ForgeEventFactory.getExperienceDrop: the death XP path posts the drop
     * event with the orb count before the split loop; the bridge answers the
     * listener's (or the original) count and anything non-number keeps the
     * vanilla count. var$7 is the attackingPlayer the spec passes. */
    patch('nme_EntityLivingBase_onDeathUpdate', [
        ['        case 3:\n            $tmp = $this.$getExperiencePoints(var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $tmp;\n            if ($i <= 0) {',
         '        case 3:\n            $tmp = $this.$getExperiencePoints(var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $tmp;\n            $tmp = forgejsWorldBridge()?.getExperienceDrop($this, var$7, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (typeof $tmp === \'number\')\n                $i = $tmp;\n            if ($i <= 0) {']
    ]);
    /* PlayerEvent$BreakSpeed: both dig-speed exits post the final speed.
     * The client fn no longer threads the block position, so the event
     * carries a null pos; a canceled post arrives as -1 and is clamped to
     * zero like Forge. $state is reused for potion/material values before
     * the returns, so the block state is stashed into $bstate at case0 and
     * $bstate joins the thread push/pop lists for resume safety. */
    patch('nmep_EntityPlayer_getDigSpeed', [
        ['var $itemstack, $f, var$4, $i, $f1, var$7, $ptr, $tmp;',
         'var $itemstack, $f, var$4, $i, $f1, var$7, $bstate, $ptr, $tmp;'],
        ['$ptr = $thread.pop();var$7 = $thread.pop();$f1 = $thread.pop();',
         '$ptr = $thread.pop();$bstate = $thread.pop();var$7 = $thread.pop();$f1 = $thread.pop();'],
        ['        case 0:\n            $itemstack = $this.$inventory;\n            $f = 1.0;',
         '        case 0:\n            $itemstack = $this.$inventory;\n            $bstate = $state;\n            $f = 1.0;'],
        ['$rt_nativeThread().push($this, $state, $itemstack, $f, var$4, $i, $f1, var$7, $ptr);',
         '$rt_nativeThread().push($this, $state, $itemstack, $f, var$4, $i, $f1, var$7, $bstate, $ptr);'],
        ['            if (!$i) {\n                if (!$this.$onGround)\n                    $f = $f / 5.0;\n                return $f;\n            }',
         '            if (!$i) {\n                if (!$this.$onGround)\n                    $f = $f / 5.0;\n                $tmp = forgejsWorldBridge()?.getBreakSpeed($this, $bstate, $f, null);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if (typeof $tmp === \'number\')\n                    $f = $tmp < 0 ? 0 : $tmp;\n                return $f;\n            }'],
        ['            if (!($i <= 0 ? 0 : 1))\n                $f = $f / 5.0;\n            if (!$this.$onGround)\n                $f = $f / 5.0;\n            return $f;\n        default: $rt_invalidPointer();',
         '            if (!($i <= 0 ? 0 : 1))\n                $f = $f / 5.0;\n            if (!$this.$onGround)\n                $f = $f / 5.0;\n            $tmp = forgejsWorldBridge()?.getBreakSpeed($this, $bstate, $f, null);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (typeof $tmp === \'number\')\n                $f = $tmp < 0 ? 0 : $tmp;\n            return $f;\n        default: $rt_invalidPointer();']
    ]);
    /* PlayerEvent$HarvestCheck: wraps every exit of the inlined
     * inventory.canHarvestBlock chain so a listener can flip the answer;
     * the bridge answers 0/1, or undefined with no listener, in which case
     * the vanilla return stands. */
    patch('nmep_EntityPlayer_canHarvestBlock', [
        ['            if (var$3.$requiresNoTool)\n                return 1;',
         '            if (var$3.$requiresNoTool) {\n                $tmp = forgejsWorldBridge()?.doPlayerHarvestCheck($this, $state, 1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined)\n                    return $tmp;\n                return 1;\n            }'],
        ['            if (var$4)\n                return 0;',
         '            if (var$4) {\n                $tmp = forgejsWorldBridge()?.doPlayerHarvestCheck($this, $state, 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined)\n                    return $tmp;\n                return 0;\n            }'],
        ['            var$4 = $tmp;\n            return var$4;',
         '            var$4 = $tmp;\n            $tmp = forgejsWorldBridge()?.doPlayerHarvestCheck($this, $state, var$4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined)\n                return $tmp;\n            return var$4;']
    ]);
    /* LivingSpawnEvent$AllowDespawn: Forge's periodic roll — every 31
     * ticks the listener may DENY (pin the age) or ALLOW (kill now); a
     * missing bridge or DEFAULT falls through to the vanilla distance
     * logic that follows. */
    patch('nme_EntityLiving_despawnEntity', [
        ['        case 0:\n            if ($this.$persistenceRequired) {\n                $this.$entityAge = 0;\n                return;\n            }\n            $entity = $this.$world0;',
         '        case 0:\n            if ($this.$persistenceRequired) {\n                $this.$entityAge = 0;\n                return;\n            }\n            if (($this.$entityAge & 31) === 31) {\n                $tmp = forgejsWorldBridge()?.canEntityDespawn($this);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === \'DENY\') {\n                    $this.$entityAge = 0;\n                    return;\n                }\n                if ($tmp === \'ALLOW\') {\n                    $this.$setDead();\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    return;\n                }\n            }\n            $entity = $this.$world0;']
    ]);

    /* batch9: Entity surface - EntityConstructing at ctor end,
     * entityDropItem capture branch (the mob loot sink LivingDropsEvent
     * reads), LivingDropsEvent around the EntityLivingBase.onDeath drop
     * section (capture opens at the canDropLoot case with the DamageSource
     * and looting stashed into $src/$loot before the exits overwrite them,
     * closes at the case5 join: bridge -> C.onLivingDrops, missing ->
     * local while-pop respawn; resume re-enters case5 past dropLoot),
     * EntityMountEvent on startRiding0 and dismountRidingEntity,
     * updateBlocked guard in updateRidden, addRunningEffects guard
     * (mod-Block method, typeof-guarded). Skipped: capabilities/ICapability,
     * ForgeData/ForgeCaps NBT (no getEntityData API surface), UpdateBlocked
     * NBT round-trip (EQUIV without a writer), setLocation chunk
     * re-register + chunk-load ensure (server-only), SoundType/getSoundType
     * (EQUIV-SKIP), isInsideOfMaterial math (batch5 shipped the mod hook),
     * changeDimension teleporter (DEFER), Forge Start/End API methods
     * (no class-level method injection). */
    patch('nme_Entity__init_', [['            $this.$entityInit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = nme_Entity_nextEntityID;', '            $this.$entityInit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsEntityBridge()?.onEntityConstructing($this);\n            var$4 = nme_Entity_nextEntityID;', 2]]);
    patch('nme_Entity_entityDropItem', [['        case 4:\n            $stack.$spawnEntityInWorld($entityitem);', '        case 4:\n            if ($this.$captureDrops) {\n                if ($this.$capturedDrops === undefined || $this.$capturedDrops === null)\n                    $this.$capturedDrops = [];\n                $this.$capturedDrops.push($entityitem);\n                return $entityitem;\n            }\n            $stack.$spawnEntityInWorld($entityitem);', 2]]);
    patch('nme_Entity_updateRidden', [['        case 2:\n            $this.$onUpdate();', '        case 2:\n            if (!$this.$updateBlocked)\n                $this.$onUpdate();', 2]]);
    patch('nme_Entity_createRunningParticles', [['            $iblockstate = $tmp;\n            $ptr = 5;\n        case 5:', '            $iblockstate = $tmp;\n            if ($iblockstate.$block !== undefined && $iblockstate.$block !== null && typeof $iblockstate.$block.$addRunningEffects === \'function\') {\n                $tmp = $iblockstate.$block.$addRunningEffects($iblockstate, $this.$world0, $blockpos, $this);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp)\n                    return;\n            }\n            $ptr = 5;\n        case 5:', 2]]);
    patch('nme_Entity_startRiding0', [['        case 0:\n            $entity = $entityIn;\n            while (true) {', '        case 0:\n            $tmp = forgejsEntityBridge()?.canMountEntity($this, $entityIn, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp)\n                return 0;\n            $entity = $entityIn;\n            while (true) {', 2]]);
    patch('nme_Entity_dismountRidingEntity', [['        case 0:\n            $entity = $this.$ridingEntity;\n            if ($entity === null)\n                return;', '        case 0:\n            $entity = $this.$ridingEntity;\n            if ($entity === null)\n                return;\n            $tmp = forgejsEntityBridge()?.canMountEntity($this, $entity, 0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp)\n                return;', 2]]);
    patch('nme_EntityLivingBase_onDeath', [['var $entity, $entitylivingbase, $i, $flag, $ptr, $tmp;', 'var $entity, $entitylivingbase, $i, $flag, $src, $loot, $ptr, $tmp;', 2], ['$ptr = $thread.pop();$flag = $thread.pop();$i = $thread.pop();$entitylivingbase = $thread.pop();$entity = $thread.pop();$cause = $thread.pop();$this = $thread.pop();', '$ptr = $thread.pop();$loot = $thread.pop();$src = $thread.pop();$flag = $thread.pop();$i = $thread.pop();$entitylivingbase = $thread.pop();$entity = $thread.pop();$cause = $thread.pop();$this = $thread.pop();', 2], ['$rt_nativeThread().push($this, $cause, $entity, $entitylivingbase, $i, $flag, $ptr);', '$rt_nativeThread().push($this, $cause, $entity, $entitylivingbase, $i, $flag, $src, $loot, $ptr);', 2], ['        case 7:\n            $tmp = $this.$canDropLoot();', '        case 7:\n            $this.$captureDrops = 1;\n            $this.$capturedDrops = [];\n            $loot = $i;\n            $src = $cause;\n            $tmp = $this.$canDropLoot();', 2], ['        case 5:\n            $cause.$setEntityState($this, $i);', '        case 5:\n            if ($this.$captureDrops) {\n                $this.$captureDrops = 0;\n                $tmp = forgejsEntityBridge()?.onLivingDrops($this, $src, $this.$capturedDrops, $loot, $this.$recentlyHit > 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined) {\n                    $this.$capturedDrops = [];\n                }\n            }\n            while ($this.$capturedDrops && $this.$capturedDrops.length) {\n                $tmp = $this.$world0.$spawnEntityInWorld($this.$capturedDrops.pop());\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            $cause.$setEntityState($this, $i);', 2]]);

    /* batch8: PotionEvent family (5 events, 6 sites). Expiry posts inside
     * the server-only removal branch (not cancelable); ColorCalculation
     * wraps both data-param writes in updatePotionMetadata (recomputes
     * color once, event may replace color + particle flag, then both sets
     * run and the flow rejoins at the invisibility check); Added posts
     * between the map get and the null check; Applicable answers
     * ALLOW/DENY before the vanilla undead logic; Remove gates both the
     * clear-all loop (canceled -> keep the effect) and the
     * remove-by-potion entry (canceled -> return). */
    patch('nme_EntityLivingBase_updatePotionEffects', [['                if (!$this.$world0.$isRemote) {\n                    $ptr = 11;\n                    continue main;\n                }', '                if (!$this.$world0.$isRemote) {\n                    forgejsEntityBridge()?.onPotionExpiry($this, $potioneffect);\n                    $ptr = 11;\n                    continue main;\n                }', 2]]);
    patch('nme_EntityLivingBase_updatePotionMetadata', [['        case 8:\n            nmnd_EntityDataManager_set(var$4, var$1, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$1 = $this.$dataManager;\n            var$4 = nme_EntityLivingBase_POTION_EFFECTS;\n            $ptr = 9;\n        case 9:\n            $tmp = nmp_PotionUtils_getPotionColorFromEffectList($collection);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $tmp;\n            $collection = jl_Integer_valueOf0(var$2);\n            $ptr = 10;\n        case 10:\n            nmnd_EntityDataManager_set(var$1, var$4, $collection);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$1 = nmi_MobEffects_INVISIBILITY;\n            $ptr = 11;', '        case 8:\n            $tmp = nmp_PotionUtils_getPotionColorFromEffectList($collection);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $tmp;\n            $tmp = forgejsEntityBridge()?.onPotionColor($this, var$2, var$5, $collection);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined) {\n                var$2 = $tmp[0];\n                var$5 = jl_Boolean_valueOf($tmp[1] ? 1 : 0);\n            }\n            nmnd_EntityDataManager_set(var$4, var$1, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$1 = $this.$dataManager;\n            var$4 = nme_EntityLivingBase_POTION_EFFECTS;\n            nmnd_EntityDataManager_set(var$1, var$4, jl_Integer_valueOf0(var$2));\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$1 = nmi_MobEffects_INVISIBILITY;\n            $ptr = 11;', 2]]);
    patch('nme_EntityLivingBase_addPotionEffect', [['            $potioneffect = $potioneffect;\n            if ($potioneffect === null) {', '            $potioneffect = $potioneffect;\n            forgejsEntityBridge()?.onPotionAdd($this, $potioneffect, $potioneffectIn);\n            if ($potioneffect === null) {', 2]]);
    patch('nme_EntityLivingBase_isPotionApplicable', [['        case 1:\n            a: {', '        case 1:\n            $tmp = forgejsEntityBridge()?.onPotionApplicable($this, $potioneffectIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === \'ALLOW\')\n                return 1;\n            if ($tmp === \'DENY\')\n                return 0;\n            a: {', 2]]);
    patch('nme_EntityLivingBase_clearActivePotions', [['        case 4:\n            $this.$onFinishedPotionEffect(var$3);', '        case 4:\n            $tmp = forgejsEntityBridge()?.onPotionRemove($this, var$3, null);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                $ptr = 2;\n                continue main;\n            }\n            $this.$onFinishedPotionEffect(var$3);', 2]]);
    patch('nme_EntityLivingBase_removePotionEffect', [['        case 1:\n            $tmp = $this.$removeActivePotionEffect($potionIn);', '        case 1:\n            $tmp = forgejsEntityBridge()?.onPotionRemove($this, null, $potionIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp)\n                return;\n            $tmp = $this.$removeActivePotionEffect($potionIn);', 2]]);

    /* batch7: captureDrops machinery + PlayerDropsEvent + ItemTossEvent.
     * onDeath opens a capture window (fresh array at motionY), the join at
     * case14 closes it: bridge present -> C.onPlayerDrops (event + respawn,
     * canceled destroys), bridge missing -> local while-pop respawn so
     * items are never lost. dropItemAndGetStack gains the capture branch
     * (captureDrops set -> queue instead of spawn). ItemToss rides
     * dropItem0 (func_71040_bB) and dropItem1 (func_71019_a) through
     * C.onPlayerToss, which emulates ForgeHooks (capture around dropItem,
     * event, spawn). onDroppedByPlayer gate skipped (mod-Item method,
     * EQUIV-true). */
    patch('nmep_EntityPlayer_onDeath', [['$this.$motionY = 0.10000000149011612;\n            var$7 = $rt_s(3581);', '$this.$motionY = 0.10000000149011612;\n            $this.$captureDrops = 1;\n            $this.$capturedDrops = [];\n            var$7 = $rt_s(3581);', 2]]);
    patch('nmep_EntityPlayer_onDeath', [['case 14:\n            nms_StatList_$callClinit();', 'case 14:\n            if ($this.$captureDrops) {\n                $this.$captureDrops = 0;\n                $tmp = forgejsWorldBridge()?.onPlayerDrops($this, $cause, $this.$capturedDrops, $this.$recentlyHit > 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined) {\n                    $this.$capturedDrops = [];\n                }\n            }\n            while ($this.$capturedDrops && $this.$capturedDrops.length) {\n                $tmp = $this.$dropItemAndGetStack($this.$capturedDrops.pop());\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            nms_StatList_$callClinit();', 2]]);
    patch('nmep_EntityPlayer_dropItemAndGetStack', [['case 0:\n            var$2 = $this.$world0;', 'case 0:\n            if ($this.$captureDrops) {\n                if ($this.$capturedDrops === undefined || $this.$capturedDrops === null)\n                    $this.$capturedDrops = [];\n                $this.$capturedDrops.push($p_184816_1_);\n                $tmp = nmei_EntityItem_getEntityItem($p_184816_1_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                return $tmp;\n            }\n            var$2 = $this.$world0;', 2]]);
    patch('nmep_EntityPlayer_dropItem0', [['case 4:\n            $tmp = nmep_EntityPlayer_dropItem($this, var$2, $dropAll, var$3);', 'case 4:\n            $tmp = forgejsWorldBridge()?.onPlayerToss($this, var$2, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = nmep_EntityPlayer_dropItem($this, var$2, $dropAll, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }', 2]]);
    patch('nmep_EntityPlayer_dropItem1', [['case 1:\n            $tmp = nmep_EntityPlayer_dropItem($this, $itemStackIn, var$3, $unused);', 'case 1:\n            $tmp = forgejsWorldBridge()?.onPlayerToss($this, $itemStackIn, 0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = nmep_EntityPlayer_dropItem($this, $itemStackIn, var$3, $unused);\n            if ($rt_suspending()) {\n                break main;\n            }', 2]]);

    /* batch6: EntityItem surface — lifespan field plumbing (init 6000,
     * NBT Lifespan r/w; getEntityLifespan absent client-side keeps 6000),
     * ItemExpireEvent at the age roll, EntityItemPickupEvent gate in
     * onCollideWithPlayer (DENY only; ALLOW force-pickup not threaded),
     * Item.onEntityItemUpdate guard at onUpdate entry (mod-Item method,
     * typeof-guarded), MC-53850 client/dead guard in attackEntityFrom.
     * Skipped: slipperiness method swap (EQUIV, field same value),
     * caps-combine check (capabilities absent), changeDimension teleporter
     * (DEFER), setDefaultPickupDelay (5999 == lifespan-1 EQUIV). */
    patch('nmei_EntityItem__init_1', [['$this.$health = 5;\n            $this.$hoverStart =', '$this.$health = 5;\n            $this.$lifespan = 6000;\n            $this.$hoverStart =', 2]]);
    patch('nmei_EntityItem_onUpdate', [['var$1 = $tmp;\n            $ptr = 2;\n        case 2:\n            $tmp = nmi_ItemStack_func_190926_b(var$1);', 'var$1 = $tmp;\n            $tmp = nmi_ItemStack_getItem(var$1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (typeof $tmp.$onEntityItemUpdate === \'function\') {\n                $tmp = $tmp.$onEntityItemUpdate($this);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp)\n                    return;\n            }\n            $ptr = 2;\n        case 2:\n            $tmp = nmi_ItemStack_func_190926_b(var$1);', 2]]);
    patch('nmei_EntityItem_onUpdate', [['if (!$flag && $this.$age >= 6000) {\n                $ptr = 20;', 'if (!$flag && $this.$age >= ($this.$lifespan === undefined ? 6000 : $this.$lifespan)) {\n                $tmp = forgejsWorldBridge()?.onItemExpire($this);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp === undefined || $tmp < 0) {\n                    $ptr = 20;\n                    continue main;\n                }\n                $this.$lifespan = ($this.$lifespan === undefined ? 6000 : $this.$lifespan) + $tmp;', 2]]);
    patch('nmei_EntityItem_onCollideWithPlayer', [['if ($this.$delayBeforeCanPickup)\n                return;\n            var$5 = $this.$owner1;', 'if ($this.$delayBeforeCanPickup)\n                return;\n            $tmp = forgejsWorldBridge()?.onItemPickup($this, $entityIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined && $tmp < 0)\n                return;\n            var$5 = $this.$owner1;', 2]]);
    patch('nmei_EntityItem_onCollideWithPlayer', [['if (var$5 !== null && (6000 - $this.$age | 0) > 200) {', 'if (var$5 !== null && (($this.$lifespan === undefined ? 6000 : $this.$lifespan) - $this.$age | 0) > 200) {', 2]]);
    patch('nmei_EntityItem_attackEntityFrom', [['case 0:\n            $ptr = 1;', 'case 0:\n            if ($this.$world0.$isRemote || $this.$isDead)\n                return 0;\n            $ptr = 1;', 2]]);
    patch('nmei_EntityItem_writeEntityToNBT', [['nmn_NBTTagCompound_setShort($compound, var$2, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $this.$thrower;', 'nmn_NBTTagCompound_setShort($compound, var$2, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmn_NBTTagCompound_setInteger($compound, $rt_str(\'Lifespan\'), $this.$lifespan === undefined ? 6000 : $this.$lifespan);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $this.$thrower;', 2]]);
    patch('nmei_EntityItem_readEntityFromNBT', [['case 0:\n            $nbttagcompound = $rt_s(3274);', 'case 0:\n            if (nmn_NBTTagCompound_hasKey($compound, $rt_str(\'Lifespan\'))) {\n                $tmp = nmn_NBTTagCompound_getInteger($compound, $rt_str(\'Lifespan\'));\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $this.$lifespan = $tmp;\n            }\n            $nbttagcompound = $rt_s(3274);', 2]]);
    /* DIAGNOSTIC-TEMPORARY (item-vibration root-cause): logs EntityItem tick
     * entry state on both realms. REVERT AFTER DIAGNOSIS - do not ship final. */
    patch('nmei_EntityItem_onUpdate', [['case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = nmei_EntityItem_getEntityItem($this);', 'case 0:\n            try {\n                var $dbgG = typeof self !== \'undefined\' ? self : globalThis;\n                var $dbgM = $dbgG.__itemDbg || ($dbgG.__itemDbg = {});\n                var $dbgI = $this.$entityId;\n                var $dbgN = ($dbgM[$dbgI] = ($dbgM[$dbgI] || 0) + 1);\n                if ($dbgN <= 60 || $dbgN % 20 === 0)\n                    console.log(\'[ITEMDBG]\', ($this.$world0 && $this.$world0.$isRemote ? \'C\' : \'S\'), \'n=\' + $dbgN, \'id=\' + $dbgI, \'te=\' + $this.$ticksExisted, \'pos=\' + (+($this.$posX)).toFixed(3) + \'|\' + (+($this.$posY)).toFixed(3) + \'|\' + (+($this.$posZ)).toFixed(3), \'prev=\' + (+($this.$prevPosX)).toFixed(3) + \'|\' + (+($this.$prevPosY)).toFixed(3) + \'|\' + (+($this.$prevPosZ)).toFixed(3), \'ltp=\' + (+($this.$lastTickPosX)).toFixed(3) + \'|\' + (+($this.$lastTickPosY)).toFixed(3) + \'|\' + (+($this.$lastTickPosZ)).toFixed(3), \'mot=\' + (+($this.$motionX)).toFixed(4) + \'|\' + (+($this.$motionY)).toFixed(4) + \'|\' + (+($this.$motionZ)).toFixed(4), \'g=\' + $this.$onGround, \'age=\' + $this.$age, \'web=\' + $this.$inWeb);\n            } catch ($dbgE) {}\n            $ptr = 1;\n        case 1:\n            $tmp = nmei_EntityItem_getEntityItem($this);', 2]]);
    /* DIAGNOSTIC-TEMPORARY (items glitch round 2): client-side tripwires on the
     * universal entity position/velocity setters. Every server correction
     * (S14 teleport, S15/S16/S17 rel-move via setPositionAndRotationDirect,
     * S12 velocity) funnels through these, so [ITEMDBG] POS/VEL lines show WHO
     * moved an item, when, and from where — all on the main-thread console.
     * Remove together with the [ITEMDBG] onUpdate log above. */
    patch('nme_Entity_setPosition', [['function nme_Entity_setPosition($this, $x, $y, $z) {\n        var $f, $f1, var$6, var$7, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$7 = $thread.pop();var$6 = $thread.pop();$f1 = $thread.pop();$f = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n', 'function nme_Entity_setPosition($this, $x, $y, $z) {\n        var $f, $f1, var$6, var$7, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$7 = $thread.pop();var$6 = $thread.pop();$f1 = $thread.pop();$f = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n        if ($this.$world0 && $this.$world0.$isRemote && $this instanceof nmei_EntityItem) {\n            try {\n                var $wG = typeof self !== \'undefined\' ? self : globalThis;\n                var $wM = $wG.__itemDbg || ($wG.__itemDbg = {});\n                var $wK = \'s\' + $this.$entityId;\n                var $wN = ($wM[$wK] = ($wM[$wK] || 0) + 1);\n                if ($wN <= 40 || $wN % 10 === 0) {\n                    var $wS = ((new Error()).stack || \'\').split(\'\\n\').slice(1, 4);\n                    for (var $wi = 0; $wi < $wS.length; $wi++) {\n                        var $wf = $wS[$wi];\n                        var $wp = $wf.indexOf(\'(\');\n                        if ($wp > 0) $wS[$wi] = $wf.substring(0, $wp);\n                    }\n                    console.log(\'[ITEMDBG]\', \'POS\', \'id=\' + $this.$entityId, \'to=\' + (+($x)).toFixed(3) + \'|\' + (+($y)).toFixed(3) + \'|\' + (+($z)).toFixed(3), \'from=\' + (+($this.$posX)).toFixed(3) + \'|\' + (+($this.$posY)).toFixed(3) + \'|\' + (+($this.$posZ)).toFixed(3), \'st=\' + $wS.join(\'<-\'));\n                }\n            } catch ($wE) {}\n        }\n', 2]]);
    patch('nme_Entity_setPositionAndRotation', [['function nme_Entity_setPositionAndRotation($this, $x, $y, $z, $yaw, $pitch) {\n        var $d0, var$7, var$8, var$9, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$9 = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();$d0 = $thread.pop();$pitch = $thread.pop();$yaw = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n', 'function nme_Entity_setPositionAndRotation($this, $x, $y, $z, $yaw, $pitch) {\n        var $d0, var$7, var$8, var$9, $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();var$9 = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();$d0 = $thread.pop();$pitch = $thread.pop();$yaw = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n        if ($this.$world0 && $this.$world0.$isRemote && $this instanceof nmei_EntityItem) {\n            try {\n                var $wG = typeof self !== \'undefined\' ? self : globalThis;\n                var $wM = $wG.__itemDbg || ($wG.__itemDbg = {});\n                var $wK = \'s\' + $this.$entityId;\n                var $wN = ($wM[$wK] = ($wM[$wK] || 0) + 1);\n                if ($wN <= 40 || $wN % 10 === 0) {\n                    var $wS = ((new Error()).stack || \'\').split(\'\\n\').slice(1, 4);\n                    for (var $wi = 0; $wi < $wS.length; $wi++) {\n                        var $wf = $wS[$wi];\n                        var $wp = $wf.indexOf(\'(\');\n                        if ($wp > 0) $wS[$wi] = $wf.substring(0, $wp);\n                    }\n                    console.log(\'[ITEMDBG]\', \'POS\', \'id=\' + $this.$entityId, \'to=\' + (+($x)).toFixed(3) + \'|\' + (+($y)).toFixed(3) + \'|\' + (+($z)).toFixed(3), \'from=\' + (+($this.$posX)).toFixed(3) + \'|\' + (+($this.$posY)).toFixed(3) + \'|\' + (+($this.$posZ)).toFixed(3), \'st=\' + $wS.join(\'<-\'));\n                }\n            } catch ($wE) {}\n        }\n', 2]]);
    patch('nme_Entity_setPositionAndRotationDirect', [['function nme_Entity_setPositionAndRotationDirect($this, $x, $y, $z, $yaw, $pitch, $posRotationIncrements, $teleport) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$teleport = $thread.pop();$posRotationIncrements = $thread.pop();$pitch = $thread.pop();$yaw = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n', 'function nme_Entity_setPositionAndRotationDirect($this, $x, $y, $z, $yaw, $pitch, $posRotationIncrements, $teleport) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$teleport = $thread.pop();$posRotationIncrements = $thread.pop();$pitch = $thread.pop();$yaw = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n        if ($this.$world0 && $this.$world0.$isRemote && $this instanceof nmei_EntityItem) {\n            try {\n                var $wG = typeof self !== \'undefined\' ? self : globalThis;\n                var $wM = $wG.__itemDbg || ($wG.__itemDbg = {});\n                var $wK = \'s\' + $this.$entityId;\n                var $wN = ($wM[$wK] = ($wM[$wK] || 0) + 1);\n                if ($wN <= 40 || $wN % 10 === 0) {\n                    var $wS = ((new Error()).stack || \'\').split(\'\\n\').slice(1, 4);\n                    for (var $wi = 0; $wi < $wS.length; $wi++) {\n                        var $wf = $wS[$wi];\n                        var $wp = $wf.indexOf(\'(\');\n                        if ($wp > 0) $wS[$wi] = $wf.substring(0, $wp);\n                    }\n                    console.log(\'[ITEMDBG]\', \'POS\', \'id=\' + $this.$entityId, \'to=\' + (+($x)).toFixed(3) + \'|\' + (+($y)).toFixed(3) + \'|\' + (+($z)).toFixed(3), \'from=\' + (+($this.$posX)).toFixed(3) + \'|\' + (+($this.$posY)).toFixed(3) + \'|\' + (+($this.$posZ)).toFixed(3), \'st=\' + $wS.join(\'<-\'));\n                }\n            } catch ($wE) {}\n        }\n', 2]]);
    patch('nme_Entity_setVelocity', [['function nme_Entity_setVelocity($this, $x, $y, $z) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n', 'function nme_Entity_setVelocity($this, $x, $y, $z) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$z = $thread.pop();$y = $thread.pop();$x = $thread.pop();$this = $thread.pop();\n        }\n        if ($this.$world0 && $this.$world0.$isRemote && $this instanceof nmei_EntityItem) {\n            try {\n                var $wG = typeof self !== \'undefined\' ? self : globalThis;\n                var $wM = $wG.__itemDbg || ($wG.__itemDbg = {});\n                var $wK = \'v\' + $this.$entityId;\n                var $wN = ($wM[$wK] = ($wM[$wK] || 0) + 1);\n                if ($wN <= 40 || $wN % 10 === 0) {\n                    var $wS = ((new Error()).stack || \'\').split(\'\\n\').slice(1, 4);\n                    for (var $wi = 0; $wi < $wS.length; $wi++) {\n                        var $wf = $wS[$wi];\n                        var $wp = $wf.indexOf(\'(\');\n                        if ($wp > 0) $wS[$wi] = $wf.substring(0, $wp);\n                    }\n                    console.log(\'[ITEMDBG]\', \'VEL\', \'id=\' + $this.$entityId, \'v=\' + (+($x)).toFixed(4) + \'|\' + (+($y)).toFixed(4) + \'|\' + (+($z)).toFixed(4), \'from=\' + (+($this.$motionX)).toFixed(4) + \'|\' + (+($this.$motionY)).toFixed(4) + \'|\' + (+($this.$motionZ)).toFixed(4), \'st=\' + $wS.join(\'<-\'));\n                }\n            } catch ($wE) {}\n        }\n', 2]]);

    /* batch5: AttackEntityEvent + CriticalHitEvent (attackTargetEntityWithCurrentItem),
     * LootingLevelEvent (onDeath drop roll, killer broadened to EntityLivingBase per
     * ForgeHooks.getLootingLevel), EntityTravelToDimensionEvent (changeDimension),
     * isEntityInsideMaterial hook (isInsideOfMaterial), and the sleep trio
     * PlayerSleepInBedEvent / SleepingTimeCheckEvent / PlayerWakeUpEvent (trySleep,
     * wakeUpPlayer). onPlayerAttack has no call site: the client has no
     * EntityPlayer.attackEntityFrom override, so the shipped onLivingAttack at the
     * EntityLivingBase entry already covers players (Forge's per-player hook fires
     * at the same position). */
    patch('nmep_EntityPlayer_attackTargetEntityWithCurrentItem', [['case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = $targetEntity.$canBeAttackedWithItem();', 'case 0:\n            $tmp = forgejsWorldBridge()?.attackEntity($this, $targetEntity);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined && !$tmp)\n                return;\n            $ptr = 1;\n        case 1:\n            $tmp = $targetEntity.$canBeAttackedWithItem();', 2]]);
    patch('nmep_EntityPlayer_attackTargetEntityWithCurrentItem', [['            if ($flag2)\n                $f3 = $f3 * 1.5;', '            $tmp = forgejsWorldBridge()?.getCriticalHit($this, $targetEntity, $flag2, $flag2 ? 1.5 : 1.0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined) {\n                if ($flag2)\n                    $f3 = $f3 * 1.5;\n            } else if ($tmp !== null) {\n                $flag2 = 1;\n                $f3 = $f3 * $tmp;\n            } else {\n                $flag2 = 0;\n            }', 8]]);
    patch('nme_EntityLivingBase_onDeath', [['$i = 0;\n            if ($entity instanceof nmep_EntityPlayer) {\n                $entity = $entity;\n                $ptr = 6;\n                continue main;\n            }', '$i = 0;\n            if ($entity instanceof nme_EntityLivingBase) {\n                $entity = $entity;\n                $ptr = 6;\n                continue main;\n            }', 2]]);
    patch('nme_EntityLivingBase_onDeath', [['            $i = $tmp;\n            $ptr = 7;', '            $i = $tmp;\n            $tmp = forgejsWorldBridge()?.getLootingLevel($this, $cause, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (typeof $tmp === \'number\')\n                $i = $tmp;\n            $ptr = 7;', 2]]);
    patch('nme_Entity_changeDimension', [['case 0:\n            if (!$this.$world0.$isRemote && !$this.$isDead) {\n                $ptr = 1;\n                continue main;\n            }\n            return null;', 'case 0:\n            if (!$this.$world0.$isRemote && !$this.$isDead) {\n                $tmp = forgejsWorldBridge()?.travelToDimension($this, $dimensionIn);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined && !$tmp)\n                    return null;\n                $ptr = 1;\n                continue main;\n            }\n            return null;', 2]]);
    patch('nme_Entity_isInsideOfMaterial', [['case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);', 'case 4:\n            if ($iblockstate !== undefined && $iblockstate !== null && typeof $iblockstate.$block.$isEntityInsideMaterial === \'function\') {\n                $tmp = $iblockstate.$block.$isEntityInsideMaterial($this.$world0, $blockpos, $iblockstate, $this, $d0, $materialIn, 1);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($tmp !== undefined && $tmp !== null)\n                    return $tmp;\n            }\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);', 2]]);
    patch('nmep_EntityPlayer_trySleep', [['case 0:\n            $enumfacing = $this.$world0;\n            $ptr = 1;', 'case 0:\n            $tmp = forgejsWorldBridge()?.onPlayerSleepInBed($this, $bedLocation);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined && $tmp !== null)\n                return $tmp;\n            $enumfacing = $this.$world0;\n            $ptr = 1;', 2]]);
    patch('nmep_EntityPlayer_trySleep', [['            if (nmw_World_isDaytime($this.$world0)) {\n                nmep_EntityPlayer$SleepResult_$callClinit();\n                return nmep_EntityPlayer$SleepResult_NOT_POSSIBLE_NOW;\n            }', '            $tmp = forgejsWorldBridge()?.fireSleepingTimeCheck($this, $bedLocation);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined ? nmw_World_isDaytime($this.$world0) : !$tmp) {\n                nmep_EntityPlayer$SleepResult_$callClinit();\n                return nmep_EntityPlayer$SleepResult_NOT_POSSIBLE_NOW;\n            }', 2]]);
    patch('nmep_EntityPlayer_wakeUpPlayer', [['case 0:\n            var$4 = 0.6000000238418579;', 'case 0:\n            $tmp = forgejsWorldBridge()?.onPlayerWakeup($this, $immediately, $updateWorldFlag, $setSpawn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = 0.6000000238418579;', 2]]);

    /* batch11: Minecraft's own client-loop events. ClientTick and
     * WorldEvent.Unload already ride installForgeLifecycle's runTick and
     * loadWorld wraps; these are the remaining surfaces: RenderTick around
     * updateCameraAndRender, Key/MouseInput at the raw-input loops, the
     * MouseEvent cancel gate before button handling, and the two empty-hand
     * interact events. setListener switches to getRenderViewEntity (MC-46445). */
    patch('nmc_Minecraft_runGameLoop', [[
        '        case 26:\n            nmcr_EntityRenderer_updateCameraAndRender(var$1, var$3, $i1);\n            if ($rt_suspending()) {\n                break main;\n            }',
        '        case 26:\n            window.forgejsClient?.fireRenderTick?.(\'START\', var$3);\n            nmcr_EntityRenderer_updateCameraAndRender(var$1, var$3, $i1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            window.forgejsClient?.fireRenderTick?.(\'END\', var$3);'
    ], [
        '            var$1 = $this.$mcSoundHandler;\n            var$5 = $this.$player;\n            var$3 = $this.$timer.$field_194147_b;\n            var$1 = var$1.$sndManager;',
        '            var$1 = $this.$mcSoundHandler;\n            var$5 = nmc_Minecraft_getRenderViewEntity($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $this.$timer.$field_194147_b;\n            var$1 = var$1.$sndManager;'
    ]]);
    patch('nmc_Minecraft_runTickKeyboard', [[
        '        case 2:\n            nmc_Minecraft_processKeyBinds($this);',
        '        case 2:\n            window.forgejsClient?.fireKeyInput?.();\n            nmc_Minecraft_processKeyBinds($this);'
    ]]);
    patch('nmc_Minecraft_runTickMouse', [[
        '            $k = $tmp;\n            if (!$k)\n                return;',
        '            $k = $tmp;\n            if (!$k) {\n                window.forgejsClient?.fireMouseInput?.();\n                return;\n            }\n            if (window.forgejsClient?.fireMouseEvent?.()) {\n                $ptr = 1;\n                continue main;\n            }'
    ]]);
    patch('nmc_Minecraft_rightClickMouse', [[
        '                $ptr = 6;\n                continue main;\n            }\n            $ii = $ii + 1 | 0;',
        '                $ptr = 6;\n                continue main;\n            }\n            window.forgejsClient?.onEmptyClick?.($this.$player, $enumhand);\n            $ii = $ii + 1 | 0;'
    ]]);
    patch('nmc_Minecraft_clickMouse', [[
        '        case 10:\n            nmep_EntityPlayer_resetCooldown(var$1);\n            if ($rt_suspending()) {\n                break main;\n            }',
        '        case 10:\n            nmep_EntityPlayer_resetCooldown(var$1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            window.forgejsClient?.onEmptyLeftClick?.($this.$player);'
    ]]);

    /* ServerNotificationManager's sorted lists are torn down to null by
     * Minecraft.loadWorld's unload path, but PlayerControllerMP.updateController
     * keeps calling runTick on the very next frame (and GuiScreenNotifications
     * reads the same fields) - null.$size0 crashed the client the first time a
     * world was actually left. Nothing tests these fields for null; NetHandlerPlay
     * Client's constructor establishes empty lists, so restore that invariant
     * instead of nulling. */
    patch('nmc_Minecraft_loadWorld', [[
        '            var$5.$sortedNotifList = null;\n            var$5.$sortedDisplayNotifList = null;',
        '            var$5.$sortedNotifList = ju_ArrayList__init_1(0);\n            var$5.$sortedDisplayNotifList = ju_ArrayList__init_1(0);'
    ]]);

    /* The same loadWorld window, one hazard over: runTick's updateController
     * call is guarded by world !== null only, so a teardown frame that nulls
     * playerController while the world reference is still set would invoke it
     * on null (the exact shape of the notification crash, one field over).
     * The assignment is the sole producer of the slot case 7 consumes. */
    patch('nmc_Minecraft_runTick', [[
        '            if (!$this.$isGamePaused0 && $this.$world !== null) {\n                $throwable2 = $this.$playerController;',
        '            if (!$this.$isGamePaused0 && $this.$world !== null && $this.$playerController !== null) {\n                $throwable2 = $this.$playerController;'
    ]]);

    /* batch12: the three EntityLivingBase leftovers. shouldDismountInWater
     * replaces the riding instanceof check with the Entity hook (default
     * rides exactly the vanilla condition); onEntitySwing runs before the
     * swing-progress gate and a true return skips the swing; the equipment
     * change event posts after the tracking packet on the not-equal path.
     * Both instance hooks are typeof-guarded with the vanilla default. */
    patch('nme_EntityLivingBase_onEntityUpdate', [[
        '        case 20:\n            $tmp = nme_Entity_isRiding($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if ($flag && $this.$ridingEntity instanceof nme_EntityLivingBase) {',
        '        case 20:\n            $tmp = nme_Entity_isRiding($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if ($flag && $this.$ridingEntity !== null && (typeof $this.$ridingEntity.$shouldDismountInWater === \'function\' ? $this.$ridingEntity.$shouldDismountInWater($this) : ($this.$ridingEntity instanceof nme_EntityLivingBase))) {'
    ]]);
    patch('nme_EntityLivingBase_swingArm', [[
        '        case 0:\n            if ($this.$isSwingInProgress) {\n                var$2 = $this.$swingProgressInt;',
        '        case 0:\n            $tmp = nme_EntityLivingBase_getHeldItem($this, $hand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $tmp;\n            $tmp = nmi_ItemStack_func_190926_b(var$2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $tmp = nmi_ItemStack_getItem(var$2);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if (typeof $tmp.$onEntitySwing === \'function\') {\n                    $tmp = $tmp.$onEntitySwing($this, var$2);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    if ($tmp)\n                        return;\n                }\n            }\n            if ($this.$isSwingInProgress) {\n                var$2 = $this.$swingProgressInt;'
    ]]);
    patch('nme_EntityLivingBase_onUpdate', [[
        '        case 19:\n            nme_EntityTracker_sendToAllTrackingEntity(var$16, $this, var$17);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 20;',
        '        case 19:\n            nme_EntityTracker_sendToAllTrackingEntity(var$16, $this, var$17);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsEntityBridge()?.onLivingEquipmentChange($this, $entityequipmentslot, $itemstack, $itemstack1);\n            $ptr = 20;'
    ]]);


    /* batch13: EntityPlayer (PlayerTick, sleeping gate, shield, interact,
     * damage hooks, bed, NameFormat). */

patch('nmep_EntityPlayer_onUpdate', [
        ['        case 0:\n            $ptr = 1;\n        case 1:\n            $tmp = $this.$isSpectator();',
         '        case 0:\n            forgejsEntityBridge()?.firePlayerTick(\'START\', $this);\n            $ptr = 1;\n        case 1:\n            $tmp = $this.$isSpectator();'],
        ['            nmep_EntityPlayer_updateSize($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '            nmep_EntityPlayer_updateSize($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsEntityBridge()?.firePlayerTick(\'END\', $this);\n            return;'],
        ['            if (!nmw_World_isDaytime($this.$world0)) {\n                $ptr = 3;\n                continue main;\n            }',
         '            $tmp = forgejsWorldBridge()?.fireSleepingTimeCheck($this, $this.$bedLocation);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined ? !nmw_World_isDaytime($this.$world0) : $tmp) {\n                $ptr = 3;\n                continue main;\n            }']
    ]);

patch('nmep_EntityPlayer_updateRidden', [
        ['if (var$7 instanceof nmep_EntityPig) {\n                    $this.$rotationPitch = $f1;',
         'if (var$7 instanceof nme_EntityLivingBase && (typeof var$7.$shouldRiderFaceForward === \'function\' ? var$7.$shouldRiderFaceForward($this) : (var$7 instanceof nmep_EntityPig))) {\n                    $this.$rotationPitch = $f1;', 2],
        ['if (var$7 instanceof nmep_EntityPig) {\n                $this.$rotationPitch = $f1;',
         'if (var$7 instanceof nme_EntityLivingBase && (typeof var$7.$shouldRiderFaceForward === \'function\' ? var$7.$shouldRiderFaceForward($this) : (var$7 instanceof nmep_EntityPig))) {\n                $this.$rotationPitch = $f1;', 6]
    ]);

patch('nmep_EntityPlayer_func_190629_c', [
        ['        var var$2, $ptr, $tmp;\n',
         '        var var$2, var$3, $ptr, $tmp;\n'],
        ['$rt_nativeThread().push($this, $p_190629_1_, var$2, $ptr);',
         '$rt_nativeThread().push(var$3, $this, $p_190629_1_, var$2, $ptr);'],
        ['$ptr = $thread.pop();var$2 = $thread.pop();$p_190629_1_ = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();var$2 = $thread.pop();$p_190629_1_ = $thread.pop();$this = $thread.pop();var$3 = $thread.pop();'],
        ['        case 2:\n            $tmp = nme_EntityLivingBase_getHeldItemMainhand($p_190629_1_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $p_190629_1_ = $tmp;',
         '        case 2:\n            $tmp = nme_EntityLivingBase_getHeldItemMainhand($p_190629_1_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $p_190629_1_;\n            $p_190629_1_ = $tmp;'],
        ['        case 3:\n            $tmp = nmi_ItemStack_getItem($p_190629_1_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $p_190629_1_ = $tmp;\n            if (!($p_190629_1_ instanceof nmi_ItemAxe))\n                return;',
         '        case 3:\n            $tmp = nmi_ItemStack_getItem($p_190629_1_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $p_190629_1_;\n            $p_190629_1_ = $tmp;\n            if (!(typeof $p_190629_1_.$canDisableShield === \'function\' ? $p_190629_1_.$canDisableShield(var$2, $this.$activeItemStack, $this, var$3) : ($p_190629_1_ instanceof nmi_ItemAxe)))\n                return;']
    ]);

patch('nmep_EntityPlayer_damageShield', [
        ['        var $enumhand, $i, var$4, var$5, var$6, $ptr, $tmp;\n',
         '        var $enumhand, $i, var$4, var$5, var$6, $copyBefore, $ptr, $tmp;\n'],
        ['$rt_nativeThread().push($this, $damage, $enumhand, $i, var$4, var$5, var$6, $ptr);',
         '$rt_nativeThread().push($copyBefore, $this, $damage, $enumhand, $i, var$4, var$5, var$6, $ptr);'],
        ['$ptr = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();var$4 = $thread.pop();$i = $thread.pop();$enumhand = $thread.pop();$damage = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();var$4 = $thread.pop();$i = $thread.pop();$enumhand = $thread.pop();$damage = $thread.pop();$this = $thread.pop();$copyBefore = $thread.pop();'],
        ['            if ($enumhand !== nmi_Items_SHIELD)\n                return;',
         '            if (!(typeof $enumhand.$isShield === \'function\' ? $enumhand.$isShield($this.$activeItemStack, $this) : ($enumhand === nmi_Items_SHIELD)))\n                return;'],
        ['        case 3:\n            nmi_ItemStack_damageItem($enumhand, $i, $this);',
         '        case 3:\n            $copyBefore = nmi_ItemStack_copy($this.$activeItemStack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmi_ItemStack_damageItem($enumhand, $i, $this);'],
        ['            $enumhand = $tmp;\n            nmu_EnumHand_$callClinit();',
         '            $enumhand = $tmp;\n            forgejsEntityBridge()?.onPlayerDestroyItem($this, $copyBefore, $enumhand);\n            nmu_EnumHand_$callClinit();']
    ]);

patch('nmep_EntityPlayer_damageEntity', [
        ['        case 1:\n            $tmp = $this.$isEntityInvulnerable($damageSrc);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (var$3)\n                return;\n            $ptr = 2;',
         '        case 1:\n            $tmp = $this.$isEntityInvulnerable($damageSrc);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (var$3)\n                return;\n            var $hurtBridge = forgejsEntityBridge();\n            if ($hurtBridge) {\n                $damageAmount = $hurtBridge.onLivingHurt($this, $damageSrc, $damageAmount);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if (!($damageAmount > 0))\n                    return;\n            }\n            $ptr = 2;'],
        ['        case 6:\n            nmep_EntityPlayer_setAbsorptionAmount($this, $damageAmount);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$4 === 0.0)\n                return;',
         '        case 6:\n            nmep_EntityPlayer_setAbsorptionAmount($this, $damageAmount);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $damageBridge = forgejsEntityBridge();\n            if ($damageBridge) {\n                var$4 = $damageBridge.onLivingDamage($this, $damageSrc, var$4);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            if (var$4 === 0.0)\n                return;']
    ]);

patch('nmep_EntityPlayer_func_190775_a', [
        ['        case 2:\n            $tmp = nme_EntityLivingBase_getHeldItem($this, $p_190775_2_);',
         '        case 2:\n            $tmp = forgejsEntityBridge()?.onInteractEntity($this, $p_190775_1_, $p_190775_2_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined && $tmp !== null)\n                return $tmp;\n            $tmp = nme_EntityLivingBase_getHeldItem($this, $p_190775_2_);'],
        ['        case 12:\n            nmi_ItemStack_func_190920_e($itemstack, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmu_EnumActionResult_$callClinit();\n            return nmu_EnumActionResult_SUCCESS;',
         '        case 12:\n            nmi_ItemStack_func_190920_e($itemstack, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmi_ItemStack_func_190926_b($itemstack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$this.$capabilities.$isCreativeMode && $tmp)\n                forgejsEntityBridge()?.onPlayerDestroyItem($this, $itemstack1, $p_190775_2_);\n            nmu_EnumActionResult_$callClinit();\n            return nmu_EnumActionResult_SUCCESS;'],
        ['        case 15:\n            nme_EntityLivingBase_setHeldItem($this, $p_190775_2_, $p_190775_1_);',
         '        case 15:\n            forgejsEntityBridge()?.onPlayerDestroyItem($this, $itemstack1, $p_190775_2_);\n            nme_EntityLivingBase_setHeldItem($this, $p_190775_2_, $p_190775_1_);']
    ]);

patch('nmep_EntityPlayer_attackTargetEntityWithCurrentItem', [
        ['        var $j, $itemstack, var$4, $f, $k, $entitylivingbase, $f1, $f5, $f2, $f3, $flag, $flag1, $i, $d0, var$16, $flag2, $flag3, $f4, $flag4, $itemstack1, $ientitymultipart, $d1, $d2, $d3, $flag5, var$27, var$28, $ptr, $tmp;\n',
         '        var $j, $itemstack, var$4, $f, $k, $entitylivingbase, $f1, $f5, $f2, $f3, $flag, $flag1, $i, $d0, var$16, $flag2, $flag3, $f4, $flag4, $itemstack1, $ientitymultipart, $d1, $d2, $d3, $flag5, var$27, var$28, $beforeCopy, $ptr, $tmp;\n'],
        ['$rt_nativeThread().push($this, $targetEntity, $j, $itemstack, var$4, $f, $k, $entitylivingbase,',
         '$rt_nativeThread().push($beforeCopy, $this, $targetEntity, $j, $itemstack, var$4, $f, $k, $entitylivingbase,'],
        ['$targetEntity = $thread.pop();$this = $thread.pop();',
         '$targetEntity = $thread.pop();$this = $thread.pop();$beforeCopy = $thread.pop();'],
        ['        case 80:\n            nmi_ItemStack_hitEntity($itemstack1, $itemstack, $this);',
         '        case 80:\n            $beforeCopy = nmi_ItemStack_copy($itemstack1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmi_ItemStack_hitEntity($itemstack1, $itemstack, $this);'],
        ['            nmu_EnumHand_$callClinit();\n            $itemstack = nmu_EnumHand_MAIN_HAND;\n            $entitylivingbase = nmi_ItemStack_field_190927_a;\n            $ptr = 83;',
         '            nmu_EnumHand_$callClinit();\n            $itemstack = nmu_EnumHand_MAIN_HAND;\n            $entitylivingbase = nmi_ItemStack_field_190927_a;\n            forgejsEntityBridge()?.onPlayerDestroyItem($this, $beforeCopy, nmu_EnumHand_MAIN_HAND);\n            $ptr = 83;']
    ]);

patch('nmep_EntityPlayer_func_190777_m', [
        ['            var$4 = $this.$cooldownTracker;\n            var$5 = nmi_Items_SHIELD;',
         '            var$4 = $this.$cooldownTracker;\n            $tmp = nmi_ItemStack_getItem($this.$activeItemStack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$5 = $tmp;']
    ]);

patch('nmep_EntityPlayer_getBedSpawnLocation', [
        ['            if ($block === nmi_Blocks_BED) {',
         '            if ((typeof $block.$isBed === \'function\' ? $block.$isBed(var$4, $worldIn, $bedLocation, null) : ($block === nmi_Blocks_BED))) {'],
        ['            $tmp = nmb_BlockBed_getSafeExitLocation($worldIn, $bedLocation, $forceSpawn);',
         '            $tmp = typeof $block.$getBedSpawnPosition === \'function\' ? $block.$getBedSpawnPosition(var$4, $worldIn, $bedLocation, null) : nmb_BlockBed_getSafeExitLocation($worldIn, $bedLocation, $forceSpawn);']
    ]);

patch('nmep_EntityPlayer_getBedOrientationInDegrees', [
        ['        case 2:\n            nmb_BlockHorizontal_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = nmb_BlockHorizontal_FACING;\n            $ptr = 3;\n        case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($enumfacing, var$2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = $tmp;\n            $enumfacing = $enumfacing;\n            $ptr = 4;',
         '        case 2:\n            nmb_BlockHorizontal_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $enumfacing.$block;\n            if (typeof var$2.$isBed === \'function\') {\n                if (!var$2.$isBed($enumfacing, $this.$world0, $this.$bedLocation, $this))\n                    return 0.0;\n            } else if (var$2 !== nmi_Blocks_BED) {\n                return 0.0;\n            }\n            if (typeof var$2.$getBedDirection === \'function\') {\n                $tmp = var$2.$getBedDirection($enumfacing, $this.$world0, $this.$bedLocation);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $enumfacing = $tmp;\n            } else {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($enumfacing, nmb_BlockHorizontal_FACING);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $enumfacing = $tmp;\n            }\n            $ptr = 4;']
    ]);

patch('nmep_EntityPlayer_getDisplayName', [
        ['            var$3 = $tmp;\n            $ptr = 3;',
         '            var$3 = $tmp;\n            $tmp = forgejsEntityBridge()?.getPlayerDisplayName($this, var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp !== undefined)\n                var$3 = $tmp;\n            $ptr = 3;']
    ]);
    /* Resolved through window-or-self like the world bridge: the integrated
     * server runs these entity methods inside a worker where there is no
     * window, and a missing bridge must read as undefined (vanilla path),
     * never throw out of an entity tick. */
    if (changed && text.indexOf('function forgejsEntityBridge()') < 0) {
        text = 'function forgejsEntityBridge() {\n'
             + '  try {\n'
             + '    var scope = typeof window !== \'undefined\' ? window : (typeof self !== \'undefined\' ? self : null);\n'
             + '    var client = scope && scope.forgejsClient;\n'
             + '    return (client && client.__forgejsEntityEvents === 1) ? client : null;\n'
             + '  } catch (error) {\n'
             + '    return null;\n'
             + '  }\n'
             + '}\n' + text;
    }
    /* Forge RecipeBookClient.rebuildTable (RecipeBookClient.java.patch):
     * mods call the static after rebaking recipes; the payload has no such
     * method, so route it through a fresh clinit (the statics are rebuilt
     * from CraftingManager, which is exactly what rebuildTable does). Frame
     * machinery mirrors the payload so a mid-clinit suspend resumes safely. */
    if (changed && text.indexOf('function nmcu_RecipeBookClient_rebuildTable(') < 0) {
     var rbAt = text.indexOf('function nmcu_RecipeBookClient__clinit_(');
     if (rbAt >= 0) text = text.slice(0, rbAt)
        + 'function nmcu_RecipeBookClient_rebuildTable() {\n'
             + '  var $ptr, $tmp;\n'
             + '  $ptr = 0;\n'
             + '  if ($rt_resuming()) {\n'
             + '    var $thread = $rt_nativeThread();\n'
             + '    $ptr = $thread.pop();\n'
             + '  }\n'
             + '  main: while (true) { switch ($ptr) {\n'
             + '  case 0:\n'
             + '    $tmp = nmcu_RecipeBookClient__clinit_();\n'
             + '    if ($rt_suspending()) { break main; }\n'
             + '    return;\n'
             + '  default: $rt_invalidPointer();\n'
             + '  }}\n'
             + '  $rt_nativeThread().push($ptr);\n'
             + '}\n'
        + text.slice(rbAt);
    }
    /* batch27: EntityMinecart.java.patch — func_184230_a fires a cancellable
     * MinecartInteractEvent at the top of each cart type's
     * processInitialInteract. The Forge-added super fn has no payload
     * counterpart, so each subclass inlines the bridge call directly. */
    patch('nmei_EntityMinecartEmpty_processInitialInteract', [
        ['        case 0:\n            $ptr = 1;',
         '        case 0:\n            $tmp = forgejsEntityBridge()?.onMinecartInteract($this, $player, $stack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                return 1;\n            }\n            $ptr = 1;']
    ]);

    patch('nmei_EntityMinecartCommandBlock_processInitialInteract', [
        ['        case 0:\n            $stack = $this.$commandBlockLogic;',
         '        case 0:\n            $tmp = forgejsEntityBridge()?.onMinecartInteract($this, $player, $stack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                return 1;\n            }\n            $stack = $this.$commandBlockLogic;']
    ]);

    patch('nmei_EntityMinecartFurnace_processInitialInteract', [
        ['        case 0:\n            $ptr = 1;',
         '        case 0:\n            $tmp = forgejsEntityBridge()?.onMinecartInteract($this, $player, $stack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                return 1;\n            }\n            $ptr = 1;']
    ]);

    patch('nmei_EntityMinecartHopper_processInitialInteract', [
        ['        case 0:\n            if ($this.$world0.$isRemote)\n                return 1;',
         '        case 0:\n            $tmp = forgejsEntityBridge()?.onMinecartInteract($this, $player, $stack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                return 1;\n            }\n            if ($this.$world0.$isRemote)\n                return 1;']
    ]);

    /* ItemFlintAndSteel.java.patch — the AIR test is World.isAirBlock, not a
     * Material probe (payload var roles: worldIn=world, pos=worldPos). */
    patch('nmi_ItemFlintAndSteel_onItemUse', [
        ['        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 5;\n        case 5:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pos === nmbm_Material_AIR) {\n                $ptr = 6;\n                continue main;\n            }',
         '        case 4:\n            $tmp = nmw_World_isAirBlock($playerIn, $worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $pos = $tmp;\n            $ptr = 5;\n        case 5:\n            if ($pos) {\n                $ptr = 6;\n                continue main;\n            }']
    ]);

    /* WorldGenHellLava.java.patch — same isAirBlock swap; case6 re-derives the
     * block state itself, so the bool result in $iblockstate is safe. */
    patch('nmwgf_WorldGenHellLava_generate', [
        ['        case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $ptr = 4;\n        case 4:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($iblockstate !== nmbm_Material_AIR) {\n                $ptr = 6;\n                continue main;\n            }',
         '        case 3:\n            $tmp = nmw_World_isAirBlock($worldIn, $position);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $ptr = 4;\n        case 4:\n            if (!$iblockstate) {\n                $ptr = 6;\n                continue main;\n            }']
    ]);

    /* TileEntityPiston.java.patch — the slime special-case reads
     * Block.isStickyBlock through the epilogue shim. */
    patch('nmt_TileEntityPiston_moveCollidedEntities', [
        ['                $flag = $this.$pistonState.$block !== nmi_Blocks_SLIME_BLOCK ? 0 : 1;',
         '                $tmp = $this.$pistonState.$block.$isStickyBlock($this.$pistonState);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $flag = $tmp;']
    ]);

    /* TileEntitySign.java.patch — the fake command source allows level <= 2. */
    patch('nmt_TileEntitySign$1_canCommandSenderUseCommand', [
        ['        return 1;', '        return $permLevel <= 2 ? 1 : 0;']
    ]);

    /* Forge EntityMinecart.moveMinecartOnRail (EntityMinecart.java.patch): the
     * rail-move block lifted out of moveAlongTrack so mods can override it.
     * Frame machinery mirrors the payload; call site replaces the inlined
     * block in nmei_EntityMinecart_moveAlongTrack. */
    if (changed && text.indexOf('function nmei_EntityMinecart_moveMinecartOnRail(') < 0) {
     var railAt = text.indexOf('function nmei_EntityMinecart_moveAlongTrack(');
     if (railAt >= 0) text = text.slice(0, railAt)
        + 'function nmei_EntityMinecart_moveMinecartOnRail($this, $pos) {\n'
             + '  var $d22, $d23, $d11, $d13, $j, $state, $ptr, $tmp;\n'
             + '  $ptr = 0;\n'
             + '  if ($rt_resuming()) {\n'
             + '    var $thread = $rt_nativeThread();\n'
             + '    $ptr = $thread.pop();$state = $thread.pop();$j = $thread.pop();$d13 = $thread.pop();$d11 = $thread.pop();$d23 = $thread.pop();$d22 = $thread.pop();$pos = $thread.pop();$this = $thread.pop();\n'
             + '  }\n'
             + '  main: while (true) { switch ($ptr) {\n'
             + '  case 0:\n'
             + '    $d22 = $this.$motionX;\n'
             + '    $d23 = $this.$motionZ;\n'
             + '    $ptr = 1;\n'
             + '  case 1:\n'
             + '    $tmp = nme_Entity_isBeingRidden($this);\n'
             + '    if ($rt_suspending()) { break main; }\n'
             + '    $j = $tmp;\n'
             + '    if ($j) {\n'
             + '      $d22 = $d22 * 0.75;\n'
             + '      $d23 = $d23 * 0.75;\n'
             + '    }\n'
             + '    $ptr = 2;\n'
             + '  case 2:\n'
             + '    $tmp = $this.$getMaximumSpeed();\n'
             + '    if ($rt_suspending()) { break main; }\n'
             + '    $d13 = $tmp;\n'
             + '    $d11 =  -$d13;\n'
             + '    $ptr = 3;\n'
             + '  case 3:\n'
             + '    $tmp = nmum_MathHelper_clamp0($d22, $d11, $d13);\n'
             + '    if ($rt_suspending()) { break main; }\n'
             + '    $d22 = $tmp;\n'
             + '    $ptr = 4;\n'
             + '  case 4:\n'
             + '    $tmp = nmum_MathHelper_clamp0($d23, $d11, $d13);\n'
             + '    if ($rt_suspending()) { break main; }\n'
             + '    $d23 = $tmp;\n'
             + '    nme_MoverType_$callClinit();\n'
             + '    $state = nme_MoverType_SELF;\n'
             + '    $d11 = 0.0;\n'
             + '    $ptr = 5;\n'
             + '  case 5:\n'
             + '    $tmp = nme_Entity_moveEntity($this, $state, $d22, $d11, $d23);\n'
             + '    if ($rt_suspending()) { break main; }\n'
             + '    return;\n'
             + '  default: $rt_invalidPointer();\n'
             + '  }}\n'
             + '  $rt_nativeThread().push($this, $pos, $d22, $d23, $d11, $d13, $j, $state, $ptr);\n'
            + '}\n'
        + text.slice(railAt);
    }
    /* batch28: EntityMinecart.java.patch open hunks 4/5/7/8/10/11/12/15/16/17
     * + EntityMinecartContainer hunk 2. Forge's new methods live as epilogue
     * prototype shims with vanilla-equivalent defaults. */

    /* hunk7+8 (func_180459_n = moveDerailedMinecart): air lateral speed cap
     * + vertical air-speed handling; moveY feeds moveEntity without persisting
     * (except the 0.15 slow-horizontal case, exactly as Forge writes it). */
    patch('nmei_EntityMinecart_moveDerailedMinecart', [
        ['            $d0 = $tmp;\n            var$2 = $this.$motionX;',
         '            $d0 = $tmp;\n            $d0 = $this.$onGround ? $d0 : $this.$getMaxSpeedAirLateral();\n            var$2 = $this.$motionX;'],
        ['            $this.$motionZ = $d0;\n            if ($this.$onGround) {',
         '            $this.$motionZ = $d0;\n            var$2 = $this.$motionY;\n            if ($this.$getMaxSpeedAirVertical() > 0 && $this.$motionY > $this.$getMaxSpeedAirVertical()) {\n                var$2 = $this.$getMaxSpeedAirVertical();\n                if (jl_Math_abs2($this.$motionX) < 0.3 && jl_Math_abs2($this.$motionZ) < 0.3) {\n                    var$2 = 0.15;\n                    $this.$motionY = var$2;\n                }\n            }\n            if ($this.$onGround) {'],
        ['            var$4 = nme_MoverType_SELF;\n            $d0 = $this.$motionX;\n            var$2 = $this.$motionY;\n            var$3 = $this.$motionZ;',
         '            var$4 = nme_MoverType_SELF;\n            $d0 = $this.$motionX;\n            var$3 = $this.$motionZ;']
    ]);

    /* hunk10+11+12 (moveAlongTrack): rail-function gates + the rail-move block
     * extracted into the injected moveMinecartOnRail; onMinecartPass hook. */
    patch('nmei_EntityMinecart_moveAlongTrack', [
        ['$d22 = $this.$motionX;\n            $d23 = $this.$motionZ;\n            $ptr = 12;\n        case 12:\n            $tmp = nme_Entity_isBeingRidden($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $j = $tmp;\n            if ($j) {\n                $d22 = $d22 * 0.75;\n                $d23 = $d23 * 0.75;\n            }\n            $ptr = 13;\n        case 13:\n            $tmp = $this.$getMaximumSpeed();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $d13 = $tmp;\n            $d11 =  -$d13;\n            $ptr = 14;\n        case 14:\n            $tmp = nmum_MathHelper_clamp0($d22, $d11, $d13);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $d22 = $tmp;\n            $ptr = 15;\n        case 15:\n            $tmp = nmum_MathHelper_clamp0($d23, $d11, $d13);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $d23 = $tmp;\n            nme_MoverType_$callClinit();\n            $state = nme_MoverType_SELF;\n            $d11 = 0.0;\n            $ptr = 16;\n        case 16:\n            nme_Entity_moveEntity($this, $state, $d22, $d11, $d23);\n            if ($rt_suspending()) {\n                break main;\n            }',
         '$tmp = nmei_EntityMinecart_moveMinecartOnRail($this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }'],
        ['            if ($flag1) {\n                $d22 = $this.$motionX;',
         '            if ($flag1 && $this.$shouldDoRailFunctions()) {\n                $d22 = $this.$motionX;', 3],
        ['            if ($flag) {\n                $d22 = $this.$motionX;\n                $d22 = $d22 * $d22;\n                $d23 = $this.$motionZ;\n                $d15 = jl_Math_sqrt(',
         '            if ($this.$shouldDoRailFunctions()) {\n                $tmp = $blockrailbase.$onMinecartPass($this.$world0, $this, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            if ($flag && $this.$shouldDoRailFunctions()) {\n                $d22 = $this.$motionX;\n                $d22 = $d22 * $d22;\n                $d23 = $this.$motionZ;\n                $d15 = jl_Math_sqrt(']
    ]);

    /* hunk4+5 (onUpdate): collision-handler-aware box for both entity loops;
     * the rider gate becomes canBeRidden(). */
    patch('nmei_EntityMinecart_onUpdate', [
        ['            if ($blockpos === nmei_EntityMinecart$Type_RIDEABLE) {',
         '            if ($this.$canBeRidden()) {'],
        ['            $iblockstate = nmum_AxisAlignedBB_expand($iblockstate, 0.20000000298023224, 0.0, 0.20000000298023224);',
         '            $iblockstate = $this.$getCollisionHandler() !== null ? $this.$getCollisionHandler().$getMinecartCollisionBox($this) : nmum_AxisAlignedBB_expand($iblockstate, 0.20000000298023224, 0.0, 0.20000000298023224);', 3]
    ]);

    /* hunk15+16+17 (applyEntityCollision): MinecartCollisionEvent + handler
     * short-circuit; powered-cart tests read through isPoweredCart(). */
    patch('nmei_EntityMinecart_applyEntityCollision', [
        ['        case 0:\n            if (!$this.$world0.$isRemote && !$entityIn.$noClip && !$this.$noClip) {',
         '        case 0:\n            $tmp = forgejsEntityBridge()?.onMinecartCollision($this, $entityIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$2 = $this.$getCollisionHandler();\n            if (var$2 !== null) {\n                $tmp = var$2.$onEntityCollision($this, $entityIn);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                return;\n            }\n            if (!$this.$world0.$isRemote && !$entityIn.$noClip && !$this.$noClip) {'],
        ['            if ($vec3d1 !== nmei_EntityMinecart$Type_FURNACE) {\n                $ptr = 11;',
         '            if (!$entityIn.$isPoweredCart()) {\n                $ptr = 11;'],
        ['            if ($vec3d !== nmei_EntityMinecart$Type_FURNACE) {\n                $ptr = 15;',
         '            if (!$entityIn.$isPoweredCart()) {\n                $ptr = 15;'],
        ['            if ($vec3d1 === nmei_EntityMinecart$Type_FURNACE) {\n                $ptr = 11;',
         '            if ($this.$isPoweredCart()) {\n                $ptr = 11;'],
        ['            if ($vec3d === nmei_EntityMinecart$Type_FURNACE) {\n                $entityIn.$motionX',
         '            if ($this.$isPoweredCart()) {\n                $entityIn.$motionX']
    ]);

    /* EntityMinecartContainer hunk2: the interact event fires before the GUI. */
    patch('nmei_EntityMinecartContainer_processInitialInteract', [
        ['        case 0:\n            if ($this.$world0.$isRemote)\n                return 1;',
         '        case 0:\n            $tmp = forgejsEntityBridge()?.onMinecartInteract($this, $player, $stack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp) {\n                return 1;\n            }\n            if ($this.$world0.$isRemote)\n                return 1;']
    ]);

    /* batch29: EntityMinecart reconciliation — hunk6 MinecartUpdateEvent at
     * the onUpdate tail (right after the handleWaterMovement call, per Forge;
     * the bridge derives the rail position), hunk8 air drag through
     * $getDragAir in moveDerailedMinecart. The moveMinecartOnRail
     * resume-frame pop order was fixed above ($pos/$this were swapped
     * against the push order). */
    patch('nmei_EntityMinecart_onUpdate', [
        ['        case 44:\n            nme_Entity_handleWaterMovement($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 44:\n            nme_Entity_handleWaterMovement($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsEntityBridge()?.onMinecartUpdate($this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    patch('nmei_EntityMinecart_moveDerailedMinecart', [
        ['            if (!$this.$onGround) {\n                $this.$motionX = $this.$motionX * 0.949999988079071;\n                $this.$motionY = $this.$motionY * 0.949999988079071;\n                $this.$motionZ = $this.$motionZ * 0.949999988079071;\n            }',
         '            if (!$this.$onGround) {\n                $this.$motionX = $this.$motionX * $this.$getDragAir();\n                $this.$motionY = $this.$motionY * $this.$getDragAir();\n                $this.$motionZ = $this.$motionZ * $this.$getDragAir();\n            }']
    ]);

    return text;
}

function forgeJsBlockCallSites(text) {
    text = text.replace(/\r\n/g, '\n');
    function patch(name, edits) {
        const start = text.indexOf('function ' + name + '(');
        if (start < 0) return;
        const end = text.indexOf('\n    function ', start);
        if (end < 0) return;
        let body = text.slice(start, end);
        if (edits.length && typeof edits[0] === 'string') edits = [edits];
        for (const [needle, replacement, count = 2] of edits) {
            if (body.split(needle).length !== count) return;
        }
        for (const [needle, replacement] of edits) {
            body = body.split(needle).join(replacement);
        }
        text = text.slice(0, start) + body + text.slice(end);
        changed = true;
    }
    const bridge = 'forgejsBlockBridge()';
    let changed = false;

    /* Block.dropBlockAsItemWithChance: Forge replaces the inline
     * quantityDropped/item-per-drop loop with a getDrops list, runs
     * HarvestDropsEvent over it (chance is writable), then spawns the
     * surviving stacks. Without a bridge the vanilla path stands; the
     * restoring-blocksnapshots guard applies either way, as in Forge. */
    patch('nmb_Block_dropBlockAsItemWithChance', [
        ['        var $item, $i, $j, var$9, var$10, var$11, $ptr, $tmp;',
         '        var $item, $i, $j, var$9, var$10, var$11, $drops, $ptr, $tmp;'],
        ['            if ($worldIn.$isRemote)\n                return;\n            $item = $worldIn.$rand;\n            $ptr = 1;\n        case 1:\n            $tmp = $this.$quantityDroppedWithBonus($fortune, $item);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $tmp;',
         '            if ($worldIn.$isRemote || $worldIn.$restoringBlockSnapshots)\n                return;\n            $item = $worldIn.$rand;\n            $ptr = 1;\n        case 1:\n            var $harvest = ' + bridge + '?.prepareHarvest($this, $worldIn, $pos, $state, $fortune, $chance);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($harvest) {\n                $drops = $harvest.drops;\n                $chance = $harvest.chance;\n                $i = $drops.$size0;\n            } else {\n                $tmp = $this.$quantityDroppedWithBonus($fortune, $item);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $i = $tmp;\n            }'],
        ['        case 2:\n            $tmp = $this.$getItemDropped($state, $item, $fortune);',
         '        case 2:\n            if ($drops) {\n                var$9 = ju_ArrayList_get($drops, $j);\n                $ptr = 5;\n                continue main;\n            }\n            $tmp = $this.$getItemDropped($state, $item, $fortune);'],
        ['$ptr = $thread.pop();var$11 = $thread.pop();var$10 = $thread.pop();var$9 = $thread.pop();$j = $thread.pop();',
         '$ptr = $thread.pop();var$11 = $thread.pop();var$10 = $thread.pop();var$9 = $thread.pop();$drops = $thread.pop();$j = $thread.pop();'],
        ['$rt_nativeThread().push($this, $worldIn, $pos, $state, $chance, $fortune, $item, $i, $j, var$9, var$10, var$11, $ptr);',
         '$rt_nativeThread().push($this, $worldIn, $pos, $state, $chance, $fortune, $item, $i, $j, $drops, var$9, var$10, var$11, $ptr);']
    ]);

    /* Block.spawnAsEntity: Forge skips spawning while a snapshot restore is
     * running and diverts the stack into captureDrops when a caller (leaves
     * getDrops, snapshot revert) is collecting drops instead of dropping. */
    patch('nmb_Block_spawnAsEntity', [
        ['            if ($worldIn.$isRemote)\n                return;',
         '            if ($worldIn.$isRemote || $worldIn.$restoringBlockSnapshots)\n                return;'],
        ['            if (!var$4)\n                return;\n            $d0 = nle_EaglercraftRandom_nextFloat($worldIn.$rand) * 0.5 + 0.25;',
         '            if (!var$4)\n                return;\n            if (' + bridge + '?.captureSpawn($stack))\n                return;\n            $d0 = nle_EaglercraftRandom_nextFloat($worldIn.$rand) * 0.5 + 0.25;']
    ]);

    /* Block.harvestBlock: the 4-arg canSilkHarvest (silk_check_state around
     * the vanilla check), HarvestDropsEvent(silk) over a one-item list with
     * mods free to extend it, and harvesters threaded through the fortune
     * path so dropBlockAsItemWithChance can name the harvester. */
    patch('nmb_Block_harvestBlock', [
        ['        var var$7, $i, $itemstack, $ptr, $tmp;',
         '        var var$7, $i, $itemstack, $silkDrops, $ptr, $tmp;'],
        ['            $tmp = $this.$canSilkHarvest();',
         '            $tmp = ' + bridge + '?.canSilkHarvest($this, $worldIn, $pos, $state, $player);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $this.$canSilkHarvest();'],
        ['            $i = $tmp;\n            $ptr = 6;\n        case 6:\n            nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '            $i = $tmp;\n            ' + bridge + '?.setHarvester($player);\n            $ptr = 6;\n        case 6:\n            nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            ' + bridge + '?.setHarvester(null);\n            return;'],
        ['        case 8:\n            $tmp = $this.$getSilkTouchDrop($state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $tmp;\n            $ptr = 9;\n        case 9:\n            nmb_Block_spawnAsEntity($worldIn, $pos, $itemstack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 8:\n            $tmp = $this.$getSilkTouchDrop($state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $itemstack = $tmp;\n            $ptr = 9;\n        case 9:\n            $silkDrops = ' + bridge + '?.silkHarvest($worldIn, $pos, $state, $itemstack, $player);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$silkDrops)\n                $silkDrops = [$itemstack];\n            $i = 0;\n            $ptr = 10;\n        case 10:\n            if ($i >= $silkDrops.length)\n                return;\n            $itemstack = $silkDrops[$i];\n            $ptr = 11;\n        case 11:\n            nmb_Block_spawnAsEntity($worldIn, $pos, $itemstack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $i = $i + 1 | 0;\n            $ptr = 10;\n            continue main;'],
        ['$ptr = $thread.pop();$itemstack = $thread.pop();$i = $thread.pop();var$7 = $thread.pop();',
         '$ptr = $thread.pop();$silkDrops = $thread.pop();$itemstack = $thread.pop();$i = $thread.pop();var$7 = $thread.pop();'],
        ['$rt_nativeThread().push($this, $worldIn, $player, $pos, $state, $te, $stack, var$7, $i, $itemstack, $ptr);',
         '$rt_nativeThread().push($this, $worldIn, $player, $pos, $state, $te, $stack, var$7, $i, $itemstack, $silkDrops, $ptr);']
    ]);

    /* Block.isReplaceable: Forge answers with the state's material instead of
     * the base false, so mods relying on vanilla material replaceability work
     * on every block that does not override the method. */
    patch('nmb_Block_isReplaceable', [[
        '            return 0;',
        '            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return nmbm_Material_isReplaceable(nmbs_BlockStateContainer$StateImplementation_getMaterial($tmp)) ? 1 : 0;'
    ]]);

    /* Block.breakBlock: Forge clears a tile entity left by a block that grew
     * one without extending BlockContainer. */
    patch('nmb_Block_breakBlock', [[
        '        case 0:\n            return;',
        '        case 0:\n            if (nmb_Block_hasTileEntity($this) && !($this instanceof nmb_BlockContainer)) {\n                $tmp = nmw_World_removeTileEntity($worldIn, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }\n            return;'
    ]]);

    /* BlockFarmland.onFallenUpon: FarmlandTrampleEvent gates exactly the
     * trample the vanilla condition already selected for; cancel keeps the
     * farmland. The event carries dirt's default state, as Forge passes it. */
    patch('nmb_BlockFarmland_onFallenUpon', [[
        '        case 3:\n            nmb_BlockFarmland_func_190970_b($worldIn, $pos);',
        '        case 3:\n            if (' + bridge + '?.farmlandTrampleCanceled($worldIn, $pos, $fallDistance, $entityIn)) {\n                $ptr = 1;\n                continue main;\n            }\n            nmb_BlockFarmland_func_190970_b($worldIn, $pos);'
    ]]);

    /* BlockCrops.updateTick: Forge skips unloaded chunks before touching the
     * light read, gates growth on CropGrowEvent.Pre (result-aware) and fires
     * Post with the original and the state the grow produced. */
    patch('nmb_BlockCrops_updateTick', [
        ['        var var$5, var$6, $i, $f, $ptr, $tmp;',
         '        var var$5, var$6, $i, $f, $origState, $ptr, $tmp;'],
        ['            $this.$checkAndDropBlock($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$5 = nmum_BlockPos_up($pos);',
         '            $this.$checkAndDropBlock($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp)\n                return;\n            var$5 = nmum_BlockPos_up($pos);'],
        ['            var$6 = $tmp;\n            if (var$6)\n                return;\n            var$6 = $i + 1 | 0;\n            $ptr = 7;',
         '            var$6 = $tmp;\n            $origState = $state;\n            var $grow = ' + bridge + '?.cropsGrowPre($worldIn, $pos, $origState, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($grow === undefined)\n                $grow = var$6;\n            if (!$grow)\n                return;\n            var$6 = $i + 1 | 0;\n            $ptr = 7;'],
        ['        case 8:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 8:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newState = $worldIn.$getBlockState($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            ' + bridge + '?.cropsGrowPost($worldIn, $pos, $origState, $newState);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['$ptr = $thread.pop();$f = $thread.pop();$i = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();',
         '$ptr = $thread.pop();$origState = $thread.pop();$f = $thread.pop();$i = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();'],
        ['$rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, var$6, $i, $f, $ptr);',
         '$rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, var$6, $i, $f, $origState, $ptr);']
    ]);

    /* BlockCrops.canBlockStay / getGrowthChance: the soil checks move to
     * canSustainPlant(UP) and isFertile, exactly where Forge wrote them;
     * a missing bridge falls back to the vanilla farmland/canSustainBush
     * answers so pre-installer behavior is unchanged. */
    patch('nmb_BlockCrops_canBlockStay', [
        ['        var var$4, $ptr, $tmp;',
         '        var var$4, $soilWorld, $ptr, $tmp;'],
        ['        case 2:\n            $tmp = nmw_World_getBlockState($worldIn, $pos);',
         '        case 2:\n            $soilWorld = $worldIn;\n            $tmp = nmw_World_getBlockState($worldIn, $pos);'],
        ['            $tmp = nmb_BlockCrops_canSustainBush($this, $worldIn);',
         '            $tmp = ' + bridge + '?.canSustainPlant($worldIn, $soilWorld, $pos, nmu_EnumFacing_UP, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = nmb_BlockCrops_canSustainBush($this, $worldIn);'],
        ['$ptr = $thread.pop();var$4 = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '$ptr = $thread.pop();var$4 = $thread.pop();$soilWorld = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['$rt_nativeThread().push($this, $worldIn, $pos, $state, var$4, $ptr);',
         '$rt_nativeThread().push($this, $worldIn, $pos, $state, $soilWorld, var$4, $ptr);']
    ]);
    patch('nmb_BlockCrops_getGrowthChance', [
        ['        var $f, $blockpos, $i, $blockpos1, $blockpos2, $blockpos3, $blockpos4, $j, $f1, $iblockstate, $flag, $flag1, $ptr, $tmp;',
         '        var $f, $blockpos, $i, $blockpos1, $blockpos2, $blockpos3, $blockpos4, $j, $f1, $iblockstate, $flag, $flag1, $soilPos, $soilState, $soilFertile, $ptr, $tmp;'],
        ['            $iblockstate = $tmp;\n            if ($iblockstate.$block === nmi_Blocks_FARMLAND) {\n                $f1 = 1.0;\n                $ptr = 7;\n                continue main;\n            }',
         '            $iblockstate = $tmp;\n            $soilPos = nmum_BlockPos_add($blockpos, $i, 0, $j);\n            $soilState = $iblockstate;\n            $tmp = ' + bridge + '?.canSustainPlant($iblockstate, $worldIn, $soilPos, nmu_EnumFacing_UP, $blockIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = $iblockstate.$block === nmi_Blocks_FARMLAND;\n            if ($tmp) {\n                $f1 = 1.0;\n                $ptr = 7;\n                continue main;\n            }'],
        ['        case 7:\n            nmb_BlockFarmland_$callClinit();',
         '        case 7:\n            $soilFertile = ' + bridge + '?.soilFertile($soilState, $worldIn, $soilPos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmb_BlockFarmland_$callClinit();'],
        ['            if ($iblockstate.$value > 0)\n                $f1 = 3.0;',
         '            if ($soilFertile === undefined ? $iblockstate.$value > 0 : $soilFertile)\n                $f1 = 3.0;'],
        ['$ptr = $thread.pop();$flag1 = $thread.pop();$flag = $thread.pop();$iblockstate = $thread.pop();',
         '$ptr = $thread.pop();$flag1 = $thread.pop();$flag = $thread.pop();$soilFertile = $thread.pop();$soilState = $thread.pop();$soilPos = $thread.pop();$iblockstate = $thread.pop();'],
        ['$rt_nativeThread().push($blockIn, $worldIn, $pos, $f, $blockpos, $i, $blockpos1, $blockpos2, $blockpos3, $blockpos4, $j, $f1, $iblockstate, $flag, $flag1, $ptr);',
         '$rt_nativeThread().push($blockIn, $worldIn, $pos, $f, $blockpos, $i, $blockpos1, $blockpos2, $blockpos3, $blockpos4, $j, $f1, $iblockstate, $soilPos, $soilState, $soilFertile, $flag, $flag1, $ptr);']
    ]);

    /* BlockFire.onBlockAdded: the portal-spawn attempt Forge patched into
     * BlockPortal's two axis checks lives here in this client; a canceled
     * PortalSpawnEvent falls through to the other axis, then vanilla. */
    patch('nmb_BlockFire_onBlockAdded', [
        ['            if (nmb_BlockPortal$Size_isValid($state) && !$state.$portalBlockCount) {\n                $ptr = 10;\n                continue main;\n            }',
         '            var $portalOk = nmb_BlockPortal$Size_isValid($state) && !$state.$portalBlockCount;\n            if ($portalOk) {\n                var $portalCanceled = ' + bridge + '?.portalSpawnCanceled($worldIn, $pos, $state);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $portalOk = !$portalCanceled;\n            }\n            if ($portalOk) {\n                $ptr = 10;\n                continue main;\n            }'],
        ['            if (nmb_BlockPortal$Size_isValid($state) && !$state.$portalBlockCount) {\n                $ptr = 11;\n                continue main;\n            }',
         '            var $portalOk = nmb_BlockPortal$Size_isValid($state) && !$state.$portalBlockCount;\n            if ($portalOk) {\n                var $portalCanceled = ' + bridge + '?.portalSpawnCanceled($worldIn, $pos, $state);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $portalOk = !$portalCanceled;\n            }\n            if ($portalOk) {\n                $ptr = 11;\n                continue main;\n            }']
    ]);

    /* BlockDynamicLiquid.updateTick: the unloaded-chunk tick guard,
     * CreateFluidSourceEvent (result-aware, defaulting to vanilla water),
     * FluidPlaceBlockEvent whose newState replaces the stone, plus the
     * isBlocked/getSlopeDistance stale-state fixes from the same patch. */
    patch('nmb_BlockDynamicLiquid_updateTick', [
        ['        case 0:\n            $ptr = 1;\n        case 1:\n            nmb_BlockLiquid_$callClinit();',
         '        case 0:\n            $tmp = nmb_BlockLiquid_tickRate($this, $worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, $tmp);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp)\n                return;\n            $ptr = 1;\n        case 1:\n            nmb_BlockLiquid_$callClinit();'],
        ['                $rand = nmi_Blocks_STONE.$defaultBlockState;',
         '                $rand = ' + bridge + '?.fluidPlaceState($worldIn, $state, $pos, nmi_Blocks_STONE.$defaultBlockState);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($rand === undefined)\n                    $rand = nmi_Blocks_STONE.$defaultBlockState;'],
        ['            if ($this.$adjacentSourceBlocks >= 2 && $this.$blockMaterial === nmbm_Material_WATER) {\n                $enumfacing = nmum_BlockPos_down($pos);\n                $ptr = 26;\n                continue main;\n            }',
         '            if ($this.$adjacentSourceBlocks >= 2) {\n                var $makeSource = ' + bridge + '?.createFluidSource($worldIn, $pos, $this.$blockMaterial === nmbm_Material_WATER);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($makeSource === undefined)\n                    $makeSource = $this.$blockMaterial === nmbm_Material_WATER;\n                if ($makeSource) {\n                    $enumfacing = nmum_BlockPos_down($pos);\n                    $ptr = 26;\n                    continue main;\n                }\n            }']
    ]);
    patch('nmb_BlockDynamicLiquid_isBlocked', [[
        '        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $worldIn = $tmp;\n            $block = $worldIn.$block;\n            if (!($block instanceof nmb_BlockDoor) && $block !== nmi_Blocks_STANDING_SIGN && $block !== nmi_Blocks_LADDER && $block !== nmi_Blocks_REEDS) {\n                $worldIn = $block.$blockMaterial;',
        '        case 1:\n            $block = $state.$block;\n            if (!($block instanceof nmb_BlockDoor) && $block !== nmi_Blocks_STANDING_SIGN && $block !== nmi_Blocks_LADDER && $block !== nmi_Blocks_REEDS) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($state);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $worldIn = $tmp;'
    ]]);
    patch('nmb_BlockDynamicLiquid_getSlopeDistance', [[
        '        case 4:\n            $tmp = nmb_BlockDynamicLiquid_isBlocked($this, $worldIn, var$14, $iblockstate);',
        '        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, var$14);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $iblockstate = $tmp;\n            $tmp = nmb_BlockDynamicLiquid_isBlocked($this, $worldIn, var$14, $iblockstate);'
    ]]);

    /* BlockLeaves: the unloaded-chunk guard and the 5->6 range widening
     * Forge added to the decay scan, isLeaves/canSustainLeaves in place of
     * the material and log comparisons, and beginLeavesDecay standing in
     * for the inline check_decay write. Defaults match vanilla exactly. */
    patch('nmb_BlockLeaves_updateTick', [
        ['            $k = $pos.$x0;\n            $l = $pos.$y0;\n            $i1 = $pos.$z0;',
         '            $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp)\n                return;\n            $k = $pos.$x0;\n            $l = $pos.$y0;\n            $i1 = $pos.$z0;'],
        ['                $tmp = nmw_World_isAreaLoaded($worldIn, $rand, $blockpos$mutableblockpos);',
         '                $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, 6);'],
        ['            if ($block !== nmi_Blocks_LOG && $block !== nmi_Blocks_LOG2) {',
         '            var $sust = ' + bridge + '?.canSustainLeaves($iblockstate, $worldIn, $blockpos$mutableblockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($sust === undefined)\n                $sust = $block === nmi_Blocks_LOG || $block === nmi_Blocks_LOG2;\n            if (!$sust) {'],
        ['            if ($rand !== nmbm_Material_LEAVES)',
         '            var $leafy = ' + bridge + '?.isLeaves($iblockstate, $worldIn, $blockpos$mutableblockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($leafy === undefined)\n                $leafy = $rand === nmbm_Material_LEAVES;\n            if (!$leafy)']
    ]);
    patch('nmb_BlockLeaves_breakBlock', [
        ['        case 4:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($state === nmbm_Material_LEAVES) {\n                $ptr = 5;\n                continue main;\n            }',
         '        case 4:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $leafy = ' + bridge + '?.isLeaves($iblockstate, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($leafy === undefined)\n                $leafy = $state === nmbm_Material_LEAVES;\n            if ($leafy) {\n                $ptr = 5;\n                continue main;\n            }'],
        ['        case 5:\n            nmb_BlockLeaves_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $state = nmb_BlockLeaves_CHECK_DECAY;\n            $ptr = 6;\n        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($iblockstate, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $state = $tmp;\n            if (!$state.$value1) {\n                $state = nmb_BlockLeaves_CHECK_DECAY;\n                var$12 = jl_Boolean_valueOf(1);\n                $ptr = 7;\n                continue main;\n            }\n            $l1 = $l1 + 1 | 0;\n            b: while (true) {\n                if ($l1 <= 1) {\n                    $blockpos = nmum_BlockPos_add($pos, $j1, $k1, $l1);\n                    $ptr = 2;\n                    continue main;\n                }\n                $k1 = $k1 + 1 | 0;\n                while ($k1 > 1) {\n                    $j1 = $j1 + 1 | 0;\n                    if ($j1 > 1)\n                        break b;\n                    $k1 = (-1);\n                }\n                $l1 = (-1);\n            }\n            return;\n        case 7:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_withProperty($iblockstate, $state, var$12);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $state = $tmp;\n            $k = 4;\n            $ptr = 8;\n        case 8:\n            $worldIn.$setBlockState($blockpos, $state, $k);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $l1 = $l1 + 1 | 0;',
         '        case 5:\n            ' + bridge + '?.beginLeavesDecay($iblockstate, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $l1 = $l1 + 1 | 0;']
    ]);


    /* BlockMushroom.canBlockStay: Forge routes the light-path soil test
     * through soil.canSustainPlant (modded soils); vanilla isFullBlock
     * stays as the fallback when no bridge answers. */
    patch('nmb_BlockMushroom_canBlockStay', [
        ['        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($iblockstate);',
         '        case 6:\n            var $sust = forgejsBlockBridge()?.canSustainPlant($iblockstate, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($sust !== undefined)\n                return $sust ? 1 : 0;\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullBlock($iblockstate);']
    ]);
    /* BlockBush.canBlockStay: Forge's state==this branch answers through
     * soil.canSustainPlant, the pre-check keeps vanilla canSustainBush.
     * The world is saved before the soil state replaces it. */
    patch('nmb_BlockBush_canBlockStay', [
        ['        var var$4, $ptr, $tmp;',
         '        var var$4, $soilWorld, $ptr, $tmp;'],
        ['        case 0:\n            $pos = nmum_BlockPos_down($pos);',
         '        case 0:\n            $soilWorld = $worldIn;\n            $pos = nmum_BlockPos_down($pos);'],
        ['            $ptr = $thread.pop();var$4 = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $soilWorld = $thread.pop();$ptr = $thread.pop();var$4 = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, var$4, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, var$4, $ptr, $soilWorld);'],
        ['        case 2:\n            $tmp = $this.$canSustainBush($worldIn);',
         '        case 2:\n            if ($state && $state.$block === $this) {\n                var $sust = forgejsBlockBridge()?.canSustainPlant($worldIn, $soilWorld, $pos, nmu_EnumFacing_UP, $this);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($sust !== undefined)\n                    return $sust ? 1 : 0;\n            }\n            $tmp = $this.$canSustainBush($worldIn);']
    ]);
    /* BlockBush.canPlaceBlockAt: soil.canSustainPlant replaces the inline
     * canSustainBush, vanilla answer when the bridge is missing. */
    patch('nmb_BlockBush_canPlaceBlockAt', [
        ['        var var$3, $ptr, $tmp;',
         '        var var$3, $soilWorld, $ptr, $tmp;'],
        ['        case 0:\n            $ptr = 1;',
         '        case 0:\n            $soilWorld = $worldIn;\n            $ptr = 1;'],
        ['            $ptr = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $soilWorld = $thread.pop();$ptr = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $ptr, $soilWorld);'],
        ['        case 3:\n            $tmp = $this.$canSustainBush($worldIn);',
         '        case 3:\n            var $sust = forgejsBlockBridge()?.canSustainPlant($worldIn, $soilWorld, $pos, nmu_EnumFacing_UP, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($sust !== undefined)\n                return $sust ? 1 : 0;\n            $tmp = $this.$canSustainBush($worldIn);']
    ]);
    /* BlockNetherWart.canBlockStay: Forge super-routes to canSustainPlant
     * (soil hooks); the wart's own SOUL_SAND test is the fallback. */
    patch('nmb_BlockNetherWart_canBlockStay', [
        ['        var var$4, $ptr, $tmp;',
         '        var var$4, $soilWorld, $ptr, $tmp;'],
        ['        case 0:\n            $pos = nmum_BlockPos_down($pos);',
         '        case 0:\n            $soilWorld = $worldIn;\n            $pos = nmum_BlockPos_down($pos);'],
        ['            $ptr = $thread.pop();var$4 = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $soilWorld = $thread.pop();$ptr = $thread.pop();var$4 = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, var$4, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, var$4, $ptr, $soilWorld);'],
        ['        case 2:\n            $tmp = nmb_BlockNetherWart_canSustainBush($this, $worldIn);',
         '        case 2:\n            var $sust = forgejsBlockBridge()?.canSustainPlant($worldIn, $soilWorld, $pos, nmu_EnumFacing_UP, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($sust !== undefined)\n                return $sust ? 1 : 0;\n            $tmp = nmb_BlockNetherWart_canSustainBush($this, $worldIn);']
    ]);
    /* BlockSapling.updateTick: the unloaded-chunk guard Forge added before
     * the light read. SaplingGrowTreeEvent itself is already posted by
     * the epilogue wrapper around generateTree. */
    patch('nmb_BlockSapling_updateTick', [
        ['            $this.$checkAndDropBlock($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$5 = nmum_BlockPos_up($pos);',
         '            $this.$checkAndDropBlock($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp)\n                return;\n            var$5 = nmum_BlockPos_up($pos);']
    ]);
    /* BlockGrass.updateTick: isAreaLoaded(pos,3) guard, and both opacity
     * reads become world-aware getLightOpacity(world, pos.up()) - the
     * extra args ride along for mods, the vanilla 1-arg read stands. */
    patch('nmb_BlockGrass_updateTick', [
        ['        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $state = nmum_BlockPos_up($pos);',
         '        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, 3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp)\n                return;\n            $state = nmum_BlockPos_up($pos);'],
        ['        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getLightOpacity($state);',
         '        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getLightOpacity($state, $worldIn, nmum_BlockPos_up($pos));'],
        ['        case 16:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getLightOpacity($iblockstate);',
         '        case 16:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getLightOpacity($iblockstate, $worldIn, nmum_BlockPos_up($pos));']
    ]);
    /* BlockGrass grow func: isAirBlock replaces the material==AIR read.
     * biome.plantFlower is absent client-side, so the flower branch
     * keeps the vanilla pickRandomFlower path (residual). */
    patch('nmb_BlockGrass_grow', [
        ['        case 7:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pos === nmbm_Material_AIR) {',
         '        case 7:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (nmw_World_isAirBlock($worldIn, var$8)) {']
    ]);
    /* BlockNetherWart.updateTick: CropGrow.Pre around nextInt(10) and
     * CropGrow.Post after the setBlockState, with the original state
     * saved before withProperty clobbers it. */
    patch('nmb_BlockNetherWart_updateTick', [
        ['        var var$5, $i, var$7, $ptr, $tmp;',
         '        var var$5, $i, var$7, $origState, $ptr, $tmp;'],
        ['            $i = var$5.$value;\n            if ($i < 3) {',
         '            $i = var$5.$value;\n            $origState = $state;\n            if ($i < 3) {'],
        ['            $ptr = $thread.pop();var$7 = $thread.pop();$i = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $origState = $thread.pop();$ptr = $thread.pop();var$7 = $thread.pop();$i = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, $i, var$7, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, $i, var$7, $ptr, $origState);'],
        ['        case 3:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            if (var$7) {\n                $ptr = 4;\n                continue main;\n            }',
         '        case 3:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            var $pre = forgejsBlockBridge()?.cropsGrowPre($worldIn, $pos, $origState, var$7 === 0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pre !== undefined ? !$pre : !!var$7) {\n                $ptr = 4;\n                continue main;\n            }'],
        ['        case 6:\n            $worldIn.$setBlockState($pos, $state, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 4;\n            continue main;',
         '        case 6:\n            $worldIn.$setBlockState($pos, $state, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 4;\n            continue main;']
    ]);
    /* BlockNetherWart.drop: the inline age/fortune formula moves into the
     * getDrops override (getDropsOverride); this routes through super
     * so HarvestDropsEvent runs over the list. */
    patch('nmb_BlockNetherWart_dropBlockAsItemWithChance', [
        ['        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $i = 1;\n            $ptr = 1;',
         '        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    /* BlockStem.updateTick: isAreaLoaded(1) guard, CropGrow.Pre around the
     * growth roll, CropGrow.Post after both setBlockState exits (state
     * read back at the saved stem pos), and the melon-placement branch
     * through isAirBlock + canSustainPlant. */
    patch('nmb_BlockStem_updateTick', [
        ['        var $enumfacing, var$6, $f, $i, $block, $ptr, $tmp;',
         '        var $enumfacing, var$6, $f, $i, $block, $origState, $origPos, $ptr, $tmp;'],
        ['        case 4:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, var$6);',
         '        case 4:\n            $origState = $state;\n            $origPos = $pos;\n            $tmp = nle_EaglercraftRandom_nextInt($rand, var$6);'],
        ['            $ptr = $thread.pop();$block = $thread.pop();$i = $thread.pop();$f = $thread.pop();var$6 = $thread.pop();$enumfacing = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $origPos = $thread.pop();$origState = $thread.pop();$ptr = $thread.pop();$block = $thread.pop();$i = $thread.pop();$f = $thread.pop();var$6 = $thread.pop();$enumfacing = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $enumfacing, var$6, $f, $i, $block, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $enumfacing, var$6, $f, $i, $block, $ptr, $origState, $origPos);'],
        ['            $this.$checkAndDropBlock($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = nmum_BlockPos_up($pos);',
         '            $this.$checkAndDropBlock($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp)\n                return;\n            $enumfacing = nmum_BlockPos_up($pos);'],
        ['            $tmp = nle_EaglercraftRandom_nextInt($rand, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$6 = $tmp;\n            if (var$6)\n                return;',
         '            $tmp = nle_EaglercraftRandom_nextInt($rand, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$6 = $tmp;\n            var $pre = forgejsBlockBridge()?.cropsGrowPre($worldIn, $origPos, $origState, var$6 === 0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pre !== undefined ? !$pre : !!var$6)\n                return;'],
        ['        case 9:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 9:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newSt = nmw_World_getBlockState($worldIn, $origPos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $origPos, $origState, $newSt);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        case 16:\n            nmw_World_setBlockState($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 16:\n            nmw_World_setBlockState($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newSt = nmw_World_getBlockState($worldIn, $origPos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $origPos, $origState, $newSt);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        case 13:\n            a: {\n                nmbm_Material_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if ($state === nmbm_Material_AIR) {\n                    if ($block === nmi_Blocks_FARMLAND)\n                        break a;\n                    if ($block === nmi_Blocks_DIRT)\n                        break a;\n                    if ($block === nmi_Blocks_GRASS)\n                        break a;\n                }\n                return;\n            }',
         '        case 13:\n            a: {\n                nmbm_Material_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                if (nmw_World_isAirBlock($worldIn, $pos)) {\n                    var $soil = nmw_World_getBlockState($worldIn, nmum_BlockPos_down($pos));\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    var $sust = forgejsBlockBridge()?.canSustainPlant($soil, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP, $this);\n                    if ($rt_suspending()) {\n                        break main;\n                    }\n                    if ($sust !== undefined ? $sust : ($block === nmi_Blocks_FARMLAND || $block === nmi_Blocks_DIRT || $block === nmi_Blocks_GRASS))\n                        break a;\n                }\n                return;\n            }']
    ]);
    /* BlockStem.drop: the inline seed-roll tail moves into the getDrops
     * override; super already ran, so this returns right after it. */
    patch('nmb_BlockStem_dropBlockAsItemWithChance', [
        ['        case 1:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($worldIn.$isRemote)\n                return;\n            $ptr = 2;',
         '        case 1:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    /* BlockLiquid checkForMixing: both obsidian/cobblestone placements run
     * through fireFluidPlaceBlockEvent. */
    patch('nmb_BlockLiquid_checkForMixing', [
        ['        case 8:\n            nmw_World_setBlockState($worldIn, $pos, $state);',
         '        case 8:\n            var $fplaced = forgejsBlockBridge()?.fluidPlaceState($worldIn, $pos, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($fplaced !== undefined)\n                $state = $fplaced;\n            nmw_World_setBlockState($worldIn, $pos, $state);'],
        ['        case 10:\n            nmw_World_setBlockState($worldIn, $pos, $state);',
         '        case 10:\n            var $fplaced = forgejsBlockBridge()?.fluidPlaceState($worldIn, $pos, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($fplaced !== undefined)\n                $state = $fplaced;\n            nmw_World_setBlockState($worldIn, $pos, $state);']
    ]);
    /* BlockStaticLiquid.updateTick: world.getHeight() for the loop-2 range
     * check, isAirBlock for the material test, and both fire placements
     * through fireFluidPlaceBlockEvent (source pos saved as $srcPos). */
    patch('nmb_BlockStaticLiquid_updateTick', [
        ['        var $blockpos1, $i, $k, $j, var$9, var$10, var$11, var$12, $ptr, $tmp;',
         '        var $blockpos1, $i, $k, $j, var$9, var$10, var$11, var$12, $srcPos, $ptr, $tmp;'],
        ['        case 0:\n            $blockpos1 = $this.$blockMaterial;',
         '        case 0:\n            $srcPos = $pos;\n            $blockpos1 = $this.$blockMaterial;'],
        ['            $ptr = $thread.pop();var$12 = $thread.pop();var$11 = $thread.pop();var$10 = $thread.pop();var$9 = $thread.pop();$j = $thread.pop();$k = $thread.pop();$i = $thread.pop();$blockpos1 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $srcPos = $thread.pop();$ptr = $thread.pop();var$12 = $thread.pop();var$11 = $thread.pop();var$10 = $thread.pop();var$9 = $thread.pop();$j = $thread.pop();$k = $thread.pop();$i = $thread.pop();$blockpos1 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $blockpos1, $i, $k, $j, var$9, var$10, var$11, var$12, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $blockpos1, $i, $k, $j, var$9, var$10, var$11, var$12, $ptr, $srcPos);'],
        ['            var$9 = $pos.$y0;\n            if (var$9 >= 0 && var$9 < 256) {',
         '            var$9 = $pos.$y0;\n            if (var$9 >= 0 && var$9 < nmw_World_getHeight1($worldIn)) {'],
        ['            $state = $state.$block.$blockMaterial;\n            if ($state !== nmbm_Material_AIR) {',
         '            $state = $state.$block.$blockMaterial;\n            if (!nmw_World_isAirBlock($worldIn, $pos)) {'],
        ['        case 15:\n            nmw_World_setBlockState($worldIn, $state, $blockpos1);',
         '        case 15:\n            var $fplaced = forgejsBlockBridge()?.fluidPlaceState($worldIn, $srcPos, $state, $blockpos1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($fplaced !== undefined)\n                $blockpos1 = $fplaced;\n            nmw_World_setBlockState($worldIn, $state, $blockpos1);'],
        ['        case 17:\n            nmw_World_setBlockState($worldIn, $pos, $state);',
         '        case 17:\n            var $fplaced = forgejsBlockBridge()?.fluidPlaceState($worldIn, $srcPos, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($fplaced !== undefined)\n                $state = $fplaced;\n            nmw_World_setBlockState($worldIn, $pos, $state);']
    ]);
    /* BlockPistonBase func_189539_a: !isAir replaces the material!=AIR test
     * in the break loop condition. */
    patch('nmb_BlockPistonBase_eventReceived', [
        ['            if ($state !== nmbm_Material_AIR) {\n                $ptr = 29;\n                continue main;\n            }',
         '            if (!nmw_World_isAirBlock($worldIn, $blockpos)) {\n                $ptr = 29;\n                continue main;\n            }']
    ]);
    /* BlockPistonBase func_176319_a: chance -1 for BlockSnow means no drop
     * (Forge's snowball change); the guarded call mirrors it. */
    patch('nmb_BlockPistonBase_doMove', [
        ['        case 11:\n            nmb_Block_dropBlockAsItem($blockpos, $worldIn, $blockpos1, $iblockstate, $l);\n            if ($rt_suspending()) {\n                break main;\n            }',
         '        case 11:\n            if (!($blockpos instanceof nmb_BlockSnow)) {\n                nmb_Block_dropBlockAsItem($blockpos, $worldIn, $blockpos1, $iblockstate, $l);\n                if ($rt_suspending()) {\n                    break main;\n                }\n            }']
    ]);
    /* BlockPistonMoving.drop: Forge replaces the inline TE read with a
     * super call at chance 1; prepareHarvest resolves the pushed block
     * through getTilePistonAt and runs its drops. */
    patch('nmb_BlockPistonMoving_dropBlockAsItemWithChance', [
        ['        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $ptr = 1;\n        case 1:\n            $tmp = nmb_BlockPistonMoving_getTilePistonAt($this, $worldIn, $pos);',
         '        case 0:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, 1, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);

    patch('nmb_BlockTallGrass_canBlockStay', [
        ['        var var$4, $ptr, $tmp;',
         '        var var$4, $origWorld, $origPos, $ptr, $tmp;'],
        ['        case 0:\n            $pos = nmum_BlockPos_down($pos);',
         '        case 0:\n            $origWorld = $worldIn;\n            $origPos = $pos;\n            $pos = nmum_BlockPos_down($pos);'],
        ['        case 2:\n            $tmp = nmb_BlockBush_canSustainBush($this, $worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            return var$4;',
         '        case 2:\n            $tmp = nmb_BlockBush_canBlockStay($this, $origWorld, $origPos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return $tmp;'],
        ['        $ptr = $thread.pop();var$4 = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();var$4 = $thread.pop();$origPos = $thread.pop();$origWorld = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, var$4, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $origWorld, $origPos, var$4, $ptr);']
    ]);
    patch('nmb_BlockTallGrass_getItemDropped', [
        ['        case 0:\n            $fortune = 8;\n            $ptr = 1;\n        case 1:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $fortune = $tmp;\n            return $fortune ? nmi_Items_AIR : nmi_Items_WHEAT_SEEDS;',
         '        case 0:\n            return null;']
    ]);
    patch('nmb_BlockDoublePlant_checkAndDropBlock', [
        ['          $blockpos = !$flag ? nmum_BlockPos_up($blockpos1) : $blockpos1;\n            if ($flag)\n                $blockpos1 = nmum_BlockPos_down($blockpos1);\n            if (!$flag) {\n                $ptr = 3;\n                continue main;\n            }',
         '          $blockpos = !$flag ? nmum_BlockPos_up($blockpos1) : $blockpos1;\n            if ($flag)\n                $blockpos1 = nmum_BlockPos_down($blockpos1);\n            if (!$flag) {\n                nmb_Block_dropBlockAsItem($this, $worldIn, $blockpos1, $state, 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $ptr = 3;\n                continue main;\n            }'],
        ['            if ($flag)\n                return;\n            $flag = 0;\n            $ptr = 7;\n        case 7:\n            nmb_Block_dropBlockAsItem($this, $worldIn, $blockpos1, $state, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '            if ($flag)\n                return;\n            return;']
    ]);
    patch('nmb_BlockDoublePlant_canBlockStay', [
        ['        case 0:\n            $ptr = 1;\n        case 1:\n            nmb_BlockDoublePlant_$callClinit();',
         '        case 0:\n            if ($state.$block !== $this) {\n                $tmp = nmb_BlockBush_canBlockStay($this, $worldIn, $pos, $state);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                return $tmp;\n            }\n            $ptr = 1;\n        case 1:\n            nmb_BlockDoublePlant_$callClinit();']
    ]);
    patch('nmb_BlockDoublePlant_harvestBlock', [
        ['        case 0:\n            if ($worldIn.$isRemote) {\n                $ptr = 1;\n                continue main;\n            }\n            $ptr = 2;\n            continue main;\n        case 1:',
         '        case 0:\n            $ptr = 1;\n            continue main;\n        case 1:']
    ]);
    patch('nmb_BlockDoublePlant_onHarvest', [
        ['            if ($blockdoubleplant$enumplanttype !== nmb_BlockDoublePlant$EnumPlantType_GRASS) {\n                nmb_BlockTallGrass$EnumType_$callClinit();\n                $state = nmb_BlockTallGrass$EnumType_FERN;\n            } else {\n                nmb_BlockTallGrass$EnumType_$callClinit();\n                $state = nmb_BlockTallGrass$EnumType_GRASS;\n            }\n            $i = $state.$meta5;\n            $state = new nmi_ItemStack;\n            $player = nmi_Blocks_TALLGRASS;\n            var$7 = 2;\n            $ptr = 5;\n        case 5:\n            nmi_ItemStack__init_8($state, $player, var$7, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 6;\n        case 6:\n            nmb_Block_spawnAsEntity($worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return 1;',
         '            return 1;']
    ]);
    patch('nmb_BlockSnow_canPlaceBlockAt', [
        ['        var $iblockstate, $block, $blockfaceshape, var$6, $ptr, $tmp;',
         '        var $iblockstate, $block, $blockfaceshape, $origWorld, $origPos, var$6, $ptr, $tmp;'],
        ['        case 0:\n            $iblockstate = nmum_BlockPos_down($pos);',
         '        case 0:\n            $origWorld = $worldIn;\n            $origPos = $pos;\n            $iblockstate = nmum_BlockPos_down($pos);'],
        ['            if ($worldIn === nmbm_Material_LEAVES)\n                var$6 = 1;\n            else {',
         '            var $leafy = forgejsBlockBridge()?.isLeaves($iblockstate, $origWorld, nmum_BlockPos_down($origPos));\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($leafy === undefined)\n                $leafy = ($worldIn === nmbm_Material_LEAVES);\n            if ($leafy)\n                var$6 = 1;\n            else {'],
        ['        $ptr = $thread.pop();var$6 = $thread.pop();$blockfaceshape = $thread.pop();$block = $thread.pop();$iblockstate = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();var$6 = $thread.pop();$origPos = $thread.pop();$origWorld = $thread.pop();$blockfaceshape = $thread.pop();$block = $thread.pop();$iblockstate = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $iblockstate, $block, $blockfaceshape, var$6, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $iblockstate, $block, $blockfaceshape, $origWorld, $origPos, var$6, $ptr);']
    ]);
    patch('nmb_BlockSnow_harvestBlock', [
        ['        case 0:\n            $te = new nmi_ItemStack;\n            $stack = nmi_Items_SNOWBALL;\n            $ptr = 1;\n        case 1:\n            nmb_BlockSnow_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = nmb_BlockSnow_LAYERS;\n            $ptr = 2;\n        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($state, var$7);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $state = $tmp;\n            var$8 = $state.$value + 1 | 0;\n            var$9 = 0;\n            $ptr = 3;\n        case 3:\n            nmi_ItemStack__init_0($te, $stack, var$8, var$9);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 4;\n        case 4:\n            nmb_Block_spawnAsEntity($worldIn, $pos, $te);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 5;',
         '        case 0:\n            nmb_Block_harvestBlock($this, $worldIn, $player, $pos, $state, $te, $stack);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 5;\n            continue main;'],
        ['case 5:\n            nmw_World_setBlockToAir($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 6;',
         'case 5:\n            nmw_World_setBlockToAir($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    patch('nmb_BlockSnow_updateTick', [
        ['        case 3:\n            nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $ptr = 4;',
         '        case 3:\n            $ptr = 4;']
    ]);

    /* batch29: BlockSnow quantityDropped(Random) 0 -> 1 (Forge hunk4); the
     * layers+1 count itself is the epilogue getDropsOverride Snow case, so
     * this literal only serves direct quantityDropped callers. */
    patch('nmb_BlockSnow_quantityDropped', [
        ['function nmb_BlockSnow_quantityDropped($this, $random) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$random = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            return 0;',
         'function nmb_BlockSnow_quantityDropped($this, $random) {\n        var $ptr, $tmp;\n        $ptr = 0;\n        if ($rt_resuming()) {\n            var $thread = $rt_nativeThread();\n            $ptr = $thread.pop();$random = $thread.pop();$this = $thread.pop();\n        }\n        main: while (true) { switch ($ptr) {\n        case 0:\n            return 1;']
    ]);
    patch('nmb_BlockCactus_updateTick', [
        ['        var $blockpos, var$6, $i, $j, $iblockstate, $ptr, $tmp;',
         '        var $blockpos, var$6, $i, $j, $iblockstate, $origState, $ptr, $tmp;'],
        ['        case 0:\n            $blockpos = nmum_BlockPos_up($pos);\n            $ptr = 1;',
         '        case 0:\n            var $loaded = nmw_World_isAreaLoaded0($worldIn, $pos, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$loaded)\n                return;\n            $blockpos = nmum_BlockPos_up($pos);\n            $ptr = 1;'],
        ['            $rand = $tmp;\n            $j = $rand.$value;\n            if ($j == 15) {',
         '            $rand = $tmp;\n            $j = $rand.$value;\n            var $origState = $state;\n            var $grow = forgejsBlockBridge()?.cropsGrowPre($worldIn, $blockpos, $state, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($grow === undefined)\n                $grow = 1;\n            if (!$grow)\n                return;\n            if ($j == 15) {'],
        ['        case 6:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 6:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newSt = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $newSt);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        case 10:\n            nmbs_BlockStateContainer$StateImplementation_neighborChanged($iblockstate, $worldIn, $blockpos, $this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 10:\n            nmbs_BlockStateContainer$StateImplementation_neighborChanged($iblockstate, $worldIn, $blockpos, $this, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newSt = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $newSt);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        $ptr = $thread.pop();$iblockstate = $thread.pop();$j = $thread.pop();$i = $thread.pop();var$6 = $thread.pop();$blockpos = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$iblockstate = $thread.pop();$j = $thread.pop();$i = $thread.pop();var$6 = $thread.pop();$blockpos = $thread.pop();$rand = $thread.pop();$origState = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $blockpos, var$6, $i, $j, $iblockstate, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $origState, $blockpos, var$6, $i, $j, $iblockstate, $ptr);']
    ]);
    patch('nmb_BlockCactus_canBlockStay', [
        ['        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $enumfacing);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = $tmp;\n            $block = $enumfacing.$block;\n            if ($block === nmi_Blocks_CACTUS)\n                $i = 1;\n            else {\n                if ($block === nmi_Blocks_SAND) {\n                    $pos = nmum_BlockPos_up($pos);\n                    $ptr = 5;\n                    continue main;\n                }\n                $i = 0;\n            }\n            return $i;',
         '        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $enumfacing);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $enumfacing = $tmp;\n            $block = $enumfacing.$block;\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $sust = forgejsBlockBridge()?.canSustainPlant($enumfacing, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($sust !== undefined) {\n                if (!$sust)\n                    return 0;\n                $pos = nmum_BlockPos_up($pos);\n                $ptr = 5;\n                continue main;\n            }\n            if ($block === nmi_Blocks_CACTUS)\n                $i = 1;\n            else {\n                if ($block === nmi_Blocks_SAND) {\n                    $pos = nmum_BlockPos_up($pos);\n                    $ptr = 5;\n                    continue main;\n                }\n                $i = 0;\n            }\n            return $i;']
    ]);
    patch('nmb_BlockReed_updateTick', [
        ['        var var$5, $i, $j, var$8, $ptr, $tmp;',
         '        var var$5, $i, $j, var$8, $origState, $ptr, $tmp;'],
        ['            $rand = $tmp;\n            $j = $rand.$value;\n            if ($j == 15) {',
         '            $rand = $tmp;\n            $j = $rand.$value;\n            var $origState = $state;\n            var $grow = forgejsBlockBridge()?.cropsGrowPre($worldIn, $pos, $state, 1);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($grow === undefined)\n                $grow = 1;\n            if (!$grow)\n                return;\n            if ($j == 15) {'],
        ['        case 8:\n            $worldIn.$setBlockState($pos, $state, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 8:\n            $worldIn.$setBlockState($pos, $state, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newSt = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $newSt);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        case 11:\n            $worldIn.$setBlockState($pos, $state, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 11:\n            $worldIn.$setBlockState($pos, $state, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newSt = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $newSt);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        $ptr = $thread.pop();var$8 = $thread.pop();$j = $thread.pop();$i = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();var$8 = $thread.pop();$j = $thread.pop();$i = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$origState = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, $i, $j, var$8, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $origState, var$5, $i, $j, var$8, $ptr);']
    ]);
    patch('nmb_BlockReed_canPlaceBlockAt', [
        ['        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $block = $tmp;\n            $block = $block.$block;\n            if ($block === $this)\n                return 1;\n            if ($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_SAND)\n                return 0;',
         '        case 1:\n            $tmp = nmw_World_getBlockState($worldIn, $block);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $soilState = $tmp;\n            $block = $soilState.$block;\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $sust = forgejsBlockBridge()?.canSustainPlant($soilState, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP, $this);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($sust !== undefined && $sust)\n                return 1;\n            if ($block === $this)\n                return 1;\n            if ($block !== nmi_Blocks_GRASS && $block !== nmi_Blocks_DIRT && $block !== nmi_Blocks_SAND)\n                return 0;']
    ]);
    patch('nmb_BlockVine_updateTick', [
        ['            $flag1 = $tmp;\n            if ($flag1)\n                return;\n            $j = 5;',
         '          $flag1 = $tmp;\n            if ($flag1)\n                return;\n            var $loaded = nmw_World_isAreaLoaded0($worldIn, $pos, 4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$loaded)\n                return;\n            $j = 5;'],
        ['        case 14:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($rand !== nmbm_Material_AIR) {\n                $ptr = 18;\n                continue main;\n            }\n            $ptr = 19;\n            continue main;',
         '        case 14:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $air = forgejsBlockBridge()?.isAir($iblockstate3, $worldIn, $blockpos4);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($air === undefined)\n                $air = ($rand === nmbm_Material_AIR);\n            if (!$air) {\n                $ptr = 18;\n                continue main;\n            }\n            $ptr = 19;\n            continue main;']
    ]);
    patch('nmb_BlockFenceGate_getActualState', [
        ['if (var$4.$block === nmi_Blocks_COBBLESTONE_WALL) {',
         'if (var$4.$block instanceof nmb_BlockWall) {', 4],
        ['if ($worldIn.$block !== nmi_Blocks_COBBLESTONE_WALL)',
         'if (!($worldIn.$block instanceof nmb_BlockWall))']
    ]);
    patch('nmb_BlockDoor_canPlaceBlockAt', [
        ['        case 0:\n            if ($pos.$y0 >= 255)\n                return 0;',
         '        case 0:\n            if ($pos.$y0 >= nmw_World_getHeight1($worldIn) - 1)\n                return 0;'],
        ['case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            if (!var$4)\n                return 0;',
         'case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            if (!var$4) {\n                nmu_EnumFacing_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                nmbs_BlockFaceShape_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = nmbs_BlockStateContainer$StateImplementation_func_193401_d(var$3, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$4 = ($tmp === nmbs_BlockFaceShape_SOLID);\n            }\n            if (!var$4)\n                return 0;']
    ]);
    patch('nmb_BlockFlowerPot_canPlaceBlockAt', [
        ['        var var$3, $ptr, $tmp;',
         '        var var$3, $origWorld, $ptr, $tmp;'],
        ['        case 0:\n            $ptr = 1;',
         '        case 0:\n            $origWorld = $worldIn;\n            $ptr = 1;'],
        ['case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            return !var$3 ? 0 : 1;',
         'case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (!var$3) {\n                nmu_EnumFacing_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                nmbs_BlockFaceShape_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = nmbs_BlockStateContainer$StateImplementation_func_193401_d($worldIn, $origWorld, $pos, nmu_EnumFacing_UP);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$3 = ($tmp === nmbs_BlockFaceShape_SOLID);\n            }\n            return !var$3 ? 0 : 1;'],
        ['        $ptr = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();var$3 = $thread.pop();$origWorld = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $origWorld, var$3, $ptr);']
    ]);
    patch('nmb_BlockFlowerPot_neighborChanged', [
        ['            var$6 = $tmp;\n            if (var$6)\n                return;',
         '          var$6 = $tmp;\n            if (!var$6) {\n                nmu_EnumFacing_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                nmbs_BlockFaceShape_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = nmbs_BlockStateContainer$StateImplementation_func_193401_d($blockIn, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$6 = ($tmp === nmbs_BlockFaceShape_SOLID);\n            }\n            if (var$6)\n                return;']
    ]);
    patch('nmb_BlockFlowerPot_breakBlock', [
        ['        case 1:\n            $tmp = nmb_BlockFlowerPot_getTileEntity($this, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tileentityflowerpot = $tmp;\n            if ($tileentityflowerpot !== null) {\n                var$5 = $tileentityflowerpot.$flowerPotItem;\n                if (var$5 !== null) {\n                    var$6 = new nmi_ItemStack;\n                    var$7 = 1;\n                    var$8 = $tileentityflowerpot.$flowerPotData;\n                    $ptr = 3;\n                    continue main;\n                }\n            }\n            $ptr = 2;',
         '        case 1:\n            $tmp = nmb_BlockFlowerPot_getTileEntity($this, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tileentityflowerpot = $tmp;\n            $ptr = 2;']
    ]);
    patch('nmb_BlockIce_harvestBlock', [
        ['        var var$7, $i, $material, $ptr, $tmp;',
         '        var var$7, $i, $material, $origPlayer, $silkDrops, $fired, $silkIdx, $ptr, $tmp;'],
        ['        case 0:\n            $ptr = 1;',
         '        case 0:\n            $origPlayer = $player;\n            $ptr = 1;'],
        ['            $tmp = nmb_Block_canSilkHarvest($this);',
         '          $tmp = forgejsBlockBridge()?.canSilkHarvest($this, $worldIn, $pos, $state, $player);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp === undefined)\n                $tmp = nmb_Block_canSilkHarvest($this);'],
        ['        case 7:\n            nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $player = nmum_BlockPos_down($pos);',
         '        case 7:\n            forgejsBlockBridge()?.setHarvester($origPlayer);\n            nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.setHarvester(null);\n            $player = nmum_BlockPos_down($pos);'],
        ['        case 12:\n            $tmp = nmb_Block_getSilkTouchDrop($this, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $player = $tmp;\n            $ptr = 13;\n        case 13:\n            nmb_Block_spawnAsEntity($worldIn, $pos, $player);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 12:\n            $tmp = nmb_Block_getSilkTouchDrop($this, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $silkDrops = ju_ArrayList__init_();\n            ju_ArrayList_add($silkDrops, $tmp);\n            $fired = forgejsBlockBridge()?.fireHarvesting($silkDrops, $worldIn, $pos, $state, 0, 1, 1, $origPlayer);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($fired !== undefined)\n                $silkDrops = $fired;\n            $silkIdx = 0;\n            $ptr = 16;\n            continue main;\n        case 16:\n            if ($silkIdx >= $silkDrops.$size0)\n                return;\n            $player = ju_ArrayList_get($silkDrops, $silkIdx);\n            $ptr = 17;\n            continue main;\n        case 17:\n            nmb_Block_spawnAsEntity($worldIn, $pos, $player);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $silkIdx = $silkIdx + 1 | 0;\n            $ptr = 16;\n            continue main;'],
        ['        $ptr = $thread.pop();$material = $thread.pop();$i = $thread.pop();var$7 = $thread.pop();$stack = $thread.pop();$te = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$player = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$material = $thread.pop();$i = $thread.pop();var$7 = $thread.pop();$silkIdx = $thread.pop();$fired = $thread.pop();$silkDrops = $thread.pop();$origPlayer = $thread.pop();$stack = $thread.pop();$te = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$player = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $player, $pos, $state, $te, $stack, var$7, $i, $material, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $player, $pos, $state, $te, $stack, $origPlayer, $silkDrops, $fired, $silkIdx, var$7, $i, $material, $ptr);']
    ]);
    patch('nmb_BlockRailBase_isRailBlock0', [
        ['        return $block !== nmi_Blocks_RAIL && $block !== nmi_Blocks_GOLDEN_RAIL && $block !== nmi_Blocks_DETECTOR_RAIL && $block !== nmi_Blocks_ACTIVATOR_RAIL ? 0 : 1;',
         '        return $block instanceof nmb_BlockRailBase ? 1 : 0;']
    ]);
    patch('nmb_BlockRailBase_canPlaceBlockAt', [
        ['        var var$3, $ptr, $tmp;',
         '        var var$3, $origWorld, $ptr, $tmp;'],
        ['        case 0:\n            $pos = nmum_BlockPos_down($pos);\n            $ptr = 1;',
         '        case 0:\n            $origWorld = $worldIn;\n            $pos = nmum_BlockPos_down($pos);\n            $ptr = 1;'],
        ['        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            return var$3;',
         '        case 2:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = forgejsBlockBridge()?.isSideSolid($worldIn, $origWorld, $pos, nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$3 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$3 = $tmp;\n            }\n            return var$3;'],
        ['        $ptr = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$origWorld = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $origWorld, $ptr);']
    ]);
    patch('nmb_BlockRailBase_neighborChanged', [
        ['        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            if (!var$8)\n                $flag = 1;\n            nmb_BlockRailBase$EnumRailDirection_$callClinit();',
         '        case 4:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = forgejsBlockBridge()?.isSideSolid($p_189540_5_, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$8 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n            }\n            if (!var$8)\n                $flag = 1;\n            nmb_BlockRailBase$EnumRailDirection_$callClinit();'],
        ['        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            if (!var$8)\n                $flag = 1;\n            else {\n',
         '        case 6:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = forgejsBlockBridge()?.isSideSolid($p_189540_5_, $worldIn, nmum_BlockPos_east($pos), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$8 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n            }\n            if (!var$8)\n                $flag = 1;\n            else {\n'],
        ['        case 8:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            if (!var$8)\n                $flag = 1;\n            else {\n',
         '        case 8:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = forgejsBlockBridge()?.isSideSolid($p_189540_5_, $worldIn, nmum_BlockPos_west($pos), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$8 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n            }\n            if (!var$8)\n                $flag = 1;\n            else {\n'],
        ['        case 10:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            if (!var$8)\n                $flag = 1;\n            else if ($blockrailbase$enumraildirection === nmb_BlockRailBase$EnumRailDirection_ASCENDING_SOUTH) {\n',
         '        case 10:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = forgejsBlockBridge()?.isSideSolid($p_189540_5_, $worldIn, nmum_BlockPos_north($pos), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$8 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n            }\n            if (!var$8)\n                $flag = 1;\n            else if ($blockrailbase$enumraildirection === nmb_BlockRailBase$EnumRailDirection_ASCENDING_SOUTH) {\n'],
        ['        case 12:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = $tmp;\n            if (!var$8)\n                $flag = 1;\n            if (!$flag) {\n',
         '        case 12:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$8 = forgejsBlockBridge()?.isSideSolid($p_189540_5_, $worldIn, nmum_BlockPos_south($pos), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$8 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$8 = $tmp;\n            }\n            if (!var$8)\n                $flag = 1;\n            if (!$flag) {\n']
    ]);
    patch('nmb_BlockRedstoneWire_getAttachPosition', [
        ['        case 10:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;',
         '        case 10:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = forgejsBlockBridge()?.isSideSolid($pos, $worldIn, $blockpos, nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($flag === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $flag = $tmp;\n            }']
    ]);
    patch('nmb_BlockRedstoneWire_canPlaceBlockAt', [
        ['        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            if (var$4)\n                return 1;',
         '        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            if (!var$4) {\n                nmu_EnumFacing_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                nmbs_BlockFaceShape_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = nmbs_BlockStateContainer$StateImplementation_func_193401_d(var$3, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$4 = ($tmp === nmbs_BlockFaceShape_SOLID);\n            }\n            if (var$4)\n                return 1;']
    ]);
    patch('nmb_BlockRedstoneDiode_canPlaceBlockAt', [
        ['        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            if (!var$4)\n                return 0;',
         '        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque(var$3);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            if (!var$4) {\n                nmu_EnumFacing_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                nmbs_BlockFaceShape_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = nmbs_BlockStateContainer$StateImplementation_func_193401_d(var$3, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$4 = ($tmp === nmbs_BlockFaceShape_SOLID);\n            }\n            if (!var$4)\n                return 0;']
    ]);
    patch('nmb_BlockRedstoneDiode_canBlockStay', [
        ['        var var$3, $ptr, $tmp;',
         '        var var$3, $origWorld, $ptr, $tmp;'],
        ['        case 0:\n            $pos = nmum_BlockPos_down($pos);\n            $ptr = 1;',
         '        case 0:\n            $origWorld = $worldIn;\n            $pos = nmum_BlockPos_down($pos);\n            $ptr = 1;'],
        ['        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            return var$3;',
         '        case 2:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$3 = $tmp;\n            if (!var$3) {\n                nmu_EnumFacing_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                nmbs_BlockFaceShape_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $tmp = nmbs_BlockStateContainer$StateImplementation_func_193401_d($worldIn, $origWorld, $pos, nmu_EnumFacing_UP);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$3 = ($tmp === nmbs_BlockFaceShape_SOLID);\n            }\n            return var$3;'],
        ['        $ptr = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$origWorld = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $origWorld, $ptr);']
    ]);
    patch('nmb_BlockRedstoneDiode_notifyNeighbors', [
        ['        var $enumfacing, $blockpos, $ptr, $tmp;',
         '        var $enumfacing, $blockpos, $nn, $ptr, $tmp;'],
        ['        case 4:\n            nmw_World_func_190524_a($worldIn, $blockpos, $this, $pos);',
         '        case 4:\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $nn = forgejsBlockBridge()?.cancelNeighborNotifySide($worldIn, $pos, $tmp, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($nn)\n                return;\n            nmw_World_func_190524_a($worldIn, $blockpos, $this, $pos);'],
        ['        $ptr = $thread.pop();$blockpos = $thread.pop();$enumfacing = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$nn = $thread.pop();$blockpos = $thread.pop();$enumfacing = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $enumfacing, $blockpos, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $enumfacing, $blockpos, $nn, $ptr);']
    ]);
    patch('nmb_BlockDragonEgg_updateTick', [
        ['            var$5 = $tmp;\n            if (var$5 && $pos.$y0 >= 0) {',
         '            var$5 = $tmp;\n            if (var$5) {\n                $tmp = nmw_World_isAirBlock($worldIn, nmum_BlockPos_down($pos));\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$5 = $tmp;\n            }\n            if (var$5 && $pos.$y0 >= 0) {'],
        ['            var$5 = $tmp;\n            if (var$5 && $pos.$y0 > 0) {',
         '            var$5 = $tmp;\n            if (var$5) {\n                $tmp = nmw_World_isAirBlock($worldIn, $pos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$5 = $tmp;\n            }\n            if (var$5 && $pos.$y0 > 0) {']
    ]);
    patch('nmb_BlockCocoa_updateTick', [
        ['        var var$5, $i, var$7, $ptr, $tmp;',
         '        var var$5, $i, var$7, $origState, $ptr, $tmp;'],
        ['            $rand = $worldIn.$rand;\n            var$5 = 5;\n            $ptr = 2;\n        case 2:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$5 = $tmp;\n            if (var$5)\n                return;\n            $rand = nmb_BlockCocoa_AGE;\n            $ptr = 4;',
         '            $rand = nmb_BlockCocoa_AGE;\n            $ptr = 4;'],
        ['        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($state, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $i = $rand.$value;\n            if ($i >= 2)\n                return;',
         '        case 4:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getValue($state, $rand);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $rand = $tmp;\n            $i = $rand.$value;\n            if ($i >= 2)\n                return;\n            $origState = $state;\n            $tmp = nle_EaglercraftRandom_nextInt($worldIn.$rand, 5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$5 = ($tmp === 0);\n            var $pre = forgejsBlockBridge()?.cropsGrowPre($worldIn, $pos, $origState, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pre !== undefined ? !$pre : !var$5)\n                return;'],
        ['        case 6:\n            $worldIn.$setBlockState($pos, $state, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 6:\n            $worldIn.$setBlockState($pos, $state, var$5);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var $newState = $worldIn.$getBlockState($pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $newState);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        $ptr = $thread.pop();var$7 = $thread.pop();$i = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$origState = $thread.pop();var$7 = $thread.pop();$i = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, $i, var$7, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, $i, var$7, $origState, $ptr);']
    ]);
    patch('nmb_BlockCocoa_dropBlockAsItemWithChance', [
        ['        case 0:\n            $ptr = 1;',
         '        case 0:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    patch('nmb_BlockChest_getContainer', [
        ['        var $tileentity, $ilockablecontainer, $facings, $i, var$8, $enumfacing, $blockpos, $tileentity1, $ptr, $tmp;',
         '        var $tileentity, $ilockablecontainer, $facings, $i, var$8, $enumfacing, $blockpos, $tileentity1, $origP3, $ptr, $tmp;'],
        ['            $ilockablecontainer = $tileentity;\n            if (!$p_189418_3_) {',
         '            $ilockablecontainer = $tileentity;\n            $origP3 = $p_189418_3_;\n            if (!$p_189418_3_) {'],
        ['        case 4:\n            $tmp = nmb_BlockChest_isBlocked($this, $p_189418_1_, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $p_189418_3_ = $tmp;\n            if ($p_189418_3_)\n                return null;',
         '        case 4:\n            $tmp = nmb_BlockChest_isBlocked($this, $p_189418_1_, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $p_189418_3_ = $tmp;\n            if (!$origP3 && $p_189418_3_)\n                return null;'],
        ['        $ptr = $thread.pop();$tileentity1 = $thread.pop();$blockpos = $thread.pop();$enumfacing = $thread.pop();var$8 = $thread.pop();$i = $thread.pop();$facings = $thread.pop();$ilockablecontainer = $thread.pop();$tileentity = $thread.pop();$p_189418_3_ = $thread.pop();$p_189418_2_ = $thread.pop();$p_189418_1_ = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$origP3 = $thread.pop();$tileentity1 = $thread.pop();$blockpos = $thread.pop();$enumfacing = $thread.pop();var$8 = $thread.pop();$i = $thread.pop();$facings = $thread.pop();$ilockablecontainer = $thread.pop();$tileentity = $thread.pop();$p_189418_3_ = $thread.pop();$p_189418_2_ = $thread.pop();$p_189418_1_ = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $p_189418_1_, $p_189418_2_, $p_189418_3_, $tileentity, $ilockablecontainer, $facings, $i, var$8, $enumfacing, $blockpos, $tileentity1, $ptr);',
         '        $rt_nativeThread().push($this, $p_189418_1_, $p_189418_2_, $p_189418_3_, $tileentity, $ilockablecontainer, $facings, $i, var$8, $enumfacing, $blockpos, $tileentity1, $origP3, $ptr);']
    ]);
    patch('nmb_BlockPotato_dropBlockAsItemWithChance', [
        ['            if ($worldIn.$isRemote)\n                return;\n            $ptr = 2;',
         '            return;']
    ]);
    patch('nmb_BlockNote_onBlockActivated', [
        ['        var $tileentity, $tileentitynote, $ptr, $tmp;',
         '        var $tileentity, $tileentitynote, $old, $ptr, $tmp;'],
        ['            $tileentitynote = $tileentity;\n            $tileentitynote.$note = (($tileentitynote.$note + 1 | 0) % 25 | 0) << 24 >> 24;',
         '            $tileentitynote = $tileentity;\n            $old = $tileentitynote.$note;\n            $tileentitynote.$note = (($tileentitynote.$note + 1 | 0) % 25 | 0) << 24 >> 24;'],
        ['        case 3:\n            nmt_TileEntityNote_triggerNote($tileentitynote, $worldIn, $pos);',
         '        case 3:\n            if ($old === $tileentitynote.$note)\n                return 0;\n            nmt_TileEntityNote_triggerNote($tileentitynote, $worldIn, $pos);'],
        ['        $ptr = $thread.pop();$tileentitynote = $thread.pop();$tileentity = $thread.pop();$hitY = $thread.pop();$hitX = $thread.pop();$side = $thread.pop();$heldItem = $thread.pop();$hand = $thread.pop();$playerIn = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$old = $thread.pop();$tileentitynote = $thread.pop();$tileentity = $thread.pop();$hitY = $thread.pop();$hitX = $thread.pop();$side = $thread.pop();$heldItem = $thread.pop();$hand = $thread.pop();$playerIn = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $playerIn, $hand, $heldItem, $side, $hitX, $hitY, $tileentity, $tileentitynote, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $playerIn, $hand, $heldItem, $side, $hitX, $hitY, $tileentity, $tileentitynote, $old, $ptr);']
    ]);
    patch('nmb_BlockNote_eventReceived', [
        ['        case 0:\n            $f = jl_Math_pow(2.0, ($param - 12 | 0) / 12.0);',
         '        case 0:\n            var $play = forgejsBlockBridge()?.noteBlockPlay($worldIn, $pos, $state, $id, $param);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($play === null)\n                return 0;\n            if ($play !== undefined) {\n                $id = $play[0];\n                $param = $play[1];\n            }\n            $f = jl_Math_pow(2.0, ($param - 12 | 0) / 12.0);']
    ]);
    patch('nmb_BlockMycelium_updateTick', [
        ['        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $state = nmum_BlockPos_up($pos);',
         '        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $tmp = nmw_World_isAreaLoaded0($worldIn, $pos, 2);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp)\n                return;\n            $state = nmum_BlockPos_up($pos);']
    ]);
    patch('nmb_BlockLog_breakBlock', [
        ['        case 6:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$7 = $tmp;\n            $ptr = 7;\n        case 7:\n            nmbm_Material_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$7 === nmbm_Material_LEAVES) {\n                $ptr = 8;\n                continue main;\n            }\n            $ptr = 3;\n            continue main;',
         '        case 6:\n            var$7 = forgejsBlockBridge()?.isLeaves($iblockstate, $worldIn, $blockpos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$7 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_getMaterial($iblockstate);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$7 = $tmp;\n                nmbm_Material_$callClinit();\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$7 = var$7 === nmbm_Material_LEAVES;\n            }\n            if (var$7) {\n                $ptr = 8;\n                continue main;\n            }\n            $ptr = 3;\n            continue main;'],
        ['        case 8:\n            nmb_BlockLeaves_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $state = nmb_BlockLeaves_CHECK_DECAY;\n            $ptr = 9;',
         '        case 8:\n            $tmp = forgejsBlockBridge();\n            if ($tmp && typeof $tmp.beginLeavesDecay === \'function\') {\n                $tmp.beginLeavesDecay($iblockstate, $worldIn, $blockpos);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $ptr = 3;\n                continue main;\n            }\n            nmb_BlockLeaves_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $state = nmb_BlockLeaves_CHECK_DECAY;\n            $ptr = 9;']
    ]);
    patch('nmb_BlockFalling_updateTick', [
        ['        var var$5, var$6, var$7, var$8, $ptr, $tmp;',
         '        var var$5, var$6, var$7, var$8, $origState, $ptr, $tmp;'],
        ['        case 3:\n            nmw_World_setBlockToAir($worldIn, $pos);',
         '        case 3:\n            $origState = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmw_World_setBlockToAir($worldIn, $pos);'],
        ['            $pos = nmum_BlockPos_up($pos);\n            $state = $this.$defaultBlockState;\n            $ptr = 11;',
         '            $pos = nmum_BlockPos_up($pos);\n            $state = $origState;\n            $ptr = 11;'],
        ['        $ptr = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$origState = $thread.pop();var$8 = $thread.pop();var$7 = $thread.pop();var$6 = $thread.pop();var$5 = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, var$6, var$7, var$8, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, var$5, var$6, var$7, var$8, $origState, $ptr);']
    ]);
    patch('nmb_BlockChorusFlower_updateTick', [
        ['        var $flag, $blockpos, $iblockstate, $i, $flag1, $block, $j, $k, $i1, $block1, $l, $flag2, $j1, $enumfacing, $blockpos1, $ptr, $tmp;',
         '        var $flag, $blockpos, $iblockstate, $i, $flag1, $block, $j, $k, $i1, $block1, $l, $flag2, $j1, $enumfacing, $blockpos1, $origState, $ptr, $tmp;'],
        ['            if ($flag && $blockpos.$y0 < 256) {\n                $iblockstate = nmb_BlockChorusFlower_AGE;\n                $ptr = 4;\n                continue main;\n            }',
         '            if ($flag && $blockpos.$y0 < 256) {\n                $origState = $state;\n                $iblockstate = nmb_BlockChorusFlower_AGE;\n                $ptr = 4;\n                continue main;\n            }'],
        ['        case 5:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            if ($flag)\n                return;',
         '        case 5:\n            $tmp = nle_EaglercraftRandom_nextInt($rand, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;\n            var $pre = forgejsBlockBridge()?.cropsGrowPre($worldIn, $blockpos, $origState, $flag === 0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($pre !== undefined ? !$pre : !!$flag)\n                return;'],
        ['        case 13:\n            nmb_BlockChorusFlower_placeDeadFlower($this, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 13:\n            nmb_BlockChorusFlower_placeDeadFlower($this, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $tmp);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        case 15:\n            nmb_BlockChorusFlower_placeGrownFlower($this, $worldIn, $blockpos, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 15:\n            nmb_BlockChorusFlower_placeGrownFlower($this, $worldIn, $blockpos, $i);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $tmp);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        case 18:\n            nmb_BlockChorusFlower_placeDeadFlower($this, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 18:\n            nmb_BlockChorusFlower_placeDeadFlower($this, $worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $tmp);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        case 19:\n            $worldIn.$setBlockState($pos, $state, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 19:\n            $worldIn.$setBlockState($pos, $state, $flag);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmw_World_getBlockState($worldIn, $pos);\n            if ($rt_suspending()) {\n                break main;\n            }\n            forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $tmp);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;'],
        ['        $ptr = $thread.pop();$blockpos1 = $thread.pop();$enumfacing = $thread.pop();$j1 = $thread.pop();$flag2 = $thread.pop();$l = $thread.pop();$block1 = $thread.pop();$i1 = $thread.pop();$k = $thread.pop();$j = $thread.pop();$block = $thread.pop();$flag1 = $thread.pop();$i = $thread.pop();$iblockstate = $thread.pop();$blockpos = $thread.pop();$flag = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '        $ptr = $thread.pop();$origState = $thread.pop();$blockpos1 = $thread.pop();$enumfacing = $thread.pop();$j1 = $thread.pop();$flag2 = $thread.pop();$l = $thread.pop();$block1 = $thread.pop();$i1 = $thread.pop();$k = $thread.pop();$j = $thread.pop();$block = $thread.pop();$flag1 = $thread.pop();$i = $thread.pop();$iblockstate = $thread.pop();$blockpos = $thread.pop();$flag = $thread.pop();$rand = $thread.pop();$state = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $flag, $blockpos, $iblockstate, $i, $flag1, $block, $j, $k, $i1, $block1, $l, $flag2, $j1, $enumfacing, $blockpos1, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, $state, $rand, $flag, $blockpos, $iblockstate, $i, $flag1, $block, $j, $k, $i1, $block1, $l, $flag2, $j1, $enumfacing, $blockpos1, $origState, $ptr);']
    ]);
    patch('nmb_BlockBanner_dropBlockAsItemWithChance', [
        ['        case 0:\n            $ptr = 1;',
         '        case 0:\n            $ptr = 4;']
    ]);
    patch('nmb_BlockDoor_neighborChanged', [
        ['        case 8:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = $tmp;',
         '        case 8:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag = forgejsBlockBridge()?.isSideSolid($p_189540_5_, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($flag === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($p_189540_5_);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                $flag = $tmp;\n            }']
    ]);
    patch('nmb_BlockButton_canPlaceBlock', [
        ['            if ($block === nmi_Blocks_HOPPER)\n                return 1;',
         '            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($iblockstate);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($tmp)\n                return 1;']
    ]);
    patch('nmb_BlockPumpkin_canPlaceBlockAt', [
        ['        var var$3, var$4, $ptr, $tmp;',
         '        var var$3, var$4, $origWorld, $ptr, $tmp;'],
        ['        case 0:\n            $ptr = 1;\n        case 1:',
         '        case 0:\n            $origWorld = $worldIn;\n            $ptr = 1;\n        case 1:'],
        ['        case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = $tmp;\n            return !var$4 ? 0 : 1;',
         '        case 3:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$4 = forgejsBlockBridge()?.isSideSolid($worldIn, $origWorld, $pos, nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (var$4 === undefined) {\n                $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$4 = $tmp;\n            }\n            return !var$4 ? 0 : 1;'],
        ['            $ptr = $thread.pop();var$4 = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $ptr = $thread.pop();$origWorld = $thread.pop();var$4 = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, var$3, var$4, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, var$3, var$4, $origWorld, $ptr);']
    ]);
    patch('nmb_BlockTorch_canPlaceOn', [
        ['        var var$3, $block, $flag, $flag1, $ptr, $tmp;',
         '        var var$3, $block, $flag, $flag1, $origWorld, $ptr, $tmp;'],
        ['        case 0:\n            $ptr = 1;\n        case 1:',
         '        case 0:\n            $origWorld = $worldIn;\n            $ptr = 1;\n        case 1:'],
        ['        case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag1 = $tmp;\n            if ($flag1)\n                return $flag ? 0 : 1;\n            $flag1 = !($block instanceof nmb_BlockFence) && $block !== nmi_Blocks_GLASS && $block !== nmi_Blocks_COBBLESTONE_WALL && $block !== nmi_Blocks_STAINED_GLASS ? 0 : 1;\n            return $flag1 && !$flag ? 1 : 0;',
         '        case 3:\n            $tmp = nmbs_BlockStateContainer$StateImplementation_isFullyOpaque($worldIn);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag1 = $tmp;\n            if ($flag)\n                return 0;\n            if ($flag1)\n                return 1;\n            $flag1 = !($block instanceof nmb_BlockFence) && $block !== nmi_Blocks_GLASS && $block !== nmi_Blocks_COBBLESTONE_WALL && $block !== nmi_Blocks_STAINED_GLASS ? 0 : 1;\n            if ($flag1)\n                return 1;\n            $ptr = 4;\n            continue main;\n        case 4:\n            nmu_EnumFacing_$callClinit();\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = nmbs_BlockStateContainer$StateImplementation_func_193401_d($worldIn, $origWorld, $pos, nmu_EnumFacing_UP);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $flag1 = $tmp;\n            if ($flag1 === nmbs_BlockFaceShape_SOLID || $flag1 === nmbs_BlockFaceShape_CENTER || $flag1 === nmbs_BlockFaceShape_CENTER_BIG) {\n                $tmp = nmb_Block_func_193384_b($block);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                return $tmp ? 0 : 1;\n            }\n            return 0;'],
        ['            $ptr = $thread.pop();$flag1 = $thread.pop();$flag = $thread.pop();$block = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();',
         '            $ptr = $thread.pop();$origWorld = $thread.pop();$flag1 = $thread.pop();$flag = $thread.pop();$block = $thread.pop();var$3 = $thread.pop();$pos = $thread.pop();$worldIn = $thread.pop();$this = $thread.pop();'],
        ['        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $block, $flag, $flag1, $ptr);',
         '        $rt_nativeThread().push($this, $worldIn, $pos, var$3, $block, $flag, $flag1, $origWorld, $ptr);']
    ]);
    patch('nmb_BlockLeaves_dropBlockAsItemWithChance', [
        ['        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $ptr = 1;',
         '        case 0:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    patch('nmb_BlockSkull_breakBlock', [
        ['        case 0:\n            if ($worldIn.$isRemote)\n                return;\n            $ptr = 1;',
         '        case 0:\n            nmb_BlockContainer_breakBlock($this, $worldIn, $pos, $state);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    patch('nmb_BlockSkull_dropBlockAsItemWithChance', [
        ['        case 0:\n            return;',
         '        case 0:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    patch('nmb_BlockSkull_onBlockHarvested', [
        ['        case 0:\n            if (!$player.$capabilities.$isCreativeMode)\n                return;\n            $ptr = 1;',
         '        case 0:\n            if (!$player.$capabilities.$isCreativeMode) {\n                nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                return;\n            }\n            $ptr = 1;'],
        ['        case 3:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;',
         '        case 3:\n            $worldIn.$setBlockState($pos, $state, var$6);\n            if ($rt_suspending()) {\n                break main;\n            }\n            nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, 0);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return;']
    ]);
    /* batch21: Entity ForgeData/ForgeCaps NBT (Forge Entity.java.patch :119/:131).
     * customEntityData (ForgeData) rides the compound once a mod materialised it
     * through getEntityData(); ForgeCaps serialises the runtime dispatcher for
     * the same entity - the bridge attaches lazily (WeakMap-cached) and writes
     * no key when no caps were gathered, which is Forge's capabilities == null
     * branch. Both hooks are plain (non-suspending) tag calls, so they slot
     * between state-machine steps without touching the thread push. */
    patch('nme_Entity_writeToNBTOptional', [[
        '        case 4:\n            nme_Entity_writeToNBT($this, $compound);\n            if ($rt_suspending()) {\n                break main;\n            }\n            return 1;',
        '        case 4:\n            nme_Entity_writeToNBT($this, $compound);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if ($this.$customEntityData !== undefined && $this.$customEntityData !== null) {\n                nmn_NBTTagCompound_setTag($compound, $rt_str(\'ForgeData\'), $this.$customEntityData);\n            }\n            forgejsEntityBridge()?.writeEntityCaps($this, $compound);\n            return 1;', 2
    ]]);
    patch('nme_Entity_readFromNBT', [[
        '        case 0:\n            try {\n                $nbttaglist = $rt_s(3234);',
        '        case 0:\n            if (nmn_NBTTagCompound_hasKey($compound, $rt_str(\'ForgeData\'))) {\n                $this.$customEntityData = nmn_NBTTagCompound_getTag($compound, $rt_str(\'ForgeData\'));\n            }\n            forgejsEntityBridge()?.readEntityCaps($this, $compound);\n            try {\n                $nbttaglist = $rt_s(3234);', 2
    ]]);
    /* batch22: ItemShears.canHarvestBlock (Forge ItemShears.java.patch :29):
     * any IShearable block harvests with shears. The instanceof becomes a
     * bridge duck-type (jar mods expose isShearable, payload installs use
     * $isShearable) so no Forge interface class has to exist in the payload.
     * Non-suspending bridge call slotted before the vanilla material test. */
    patch('nmi_ItemShears_canHarvestBlock', [[
        'function nmi_ItemShears_canHarvestBlock($this, $blockIn) {\n        var $block;\n        $block = $blockIn.$block;\n        return',
        'function nmi_ItemShears_canHarvestBlock($this, $blockIn) {\n        var $block;\n        $block = $blockIn.$block;\n        if (forgejsEntityBridge()?.isShearableBlock($block))\n            return 1;\n        return', 2
    ]]);
    /* batch23: BlockRailDetector.getComparatorInputOverride (Forge
     * BlockRailDetector.java.patch :166): any minecart in the detector box
     * answers through getComparatorLevel() first (base -1, mod carts can
     * override), then the vanilla command-block/inventory paths run.
     * Reuses the case2 locals ($list/$tmp/var$6) already in the thread
     * push, so no state-machine layout changes; every call carries a
     * suspend check and the pre-insert steps are idempotent on re-entry. */
    patch('nmb_BlockRailDetector_getComparatorInputOverride', [[
        '            if (!$blockState.$value1)\n                return 0;\n            $blockState = $rt_cls(nmei_EntityMinecartCommandBlock);',
        '            if (!$blockState.$value1)\n                return 0;\n            $list = nmb_BlockRailDetector_findMinecarts($this, $worldIn, $pos, $rt_cls(nmei_EntityMinecart), $rt_createArray(cgcb_Predicate, 0));\n            if ($rt_suspending()) {\n                break main;\n            }\n            $tmp = iudfo_ObjectArrayList_isEmpty($list);\n            if ($rt_suspending()) {\n                break main;\n            }\n            if (!$tmp) {\n                $tmp = iudfo_ObjectArrayList_get($list, 0);\n                if ($rt_suspending()) {\n                    break main;\n                }\n                var$6 = $tmp.$getComparatorLevel();\n                if (var$6 > -1)\n                    return var$6;\n            }\n            $blockState = $rt_cls(nmei_EntityMinecartCommandBlock);', 2
    ]]);
    /* batch24: Entity.changeDimension -> ITeleporter (Forge Entity.java.patch
     * :176-264). The single-arg payload fn keeps its signature; the
     * teleporter comes from the destination world (field worldTeleporter),
     * travel is cancellable through EntityTravelToDimensionEvent, the end->
     * overworld remap and the end spawn coordinate only run for vanilla
     * teleporters, coordinates scale by the origin/destination movement
     * factor (replacing the hardcoded /8 and *8), and placement routes
     * through ITeleporter.placeEntity. New cases 38-40 reuse the existing
     * locals ($tmp/$flag/var$13/var$14), so the thread push is unchanged;
     * every call carries a suspend check. */
    patch('nme_Entity_changeDimension', [
        ['        case 1:\n            $tmp = nme_Entity_getServer($this);',
         '        case 1:\n            if (forgejsEntityBridge()?.travelToDimension($this, $dimensionIn) === false)\n                return null;\n            $tmp = nme_Entity_getServer($this);', 2],
        ['            $this.$dimension = $dimensionIn;\n            var$6 = $rt_compare($i, 1);\n            if (!var$6 && $dimensionIn == 1) {',
         '            $this.$dimension = $dimensionIn;\n            $teleporter = $worldserver1.$worldTeleporter;\n            var$6 = $rt_compare($i, 1);\n            if (!var$6 && $dimensionIn == 1 && forgejsEntityBridge()?.isVanillaTeleporter($teleporter) !== false) {', 2],
        ['            var$7 = $rt_compare($dimensionIn, 1);\n            if (!var$7) {\n                $ptr = 6;\n                continue main;\n            }',
         '            var$7 = $rt_compare($dimensionIn, 1);\n            if (!var$7 && forgejsEntityBridge()?.isVanillaTeleporter($teleporter) !== false) {\n                $ptr = 6;\n                continue main;\n            }', 2],
        ['            $d0 = $this.$posX;\n            $d1 = $this.$posZ;\n            if ($dimensionIn == (-1)) {\n                var$10 = $d0 / 8.0;\n                $minecraftserver = $worldserver1.$worldBorder;\n                $ptr = 7;\n                continue main;\n            }\n            if (!$dimensionIn) {\n                var$10 = $d0 * 8.0;\n                $minecraftserver = $worldserver1.$worldBorder;\n                $ptr = 15;\n                continue main;\n            }\n            $dimensionIn = $d0 | 0;\n            $i = (-29999872);\n            $flag = 29999872;\n            $ptr = 21;\n            continue main;',
         '            $flag = forgejsEntityBridge()\n                ? forgejsEntityBridge().dimensionMoveFactor($worldserver, $worldserver1)\n                : 1.0;\n            if (!($flag > 0))\n                $flag = 1.0;\n            $d0 = $this.$posX * $flag;\n            $d1 = $this.$posZ * $flag;\n            $ptr = 38;\n            continue main;', 2],
        ['        case 24:\n            nmw_Teleporter_placeInExistingPortal($teleporter, $this, $f);',
         '        case 24:\n            if ($teleporter.$placeEntity) {\n                $teleporter.$placeEntity($worldserver1, $this, $f);\n            } else if (typeof $teleporter.placeEntity === \'function\') {\n                $teleporter.placeEntity($worldserver1, $this, $f);\n            } else {\n                nmw_Teleporter_placeInExistingPortal($teleporter, $this, $f);\n            }\n            if ($rt_suspending()) {\n                break main;\n            }', 2],
        ['        default: $rt_invalidPointer();',
         '        case 38:\n            $tmp = nmwb_WorldBorder_minX($worldserver1.$worldBorder);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$14 = $tmp + 16.0;\n            $tmp = nmwb_WorldBorder_maxX($worldserver1.$worldBorder);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$13 = $tmp - 16.0;\n            $ptr = 39;\n        case 39:\n            $tmp = nmum_MathHelper_clamp0($d0, var$14, var$13);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $d0 = $tmp;\n            $tmp = nmwb_WorldBorder_minZ($worldserver1.$worldBorder);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$14 = $tmp + 16.0;\n            $tmp = nmwb_WorldBorder_maxZ($worldserver1.$worldBorder);\n            if ($rt_suspending()) {\n                break main;\n            }\n            var$13 = $tmp - 16.0;\n            $ptr = 40;\n        case 40:\n            $tmp = nmum_MathHelper_clamp0($d1, var$14, var$13);\n            if ($rt_suspending()) {\n                break main;\n            }\n            $d1 = $tmp;\n            $dimensionIn = $d0 | 0;\n            $i = (-29999872);\n            $flag = 29999872;\n            $ptr = 21;\n            continue main;\n        default: $rt_invalidPointer();', 2]
    ]);
    /* Resolved through window-or-self like the other bridges: the integrated
     * server runs block methods inside a worker, and a missing bridge must
     * read as undefined so the vanilla path continues. */
    if (changed && text.indexOf('function forgejsBlockBridge()') < 0) {
        text = 'function forgejsBlockBridge() {\n'
             + '  try {\n'
             + '    var scope = typeof window !== \'undefined\' ? window : (typeof self !== \'undefined\' ? self : null);\n'
             + '    var client = scope && scope.forgejsClient;\n'
             + '    return (client && client.__forgejsBlockEvents === 1) ? client : null;\n'
             + '  } catch (error) {\n'
             + '    return null;\n'
             + '  }\n'
             + '}\n' + text;
    }
    return text;
}
const FORGEJS_SPLICE_FN =
    'function __forgejsSplice(id,t){try{if(id==="eagler-js-0"){'
  + 'var e=document.getElementById("forgejs-epilogue");'
  + 'if(e&&e.textContent){t=(' + forgeJsGuiCallSites.toString() + ')(t);t=(' + forgeJsWorldCallSites.toString() + ')(t);t=(' + forgeJsEntityCallSites.toString() + ')(t);t=(' + forgeJsBlockCallSites.toString() + ')(t);var k=t.lastIndexOf("}))");if(k<0)k=t.length;'
  + 'if(window.__forgejsNativeStartupGate===true){var needle="ju_HashMap_clear($this.$mapRegisteredSprites);";'
  + 'var parts=t.split(needle);if(parts.length===3){t=parts.join(needle+"window.forgejsClient.fireTextureStitch(\\"Pre\\",$this);");k=t.lastIndexOf("}))");if(k<0)k=t.length;}}'
  + 'return t.slice(0,k)+String.fromCharCode(10)+e.textContent+String.fromCharCode(10)+t.slice(k)}}}'
  + 'catch(x){}return t}';

const RUNJS_STATEMENT = 's.text=new TextDecoder("utf-8",{ignoreBOM:true}).decode(eaglerDecode(id,len))';
const RUNJS_PATCHED   = 's.text=__forgejsSplice(id,new TextDecoder("utf-8",{ignoreBOM:true}).decode(eaglerDecode(id,len)))';
const CLIENT_CALL = /<script>eaglerRunJS\("eagler-js-0",\d+\)<\/script>/;

/* The ForgeJS mod list is read from the jars themselves, in the page, before the
 * client is rewritten: mcmod.info holds what Forge would show (name, version,
 * modid, authors, credits, description, logo). Nothing is executed — the menu
 * says so — but nothing is invented either, so a jar that cannot be read is
 * reported by name instead of vanishing from the list. */
/* Which jars a launch can offer is a fact about the repository, not a constant in
 * this file: the deploy writes `tools/forgejs/jars.json` from whatever `.jar` files
 * are in the repo, so dropping a jar in makes it appear here without an edit. The
 * constant below is only the answer for a checkout that has no manifest yet. */
const FORGEJS_SAMPLE_JARS = [
    'AppleSkin-mc1.12-1.0.14.jar'
];
const FORGEJS_JAR_MANIFEST = 'tools/forgejs/jars.json';
const FORGEJS_MOD_STORE = 'potato.forgejs.mods';
/* A jar the user adds reaches the game window one of two ways. A small one is
 * carried into the patched page as a data URL. A big one (the client runs in a
 * different document and cannot read this origin's IndexedDB, and a 44 MB base64
 * string does not belong in a page) is staged in Cache Storage under its digest,
 * which every document of this site can read. See ForgeJarStore.stage. */
const FORGEJS_MAX_INLINE_JAR = 6 * 1024 * 1024;

/**
 * The jar list the site publishes, or the built-in jar when there is none.
 *
 * Each row says whether the jar is a Forge 1.12.2 mod (`mcmod.info` inside it, so
 * the same reader decides as will read it at launch) — a Fabric build product in
 * the same repository is listed by name with the reason it is not offered, not
 * quietly dropped, and not downloaded to find out.
 */
async function repoJarRows() {
    try {
        const res = await fetch(new URL(FORGEJS_JAR_MANIFEST, location.href).href, { cache: 'no-cache' });
        if (res.ok) {
            const doc = await res.json();
            const rows = Array.isArray(doc) ? doc : ((doc && doc.jars) || []);
            const out = rows.map(row => {
                const name = typeof row === 'string' ? row : (row && (row.path || row.name));
                if (typeof name !== 'string' || !/\.jar$/i.test(name)) return null;
                return {
                    name: (row && row.name) || name,
                    path: name,
                    size: (row && row.size) || 0,
                    /* an older manifest has no flag: read it, which is what used to happen */
                    forge: !(row && row.forge === false),
                    note: (row && row.note) || null
                };
            }).filter(Boolean);
            if (out.length) return { rows: out, note: null };
        }
    } catch (e) { /* a checkout without the manifest falls back below */ }
    return {
        rows: FORGEJS_SAMPLE_JARS.map(name => ({ name, path: name, size: 0, forge: true, note: null })),
        note: 'the jar list was not on the site, so only the built-in jar is offered'
    };
}

/* Adding the same jar twice must not list the same mod twice. */
function mergeMods(existing, incoming) {
    const key = m => String(m.jar || '') + '\u0000' + String(m.id || m.name || '');
    const seen = new Set();
    const out = [];
    (existing || []).concat(incoming || []).forEach(m => {
        if (!m || !m.name) return;
        const k = key(m);
        if (seen.has(k)) return;
        seen.add(k);
        out.push(m);
    });
    return out;
}

/**
 * Every jar this launch can carry: the ones in the repository, then the ones the
 * user added in this browser. The return value feeds two readers — `list` is the
 * flat mod list the client shows, `jars` is what the launcher's own panel draws —
 * and `notes` names every jar that could not be read instead of skipping it.
 */
async function forgejsMods() {
    const list = [];
    const notes = [];
    const jars = [];
    const meta = (typeof ForgeJarMeta !== 'undefined') ? ForgeJarMeta : null;
    if (!meta) notes.push('jar-meta.js did not load, so no jar could be read');

    const repo = await repoJarRows();
    if (repo.note) notes.push(repo.note);

    if (meta) {
        for (const jar of repo.rows) {
            const row = { name: jar.name, source: 'repo', size: jar.size, mods: [], note: jar.note, mixin: false };
            jars.push(row);
            if (!jar.forge) continue;      /* named with its reason; nothing is fetched */
            try {
                const path = jar.path || jar.name;
                const res = await fetch(new URL(path, location.href).href, { cache: 'no-cache' });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const bytes = new Uint8Array(await res.arrayBuffer());
                row.size = bytes.length;
                const read = await meta.readBytes(bytes, path);
                row.mods = (read.mods || []).map(m => m.name);
                row.note = read.note || null;
                row.mixin = (read.mods || []).some(m => m.mixin);
                (read.mods || []).forEach(m => list.push(Object.assign({ sample: true }, m)));
                if (read.note) notes.push(jar.name + ': ' + read.note);
            } catch (e) {
                row.note = e && e.message ? e.message : String(e);
                notes.push(jar.name + ': ' + row.note);
            }
        }
    }

    /* the jars added from the launcher itself: bytes, so a launch can carry them */
    const staged = [];
    if (typeof ForgeJarStore !== 'undefined' && ForgeJarStore) {
        let rows = [];
        let rowsRead = false;
        try {
            rows = await ForgeJarStore.all();
            rowsRead = true;
        } catch (e) {
            notes.push('the jars added in this browser could not be read: '
                + (e && e.message ? e.message : e));
        }
        for (const row of rows) {
            const entry = { name: row.name, source: 'user', size: row.size, mods: [], note: null, mixin: false };
            jars.push(entry);
            try {
                const bytes = new Uint8Array(row.bytes);
                const read = meta ? await meta.readBytes(bytes, row.name) : { mods: [], note: 'no jar reader' };
                entry.mods = (read.mods || []).map(m => m.name);
                entry.note = read.note || null;
                entry.mixin = (read.mods || []).some(m => m.mixin);
                if (read.note) notes.push(row.name + ': ' + read.note);
                /* the URL the game window fetches this jar from: a data URL when it is
                 * small, a staged same-site URL when it is not */
                let carry = null;
                if (bytes.length <= FORGEJS_MAX_INLINE_JAR) {
                    carry = 'data:application/java-archive;base64,' + ForgeJarStore.toBase64(bytes);
                } else {
                    try {
                        carry = await ForgeJarStore.stage(bytes, location.href);
                        staged.push(carry);
                    } catch (e) {
                        entry.note = 'could not be readied for the game (' + (e && e.message ? e.message : e) + ')';
                        notes.push(row.name + ': ' + entry.note);
                    }
                }
                /* Carried whether or not mcmod.info named a mod: a library jar's
                 * value is its classes, and a jar with no mod entry never reaches
                 * the classpath any other way. */
                if (carry) entry.jarData = carry;
                if (read.mods && read.mods.length) {
                    read.mods.forEach(m => list.push(Object.assign({ user: true, jarData: carry }, m)));
                } else if (!read.note) {
                    notes.push(row.name + ': no mcmod.info, so it is not a Forge 1.12.2 mod');
                }
            } catch (e) {
                entry.note = e && e.message ? e.message : String(e);
                notes.push(row.name + ': ' + entry.note);
            }
        }
        /* staged copies of jars that have left the store are only space: drop them.
         * Only when the store was read in full: an unreadable store is not an empty
         * one, and a game still booting from a copy must keep its jar. */
        if (rowsRead) {
            try { await ForgeJarStore.pruneStaged(staged); } catch (e) { /* not fatal */ }
        }
    } else if (typeof ForgeJarStore === 'undefined') {
        notes.push('the jar store did not load, so jars added here cannot be listed');
    }

    /* metadata added before the store existed (drag-and-drop wrote names only):
     * still listed, because a list that forgets them looks like lost work */
    let remembered = [];
    try {
        remembered = JSON.parse(localStorage.getItem(FORGEJS_MOD_STORE) || '[]');
        if (!Array.isArray(remembered)) remembered = [];
    } catch (e) {
        notes.push('the saved mod list could not be read');
        remembered = [];
    }

    /* one row per file name: a jar in the repo wins over a copy added here */
    const seenJars = new Set();
    const uniqueJars = jars.filter(row => {
        if (seenJars.has(row.name)) return false;
        seenJars.add(row.name);
        return true;
    });

    return { list: mergeMods(list, remembered), notes: notes, jars: uniqueJars };
}

/* Both page files, fetched once per launch so they can be carried inline: a
 * patched client must not depend on a second request from inside a blob page. */
const FORGEJS_PAGE_REVISION = '?v=250';
async function forgeJsPageSource() {
    const get = async function (path) {
        try {
            /* no-cache, not force-cache: these files change with every deploy, and a
             * stale epilogue is indistinguishable from a broken one — it was a cached
             * copy that kept an already-fixed crash alive across a relaunch. */
            const res = await fetch(new URL(path, location.href).href, { cache: 'no-cache' });
            if (res.ok) return await res.text();
        } catch (e) { /* leave it empty: the patch degrades to the panel */ }
        return '';
    };
    /* One version for every page file. The runtime already carried one because a
     * stale bundle is obviously wrong; a stale *boot* is worse in a quieter way —
     * the panel keeps printing the old sentence for a bug that is already fixed,
     * which reads as "still broken". The page files move together. */
    const v = FORGEJS_PAGE_REVISION;
    const all = await Promise.all([
        get('tools/forgejs/page/epilogue.js' + v),
        get('tools/forgejs/page/boot.js' + v),
        get('tools/forgejs/page/forge.js' + v),
        get('tools/forgejs/page/runtime.js' + v),
        get('tools/forgejs/jar-meta.js' + v),
        get('tools/forgejs/vendor/pako-2.1.0.min.js')
    ]);
    return { epilogue: all[0], boot: all[1], forge: all[2], runtime: all[3], jarMeta: all[4], crispCodec: all[5] };
}

/**
 * @param {string} html the client page, already rewritten by the other steps
 * @param {string} versionId the catalog id being launched
 * @param {{epilogue?: string, boot?: string}} [page] sources from forgeJsPageSource()
 */
function injectForgeJsIntoHtml(html, versionId, page) {
    const patch = forgeJsPatchFor(versionId);
    if (!patch || typeof html !== 'string') return html;
    if (html.indexOf('data-forgejs=') >= 0) return html;      /* already patched */

    const sources = page || {};
    let out = html;
    const notes = [];

    /* 1. the epilogue has to be in the document before the classes are decoded */
    if (sources.epilogue && CLIENT_CALL.test(out) && out.indexOf('id="forgejs-epilogue"') < 0) {
        out = out.replace(CLIENT_CALL, function (call) {
            return (sources.startupGate ? '<script>window.__forgejsNativeStartupGate=true;</script>' : '')
                + '<script type="text/plain" id="forgejs-epilogue">'
                + sources.epilogue + '</script>' + call;
        });
        notes.push('epilogue element');
    }

    /* 2. teach eaglerRunJS to splice it into the decoded text */
    if (sources.epilogue && out.indexOf(RUNJS_STATEMENT) >= 0 && out.indexOf('__forgejsSplice') < 0) {
        out = out.replace(RUNJS_STATEMENT, RUNJS_PATCHED);
        if (out.indexOf('function eaglerEPK(') >= 0) {
            out = out.replace('function eaglerEPK(', FORGEJS_SPLICE_FN + '\nfunction eaglerEPK(');
        } else {
            out = out.replace(/function eaglerRunJS\([^)]*\)\{/, function (head) { return head + FORGEJS_SPLICE_FN; });
        }
        notes.push('eaglerRunJS hook');
    }

    /* 3. the loader itself, inline when we have it and as a tag otherwise */
    const mods = (sources.mods && Array.isArray(sources.mods.list)) ? sources.mods : { list: [], notes: [] };
    /* `<` is escaped because this is carried inside an HTML script element */
    const asJson = v => JSON.stringify(v).replace(/</g, '\\u003c');
    /* the menu draws in the page, so it needs a font URL that survives the blob page */
    let assetBase = 'resources/fonts/';
    try { assetBase = new URL('resources/fonts/', location.href).href; } catch (e) { /* keep relative */ }
    /* the page runs the mod, so it needs the jar itself and the mapping table: a
     * blob page cannot resolve relative URLs, so both are absolute here */
    const abs = path => {
        try { return new URL(path, location.href).href; } catch (e) { return path; }
    };
    const first = (mods.list && mods.list[0]) || null;
    /* A launch carries every jar it knows, not just the first one's: `jars` is the
     * classpath, in the order the list has it. A jar read from this browser's store
     * is a data URL, because the client runs in another document and cannot reach
     * this origin's storage; a jar from the repo is an absolute URL to the site. */
    const carriedJars = [];
    const seenJars = new Map();
    /* A jar with no mod entry of its own — a library the mods depend on — still
     * has to reach the classpath: its classes are what the mods that name it
     * resolve against. Only jars from this browser's store travel as data URLs;
     * repository jars arrive through the mod entries below. */
    (mods.jars || []).forEach(row => {
        if (!row || row.source !== 'user' || !row.name || !row.jarData) return;
        if (seenJars.has(row.name)) return;
        const entry = { name: row.name, url: row.jarData };
        seenJars.set(row.name, entry);
        carriedJars.push(entry);
    });
    (mods.list || []).forEach(m => {
        const name = m && m.jar;
        if (!name) return;
        const existing = seenJars.get(name);
        if (existing) {
            if (m.sha256 != null) {
                if (existing.sha256 != null && String(existing.sha256).toLowerCase() !== String(m.sha256).toLowerCase()) {
                    throw new Error('Conflicting SHA-256 pins for ' + name);
                }
                existing.sha256 = m.sha256;
            }
            return;
        }
        /* Only a jar that is actually in the repository may be carried as a URL
         * to it. A jar added in this browser travels as its bytes (a data URL, or
         * a staged URL when it is too big to inline); a name remembered from before
         * the store existed has no bytes and is not launched — the notes say so.
         * Guessing a repo URL for it would fetch a file that is not there and 404. */
        let url = null;
        if (m.jarData) url = m.jarData;
        else if (m.sample) url = abs(encodeURI(name).replace(/%2F/g, '/'));
        else return;
        const entry = { name: name, url: url };
        if (m.sha256 != null) entry.sha256 = m.sha256;
        seenJars.set(name, entry);
        carriedJars.push(entry);
    });
    /* the bytes travel once, in `jars`: repeating a multi-megabyte data URL inside
     * every mod entry would bloat the page for no reader */
    const modList = (mods.list || []).map(m => {
        const copy = Object.assign({}, m);
        delete copy.jarData;
        return copy;
    });
    const jarUrl = carriedJars.length ? carriedJars[0].url : null;
    const config = '<script>window.__forgejsConfig = ' + asJson({
        instance: patch.instance, minecraft: patch.minecraft, patch: 'forgejs', assetBase: assetBase, splashAssets: abs('tools/forgejs/assets/splash/'),
        workerScripts: ['runtime.js', '../jar-meta.js', 'forge.js'].map(file => abs('tools/forgejs/page/' + file + FORGEJS_PAGE_REVISION)),
        jarUrl: jarUrl, jars: carriedJars, requireJarSha256: sources.requireJarSha256 === true, srgUrl: abs('tools/forgejs/data/mcp-1.12.2.json'),
        modClass: (first && first.mainClass) || null,
        /* the line the title screen shows: what is running, and on how many mods */
        version: FORGEJS_VERSION
    }) + ';window.__forgejsMods = ' + asJson(modList)
        + ';window.__forgejsModClass = ' + asJson((first && first.mainClass) || null)
        + ';window.__forgejsModNotes = ' + asJson(mods.notes || []) + ';</script>';
    let loader;
    if (sources.boot) {
        const codec = sources.crispCodec ? '(function(){var module={exports:{}},exports=module.exports;\n' + sources.crispCodec + '\nwindow.__forgejsCrispCodec=module.exports;})();\n' : '';
        loader = '<script data-forgejs="' + patch.instance + '">' + codec + sources.boot + '</script>';
        notes.push('boot inline');
    } else {
        let src = 'tools/forgejs/page/boot.js';
        try { src = new URL(src, location.href).href; } catch (e) { /* keep the relative path */ }
        loader = '<script src="' + src + '" data-forgejs="' + patch.instance + '"></script>';
        notes.push('boot by url');
    }
    /* the bundled runtime is carried inline like the rest: a blob page that loses a
     * second request loses the mod list with it, and 130 KB is small next to the
     * client it is being spliced into */
    /* the jar reader is a script on the launcher page, and the client runs in a
     * *different document* (a blob, or a window written after a fetch): its globals
     * are not here, so the reader has to travel in the page like everything else.
     * Forgetting it cost a launch that reported "no jar reader in the page". */
    const jarMetaTag = sources.jarMeta
        ? '<script>' + sources.jarMeta.replace(/<\/script/gi, '<\\/script') + '</script>'
        : '';
    if (sources.jarMeta) notes.push('jar reader inline');
    const runtimeTag = sources.runtime
        ? '<script>' + sources.runtime.replace(/<\/script/gi, '<\\/script') + '</script>'
        : '';
    if (sources.runtime) notes.push('runtime inline');
    const forgeTag = sources.forge
        ? '<script>' + sources.forge.replace(/<\/script/gi, '<\\/script') + '</script>'
        : '';
    if (forgeTag) notes.push('forge starter inline');
    const injection = '<script>window.__forgejsPatchNotes=' + JSON.stringify(notes) + ';</script>'
        + config + jarMetaTag + runtimeTag + loader + forgeTag;

    const at = out.lastIndexOf('</body>');
    return at >= 0 ? out.slice(0, at) + injection + out.slice(at) : out + injection;
}

function gxBuildUrl(base, folder) {
    return base + '/game/' + folder.split('/').map(encodeURIComponent).join('/') + '/index.html';
}

// Does this URL answer? Two kinds of answer, because there are two things we do with a client:
//
//   readable  the text is going to be fetched and rewritten, so a response we cannot read is no
//             good — the CORS check is the question being asked.
//   otherwise a navigation is all that happens, and a navigation is not subject to CORS. So the
//             probe is made in `no-cors` mode: the response is opaque, `res.ok` is false, and
//             `res.type === 'opaque'` is the only evidence there is that the host replied at all.
//             That is enough for "open this URL", and it is the difference between a launch and a
//             CORS error in the console.
//
// What an opaque answer cannot do is tell 200 from 404. A mirror that lags behind the catalog will
// answer "yes" and then show a 404 page, which is why every caller still handles a bad launch.
async function gxAnswers(url, readable) {
    try {
        if (readable) {
            const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
            return res.ok && res.type !== 'opaque';
        }
        const res = await fetch(url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' });
        return res.ok || res.type === 'opaque';
    } catch (e) {
        return false;
    }
}

// ===== THE MIRROR, MADE SAME-ORIGIN =====
// A client opened from raw.githack.com is a different origin, and a different origin has its own
// localStorage, IndexedDB and caches. Everything this launcher hands the game is written there in
// *this* origin — the username and skin in `launcher-profile.js`, the resource packs in `packs.js`,
// the server list in the injection path — so a mirrored client starts empty: no name, no skin, no
// packs. A bare `fetch()` of the mirror cannot fix it either, because raw.githack sends no
// `Access-Control-Allow-Origin` and the text cannot be read, let alone rewritten.
//
// `mirror-sw.js` fixes it by answering `/mirror/…` from the mirror inside this origin: the browser
// sees one origin for the launcher and the game, so an ordinary `localStorage` write reaches the
// client, and the injection modes stop needing CORS at all. Registration is cheap and idempotent,
// and a browser without service workers (or a page served over http) falls back to the old path.
let _mirror = null;

function ensureMirror() {
    if (_mirror) return _mirror;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) ||
        (typeof window !== 'undefined' && window.isSecureContext === false)) {
        _mirror = Promise.resolve(false);
        return _mirror;
    }
    const controlled = new Promise(resolve => {
        if (navigator.serviceWorker.controller) { resolve(true); return; }
        let settled = false;
        const done = () => {
            if (settled) return;
            settled = true;
            resolve(!!navigator.serviceWorker.controller);
        };
        try { navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }); } catch (e) {}
        // a registration that never takes control must not hold a launch open
        setTimeout(done, 4000);
    });
    /* versioned with the launcher's own script version: a deploy that changes this worker has to
     * change that number too, or an HTTP-cached copy of the old worker keeps answering prepared
     * launches with the pristine file — stock Eagler, with no error anywhere */
    _mirror = navigator.serviceWorker.register('mirror-sw.js?v=113')
        .then(() => Promise.race([
            navigator.serviceWorker.ready,
            new Promise((_, no) => setTimeout(() => no(new Error('the worker never became ready')), 8000))
        ]))
        .then(() => controlled)
        .catch(error => {
            try { console.warn('mirror: ' + (error && error.message ? error.message : error)); } catch (e) {}
            return false;
        });
    return _mirror;
}

// Tries the local same-origin path first (works when game/ actually exists alongside this page,
// e.g. on GitHub Pages). Falls back to GX_SOURCES mirrors only if that fails (e.g. on Cloudflare/
// Bitbucket where the big game files were intentionally excluded from the deploy).
//
// `needsText` is the caller saying "I am going to fetch this, not open it". It changes which sources
// are preferred — a readable host first — but not what happens when none of them is readable: the
// launch falls back to opening the URL, which a mirror without CORS headers supports fine.
async function resolveGameUrl(folder, needsText) {
    /* a patched instance has no folder of its own: ask for its base build */
    if (typeof catalogById === 'function') {
        const entry = catalogById(folder);
        if (entry && entry.base && entry.base !== folder) return resolveGameUrl(entry.base, needsText);
    }
    const encoded = folder.split('/').map(encodeURIComponent).join('/');
    const localUrl = new URL('game/' + encoded + '/index.html', location.href).href;
    try {
        const res = await fetch(localUrl, { method: 'HEAD' });
        if (res.ok) return localUrl;
    } catch (e) { /* fall through to the mirror */ }

    /* The mirror, through the worker: same origin, so the client reads the profile, the skin and
     * the packs this launcher wrote instead of starting empty in somebody else's storage. This is
     * the path a deployed launcher takes every time, and it is why the injection modes work there
     * at all — a same-origin response can be read, rewritten and run in place. */
    let mirrored = false;
    try { mirrored = (typeof ensureMirror === 'function') && await ensureMirror(); } catch (e) { mirrored = false; }
    if (mirrored) return new URL('mirror/game/' + encoded + '/index.html', location.href).href;

    const usable = needsText ? GX_SOURCES : GX_SOURCES.filter(source => source.nav);
    const order = needsText
        ? usable.filter(source => source.cors).concat(usable.filter(source => !source.cors))
        : usable;

    for (const source of order) {
        const url = gxBuildUrl(source.base, folder);
        if (await gxAnswers(url, needsText && source.cors)) return url;
    }
    // Nothing answered. Null, not a hopeful URL: opening a mirror that 404s hands the user a
    // browser error page and no idea what went wrong.
    return null;
}

// ===== FORGEJS =====
// The version the title screen prints ("ForgeJS 1.0.0 (2 mods installed)"), the way
// Forge prints its own build there. One place, so the page and the docs agree.
const FORGEJS_VERSION = '1.0.0';

// ===== MOD COMPATIBILITY WARNING =====
// Mods (EF_MODS, installed from mods.html) only load in these two builds.
const MOD_COMPATIBLE_VERSIONS = ['efi-1.12.2', 'efi-1.8.8'];

// Number of currently enabled mods in the EF_MODS store. 0 on any failure.
async function countEnabledMods() {
    try {
        const db = await new Promise((res, rej) => {
            const r = indexedDB.open('EF_MODS');
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        });
        try {
            if (!db.objectStoreNames.contains('filesystem')) return 0;
            const blob = await new Promise((res, rej) => {
                const r = db.transaction(['filesystem'], 'readonly').objectStore('filesystem').get('mods.txt');
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            });
            if (!blob) return 0;
            return (await blob.text()).split('|').filter(Boolean).length;
        } finally { db.close(); }
    } catch (e) { return 0; }
}

async function warnIfModsWontWork() {
    if (MOD_COMPATIBLE_VERSIONS.includes(String(_selectedVersion).toLowerCase())) return;
    const n = await countEnabledMods();
    if (!n) return;
    const lbl = document.getElementById('version-label');
    const name = (lbl && lbl.textContent.trim()) || _selectedVersion;
    showToast('Warning: your ' + n + ' installed mod' + (n === 1 ? '' : 's') + " won't work on " + name + '. Mods only work on EFI 1.12.2 and EFI 1.8.8.', true, 8000);
}

// A mirror can answer a navigation and still refuse a read: raw.githack serves these files and
// sends no Access-Control-Allow-Origin, so `fetch()` of it fails with "blocked by CORS policy"
// while `window.open()` of the same URL works. Blob, about:blank and WISP need the read; losing the
// launch over a header the user cannot fix is not a good trade, so they open the build directly and
// say what is off. Returns true when the build was opened, so the caller can stop.
function _launchDirect(absUrl, why) {
    const w = window.open(absUrl, '_blank', 'width=1280,height=720,toolbar=0,menubar=0,location=0,status=0');
    if (!w) {
        showToast('This build cannot be read (' + why + ') and the popup was blocked — allow popups for this site.', true);
        return false;
    }
    showToast('This build is served without CORS headers, so it cannot be rewritten — opened it directly. '
        + 'Server injection, WISP and profile sync are off for this launch.', true, 9000);
    setStatus('LAUNCHED DIRECT');
    return true;
}

/* The finished page needs a URL, and a blob is the worst one: it is not a location, a refresh of a
 * blob tab can fail outright, and the address bar shows an opaque blob: prefix for a page that is
 * same-origin with the launcher anyway. Cache Storage is shared between this window and the
 * service worker, so the rewritten HTML is stored under the exact URL about to be opened — marked
 * so the worker knows to answer that navigation with it — and the tab runs at a real location.
 * Returns {url, kind}; kind 'blob' when the worker is not there to answer, which is the carrier
 * this replaced and still works. */
async function deliverRewritten(absUrl, html) {
    try {
        if (typeof caches !== 'undefined' && typeof ensureMirror === 'function'
            && await ensureMirror() && navigator.serviceWorker.controller) {
            const url = new URL(absUrl, location.href);
            url.searchParams.set('prepared', '1');
            const cache = await caches.open('launcher-prepared');
            await cache.put(url.href, new Response(html, {
                headers: { 'content-type': 'text/html; charset=utf-8' }
            }));
            return { url: url.href, kind: 'prepared' };
        }
    } catch (e) { /* a worker that cannot store the page falls back to the carrier that always worked */ }
    return { url: URL.createObjectURL(new Blob([html], { type: 'text/html' })), kind: 'blob' };
}

// ===== LAUNCH LOGIC =====
async function playGame() {
    if (window._customActive && (window._customHtml || window._customBuildId)) { return playCustom(); }
    if (!_selectedVersion) { showToast('Select a version first.', true); return; }
    if (typeof recordRecentVersion === 'function') recordRecentVersion(_selectedVersion);
    await warnIfModsWontWork();

    // HARD OVERRIDE: on Cloudflare Workers (*.workers.dev), always use blob.
    // No cookie, no settings page involvement — this check happens first,
    // every time, regardless of anything else.
    let method = getEffectiveLaunchMethod();

    setStatus('CHECKING SOURCE...');
    const launchVersion = _selectedVersion;

    /* A patched instance cannot be opened as a plain URL: the patch lives in the
     * rewritten HTML, so Regular mode would silently open an unpatched client. */
    if (method === 'regular' && forgeJsPatchFor(launchVersion)) {
        showToast('ForgeJS loads through the patched page — rewriting it for this launch instead of opening the URL directly.', false, 6000);
        method = 'blob';
    }

    /* both page files are carried inline; fetched before the rewrite starts */
    const forgePage = forgeJsPatchFor(launchVersion) ? await forgeJsPageSource() : null;
    if (forgePage) forgePage.mods = await forgejsMods();
    // Blob, about:blank and WISP all fetch the client's text and rewrite it; regular and popup just
    // open it. The difference decides which mirror is worth asking first — and, if none of them can
    // be read, whether the launch fails or falls back to opening the URL directly.
    const needsText = (method !== 'regular' && method !== 'popup') || isWispEnabled()
        || !!forgeJsPatchFor(launchVersion);
    const absUrl = await resolveGameUrl(launchVersion, needsText);
    if (!absUrl) {
        const item = (typeof catalogById === 'function') ? catalogById(launchVersion) : null;
        const name = (item && (item.name || item.label)) || launchVersion;
        setStatus('VERSION UNAVAILABLE');
        showToast(name + ' is not available right now — its files are missing from this build of the launcher. '
            + 'Pick another version, or re-import the client.', true, 9000);
        return;
    }

    // A build served from a mirror is a different origin, and different origins
    // do not share packs, skins or settings with this page. Say so instead of
    // letting an install look broken.
    try {
        const target = new URL(absUrl, location.href);
        if (target.origin !== location.origin) {
            showToast('This build is loaded from ' + target.host + ', which cannot see your resource packs — '
                + 'use a build that ships with the launcher.', true, 9000);
        }
    } catch (e) { /* ignore */ }
    const popupFeatures = 'width=1280,height=720,toolbar=0,menubar=0,location=0,status=0';
    const wispOn = isWispEnabled();

    // Hand the launcher's username + skin to the client before it boots.
    // Every build has its own localStorage namespace for the profile, so the
    // bridge is told which build is about to open. Never let this block or
    // fail a launch.
    if (typeof EaglerProfileBridge !== 'undefined') {
        try {
            const res = await Promise.race([
                EaglerProfileBridge.syncForLaunch(launchVersion),
                new Promise(r => setTimeout(() => r('timeout'), 1500))
            ]);
            if (res === 'written') setStatus('PROFILE SENT');
        } catch (e) { /* ignore */ }
    }

    // Put every pack this build should start with back into its options blob.
    // The client trims that list whenever a pack fails to load and saves the
    // trimmed version, so re-applying it here is what makes a pack "stay on".
    if (typeof EaglerPacks !== 'undefined' && EaglerPacks.ensureForLaunch) {
        try {
            const res = await Promise.race([
                EaglerPacks.ensureForLaunch(launchVersion),
                new Promise(r => setTimeout(() => r(null), 1200))
            ]);
            if (res && res.applied && res.applied.length) setStatus('PACKS RE-APPLIED');
        } catch (e) { /* never block a launch over this */ }
    }

    // A change made in the launcher while this client was running is put back here, before the
    // client reads its options: it keeps its own copy in memory and writes that back when it saves,
    // so the write that landed mid-session was written over on the way out.
    if (typeof GameSettings !== 'undefined' && GameSettings.resume) {
        try {
            const res = await Promise.race([
                GameSettings.resume(),
                new Promise(r => setTimeout(() => r(null), 1200))
            ]);
            if (res && res.length) setStatus('OPTIONS RE-APPLIED');
        } catch (e) { /* never block a launch over this */ }
    }

    // Regular mode: always open the real URL directly.
    // WISP injection requires fetching/rewriting HTML and is not compatible with regular mode.
    if (method === 'regular') {
        if (wispOn) {
            showToast('WISP injection is not supported in Regular mode — use Blob or About:Blank instead.', true);
        }
        focusGameWindow(window.open(absUrl, '_blank'));
        setStatus('LAUNCHED');
        return;
    }


    if (wispOn && method === 'popup') {
        setStatus('WISP: INJECTING...');
        _fetchWithProgress(absUrl).then(html => injectWispIntoHtml(html)).then(html => injectServersIntoHtml(html)).then(html => injectForgeJsIntoHtml(injectProfileIntoHtml(html, launchVersion), launchVersion, forgePage)).then(async html => {
            const delivered = await deliverRewritten(absUrl, html);
            const w = focusGameWindow(window.open(delivered.url, '_blank', popupFeatures));
            if (!w) showToast('Popup blocked — allow popups for this site.', true);
            setStatus('LAUNCHED WITH <span class="hl">WISP + POPUP</span>');
        }).catch(err => {
            showToast('WISP failed (' + err.message + ') — launching without WISP.', true);
            setStatus('WISP ERROR — LAUNCHING WITHOUT WISP');
            const w = window.open(absUrl, '_blank', popupFeatures);
            if (!w) showToast('Popup blocked — allow popups for this site.', true);
        });
        return;
    }





    if (method === 'popup') {
        if (forgeJsPatchFor(launchVersion)) {
            /* The patch lives in the rewritten HTML: a plain popup would open an unpatched client,
             * exactly as Regular mode would — so this popup carries the rewrite too. */
            _fetchWithProgress(absUrl)
                .then(html => injectServersIntoHtml(html))
                .then(html => injectForgeJsIntoHtml(injectProfileIntoHtml(html, launchVersion), launchVersion, forgePage))
                .then(async html => {
                    const delivered = await deliverRewritten(absUrl, html);
                    const w = focusGameWindow(window.open(delivered.url, '_blank', popupFeatures));
                    if (!w) showToast('Popup blocked — allow popups for this site.', true);
                    setStatus('LAUNCHED');
                }).catch(err => {
                    if (_launchDirect(absUrl, err.message)) return;
                    showToast('Fetch failed: ' + err.message, true);
                    setStatus('FETCH ERROR');
                });
            return;
        }
        const w = focusGameWindow(window.open(absUrl, '_blank', popupFeatures));
        if (!w) showToast('Popup blocked — allow popups for this site.', true);

    } else if (method === 'about-blank') {
        _fetchWithProgress(absUrl).then(html => {
            return wispOn ? injectWispIntoHtml(html) : html;
        }).then(html => {
            return injectForgeJsIntoHtml(injectProfileIntoHtml(injectServersIntoHtml(html), launchVersion), launchVersion, forgePage);
        }).then(html => {
            const win = focusGameWindow(window.open('', '_blank'));
            if (!win) { showToast('Popup blocked.', true); return; }
            win.document.open();
            win.document.write(html);
            win.document.close();
            setStatus(wispOn
                ? 'LAUNCHED AS <span class="hl">ABOUT:BLANK + WISP</span>'
                : 'LAUNCHED AS <span class="hl">ABOUT:BLANK</span>');
        }).catch(err => {
            if (wispOn) {
                showToast('WISP failed (' + err.message + ') — launching without WISP.', true);
                setStatus('WISP ERROR — LAUNCHING WITHOUT WISP');
                _fetchWithProgress(absUrl).then(html => injectServersIntoHtml(html)).then(html => injectForgeJsIntoHtml(injectProfileIntoHtml(html, launchVersion), launchVersion, forgePage)).then(html => {
                    const win = window.open('', '_blank');
                    if (!win) { showToast('Popup blocked.', true); return; }
                    win.document.open();
                    win.document.write(html);
                    win.document.close();
                    setStatus('LAUNCHED AS <span class="hl">ABOUT:BLANK</span>');
                }).catch(err2 => {
                    if (_launchDirect(absUrl, err2.message)) return;
                    showToast('Fetch failed: ' + err2.message, true);
                    setStatus('FETCH ERROR');
                });
            } else {
                if (_launchDirect(absUrl, err.message)) return;
                showToast('Fetch failed: ' + err.message, true);
                setStatus('FETCH ERROR');
            }
        });

    } else if (method === 'blob') {
        _fetchWithProgress(absUrl).then(html => {
            return wispOn ? injectWispIntoHtml(html) : html;
        }).then(html => {
            return injectForgeJsIntoHtml(injectProfileIntoHtml(injectServersIntoHtml(html), launchVersion), launchVersion, forgePage);
        }).then(async html => {
            const delivered = await deliverRewritten(absUrl, html);
            window.open(delivered.url, '_blank');
            setStatus(delivered.kind !== 'prepared'
                ? (wispOn ? 'LAUNCHED AS <span class="hl">BLOB + WISP</span>' : 'LAUNCHED AS <span class="hl">BLOB URL</span>')
                : (wispOn ? 'LAUNCHED WITH <span class="hl">WISP</span>' : 'LAUNCHED'));
        }).catch(err => {
            if (wispOn) {
                showToast('WISP failed (' + err.message + ') — launching without WISP.', true);
                setStatus('WISP ERROR — LAUNCHING WITHOUT WISP');
                _fetchWithProgress(absUrl).then(html => injectServersIntoHtml(html)).then(html => injectForgeJsIntoHtml(injectProfileIntoHtml(html, launchVersion), launchVersion, forgePage)).then(async html => {
                    const delivered = await deliverRewritten(absUrl, html);
                    window.open(delivered.url, '_blank');
                    setStatus(delivered.kind === 'prepared' ? 'LAUNCHED' : 'LAUNCHED AS <span class="hl">BLOB URL</span>');
                }).catch(err2 => {
                    if (_launchDirect(absUrl, err2.message)) return;
                    showToast('Fetch failed: ' + err2.message, true);
                    setStatus('FETCH ERROR');
                });
            } else {
                if (_launchDirect(absUrl, err.message)) return;
                showToast('Fetch failed: ' + err.message, true);
                setStatus('FETCH ERROR');
            }
        });

    } else if (method === 'data-uri') {
        try {
            const folder  = _selectedVersion.split('/').map(encodeURIComponent).join('/');
            const cdnBase = 'https://raw.githack.com/XENOTECH-X/GX-Launcher/main/' + folder + '/';
            const gameUrl = cdnBase + 'index.html';

            const loaderHtml = `<!DOCTYPE html>
<html><head>
<meta charset="UTF-8">
<base href="${cdnBase}">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:100%;height:100%;background:#000;overflow:hidden;font-family:monospace;color:#fff}
#s{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#0a0a0a}
#bar-wrap{width:320px;height:6px;background:#222;border-radius:3px;overflow:hidden}
#bar{height:100%;width:0%;background:#cc0000;border-radius:3px;transition:width 0.1s}
#msg{font-size:13px;color:#aaa;letter-spacing:0.1em}
</style>
</head><body>
<div id="s">
  <div id="msg">FETCHING GAME...</div>
  <div id="bar-wrap"><div id="bar"></div></div>
</div>
<script>
(async()=>{
  const url='${gameUrl}';
  const bar=document.getElementById('bar');
  const msg=document.getElementById('msg');
  try{
    const res=await fetch(url);
    if(!res.ok)throw new Error('HTTP '+res.status);
    const len=+res.headers.get('content-length')||0;
    const reader=res.body.getReader();
    const chunks=[];let got=0;
    while(true){
      const{done,value}=await reader.read();
      if(done)break;
      chunks.push(value);got+=value.length;
      if(len)bar.style.width=(5+Math.round(got/len*90))+'%';
    }
    bar.style.width='100%';
    msg.textContent='LAUNCHING...';
    const merged=new Uint8Array(got);let pos=0;
    for(const c of chunks){merged.set(c,pos);pos+=c.length;}
    const html=new TextDecoder().decode(merged);
    const baseTag='<base href="${cdnBase}">';
    let patched;
    if(/<head[\s>]/i.test(html)){patched=html.replace(/(<head[^>]*>)/i,'$1\n'+baseTag);}
    else if(/<html[\s>]/i.test(html)){patched=html.replace(/(<html[^>]*>)/i,'$1\n<head>'+baseTag+'</head>');}
    else{patched=baseTag+html;}
    document.open();
    document.write(patched);
    document.close();
  }catch(e){
    msg.textContent='ERROR: '+e.message;
    bar.style.background='#aa0000';
  }
})();
</script>
</body></html>`;

            const b64     = btoa(unescape(encodeURIComponent(loaderHtml)));
            const dataUri = 'data:text/html;base64,' + b64;
            navigator.clipboard.writeText(dataUri).then(() => {
                _showDataUriSplash(true);
            }).catch(() => {
                _showDataUriSplash(false);
            });
            setStatus('DATA URI COPIED — PASTE IN ADDRESS BAR');
        } catch (e) {
            showToast('Failed to generate URI: ' + e.message, true);
            setStatus('URI ERROR');
        }
    }
}

function _showDataUriSplash(copied) {
    document.getElementById('_gx_uri_splash')?.remove();
    const overlay = document.createElement('div');
    overlay.id = '_gx_uri_splash';
    overlay.style.cssText = [
        'position:fixed','inset:0','z-index:99999',
        'background:rgba(0,0,0,0.92)',
        'display:flex','flex-direction:column',
        'align-items:center','justify-content:center','gap:18px',
        'font-family:var(--mono,monospace)',
        'animation:_gxFadeIn 0.2s ease'
    ].join(';');
    overlay.innerHTML = `
        <style>
            @keyframes _gxFadeIn { from{opacity:0;transform:scale(0.97)} to{opacity:1;transform:scale(1)} }
            #_gx_uri_splash .splash-box {
                border:1px solid var(--accent,#cc0000);
                background:var(--panel,#141414);
                padding:32px 40px;
                text-align:center;
                max-width:420px;
                box-shadow:0 0 40px var(--accent-glow,rgba(180,0,0,0.2));
            }
            #_gx_uri_splash .splash-icon { font-size:36px; margin-bottom:12px; }
            #_gx_uri_splash .splash-title {
                font-size:13px; letter-spacing:0.18em; text-transform:uppercase;
                color:var(--accent,#cc0000); margin-bottom:10px;
            }
            #_gx_uri_splash .splash-body {
                font-size:11px; color:var(--text-dim,#888); line-height:1.7; margin-bottom:20px;
            }
            #_gx_uri_splash .splash-body strong { color:var(--text-bright,#fff); }
            #_gx_uri_splash .splash-warn {
                font-size:10px; color:#ffaa00; margin-bottom:16px;
            }
            #_gx_uri_splash .splash-close {
                background:var(--accent-dim,#7a0000); border:none;
                color:#fff; font-family:var(--mono,monospace);
                font-size:11px; padding:8px 24px; cursor:pointer;
                letter-spacing:0.1em; text-transform:uppercase;
                transition:background 0.13s;
            }
            #_gx_uri_splash .splash-close:hover { background:var(--accent,#cc0000); }
        </style>
        <div class="splash-box">
            <div class="splash-icon">📋</div>
            <div class="splash-title">${copied ? 'URI Copied!' : 'URI Ready'}</div>
            <div class="splash-body">
                ${copied
                    ? 'The <strong>data: URI</strong> has been copied to your clipboard.'
                    : 'Could not auto-copy — please copy the URI from the address bar manually.'}
                <br><br>
                Open a <strong>new tab</strong>, click the address bar,<br>
                <strong>paste</strong> and press <strong>Enter</strong>.
            </div>
            ${!copied ? '<div class="splash-warn">⚠ Clipboard access was blocked by your browser.</div>' : ''}
            <button class="splash-close" onclick="document.getElementById('_gx_uri_splash').remove()">Got it</button>
        </div>
    `;
    document.body.appendChild(overlay);
    setTimeout(() => overlay?.remove(), 15000);
}

function _fetchWithProgress(url) {
    showLoading('FETCHING...');
    setLoadingBar(5);
    return fetch(url).then(res => {
        if (!res.ok) { hideLoading(); throw new Error('HTTP ' + res.status); }
        const total = parseInt(res.headers.get('content-length') || '0');
        const reader = res.body.getReader();
        let received = 0;
        const chunks = [];

        function pump() {
            return reader.read().then(({ done, value }) => {
                if (done) return;
                chunks.push(value);
                received += value.length;
                if (total) setLoadingBar(5 + Math.round(received / total * 80));
                return pump();
            });
        }

        return pump().then(() => {
            setLoadingBar(88);
            const merged = new Uint8Array(received);
            let pos = 0;
            for (const c of chunks) { merged.set(c, pos); pos += c.length; }
            hideLoading();
            setLoadingBar(100);
            return new TextDecoder().decode(merged);
        });
    }).catch(err => { hideLoading(); throw err; });
}

/**
 * Which renderer this browser will give the game.
 *
 * The game is a canvas, and a canvas can be handed a graphics card or a software rasteriser.
 * If it is the software one, every frame of Minecraft costs tens of milliseconds, changing
 * settings barely moves it, and nothing in the game's own JavaScript can affect it — which
 * looks exactly like "the game is slow" and is not the game's fault. So the launcher asks the
 * same question the game will ask, once, at start-up, and says so on the page: the answer is
 * either a card's name, or a warning with the fix in it.
 *
 * A software rasteriser is not always a mistake — a browser with hardware acceleration off,
 * a remote desktop session, or a driver the browser has blocklisted all produce one — but it
 * is always worth knowing, and it is the one thing a player can change that the launcher
 * cannot.
 */
function reportRenderer() {
    const line = document.getElementById('renderer-line');
    let renderer = null;
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!gl) {
            if (line) { line.textContent = 'CANVAS: no WebGL in this browser'; line.style.display = ''; }
            return;
        }
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch (e) {
        return;
    }
    if (!line || !renderer) return;
    const text = String(renderer);
    const software = /swiftshader|llvmpipe|software|microsoft basic render/i.test(text);
    line.textContent = software
        ? 'RENDERER: ' + text + ' — software, not your graphics card. Turn hardware acceleration back on in your browser and reload.'
        : 'RENDERER: ' + text;
    line.style.display = '';
    line.style.opacity = software ? '1' : '0.55';
    line.style.color = software ? '#ffb454' : '';
}

/**
 * Give the game's window focus after opening it.
 *
 * A popup that opens behind the launcher is, to the browser, a window the player is not
 * looking at: its document can report itself hidden, and a hidden document makes the client
 * sleep 50 ms per frame — a 20 fps ceiling before a single block is drawn. Focusing the window
 * it just opened is the cheap half of that fix; the other half lives in the client, which no
 * longer believes the report at all.
 */
function focusGameWindow(w) {
    if (!w) return w;
    try { w.focus(); } catch (e) { /* a window can refuse focus; the game still runs */ }
    return w;
}

// ===== NAVIGATION HELPERS =====
// Home / Versions / Browse / Wardrobe / Settings are tabs of this one page
// (see shell.js) — switch between them instead of loading another document.
function goRoute(route) {
    if (typeof closeAccountOverlays === 'function') closeAccountOverlays();
    if (typeof shellGo === 'function') { shellGo(route); return; }
    const pages = { home: 'index.html', browse: 'mods.html', wardrobe: 'skins.html', settings: 'settings.html' };
    if (pages[route]) window.location.href = pages[route];
}
function redirectToServers()      { window.location.href = 'servers.html'; }
function redirectToMods()         { goRoute('browse'); }

/* Warm the mirror worker while the page is idle rather than inside a launch: registration is what
 * takes seconds, and a launch that waits for it looks like a slow button. Nothing depends on this
 * having happened — `resolveGameUrl()` awaits `ensureMirror()` itself. */
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', reportRenderer);
    } else {
        reportRenderer();
    }
}
if (typeof document !== 'undefined' && typeof ensureMirror === 'function') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { ensureMirror(); });
    } else {
        ensureMirror();
    }
}
function redirectToSkins()        { goRoute('wardrobe'); }
function redirectToMain()         { goRoute('home'); }
function redirectToSettings()     { goRoute('settings'); }

function openBlankPage(link) { window.open(link); }

function createAbout(url) {
    const win = window.open();
    win.document.body.style.margin = '0';
    win.document.body.style.height = '100vh';
    win.document.body.setAttribute('data-potato-game-stage', '');
    const iframe = win.document.createElement('iframe');
    iframe.allowFullscreen = true;
    iframe.style.border = 'none';
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.margin = '0';
    iframe.src = url;
    win.document.body.appendChild(iframe);
}

// ===== SETTINGS PAGE ACTIONS =====
function saveUsername() {
    const val = (document.getElementById('username-input')?.value || '').trim();
    if (!val) { showToast('Enter a username first.', true); return; }
    setCookie('username', val, 365);
    document.querySelectorAll('.profile-name, #profile-name').forEach(el => el.textContent = val);
    showToast('Username saved: ' + val);
}

function applyUiScale(scale) {
    document.documentElement.style.setProperty('--ui-scale', scale);
    document.querySelectorAll('[data-scale]').forEach(btn => {
        btn.classList.toggle('selected', parseFloat(btn.dataset.scale) === scale);
    });
}

function saveUiScale(scale) {
    applyUiScale(scale);
    setCookie('uiScale', scale, 365);
    showToast('UI scale: ' + Math.round(scale * 100) + '%');
}

function loadUiScale() {
    const saved = parseFloat(getCookie('uiScale'));
    const scale = (!isNaN(saved)) ? saved : 1;
    applyUiScale(scale);
}

function applyThemeFromSwatch(name, el) {
    applyTheme(name);
    showToast('Theme: ' + name);
}

function selectLaunchMode(mode, el) {
    setCookie('launchMethod', mode, 365);
    document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('selected'));
    if (el) el.classList.add('selected');
    const labels = { regular:'REGULAR', 'about-blank':'ABOUT:BLANK', 'data-uri':'DATA URI', blob:'BLOB URL', popup:'POPUP' };
    const badge = document.getElementById('mode-badge-text');
    if (badge) badge.textContent = labels[mode] || mode.toUpperCase();
    showToast('Launch mode: ' + (labels[mode] || mode));
}

// Toggle WISP on/off from settings
function toggleWisp(enabled) {
    setCookie('wispEnabled', enabled ? 'true' : 'false', 365);
    const toggle = document.getElementById('wisp-toggle');
    const status = document.getElementById('wisp-status-text');
    const urlRow = document.getElementById('wisp-url-row');
    if (toggle) toggle.checked = enabled;
    if (status) {
        status.textContent = enabled ? 'ENABLED' : 'DISABLED';
        status.className = 'wisp-status-badge ' + (enabled ? 'on' : 'off');
    }
    if (urlRow) urlRow.style.opacity = enabled ? '1' : '0.45';
    showToast('WISP injection ' + (enabled ? 'enabled' : 'disabled'));
}

// Save WISP URL from settings input
function saveWispUrl() {
    const input = document.getElementById('wisp-url-input');
    if (!input) return;
    const val = input.value.trim();
    if (!val) {
        showToast('Enter a WISP server URL.', true);
        return;
    }
    try {
        const u = new URL(val);
        if (!u.protocol.startsWith('ws')) throw new Error('Must start with ws:// or wss://');
    } catch(e) {
        showToast('Invalid URL: ' + e.message, true);
        return;
    }
    setCookie('wispUrl', val, 365);
    showToast('WISP server saved.');
}

function resetWispUrl() {
    const def = 'wss://anura.pro/';
    setCookie('wispUrl', def, 365);
    const input = document.getElementById('wisp-url-input');
    if (input) input.value = def;
    showToast('Reset to default WISP server.');
}

// ===== UI STYLE (Standard / Minecraft) =====
// Standard = rounded, Rajdhani/Share Tech Mono.
// Minecraft = square everything + the Minecraft pixel font.
function currentStyle() {
    return getCookie('launcherStyle') === 'minecraft' ? 'minecraft' : 'standard';
}

function applyStyle(name) {
    const style = (name === 'minecraft') ? 'minecraft' : 'standard';
    document.documentElement.setAttribute('data-style', style);
    document.querySelectorAll('[data-style-name]').forEach(el => {
        el.classList.toggle('selected', el.dataset.styleName === style);
        el.setAttribute('aria-pressed', el.dataset.styleName === style ? 'true' : 'false');
    });
    return style;
}

function loadStyle() {
    applyStyle(currentStyle());
}

function saveStyle(name, el) {
    const style = applyStyle(name);
    setCookie('launcherStyle', style, 365);
    showToast('Style: ' + (style === 'minecraft' ? 'Minecraft' : 'Standard'));
    if (el) el.blur();
}

// ===== DOM READY =====
/* ---------- loading mods before the game starts ----------
 * A Forge mod is a jar with mcmod.info in it; the launcher can read that here,
 * without the game. Dropping jars on the launcher fills the list the Mods menu
 * shows, so "which mods does this instance have" is answered before launch and
 * not inside the client after it. */
/* Dragging jars onto the page still works, and now stores the bytes rather than a
 * name: a list that cannot launch the jar it lists is a list of promises. */
(function forgejsJarDrop() {
    if (typeof document === 'undefined') return;

    const jarsIn = e => {
        const dt = e.dataTransfer;
        if (!dt) return [];
        const files = dt.files ? [...dt.files] : [];
        return files.filter(f => /\.jar$/i.test(f.name));
    };

    document.addEventListener('dragover', e => {
        if (jarsIn(e).length) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    });

    document.addEventListener('drop', async e => {
        const jars = jarsIn(e);
        if (!jars.length) return;
        e.preventDefault();
        const added = await ForgeJsJars.addFiles(jars);
        if (!added.length) {
            showToast('No jar was added — the reason is on the instance panel.', true, 6000);
        }
    });
})();

document.addEventListener('DOMContentLoaded', () => {

    // Build the game profile in the background so a launch can hand it over
    // without waiting on the skin to decode.
    if (typeof EaglerProfileBridge !== 'undefined' && EaglerProfileBridge.prepare) {
        try { EaglerProfileBridge.prepare(); } catch (e) { /* never block the page */ }
    }

    // Apply saved username
    const username = getCookie('username');
    if (username) {
        document.querySelectorAll('.profile-name, #profile-name').forEach(el => el.textContent = username);
        const input = document.getElementById('username-input');
        if (input) input.value = username;
    }

    // Apply saved UI style (Standard / Minecraft)
    loadStyle();

    // Apply saved theme
    const savedTheme = getCookie('launcherTheme') || 'default';
    applyTheme(savedTheme);

    // Restore launch mode selection on settings page
    const savedMode = getCookie('launchMethod') || 'regular';
    document.querySelectorAll('.mode-card').forEach(c => {
        c.classList.toggle('selected', c.dataset.mode === savedMode);
    });
    const badge = document.getElementById('mode-badge-text');
    const modeLabels = { regular:'REGULAR', 'about-blank':'ABOUT:BLANK', 'data-uri':'DATA URI', blob:'BLOB URL', popup:'POPUP' };
    const effectiveMode = getEffectiveLaunchMethod();
    if (badge) badge.textContent = modeLabels[effectiveMode] || effectiveMode.toUpperCase();

    // On Cloudflare, Regular and Popup modes don't work reliably — disable
    // their cards on the settings page so users can't select something that
    // silently gets overridden at launch time.
    if (isRunningOnCloudflare()) {
        document.querySelectorAll('.mode-card[data-mode="regular"], .mode-card[data-mode="popup"]').forEach(c => {
            c.classList.add('disabled');
            c.style.opacity = '0.4';
            c.style.pointerEvents = 'none';
            c.title = 'Not available when running on Cloudflare — use Blob URL or About:Blank instead.';
        });
    }

    // Restore WISP settings on settings page
    const wispEnabled = isWispEnabled();
    const toggle = document.getElementById('wisp-toggle');
    const status = document.getElementById('wisp-status-text');
    const urlRow = document.getElementById('wisp-url-row');
    const urlInput = document.getElementById('wisp-url-input');
    if (toggle) toggle.checked = wispEnabled;
    if (status) {
        status.textContent = wispEnabled ? 'ENABLED' : 'DISABLED';
        status.className = 'wisp-status-badge ' + (wispEnabled ? 'on' : 'off');
    }
    if (urlRow) urlRow.style.opacity = wispEnabled ? '1' : '0.45';
    if (urlInput) urlInput.value = getWispUrl();

    // Restore UI scale
    loadUiScale();
});

// ===== CUSTOM HTML UPLOAD =====
// Lets you run your own game from a single .html file instead of a built-in version.
function pickCustomHtml() {
    document.getElementById('version-dropdown')?.classList.remove('open');
    document.getElementById('version-select')?.classList.remove('open');
    document.getElementById('custom-html-input')?.click();
}

async function onCustomHtml(input) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    if (!/\.html?$/i.test(f.name)) { showToast('Pick an .html file.', true); return; }

    // A build from the client builder is one HTML file and it is huge (the 26.2
    // + Appleskin build is 120,390,428 bytes). Reading that as text costs twice
    // its size in memory and localStorage cannot hold it, so anything above the
    // text limit is stored as a Blob instead of being decoded.
    const big = typeof CustomBuilds !== 'undefined' && !CustomBuilds.isTextSafe(f.size);
    if (big) {
        if (typeof addCustomBuild === 'function') {
            setStatus('IMPORTING <span class="hl">' + CustomBuilds.formatSize(f.size) + '</span>...');
            await addCustomBuild(f);
            setStatus('READY');
            return;
        }
    }

    let text;
    try {
        text = await f.text();
    } catch (e) {
        showToast('Could not read file: ' + e.message, true);
        return;
    }

    // Home screen: uploads become reusable instances in the "Custom" section.
    if (typeof addCustomInstance === 'function') {
        addCustomInstance(f.name, text);
        return;
    }

    window._customHtml = text;
    window._customName = f.name;
    window._customActive = true;
    const lbl = document.getElementById('version-label');
    if (lbl) lbl.textContent = 'Custom: ' + f.name;
    document.querySelectorAll('.version-option').forEach(o => o.classList.remove('active-ver'));
    const btn = document.getElementById('play-btn');
    if (btn) btn.disabled = false;
    const safe = f.name.replace(/[&<>"]/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[ch]));
    setStatus('CUSTOM GAME: <span class="hl">' + safe + '</span>');
    if (typeof onHomeCustomSelected === 'function') onHomeCustomSelected(f.name);
}

// ===== IMPORTED BUILDS (service-worker served) =====
// A blob: URL is an opaque origin in Chrome — no localStorage — which a game that
// keeps settings and worlds there will notice. So an imported build is served by
// the service worker at <site>/custom-build/<id>/, a normal same-origin page.
const CUSTOM_BUILD_SW = 'custom-build-sw.js';
let _customSwReady = null;

function customBuildSwSupported() {
    return 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
}

function ensureCustomBuildServiceWorker() {
    if (!customBuildSwSupported()) {
        return Promise.reject(new Error('Service workers need https or localhost.'));
    }
    if (_customSwReady) return _customSwReady;
    _customSwReady = navigator.serviceWorker.register(CUSTOM_BUILD_SW)
        .then(() => navigator.serviceWorker.ready)
        .then(() => true)
        .catch(err => { _customSwReady = null; throw err; });
    return _customSwReady;
}

function customBuildUrl(id) {
    return new URL(CustomBuilds.routeFor(id), location.href).href;
}

async function playImportedBuild() {
    const id = window._customBuildId;
    const name = window._customName || id;
    setStatus('PREPARING IMPORTED BUILD...');

    if (isWispEnabled()) {
        showToast('WISP injection needs the page source, so it is skipped for imported builds.', true, 6000);
    }

    try {
        await ensureCustomBuildServiceWorker();
        const url = customBuildUrl(id);
        const w = window.open(url, '_blank');
        if (!w) { showToast('Popup blocked — allow popups for this site.', true); return; }
        setStatus('LAUNCHED <span class="hl">' + String(name).replace(/[&<>"]/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[ch])) + '</span>');
        return;
    } catch (e) {
        // Still launch, but do not pretend the storage-backed path worked.
        try {
            const rec = await CustomBuilds.get(id);
            if (!rec || !rec.blob) throw new Error('the stored copy is gone');
            const url = URL.createObjectURL(rec.blob);
            const w = window.open(url, '_blank');
            if (!w) { showToast('Popup blocked — allow popups for this site.', true); return; }
            showToast('Served from a blob URL: the game will not be able to save settings or worlds. ' + (e && e.message ? e.message : ''), true, 9000);
        } catch (e2) {
            showToast('Could not open this build: ' + (e2 && e2.message ? e2.message : e2), true, 8000);
        }
    }
}

// One click, for checking the import path without hunting for a file: fetches the
// self-test page from the repository and imports it like any other build.
async function importTestBuild() {
    setStatus('FETCHING TEST BUILD...');
    try {
        const res = await fetch('tests/fixtures/tiny-build.html', { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const file = new File([blob], 'tiny-build.html', { type: 'text/html' });
        if (typeof addCustomBuild === 'function') {
            await addCustomBuild(file);
            setStatus('READY');
            return;
        }
        showToast('Custom builds are not available on this page.', true);
    } catch (e) {
        showToast('Could not fetch the test build: ' + (e && e.message ? e.message : e), true);
    }
}

async function playCustom() {
    if (window._customBuildId && !window._customHtml) {
        return playImportedBuild();
    }
    let method = getEffectiveLaunchMethod();
    const wispOn = isWispEnabled();
    const name = window._customName || 'custom.html';
    let html = window._customHtml;
    setStatus('PREPARING CUSTOM GAME...');

    if (wispOn) {
        try { html = await injectWispIntoHtml(html); }
        catch (err) { showToast('WISP failed (' + err.message + ') — launching without WISP.', true); html = window._customHtml; }
    }
    try { html = await injectServersIntoHtml(html); } catch (e) { /* launch as-is */ }

    // An uploaded file has no URL of its own, so every mode except about:blank runs it from a blob URL.
    if (method === 'about-blank') {
        const win = window.open('', '_blank');
        if (!win) { showToast('Popup blocked.', true); return; }
        win.document.open();
        win.document.write(html);
        win.document.close();
    } else {
        const blobUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        const w = method === 'popup'
            ? window.open(blobUrl, '_blank', 'width=1280,height=720,toolbar=0,menubar=0,location=0,status=0')
            : window.open(blobUrl, '_blank');
        if (!w) { showToast('Popup blocked — allow popups for this site.', true); return; }
    }
    const safe = name.replace(/[&<>"]/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[ch]));
    setStatus('LAUNCHED <span class="hl">CUSTOM: ' + safe + '</span>');
}