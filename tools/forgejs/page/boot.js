/* ForgeJS, in the page.
 *
 * The launcher injects this into a '1.12.2-forgejs' instance *after* the
 * client's own HTML has been fetched and rewritten, which is the same path the
 * packs and the profile take: same origin, so the client still reads the
 * launcher's storage. Nothing here downloads a second client — the instance
 * resolves 'game/1.12.2/index.html' like any other version and this file is the
 * only thing it adds.
 *
 * What it does today, and does not pretend to do:
 *
 *   - stands up 'window.forgejs' (a status surface a mod page or the console can
 *     ask questions of), and a small DOM panel that survives the client's canvas
 *     so "is the patch actually in?" is answerable at a glance
 *   - watches 'URL.createObjectURL', which is how the client hands its own
 *     compiled classes to its worker as a blob; the blob it reports is the exact
 *     script the loader has to splice into for real mod loading
 *   - reports the Forge-side pieces that are ported and tested in node
 *     (EventBus, Configuration, the pause menu) so the panel is not a stub that
 *     lies about progress
 *
 * Not wired yet, and therefore not claimed: executing a jar's classes (that is
 * the emitter), and therefore no phase callbacks. 'forgejs.ready' is false until
 * the emitter exists.
 */
(function (global) {
  'use strict';
  if (global.forgejs) return;

  var cfg = global.__forgejsConfig || {};
  var doc = global.document;
  var state = {
    instance: cfg.instance || '1.12.2-forgejs',
    version: cfg.minecraft || '1.12.2',
    started: Date.now(),
    blobs: [],
    notes: [],
    clientScript: null
  };

  function text(msg) {
    state.notes.push({ at: Date.now() - state.started, msg: String(msg) });
    if (global.console && global.console.log) global.console.log('[forgejs] ' + msg);
  }

  /* ---------- the panel ----------
   * DOM, not the game canvas: the client draws with WebGL and anything drawn on
   * the canvas is the client's business. A fixed panel also means a screenshot
   * of the running instance says which build it is. */
  var panel = null;
  var lines = null;

  function ensurePanel() {
    if (panel || !doc || !doc.createElement) return panel;
    panel = doc.createElement('div');
    panel.setAttribute('id', 'forgejs-panel');
    panel.setAttribute('style', [
      'position:fixed', 'left:8px', 'bottom:8px', 'z-index:2147483647',
      'font:11px/1.45 ui-monospace,Menlo,Consolas,monospace',
      'background:rgba(12,16,20,.86)', 'color:#c8e6d0',
      'border:1px solid rgba(120,200,150,.35)', 'border-radius:6px',
      'padding:6px 8px', 'max-width:320px', 'pointer-events:none',
      'white-space:pre-wrap', 'text-shadow:0 1px 0 #000'
    ].join(';'));
    lines = doc.createElement('div');
    panel.appendChild(lines);
    if (doc.body && doc.body.appendChild) doc.body.appendChild(panel);
    render();
    return panel;
  }

  function render() {
    if (!lines) return;
    var b = state.bridge;
    var bridgeLine;
    if (!b) bridgeLine = 'bridge: not in the client yet';
    else if (b.error) bridgeLine = 'bridge: ' + b.error;
    else if (b.state && b.state.added) {
      bridgeLine = 'menu: Mods button in (' + b.state.where + (b.state.how ? ' via ' + b.state.how : '') + ')';
    } else bridgeLine = 'bridge: live, waiting for the pause menu';
    lines.textContent =
      'ForgeJS · ' + state.instance + '\n'
      + 'client ' + state.version + ' · ' + bridgeLine + '\n'
      + (b && b.state ? 'tries ' + b.state.tries + ' · clicks ' + b.state.clicks + '\n' : '')
      + (state.clientScript ? 'client script ' + Math.round(state.clientScript.size / 1024) + ' KB\n' : '')
      + 'forgejs.status() for detail';
  }

  /* ---------- the client's own script ----------
   * 1.12.2 hands its compiled classes to the worker as a Blob URL. Catching the
   * blob is how the loader finds the script it must splice its epilogue into,
   * and it is also the honest answer to "can you even reach the classes?" */
  var nativeCreate = global.URL && global.URL.createObjectURL;
  if (nativeCreate) {
    global.URL.createObjectURL = function (obj) {
      var url = nativeCreate.apply(global.URL, arguments);
      try {
        var size = (obj && typeof obj.size === 'number') ? obj.size : 0;
        state.blobs.push({ url: url, size: size, type: (obj && obj.type) || '' });
        /* the classes payload is the big one; assets and languages are bigger
         * binaries, scripts are text */
        if (size > 1024 * 1024 && !/epk|octet|zip/i.test((obj && obj.type) || '')) {
          if (!state.clientScript) {
            state.clientScript = { url: url, size: size };
            text('client script blob seen: ' + Math.round(size / 1024) + ' KB');
            render();
          }
        }
      } catch (e) { /* never break the client over bookkeeping */ }
      return url;
    };
  }

  /* ---------- the API ---------- */

  global.forgejs = {
    instance: state.instance,
    minecraft: state.version,
    ready: false,
    bus: null,
    config: null,
    menu: null,
    status: function () {
      return {
        instance: state.instance,
        minecraft: state.version,
        ready: state.ready,
        clientScript: state.clientScript ? { size: state.clientScript.size } : null,
        bridge: state.bridge ? {
          ok: state.bridge.ok,
          error: state.bridge.error,
          added: !!(state.bridge.state && state.bridge.state.added),
          where: state.bridge.state ? state.bridge.state.where : null,
          how: state.bridge.state ? state.bridge.state.how : null,
          handler: state.bridge.state ? state.bridge.state.handler : null,
          clicks: state.bridge.state ? state.bridge.state.clicks : 0,
          tries: state.bridge.state ? state.bridge.state.tries : 0
        } : null,
        patchNotes: global.__forgejsPatchNotes || null,
        blobs: state.blobs.slice(-8),
        notes: state.notes.slice(-20),
        uptimeMs: Date.now() - state.started
      };
    },
    /* what the node-side port already does, so the panel can be checked against
     * the tests instead of being taken on faith */
    ported: function () {
      return {
        eventBus: ['priorities', 'cancel + receiveCanceled', 'phase markers', 'static subscribers'],
        config: ['cfg parse/write', 'defaults with [default: x]', 'IndexedDB-backed File'],
        menu: ['Forge pause-menu rows', 'mod options screen', 'collision report'],
        symbols: ['class table from the bundle', 'inherited members', 'srg + deobf names']
      };
    },
    log: text
  };

  /* The epilogue runs inside the client's own script, so it may exist before
   * this file does; look for it rather than assuming either order. */
  function watchBridge() {
    if (!state.bridge && global.forgejsBridge) {
      state.bridge = global.forgejsBridge;
      text('bridge found in the client');
      render();
    }
    if (state.bridge && state.bridge.state) render();
  }
  watchBridge();
  if (global.setInterval) global.setInterval(watchBridge, 400);

  text('patched into ' + state.instance + ' (client ' + state.version + ')');
  state.bus = global.forgejs.bus;
  if (doc) {
    if (doc.body) ensurePanel();
    else if (doc.addEventListener) doc.addEventListener('DOMContentLoaded', ensurePanel);
  }
})(typeof window !== 'undefined' ? window : this);
