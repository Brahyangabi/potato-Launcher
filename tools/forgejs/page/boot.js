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
      'potatoClient · ' + state.instance + '\n'
      + 'client ' + state.version + ' · ' + bridgeLine + '\n'
      + (b && b.state ? 'tries ' + b.state.tries + ' · clicks ' + b.state.clicks + '\n' : '')
      + (state.clientScript ? 'client script ' + Math.round(state.clientScript.size / 1024) + ' KB\n' : '')
      + 'forgejs.status() for detail';
  }

  /* ---------- the Mods menu ----------
   * DOM, not a GuiScreen, and deliberately so. Drawing inside the client would
   * mean calling nmcg_FontRenderer_drawString / nmcg_Gui_drawRect, which TeaVM
   * compiles as resumable functions: safe only while a runtime thread is live,
   * and quietly corrupting if a call suspends (that is what killed the first
   * startup build). A DOM panel has none of that risk, can use the real Minecraft
   * font, scrolls for free, and can show a jar's logo PNG — a texture the GL path
   * cannot touch without an image pipeline that does not exist yet.
   *
   * The pause menu stays behind it, dimmed, which is what a modal should look
   * like. Done / Esc closes; Up/Down walk the list. */

  var MODS = (global.__forgejsMods && global.__forgejsMods.length) ? global.__forgejsMods : [];
  var MOD_NOTES = global.__forgejsModNotes || [];
  state.mods = MODS;

  var ui = { box: null, rows: [], selected: 0, detail: null, keys: null };

  function css() {
    if (ui.style) return ui.style;
    var fontBase = (cfg.assetBase || '') + 'Minecraft.ttf';
    var style = doc.createElement('style');
    style.textContent = [
      '@font-face{font-family:ForgeJS;src:url("' + fontBase + '") format("truetype");font-display:swap}',
      '.fj-back{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);',
      '  display:flex;align-items:center;justify-content:center;',
      '  font-family:ForgeJS,"Minecraft",ui-monospace,monospace}',
      '.fj-panel{width:min(860px,94vw);height:min(520px,90vh);box-sizing:border-box;',
      '  background:#1b1b1b;border:2px solid #000;box-shadow:0 0 0 2px #3a3a3a inset,0 14px 44px rgba(0,0,0,.65);',
      '  display:flex;flex-direction:column;padding:14px 16px 12px}',
      '.fj-title{text-align:center;font-size:22px;color:#fff;text-shadow:2px 2px 0 #3f3f3f;margin:0 0 12px;letter-spacing:1px}',
      '.fj-body{flex:1;display:flex;gap:14px;min-height:0}',
      '.fj-list{width:250px;overflow-y:auto;background:#101010;border:1px solid #000;',
      '  box-shadow:0 0 0 1px #2f2f2f inset;padding:3px}',
      '.fj-row{padding:6px 8px;cursor:pointer;border:1px solid transparent}',
      '.fj-row:hover{background:#282828}',
      '.fj-row.sel{background:#3a3a3a;border-color:#000;box-shadow:0 0 0 1px #6a6a6a inset}',
      '.fj-n{color:#e6e6e6;font-size:15px;line-height:1.25}',
      '.fj-row.sel .fj-n{color:#ffff55}',
      '.fj-v{color:#9a9a9a;font-size:11px;line-height:1.3}',
      '.pot-friend-row{display:flex;align-items:center;gap:12px;padding:10px 4px;border-bottom:1px solid #393939}',
      '.pot-friend-name{flex:1;min-width:0;overflow-wrap:anywhere}',
      '.pot-friend-face{position:relative;flex:none;width:32px;height:32px}',
      '.pot-friend-face img{width:100%;height:100%;image-rendering:pixelated}',
      '.pot-friend-marker{position:absolute;right:-3px;bottom:-3px;width:9px;height:9px;background:#d44747;border:2px solid #161616}',
      '.pot-friend-marker.online{background:#49c35e}',
      '.pot-content.pot-friends-content{overflow-y:auto}',
      '.pot-friend-row .pot-friend-join{width:75px;flex:none;margin:0}',
      '.pot-invite-toast{position:fixed;z-index:2147483500;top:12px;right:12px;max-width:90vw;padding:12px;background:#1b1b1b;border:2px solid #000;box-shadow:inset 0 0 0 2px #3a3a3a;font-family:ForgeJS,monospace;animation:pot-invite-in .25s ease-out}',
      '.pot-invite-heading{display:flex;align-items:center;gap:10px}',
      '.pot-crisps{display:grid;gap:10px}',
      '.pot-crisp-world{display:grid;gap:8px}',
      '.pot-crisp-card{display:grid;gap:8px;border:2px solid #090909;background:#1a1a1a;padding:12px}',
      '.pot-realms-card label{display:grid;gap:4px}.pot-realms-card input,.pot-realms-card select,.pot-realms-card textarea{min-width:0;background:#0d0d0d;color:#eee;border:2px solid #000;font:inherit;padding:7px}',
      '.pot-crisp-form{display:flex;align-items:end;flex-wrap:wrap;gap:8px}',
      '.pot-crisp-form label{display:grid;gap:4px;flex:1;min-width:130px}',
      '.pot-crisp-form input{background:#0d0d0d;color:#eee;border:2px solid #000;font:inherit;padding:7px}',
      '.pot-whitelist{display:flex;flex-direction:column;gap:10px}',
      '.pot-whitelist textarea{background:#0d0d0d;color:#eee;border:2px solid #000;box-shadow:inset 0 0 0 1px #555;font:inherit;padding:8px;resize:vertical}',
      '.pot-invite-toast .fj-done{display:inline-block;margin:8px 6px 0 0;width:80px}',
      '@keyframes pot-invite-in{from{transform:translateX(110%)}to{transform:translateX(0)}}',
      '.pot-friend-share{color:#ccc;font-size:12px;display:flex;align-items:center;gap:6px}',
      '.fj-detail{flex:1;overflow-y:auto;padding-right:4px;color:#e6e6e6}',
      '.fj-head{display:flex;align-items:center;gap:10px;margin-bottom:6px}',
      '.fj-head img{width:32px;height:32px;image-rendering:pixelated;border:1px solid #000;background:#000}',
      '.fj-logo-ph{width:32px;height:32px;line-height:32px;text-align:center;font-size:14px;'
        + 'color:#a0a0a0;border:1px solid #000;background:#1c1c1c}',
      '.fj-name{color:#ffff55;font-size:20px;text-shadow:2px 2px 0 #3f3f3f}',
      '.fj-line{font-size:12px;line-height:1.7;color:#e6e6e6;white-space:pre-wrap}',
      '.fj-k{color:#a8a8a8}',
      '.fj-run{margin-top:8px;padding-top:6px;border-top:1px solid #2a2a2a;color:#a0a0a0;font-size:12px;line-height:1.5;word-break:break-word}',
      '.fj-skin-row{display:flex;gap:14px;margin:6px 0 4px}',
      '.fj-skin-cell{display:flex;flex-direction:column;gap:3px;align-items:center}',
      '.fj-skin-canvas{width:128px;height:128px;image-rendering:pixelated;border:1px solid #000;background:#3a3a3a}',
      '.fj-skin-note{color:#8d8d8d;font-size:11px;line-height:1.4}',
      '.fj-desc{margin-top:8px;font-size:12px;line-height:1.6;color:#d6d6d6;white-space:pre-wrap}',
      '.fj-empty{color:#9a9a9a;font-size:13px;line-height:1.6}',
      '.fj-foot{margin-top:10px;display:flex;flex-direction:column;gap:7px}',
      '.fj-done{width:200px;height:26px;margin:0 auto;background:#6f6f6f;border:2px solid #000;',
      '  box-shadow:0 0 0 2px #a0a0a0 inset;color:#fff;font-family:inherit;font-size:13px;cursor:pointer;',
      '  text-shadow:2px 2px 0 #3f3f3f}',
      '.fj-done:hover{background:#7f8ea8}',
      '.fj-note{text-align:center;font-size:10px;color:#8d8d8d;line-height:1.4}',
      /* ---------- the client menu (Right Shift) ----------
       * Same stock as the menu above: the client's own font, black borders, an inset
       * bevel instead of a shadow, and yellow for the thing that is selected. */
      '.pot-crisp-switch{position:fixed;inset:0;z-index:2147483400;display:grid;place-items:center;background:#0009;pointer-events:none}',
      '.pot-crisp-switch div{background:#1b1b1b;color:white;padding:18px 26px;border:2px solid #000;box-shadow:inset 0 0 0 2px #3a3a3a;font:16px ForgeJS,monospace}',
      '.pot-back{position:fixed;inset:0;z-index:2147483200;background:rgba(0,0,0,.62);'
        + 'display:flex;align-items:center;justify-content:center;'
        + 'font-family:ForgeJS,\"Minecraft\",ui-monospace,monospace;color:#e6e6e6}',
      '.pot-win{width:min(1080px,96vw);height:min(650px,92vh);box-sizing:border-box;background:#1b1b1b;'
        + 'border:2px solid #000;box-shadow:0 0 0 2px #3a3a3a inset,0 18px 60px rgba(0,0,0,.7);'
        + 'display:flex;flex-direction:column;overflow:hidden}',
      '.pot-top{display:flex;align-items:center;gap:12px;padding:10px 12px;border-bottom:2px solid #000;'
        + 'background:#151515;box-shadow:0 1px 0 #2f2f2f}',
      '.pot-brand{font-size:18px;letter-spacing:2px;color:#ffff55;text-shadow:2px 2px 0 #3f3f3f}',
      '.pot-crumb{color:#8d8d8d;font-size:12px}',
      '.pot-search{flex:1;max-width:300px;margin-left:auto;height:24px;box-sizing:border-box;'
        + 'background:#0d0d0d;border:2px solid #000;box-shadow:0 0 0 2px #2f2f2f inset;color:#e6e6e6;'
        + 'font-family:inherit;font-size:12px;padding:0 6px;outline:none}',
      '.pot-x{width:24px;height:24px;line-height:20px;text-align:center;background:#2a2a2a;'
        + 'border:2px solid #000;box-shadow:0 0 0 2px #4a4a4a inset;color:#e6e6e6;cursor:pointer;font-size:13px}',
      '.pot-x:hover{background:#8a3a3a}',
      '.pot-main{flex:1;display:flex;min-height:0}',
      '.pot-side{width:186px;flex:none;background:#121212;border-right:2px solid #000;padding:10px 8px;'
        + 'display:flex;flex-direction:column;gap:4px;overflow-y:auto}',
      '.pot-tab{padding:8px 10px;cursor:pointer;color:#c8c8c8;font-size:14px;border:1px solid transparent}',
      '.pot-tab:hover{background:#222}',
      '.pot-tab.sel{background:#2c2c2c;color:#ffff55;border-color:#000;box-shadow:0 0 0 1px #5a5a5a inset}',
      '.pot-side-foot{margin-top:auto;padding-top:10px;color:#6f6f6f;font-size:10px;line-height:1.5}',
      '.pot-content{flex:1;min-width:0;display:flex;flex-direction:column;padding:12px;gap:10px}',
      '.pot-chips{display:flex;flex-wrap:wrap;gap:6px}',
      '.pot-chip{padding:4px 9px;font-size:11px;color:#c0c0c0;background:#0f0f0f;border:1px solid #000;'
        + 'box-shadow:0 0 0 1px #2b2b2b inset;cursor:pointer}',
      '.pot-chip.sel{color:#ffff55;box-shadow:0 0 0 1px #6a6a6a inset;background:#242424}',
      '.pot-split{flex:1;display:flex;gap:12px;min-height:0}',
      '.pot-grid{flex:1;display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));'
        + 'gap:12px;overflow-y:auto;align-content:start;padding-right:4px}',
      '.pot-card{background:#0d0d0d;border:1px solid #000;box-shadow:0 0 0 1px #262626 inset;cursor:pointer;'
        + 'display:flex;flex-direction:column}',
      '.pot-card:hover{box-shadow:0 0 0 1px #4a4a4a inset}',
      '.pot-card.sel{box-shadow:0 0 0 2px #ffff55 inset}',
      '.pot-art{height:96px;display:flex;align-items:center;justify-content:center;background:#131313;'
        + 'border-bottom:1px solid #000}',
      '.pot-art img{width:64px;height:64px;image-rendering:pixelated}',
      '.pot-mono{width:64px;height:64px;line-height:64px;text-align:center;font-size:24px;color:#bdbdbd;'
        + 'background:#1e1e1e;border:1px solid #000;box-shadow:0 0 0 1px #333 inset}',
      '.pot-card-name{padding:7px 8px 5px;font-size:13px;color:#e6e6e6;text-shadow:1px 1px 0 #000}',
      '.pot-card.cat-sel .pot-card-name{color:#fff}',
      '.pot-card-cat{padding:0 8px 7px;font-size:10px;color:#8d8d8d}',
      '.pot-info{width:280px;flex:none;overflow-y:auto;background:#101010;border:1px solid #000;'
        + 'box-shadow:0 0 0 1px #262626 inset;padding:12px}',
      '.pot-info h3{margin:0 0 2px;font-size:17px;color:#ffff55;text-shadow:2px 2px 0 #3f3f3f;font-weight:normal}',
      '.pot-meta{color:#8d8d8d;font-size:11px;margin-bottom:8px;line-height:1.6}',
      '.pot-desc{font-size:12px;line-height:1.6;color:#d6d6d6;white-space:pre-wrap}',
      '.pot-kv{font-size:11px;color:#b0b0b0;margin-top:8px;line-height:1.6;word-break:break-word}',
      '.pot-kv b{color:#8d8d8d;font-weight:normal}',
      '.pot-empty{color:#9a9a9a;font-size:12px;line-height:1.7;max-width:520px}',
      '.pot-tweaks{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:10px;padding-right:4px}',
      '.pot-tw{display:flex;align-items:flex-start;gap:14px;background:#101010;border:1px solid #000;'
        + 'box-shadow:0 0 0 1px #262626 inset;padding:12px}',
      '.pot-tw-left{flex:1;min-width:0}',
      '.pot-tw-name{font-size:15px;color:#e6e6e6;text-shadow:1px 1px 0 #000}',
      '.pot-tw-blurb{font-size:11px;color:#ffff55;margin:2px 0 6px}',
      '.pot-tw-desc{font-size:12px;line-height:1.65;color:#c6c6c6}',
      '.pot-tw-status{font-size:11px;line-height:1.5;margin-top:7px;padding-top:6px;'
        + 'border-top:1px solid #1c1c1c;color:#8ac48a;font-family:monospace}',
      '.pot-sw{flex:none;width:46px;height:22px;background:#0b0b0b;border:2px solid #000;'
        + 'box-shadow:0 0 0 2px #2f2f2f inset;position:relative;cursor:pointer}',
      '.pot-sw .pot-knob{position:absolute;top:2px;left:2px;width:18px;height:14px;background:#6f6f6f;'
        + 'border:1px solid #000;transition:left .09s linear}',
      '.pot-sw.on{box-shadow:0 0 0 2px #4f6a4f inset}',
      '.pot-sw.on .pot-knob{left:22px;background:#8ac48a}',
    ].join('');
    (doc.head || doc.documentElement).appendChild(style);
    ui.style = style;
    return style;
  }

  function el(tag, cls, textValue) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (textValue !== undefined && textValue !== null) node.textContent = String(textValue);
    return node;
  }

  /* What the jar would add to a resource pack, and what 1.12.2 does with it: the
   * files become an FMLFileResourcePack, always enabled, and the Resource Packs
   * screen never shows it. Saying so here is more useful than a number. */
  function describeResources(mod) {
    var r = mod.resources;
    if (!r || (!r.assets && !r.data)) return null;
    var parts = [];
    if (r.assets) parts.push(r.assets + (r.assets === 1 ? ' file' : ' files'));
    if (r.textures) parts.push(r.textures + ' texture' + (r.textures === 1 ? '' : 's'));
    if (r.lang) parts.push(r.lang + ' lang');
    if (r.data) parts.push(r.data + ' data');
    return parts.join(', ') + ' \u2014 shipped as a resource pack, not read yet';
  }

  /* What the loader managed to run, in the page, right now. A mod that is listed
   * but never executed looks identical to one that is simply not ported yet, so the
   * menu says which it is: the phases that passed, how many interpreted calls they
   * took, and the one symbol the render path stopped on.
   *
   * Rows, not one sentence: the facts have different owners (the launch, this mod's
   * own drawing, this mod's mixins, the launch's mixins) and joining them with dots
   * made a paragraph that read as one claim. */
  /**
   * The picture a mod read out of the GPU, drawn twice: the way the port handed it
   * over, and the same picture upside down.
   *
   * A 3D layer mod extrudes the overlay regions of a skin and leaves every region
   * that has no opaque pixels flat, so "the head is 3D and the arms are not" is
   * either the player's own skin or a port that read the image the wrong way up —
   * and the two look identical in every counter. Showing the bytes is the only
   * thing that tells them apart, so the panel shows them.
   */
  function describeSkinRead(read) {
    if (!read || !read.pixels || !read.width || !read.height) return null;
    if (!doc || typeof doc.createElement !== 'function') return null;
    var sides = [
      ['as the mod read it', read.pixels],
      ['the same picture upside down', read.mirror]
    ];
    var row = el('div', 'fj-skin-row');
    for (var i = 0; i < sides.length; i++) {
      var shot = skinCanvas(sides[i][1], read.width, read.height);
      if (!shot) return null;
      var cell = el('div', 'fj-skin-cell');
      cell.appendChild(shot);
      cell.appendChild(el('div', 'fj-skin-note', sides[i][0]));
      row.appendChild(cell);
    }
    var wrap = el('div');
    wrap.appendChild(row);
    /* One sentence, because the question is not "what are these numbers" but "is
     * the picture whole": a read that came back with only its top rows filled leaves
     * every region below them empty, and a mod that extrudes regions then draws the
     * hat and nothing else — which is exactly what a broken mod looks like. */
    var shape = read.shape;
    if (shape) {
      var words = shape.lastRow < 0
        ? 'the picture it read is empty — not one pixel came back'
        : shape.lastRow === shape.rows - 1
          ? 'the picture it read is complete: its last row is painted'
          : 'the picture it read stops at row ' + (shape.lastRow + 1) + ' of ' + shape.rows
            + ' — every row below that came back empty, and no 3D layer can be built from them';
      wrap.appendChild(el('div', 'fj-skin-note', words));
    }
    var order = ['hat', 'jacket', 'right sleeve', 'left sleeve', 'right trouser', 'left trouser'];
    var line = function (label, counts) {
      return label + order.map(function (name) { return name + ' ' + counts[name]; }).join(' · ');
    };
    if (read.regions) {
      wrap.appendChild(el('div', 'fj-skin-note', line('opaque pixels, as the mod read it — ', read.regions)));
      if (read.mirrorRegions && line('', read.mirrorRegions) !== line('', read.regions)) {
        wrap.appendChild(el('div', 'fj-skin-note', line('the same picture upside down — ', read.mirrorRegions)));
      }
      wrap.appendChild(el('div', 'fj-skin-note',
        'a region with no opaque pixels has nothing to extrude, so that part stays flat — on Forge too'));
    }
    return wrap;
  }

  /** one RGBA image as a canvas, nearest-neighbour, no smoothing */
  function skinCanvas(bytes, width, height) {
    if (!bytes || !bytes.length) return null;
    var canvas = doc.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.className = 'fj-skin-canvas';
    var context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!context || typeof context.createImageData !== 'function') return null;
    var image = context.createImageData(width, height);
    image.data.set(bytes.subarray ? bytes.subarray(0, width * height * 4) : bytes);
    context.putImageData(image, 0, 0);
    return canvas;
  }

  function describeRun(mod) {
    var run = global.__forgejsRun;
    if (!run || !run.stage) return null;
    var rows = [];
    var add = function (key, text) { if (text) rows.push({ key: key, text: text }); };
    /* one client, one classpath, one launch: the frame and call counts are about the
     * launch as a whole */
    var many = !!(run.jars && run.jars.length > 1);
    var state = [];
    if (run.frames) state.push(run.frames + (run.frames === 1 ? ' frame' : ' frames'));
    if (run.calls) state.push(run.calls + ' interpreted calls');
    if (run.error) {
      state.push('stopped at ' + String(run.error).replace(/^runtime: /, ''));
    } else if (run.stage === 'render') {
      state.push('the overlay runs on the client\'s own HUD render');
    } else if (run.texturePending) {
      /* a texture the port uploads from the mod's own jar: the frame that asked for
       * it is skipped, the next one draws */
      state.push('the overlay is ready; its texture is uploading (' + run.texturePending + ')');
    } else if (run.waitingFor) {
      /* not a failure: the mod is loaded and the game has not started */
      state.push('waiting for ' + run.waitingFor);
    } else if (run.stage === 'hud') {
      state.push('phases done, the render path is reached');
    } else {
      state.push(run.stage);
    }
    add(many ? 'Load (whole launch)' : 'Load', state.join(' · '));

    /* Forge's food event has two halves on two different sides of the client's own
     * draw; a half that stopped is worth saying, because it is the difference
     * between the underlay behind the icons and nothing at all */
    if (run.halfError) {
      add('Event', 'one half of the food event stopped: '
        + String(run.halfError).replace(/^runtime: /, ''));
    }

    /* What the mod's own handlers drew, in the client's terms. A frame that draws
     * nothing and a frame that draws somewhere nobody can see are both silent on
     * screen, so the report carries the numbers instead of a claim. The underlay's
     * width comes from the mod's own arithmetic (exhaustion/4 * 81), and a resting
     * player's exhaustion is 0 — the correct answer, and invisible. */
    var drew = [];
    ['pre', 'post'].forEach(function (phase) {
      var list = run['draws_' + phase];
      if (!list) return;
      if (!list.length) { drew.push(phase + ' drew nothing'); return; }
      var last = list[list.length - 1];
      drew.push(phase + ' drew ' + last[4] + 'x' + last[5] + ' at (' + last[0] + ',' + last[1] + ')'
        + ' from sprite (' + last[2] + ',' + last[3] + ')'
        + (list.length > 1 ? ' (+' + (list.length - 1) + ' more)' : ''));
    });
    if (run.underlay) {
      var strip = run.underlay;
      drew.push('underlay ' + strip.width + 'px wide (exhaustion ' + strip.exhaustion + ' of ' + strip.max
        + (strip.width ? ')' : ' — a resting player has none; sprint or jump to fill it)'));
    } else if (run.exhaustionRead && run.exhaustionRead.found === false) {
      drew.push('the mod could not read ' + run.exhaustionRead.field);
    }
    add('Drew', drew.join(' · '));

    /* Which mod the mixin numbers belong to.
     *
     * The plan covers every jar in the launch, so one mod's detail panel used to
     * show another mod's mixins — a mod whose own weaving was perfect read as "15
     * steps this launcher cannot do", because a second mod in the same instance
     * asked for them. The per-jar split is exact (a config is a file, the file came
     * from a jar), so this mod gets its own row, and the launch-wide one appears
     * only when other jars also have mixins. */
    var perJar = (run.mixins && run.mixins.perJar) || [];
    var mine = null;
    if (mod && mod.jar) {
      for (var m = 0; m < perJar.length; m++) {
        if (perJar[m].jar === mod.jar) { mine = perJar[m]; break; }
      }
    }
    if (!mine && perJar.length === 1) mine = perJar[0];
    if (mine && mine.summary && mine.summary !== 'no mixins in this jar') {
      add('Mixins', mine.summary);
    } else if (!perJar.length && run.mixins && run.mixins.summary
        && run.mixins.summary !== 'no mixins in this jar') {
      add('Mixins', run.mixins.summary);
    }
    if (run.mixins && run.mixins.summary && run.mixins.summary !== 'no mixins in this jar'
        && perJar.length > 1) {
      add('Launch mixins', run.mixins.summary);
    }

    /* A constructor injection is early on the JVM and late here (the client builds
     * its renderers before any jar is read), so the loader replays the handler on
     * the objects that already existed. Whether it found any is the difference
     * between "the mod was extended" and "the mod loaded too late". */
    var ctor = (run.mixins && run.mixins.appliedList || []).filter(function (one) {
      return one.method === '<init>';
    });
    if (ctor.length) {
      /* A constructor is answered two ways here: the client's own body is
       * wrapped (so every instance it builds *from now on* runs the handler), and
       * the objects that predate the launch are replayed. A replay count of zero is
       * therefore not "the mod missed the boat" — it means the client had not built
       * one yet, and the wrap is what catches it. The row says which happened. */
      var ctorName = function (name) {
        return String(name).replace(/^nmc[a-z0-9]*_/, '').replace(/__init[_0-9]*$/, '.<init>');
      };
      /* one row per *target*, not per handler: four mixins can all ask to run at
       * the top of RenderPlayer's constructor, and four identical sentences read like
       * four different things happened */
      var byTarget = [];
      var index = {};
      ctor.forEach(function (one) {
        var where = String(one.where).split(', ').map(ctorName).join(', ');
        if (!(where in index)) {
          index[where] = byTarget.length;
          byTarget.push({ where: where, handlers: 0, replayed: 0 });
        }
        var entry = byTarget[index[where]];
        entry.handlers += 1;
        entry.replayed = Math.max(entry.replayed, Number(one.replayed) || 0);
      });
      add('Constructors', byTarget.map(function (entry) {
        var count = entry.handlers > 1 ? ' (' + entry.handlers + ' handlers)' : '';
        return entry.where + count + (entry.replayed
          ? ' — ' + entry.replayed + ' object(s) built before the mod was read were caught up'
          : ' — wrapped; none existed when the mod was read, so the client\'s own instance runs it');
      }).join(' · '));
    }

    /* A mod's own constructor is where 3dSkinLayers builds its config, and a
     * constructor that stopped leaves a mod object that exists and a config that is
     * null — every later layer then fails for a reason that has nothing to do with
     * layers. Say it at the top level instead of leaving it in the log. */
    (run.mods || []).forEach(function (report) {
      if (report && report.constructorError) {
        add('Constructor', (report.mainClass || report.name) + ' <init> stopped: '
          + String(report.constructorError).replace(/^runtime: /, ''));
      }
    });

    /* Did the mod's renderer run at all? Its classes are named in the jar, so a
     * call into one is either a frame drawing a player or the mod's own setup. */
    if (run.layers) {
      var calls = run.layers.calls || {};
      var names = Object.keys(calls);
      var layerCalls = 0;
      names.forEach(function (name) { if (/\.doRenderLayer$/.test(name)) layerCalls += calls[name]; });
      var text = layerCalls
        ? 'its layer renderer ran ' + layerCalls + ' time' + (layerCalls === 1 ? '' : 's')
        : 'its layer renderer has not been asked to draw yet';
      /* which of its two entry points runs is the difference between "the mod drew
       * the hair" and "the mod drew the body": both are doRenderLayer, on different
       * classes, and a body renderer that is asked and draws nothing means the client
       * told it the player is not wearing those parts */
      var byClass = {};
      names.forEach(function (name) {
        if (!/\.doRenderLayer$/.test(name)) return;
        var cls = name.slice(0, name.indexOf('.'));
        byClass[cls] = (byClass[cls] || 0) + calls[name];
      });
      var classNames = Object.keys(byClass);
      if (classNames.length > 1) {
        text += ' (' + classNames.map(function (cls) {
          return cls.replace(/(FeatureRenderer|Renderer)$/, '') + ' ' + byClass[cls];
        }).join(', ') + ')';
      }
      /* and what each of them actually put on the wire: a layer renderer that runs
       * and submits no geometry failed a condition, one that submits and shows
       * nothing is a state problem — different faults, different fixes */
      var draws = run.layers.draws || {};
      var drawNames = Object.keys(draws);
      if (drawNames.length) {
        text += ' · geometry: ' + drawNames.map(function (name) {
          var bucket = draws[name];
          return name.replace(/(FeatureRenderer|Renderer)/, ' ') + bucket.calls + ' call'
            + (bucket.calls === 1 ? '' : 's') + ', ' + bucket.draws + ' draw' + (bucket.draws === 1 ? '' : 's');
        }).join(' · ');
      }
      /* what the client answered when the mod asked it a yes/no question: a renderer
       * that asks one and gets "no" draws nothing, and nothing about that is visible
       * from the outside — the call succeeded and the answer was false */
      var answers = run.answers || {};
      var asked = Object.keys(answers).sort(function (a, b) {
        var one = answers[a];
        var two = answers[b];
        return (two.yes + two.no + two.other) - (one.yes + one.no + one.other);
      }).slice(0, 2);
      if (asked.length) {
        text += ' · it asked the client ' + asked.map(function (name) {
          var slot = answers[name];
          return name.slice(name.lastIndexOf('.') + 1) + ' ' + (slot.yes + slot.no + slot.other)
            + ' times and got ' + slot.yes + ' yes';
        }).join(', ');
      }
      if (run.layers.errors && run.layers.errors.length) {
        var firstError = run.layers.errors[0];
        text += ' · stopped in ' + firstError.call + ': ' + firstError.why;
      }
      if (run.layerTexture) {
        text += ' · the frame it drew on had texture ' + run.layerTexture.id
          + ' bound (' + (run.layerTexture.found
            ? run.layerTexture.width + 'x' + run.layerTexture.height
              + (run.layerTexture.sample ? ', first pixel #' + run.layerTexture.sample.map(function (v) {
                return ('0' + Number(v || 0).toString(16)).slice(-2);
              }).join('') : '')
              + (run.layerTexture.why ? ', pixels unreadable: ' + run.layerTexture.why : '')
            : (run.layerTexture.why || 'not found'))
          + ')';
      }
      if (run.layers.bindFix) {
        var fix = run.layers.bindFix;
        text += ' · it was drawing with the client\'s texture ' + fix.had
          + (fix.hadWidth ? ' (' + fix.hadWidth + 'x' + fix.hadHeight + ')' : '')
          + ' instead of the ' + fix.wanted + ' (' + fix.width + 'x' + fix.height
          + ') the mod had read, so the port bound that one for ' + fix.draws
          + ' draw' + (fix.draws === 1 ? '' : 's') + ' and put the client\'s back after each';
      }
      if (run.layers.bindMisses) {
        text += ' · ' + run.layers.bindMisses + ' of those binds did not land';
      }
      if (run.layers.setup) {
        text += ' · its "does this player have a skin to build" answer was yes '
          + run.layers.setup.yes + ' time' + (run.layers.setup.yes === 1 ? '' : 's')
          + ', no ' + run.layers.setup.no + ' time' + (run.layers.setup.no === 1 ? '' : 's');
      }
      if (run.layers.matrixRepairs) {
        text += ' · ' + run.layers.matrixRepairs + ' leftover transform'
          + (run.layers.matrixRepairs === 1 ? '' : 's') + ' popped back off the client\'s matrix stack';
      }
      /* the body renderer's own parts: cubes per part, and whether each is visible.
       * Zero cubes last row is the read's fault, "not visible" is the renderer's,
       * and both look like a mod that decided to draw nothing. */
      var parts = run.layers.parts;
      if (parts && parts.length) {
        var counts = parts.map(function (p) { return p.cubes < 0 ? '?' : String(p.cubes); });
        var hidden = parts.filter(function (p) { return !p.visible; }).length;
        text += ' · what it was handed: ' + parts.length + ' part' + (parts.length === 1 ? '' : 's')
          + ' with ' + counts.join('/') + ' cubes'
          + (hidden ? ' (' + hidden + ' of them marked not visible)' : '');
      }
      add('Layers', text);
    }

    /* what the jar's own texture reads back as once uploaded: a texture of zeroes
     * draws nothing and looks exactly like a mod that never ran */
    if (run.textureCheck) add('Texture', run.textureCheck);
    if (run.bindingCheck) {
      add('Texture state', run.bindingCheck.misses + ' upload' + (run.bindingCheck.misses === 1 ? '' : 's')
        + ' left the client believing a different texture was bound than the GPU held'
        + (run.bindingCheck.last ? ' (last: uploaded ' + run.bindingCheck.last.asset
          + ' to ' + run.bindingCheck.last.wanted + ', client said ' + run.bindingCheck.last.cached + ')' : ''));
    }

    /* What a mod's texture read actually read. A layer renderer asking the GPU for
     * the skin and getting a bigger atlas instead builds 3D layers out of the wrong
     * picture — visible on screen as the wrong image, and invisible everywhere else
     * without this line. */
    if (run.gl && typeof run.gl.textureReads === 'function') {
      var reads = run.gl.textureReads();
      if (reads && reads.last) {
        var sample = reads.last.sample || [];
        add('Texture read', reads.count + ' read' + (reads.count === 1 ? '' : 's')
          + ' · last: texture ' + reads.last.id + ', ' + reads.last.width + 'x' + reads.last.height
          + ', first pixel #' + sample.map(function (v) {
            return ('0' + Number(v || 0).toString(16)).slice(-2);
          }).join(''));
        /* A 3D layer mod extrudes the six overlay regions of a skin. The picture it
         * read, and what is in each of those regions, says whether the geometry it
         * built is everything the picture had or a port losing the rest. */
        var picture = describeSkinRead(reads.last);
        if (picture) rows.push({ key: 'Skin it read', node: picture });
      }
    }

    /* The draw stream: how much geometry the client submits, and through which GL.
     * This is the seam any port-side renderer would have to take over, so the
     * numbers are the answer to "is there anything to intercept". */
    if (run.drawCapture && run.drawCapture.hooked) {
      var capture = run.drawCapture;
      var draws = capture.draws
        ? capture.draws + ' draws, ' + capture.vertices + ' vertices, modes '
          + Object.keys(capture.modes).join('/')
        : 'waiting for the first frame';
      add('Draws', (capture.gl ? capture.gl + ' · ' : '') + draws
        + (capture.error ? ' · ' + capture.error : ''));
    }

    /* The sky is a feature with four states that look alike from the outside: no
     * pack ships one, the pack ships one and nothing is drawn yet, it draws, or a
     * client call suspended and it turned itself off. Say which, with the first
     * reason, because "the sky is still blue" is not a bug report. */
    if (run.sky) {
      var state = run.skyState;
      var line = run.sky.summary();
      if (state && state.hooked) {
        if (state.layersDrawn) {
          line += ' — ' + state.layersDrawn + ' layer draw' + (state.layersDrawn === 1 ? '' : 's')
            + ' over ' + state.asked + ' draw call' + (state.asked === 1 ? '' : 's')
            + ', ' + (state.skippedVanilla || 0) + ' of the client\'s own skies replaced'
            + (state.heldVanilla ? ', ' + state.heldVanilla + ' held until the picture was ready' : '')
            + (state.stopped ? ', ' + state.stopped + ' layer(s) stopped part way' : '')
            + (state.suspends ? ', ' + state.suspends + ' draw(s) ran past the client\'s frame budget' : '');
        } else if (state.error) {
          line += ' — stopped: ' + state.error;
        } else if (state.missing) {
          line += ' — texture missing: ' + state.missing;
        } else if (state.pending) {
          line += ' — texture still decoding';
        } else if (state.waiting && line.indexOf(state.waiting) < 0) {
          line += ' — ' + state.waiting;
        } else if (!state.asked) {
          /* the hook runs and nothing asks it to draw: there is no layer to draw, so
           * what is installed and what got called is the only useful thing to say.
           * Saying "has not run yet" next to a call count read like a contradiction —
           * it *had* run 186 times, and the reason it drew nothing was upstream. */
          /* which bindings exist and which one the client actually calls: three
           * names reach one method in this build, and a wrapper on the wrong one
           * reports "wrapped" and never runs */
          var hits = state.hits || {};
          var called = Object.keys(hits).filter(function (k) { return hits[k]; })
            .map(function (k) { return k + ' ' + hits[k]; });
          line += ' — the hook ran but never asked for a layer: installed on '
            + ((state.installed || []).join(', ') || 'nothing')
            + ', called ' + (called.join(', ') || 'none')
            + ' · ' + (state.passes || 0) + ' frame pass' + ((state.passes || 0) === 1 ? '' : 'es')
            + ', ' + (state.builders || 0) + ' display-list call' + ((state.builders || 0) === 1 ? '' : 's')
            + (state.lastPass === undefined ? '' : ', last pass ' + state.lastPass)
            + (state.lastShape ? ', last arguments ' + state.lastShape : '');
        } else {
          /* it ran, and every layer was filtered out or faded: say which, because a
           * pack whose hours do not cover this one is not a broken sky */
          var why = [];
          if (state.filteredCount) why.push(state.filteredCount + ' out of their window or weather');
          if (state.faded) why.push(state.faded + ' faded out');
          if (state.undrawable) why.push(state.undrawable + ' undrawable');
          if (state.blendSkipped) why.push(state.blendSkipped + ' with a blend mode this port cannot do');
          if (state.stopped) why.push(state.stopped + ' stopped part way by a client call that suspended');
          line += ' — nothing to draw this frame (' + (why.join(', ') || 'no layers') + ')';
        }
      } else {
        line += ' — not drawn: no RenderGlobal.renderSky in this build';
      }
      /* The picture the sky is made of, verified in its own right: the Texture row
       * shows whichever texture uploaded last, which is usually a mod's. */
      if (state && run.skyTextureCheck) line += ' — its picture: ' + run.skyTextureCheck;
      /* Did the draw reach the screen? The pixel at the top of the frame, before and
       * after the first layer draw with a picture in it. */
      if (state && state.lastProbe) {
        var probe = state.lastProbe;
        line += probe.before === probe.after
          ? ' — the draw changed nothing in the sky (still ' + probe.before
            + ' before and after), so the layer is not reaching the screen'
          : ' — the draw reached the screen (' + probe.before + ' became ' + probe.after
            + '), so something drawn after it is covering it';
      }
      if (run.cloudHook && run.cloudHook.skipped) {
        line += ' — the client\'s clouds are not drawn (' + run.cloudHook.skipped + ' cloud passes skipped)'
          + ', because the pack\'s cloud picture is empty';
      }
      if (state && state.clockWhy && line.indexOf('clock') < 0) {
        /* the pack's fade times are only a schedule if there is a clock to read
         * them against; without one the layers are drawn at every hour, and that
         * is worth saying rather than leaving to look like the pack's fault */
        line += ' — no world clock (' + state.clockWhy + '), so the pack\'s times of day do not apply';
      }
      add('Sky', line);
      /* A mod handler that threw inside a client frame: absorbed so the frame lives,
       * but this is where it is still visible without opening the console. */
      if (run.busFailures) {
        var names = Object.keys(run.busFailures);
        if (names.length) {
          add('Mods', names.map(function (k) { return k + ' threw ' + run.busFailures[k] + '×'; }).join(', ')
            + (run.busLastFailure ? ' — ' + (run.busLastFailure.error && run.busLastFailure.error.message || run.busLastFailure.error) : '')
            + ' (the frame carries on)');
        }
      }
      if (run.packSource) {
        add('Packs', run.packSource.source + ' · ' + run.packSource.state + ' · '
          + ((run.packSource.folders || []).join(', ') || 'no mounted folder packs'));
      }
      /* The frame, in the client's own numbers and in ours: a single FPS figure
       * cannot say whether the frame is the client's or ours, and that has been the
       * whole argument. client is the game's debugFPS; ours is the milliseconds
       * inside ForgeJS's own handlers. */
      if (run.frameStats) {
        var frame = run.frameStats();
        if (frame.samples) {
          var line2 = Math.round(frame.fps) + ' fps by frame interval ('
            + frame.ms.toFixed(1) + ' ms, worst ' + frame.worst.toFixed(0) + ' ms)'
            + (frame.client === null
              ? (frame.counterIdle ? ', the client\'s counter is idle (no F3 yet)'
                : ', the client\'s counter is not readable')
              : ', the client says ' + frame.client)
            + '; our handlers ' + frame.ourMs.toFixed(2) + ' ms'
            + (typeof frame.busyMs === 'number' ? '; JS busy ' + frame.busyMs.toFixed(1) + ' ms' : '')
            + (typeof frame.presentMs === 'number' ? '; present ' + frame.presentMs.toFixed(1) + ' ms' : '')
            + (frame.presentPath ? '; ' + frame.presentPath : '')
            + (frame.hiddenPathBlocked ? '; hidden-frame sleep disabled' : '')
            + (typeof frame.sleepAskedMs === 'number'
              ? '; pacer asks ' + frame.sleepAskedMs.toFixed(1) + ' ms, lands '
                + (typeof frame.sleepLateMs === 'number' ? (+frame.sleepLateMs).toFixed(1) : '?')
                + ' ms late (max ask ' + frame.sleepMaxMs.toFixed(0) + ')'
              : '')
            + (frame.renderScale ? '; render scale ' + frame.renderScale : '')
            + (frame.heap === null ? '' : '; heap ' + frame.heap + ' MB');
          add('Frame', line2);
        }
      }
      if (run.gpu && run.gpu.renderer) {
        add('GPU', run.gpu.renderer + (run.gpu.software
          ? '  — software rasteriser, nothing runs on the card' : ''));
      } else if (run.gpu && run.gpu.error) {
        add('GPU', run.gpu.error);
      }
      /* the client's own functions, by name, for the frames that took too long */
      if (run.longFrameList && run.longFrameList.length) {
        add('Long frames', run.longFrameList.slice(0, 3).map(function (item) {
          return item.name + ' ' + item.worst + ' ms × ' + item.count;
        }).join(', ') + ' (' + run.longFrameWatching + ')');
      }
      if (run.packSource && run.packSource.problems && run.packSource.problems.length) {
        add('Packs', run.packSource.problems.slice(0, 2).join(' · '));
      }
    }

    /* the tooltip is a second seam with its own answer: a loader that draws the
     * HUD and not the tooltip should say which of the two it got */
    if (run.tooltips) {
      add('Tooltip', run.tooltips + ' tooltip' + (run.tooltips === 1 ? '' : 's') + ' drawn by the mod');
    } else if (run.tooltipError) {
      add('Tooltip', 'stopped: ' + String(run.tooltipError).replace(/^runtime: /, ''));
    } else if (run.tooltipHook && !/wrapped/.test(String(run.tooltipHook))) {
      add('Tooltip', run.tooltipHook);
    }
    return rows;
  }

  function detailFor(mod) {
    var box = el('div', 'fj-detail');
    if (!mod) {
      box.appendChild(el('div', 'fj-empty',
        'No mods in this instance.\n\nDrop .jar files onto the launcher and they will be listed here —'
        + ' read from mcmod.info, the same metadata Forge shows.'));
      return box;
    }
    var head = el('div', 'fj-head');
    if (mod.logo) {
      var img = doc.createElement('img');
      img.src = mod.logo;
      img.alt = '';
      head.appendChild(img);
    } else {
      /* plenty of mods ship no logoFile at all — mcmod.info keeps the key and
       * leaves it empty — and Forge shows a bare gap for them. A monogram says
       * "this mod has no logo" instead of looking like a broken image. */
      var name = String(mod.name || mod.id || mod.jar || '?').replace(/\.jar$/i, '');
      var initials = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 2)
        .map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || '?';
      head.appendChild(el('div', 'fj-logo-ph', initials));
    }
    head.appendChild(el('div', 'fj-name', mod.name || mod.id || mod.jar || 'unknown'));
    box.appendChild(head);

    var lines = [
      ['Version: ', mod.version],
      ['Mod Id: ', mod.id],
      ['Minecraft: ', mod.mcversion],
      ['Credits: ', mod.credits],
      ['Authors: ', (mod.authors && mod.authors.length) ? mod.authors.join(', ') : null],
      ['File: ', mod.jar],
      ['Resources: ', describeResources(mod)]
    ];
    for (var i = 0; i < lines.length; i++) {
      if (!lines[i][1]) continue;
      var line = el('div', 'fj-line');
      line.appendChild(el('span', 'fj-k', lines[i][0]));
      line.appendChild(el('span', null, lines[i][1]));
      box.appendChild(line);
    }
    box.appendChild(el('div', 'fj-desc', mod.description || 'This mod ships no description in mcmod.info.'));

    var rows = describeRun(mod);
    if (rows) {
      for (var r = 0; r < rows.length; r++) {
        var status = el('div', 'fj-run');
        status.appendChild(el('span', 'fj-k', rows[r].key + ': '));
        /* a row can be a picture rather than a sentence: which way up a skin comes
         * back is something the picture says better than any number */
        status.appendChild(rows[r].node || el('span', null, rows[r].text));
        box.appendChild(status);
      }
    }
    return box;
  }

  function select(index) {
    if (!ui.rows.length) return;
    ui.selected = Math.max(0, Math.min(ui.rows.length - 1, index));
    ui.rows.forEach(function (row, i) {
      row.classList.toggle('sel', i === ui.selected);
    });
    if (ui.box && ui.box.body) {
      if (ui.detail) ui.box.body.removeChild(ui.detail);
      ui.detail = detailFor(MODS[ui.selected]);
      ui.box.body.appendChild(ui.detail);
      ui.detail.scrollTop = 0;
    }
    if (ui.rows[ui.selected] && ui.rows[ui.selected].scrollIntoView) {
      try { ui.rows[ui.selected].scrollIntoView({ block: 'nearest' }); } catch (e) { /* older DOM */ }
    }
  }

  function onKey(e) {
    if (!ui.back) return;
    var k = e.key || '';
    if (k === 'Escape' || k === 'Enter') {
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      api.closeMods();
      return;
    }
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'PageDown' || k === 'PageUp') {
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      var step = (k === 'PageDown') ? 5 : (k === 'PageUp') ? -5 : 1;
      select(ui.selected + (k === 'ArrowUp' || k === 'PageUp' ? -step : step));
      return;
    }
    /* everything else must not reach the game while a menu is open */
    if (e.stopPropagation) e.stopPropagation();
  }

  /* ---------- fullscreen ----------
   * The client asks the browser for fullscreen on its *canvas*, and only that
   * element's subtree is drawn while fullscreen is on — a panel in <body> is
   * simply not there. So opening the menu leaves fullscreen (the game shows its
   * window for a moment), and closing it goes back: the click that closes the
   * menu is a user gesture, which is exactly what a fullscreen request needs.
   * Nothing else about the game's display is touched. */
  function fullscreenElement() {
    if (!doc) return null;
    return doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || null;
  }

  function leaveFullscreenForPanel() {
    var fs = fullscreenElement();
    if (!fs) return null;
    var exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen;
    if (!exit) return null;
    try {
      exit.call(doc);
      state.returnTo = fs;
      return fs;
    } catch (e) {
      state.returnTo = null;
      return null;
    }
  }

  function closeFullscreenForPanel() {
    var target = state.returnTo;
    state.returnTo = null;
    if (!target) return false;
    var request = target.requestFullscreen || target.webkitRequestFullscreen || target.mozRequestFullScreen;
    if (!request) return false;
    try { request.call(target); return true; } catch (e) { return false; }
  }

  /* ================== the client menu ==================
   *
   * Right Shift, anywhere in the game, opens this: a window in the client's own stock — its
   * font, black borders, an inset bevel, yellow for what is selected — with the mods on one tab
   * and the client's own switches on another.
   *
   * It is DOM for the reason the menu above is DOM: drawing inside the client means calling
   * resumable TeaVM methods, and a DOM panel cannot corrupt the scheduler, scrolls for free,
   * and can show a jar's logo.
   *
   * The tweaks are the client's behaviour, not decoration: each one is a switch over something
   * the client actually does, with the sentence that explains what it does to the game.
   */

  /* What a mod is, guessed from its own metadata and never from its name: a loader that
   * knows one mod by name is a loader that breaks when that mod is not there. The words are
   * the ones mcmod.info descriptions are written in, and 'Other' catches the rest. */
  var POT_CATEGORIES = [
    { id: 'hud', name: 'HUD', test: /\bhud\b|overlay|status|stat bar|tooltip|potion|effect|keystroke|dot crosshair/i },
    { id: 'visuals', name: 'Visuals', test: /skin layer|shader|zoom|brightness|particle|rain|sky|texture|shade|lighting|cape|animation/i },
    { id: 'utility', name: 'Utility', test: /\bedit\b|\bworld\b|\bbuild\b|schematic|selection|\bauto|macro|fish|vein|recipe|waypoint|chat|command|screenshot/i },
    { id: 'perf', name: 'Performance', test: /boost|optimis|performance|memory|garbage|\bfps\b/i },
    { id: 'qol', name: 'Quality of Life', test: /sprint|toggle|respawn|music|sound|volume|reconnect|\bkey\b/i }
  ];

  function categoryOf(mod) {
    var hay = [mod.id, mod.name, mod.description].join(' ');
    for (var i = 0; i < POT_CATEGORIES.length; i++) {
      if (POT_CATEGORIES[i].test.test(hay)) return POT_CATEGORIES[i];
    }
    return { id: 'other', name: 'Other' };
  }

  function monogram(mod) {
    var name = String(mod.name || mod.id || mod.jar || '?').replace(/\.jar$/i, '');
    return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 2)
      .map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || '?';
  }

  /* ---------- the client's switches ----------
   *
   * A tweak is a name, the sentence that says what it does to the game, and a getter/setter pair
   * over something the client really does. Nothing here is a fresh feature hiding behind a
   * switch: each one changes behaviour that already exists.
   */
  var tweakState = { customSky: true, connectedTextures: true };
  try {
    var savedTweaks = global.localStorage && global.localStorage.getItem('potato.tweaks');
    if (savedTweaks) {
      var parsedTweaks = JSON.parse(savedTweaks);
      if (typeof parsedTweaks.customSky === 'boolean') tweakState.customSky = parsedTweaks.customSky;
      if (typeof parsedTweaks.connectedTextures === 'boolean') tweakState.connectedTextures = parsedTweaks.connectedTextures;
    }
  } catch (e) { /* a blocked localStorage is a forgotten preference, not a broken menu */ }
  /* the two switches as URL words, for the case this exists for: a launch that dies
   * before the menu can be reached has no way to turn a feature off and try again.
   * ?ctm=0 and ?sky=0 do it from the address bar, in one launch. */
  try {
    var params = new URLSearchParams((global.location && global.location.search) || '');
    if (params.get('ctm') === '0') tweakState.connectedTextures = false;
    if (params.get('sky') === '0') tweakState.customSky = false;
  } catch (e2) { /* an old browser: the menu still has both switches */ }
  global.__potatoTweakState = tweakState;
  global.__potatoCustomSky = tweakState.customSky;
  global.__potatoCtm = tweakState.connectedTextures;

  function saveTweaks() {
    try {
      if (global.localStorage) global.localStorage.setItem('potato.tweaks', JSON.stringify(tweakState));
    } catch (e) { /* private mode: the choice holds for this session */ }
  }

  function skyObject() {
    var run = global.__forgejsRun || null;
    return (run && run.sky && typeof run.sky.setEnabled === 'function') ? run.sky : null;
  }

  var TWEAKS = [
    {
      id: 'connectedTextures',
      name: 'potato Connected Textures',
      blurb: 'Glass that joins up, straight from the pack',
      desc: 'Reads the connected-texture rules a resource pack ships (mcpatcher/ctm and'
        + ' optifine/ctm): which pictures belong to a block, and which of its eight neighbours have'
        + ' to match for each one. A pack with 47 pictures for glass gives glass that joins up'
        + ' instead of a grid of squares. Off leaves every block with the single texture its pack'
        + ' gives it.',
      get: function () { return tweakState.connectedTextures !== false; },
      status: function () {
        var run = global.__forgejsRun || null;
        if (!run || typeof run.ctmStatus !== 'function') return 'the client is still starting';
        return run.ctmStatus();
      },
      set: function (value) {
        tweakState.connectedTextures = !!value;
        global.__potatoCtm = !!value;
        var run = global.__forgejsRun || null;
        if (run && run.ctm) run.ctm.enabled = !!value;
        /* the seam installs itself when the client is up; a switch turned on after
         * that has to ask for it, or the feature is on with no wrapper to draw it */
        var seam = global.forgejsClient || null;
        if (value && seam && typeof seam.ctmInstall === 'function') {
          try { seam.ctmInstall(); } catch (e) { /* the next launch installs it */ }
        }
        /* turning it back on after the pictures were dropped has to name them again */
        if (value && run && typeof run.ctmScan === 'function' && (!run.ctm || run.ctm.atlas !== 'live')) {
          run.ctmScan();
        }
        /* the switch changes what the renderer is allowed to do, not the atlas: the pictures are
         * stitched once, and turning this off only stops them being used */
        saveTweaks();
        return tweakState.connectedTextures;
      }
    },
    {
      id: 'customSky',
      name: 'potato Custom Skies',
      blurb: 'OptiFine-style custom skies',
      desc: 'A recreation of OptiFine\u2019s custom sky implementation: a resource pack ships'
        + ' mcpatcher/sky pictures for the world, and for the hours it has a picture for, the'
        + ' client\u2019s own sky, sun, moon and stars are skipped and the picture is drawn in their'
        + ' place. Off puts the vanilla sky back exactly as the client draws it.',
      get: function () { return tweakState.customSky !== false; },
      set: function (value) {
        tweakState.customSky = !!value;
        global.__potatoCustomSky = !!value;
        var sky = skyObject();
        if (sky) {
          try { sky.setEnabled(!!value); } catch (e) { /* a sky that refuses stays as it was */ }
        }
        saveTweaks();
        return tweakState.customSky;
      }
    },
    {
      id: 'godrays',
      name: 'potato Godrays',
      blurb: 'Sunlight streaming around whatever is in the way',
      desc: 'Light shafts from the sun\u2019s real position in the sky: each shaft samples the'
        + ' rendered frame itself, so mountains, trees and your own hand cut the light the same'
        + ' way they already cut the sky \u2014 bright sky pours around whatever stands between'
        + ' you and the sun. Only while the sun is up and in front of you, and flipping it lands'
        + ' right away, even mid-game.',
      /* The same key the launcher's In-game row writes and the client polls every ~30
       * frames (tools/forgejs/page/epilogue.js) — both switches are one switch. */
      get: function () {
        try { return global.localStorage.getItem('godrays') === '1'; } catch (e) { return false; }
      },
      set: function (value) {
        try {
          if (value) global.localStorage.setItem('godrays', '1');
          else global.localStorage.removeItem('godrays');
        } catch (e) { /* private mode: the choice holds for this session */ }
        var seam = global.forgejsClient || null;
        if (seam && seam.godrays && typeof seam.godrays.poll === 'function') {
          try { seam.godrays.poll(); } catch (e) { /* the next frame polls anyway */ }
        }
        var on = false;
        try { on = global.localStorage.getItem('godrays') === '1'; } catch (e) {}
        return on;
      },
      status: function () {
        var seam = global.forgejsClient || null;
        if (!seam || !seam.godrays || typeof seam.godrays.status !== 'function') {
          return 'the client is still starting';
        }
        return seam.godrays.status();
      }
    }
  ];

  var overlay = {
    back: null, tab: 'mods', filter: '', category: 'all', selected: 0, keys: null, search: null, body: null
  };

  function modsByCategory() {
    return MODS.map(function (mod) {
      return { mod: mod, category: categoryOf(mod) };
    });
  }

  function potInfo(mod, category) {
    var box = el('div', 'pot-info');
    if (!mod) {
      box.appendChild(el('div', 'pot-empty', 'No mod in this instance.'));
      return box;
    }
    box.appendChild(el('h3', null, mod.name || mod.id || mod.jar || 'unknown'));
    box.appendChild(el('div', 'pot-meta',
      (mod.version || 'no version') + '  \u00b7  ' + category.name
      + (mod.mcversion ? '  \u00b7  MC ' + mod.mcversion : '')));
    box.appendChild(el('div', 'pot-desc', mod.description || 'This mod ships no description in mcmod.info.'));
    var rows = [
      ['Mod Id', mod.id],
      ['Authors', (mod.authors && mod.authors.length) ? mod.authors.join(', ') : null],
      ['Credits', mod.credits],
      ['File', mod.jar]
    ];
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i][1]) continue;
      var line = el('div', 'pot-kv');
      line.appendChild(el('b', null, rows[i][0] + ': '));
      line.appendChild(el('span', null, rows[i][1]));
      box.appendChild(line);
    }
    return box;
  }

  function renderMods(content) {
    var pairs = modsByCategory();
    var query = (overlay.filter || '').toLowerCase();
    var categories = [{ id: 'all', name: 'All ' + pairs.length }];
    pairs.forEach(function (pair) {
      if (!categories.some(function (c) { return c.id === pair.category.id; })) {
        categories.push({ id: pair.category.id, name: pair.category.name });
      }
    });

    var chips = el('div', 'pot-chips');
    categories.forEach(function (c) {
      var chip = el('div', 'pot-chip' + (overlay.category === c.id ? ' sel' : ''), c.name);
      chip.addEventListener('click', function () {
        overlay.category = c.id;
        overlay.selected = 0;
        paint();
      });
      chips.appendChild(chip);
    });
    content.appendChild(chips);

    var shown = pairs.filter(function (pair) {
      if (overlay.category !== 'all' && pair.category.id !== overlay.category) return false;
      if (!query) return true;
      return ((pair.mod.name || '') + ' ' + (pair.mod.id || '') + ' ' + (pair.mod.description || ''))
        .toLowerCase().indexOf(query) >= 0;
    });

    var split = el('div', 'pot-split');
    var grid = el('div', 'pot-grid');
    if (!shown.length) {
      grid.appendChild(el('div', 'pot-empty', pairs.length
        ? 'Nothing matches that filter.'
        : 'No mods in this instance yet. Drop .jar files onto the launcher and they are read from'
          + ' mcmod.info, then listed here.'));
    }
    shown.forEach(function (pair, i) {
      var mod = pair.mod;
      var card = el('div', 'pot-card' + (i === overlay.selected ? ' sel' : ''));
      var art = el('div', 'pot-art');
      if (mod.logo) {
        var img = doc.createElement('img');
        img.src = mod.logo;
        img.alt = '';
        art.appendChild(img);
      } else {
        art.appendChild(el('div', 'pot-mono', monogram(mod)));
      }
      card.appendChild(art);
      card.appendChild(el('div', 'pot-card-name', mod.name || mod.id || mod.jar || 'unknown'));
      card.appendChild(el('div', 'pot-card-cat', pair.category.name));
      card.addEventListener('click', function () {
        overlay.selected = i;
        paint();
      });
      grid.appendChild(card);
    });
    split.appendChild(grid);
    var pick = shown[overlay.selected] || shown[0] || null;
    split.appendChild(potInfo(pick ? pick.mod : null, pick ? pick.category : { name: 'Other' }));
    content.appendChild(split);
  }

  function renderTweaks(content) {
    var wrap = el('div', 'pot-tweaks');
    var live = [];
    TWEAKS.forEach(function (tweak) {
      var row = el('div', 'pot-tw');
      var left = el('div', 'pot-tw-left');
      left.appendChild(el('div', 'pot-tw-name', tweak.name));
      left.appendChild(el('div', 'pot-tw-blurb', tweak.blurb));
      left.appendChild(el('div', 'pot-tw-desc', tweak.desc));
      if (typeof tweak.status === 'function') {
        var line = el('div', 'pot-tw-status', String(tweak.status()));
        left.appendChild(line);
        live.push({ line: line, status: tweak.status });
      }
      if (tweak.id === 'connectedTextures') {
        var saveReport = el('button', 'pot-tw-report', 'Download full CTM report');
        saveReport.type = 'button';
        saveReport.addEventListener('click', function () {
          var run = global.__forgejsRun;
          if (!run || typeof run.ctmDiagnostics !== 'function') {
            saveReport.textContent = 'Report not ready — try again';
            return;
          }
          try {
            var blob = new Blob([JSON.stringify(run.ctmDiagnostics(), null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var link = el('a');
            link.href = url;
            link.download = 'forgejs-ctm-report.json';
            left.appendChild(link);
            try { link.click(); } finally {
              link.remove();
              setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
            }
            saveReport.textContent = 'Download full CTM report';
          } catch (e) {
            saveReport.textContent = 'Report failed: ' + String(e && e.message || e);
          }
        });
        left.appendChild(saveReport);
      }
      row.appendChild(left);
      var on = !!tweak.get();
      var sw = el('div', 'pot-sw' + (on ? ' on' : ''));
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', on ? 'true' : 'false');
      sw.appendChild(el('div', 'pot-knob'));
      sw.addEventListener('click', function () {
        var value = !tweak.get();
        tweak.set(value);
        sw.classList.toggle('on', value);
        sw.setAttribute('aria-checked', value ? 'true' : 'false');
        text(tweak.name + ': ' + (value ? 'on' : 'off'));
      });
      row.appendChild(sw);
      wrap.appendChild(row);
    });
    content.appendChild(wrap);
    /* a switch that reports what it is doing has to keep saying it while the tab is open, without
     * repainting the panel under the player's cursor */
    if (live.length) {
      var tick = setInterval(function () {
        if (!overlay.back || overlay.tab !== 'tweaks' || !overlay.body.contains(wrap)) {
          clearInterval(tick);
          return;
        }
        live.forEach(function (one) {
          var text = String(one.status());
          if (one.line.textContent !== text) one.line.textContent = text;
        });
      }, 500);
    }
  }

  /* Friends uses the same panel, font and close behavior as the other tabs. */
  var friendData = null, friendRequest = null, lastFriendBeat = 0, lastPresenceWrite = 0, lastFriendEndpoint = null, lastFriendCode = null;
  function friendsBridge() {
    try { return global.opener && !global.opener.closed && global.opener.PotatoForgeFriends; }
    catch (e) { return null; }
  }
  var friendChannel = null;
  function friendEndpoint(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 240 || /[\s?#@\\%]/.test(raw)) return null;
    try {
      var url = new URL(raw.indexOf('://') < 0 ? 'wss://' + raw : raw);
      var host = url.hostname;
      // Share only public DNS names, no LAN names, IP literals or credential-bearing endpoints.
      if (url.protocol !== 'wss:' || url.username || url.password || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)
          || /\.(localhost|local|internal|lan|home|test|invalid|onion)$/i.test(host)) return null;
      return url.href.length <= 256 ? url.href : null;
    } catch (e) { return null; }
  }
  function shareFriendServer(value) {
    var key = 'potato.forgejs.shareFriendServer';
    try {
      if (typeof value === 'boolean') global.localStorage.setItem(key, value ? '1' : '0');
      return global.localStorage.getItem(key) === '1';
    } catch (e) { return false; }
  }
  var friendShareStatus = '';
  function updateFriends(force) {
    if (friendRequest) return friendRequest;
    var bridge = friendsBridge(), client = global.forgejsClient;
    var sharing = shareFriendServer();
    var target = gameInviteTarget(false);
    var address = target && target.endpoint;
    var endpoint = sharing && address || null;
    var code = endpoint && target.code || null;
    var now = Date.now();
    if (!force && now - lastFriendBeat < 6000 && endpoint === lastFriendEndpoint && code === lastFriendCode) return Promise.resolve(friendData);
    var heartbeat = now - lastPresenceWrite >= 24000 || endpoint !== lastFriendEndpoint || code !== lastFriendCode;
    lastFriendBeat = now;
    lastFriendEndpoint = endpoint;
    lastFriendCode = code;
    friendRequest = Promise.resolve().then(function () {
      if (!bridge) return { guest: true };
      if (!friendChannel) friendChannel = bridge.open();
      return friendChannel ? friendChannel.read(heartbeat, endpoint, code) : { guest: true };
    }).catch(function () { return { unavailable: true }; }).then(function (data) {
      friendRequest = null;
      var next = data || { unavailable: true };
      if (heartbeat && next.ready) lastPresenceWrite = now;
      var changed = JSON.stringify(friendData) !== JSON.stringify(next);
      friendData = next;
      friendShareStatus = !sharing ? '' : !next.ready ? 'Server sharing could not sync.'
        : endpoint ? code ? 'Your LAN world is shared with friends.' : 'Your public server is shared with friends.'
        : address ? 'This server address can’t be shared.' : 'No shareable multiplayer connection is active.';
      updateInviteToast(next.invites);
      if (overlay.back && (overlay.tab === 'friends' || overlay.tab === 'invite')) {
        if (changed) paint();
        var shareStatus = overlay.body && overlay.body.querySelector('.pot-friend-share-status');
        if (shareStatus) shareStatus.textContent = friendShareStatus;
      }
      return friendData;
    });
    return friendRequest;
  }
  function inviteCode(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(value) ? value : null;
  }
  function gameInviteTarget(explicit) {
    var client = global.forgejsClient;
    try {
      var lan = client && client.friendLAN && client.friendLAN();
      if (lan && (explicit || !lan.hidden)) {
        var relay = friendEndpoint(lan.endpoint), code = inviteCode(lan.code);
        if (relay && code) return { endpoint: relay, code: code };
      }
      var server = client && client.friendServer && friendEndpoint(client.friendServer());
      return server ? { endpoint: server, code: null } : null;
    } catch (e) { return null; }
  }
  function friendFace(entry, marker) {
    var face = el('span', 'pot-friend-face');
    var image = doc.createElement('img');
    image.alt = '';
    image.src = typeof entry.avatar === 'string' && entry.avatar.length <= 2048 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(entry.avatar)
      ? entry.avatar : (cfg.assetBase || '').replace(/fonts\/$/, '') + 'pfp-placeholder.png?v=3';
    face.appendChild(image);
    if (marker) {
      var square = el('span', 'pot-friend-marker' + (entry.online === true ? ' online' : ''));
      square.setAttribute('aria-hidden', 'true');
      face.appendChild(square);
    }
    return face;
  }
  function renderWhitelist(body) {
    var client = global.forgejsClient;
    body.appendChild(el('div', 'fj-title', 'LAN Whitelist'));
    if (!client || !client.readLANWhitelist || !client.writeLANWhitelist) {
      body.appendChild(el('p', 'fj-v', 'LAN whitelist is not available in this client.'));
      return;
    }
    var config = client.readLANWhitelist();
    var form = el('form', 'pot-whitelist');
    var enabled = doc.createElement('input');
    enabled.type = 'checkbox';
    enabled.checked = config.enabled;
    var toggle = el('label', 'pot-friend-share');
    toggle.appendChild(enabled);
    toggle.appendChild(doc.createTextNode(' Enable whitelist'));
    form.appendChild(toggle);
    var label = el('label', 'fj-v', 'Minecraft usernames (one per line or separated by commas)');
    label.htmlFor = 'forge-lan-whitelist';
    form.appendChild(label);
    var input = doc.createElement('textarea');
    input.id = label.htmlFor;
    input.rows = 6;
    input.maxLength = 4096;
    input.spellcheck = false;
    input.value = config.names.join('\n');
    form.appendChild(input);
    form.appendChild(el('div', 'fj-v', 'Applies the next time you start sharing. An enabled empty list blocks all guests.'));
    var status = el('p', 'fj-v');
    status.setAttribute('role', 'status');
    form.appendChild(status);
    var done = el('button', 'fj-done', 'Save');
    done.type = 'submit';
    form.appendChild(done);
    body.appendChild(form);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var names = [], seen = new Set();
      for (var name of input.value.split(/[\s,]+/).filter(Boolean)) {
        if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) {
          status.textContent = 'Use valid Minecraft usernames (1–16 letters, numbers, or underscores).';
          return;
        }
        if (!seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); names.push(name); }
      }
      if (names.length > 128) { status.textContent = 'The whitelist supports up to 128 names.'; return; }
      if (!client.writeLANWhitelist(enabled.checked, names)) { status.textContent = 'Could not save the LAN whitelist.'; return; }
      api.closeOverlay();
    });
  }
  function renderInvite(body) {
    body.appendChild(el('div', 'fj-title', 'Invite Friends'));
    var target = gameInviteTarget(true);
    if (!target || !friendData || !friendData.ready) {
      body.appendChild(el('p', 'fj-v', !friendData || !friendData.ready
        ? 'Sign in and set up Friends in the launcher.' : 'Join a public server or start sharing your LAN world first.'));
      return;
    }
    var status = el('p', 'fj-v', 'Choose a friend to invite.');
    status.setAttribute('role', 'status');
    body.appendChild(status);
    friendData.friends.forEach(function (entry) {
      var row = el('div', 'pot-friend-row');
      row.appendChild(friendFace(entry, true));
      row.appendChild(el('span', 'pot-friend-name', entry.handle));
      var send = el('button', 'fj-done pot-friend-join', 'Invite');
      send.type = 'button';
      send.setAttribute('aria-label', 'Invite ' + entry.handle);
      send.addEventListener('click', function () {
        var current = gameInviteTarget(true);
        if (!current || !friendChannel || !friendChannel.invite) {
          status.textContent = 'Invites are unavailable.';
          return;
        }
        send.disabled = true;
        Promise.resolve(friendChannel.invite('send', entry.handle, current.endpoint, current.code)).then(function (result) {
          status.textContent = result && result.sent ? 'Invite sent to ' + entry.handle + '.' : 'Could not send invite (it may already be pending).';
        }).catch(function () { status.textContent = 'Could not send invite.'; }).finally(function () { send.disabled = false; });
      });
      row.appendChild(send);
      body.appendChild(row);
    });
  }
  var inviteToast = null, toastId = null, ignoredInvite = null;
  function updateInviteToast(entries) {
    var invite = Array.isArray(entries) && entries.find(function (item) { return item.id && item.id !== ignoredInvite; });
    if (inviteToast && (!invite || invite.id !== toastId)) {
      inviteToast.remove(); inviteToast = null;
    }
    if (!invite || inviteToast || !doc.body) return;
    css();
    toastId = invite.id;
    var toast = inviteToast = el('aside', 'pot-invite-toast');
    toast.setAttribute('aria-label', 'Game invite');
    var message = el('div', 'fj-n', invite.handle + ' invited you to join them!');
    message.setAttribute('role', 'status');
    var heading = el('div', 'pot-invite-heading');
    var sender = friendData && Array.isArray(friendData.friends) && friendData.friends.find(function (entry) { return entry.handle === invite.handle; });
    heading.appendChild(friendFace(sender || {}, false));
    heading.appendChild(message);
    toast.appendChild(heading);
    function respond(action) {
      var client = global.forgejsClient;
      if (action === 'accept' && (!client || !client.canJoinFriend())) {
        message.textContent = 'Return to the title screen to accept this invite.';
        return;
      }
      if (!friendChannel || !friendChannel.invite) return;
      accept.disabled = decline.disabled = true;
      Promise.resolve(friendChannel.invite(action, invite.id)).then(function (target) {
        if (!target) throw new Error('Invite unavailable');
        ignoredInvite = invite.id;
        if (action === 'decline') { updateInviteToast([]); return; }
        var endpoint = friendEndpoint(target.endpoint);
        if (!endpoint) throw new Error('Invite expired');
        return client.joinFriend(endpoint, inviteCode(target.lan_code)).then(function (started) {
          if (!started) throw new Error('Join failed');
          updateInviteToast([]);
        });
      }).catch(function () { message.textContent = 'Could not use this invite.'; })
        .finally(function () { accept.disabled = decline.disabled = false; });
    }
    var accept = el('button', 'fj-done pot-friend-join', 'Accept');
    var decline = el('button', 'fj-done pot-friend-join', 'Decline');
    accept.type = decline.type = 'button';
    accept.addEventListener('click', function () { respond('accept'); });
    decline.addEventListener('click', function () { respond('decline'); });
    toast.appendChild(accept); toast.appendChild(decline);
    doc.body.appendChild(toast);
  }
  function renderFriends(body) {
    body.appendChild(el('div', 'fj-title', 'Friends'));
    var data = friendData;
    if (!data || data.guest || data.unavailable || !data.ready) {
      body.appendChild(el('p', 'fj-v', !data ? 'Loading friends…' : data.guest
        ? 'Sign in in the launcher and keep its tab open.' : data.unavailable
        ? 'Friends is unavailable. The launcher may need the presence migration.'
        : 'Choose a Friends name in the launcher first.'));
      return;
    }
    var share = el('label', 'pot-friend-share');
    var check = doc.createElement('input');
    check.type = 'checkbox';
    check.checked = shareFriendServer();
    check.addEventListener('change', function () { shareFriendServer(check.checked); updateFriends(true); });
    share.appendChild(check);
    share.appendChild(doc.createTextNode(' Let friends join my current server or shared LAN world'));
    body.appendChild(share);
    body.appendChild(el('div', 'fj-v pot-friend-share-status', friendShareStatus));
    var status = el('p', 'fj-v', '');
    status.setAttribute('role', 'status');
    body.appendChild(status);
    var entries = Array.isArray(data.friends) ? data.friends : [];
    if (!entries.length) body.appendChild(el('p', 'fj-v', 'No friends yet. Add players in the launcher.'));
    entries.forEach(function (entry) {
      var row = el('div', 'pot-friend-row');
      var online = entry.online === true;
      row.appendChild(friendFace(entry, true));
      var text = el('div', 'pot-friend-name');
      text.appendChild(el('div', 'fj-n', String(entry.handle || 'Player')));
      var endpoint = online && friendEndpoint(entry.endpoint);
      text.appendChild(el('div', 'fj-v', endpoint ? entry.lan_code ? 'Hosting a LAN world' : 'On a server' : online ? 'Online' : 'Offline'));
      row.appendChild(text);
      if (endpoint && global.forgejsClient && global.forgejsClient.canJoinFriend()) {
        var join = el('button', 'fj-done pot-friend-join', 'Join');
        join.type = 'button';
        join.setAttribute('aria-label', 'Join ' + entry.handle);
        join.addEventListener('click', function () {
          join.disabled = true;
          var view = overlay.back;
          function joinFailed() {
            if (overlay.back !== view || overlay.tab !== 'friends') return;
            var visibleStatus = overlay.body && overlay.body.querySelector('[role=status]');
            if (visibleStatus) visibleStatus.textContent = 'Could not join. Check that your friend is still on the server.';
            join.disabled = false;
          }
          updateFriends(true).then(function (fresh) {
            if (overlay.back !== view || overlay.tab !== 'friends') return;
            var current = fresh.friends && fresh.friends.find(function (other) { return other.handle === entry.handle; });
            var client = global.forgejsClient;
            if (!(current && current.online && friendEndpoint(current.endpoint) === endpoint && current.lan_code === entry.lan_code && client && client.joinFriend)) return joinFailed();
            return Promise.resolve(client.joinFriend(endpoint, inviteCode(entry.lan_code))).then(function (started) {
              if (!started) return joinFailed();
              if (overlay.back === view && overlay.tab === 'friends') api.closeOverlay();
            });
          }).catch(joinFailed);
        });
        row.appendChild(join);
      }
      body.appendChild(row);
    });
  }
  if (global.setInterval && friendsBridge()) global.setInterval(function () { updateFriends(false); }, 3000);

  // Native format-1 exports use EPK v2 with uncompressed framing. Only accept
  // that dialect for automatic import; bound both archive and nested level NBT.
  async function prepareCrispArchive(blob) {
    var max = 20 * 1024 * 1024, maxMetadata = 6 * 1024 * 1024;
    if (!blob || blob.size > max) throw new Error('Checkpoint exceeds the size limit.');
    var bytes = new Uint8Array(await blob.arrayBuffer());
    var section = 'EPK header';
    function invalid(reason) {
      var error = new Error(reason || section);
      error.crispCheckpointIssue = true;
      throw error;
    }
    function ascii(b) { return String.fromCharCode.apply(null, b); }
    if (bytes.length > max || ascii(bytes.subarray(0, 8)) !== 'EAGPKG$$' || ascii(bytes.subarray(-8)) !== ':::YEE:>') invalid();
    var view = new DataView(bytes.buffer), p = 8, end = bytes.length - 8;
    function take(n) { if (n < 0 || p + n > end) invalid(); var b = bytes.subarray(p, p + n); p += n; return b; }
    function integer() { var at = p; take(4); return view.getUint32(at); }
    function short() { var at = p; take(2); return view.getUint16(at); }
    if (ascii(take(take(1)[0])) !== 'ver2.0') invalid();
    take(take(1)[0]); take(short()); take(8);
    var count = integer();
    if (!count || count > 20000 || take(1)[0] !== 48) invalid();
    var header = bytes.slice(0, p), parts = [header], names = new Set(), crc = new Uint32Array(256), found = false, skipped = 0;
    var decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    for (var i = 0; i < crc.length; i++) {
      var value = i; for (var j = 0; j < 8; j++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
      crc[i] = value;
    }
    function checksum(data) {
      var c = -1; for (var i = 0; i < data.length; i++) c = (c >>> 8) ^ crc[(c ^ data[i]) & 255];
      return (c ^ -1) >>> 0;
    }
    function readWorldMetadata(data) {
      var codec = global.__forgejsCrispCodec;
      if (!codec) invalid('world decoder unavailable; reopen ForgeJS from the launcher');
      if (data[0] !== 31 || data[1] !== 139) invalid(section + ' is not gzip');
      var inflater = new codec.Inflate({ windowBits: 31, chunkSize: 32768 });
      var chunks = [], size = 0;
      inflater.onData = function (chunk) {
        size += chunk.length;
        if (size > maxMetadata) invalid(section + ' exceeds the decompressed size limit');
        chunks.push(chunk);
      };
      if (!inflater.push(data, true) || !inflater.ended || inflater.err) invalid(section + ' has invalid or incomplete gzip data');
      var bytes = new Uint8Array(size), position = 0;
      chunks.forEach(function (chunk) { bytes.set(chunk, position); position += chunk.length; });
      return bytes;
    }
    async function withoutHostPlayer(data) {
      var nbt = readWorldMetadata(data), offset = 0, fields = 0, cuts = [], raw = new DataView(nbt.buffer);
      function move(n) { if (n < 0 || offset + n > nbt.length) invalid(); var at = offset; offset += n; return at; }
      function u8() { return nbt[move(1)]; }
      function str() { var n = raw.getUint16(move(2)), at = move(n); return n <= 16 ? ascii(nbt.subarray(at, at + n)) : ''; }
      function payload(type, depth, inData) {
        if (depth > 48 || ++fields > 250000) invalid();
        var lengths = [0,1,2,4,8,4,8];
        if (type >= 1 && type <= 6) { move(lengths[type]); return; }
        if (type === 8) { str(); return; }
        if (type === 7 || type === 11 || type === 12) { move(raw.getInt32(move(4)) * (type === 7 ? 1 : type === 11 ? 4 : 8)); return; }
        if (type === 9) {
          var child = u8(), len = raw.getInt32(move(4));
          if (len < 0 || len > 250000 || (!child && len)) invalid();
          for (var k = 0; k < len; k++) payload(child, depth + 1, false);
          return;
        }
        if (type !== 10) invalid();
        for (;;) {
          var begin = offset, tag = u8(); if (!tag) break;
          var name = str();
          payload(tag, depth + 1, depth === 0 && name === 'Data');
          if (inData && name === 'Player') cuts.push([begin, offset]);
        }
      }
      if (u8() !== 10) invalid(); str(); payload(10, 0, false);
      if (offset !== nbt.length) invalid();
      if (!cuts.length) return data;
      var chunks = [], start = 0;
      cuts.forEach(function (cut) { chunks.push(nbt.subarray(start, cut[0])); start = cut[1]; });
      chunks.push(nbt.subarray(start));
      return global.__forgejsCrispCodec.gzip(new Uint8Array(await new Blob(chunks).arrayBuffer()));
    }
    for (var entry = 0; entry < count; entry++) {
      section = 'EPK entry framing';
      var start = p, kind = ascii(take(4)), rawName = take(take(1)[0]), meta = p, length = integer();
      var name;
      try { name = decoder.decode(rawName); } catch (e) { invalid('EPK filename encoding'); }
      if (kind !== 'HEAD' && kind !== 'FILE') invalid();
      var data = take(kind === 'FILE' ? length - 1 : length);
      if (kind === 'FILE' && take(1)[0] !== 58) invalid();
      if (take(1)[0] !== 62) invalid();
      if (kind === 'HEAD') {
        if (entry === 0 && (name !== 'file-type' || (length !== 12 && length !== 13 || !['epk/world188', 'epk/world1122'].includes(ascii(data))))) invalid();
      } else {
        if (/[\\:\x00-\x1f\x7f-\x9f]/.test(name) || name.split('/').some(function (s) {
          return !s || s !== s.trim() || s === '.' || s === '..';
        }) || names.has(name) || length < 5) invalid('unsafe, duplicate, or malformed EPK file entry');
        names.add(name);
        var payload = data.subarray(4);
        if (new DataView(data.buffer, data.byteOffset, 4).getUint32(0) !== checksum(payload)) invalid('EPK file checksum mismatch');
        if (name === 'level.dat' || name === 'level.dat_old') {
          if (name === 'level.dat') found = true;
          section = name + ' world metadata';
          var clean;
          try { clean = await withoutHostPlayer(payload); } catch (e) {
            if (name === 'level.dat') invalid(e?.crispCheckpointIssue ? e.message : section + ' could not be decompressed');
            // Native import uses level.dat. Never restore a broken backup or
            // retain its embedded player data as an unchecked fallback.
            skipped++; continue;
          }
          var fields = new Uint8Array(8), fieldView = new DataView(fields.buffer);
          fieldView.setUint32(0, clean.length + 5); fieldView.setUint32(4, checksum(clean));
          parts.push(bytes.subarray(start, meta), fields, clean, new Uint8Array([58, 62]));
          continue;
        }
      }
      if (!entry && kind !== 'HEAD') invalid();
      parts.push(bytes.subarray(start, p));
    }
    if (!found) invalid('missing level.dat');
    section = 'EPK footer';
    if (ascii(take(4)) !== 'END$' || p !== end) invalid();
    if (skipped) new DataView(header.buffer).setUint32(header.length - 5, count - skipped);
    parts.push(bytes.subarray(end - 4));
    var cleaned = new Blob(parts);
    if (cleaned.size > max) invalid();
    return cleaned.arrayBuffer();
  }

  // Keep the lease only in this tab. Another tab on the same account cannot
  // silently take it over, and a closed/crashed tab stops renewing it.
  var crispHost = null, crispAcquiring = false;
  function crispChannel() {
    var bridge = friendsBridge();
    return bridge && bridge.open();
  }
  function crispLAN() {
    var client = global.forgejsClient;
    try {
      var lan = client && client.friendLAN && client.friendLAN();
      var endpoint = lan && friendEndpoint(lan.endpoint), code = lan && inviteCode(lan.code);
      return endpoint && code && lan.hidden === true ? { endpoint: endpoint, code: code } : null;
    } catch (e) { return null; }
  }
  function renewCrispHost() {
    var host = crispHost, channel = crispChannel();
    if (!host || !channel || !channel.crispRelay || host.pending) return;
    var lan = crispLAN();
    var sameLAN = host.lan && lan && host.lan.endpoint === lan.endpoint && host.lan.code === lan.code;
    host.pending = true;
    Promise.resolve(channel.crispRelay(sameLAN ? 'publish' : host.lan ? 'unpublish' : 'renew',
      host.id, host.lease, sameLAN ? lan.endpoint : null, sameLAN ? lan.code : null)).then(function (result) {
      if (crispHost !== host) return;
      if (result && (result.denied || result.guest)) crispHost = null;
      else if (result && result.ok && !sameLAN) host.lan = null;
    }).catch(function () {}).finally(function () { host.pending = false; });
  }
  if (global.setInterval) global.setInterval(renewCrispHost, 25000);

  async function startCrispSession(channel, id, name, client, progress, cancelled) {
    if (!client.canJoinFriend()) return 'Return to the title screen to start a sleeping Crisp.';
    if (crispHost || crispAcquiring) return 'This tab already has a host reservation.';
    crispAcquiring = true;
    var acquired = null, started = false, stage = 'reserve a host slot';
    try {
      var result = await channel.crispRelay('acquire', id);
      if (!result || !result.lease) return 'Another friend is starting this Crisp. Refresh to join.';
      acquired = crispHost = { id: id, lease: result.lease, lan: null };
      var archive = null;
      if (result.checkpoint) {
        progress('Downloading and checking the world…');
        stage = 'download the checkpoint';
        var file = await channel.crispDownload(id);
        if (!file) return 'Could not download the checkpoint. No new world was started.';
        stage = 'read the checkpoint';
        archive = await prepareCrispArchive(file);
      }
      if (cancelled && cancelled()) return 'Start cancelled.';
      progress('Opening the world and starting hidden LAN…');
      stage = 'open the world in ForgeJS';
      var launched = await client.crispLaunchWorld(id, name, archive);
      started = !!(launched && launched.hosted) || client.crispLocalWorld(id);
      if (!started) return 'The game could not open this world.';
      var lan = crispLAN();
      if (!lan) return 'The world is open but no relay connected. Try starting hidden LAN and publishing it manually.';
      stage = 'publish the relay';
      var published = await channel.crispRelay('publish', id, acquired.lease, lan.endpoint, lan.code);
      if (!published || !published.ok) return 'The world is open, but the relay could not be published.';
      acquired.lan = lan;
      return null;
    } catch (e) {
      var detail = e && e.crispCheckpointIssue ? ' (' + e.message + ')' : '';
      return 'Could not ' + stage + detail + '. The saved version was not changed.';
    } finally {
      crispAcquiring = false;
      if (acquired && !started) {
        await channel.crispRelay('release', id, acquired.lease).catch(function () {});
        if (crispHost === acquired) crispHost = null;
      }
    }
  }
  async function saveCrispSession(channel, host, client, progress) {
    var id = host.id;
    if (host.saving) return 'Already saving this Crisp.';
    host.saving = true;
    try {
        progress('Saving the world and preparing the checkpoint…');
        var archive = host.backup || await client.crispSaveWorld(id);
        if (!archive) return 'Could not export the world. Your last cloud checkpoint is unchanged.';
        host.backup = archive;
        if (archive.byteLength > 20971520) return 'The save exceeds 20 MiB. Download the local backup below.';
        var ready = await channel.crispRelay('unpublish', id, host.lease);
        if (!ready || !ready.ok) return 'The reservation expired. Download the local backup below.';
        host.lan = null;
        progress('Uploading the saved world…');
        var saved = await channel.crispUpload(id, host.lease, new Blob([archive], { type: 'application/octet-stream' }),
          function (sent, total) { progress('Uploading checkpoint… ' + Math.floor(100 * sent / total) + '%'); });
        if (!saved || !saved.ok) return 'Could not commit the checkpoint. Your local backup is available below.';
        if (crispHost === host) crispHost = null;
        return 'Checkpoint saved. A friend can now press Play to host it.';
    } finally { host.saving = false; }
  }
  var crispSaveNotice = null;
  function leaveCrisp() {
    var host = crispHost, client = global.forgejsClient, channel = crispChannel();
    if (!host || !client || !client.crispLocalWorld || !client.crispLocalWorld(host.id) || !channel || !channel.crispUpload) return false;
    if (host.saving) return true;
    crispSaveNotice = 'Saving your Crisp…';
    openOverlay('crisps');
    saveCrispSession(channel, host, client, function (text) {
      crispSaveNotice = text;
      var banner = overlay.body && overlay.body.querySelector('.pot-crisp-save-notice');
      if (banner) banner.textContent = text;
    }).catch(function () { return 'Could not finish saving. Your last cloud checkpoint is unchanged.'; }).then(function (message) {
      crispSaveNotice = message;
      if (overlay.tab === 'crisps') paint();
    });
    return true;
  }
  var crispFollower = null, crispSwitchOverlay = null;
  function showCrispSwitch(show) {
    if (show === !!crispSwitchOverlay) return;
    if (!show) { crispSwitchOverlay.remove(); crispSwitchOverlay = null; return; }
    css();
    crispSwitchOverlay = el('div', 'pot-crisp-switch');
    crispSwitchOverlay.setAttribute('role', 'status');
    crispSwitchOverlay.appendChild(el('div', '', 'Switching hosts...'));
    doc.body.appendChild(crispSwitchOverlay);
  }
  function stopCrispFollowing() {
    crispFollower = null;
    showCrispSwitch(false);
  }
  function observeCrispGuest() {
    var follow = crispFollower, client = global.forgejsClient;
    if (!follow || !client || !client.crispGuest) return null;
    var game = client.crispGuest();
    if (game === (follow.nextCode || follow.code)) {
      follow.code = game; follow.nextCode = null;
      follow.played = true; follow.handoff = false; follow.until = Date.now() + 180000;
      showCrispSwitch(false);
    } else if (Date.now() > follow.until) {
      stopCrispFollowing();
    } else if (follow.handoff && client.crispLocalWorld && client.crispLocalWorld(follow.id)) {
      showCrispSwitch(false); // This guest took over and the local world is ready.
    } else if (follow.played && game === 'disconnected' && !follow.handoff) {
      follow.handoff = true; follow.until = Date.now() + 180000;
      showCrispSwitch(true);
    }
    return game;
  }
  async function followCrisp() {
    var game = observeCrispGuest(), follow = crispFollower, client = global.forgejsClient;
    if (!follow || follow.pending || !follow.played) return;
    if (!follow.handoff) {
      if (game !== follow.code) stopCrispFollowing(); // Intentional quit.
      return;
    }
    if (game !== 'disconnected' && !client.canJoinFriend()) return; // Still connecting.
    var channel = crispChannel();
    if (!channel || !channel.crispRelay) { stopCrispFollowing(); return; }
    follow.pending = true;
    try {
      var state = await channel.crispRelay('status', follow.id);
      if (crispFollower !== follow) return;
      if (!state || state.denied || state.guest) { stopCrispFollowing(); return; }
      var relay = friendEndpoint(state.endpoint), code = inviteCode(state.code);
      var successor = relay && code && code !== follow.code;
      // Never generate a replacement world after a disconnect. Wait until a
      // committed save exists, and leave the prior host time to finish saving.
      if (!successor && (state.busy || !state.checkpoint || state.failed)) return;
      if (game === 'disconnected' && !await client.crispReturnTitle()) return;
      if (crispFollower !== follow || !client.canJoinFriend()) return;
      if (successor) {
        follow.nextCode = code;
        if (!await client.joinFriend(relay, code)) follow.nextCode = null;
      } else {
        // Stagger eligible guests. Supabase remains the single winner, even
        // when background timer throttling makes two attempts arrive together.
        await new Promise(function (resolve) { global.setTimeout(resolve, 500 + Math.floor(Math.random() * 3500)); });
        if (crispFollower !== follow || !client.canJoinFriend()) return;
        var result = await startCrispSession(channel, follow.id, follow.name, client, function () {},
          function () { return crispFollower !== follow; });
        if (crispFollower === follow && (!result || crispHost)) stopCrispFollowing();
      }
    } catch (e) { /* Retry on the next poll while the handoff is still active. */ }
    finally { follow.pending = false; }
  }
  if (global.setInterval) {
    global.setInterval(observeCrispGuest, 250);
    global.setInterval(followCrisp, 5000);
  }

  function crispWorldControls(card, id, name) {
    var area = el('div', 'pot-crisp-world'), status = el('div', 'fj-v', 'Checking world…');
    status.setAttribute('role', 'status');
    area.appendChild(status); card.appendChild(area);
    var sizeLabel = el('div', 'fj-v pot-crisp-size'); area.appendChild(sizeLabel);
    var actions = el('div', 'pot-crisp-form'); area.appendChild(actions);
    var busy = false;
    function button(label, run) {
      var node = el('button', 'fj-done', label); node.type = 'button'; actions.appendChild(node);
      node.addEventListener('click', function () {
        if (busy) return;
        busy = true; status.textContent = 'Working…';
        Promise.resolve().then(run).catch(function () { return 'Could not finish. Try again.'; }).then(function (message) {
          busy = false;
          if (area.isConnected) refresh(message);
        });
      });
    }
    async function refresh(message) {
      var channel = crispChannel();
      var state = channel && channel.crispRelay ? await channel.crispRelay('status', id).catch(function () { return null; }) : null;
      if (!area.isConnected) return;
      actions.textContent = '';
      sizeLabel.textContent = '';
      if (!state || state.failed || state.setup || state.guest || state.denied) {
        status.textContent = state && state.setup ? 'Relay save storage is not configured yet.' : 'World connection is unavailable.';
        return;
      }
      var host = crispHost && crispHost.id === id ? crispHost : null;
      var endpoint = friendEndpoint(state.endpoint), code = inviteCode(state.code);
      status.textContent = message || (endpoint && code ? 'Online · Relay LAN' : state.busy ? 'Host is preparing or saving the world' : state.checkpoint ? 'Sleeping · Saved checkpoint' : 'No world save yet');
      var size = state.checkpoint_bytes;
      if (Number.isInteger(size) && size > 0) {
        var displaySize = size < 1048576 ? Math.ceil(size / 1024) + ' KiB' : (size / 1048576).toFixed(2) + ' MiB';
        sizeLabel.textContent = 'Saved EPK: ' + displaySize + ' / 20 MiB' + (size >= 16777216 ? ' · Near the upload limit' : '');
      }
      button('Refresh', function () {});
      if (crispFollower && crispFollower.id === id) button('Cancel Auto Handoff', stopCrispFollowing);
      if (state.checkpoint) button('Download EPK', async function () {
        var data = await channel.crispDownload(id);
        if (!data) return 'Could not download the checkpoint.';
        var url = global.URL.createObjectURL(data), link = doc.createElement('a');
        link.href = url; link.download = 'crisp-' + id.slice(0, 8) + '.epk';
        doc.body.appendChild(link); link.click(); link.remove();
        global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 30000);
        return 'Import the EPK as a new world from Singleplayer.';
      });
      if (endpoint && code && !host) button('Join', async function () {
        var client = global.forgejsClient;
        if (!client || !client.canJoinFriend || !client.canJoinFriend()) return 'Return to the ForgeJS title screen to join.';
        var fresh = await channel.crispRelay('status', id);
        var relay = fresh && friendEndpoint(fresh.endpoint), joinCode = fresh && inviteCode(fresh.code);
        if (!relay || !joinCode) return 'The host is no longer online.';
        if (!await client.joinFriend(relay, joinCode)) return 'Could not start the relay connection.';
        stopCrispFollowing();
        crispFollower = client.crispGuest ? { id: id, name: name, code: joinCode, until: Date.now() + 180000 } : null;
        api.closeOverlay();
      });
      var client = global.forgejsClient;
      if (!host && !state.busy && !crispHost && client && client.crispLaunchWorld) button('Play', async function () {
        var result = await startCrispSession(channel, id, name, client,
          function (text) { status.textContent = text; }, function () { return !area.isConnected; });
        if (!result) api.closeOverlay();
        return result;
      });
      if (!host && !state.busy && !crispHost) button('Reserve Host (manual)', async function () {
        if (crispHost || crispAcquiring) return 'This tab already has a host reservation.';
        crispAcquiring = true;
        var result;
        try { result = await channel.crispRelay('acquire', id); }
        finally { crispAcquiring = false; }
        if (!result || !result.lease) return 'Someone else may already be hosting.';
        crispHost = { id: id, lease: result.lease, lan: null };
        return result.checkpoint ? 'Download and import the latest EPK, start hidden LAN, then open Crisps from Right Shift to publish.'
          : 'Create or open your world, start hidden LAN, then open Crisps from Right Shift to publish.';
      });
      if (!host) return;
      if (client && client.crispLocalWorld && client.crispLocalWorld(id)) button('Save & Exit', async function () {
        return saveCrispSession(channel, host, client, function (text) { status.textContent = text; });
      });
      if (host.backup) button('Download Local Backup', function () {
        var url = global.URL.createObjectURL(new Blob([host.backup])), link = doc.createElement('a');
        link.href = url; link.download = 'crisp-local-backup.epk';
        doc.body.appendChild(link); link.click(); link.remove();
        global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 30000);
      });
      button('Publish LAN', async function () {
        var lan = crispLAN();
        if (!lan) return 'Start sharing this world over hidden relay LAN first.';
        var result = await channel.crispRelay('publish', id, host.lease, lan.endpoint, lan.code);
        if (!result || !result.ok) return 'Could not publish. Check that you still hold the host reservation.';
        host.lan = lan;
        return 'Online · Relay code shared with this Crisp’s members.';
      });
      button('Release Host', async function () {
        var result = await channel.crispRelay('release', id, host.lease);
        if (result && (result.ok || result.denied) && crispHost === host) crispHost = null;
        return result && result.ok ? 'Host released. The last saved checkpoint is unchanged.' : 'Could not release the host reservation.';
      });
      var upload = doc.createElement('input'); upload.type = 'file'; upload.accept = '.epk';
      upload.setAttribute('aria-label', 'Upload world checkpoint EPK'); actions.appendChild(upload);
      button('Save & Release', async function () {
        var client = global.forgejsClient;
        if (!client || !client.canJoinFriend || !client.canJoinFriend()) return 'Save and quit, export its EPK backup, then return to the title screen.';
        var file = upload.files && upload.files[0];
        if (!file || file.size > 20971520) return 'Select an exported EPK up to 20 MiB.';
        var ready = await channel.crispRelay('unpublish', id, host.lease);
        if (!ready || !ready.ok) return 'Could not confirm your host reservation.';
        host.lan = null;
        var result = await channel.crispUpload(id, host.lease, file, function (sent, total) {
          status.textContent = 'Uploading checkpoint… ' + Math.floor(100 * sent / total) + '%';
        });
        if (!result || !result.ok) return 'Upload did not commit. The previous checkpoint stays available.';
        if (crispHost === host) crispHost = null;
        return 'Checkpoint saved. A friend can reserve the next host session.';
      });
    }
    refresh().catch(function () { status.textContent = 'Could not load world status.'; });
  }

  function renderCrisps(body) {
    body.appendChild(el('div', 'fj-title', 'Legacy Crisps'));
    if (crispSaveNotice) {
      var banner = el('p', 'fj-v pot-crisp-save-notice', crispSaveNotice);
      banner.setAttribute('role', 'status'); body.appendChild(banner);
    }
    body.appendChild(el('p', 'fj-v', 'Friends-only relay worlds. Play wakes a sleeping Crisp, and Join can follow a dropped host. Use Save & Exit to checkpoint before leaving.'));
    var view = el('div', 'pot-crisps');
    body.appendChild(view);
    var busy = false;
    function request(action, value) {
      if (busy) return;
      busy = true;
      view.setAttribute('aria-busy', 'true');
      var prior = view.querySelector('[role=status]');
      if (prior) prior.textContent = 'Syncing…';
      Promise.resolve().then(function () {
        var bridge = friendsBridge(), channel = bridge && bridge.open();
        if (!channel) return { guest: true };
        if (!channel.crisps) return { reload: true };
        return channel.crisps(action, value);
      }).catch(function () { return { failed: true }; }).then(function (data) {
        busy = false;
        if (!view.isConnected) return;
        view.removeAttribute('aria-busy');
        if (action !== 'list' && (!data || data.failed)) {
          if (prior) prior.textContent = 'Could not save the change. Check that the player is still an accepted friend and the Crisp has room.';
          return;
        }
        show(data || { failed: true });
      });
    }
    function fieldForm(parent, label, buttonLabel, maxLength, action) {
      var form = el('form', 'pot-crisp-form');
      var field = el('label', 'fj-v', label);
      var input = doc.createElement('input');
      input.type = 'text'; input.required = true; input.maxLength = maxLength;
      field.appendChild(input); form.appendChild(field);
      var button = el('button', 'fj-done', buttonLabel);
      button.type = 'submit'; form.appendChild(button);
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var value = input.value.trim();
        if (value && value.length <= maxLength) request(action, value);
      });
      parent.appendChild(form);
    }
    function show(data) {
      view.textContent = '';
      var status = el('p', 'fj-v'); status.setAttribute('role', 'status'); view.appendChild(status);
      if (!data.ready) {
        status.textContent = data.guest ? 'Sign in on the launcher and keep that tab open.' : data.reload ? 'Refresh the launcher and reopen ForgeJS.'
          : data.setup ? 'Crisps is not configured on Supabase yet.' : data.failed ? 'Could not load Crisps.' : 'Set a Friends handle in the launcher first.';
        return;
      }
      var crisps = Array.isArray(data.crisps) ? data.crisps : [];
      var owned = crisps.find(function (entry) { return entry.owned; });
      if (!owned) fieldForm(view, 'Name your Crisp', 'Create Crisp', 40, 'create');
      crisps.forEach(function (entry) {
        var card = el('section', 'pot-crisp-card');
        card.appendChild(el('div', 'fj-n', entry.name));
        card.appendChild(el('div', 'fj-v', entry.owned ? 'Your Crisp · Friends only' : 'Shared by ' + entry.owner));
        crispWorldControls(card, entry.id, entry.name);
        if (entry.owned) {
          var members = Array.isArray(entry.members) ? entry.members : [];
          members.forEach(function (handle) {
            var row = el('div', 'pot-friend-row');
            row.appendChild(el('span', 'pot-friend-name', handle));
            var remove = el('button', 'fj-done', 'Remove'); remove.type = 'button';
            remove.setAttribute('aria-label', 'Remove ' + handle);
            remove.addEventListener('click', function () { request('remove', handle); });
            row.appendChild(remove); card.appendChild(row);
          });
          if (members.length < 8) fieldForm(card, 'Friend’s launcher handle', 'Add Friend', 24, 'add');
        }
        view.appendChild(card);
      });
    }
    show({ failed: true });
    request('list');
  }

  var managedRealmOrigin = 'https://potato-launcher.onrender.com';
  function renderRealmPilot(body) {
    body.appendChild(el('h2', 'fj-n', 'Realms'));
    body.appendChild(el('p', 'fj-v', 'One shared server. When the last player leaves, the Realm saves and stops after 45 seconds. Use Save & Stop to switch worlds immediately.'));
    var view = el('div', 'pot-crisps'); body.appendChild(view);
    var status = el('p', 'fj-v', 'Loading Realms…'); status.setAttribute('role', 'status'); view.appendChild(status);
    var list = el('div', 'pot-crisps'); view.appendChild(list);
    var form = el('form', 'pot-crisp-card pot-realms-card'); form.hidden = true; view.appendChild(form);
    form.style.display = 'none';
    var heading = el('h3', 'fj-n', 'Create a Realm'); form.appendChild(heading);
    function field(label, input) {
      var row = el('label', 'fj-v', label + ' ');
      row.appendChild(input); form.appendChild(row);
      return input;
    }
    function select(label, values) {
      var input = el('select');
      values.forEach(function (pair) {
        var option = el('option', '', pair[1]); option.value = pair[0]; input.appendChild(option);
      });
      return field(label, input);
    }
    var name = field('Name', el('input')); name.required = true; name.maxLength = 40;
    var seed = field('Seed (optional)', el('input')); seed.maxLength = 64; seed.pattern = '[a-zA-Z0-9_ \\-]{0,64}';
    var world = select('World type', [['default', 'Default'], ['flat', 'Superflat'], ['large-biomes', 'Large Biomes'], ['amplified', 'Amplified']]);
    var difficulty = select('Difficulty', [['easy', 'Easy'], ['peaceful', 'Peaceful'], ['normal', 'Normal'], ['hard', 'Hard']]);
    var mode = select('Game mode', [['survival', 'Survival'], ['creative', 'Creative'], ['adventure', 'Adventure'], ['spectator', 'Spectator']]);
    var whitelist = field('Minecraft whitelist (optional)', el('textarea'));
    whitelist.rows = 3; whitelist.maxLength = 1800; whitelist.spellcheck = false;
    whitelist.placeholder = 'PlayerOne, PlayerTwo';
    form.appendChild(el('p', 'fj-v', 'Use exact Minecraft usernames, separated by commas or new lines. Leave blank to allow anyone with the server address to join. For a private Realm, include your own name.'));
    var flags = [
      ['structures', 'Generate structures', true], ['pvp', 'Player versus player', true],
      ['nether', 'Allow Nether access', true], ['flight', 'Allow client flight (does not grant flying)', false],
      ['keepInventory', 'Keep inventory on death', false], ['mobGriefing', 'Mob griefing', true],
      ['doMobSpawning', 'Natural mob spawning', true], ['doFireTick', 'Fire spread', true],
      ['doDaylightCycle', 'Daylight cycle', true], ['doWeatherCycle', 'Weather cycle', true],
      ['naturalRegeneration', 'Natural health regeneration', true], ['showDeathMessages', 'Show death messages', true]
    ];
    flags.forEach(function (entry) {
      var input = el('input'); input.type = 'checkbox'; input.name = entry[0]; input.defaultChecked = entry[2];
      entry[3] = field(entry[1], input);
    });
    form.appendChild(el('p', 'fj-v', 'Seed, world type, and structures are set at creation. Other settings apply the next time this Realm starts. Game-rule toggles apply to the Overworld.'));
    var create = el('button', 'fj-done', 'Create Realm'); create.type = 'submit'; form.appendChild(create);
    var busy = false, timer, message = '', pendingJoin = false, lastWake = 0;
    var editing = null;
    var cancel = el('button', 'fj-done', 'Cancel edit'); cancel.type = 'button'; cancel.hidden = true;
    form.appendChild(cancel);
    function edit(realm) {
      editing = realm ? realm.id : null;
      form.reset();
      heading.textContent = realm ? 'Edit Realm settings' : 'Create a Realm';
      create.textContent = realm ? 'Save settings' : 'Create Realm';
      cancel.hidden = !realm;
      var settings = realm && realm.settings || {};
      if (realm) name.value = realm.name;
      seed.value = settings.seed || '';
      world.value = settings.world || 'default';
      difficulty.value = settings.difficulty || 'easy';
      mode.value = settings.mode || 'survival';
      whitelist.value = Array.isArray(settings.whitelist) ? settings.whitelist.join('\n') : '';
      seed.disabled = world.disabled = !!realm;
      flags.forEach(function (entry) {
        entry[3].checked = typeof settings[entry[0]] === 'boolean' ? settings[entry[0]] : entry[2];
        if (entry[0] === 'structures') entry[3].disabled = !!realm;
      });
      if (realm) name.focus();
    }
    cancel.addEventListener('click', function () { if (!busy) edit(null); });
    function wake() {
      if (Date.now() - lastWake < 20000) return;
      lastWake = Date.now();
      global.fetch(managedRealmOrigin + '/realms-wake', { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).catch(function () {});
    }
    function button(card, label, handler, disabled) {
      var b = el('button', 'fj-done', label); b.type = 'button'; b.disabled = !!disabled;
      b.addEventListener('click', handler); card.appendChild(b);
    }
    function show(data) {
      list.textContent = '';
      form.hidden = !Array.isArray(data.realms);
      form.style.display = form.hidden ? 'none' : '';
      if (form.hidden) {
        status.textContent = data.guest ? 'Sign in to the launcher and keep that tab open.' :
          data.setup ? 'Managed Realms hasn’t been set up yet.' : data.denied ? 'This account is not on the Realms pilot allowlist.' : 'Could not load Realms. Retrying…';
        return;
      }
      var states = { queued: 'Waking the server…', starting: 'Restoring and starting the world…', ready: 'Realm online.',
        saving: 'Saving the world to private storage…', save_failed: 'Checkpoint upload failed. Retry Save & Stop before switching.', idle: 'Server slot available.', error: 'The last Realm session failed. The previous checkpoint is unchanged.' };
      status.textContent = message || (data.active || data.state === 'idle' || data.state === 'error' ? states[data.state] : 'The shared server slot is busy.');
      data.realms.forEach(function (realm) {
        var card = el('section', 'pot-crisp-card'); list.appendChild(card);
        card.appendChild(el('div', 'fj-n', realm.name));
        card.appendChild(el('div', 'fj-v', realm.saved ? 'Checkpoint saved' : 'No checkpoint yet'));
        var names = realm.settings && realm.settings.whitelist;
        card.appendChild(el('div', 'fj-v', !Array.isArray(names) ? 'Access: server whitelist (legacy)' :
          names.length ? 'Access: Realm whitelist' : 'Access: anyone with the server address'));
        if (realm.id !== data.active || data.state === 'error') {
          button(card, 'Delete Realm', function () {
            if (busy || pendingJoin) return;
            if (global.confirm('Delete “' + realm.name + '”? It will be removed from your list and can no longer be played. Backup data is retained privately.')) {
              request('delete', realm.id);
            }
          });
        }
        if (realm.settings && (realm.id !== data.active || data.state === 'error')) {
          button(card, 'Edit settings', function () { if (!busy) edit(realm); });
        }
        if (data.state === 'idle' || data.state === 'error') button(card, 'Play', function () { request('play', realm.id); });
        else if (realm.id === data.active && data.state === 'ready') {
          button(card, 'Join', async function () {
            if (busy || pendingJoin) return;
            var client = global.forgejsClient;
            if (!client || !client.canJoinFriend()) { status.textContent = 'Return to the Minecraft title screen to join.'; return; }
            pendingJoin = true;
            try {
              var current = await fetchRealms('list');
              if (!view.isConnected) return;
              if (current.active !== realm.id || current.state !== 'ready') { show(current); return; }
              if (await client.joinFriend(managedRealmOrigin.replace(/^https:/, 'wss:'), null)) {
                if (view.isConnected) api.closeOverlay();
              } else status.textContent = 'Could not open the Minecraft connection.';
            } catch (e) { status.textContent = 'Could not check whether the Realm is ready.'; }
            finally { pendingJoin = false; }
          });
          button(card, 'Save & Stop', function () { request('stop', realm.id); });
        } else if (realm.id === data.active && data.state === 'save_failed') {
          button(card, 'Retry Save & Stop', function () { request('stop', realm.id); });
        }
      });
    }
    async function fetchRealms(action, target, title, settings) {
      var bridge = friendsBridge(), channel = bridge && bridge.open();
      return !channel ? { guest: true } : !channel.realms ? { setup: true } : channel.realms(action, target, title, settings);
    }
    async function request(action, target, title, settings) {
      if (!view.isConnected) return;
      if (busy || pendingJoin) { if (action === 'list') timer = setTimeout(function () { request('list'); }, 3000); return; }
      clearTimeout(timer);
      busy = create.disabled = true;
      if (action !== 'list') message = '';
      try {
        var data = await fetchRealms(action, target, title, settings);
        if (!view.isConnected) return;
        if (data.active && data.state === 'queued') wake();
        if ((action === 'create' || action === 'edit') && Array.isArray(data.realms)) {
          edit(null);
          if (action === 'edit') message = 'Settings saved. They apply on the next start.';
        }
        if (action === 'delete' && Array.isArray(data.realms)) {
          if (editing === target) edit(null);
          message = 'Realm deleted.';
        }
        if (data.busy) { status.textContent = 'Save & Stop this Realm before ' + (action === 'delete' ? 'deleting it.' : 'editing its settings.'); return; }
        if (data.failed && action !== 'list') { var label = { create: 'Create Realm', edit: 'Save settings', delete: 'Delete Realm', play: 'Play', stop: 'Save & Stop' }[action]; message = label + ' failed' + (data.code ? ' (' + data.code + ')' : '') + '. Try again.'; status.textContent = message; }
        else show(data);
      } catch (e) { status.textContent = 'Could not reach Realms. Retrying…'; }
      finally {
        busy = create.disabled = false;
        if (view.isConnected) timer = setTimeout(function () { request('list'); }, 3000);
      }
    }
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var settings = { seed: seed.value, world: world.value, difficulty: difficulty.value, mode: mode.value };
      var names = whitelist.value.split(/[,\n]+/).map(function (name) { return name.trim(); }).filter(Boolean);
      if (names.length > 100 || names.some(function (name) { return !/^[a-zA-Z0-9_]{1,16}$/.test(name); }) ||
          new Set(names.map(function (name) { return name.toLowerCase(); })).size !== names.length) {
        message = 'Whitelist must contain up to 100 distinct Minecraft usernames (1–16 letters, digits, or underscores).';
        status.textContent = message;
        return;
      }
      settings.whitelist = names;
      flags.forEach(function (entry) { settings[entry[0]] = entry[3].checked; });
      request(editing ? 'edit' : 'create', editing, name.value, settings);
    });
    request('list');
  }

  function paint() {
    if (!overlay.back || !overlay.body) return;
    while (overlay.body.firstChild) overlay.body.removeChild(overlay.body.firstChild);
    var tabs = overlay.back.querySelectorAll('.pot-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('sel', tabs[i].getAttribute('data-tab') === overlay.tab);
    }
    overlay.search.style.display = overlay.tab === 'mods' ? '' : 'none';
    overlay.body.classList.toggle('pot-friends-content', overlay.tab === 'friends' || overlay.tab === 'invite' || overlay.tab === 'whitelist' || overlay.tab === 'crisps' || overlay.tab === 'realms');
    if (overlay.tab === 'realms') renderRealmPilot(overlay.body);
    else if (overlay.tab === 'crisps') renderCrisps(overlay.body);
    else if (overlay.tab === 'whitelist') renderWhitelist(overlay.body);
    else if (overlay.tab === 'invite') renderInvite(overlay.body);
    else if (overlay.tab === 'friends') renderFriends(overlay.body);
    else if (overlay.tab === 'tweaks') renderTweaks(overlay.body);
    else renderMods(overlay.body);
  }

  function openOverlay(tab) {
    if (!doc || !doc.createElement) return false;
    if (overlay.back) api.closeOverlay();
    leaveFullscreenForPanel();
    css();
    overlay.tab = (tab === 'tweaks' || tab === 'friends' || tab === 'invite' || tab === 'whitelist' || tab === 'crisps' || tab === 'realms') ? tab : 'mods';
    overlay.filter = '';
    overlay.category = 'all';
    overlay.selected = 0;

    var back = el('div', 'pot-back');
    var win = el('div', 'pot-win');

    var top = el('div', 'pot-top');
    top.appendChild(el('div', 'pot-brand', 'potatoClient'));
    top.appendChild(el('div', 'pot-crumb', state.instance || ''));
    var search = doc.createElement('input');
    search.className = 'pot-search';
    search.type = 'search';
    search.placeholder = 'Filter mods';
    search.value = '';
    search.addEventListener('input', function () {
      overlay.filter = search.value || '';
      overlay.selected = 0;
      var body = overlay.body;
      if (!body) return;
      while (body.firstChild) body.removeChild(body.firstChild);
      if (overlay.tab === 'mods') renderMods(body);
    });
    top.appendChild(search);
    overlay.search = search;
    var close = el('div', 'pot-x', '\u2715');
    close.addEventListener('click', function () { api.closeOverlay(); });
    top.appendChild(close);
    win.appendChild(top);

    var main = el('div', 'pot-main');
    var side = el('div', 'pot-side');
    [{ id: 'mods', name: 'Mods' }, { id: 'tweaks', name: 'Tweaks' }, { id: 'friends', name: 'Friends' }, { id: 'realms', name: 'Realms' }, { id: 'crisps', name: 'Legacy Crisps' }].forEach(function (entry) {
      var tabEl = el('div', 'pot-tab', entry.name);
      tabEl.setAttribute('data-tab', entry.id);
      tabEl.addEventListener('click', function () {
        overlay.tab = entry.id;
        paint();
        if (entry.id === 'friends') updateFriends(true);
      });
      side.appendChild(tabEl);
    });
    side.appendChild(el('div', 'pot-side-foot', 'Right Shift opens this\nEsc closes it'));
    main.appendChild(side);

    var content = el('div', 'pot-content');
    overlay.body = content;
    main.appendChild(content);
    win.appendChild(main);
    back.appendChild(win);
    (doc.body || doc.documentElement).appendChild(back);
    overlay.back = back;
    paint();
    if (overlay.tab === 'friends' || overlay.tab === 'invite') updateFriends(true);
    if (overlay.tab === 'whitelist') {
      var names = overlay.body.querySelector('#forge-lan-whitelist');
      if (names) names.focus();
    }
    text('client menu open (' + overlay.tab + ')');
    return true;
  }

  if (global.addEventListener) {
    function isolateOverlayKey(e) {
      // The native window listener calls preventDefault on all keys, including
      // keys targeted at a textarea. Stop it without cancelling browser editing.
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      else if (e.stopPropagation) e.stopPropagation();
    }
    overlay.keys = function (e) {
      var target = e.target;
      var inField = overlay.back && target && target.tagName && overlay.back.contains(target)
        && /^(INPUT|TEXTAREA|SELECT)$/i.test(target.tagName);
      var rightShift = (e.code === 'ShiftRight') || (e.keyCode === 16 && e.location === 2);
      if (rightShift && !inField) {
        if (e.preventDefault) e.preventDefault();
        isolateOverlayKey(e);
        if (!overlay.back) openOverlay('mods');
        else api.closeOverlay();
        return;
      }
      if (!overlay.back) return;
      isolateOverlayKey(e);
      if ((e.key || '') === 'Escape' && !e.isComposing) {
        if (e.preventDefault) e.preventDefault();
        api.closeOverlay();
      }
    };
    global.addEventListener('keydown', overlay.keys, true);
    global.addEventListener('keyup', function (e) { if (overlay.back) isolateOverlayKey(e); }, true);
  }

  var api = {
    leaveCrisp: leaveCrisp,
    openMods: function () {
      if (!doc || !doc.createElement) return false;
      if (ui.back) { api.closeMods(); }
      /* before building anything: while fullscreen the browser draws the canvas
       * subtree only, so the panel has to be outside it */
      leaveFullscreenForPanel();
      css();
      var back = el('div', 'fj-back');
      var panel = el('div', 'fj-panel');
      panel.appendChild(el('div', 'fj-title', 'Mods'));

      var body = el('div', 'fj-body');
      var list = el('div', 'fj-list');
      ui.rows = [];
      MODS.forEach(function (mod, i) {
        var row = el('div', 'fj-row');
        row.appendChild(el('div', 'fj-n', mod.name || mod.id || mod.jar || 'unknown'));
        row.appendChild(el('div', 'fj-v', mod.version || 'no version'));
        row.addEventListener('click', function () { select(i); });
        list.appendChild(row);
        ui.rows.push(row);
      });
      if (!MODS.length) {
        list.appendChild(el('div', 'fj-empty', 'No mods loaded'));
      }
      body.appendChild(list);
      if (!MODS.length) {
        /* an empty instance still gets the panel and the explanation, not a blank
         * box: "nothing loaded" is information, a grey rectangle is not */
        ui.detail = detailFor(null);
        body.appendChild(ui.detail);
      }
      panel.appendChild(body);
      ui.box = { root: panel, body: body };

      var foot = el('div', 'fj-foot');
      var done = el('button', 'fj-done', 'Done');
      done.addEventListener('click', function () { api.closeMods(); });
      foot.appendChild(done);
      var note = 'potatoClient · ' + MODS.length + (MODS.length === 1 ? ' mod' : ' mods')
        + ' listed from their jars · nothing is executed yet';
      if (MOD_NOTES.length) note += ' · ' + MOD_NOTES.join(' · ');
      foot.appendChild(el('div', 'fj-note', note));
      panel.appendChild(foot);

      back.appendChild(panel);
      (doc.body || doc.documentElement).appendChild(back);
      ui.back = back;
      select(0);

      if (global.addEventListener) {
        ui.keys = onKey;
        global.addEventListener('keydown', ui.keys, true);
      }
      text('Mods menu opened with ' + MODS.length + ' mods');
      return true;
    },

    closeMods: function () {
      if (!ui.back) return true;
      if (ui.back && ui.back.parentNode) ui.back.parentNode.removeChild(ui.back);
      ui.back = null;
      ui.box = null;
      ui.detail = null;
      ui.rows = [];
      if (ui.keys && global.removeEventListener) {
        global.removeEventListener('keydown', ui.keys, true);
        ui.keys = null;
      }
      /* and back to fullscreen, on the same element the client asked for */
      if (!closeFullscreenForPanel()) { /* the gesture was not enough: stay windowed */ }
      return true;
    },

    isOpen: function () { return !!ui.back; },

    /* the client menu: Right Shift, and whatever the launcher asks for */
    openOverlay: openOverlay,
    closeOverlay: function () {
      if (!overlay.back) return true;
      if (overlay.back.parentNode) overlay.back.parentNode.removeChild(overlay.back);
      overlay.back = null;
      overlay.body = null;
      overlay.search = null;
      closeFullscreenForPanel();
      return true;
    },
    toggleOverlay: function () {
      return overlay.back ? api.closeOverlay() : openOverlay('mods');
    },
    isOverlayOpen: function () { return !!overlay.back; },
    tweaks: TWEAKS
  };

  global.forgejsUI = api;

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
        mods: (state.mods || []).map(function (m) {
          return { name: m.name, id: m.id, version: m.version, jar: m.jar };
        }),
        modNotes: global.__forgejsModNotes || [],
        menuOpen: !!(global.forgejsUI && global.forgejsUI.isOpen && global.forgejsUI.isOpen()),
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

  text('potatoClient patched into ' + state.instance + ' (client ' + state.version + ')');
  state.bus = global.forgejs.bus;
  if (doc) {
    if (doc.body) ensurePanel();
    else if (doc.addEventListener) doc.addEventListener('DOMContentLoaded', ensurePanel);
  }
})(typeof window !== 'undefined' ? window : this);

/* Forge 1.12.x SplashProgress: the original texture quads and drawBar layout,
 * rendered on Canvas2D instead of a second LWJGL display thread.
 * Layout adapted from Minecraft Forge, copyright (c) 2016-2020, LGPL-2.1.
 * See ../assets/splash/README.md for source and texture provenance. */
(function (global) {
  'use strict';
  var base = global.__forgejsConfig && global.__forgejsConfig.splashAssets;
  var doc = global.document;
  if (!base || !doc || !global.Image || !global.requestAnimationFrame || global.__forgejsSplash) return;
  var canvas = doc.createElement('canvas'), ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483646;pointer-events:none';
  canvas.setAttribute('aria-hidden', 'true');
  var active = true, title = false, complete = false, nativePainted = false, pendingPaint = false, frame, timer, started, images, glyphs;
  var stages = [ ['Loading', 'Reading mod JARs'], ['Construction', 'Constructing mods'],
    ['Pre-initialization', 'Initializing mods'], ['Initialization', 'Initializing mods'],
    ['Post-initialization', 'Finishing mod loading'], ['Loading', 'Completing startup'] ];
  var step = 0;
  var phase = {fetch:0, unzip:0, instance:1, preInit:2, init:3, postInit:4, loadComplete:5, phases:5};
  function close() {
    if (!active) return;
    active = false;
    if (frame != null) global.cancelAnimationFrame(frame);
    if (timer != null) global.clearTimeout(timer);
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
  }
  function attach() {
    if (!active || !nativePainted || !images || canvas.parentNode) return;
    (doc.body || doc.documentElement).appendChild(canvas);
    frame=global.requestAnimationFrame(draw);
  }
  function nativeSplashDrawn() {
    if (!active || pendingPaint || nativePainted) return;
    pendingPaint=true;
    // Leave a browser paint between the native draw and installing the overlay.
    frame=global.requestAnimationFrame(function () {
      frame=global.requestAnimationFrame(function () { nativePainted=true; attach(); });
    });
  }
  global.__forgejsSplash = { close:close, nativeSplashDrawn:nativeSplashDrawn, titleReady:function () { title=true; if (complete) close(); },
    finished:function () { complete=true; if (title) close(); }, progress:function (stage, detail) {
    if (Object.prototype.hasOwnProperty.call(phase, stage)) {
      step = Math.max(step, phase[stage]);
      if (phase[stage] === step && detail && stage !== 'phases') stages[step][1] = String(detail).slice(0,48);
    }
  } };
  function asset(name) {
    return new Promise(function (resolve, reject) {
      var image = new global.Image();
      image.crossOrigin = 'anonymous';
      image.onload = function () { resolve(image); };
      image.onerror = reject;
      image.src = new URL(name + '.png',base).href;
    });
  }
  function bitmapFont(source) {
    var atlas = doc.createElement('canvas');
    atlas.width = atlas.height = 128;
    var g = atlas.getContext('2d');
    g.drawImage(source,0,0);
    var pixels = g.getImageData(0,0,128,128).data, widths = [];
    for (var ch=0;ch<128;ch++) {
      var x=(ch%16)*8,y=(ch>>4)*8,w=7;
      search: for (;w>=0;w--) for (var row=0;row<8;row++) if (pixels[((y+row)*128+x+w)*4+3]) break search;
      widths[ch] = ch===32 ? 4 : Math.max(1,w+2);
    }
    g.globalCompositeOperation='source-in'; g.fillStyle='#000'; g.fillRect(0,0,128,128);
    return { atlas:atlas,widths:widths };
  }
  function text(value,x,y,centered) {
    var codes = Array.from(value,function (letter) { var n=letter.charCodeAt(0); return n<128?n:63; });
    if (centered) x-=codes.reduce(function (w,n) { return w+glyphs.widths[n]; },0);
    codes.forEach(function (n) {
      ctx.drawImage(glyphs.atlas,(n%16)*8,(n>>4)*8,8,8,x,y,16,16);
      x+=glyphs.widths[n]*2;
    });
  }
  function draw(now) {
    if (!active) return;
    if (started == null) started = now;
    var w = global.innerWidth, h = global.innerHeight, dpr = global.devicePixelRatio || 1;
    var pw=Math.max(1,Math.round(w*dpr)),ph=Math.max(1,Math.round(h*dpr));
    if (canvas.width!==pw || canvas.height!==ph) { canvas.width=pw; canvas.height=ph; }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
    var scale=Math.min(1,w/512,h/480);
    ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,scale);
    ctx.drawImage(images[0],-256,-256,512,512);
    text(stages[step].join(' - '),-200,70,false);
    ctx.fillStyle='#c0c0c0';ctx.fillRect(-200,90,400,20);
    ctx.fillStyle='#fff';ctx.fillRect(-199,91,398,18);
    ctx.fillStyle='#cb3d35';ctx.fillRect(-199,91,Math.floor(398*((complete ? stages.length : step)+1)/(stages.length+1)),18);
    text((complete ? stages.length : step)+'/'+stages.length,0,93,true);
    ctx.restore();
    var sprite=images[1].width, count=images[1].height/sprite;
    var index=Math.floor((now-started)*60/5000)%count;
    ctx.drawImage(images[1],0,index*sprite,sprite,sprite,w-sprite*scale,h-sprite*scale,sprite*scale,sprite*scale);
    frame=global.requestAnimationFrame(draw);
  }
  Promise.all([asset('mojang'),asset('forge'),asset('ascii')]).then(function (loaded) {
    if (!active) return;
    images=loaded;glyphs=bitmapFont(loaded[2]);
    attach();
  }).catch(close);
  if (global.__forgejsNativeSplashDrawn) nativeSplashDrawn();
  // Do not cover an unsupported client or a failed resource load indefinitely.
  timer=global.setTimeout(close,60000);
})(typeof window !== 'undefined' ? window : globalThis);
