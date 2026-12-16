/* ForgeJS epilogue — runs *inside* the client's own compiled script.
 *
 * The 1.12.2 page does not ship its classes as text in the HTML: it keeps them
 * in a text/plain script payload (id eagler-js-0), decompresses them with
 * eaglerDecode and evaluates the result with eaglerRunJS. So there is nothing
 * in the document to text-replace: an injected script element at the end of the
 * body runs in global scope and cannot see nmc_Minecraft, jl_String or any other
 * class, which is why injecting one and hoping is exactly the "nothing changed"
 * result.
 *
 * The launcher therefore splices this file into the decoded text, just before
 * the IIFE closes, and everything below is in the classes' own scope.
 *
 * What it installs: a Forge-shaped "Mods" button in the pause menu, placed in
 * the row Forge frees for "Open to LAN" — the only row this client leaves empty
 * — with a collision check so it never lands on "Invite". Clicking it is the
 * proof that code inside the client is running: the label changes and the
 * console records the click.
 *
 * This text is carried inside an HTML element and spliced into a function
 * body, so it stays plain: no template literals, no closing script tags.
 */
(function () {
  'use strict';

  /* Both logical server modes execute these same TeaVM symbols. Keep the
   * JAR runtime separate from the page, even in single-thread mode. */
  function singleplayer(global, bridge, worker) {
    var runtime = null;
    var collecting = null;
    var prepare = null;
    var prepared = false;
    bridge.useSingleplayerRuntime = function (value) { runtime = value; };
    bridge.queuePlayerPayload = function (channel, player, bytes) {
      if (!collecting) throw new Error('ForgeJS sendTo requires an active server event');
      if (player && player.$connection0) collecting.push({ channel: channel, connection: player.$connection0, bytes: bytes });
    };

    /* Native packet methods may suspend. Resume the same operation on the
     * same TeaVM thread before proceeding to the next packet or vanilla call. */
    function eventHook(original, event, entityIndex, after) {
      return function () {
        var thread = $rt_nativeThread(), state = null, result, item;
        if ($rt_resuming()) {
          state = thread.pop();
        } else if (runtime) {
          var target = arguments[entityIndex];
          if (target && target.$world0 && !target.$world0.$isRemote) {
            state = { args: arguments, packets: [], index: 0, step: 0, stage: after ? 0 : 1 };
          }
        }
        if (!state) {
          result = original.apply(null, arguments);
          if ($rt_suspending()) thread.push(null);
          return result;
        }
        if (state.stage === 0) {
          result = original.apply(null, state.args);
          if ($rt_suspending()) { thread.push(state); return; }
          state.stage = 1;
        }
        if (state.stage === 1) {
          var entity = state.args[entityIndex];
          if (runtime && entity && entity.$world0 && !entity.$world0.$isRemote) {
            var previous = collecting;
            collecting = state.packets;
            try {
              state.canceled = runtime.bus.postFromClient(runtime.makeEvent(event,
                after ? { player: entity } : { entity: entity }));
            } finally { collecting = previous; }
          }
          state.stage = 2;
        }
        if (state.stage === 2) {
          while (state.index < state.packets.length) {
            item = state.packets[state.index];
            if (state.step === 0) {
              var bytes = inb_Unpooled_buffer0($rt_createByteArrayFromData(new Int8Array(item.bytes)), item.bytes.length);
              if ($rt_suspending()) { thread.push(state); return; }
              bytes.$writerIndex1 = item.bytes.length;
              item.packet = nmnps_SPacketCustomPayload__init_($rt_str(item.channel), nmn_PacketBuffer__init_(bytes));
              state.step = 1;
            }
            nmn_NetHandlerPlayServer_sendPacket(item.connection, item.packet);
            if ($rt_suspending()) { thread.push(state); return; }
            state.index++;
            state.step = 0;
          }
          state.stage = 3;
        }
        if (after || state.canceled) return;
        result = original.apply(null, state.args);
        if ($rt_suspending()) thread.push(state);
        return result;
      };
    }

    if (typeof nme_EntityLivingBase_onUpdate !== 'function' ||
        typeof nmsm_ServerConfigurationManager_initializeConnectionToPlayer !== 'function') return;
    nme_EntityLivingBase_onUpdate = eventHook(nme_EntityLivingBase_onUpdate,
      'net.minecraftforge.event.entity.living.LivingEvent$LivingUpdateEvent', 0, false);
    nmsm_ServerConfigurationManager_initializeConnectionToPlayer = eventHook(
      nmsm_ServerConfigurationManager_initializeConnectionToPlayer,
      'net.minecraftforge.fml.common.gameevent.PlayerEvent$PlayerLoggedInEvent', 2, true);

    if (worker) {
      var listen = nlessit_WorkerMain_setOnMessage$js_body$_3;
      var starting = false;
      nlessit_WorkerMain_setOnMessage$js_body$_3 = function (start) {
        listen(function (message) {
          if (starting) return;
          starting = true;
          if (!global.__forgejsServerReady) {
            try { global.importScripts.apply(global, global.__forgejsConfig.workerScripts); }
            catch (error) { global.console.error('[forgejs] integrated worker loading failed', error); }
          }
          Promise.resolve(global.__forgejsServerReady).catch(function (error) {
            global.console.error('[forgejs] integrated worker loading failed', error);
          }).then(function () { start(message); });
        });
      };
      return;
    }

    bridge.prepareSingleplayer = function (load) { prepare = load; };
    var start = nlesi_ClientPlatformSingleplayer_startIntegratedServer;
    nlesi_ClientPlatformSingleplayer_startIntegratedServer = function (forced) {
      var thread = $rt_nativeThread();
      if ($rt_resuming()) {
        var gate = thread.pop();
        if (gate) { forced = gate.forced; thread.status = 0; }
      } else if (thread && prepare && !prepared && (forced ||
          (nleit_TeaVMClientConfigAdapter_instance && nleit_TeaVMClientConfigAdapter_instance.$singleThreadMode))) {
        thread.suspend(function (resume) {
          Promise.resolve().then(prepare).catch(function (error) {
            console.error('[forgejs] singleplayer loading failed', error);
          }).then(function () { prepared = true; resume(); });
        });
        thread.push({ forced: forced });
        return;
      }
      var result = start(forced);
      if ($rt_suspending()) thread.push(null);
      return result;
    };

    var inline = nlesi_ClientPlatformSingleplayer_loadIntegratedServerSourceInline$js_body$_5;
    nlesi_ClientPlatformSingleplayer_loadIntegratedServerSourceInline$js_body$_5 = function (script, suffix) {
      var config = global.__forgejsConfig;
      if (!config || !config.workerScripts || !config.jars || !config.jars.length || !script.text) return inline(script, suffix);
      var settings = { __forgejsConfig: config, __forgejsMods: global.__forgejsMods,
        __forgejsModClass: global.__forgejsModClass, __forgejsIntegratedWorker: true };
      return new $rt_globals.Blob(['Object.assign(self,' + JSON.stringify(settings) + ');\n',
        script.text, suffix], { type: 'text/javascript;charset=utf8' });
    };
  }

  if (typeof window === 'undefined') {
    if (typeof self !== 'undefined' && self.__forgejsIntegratedWorker) {
      try {
        var serverBridge = self.forgejsClient = {
          lookup: function (name) { try { return eval(name); } catch (error) { return null; } },
          deobf: function () { return nleit_TeaVMRuntimeDeobfuscator_getAllClasses(); }
        };
        singleplayer(self, serverBridge, true);
      } catch (error) { self.console.error('[forgejs] integrated worker loading failed', error); }
    }
    return;
  }

  /* ?forgejs=0 launches the client with none of this spliced code running.
   *
   * It exists for one question, the one a launch that stops on the splash screen
   * cannot answer from inside: is the hang this file at all? Every wrapper below is
   * on a client method, and a wrapper is the only way code in here can stop a launch.
   * One launch with the word off says yes or no, and says it without a new build. */
  try {
    var off = null;
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('forgejs') === '0') off = '?forgejs=0';
    } catch (e1) { /* no URLSearchParams */ }
    /* ...and from storage, because the game does not run at an address you can edit:
     * the launcher evaluates it inside this document from a blob: URL, and a query
     * string appended to one of those is a file that does not exist. The origin is
     * still the site's, so one line in the launcher's console reaches every launch:
     *   localStorage.setItem('potato.forgejs', '0')   -> none of this runs
     *   localStorage.removeItem('potato.forgejs')     -> back to normal
     * One switch for connected textures alone, because that seam writes into the client's
     * own atlas: localStorage.setItem('potato.ctmpixels', '0') stops the writing and
     * leaves only the registration.
     */
    if (!off) {
      try {
        if (window.localStorage && window.localStorage.getItem('potato.forgejs') === '0') off = 'potato.forgejs=0';
      } catch (e2) { /* a blocked storage: the URL word still works */ }
    }
    if (off) {
      if (window.console) window.console.log('[forgejs] ' + off + ' — none of the page layer is running');
      return;
    }
  } catch (e0) { /* nothing to decide: run normally */ }

  /* This text is spliced into the client's own script, at the end of its
   * function body: an exception here would propagate out of the client's
   * startup and take the launch with it. So the whole epilogue is a
   * guarded block — a broken button must cost the button, not the game. */
  try {

  var B = window.forgejsBridge = window.forgejsBridge || {};
  B.v = 2;
  B.ok = false;
  B.error = null;
  B.state = { tries: 0, added: false, where: null, how: null, geometry: null, handler: null, clicks: 0, screens: 0, menuOpen: false, modsCount: 0, hooks: 0, when: null };
  try { B.state.modsCount = (window.__forgejsMods || []).length; } catch (e) { /* no list carried */ }

  function fail(where, e) {
    B.error = where + ': ' + (e && e.message ? e.message : String(e));
    if (window.console) window.console.warn('[forgejs] ' + B.error);
  }

  /* ---------- the client's own objects ---------- */

  /* READ THE FIELD. DO NOT CALL getMinecraft().
   *
   * TeaVM compiles a Java method that can suspend into a resumable function:
   * it checks $rt_resuming(), and when a class initializer it calls suspends it
   * does $rt_nativeThread().push($ptr) and returns, expecting the scheduler to
   * resume it. That push lands on whichever thread the runtime currently thinks
   * is running — the game's. Called from a setInterval callback, it therefore
   * corrupts the cooperative scheduler: the client's own pending class init is
   * never resumed, and the next log line dies on a null static
   * (java.util.Date.setTime on a null instance, inside Logger.log, at startup).
   *
   * In this build the instance is a plain static (nmc_Minecraft_theMinecraft),
   * so reading it costs nothing and cannot suspend. A getter is only called if
   * its source shows no scheduler machinery — a plain function in some other
   * build might be fine, this one is not. */
  function isResumable(fn) {
    try { return typeof fn === 'function' && String(fn).indexOf('$rt_resuming') >= 0; } catch (e) { return true; }
  }

  function mc() {
    try {
      if (typeof nmc_Minecraft_theMinecraft !== 'undefined' && nmc_Minecraft_theMinecraft) {
        return nmc_Minecraft_theMinecraft;
      }
    } catch (e) { /* empty */ }
    try {
      if (typeof nmc_Minecraft !== 'undefined' && nmc_Minecraft.$theMinecraft) return nmc_Minecraft.$theMinecraft;
    } catch (e) { /* empty */ }
    try {
      if (typeof nmc_Minecraft_getMinecraft === 'function' && !isResumable(nmc_Minecraft_getMinecraft)) {
        return nmc_Minecraft_getMinecraft();
      }
    } catch (e) { /* empty */ }
    return null;
  }

  /* Two names exist for every class: TeaVM's own function name (nmcg_GuiIngameMenu)
   * and the Java binary name in $meta.name (net.minecraft.client.gui.GuiIngameMenu).
   * Neither is the other, and the build decides which one is present, so a check
   * that compares against a single spelling is a check that silently never fires. */
  function tn(o) {
    try {
      if (!o) return '';
      var m = o.constructor && o.constructor.$meta;
      if (m && m.name) return m.name;
      return (o.constructor && o.constructor.name) || '';
    } catch (e) { return ''; }
  }

  function rawName(o) {
    try {
      if (!o) return '';
      return (o.constructor && o.constructor.name) || '';
    } catch (e) { return ''; }
  }

  function isPauseMenu(o) {
    var names = [tn(o), rawName(o)];
    for (var i = 0; i < names.length; i++) {
      if (!names[i]) continue;
      /* net.minecraft.client.gui.GuiIngameMenu, nmcg_GuiIngameMenu, GuiIngameMenu */
      if (/(^|[.\/])nmcg_GuiIngameMenu$/.test(names[i])) return true;
      if (/(^|[.\/])GuiIngameMenu$/.test(names[i])) return true;
    }
    return false;
  }

  /* The title screen is a screen like any other: same GuiScreen machinery, same
   * button list, so the same Mods button can live there. A launcher that only
   * appears once you are in a world is a launcher you cannot reach before it. */
  function isTitleScreen(o) {
    var names = [tn(o), rawName(o)];
    for (var i = 0; i < names.length; i++) {
      if (!names[i]) continue;
      if (/(^|[.\/])nmcg_GuiMainMenu$/.test(names[i])) return true;
      if (/(^|[.\/])GuiMainMenu$/.test(names[i])) return true;
    }
    return false;
  }

  /* java.lang.String is an object with $characters.data, not a JS string: the
   * v1 demo of this button crashed the client by assigning a JS string to
   * $displayString and letting FontRenderer.getStringWidth read .data off it. */
  function cstr(js, donor) {
    var dch = donor.$characters;
    if (!dch || !dch.data) throw new Error('donor is not a jl_String');
    var i, Ctor = Uint16Array;
    try { if (dch.data.constructor && dch.data.constructor !== Array) Ctor = dch.data.constructor; } catch (e) { /* Uint16Array */ }
    var buf = new Ctor(js.length);
    for (i = 0; i < js.length; i++) buf[i] = js.charCodeAt(i) & 0xFFFF;
    var ca = Object.create(Object.getPrototypeOf(dch));
    Object.keys(dch).forEach(function (k) { ca[k] = dch[k]; });
    ca.data = buf;
    var o = Object.create(Object.getPrototypeOf(donor));
    Object.keys(donor).forEach(function (k) { o[k] = donor[k]; });
    o.$characters = ca;
    o.$hashCode = 0;
    return o;
  }

  function arrOf(list) {
    return (list.$array1 && list.$array1.data) || list.$array1 || list.$array;
  }

  function overlaps(a, ax, ay, aw, ah) {
    return ax < (a.$xPosition2 | 0) + (a.$width19 | 0) && ax + aw > (a.$xPosition2 | 0)
        && ay < (a.$yPosition | 0) + (a.$height21 | 0) && ay + ah > (a.$yPosition | 0);
  }

  B.mc = mc;
  B.tn = tn;
  B.isPauseMenu = isPauseMenu;
  B.isTitleScreen = isTitleScreen;
  B.isResumable = isResumable;
  B.str = cstr;

  /* ---------- the button ---------- */

  var ID = 4244;

  /* $buttonList is a java.util.List, not a JS array with a push(). TeaVM keeps
   * it as a size field plus a backing array, and only some of its methods survive
   * compilation with arities that make sense from outside. Nothing about that is
   * guaranteed, so every route is tried and the one that worked is reported:
   * a silently failed append is the "nothing changed" launch all over again. */
  function appendButton(list, arr, n, b) {
    /* the compiled java.util.ArrayList, as the client calls it itself:
     * ju_ArrayList_add(list, item). It is a plain function in this scope. */
    var clientFns = [];
    try { if (typeof ju_ArrayList_add === 'function') clientFns.push(ju_ArrayList_add); } catch (e) { /* not this build */ }
    try { if (typeof jl_ArrayList_add === 'function') clientFns.push(jl_ArrayList_add); } catch (e) { /* not this build */ }
    for (var c = 0; c < clientFns.length; c++) {
      try {
        clientFns[c](list, b);
        var now = arrOf(list);
        if ((list.$size0 | 0) > n && now && now[n] === b) return 'ju_ArrayList_add';
      } catch (e) { /* fall through to the guesses below */ }
    }
    var names = ['add', 'add0', 'add1', 'add2', '$add', 'push'];
    var i, fn, bigger, wrap;
    for (i = 0; i < names.length; i++) {
      fn = list[names[i]];
      /* one argument only: the (index, element) overload would write over slot 0 */
      if (typeof fn === 'function' && fn.length === 1) {
        try {
          fn.call(list, b);
          if ((list.$size0 | 0) > n || (arrOf(list) || []).indexOf(b) >= 0) {
            return 'list.' + names[i];
          }
        } catch (e) { /* try the next route */ }
      }
    }
    /* TeaVM keeps object arrays as plain JS arrays, and those grow by
     * assignment whether or not the size field had spare capacity. No realm
     * check here: instanceof Array is false for anything from another
     * frame, so the test is whether the write took. */
    try {
      arr[n] = b;
      if (arr[n] === b) { list.$size0 = n + 1; return 'array slot ' + n; }
    } catch (e) { /* fall through */ }
    /* a typed backing array cannot hold objects: rebuild it one longer anyway,
     * so the append fails visibly rather than silently changing nothing */
    try {
      var Ctor = arr.constructor;
      if (!Array.isArray(arr) && typeof Ctor === 'function') {
        bigger = new Ctor(n + 1);
        for (i = 0; i < n; i++) bigger[i] = arr[i];
        bigger[n] = b;
        wrap = Object.create(Object.getPrototypeOf(list.$array1));
        Object.keys(list.$array1).forEach(function (k) { wrap[k] = list.$array1[k]; });
        wrap.data = bigger;
        list.$array1 = wrap;
        list.$size0 = n + 1;
        return 'grown backing array ' + n + '->' + (n + 1);
      }
    } catch (e) { /* fall through */ }
    return null;
  }

  function addButton(screen) {
    var list = screen.$buttonList;
    if (!list) return 'no button list';
    var arr = arrOf(list);
    var n = list.$size0 | 0;
    if (!arr || !n) return 'empty button list';

    for (var q = 0; q < n; q++) {
      if (arr[q] && arr[q].$id1 === ID) { B.state.added = true; return 'already there'; }
    }

    var donor = arr[0];
    if (!donor || !donor.$displayString || !donor.$displayString.$characters) return 'no donor button';

    var W = screen.$width7 | 0;
    var H = screen.$height10 | 0;
    if (!(W > 0 && H > 0)) {
      /* the screen's size fields are the ones this build uses; if a rebuild
       * renumbers them, the canvas is still the truth about the viewport */
      var cv = null;
      try { cv = window.document && window.document.querySelector ? window.document.querySelector('canvas') : null; } catch (e) { /* none */ }
      W = (cv && cv.width) || window.innerWidth || 854;
      H = (cv && cv.height) || window.innerHeight || 480;
      B.state.geometry = 'canvas';
    }
    var left = (W / 2 | 0) - 100;
    var right = (W / 2 | 0) + 2;
    var row = function (v) { return ((H / 4 | 0) + v) - 16; };

    /* Forge's own modoptions slot is the right half of the Options row, which
     * this client has already given to "Invite"; the row Forge frees for
     * "Open to LAN" (full width, above Options) is free unless the server-info
     * button is on. Same preference order as the ported menu, for the same
     * reason: two buttons in one cell means the earlier one wins the click. */
    var candidates = [
      { x: left, y: row(72), w: 200, h: 20, tag: 'forge-lan-row' },
      { x: right, y: row(96), w: 98, h: 20, tag: 'forge-modoptions' }
    ];

    /* Forge's own title-screen patch: a 200-wide row that has no sibling gets split
     * in two, and the mods button takes one half. That is *exactly* what Forge does
     * to the "Minecraft Realms" row, and it is why a modded 1.12.2 title screen has
     * "Mods" inside the menu instead of under it. The two top rows are the game
     * itself and are never split; a row that already has a sibling is left alone. */
    var split = null;
    if (isTitleScreen(screen)) {
      var topTwo = [];
      var k;
      for (k = 0; k < n; k++) {
        if (arr[k] && arr[k].$visible0) topTwo.push(arr[k].$yPosition | 0);
      }
      topTwo.sort(function (a, b) { return a - b; });
      var floor = topTwo.length > 1 ? topTwo[1] : -1;
      for (k = 0; k < n; k++) {
        var cand = arr[k];
        if (!cand || !cand.$visible0) continue;
        if ((cand.$width19 | 0) < 190) continue;
        var cy = cand.$yPosition | 0;
        if (cy <= floor) continue;
        var alone = true;
        for (var m = 0; m < n; m++) {
          var other = arr[m];
          if (!other || other === cand || !other.$visible0) continue;
          if (overlaps(other, 0, cy, W, cand.$height21 | 0)) { alone = false; break; }
        }
        if (alone) split = cand;          /* the last one: Credits, below the logo */
      }
      if (split) {
        split.$xPosition2 = right;        /* the client's button keeps the right half */
        split.$width19 = 98;
        candidates.unshift({ x: left, y: split.$yPosition | 0, w: 98, h: 20, tag: 'forge-split-row' });
      }
    }

    /* Where the last row ends, and where a half-width button sits, decide the rest.
     * A launcher may not cover what the client drew — on the title screen the logo
     * lives above the buttons, so "somewhere free near the top" is the logo. */
    var lowest = 0;
    var halfRows = [];
    var i;
    for (i = 0; i < n; i++) {
      var b0 = arr[i];
      if (!b0 || !b0.$visible0) continue;
      var by = b0.$yPosition | 0, bh = b0.$height21 | 0, bw = b0.$width19 | 0, bx = b0.$xPosition2 | 0;
      if (by + bh > lowest) lowest = by + bh;
      /* the right half of a row, like Forge's Realms slot: its left half is free */
      if (bw === 98 && bx === right) halfRows.push({ x: left, y: by, w: 98, h: 20, tag: 'half-row-partner' });
    }

    /* 1. the left half of a half-width row (the vanilla Forge "Mods" position) */
    for (i = 0; i < halfRows.length; i++) candidates.push(halfRows[i]);
    /* 2. a row of our own, under everything the client drew */
    if (lowest + 8 + 20 <= H - 2) {
      candidates.push({ x: left, y: lowest + 8, w: 200, h: 20, tag: 'below-the-menu' });
    }
    /* 3. and only then a search: the first column-aligned cell *below* the menu
     * with nothing in it. Off the edge is not an option. */
    (function () {
      var w = 98, h = 20, y1 = H - h - 4;
      var xs = [right, left];
      for (var y = lowest + 8; y <= y1; y += 24) {
        for (var xi = 0; xi < xs.length; xi++) {
          var x = xs[xi], clash = false;
          for (var j = 0; j < n; j++) {
            if (arr[j] && arr[j].$visible0 && overlaps(arr[j], x, y, w, h)) { clash = true; break; }
          }
          if (!clash && x + w <= W) { candidates.push({ x: x, y: y, w: w, h: h, tag: 'free-cell' }); return; }
        }
      }
    })();

    var pick = null;
    for (var ci = 0; ci < candidates.length && !pick; ci++) {
      var c = candidates[ci];
      if (c.x < 0 || c.y < 0 || c.x + c.w > W || c.y + c.h > H) continue;   /* off the menu */
      var clash = null;
      for (var i = 0; i < n; i++) {
        if (arr[i] && arr[i].$visible0 && overlaps(arr[i], c.x, c.y, c.w, c.h)) { clash = arr[i]; break; }
      }
      if (!clash) pick = c;
      else if (window.console) {
        window.console.log('[forgejs] slot ' + c.tag + ' is taken by id ' + clash.$id1);
      }
    }
    if (!pick) return 'every slot is occupied';

    var b = Object.create(Object.getPrototypeOf(donor));
    Object.keys(donor).forEach(function (k) { b[k] = donor[k]; });
    b.$id1 = ID;
    b.$displayString = cstr('Mods', donor.$displayString);
    b.$leftIcon = null;
    b.$rightIcon = null;
    b.$leftIconAspect = 0;
    b.$rightIconAspect = 0;
    b.$enabled1 = 1;
    b.$visible0 = 1;
    b.$hovered = 0;
    b.$xPosition2 = pick.x;
    b.$yPosition = pick.y;
    b.$width19 = pick.w;
    b.$height21 = pick.h;

    var how = appendButton(list, arr, n, b);
    if (!how) return 'could not append';
    B.state.how = how;

    /* GuiScreen.mouseClicked dispatches as $this.$actionPerformed(button) —
     * TeaVM's wrapped Java method. Patching actionPerformed (no $) on this
     * object does nothing at all: that property is not the one being called. */
    var key = (typeof screen.$actionPerformed === 'function') ? '$actionPerformed' : 'actionPerformed';
    var origAction = screen[key];
    screen[key] = function (btn) {
      if (btn && btn.$id1 === ID) {
        B.state.clicks++;
        /* the menu itself is DOM, built by the loader (window.forgejsUI): drawing a
         * screen from here would mean calling the client's font and rect renderers,
         * which are resumable and unsafe to call from a plain click handler. */
        var opened = false;
        try {
          if (window.forgejsUI && window.forgejsUI.openOverlay) {
            opened = window.forgejsUI.openOverlay('mods');
          } else if (window.forgejsUI && window.forgejsUI.openMods) {
            opened = window.forgejsUI.openMods();
          }
        } catch (e) { fail('open mods', e); }
        B.state.menuOpen = !!opened;
        if (window.console) {
          window.console.log('%c[forgejs] Mods clicked — ' + (opened
            ? 'menu opened (' + (B.state.modsCount || 0) + ' mods listed)'
            : 'no menu to open: window.forgejsUI is missing'), 'color:#29c;font-weight:bold');
        }
        return;
      }
      if (window.console) window.console.log('[forgejs] click id=' + (btn && btn.$id1));
      return origAction ? origAction.call(this, btn) : undefined;
    };

    B.state.added = true;
    B.state.where = pick.tag;
    B.state.handler = key;
    if (window.console) {
      window.console.log('%c[forgejs] Mods button added into ' + pick.tag
        + ' at ' + pick.x + ',' + pick.y + ' (' + W + 'x' + H + ', ' + how + ')',
        'color:#29c;font-weight:bold');
    }
    return 'added';
  }

  /* ---------- wait for the pause menu ---------- */

  var timer = setInterval(function () {
    B.state.tries++;
    var m = mc();
    if (!m) {
      if (B.state.tries === 40) fail('client', new Error('Minecraft instance not found'));
      return;
    }
    B.ok = true;
    var screen = m.$currentScreen;
    if (!screen) return;
    /* the pause menu and the title screen: the two places a person looks for a
     * mod list before they have a world open */
    if (!isPauseMenu(screen) && !isTitleScreen(screen)) return;
    B.state.screens++;
    try {
      var result = addButton(screen);
      /* Never stop watching. The client builds a fresh GuiIngameMenu every time
       * the pause menu opens (displayInGameMenu does new GuiIngameMenu), so a
       * one-shot install would give the button on the first pause and take it
       * away on every later one. Re-adding to a screen that already has it is a
       * no-op: addButton looks for the id first. */
      if (result !== 'added' && result !== 'already there' && B.state.tries % 20 === 0) {
        fail('menu', new Error(result));
      }
    } catch (e) {
      fail('menu', e);
    }
  }, 400);

  /* ---------- add it before the screen is drawn ----------
   *
   * The poll below is a repair path, not the install path. It can only notice a screen after the
   * client has built and painted it, so the button — and the row it splits on the title screen —
   * appears a moment after the menu does. That gap is the patch announcing itself.
   *
   * So the button is added from inside the screen's own initGui: the method the client calls to
   * build the button list, before the first frame that contains the screen. The two screens are
   * named because TeaVM dispatch reads the prototype, not a global name, and only these two are
   * ever given the button.
   *
   * initGui is a resumable function, so the wrapper does its work after the original has run and
   * swallows anything it throws: a button that cannot be added must cost the button.
   */
  /* Preserve the native Edit Profile (4) and Credits (14) slots. */
  function installFriendsButton(screen) {
    if (!isTitleScreen(screen) || !screen.$buttonList) return;
    var buttons = arrOf(screen.$buttonList);
    for (var j = 0; buttons && j < screen.$buttonList.$size0; j++) {
      var button = buttons[j];
      if (button && button.$id1 === 4) button.$displayString = cstr('Friends', button.$displayString);
      if (button && button.$id1 === 14) button.$displayString = cstr('Realms', button.$displayString);
    }
    if (screen.__potatoFriendsAction) return;
    var action = screen.$actionPerformed;
    if (typeof action !== 'function') return;
    screen.__potatoFriendsAction = true;
    screen.$actionPerformed = function (button) {
      if (button && (button.$id1 === 4 || button.$id1 === 14) && window.forgejsUI && window.forgejsUI.openOverlay) {
        window.forgejsUI.openOverlay(button.$id1 === 14 ? 'realms' : 'friends');
        return;
      }
      return action.apply(this, arguments);
    };
  }

  var INVITE_ID = 4245;
  function installInviteButton(screen) {
    if (!isPauseMenu(screen)) return;
    var list = screen.$buttonList, arr = list && arrOf(list);
    if (!arr || !list.$size0) return;
    var n = list.$size0, donor = arr[0], width = 94, x = (screen.$width7 | 0) - width - 6;
    var y = (screen.$height10 / 2 | 0) - 10;
    if (!donor || !donor.$displayString || x < 0 || y < 0) return;
    for (var i = 0; i < n; i++) {
      if (arr[i] && (arr[i].$id1 === INVITE_ID || (arr[i].$visible0 && overlaps(arr[i], x, y, width, 20)))) return;
    }
    var b = Object.create(Object.getPrototypeOf(donor));
    Object.keys(donor).forEach(function (key) { b[key] = donor[key]; });
    b.$id1 = INVITE_ID;
    b.$displayString = cstr('Invite Friends', donor.$displayString);
    b.$xPosition2 = x; b.$yPosition = y; b.$width19 = width; b.$height21 = 20;
    b.$leftIcon = b.$rightIcon = null; b.$visible0 = b.$enabled1 = 1; b.$hovered = 0;
    if (!appendButton(list, arr, n, b) || screen.__potatoInviteAction) return;
    var action = screen.$actionPerformed;
    screen.__potatoInviteAction = true;
    screen.$actionPerformed = function (button) {
      if (button && button.$id1 === INVITE_ID && window.forgejsUI) return void window.forgejsUI.openOverlay('invite');
      return action.apply(this, arguments);
    };
  }

  var WHITELIST_ID = 4246;
  var LAN_WHITELIST_KEY = 'potato.forgejs.lanWhitelist';
  var lanAllowed = null;
  var lanWhitelistHooked = false;
  function readLANWhitelist() {
    try {
      var value = JSON.parse(window.localStorage.getItem(LAN_WHITELIST_KEY) || 'null');
      if (value && Array.isArray(value.names)) return { enabled: value.enabled === true,
        names: value.names.filter(function (name) { return typeof name === 'string' && /^[A-Za-z0-9_]{1,16}$/.test(name); }).slice(0, 128) };
    } catch (e) { /* No valid saved configuration. */ }
    return { enabled: false, names: [] };
  }
  function writeLANWhitelist(enabled, names) {
    if (!Array.isArray(names) || names.length > 128 || names.some(function (name) {
      return typeof name !== 'string' || !/^[A-Za-z0-9_]{1,16}$/.test(name);
    })) return false;
    try { window.localStorage.setItem(LAN_WHITELIST_KEY, JSON.stringify({ enabled: enabled === true, names: names })); }
    catch (e) { return false; }
    var game = mc(), screen = game && game.$currentScreen;
    if (screen && screen.__potatoWhitelistButton) labelLANWhitelistButton(screen.__potatoWhitelistButton);
    return true;
  }
  function snapshotLANWhitelist() {
    var config = readLANWhitelist();
    lanAllowed = config.enabled ? new Set(config.names.map(function (name) { return name.toLowerCase(); })) : null;
  }
  function lanLoginName(data) {
    if (Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return null;
    var bytes = new Uint8Array(data);
    // This build sends one uncompressed login frame: fragment flag 0, login-start id 0,
    // a VarInt-length ASCII username (at most 16), then the skin/profile payload.
    if (bytes.length < 4 || bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] < 1 || bytes[2] > 16 || bytes.length < 3 + bytes[2]) return null;
    var name = '';
    for (var i = 0; i < bytes[2]; i++) name += String.fromCharCode(bytes[3 + i]);
    return /^[A-Za-z0-9_]{1,16}$/.test(name) ? name.toLowerCase() : null;
  }
  function rejectLANLogin(peer) {
    var channel = peer && peer.$dataChannel0;
    if (!channel || channel.readyState !== 'open') return;
    // Native uncompressed LOGIN Disconnect packet (frame flag 0, packet id 0).
    var reason = JSON.stringify({ text: 'You are not white-listed on this server!' });
    var packet = new Uint8Array(3 + reason.length);
    packet[2] = reason.length;
    for (var i = 0; i < reason.length; i++) packet[3 + i] = reason.charCodeAt(i);
    try { channel.send(packet.buffer); } catch (e) { /* Still close the peer. */ }
    setTimeout(function () { try { channel.close(); } catch (e) { /* Already closed. */ } }, 500);
  }
  function installLANWhitelist() {
    var admitted = new WeakMap();
    // The receive event is common to the worker's fast IPC path and the buffered
    // LAN peer path. Guard before either can deliver a login to the server.
    lanWhitelistHooked = C.wrapMethod('nlei_PlatformWebRTC$LANPeer$lambda$new$4$lambda$_12_1', '$handleEvent$exported$0', function (original) {
      return function (event) {
        if (!$rt_resuming()) {
          var peer = this.$_096;
          if (peer) {
            if (admitted.get(peer) === false) return;
            if (lanAllowed && !admitted.has(peer)) {
              var name = lanLoginName(event && event.data);
              var allowed = name !== null && lanAllowed.has(name);
              admitted.set(peer, allowed);
              if (!allowed) { rejectLANLogin(peer); return; }
            }
          }
        }
        return original.apply(this, arguments);
      };
    }) === 'wrapped';
    if (lanWhitelistHooked) {
      C.readLANWhitelist = readLANWhitelist;
      C.writeLANWhitelist = writeLANWhitelist;
    }
  }
  function labelLANWhitelistButton(button) {
    var config = readLANWhitelist();
    button.$displayString = cstr(config.enabled ? 'Whitelist: ON (' + config.names.length + ')' : 'Whitelist: OFF', button.$displayString);
  }
  function installWhitelistButton(screen) {
    if (!lanWhitelistHooked) return;
    var list = screen.$buttonList, hidden = screen.$buttonHiddenToggle;
    var buttons = list && arrOf(list);
    if (!hidden || !buttons) return;
    for (var i = 0; i < list.$size0; i++) if (buttons[i] && buttons[i].$id1 === WHITELIST_ID) return;
    var b = Object.create(Object.getPrototypeOf(hidden));
    Object.keys(hidden).forEach(function (key) { b[key] = hidden[key]; });
    var center = screen.$width7 / 2 | 0;
    b.$id1 = WHITELIST_ID;
    labelLANWhitelistButton(b);
    hidden.$xPosition2 = center - 150;
    b.$xPosition2 = center + 5;
    if (!appendButton(list, buttons, list.$size0, b)) { hidden.$xPosition2 = center - 75; return; }
    screen.__potatoWhitelistButton = b;
    if (screen.__potatoWhitelistAction) return;
    var action = screen.$actionPerformed;
    screen.__potatoWhitelistAction = true;
    screen.$actionPerformed = function (button) {
      if (button && button.$id1 === WHITELIST_ID && window.forgejsUI) return void window.forgejsUI.openOverlay('whitelist');
      return action.apply(this, arguments);
    };
  }

  function installFriendConnection() {
    var lanHidden = true;
    C.wrap('nlesl_LANServerController_shareToLAN', function (original) {
      return function (progress, name, hidden) {
        if (!$rt_resuming()) { lanHidden = !!hidden; snapshotLANWhitelist(); }
        return original.apply(this, arguments);
      };
    });
    C.friendLAN = function () {
      var m = mc(), relay = nlesl_LANServerController_lanRelaySocket;
      var code = nlesl_LANServerController_currentCode;
      if (!m || !m.$world || !m.$player || !relay || relay.$failed || !code) return null;
      var socket = relay.$sock && relay.$sock.$sock1;
      if (!socket || socket.readyState !== 1 || !relay.$uri) return null;
      return { endpoint: $rt_ustr(relay.$uri), code: $rt_ustr(code), hidden: lanHidden };
    };
    C.friendServer = function () {
      var m = mc();
      var server = m && m.$currentServerData;
      var handler = m && m.$world && m.$player && m.$player.$connection;
      var network = handler && handler.$netManager0;
      // ServerData is menu metadata. The active PLAY socket is the source of truth.
      // A server's cookie preference is not part of its URL and is never shared.
      if (!server || server.$hideAddress0 || !handler || handler.$isIntegratedServer
          || !(network instanceof nles_WebSocketNetworkManager)) return null;
      var socket = network.$webSocketClient && network.$webSocketClient.$sock1;
      return socket && socket.readyState === 1 && typeof socket.url === 'string' ? socket.url : null;
    };
    var pending = null;
    function finish(task, ok) {
      pending = null;
      task.resolve(ok);
    }
    function connectOnTick(task) {
      if (task.code) {
        if (!task.lan) task.lan = new nlesg_GuiScreenLANConnecting;
        if (task.phase === 0) {
          nmcg_GuiScreen__init_(task.lan);
          if ($rt_suspending()) return;
          task.lan.$parent5 = task.parent;
          task.lan.$code1 = $rt_str(task.code);
          task.lan.$relay = nlesr_RelayServer__init_2($rt_str(task.endpoint), $rt_str('Friend relay'), 0);
          task.phase = 1;
        }
        nmc_Minecraft_displayGuiScreen(task.game, task.lan);
        if (!$rt_suspending()) finish(task, task.game.$currentScreen === task.lan);
        return;
      }
      if (task.phase === 0) {
        if (!task.multiplayer) task.multiplayer = new nmcg_GuiMultiplayer;
        nmcg_GuiMultiplayer__init_(task.multiplayer, task.parent);
        if ($rt_suspending()) return;
        task.multiplayer.$mc1 = task.game;
        task.phase = 1;
      }
      if (task.phase === 1) {
        if (!task.server) task.server = new nmcm_ServerData;
        nmcm_ServerData__init_(task.server, $rt_str('Friend server'), $rt_str(task.endpoint), 0);
        if ($rt_suspending()) return;
        task.server.$enableCookies = 0;
        task.phase = 2;
      }
      nmcg_GuiMultiplayer_connectToServer(task.multiplayer, task.server);
      if (!$rt_suspending()) finish(task, task.game.$currentScreen !== task.parent);
    }
    // The compiled runTick caller already suspends/resumes around this virtual method.
    // Starting a separate TeaVM thread can collide with the single VSync waiter.
    var hooked = C.wrapMethod('nmcg_GuiMainMenu', '$updateScreen', function (original) {
      return function () {
        var task = pending;
        var thread = $rt_nativeThread();
        if (!task || !thread || this !== task.parent || (task.thread && task.thread !== thread)
            || (!task.thread && $rt_resuming())) return original.apply(this, arguments);
        if (!task.thread) {
          clearTimeout(task.timeout);
          task.thread = thread;
        }
        try { connectOnTick(task); }
        catch (e) { finish(task, false); fail('connect to friend', e); }
      };
    }) === 'wrapped';
    C.canJoinFriend = function () {
      var m = mc();
      return hooked && !pending && !!m && isTitleScreen(m.$currentScreen);
    };
    C.joinFriend = function (endpoint, code) {
      if (!C.canJoinFriend()) return Promise.resolve(false);
      var m = mc();
      return new Promise(function (resolve) {
        var task = pending = { game: m, parent: m.$currentScreen, endpoint: endpoint, code: code, phase: 0, resolve: resolve };
        task.timeout = setTimeout(function () {
          if (pending === task && !task.thread) finish(task, false);
        }, 5000);
      });
    };
  }

  // Run native world IO on Minecraft's existing resumable tick thread. The
  // worker acknowledgements are consumed by normal intervening ticks.
  function installCrispWorldQueue() {
    var task = null, local = null;
    function complete(value) {
      var done = task; task = null; clearTimeout(done.timer); done.resolve(value);
    }
    function perform(t, game) {
      var state = nles_SingleplayerServerController_statusState;
      switch (t.phase) {
        case 'returnTitle':
          nmcg_GuiMainMenu__init_(t.title);
          if (!$rt_suspending()) t.phase = 'displayTitle';
          return true;
        case 'displayTitle':
          nmc_Minecraft_displayGuiScreen(game, t.title);
          if (!$rt_suspending()) complete(isTitleScreen(game.$currentScreen));
          return true;
        case 'worker':
          if (state === -2 || t.invoking) {
            nles_SingleplayerServerController_startIntegratedServerWorker(0);
            if ($rt_suspending()) return true;
            return true;
          }
          if (state !== 0) return false;
          t.phase = t.bytes ? 'import' : 'gameType';
          return false;
        case 'import':
          if (!t.packet) {
            t.packet = new nlesi_IPCPacket07ImportWorld;
            t.packet.$worldName1 = t.folder;
            t.packet.$worldData = $rt_createByteArray(t.bytes.byteLength);
            t.packet.$worldData.data.set(t.bytes);
            t.packet.$worldFormat = 0;
            t.packet.$gameRules = 0;
            t.bytes = null;
            nles_SingleplayerServerController_callFailed = 0;
            nles_SingleplayerServerController_statusState = 12;
          }
          nles_SingleplayerServerController_sendIPCPacket(t.packet);
          if (!$rt_suspending()) t.phase = 'imported';
          return true;
        case 'imported':
          if (state !== 0) return false;
          if (nles_SingleplayerServerController_callFailed) complete(null);
          else t.phase = 'launch';
          return false;
        case 'gameType':
          nmw_GameType_$callClinit();
          if (!$rt_suspending()) t.phase = 'worldType';
          return true;
        case 'worldType':
          nmw_WorldType_$callClinit();
          if (!$rt_suspending()) t.phase = 'settings';
          return true;
        case 'settings':
          if (!t.settings) t.settings = new nmw_WorldSettings;
          nmw_WorldSettings__init_(t.settings, t.seed, nmw_GameType_SURVIVAL, 1, 0, nmw_WorldType_DEFAULT);
          if (!$rt_suspending()) t.phase = 'launch';
          return true;
        case 'launch':
          nmc_Minecraft_launchIntegratedServer(game, t.folder, t.label, t.settings);
          if (!$rt_suspending()) t.phase = 'world';
          return true;
        case 'world':
          if (!game.$world || !game.$player || !game.$player.$connection || !game.$player.$connection.$isIntegratedServer || game.$currentScreen) return false;
          local = { game: game, id: t.id, folder: t.folder };
          t.phase = 'lanInit';
          return false;
        case 'lanInit':
          if (!t.lanScreen) t.lanScreen = new nlesg_GuiShareToLan;
          nmcg_GuiScreen__init_(t.lanScreen);
          if (!$rt_suspending()) {
            t.lanScreen.$mc1 = game;
            t.lanScreen.$codeTextField = { $text1: t.label };
            t.lanScreen.$gameMode = $rt_str('survival');
            t.lanScreen.$hiddenToggle = 1;
            t.phase = 'lan';
          }
          return true;
        case 'lan':
          nlesg_GuiShareToLan_actionPerformed(t.lanScreen, t.start);
          if (!$rt_suspending()) complete({ hosted: true, lan: C.friendLAN() });
          return true;
        case 'quit':
          if (!t.pause) { t.pause = new nmcg_GuiIngameMenu; t.pause.$mc1 = game; }
          nmcg_GuiIngameMenu_actionPerformed(t.pause, t.quit);
          if (!$rt_suspending()) t.phase = 'saved';
          return true;
        case 'saved':
          if (state !== 0 || game.$world || !isTitleScreen(game.$currentScreen)) return false;
          nles_SingleplayerServerController_exportResponse = null;
          nles_SingleplayerServerController_callFailed = 0;
          t.phase = 'export';
          return false;
        case 'export':
          nles_SingleplayerServerController_exportWorld(t.folder, 1);
          if (!$rt_suspending()) t.phase = 'archive';
          return true;
        case 'archive':
          if (state !== 0) return false;
          var archive = nles_SingleplayerServerController_exportResponse;
          nles_SingleplayerServerController_exportResponse = null;
          complete(archive && archive.data ? new Uint8Array(archive.data).buffer : null);
          return false;
      }
      return false;
    }
    var launchHook = C.wrap('nmc_Minecraft_launchIntegratedServer', function (original) {
      return function () {
        if (!$rt_resuming() && (!task || task.phase !== 'launch')) local = null;
        return original.apply(this, arguments);
      };
    }) === 'wrapped';
    var tickHook = C.wrap('nmc_Minecraft_runTick', function (original) {
      return function (game) {
        var t = task, thread = $rt_nativeThread();
        if (!t || game !== t.game || !thread || ($rt_resuming() && t.thread !== thread)) return original.apply(this, arguments);
        if (!t.invoking && (Date.now() > t.deadline || (t.phase === 'worker' && !isTitleScreen(game.$currentScreen)))) {
          complete(null); return original.apply(this, arguments);
        }
        try {
          if (perform(t, game)) {
            t.invoking = $rt_suspending();
            t.thread = t.invoking ? thread : null;
            return;
          }
        } catch (e) { complete(null); fail('Crisp world operation', e); return; }
        return original.apply(this, arguments);
      };
    }) === 'wrapped';
    function schedule(t) {
      return new Promise(function (resolve) {
        t.resolve = resolve; t.deadline = Date.now() + 120000; task = t;
        // If rendering is suspended and no tick ever starts, fail visibly.
        t.timer = setTimeout(function () { if (task === t && !t.invoking) complete(null); }, 125000);
      });
    }
    function crispSharing(game) {
      return !!(local && local.game === game && game.$world && nlesl_LANServerController_lanRelaySocket);
    }
    C.wrapMethod('nmcg_GuiIngameMenu', '$initGui', function (original) {
      return function () {
        var out = original.apply(this, arguments);
        var button = this.$lanButton;
        if (!$rt_suspending() && button && button.$id1 === 7 && crispSharing(this.$mc1)) button.$enabled1 = 0;
        return out;
      };
    });
    C.wrapMethod('nmcg_GuiIngameMenu', '$actionPerformed', function (original) {
      return function (button) {
        var ui = window.forgejsUI;
        if (!$rt_resuming() && button && button.$id1 === 7 && crispSharing(this.$mc1)) return;
        if (!$rt_resuming() && button && button.$id1 === 1 && ui && ui.leaveCrisp && ui.leaveCrisp()) return;
        return original.apply(this, arguments);
      };
    });
    C.crispGuest = function () {
      var game = mc(), player = game && game.$world && game.$player;
      var connection = player && player.$connection;
      var network = connection && connection.$netManager0;
      if (network instanceof nlesl_LANClientNetworkManager && connection.$doneLoadingTerrain && network.$displayCode) return $rt_ustr(network.$displayCode);
      if (game && !game.$world && game.$currentScreen instanceof nmcg_GuiDisconnected) return 'disconnected';
      return null;
    };
    C.crispReturnTitle = function () {
      var game = mc();
      if (!tickHook || task || !game || game.$world || !(game.$currentScreen instanceof nmcg_GuiDisconnected)) return Promise.resolve(false);
      return schedule({ game: game, phase: 'returnTitle', title: new nmcg_GuiMainMenu });
    };
    C.crispLocalWorld = function (id) { return !!(local && local.id === id && local.game === mc()); };
    C.crispLaunchWorld = function (id, label, archive) {
      var game = mc();
      if (!launchHook || !tickHook || task || !game || game.$world || !C.canJoinFriend() ||
          (archive && (!(archive instanceof ArrayBuffer) || archive.byteLength > 20971520))) return Promise.resolve(null);
      // The importer uses the supplied name as its folder. Never reuse an old
      // local folder: if an import fails, it cannot replace a prior save.
      var salt = new Uint32Array(3); window.crypto.getRandomValues(salt);
      return schedule({ id: id, game: game, phase: 'worker', folder: $rt_str('crisp_' + Array.from(salt, function (n) { return n.toString(16).padStart(8, '0'); }).join('')),
        label: $rt_str(String(label).slice(0, 40)), bytes: archive ? new Uint8Array(archive) : null,
        seed: Long_fromInt(salt[0] | 0), settings: null, start: { $id1: 101 } });
    };
    C.crispSaveWorld = function (id) {
      var game = mc();
      if (task || !game || !C.crispLocalWorld(id) || (game.$world && (!game.$player || !game.$player.$connection ||
          !game.$player.$connection.$isIntegratedServer || (game.$currentScreen && !isPauseMenu(game.$currentScreen)))) ||
          (!game.$world && !isTitleScreen(game.$currentScreen))) return Promise.resolve(null);
      return schedule({ id: id, game: game, folder: local.folder, phase: game.$world ? 'quit' : 'saved', quit: { $id1: 1 } });
    };
  }

  function installScreenHooks() {
    var screens = ['nmcg_GuiMainMenu', 'nmcg_GuiIngameMenu'];
    var installed = 0;
    var i;
    for (i = 0; i < screens.length; i++) {
      var verdict = C.wrapMethod(screens[i], '$initGui', function (original) {
        return function () {
          var out = original.apply(this, arguments);
          try {
            var result = addButton(this);
            if (result === 'added') B.state.when = 'initGui';
            if (!$rt_suspending()) { installFriendsButton(this); installInviteButton(this); }
          } catch (e) {
            fail('initGui hook', e);
          }
          return out;
        };
      });
      if (verdict === 'wrapped') installed++;
      else if (window.console) window.console.warn('[forgejs] initGui hook ' + screens[i] + ': ' + verdict);
    }
    B.state.hooks = installed;
    return installed;
  }

  B.install = function () {
    var m = mc();
    if (!m) return 'no Minecraft instance';
    var screen = m.$currentScreen;
    if (!screen || !(isPauseMenu(screen) || isTitleScreen(screen))) {
      return 'not in the pause menu or title screen: ' + tn(screen);
    }
    return addButton(screen);
  };

  /* ---------- the symbol table, from the client's own scope ----------
   *
   * A mod names a client *static* by its java class and method, and this build
   * spells that jsClass_method — a plain function declaration inside the
   * client's function body. There is no global object holding them, so a page
   * outside that body cannot reach one by name. The epilogue is *inside* it,
   * which is the whole reason it exists, and a direct eval of a name here
   * resolves against that same scope (strict mode still reads outer bindings;
   * it only refuses to create new ones).
   *
   * So the page asks this for a function by name, and gets the client's own.
   * Nothing is generated, nothing is guessed: a name that does not resolve is
   * reported as missing, which is the difference between "the port is wrong"
   * and "this client is not that".
   *
   * And the class table: the client ships its own obfuscation map
   * (nleit_TeaVMRuntimeDeobfuscator_getAllClasses), so the java -> js class
   * direction comes from the client too. Both are lazy: nothing is scanned or
   * copied unless a mod actually asks for a symbol. */
  /* ---------- the canvas context the client asks for ----------
   *
   * The client creates its WebGL context with this attribute set:
   *
   *   { antialias: false, depth: false, powerPreference: "high-performance",
   *     desynchronized: true, preserveDrawingBuffer: false,
   *     premultipliedAlpha: false, alpha: false }
   *
   * desynchronized is a low-latency hint: it takes the canvas out of the normal
   * compositing queue, and how well that works is entirely up to the platform and
   * the driver. Where it works badly the page still runs, still renders, and
   * presents at a fraction of the rate the animation clock is ticking at — frames
   * are drawn and then not shown, so every measurement taken inside the page shows
   * work that finished, and the picture still stutters.
   *
   * This runs before any client code (the epilogue is spliced into the client's own
   * body, ahead of its main), so it is installed before the context exists. Turning
   * the hint off costs nothing when the platform handled it well, and window.__forgejsDesync
   * = true (and window.__forgejsHighPerformance = true) puts them back.
   */
  try {
    var proto = window.HTMLCanvasElement && window.HTMLCanvasElement.prototype;
    if (proto && typeof proto.getContext === 'function' && !proto.__forgejsGetContext) {
      var realGetContext = proto.getContext;
      proto.getContext = function (type, attrs) {
        try {
          if (attrs && attrs.desynchronized === true && window.__forgejsDesync !== true) {
            var copy = {};
            for (var key in attrs) {
              if (Object.prototype.hasOwnProperty.call(attrs, key)) copy[key] = attrs[key];
            }
            copy.desynchronized = false;
            /* and the GPU it is drawn on: high-performance asks for the discrete card,
             * and on a machine where that card is asleep, blocklisted or driving the
             * screen through a copy, the request can land the page on a slower path than
             * the default would have. default lets the browser keep WebGL on whichever
             * GPU is compositing. */
            if (window.__forgejsHighPerformance !== true) copy.powerPreference = 'default';
            return realGetContext.call(this, type, copy);
          }
        } catch (e) { /* an attribute is not worth a failed context */ }
        return realGetContext.apply(this, arguments);
      };
      proto.__forgejsGetContext = true;
    }
  } catch (e) { /* no canvas prototype here: nothing to adjust */ }

  var C = window.forgejsClient = window.forgejsClient || {};
  if (typeof nlesi_ClientPlatformSingleplayer_startIntegratedServer === 'function') singleplayer(window, C, false);

  /* ---------- the bisect ----------
   *
   * A launch that stops on the splash screen cannot be asked anything: no menu, no
   * panel, and no way to turn a part of this off and try again from inside it. So the
   * page can bisect itself, one launch per bundle.
   *
   * potato.forgejs.bisect = "0" starts it. Each launch installs exactly one bundle,
   * prints which, and moves the number on before the client starts: relaunch and the
   * next bundle is tried. The launch that hangs is the bundle that printed in the
   * console just before it — which is the answer, without needing to type anything
   * between attempts or to reach a screen that never appears.
   */
  var GROUPS = ['none', 'page', 'menu', 'screen', 'ctm', 'all'];
  var groupAt = GROUPS.length - 1;
  var bisectOn = false;
  try {
    var bisectRaw = window.localStorage && window.localStorage.getItem('potato.forgejs.bisect');
    if (bisectRaw !== null && bisectRaw !== undefined && bisectRaw !== '') {
      bisectOn = true;
      var wanted = parseInt(bisectRaw, 10);
      if (!isNaN(wanted) && wanted >= 0 && wanted < GROUPS.length) groupAt = wanted;
      var following = groupAt + 1;
      if (following < GROUPS.length) window.localStorage.setItem('potato.forgejs.bisect', String(following));
      else window.localStorage.removeItem('potato.forgejs.bisect');
    }
  } catch (e3) { /* no storage: everything, as usual */ }
  var group = GROUPS[groupAt];
  C.only = function (name) { return group === 'all' || group === name; };
  C.group = group;
  window.__forgejsGroup = group;
  if (bisectOn && window.console) {
    window.console.log('[forgejs] bisect ' + (groupAt + 1) + '/' + GROUPS.length
      + ': this launch installs only "' + group + '"'
      + (groupAt + 1 < GROUPS.length ? ' — the next relaunch tries "' + GROUPS[groupAt + 1] + '"'
        : ' — that was the last bundle'));
  }
  /**
   * Is a key held, from the client's own input state.
   *
   * A 1.12.2 mod asks LWJGL: org.lwjgl.input.Keyboard.isKeyDown(42). No JS build
   * ships LWJGL's input class, and the client keeps the same answer in its platform
   * input layer (nlei_PlatformInput_keyboardIsKeyDown, which is what its own
   * Keyboard.isKeyDown is). null means this build has no such function: the
   * caller reports that instead of answering "not held", because "not held" would
   * look exactly like a working gate.
   */
  C.keyDown = function (key) {
    /* resolved through the same lookup every other client symbol goes through: this
     * build keeps the platform functions in a scope a plain reference here does not
     * reach, while the direct eval in lookup does */
    var press = C.lookup('nlei_PlatformInput_keyboardIsKeyDown');
    if (typeof press !== 'function') return null;
    try {
      return !!press(key | 0);
    } catch (e) {
      /* the browser has no keyboard state until the page has focus: that is a
       * miss to report, not a "no key is held" */
      return null;
    }
  };

  C.lookup = function (name) {
    if (typeof name !== 'string' || !name) return null;
    try {
      var value = eval(name);
      return value === undefined ? null : value;
    } catch (e) {
      return null;
    }
  };
  /**
   * Run fn with the client's "resuming" state out of the way.
   *
   * TeaVM's resumable functions check $rt_resuming() on entry and, when it answers
   * true, pop the arguments back off the current native thread's stack instead of
   * reading the ones they were called with. That is correct for the call the
   * scheduler resumed, and wrong for anything *else* that runs in the same tick: a
   * mixin handler runs inside one of those functions and calls client methods, and
   * each of those pops a slot belonging to the outer chain. TeaVM answers
   * Invalid recorded state, the frame is lost, and the client is left mid-state —
   * which is a freeze, not a log line.
   *
   * So the mark is cleared for the duration (status is what isResuming reads) and
   * put back afterwards. A handler that suspended inside leaves the thread in its
   * suspended state, and that is not overwritten: the suspension owns the thread.
   */
  C.withoutFrameBudget = function (fn) {
    if (typeof fn !== 'function') return undefined;
    var thread = null;
    try { thread = eval('$rt_currentNativeThread'); } catch (e) { thread = null; }
    if (!thread || typeof thread.isResuming !== 'function' || !thread.isResuming()) return fn();
    var status = thread.status;
    thread.status = 0;
    try {
      return fn();
    } finally {
      if (thread.status === 0) thread.status = status;
    }
  };
  C.deobf = function () {
    if (C.raw !== undefined) return C.raw;
    try {
      C.raw = nleit_TeaVMRuntimeDeobfuscator_getAllClasses();
    } catch (e) {
      C.raw = null;
    }
    return C.raw;
  };
  /**
   * Replace a client function with a wrapper around it.
   *
   * A TeaVM method in this build is a plain function declaration inside the
   * client's body, and its callers name it directly (nmcg_GuiIngame_render-
   * GameOverlay($this, pt)), so the only way to run something on every frame is
   * to replace that binding. Strict mode forbids eval from *creating* bindings in
   * this scope, but assignment resolves up the scope chain and lands on the
   * existing declaration, which is exactly what is wanted here.
   *
   * Everything is guarded and the result is a string, never a throw: a wrapper
   * that cannot be installed has to cost the overlay, not the launch.
   */
  C.wrap = function (name, factory) {
    if (typeof name !== 'string' || !name || typeof factory !== 'function') return 'wrap: bad arguments';
    var original = C.lookup(name);
    if (typeof original !== 'function') return 'wrap: no function named ' + name;
    var replacement;
    try {
      replacement = factory(original);
    } catch (e) {
      return 'wrap: factory failed: ' + (e && e.message ? e.message : String(e));
    }
    if (typeof replacement !== 'function') return 'wrap: the factory did not answer a function';
    try {
      eval(name + ' = replacement');
    } catch (e) {
      return 'wrap: assignment failed: ' + (e && e.message ? e.message : String(e));
    }
    C.wrapped = C.wrapped || {};
    C.wrapped[name] = true;
    return 'wrapped';
  };

  C.fireTextureStitch = function (phase, atlas) {
    if (typeof C.onTextureStitch === 'function') C.onTextureStitch(phase, atlas);
  };
  if (window.__forgejsNativeStartupGate === true) {
    C.wrap('nmcrt_TextureMap_loadTextureAtlas', function (original) {
      return function (atlas, resources) {
        var result = original(atlas, resources);
        if (!$rt_suspending()) C.fireTextureStitch('Post', atlas);
        return result;
      };
    });
  }

  // Opt-in while validating the native startup continuation with original JARs.
  if (window.__forgejsNativeStartupGate === true &&
      typeof C.lookup('nmc_Minecraft_startGame') === 'function' &&
      typeof C.lookup('nmc_Minecraft_refreshResources') === 'function') {
    var startup = C.startup = { entered: false, released: false, resume: null };
    startup.beforeResources = new Promise(function (resolve) { startup.resourcesReady = resolve; });
    startup.finished = new Promise(function (resolve) { startup.finish = resolve; });
    startup.release = function () {
      if (startup.released) return;
      startup.released = true;
      if (startup.resume) { var resume = startup.resume; startup.resume = null; resume(); }
    };
    C.wrap('nmc_Minecraft_startGame', function (original) {
      return function (game) {
        if (!startup.entered) {
          startup.entered = true;
          var current = C.lookup('jl_Thread_currentThread');
          if (typeof current === 'function') startup.clientThread = current();
          setTimeout(startup.release, 30000);
        }
        try {
          var result = original(game);
          if (!$rt_suspending()) { startup.resourcesReady(false); startup.finish(true); }
          return result;
        } catch (error) {
          startup.error = error;
          startup.resourcesReady(false);
          startup.finish(false);
          throw error;
        }
      };
    });
    C.wrap('nmc_Minecraft_refreshResources', function (original) {
      return function (game) {
        var entering = !$rt_resuming();
        if (!entering) {
          var thread = $rt_nativeThread();
          entering = thread.pop() === 1;
          // At this checkpoint no native callee has started yet.
          if (entering) thread.status = 0;
        }
        if (entering && startup.entered && !startup.released && game && game.$mcResourceManager && game.$defaultResourcePacks) {
          $rt_suspend(function (resume) { startup.resume = resume; startup.resourcesReady(true); });
          $rt_nativeThread().push(1);
          return;
        }
        var result = original(game);
        if ($rt_suspending()) $rt_nativeThread().push(0);
        return result;
      };
    });
  }

  /**
   * Wrap a *virtual* method, the way the client actually dispatches one.
   *
   * Rebinding a global function only reaches the call sites that name it: the
   * client's own class metadata captured every method once, at load time, in
   * $rt_wrapFunction3(...), and dispatch goes obj.$drawScreen(...) through the
   * prototype. So GuiMainMenu.drawScreen — drawn through $currentScreen in
   * EntityRenderer — never sees a wrapper installed on the global name, while a
   * direct call like GuiIngame.renderPlayerStats does. This replaces the
   * prototype entry instead, which is the object dispatch reads.
   */
  C.wrapMethod = function (jsClass, method, factory) {
    if (typeof jsClass !== 'string' || typeof method !== 'string' || typeof factory !== 'function') {
      return 'wrapMethod: bad arguments';
    }
    var cls = null;
    try { cls = eval(jsClass); } catch (e) { cls = null; }
    if (typeof cls !== 'function' || !cls.prototype) return 'wrapMethod: no class named ' + jsClass;
    var original = cls.prototype[method];
    if (typeof original !== 'function') {
      return 'wrapMethod: ' + jsClass + '.prototype.' + method + ' is not a function';
    }
    var replacement;
    try {
      replacement = factory(original);
    } catch (e) {
      return 'wrapMethod: factory failed: ' + (e && e.message ? e.message : String(e));
    }
    if (typeof replacement !== 'function') return 'wrapMethod: the factory did not answer a function';
    cls.prototype[method] = replacement;
    C.wrappedMethods = C.wrappedMethods || {};
    C.wrappedMethods[jsClass + '.' + method] = true;
    return 'wrapped';
  };

  /**
   * Swap a client binding for the duration of one call, and give it back.
   *
   * A Mixin @Redirect edits *one instruction* inside the target method. This build
   * has no instructions, but it does have late-bound names: a call inside a method
   * body looks its callee up when it runs, which is the same reason wrap can reach
   * it at all. So the honest equivalent is to put a different function under that
   * name while the target method runs and restore the real one after: exact for a
   * method with one call site, which is the case a mod's @Redirect is written for.
   *
   * Two shapes, because the client has two: a prototype entry (obj.$m) and a
   * scope-level function (nmc_Owner_name($this, ...)). restore() is idempotent and
   * swallows its own failure: a redirect that cannot be undone must not also take
   * down the frame that ran it.
   */
  C.swap = function (address, replacement) {
    var restore = function () {};
    if (!address || typeof replacement !== 'function') return restore;
    if (address.kind === 'virtual') {
      var cls = null;
      try { cls = eval(address.jsClass); } catch (e) { cls = null; }
      var proto = cls && cls.prototype;
      if (!proto) return restore;
      var previous = proto[address.key];
      proto[address.key] = replacement;
      var done = false;
      restore = function () {
        if (done) return;
        done = true;
        try { proto[address.key] = previous; } catch (e) { /* the frame is over */ }
      };
      return restore;
    }
    if (address.kind !== 'static' || typeof address.name !== 'string') return restore;
    var before = C.lookup(address.name);
    try {
      eval(address.name + ' = replacement');
    } catch (e) {
      return restore;
    }
    var undone = false;
    restore = function () {
      if (undone) return;
      undone = true;
      try { eval(address.name + ' = before'); } catch (e) { /* the frame is over */ }
    };
    return restore;
  };

  /**
   * Run the loader once per HUD frame.
   *
   * This is the same place Forge fires RenderGameOverlayEvent: inside the
   * client's own render, where the frame's ScaledResolution and the player both
   * exist. The wrapper calls the client's code first and unchanged, then hands
   * the frame to the page — after checking the frame did not suspend, because a
   * suspended frame is resumed by the client's own scheduler and must not have
   * work added under it.
   */
  C.hookFrame = function (name) {
    return C.wrap(name, function (original) {
      return function ($this, $partialTicks) {
        var out = original($this, $partialTicks);
        var busy = false;
        try {
          busy = typeof $rt_suspending === 'function' && $rt_suspending();
        } catch (e) {
          busy = true;
        }
        if (!busy) {
          try {
            if (typeof window.forgejsRenderFrame === 'function') window.forgejsRenderFrame($this, $partialTicks);
          } catch (e) {
            C.frameErrors = (C.frameErrors || 0) + 1;
            C.frameError = 'frame: ' + (e && e.message ? e.message : String(e));
          }
        }
        return out;
      };
    });
  };

  /* Read a copy of the native custom payload without changing its reader index. */
  C.hookCustomPayload = function (accepts, receive, report) {
    return C.wrap('nmcn_NetHandlerPlayClient_handleCustomPayload', function (original) {
      return function (handler, packet) {
        var out = original(handler, packet);
        if ($rt_suspending() || !packet) return out;
        try {
          var channel = $rt_ustr(nmnps_SPacketCustomPayload_getChannelName(packet));
          if (!channel || !accepts(channel)) return out;
          var buf = nmnps_SPacketCustomPayload_getBufferData(packet);
          if (!buf) return out;
          var length = nmn_PacketBuffer_readableBytes(buf);
          if (length < 1 || length > 1048576) return out;
          var copy = $rt_createByteArray(length);
          nmn_PacketBuffer_getBytes(buf, nmn_PacketBuffer_readerIndex(buf), copy);
          if (!$rt_suspending()) receive(channel, new Uint8Array(copy.data), handler);
        } catch (error) {
          if (typeof report === 'function') report(error);
        }
        return out;
      };
    });
  };

  /* The bundled client's Runnable overload discards the future. Its Callable
   * path returns it, as Minecraft's original API promises for either overload. */
  C.scheduleRunnable = function (game, runnable) {
    return nmc_Minecraft_addScheduledTaskFuture(game, nlef_Executors_callable(runnable));
  };

  /* ---------- tooltips ----------
   * Forge fires RenderTooltipEvent.PostText from GuiScreen.drawHoveringText, at the
   * point where the client has drawn its own box and a mod may add to it. This
   * build has the same two functions under their MCP names — renderToolTip is
   * handed the ItemStack, drawHoveringText is handed the lines and the box — so
   * the same seam exists: remember the stack the client is drawing, then report
   * the box it just drew.
   *
   * The width and height are Forge's own definition (GuiUtils.drawHoveringText):
   * the widest line, and the height of the box, both measured with the client's own
   * FontRenderer — the font the box was drawn with. The client does not hand those
   * two numbers out, and a constant would put the mod's numbers somewhere the
   * tooltip is not. If the font cannot answer, nothing is posted and the reason is
   * kept: a tooltip in the wrong place is worse than a missing one. */
  var tooltip = { stack: null, posts: 0, drawn: 0, error: null, hooked: null, since: null };

  function memberName(cls, member, wanted) {
    for (var n = -1; n < 10; n++) {
      var name = cls + '_' + member + (n < 0 ? '' : String(n));
      var fn = C.lookup(name);
      if (typeof fn !== 'function') continue;
      if (wanted === undefined || fn.length - 1 === wanted) return name;
    }
    return null;
  }

  C.tooltipState = function () {
    return { posts: tooltip.posts, drawn: tooltip.drawn, error: tooltip.error, hooked: tooltip.hooked, since: tooltip.since };
  };

  /** Match this client's drawHoveringText box, not the cursor that requested it. */
  function tooltipBox(screen, lines, mouseX, mouseY) {
    var font = screen && screen.$fontRendererObj0;
    var size = lines && typeof lines.$size === 'function' ? lines.$size() : 0;
    if (!font || !size || typeof lines.$get2 !== 'function') return null;
    var width = 0;
    for (var i = 0; i < size; i++) {
      var line = lines.$get2(i);
      if ($rt_suspending()) return null;
      width = Math.max(width, nmcg_FontRenderer_getStringWidth(font, line));
    }
    var height = size > 1 ? 10 + (size - 1) * 10 : 8;
    var x = (mouseX + 12) | 0, y = (mouseY - 12) | 0;
    if (x + width > screen.$width7) x -= 28 + width;
    if (y + height + 6 > screen.$height10) y = screen.$height10 - height - 6;
    return { x: x, y: y, width: width, height: height, font: font };
  }

  C.hookTooltip = function () {
    if (tooltip.hooked) return tooltip.hooked;
    /* the stack arrives on renderToolTip; the box is drawn in drawHoveringText */
    var renderName = memberName('nmcg_GuiScreen', 'renderToolTip', 3);
    var drawnName = memberName('nmcg_GuiScreen', 'drawHoveringText', 3);
    if (!renderName || !drawnName) {
      tooltip.error = 'this build has no GuiScreen.renderToolTip/drawHoveringText pair';
      return (tooltip.hooked = 'no tooltip functions');
    }
    var remember = C.wrap(renderName, function (original) {
      return function ($this, $stack, $x, $y) {
        var thread = $rt_nativeThread();
        var item = $rt_resuming() ? thread.pop() : $stack;
        var previous = tooltip.stack;
        tooltip.stack = item || null;
        try {
          var result = original($this, $stack, $x, $y);
          if ($rt_suspending()) thread.push(item);
          return result;
        } finally { tooltip.stack = previous; }
      };
    });
    if (remember !== 'wrapped') {
      tooltip.error = 'renderToolTip: ' + remember;
      return (tooltip.hooked = 'not hooked');
    }
    /* Inventory calls the captured virtual entry; creative and recipe screens
     * also call the base implementation directly. Route both through one hook. */
    var hookedRender = C.lookup(renderName);
    var virtual = C.wrapMethod('nmcg_GuiScreen', '$renderToolTip', function () {
      return function (stack, x, y) { return hookedRender(this, stack, x, y); };
    });
    if (virtual !== 'wrapped') tooltip.error = 'virtual renderToolTip: ' + virtual;
    var verdict = C.wrap(drawnName, function (original) {
      return function ($this, $lines, $x, $y) {
        var thread = $rt_nativeThread();
        var args = $rt_resuming() ? thread.pop() : [$this, $lines, $x, $y];
        var out = original($this, $lines, $x, $y);
        if ($rt_suspending()) { thread.push(args); return out; }
        if (!tooltip.stack) return out;
        try {
          var box = tooltipBox.apply(null, args);
          if (!box) return out;
          tooltip.drawn++;
          if (typeof window.forgejsRenderTooltip === 'function') {
            window.forgejsRenderTooltip(tooltip.stack, args[1], box.x, box.y, box.width, box.height, box.font);
            tooltip.posts++;
          }
        } catch (e) {
          tooltip.error = 'tooltip: ' + (e && e.message ? e.message : String(e));
          if (window.console) window.console.warn('[forgejs] ' + tooltip.error);
        }
        return out;
      };
    });
    tooltip.hooked = verdict + ' (' + drawnName + ')';
    return tooltip.hooked;
  };

  /* ---------- what the mod's own frame drew ----------
   * A frame that draws nothing and a frame that drew somewhere nobody can see are
   * both silent, and the menu cannot tell them apart from the outside. This records
   * the blits a mod makes through the client's own drawTexturedModalRect while a
   * half of the food event is running, so the report can say which one happened and
   * with what numbers. It records; it never draws.
   */
  var trace = { on: false, hooked: null, rects: [], calls: 0 };

  C.traceState = function () {
    return { hooked: trace.hooked, rects: trace.rects.slice(), calls: trace.calls };
  };

  C.startTrace = function () {
    trace.rects = [];
    trace.calls = 0;
    trace.on = true;
  };

  C.stopTrace = function () {
    trace.on = false;
    return trace.rects.slice();
  };

  /* [x, y, u, v, w, h] out of a call, dropping the receiver when it has one */
  function recordDraw(args, skip) {
    var list = Array.prototype.slice.call(args, skip || 0);
    trace.calls++;
    trace.rects.push([list[0] | 0, list[1] | 0, list[2] | 0, list[3] | 0, list[4] | 0, list[5] | 0]);
  }

  C.hookDrawTrace = function () {
    if (trace.hooked) return trace.hooked;
    var reasons = [];
    var names = ['nmcg_Gui_drawTexturedModalRect', 'nmcg_Gui_drawTexturedModalRect1'];
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      if (typeof C.lookup(name) !== 'function') continue;
      var verdict = C.wrap(name, function (original) {
        /* the replacement keeps the original's arity: this build tells its two
         * drawTexturedModalRect overloads apart by how many parameters they declare,
         * and a wrapper with the wrong count would make them indistinguishable */
        if (original.length === 6) {
          return function (a, b, c, d, e, f) {
            if (trace.on) recordDraw(arguments, 0);
            return original.apply(null, arguments);
          };
        }
        return function ($this, x, y, u, v, w, h) {
          if (trace.on) recordDraw(arguments, 1);
          return original($this, x, y, u, v, w, h);
        };
      });
      reasons.push(name.replace('nmcg_Gui_', '') + ': ' + verdict);
    }
    trace.hooked = reasons.length ? reasons.join(', ') : 'no drawTexturedModalRect in this build';
    return trace.hooked;
  };

  /* ---------- the loader's own line on the title screen ----------
   * Forge draws one line on the title screen saying which loader is running and
   * how many mods it has. That line is the only thing on a modded title screen
   * that answers "is any of this real", so the port draws its own, with the
   * client's own font, in the same yellow, one line above the copyright — the
   * bottom of the screen the client leaves empty.
   */
  var titleLine = { text: null, drawn: 0, error: null, hooked: null };

  C.titleLineState = function () {
    return {
      text: titleLine.text, drawn: titleLine.drawn, error: titleLine.error,
      hooked: titleLine.hooked, x: titleLine.x, y: titleLine.y
    };
  };

  C.setTitleLine = function (text) {
    titleLine.text = typeof text === 'string' && text ? text : null;
    return titleLine.text;
  };

  /* the drawing itself, so it can be exercised on its own: a screen with a font
   * and a size is all this needs, and everything it uses is the client's */
  /* the client's string methods take a java String (a jl_String with a
   * $characters.data), not a JS string: handing one a JS string is what made the
   * first version of this line fail inside FontRenderer.getStringWidth and draw
   * nothing at all, silently, because the throw was caught and reported as text
   * nobody was looking at. $rt_str is the client's own JS -> String conversion. */
  function javaString(js) {
    if (js === null || js === undefined) return js;
    var make = C.lookup('$rt_str');
    if (typeof make === 'function') return make(String(js));
    return js;
  }

  function drawTitleLine(screen) {
    if (!screen || !titleLine.text) return false;
    var font = screen.$fontRendererObj0 || screen.$fontRenderer || screen.$fontRendererObj;
    if (!font) { titleLine.error = 'the title screen has no font renderer yet'; return false; }
    var widthFn = C.lookup('nmcg_FontRenderer_getStringWidth');
    var drawFn = C.lookup('nmcg_Gui_drawString');
    if (typeof widthFn !== 'function' || typeof drawFn !== 'function') {
      titleLine.error = 'no FontRenderer.getStringWidth / Gui.drawString in this build';
      return false;
    }
    var text = javaString(titleLine.text);
    var w = widthFn(font, text) | 0;
    var x = (screen.$width7 | 0) - w - 2;
    var y = (screen.$height10 | 0) - 20;
    drawFn(screen, font, text, x, y, 0xFFFF55);
    titleLine.drawn++;
    titleLine.x = x;
    titleLine.y = y;
    return true;
  }

  C.drawTitleLine = function (screen) {
    try {
      return drawTitleLine(screen);
    } catch (e) {
      titleLine.error = 'title line: ' + (e && e.message ? e.message : String(e));
      return false;
    }
  };

  C.hookTitleLine = function () {
    if (titleLine.hooked) return titleLine.hooked;
    /* the *virtual* seam: this screen is drawn as $currentScreen.$drawScreen(..),
     * so the prototype entry the client captured at load time is what has to be
     * replaced — the global function name is only used by direct calls */
    var verdict = C.wrapMethod('nmcg_GuiMainMenu', '$drawScreen', function (original) {
      return function (mouseX, mouseY, partialTicks) {
        var out = original.call(this, mouseX, mouseY, partialTicks);
        var busy = false;
        try { busy = typeof $rt_suspending === 'function' && $rt_suspending(); } catch (e) { busy = true; }
        if (!busy) {
          try {
            drawTitleLine(this);
          } catch (e) {
            titleLine.error = 'title line: ' + (e && e.message ? e.message : String(e));
            if (window.console) window.console.warn('[forgejs] ' + titleLine.error);
          }
        }
        return out;
      };
    });
    titleLine.hooked = verdict + ' (nmcg_GuiMainMenu.prototype.$drawScreen)';
    return titleLine.hooked;
  };

  /**
   * Run the mod's own draw *between* the client's own HUD passes.
   *
   * Forge fires RenderGameOverlayEvent.Pre(FOOD) just before the food row and
   * Post(FOOD) just after it, which is why a food overlay's exhaustion underlay ends up
   * *behind* the hunger icons and its saturation overlay in front of them. Firing
   * both after the whole overlay — which one hook on renderGameOverlay can only do
   * — puts the underlay on top of the icons, where it hides them.
   *
   * renderPlayerStats is the pass that draws health, armour, food and air in this
   * build, so a wrapper around it is the same seam.
   */
  C.hookStats = function (name, pre, post) {
    return C.wrap(name, function (original) {
      return function ($this, $resolution) {
        if (typeof pre === 'function') {
          try { pre($this, $resolution); } catch (e) {
            C.statsPreError = 'pre: ' + (e && e.message ? e.message : String(e));
            /* the page keeps this in the run, so the menu can name the symbol
             * instead of the half just going quiet */
            if (typeof window.forgejsStatsError === 'function') window.forgejsStatsError('pre', e);
          }
        }
        var out = original($this, $resolution);
        var busy = false;
        try { busy = typeof $rt_suspending === 'function' && $rt_suspending(); } catch (e) { busy = true; }
        if (!busy && typeof post === 'function') {
          try { post($this, $resolution); } catch (e) {
            C.statsPostError = 'post: ' + (e && e.message ? e.message : String(e));
            if (typeof window.forgejsStatsError === 'function') window.forgejsStatsError('post', e);
          }
        }
        return out;
      };
    });
  };

  /**
   * The resolution a HUD pass was handed, as plain numbers.
   *
   * renderPlayerStats is given the frame's ScaledResolution; the page needs the
   * same object to hand the event, and these three numbers are what it reports.
   */
  var scaleMembers = null;

  C.resolutionOf = function (resolution) {
    if (!resolution) return null;
    if (!scaleMembers) {
      scaleMembers = {
        width: memberName('nmcg_ScaledResolution', 'getScaledWidth', 0),
        height: memberName('nmcg_ScaledResolution', 'getScaledHeight', 0),
        factor: memberName('nmcg_ScaledResolution', 'getScaleFactor', 0)
      };
    }
    if (!scaleMembers.width || !scaleMembers.height) return null;
    try {
      return {
        resolution: resolution,
        scaledWidth: C.lookup(scaleMembers.width)(resolution) | 0,
        scaledHeight: C.lookup(scaleMembers.height)(resolution) | 0,
        scaleFactor: scaleMembers.factor ? (C.lookup(scaleMembers.factor)(resolution) | 0) : 1
      };
    } catch (e) {
      return null;
    }
  };

  /* ---------- screens, from the page ----------
   *
   * A screen is a class plus a button list, and the client's own displayGuiScreen does the rest:
   * it closes the old screen, sizes the new one and calls its initGui. So the client's menus can
   * be opened by name from outside, which is what a launcher needs to put "Options" somewhere
   * other than the pause menu.
   *
   * The rule is *when*, not whether. A screen's constructor and initGui are resumable, and
   * TeaVM's scheduler only resumes work that was started on the game's own thread: calling this
   * from a click handler or a timer can leave a screen half built and the scheduler holding a
   * pointer nobody will pop. So a request is queued, and answered at the end of the next frame —
   * one frame later than asking, and on the thread that can actually finish it.
   *
   * The constructors differ (GuiOptions takes a parent and the settings, GuiMainMenu takes
   * nothing, several classes have no constructor at all), so the arity of the class's own init
   * decides the arguments rather than a table that would rot.
   */
  var SCREEN_ALIASES = {
    mainmenu: 'nmcg_GuiMainMenu',
    options: 'nmcg_GuiOptions',
    video: 'nmcg_GuiVideoSettings',
    controls: 'nmcg_GuiControls',
    language: 'nmcg_GuiLanguage',
    sounds: 'nmcg_GuiScreenOptionsSounds',
    skins: 'nmcg_GuiCustomizeSkin',
    resourcepacks: 'nmcg_GuiScreenResourcePacks',
    multiplayer: 'nmcm_GuiMultiplayer',
    profile: 'nlep_GuiScreenEditProfile',
    achievements: 'nmcg_GuiAchievements'
  };

  var screens = C.screens = {
    pending: null, opened: 0, hosted: null, error: null,
    skipped: 0, skip: window.__forgejsSkipProfile !== false, hooked: null
  };

  function screenClass(name) {
    var clsName = SCREEN_ALIASES[name] || name;
    var cls = null;
    try { cls = eval(clsName); } catch (e) { cls = null; }
    return typeof cls === 'function' ? { name: clsName, cls: cls } : null;
  }

  /* what a class's constructor wants, read off the function it compiles to */
  function initOf(clsName) {
    var suffixes = ['__init_', '__init_0', '__init_1', '__init_2', '__init_3'];
    var best = null;
    for (var i = 0; i < suffixes.length; i++) {
      var fn = C.lookup(clsName + suffixes[i]);
      if (typeof fn !== 'function') continue;
      var params = (fn.length | 0) - 1;      /* the receiver is the first parameter */
      if (params < 0 || params > 2) continue;
      if (!best || params < best.params) best = { fn: fn, params: params };
    }
    return best;
  }

  /** Can this screen be opened from here? A name that resolves and builds. */
  C.canOpen = function (name) {
    var found = screenClass(String(name || ''));
    if (!found) return false;
    var init = initOf(found.name);
    return !init || init.params <= 2;
  };

  /** Queue a screen by alias or js class name. Answered at the end of the next frame. */
  C.openScreen = function (name) {
    var found = screenClass(String(name || ''));
    if (!found) { screens.error = 'no screen named ' + name; return false; }
    screens.pending = found;
    return true;
  };

  function flushScreen() {
    var want = screens.pending;
    if (!want) return;
    screens.pending = null;
    if (typeof $rt_suspending === 'function' && $rt_suspending()) {
      screens.error = 'the client was mid-resume; ask again';
      return;
    }
    var m = mc();
    if (!m) { screens.error = 'no client instance'; return; }
    try {
      var inst = new want.cls();
      var init = initOf(want.name);
      if (init) {
        var args = [inst];
        if (init.params >= 1) args.push(m.$currentScreen || null);
        if (init.params >= 2) args.push(m.$gameSettings);
        init.fn.apply(null, args);
      }
      /* the client's own path: closes the old screen, sizes the new one, calls initGui. The
       * original, not the wrapper: this call is deliberate and must not be turned into the
       * startup skip. */
      var display = screens.display || nmc_Minecraft_displayGuiScreen;
      display(m, inst);
      screens.opened++;
      screens.hosted = want.name;
      screens.error = null;
      if (window.console) {
        window.console.log('[forgejs] opened ' + want.name.replace(/__.*$/, '') + ' from the page');
      }
    } catch (e) {
      screens.error = 'open ' + want.name + ': ' + (e && e.message ? e.message : String(e));
      if (window.console) window.console.warn('[forgejs] ' + screens.error);
    }
  }

  /* ---------- straight to the title screen ----------
   *
   * startGame builds the title screen, then wraps it in the profile editor so a first launch
   * lands on "edit your profile". That screen's parent is the title screen it hides, so the
   * skip is not a hack around it: hand displayGuiScreen the parent instead, which is exactly
   * what the editor's own Done button does, only without the detour.
   *
   * It is done at the one moment it can be — the first display, when nothing is on screen yet —
   * so the editor is still there for anyone who opens it later (C.openScreen('profile')), and a
   * page that wants the old behaviour sets window.__forgejsSkipProfile = false.
   */
  function isEditProfile(s) {
    if (!s) return false;
    try {
      var Cls = eval('nlep_GuiScreenEditProfile');
      if (typeof Cls === 'function' && s instanceof Cls) return true;
    } catch (e) { /* fall through to the field check */ }
    return ('$usernameField' in s) && ('$dropDownOptions' in s);
  }

  /* the decision, on its own: a screen that is the profile editor is the one to skip */
  C.isProfileScreen = isEditProfile;

  function installStartupSkip() {
    if (!screens.skip) { screens.hooked = 'off'; return; }
    var verdict = C.wrap('nmc_Minecraft_displayGuiScreen', function (original) {
      screens.display = original;
      return function ($this, $guiScreenIn) {
        try {
          if ($guiScreenIn && $this && !$this.$currentScreen && isEditProfile($guiScreenIn)) {
            var parent = $guiScreenIn.$parent3;
            if (parent) {
              arguments[1] = parent;
              screens.skipped++;
            }
          }
        } catch (e) {
          fail('startup skip', e);
        }
        return original.apply(this, arguments);
      };
    });
    screens.hooked = verdict;
    if (verdict !== 'wrapped' && window.console) {
      window.console.warn('[forgejs] startup skip: ' + verdict);
    }
  }

  /* the queue is answered on the game's thread: the client's own frame entry */
  var ctmJoinWorld = null;
  var ctmJoinPlayer = null;
  var ctmJoinFrames = 0;
  var ctmJoinSince = 0;
  var ctmJoinReady = false;
  function ctmObserveJoin(game, completed, now) {
    var world = game && game.$world;
    var player = game && game.$player;
    if (!world || !player || ctmJoinScreen(game) || world !== ctmJoinWorld || player !== ctmJoinPlayer) {
      ctmJoinWorld = world;
      ctmJoinPlayer = player;
      ctmJoinFrames = 0;
      ctmJoinSince = now;
      ctmJoinReady = false;
    }
    if (world && player && completed && !ctmJoinReady && !game.$currentScreen) {
      ctmJoinFrames++;
      ctmJoinReady = ctmJoinFrames >= 30 && now - ctmJoinSince >= 3000;
    }
  }

  function installScreenQueue() {
    var verdict = C.wrap('nmcr_EntityRenderer_updateCameraAndRender', function (original) {
      return function () {
        ctmObserveJoin(mc(), false, Date.now());
        ctmResetMeshBudget();
        var out = original.apply(this, arguments);
        var busy = false;
        try { busy = typeof $rt_suspending === 'function' && $rt_suspending(); } catch (e) { busy = true; }
        if (!busy && (screens.pending || ctmState.reloadAsked || ctmState.worldAsked)) {
          try { flushScreen(); } catch (e2) { fail('screen queue', e2); }
          try { ctmFlushReload(); } catch (e3) { fail('ctm reload', e3); }
        }
        ctmState.frames = (ctmState.frames | 0) + 1;
        ctmObserveJoin(mc(), !busy, Date.now());
        if (!busy && ctmJoinReady && ctmWantsFrame()) {
          try { ctmBlitStep(); } catch (pixelsError) { fail('ctm pixels', pixelsError); }
        }
        if (!busy && ctmJoinReady) ctmRetryOneChunk();
        return out;
      };
    });
    screens.queue = verdict;
  }

  /* ---------- connected textures ----------
   *
   * The format, the mask and the re-bake are the page's (forge/ctm.js), and they are tested
   * against the format. What only the client can do is the three things below: put the pack's
   * pictures somewhere the atlas knows about, answer "which picture for this face", and hand the
   * renderer a quad that points at it.
   *
   * The pictures are under mcpatcher/ctm, outside textures/, so nothing stitches them. But the
   * client's atlas loader does not walk folders either: it walks the sprites it has been told to
   * register, and loads each one from the resource manager by its own name. So all that is needed
   * is to name them — the client reads the file, reads the image, gives it a place, gives it a
   * texture box, uploads it and files it under its name. Registering after the atlas is built
   * would get a name and no place; registering before it is built is the whole job.
   */
  var ctmState = C.ctm = {
    /* flipped by installCtm(); the page reads it to know whether the seam is live */
    installed: false,
    names: null,          /* the atlas names the page wants */
    registered: 0,        /* how many were named to the client */
    inAtlas: 0,           /* how many came back with a place and a picture */
    missing: 0,           /* how many the client could not read — the pack is not loaded */
    quads: 0,             /* quads re-pointed at a connected picture */
    pixelQuads: 0,        /* of those, the ones pointed at a picture this page wrote */
    blocks: 0,            /* blocks whose quads were asked about */
    /* the pictures as pixels in the client's own atlas: what was written, where, and
     * the state of the pass that writes them */
    pixels: null,         /* atlas name -> the box a quad is pointed at */
    pixelCount: 0,        /* how many are in it: one read, asked once per face */
    /* Which pictures the faces of this world actually ask for. A 256 atlas holds about
     * seventy of the thousand a pack set names, so the seventy that go in have to be the
     * ones in front of the player -- and the only code that knows which those are is the
     * renderer, one face at a time. */
    wanted: null, wantTotal: 0,
    blit: null,           /* the pass itself, see ctmBlitState */
    gl: undefined, pixelModule: undefined,
    atlas: 'idle',        /* idle -> waiting -> live | missing */
    error: null, hooked: null, reloadAsked: false, reloads: 0
  };

  function ctmBlocksMap() {
    var m = mc();
    return (m && m.$textureMapBlocks) || null;
  }

  function ctmLocation(name) {
    var location = new nmu_ResourceLocation();
    nmu_ResourceLocation__init_(location, $rt_str(String(name)));
    return location;
  }

  function ctmBox(sprite) {
    if (!sprite) return null;
    var box = { minU: sprite.$minU, minV: sprite.$minV, maxU: sprite.$maxU, maxV: sprite.$maxV };
    if (!(box.maxU > box.minU) || !(box.maxV > box.minV)) return null;
    return box;
  }

  /** Name every picture to the client, before it builds the atlas. */
  /**
   * Which atlas this is. The blocks atlas is the one the client keeps in its own field; the
   * same build runs for the item atlas, and a glass tile in there would be a wasted place. Before
   * the client object exists the path it was built with is all there is to go on.
   */
  function ctmIsBlocksAtlas(map) {
    var blocks = ctmBlocksMap();
    if (blocks) return blocks === map;
    try { return String(map.$basePath) === 'textures/atlas/blocks.png'; } catch (e) { return false; }
  }

  /* ---------- the pictures the client cannot find ----------
   *
   * A pack the client has not been told about is still a pack the page can read, and the page can
   * read every file the rules name. So the bytes come with the names, and the one place the client
   * goes looking for them — its resource manager — is answered from here when it asks for a file
   * this seam is holding. Everything after that point is the client's own code: it decodes the PNG,
   * stitches the sprite, gives it a place and a texture box, uploads it and files it under its name.
   */
  function ctmStream(bytes) {
    var length = bytes.length | 0;
    var buffer = $rt_createByteArray(length);
    var data = buffer.data;
    for (var i = 0; i < length; i++) data[i] = bytes[i] | 0;
    var stream = new ji_ByteArrayInputStream();
    ji_ByteArrayInputStream__init_(stream, buffer);
    return stream;
  }

  function ctmResource(location, bytes) {
    var resource = new nmcr_SimpleResource();
    nmcr_SimpleResource__init_(resource, $rt_str('potatoClient connected textures'), location,
      ctmStream(bytes), null, null);
    return resource;
  }

  /**
   * Whether the client is on its title screen right now.
   *
   * The page needs a readiness answer it cannot get wrong. "A screen is on display"
   * is not one: the client puts a screen up while it is still loading, which is how a
   * launch that answered that way registered a thousand atlas sprites into the splash
   * screen and stopped there. The title screen is a specific class, and this is the
   * same test the Mods button uses.
   */
  C.onTitleScreen = function () {
    var m = mc();
    if (!m) return false;
    try { return !!m.$currentScreen && isTitleScreen(m.$currentScreen); } catch (e) { return false; }
  };

  /**
   * Whether the client is past its own loading screen.
   *
   * The rebuild this seam asks for is the client's own refreshResources, and the loading
   * screen is running that same load to get the game up: asking for one from here while it
   * runs is a reload inside a reload, and the launch stops on the splash screen with nothing
   * drawn. The request is kept, and answered on the first frame after the client is up —
   * which is the same work, a few seconds later, with nothing above it in the stack.
   */
  function ctmCanFlush() {
    var m = mc();
    if (!m) return false;
    try { if (m.$loadingScreen) return false; } catch (e) { /* not this build */ }
    try { if (m.$loadingScreenRenderer) return false; } catch (e) { /* older spelling */ }
    return true;
  }

  /**
   * Whether a running world exists — the only place a rebuild may be asked for.
   *
   * The rebuild is the heaviest thing this seam can do, and the one time it is never
   * needed is before a world: the atlas that matters is the one built when the world
   * loads, and that build already sees the names this seam registered. So nothing is
   * rebuilt at the title screen, and a launch cannot be made to wait on this code.
   */
  /**
   * The class name of a client object, read from its own markers.
   *
   * Never by calling toString: that is a client method, and this is used on the screen
   * the client is drawing with.
   */
  function ctmClassName(value) {
    if (!value || typeof value !== 'object') return null;
    try {
      var marks = [value.$javaName, value.__teavm_class__, value.constructor && value.constructor.$meta && value.constructor.$meta.name,
        value.constructor && value.constructor.name];
      for (var i = 0; i < marks.length; i++) {
        var one = marks[i];
        if (typeof one === 'string' && one && one !== 'Object') return one;
      }
    } catch (e) { return null; }
    return null;
  }

  /**
   * Whether the screen the client has up is one it shows while it is joining.
   *
   * "A screen is up" is not "a join is running": this build keeps a screen object in
   * $currentScreen while the player is playing, so the seam read a player standing in
   * their world as a client still loading it, forever. What matters is which screen:
   * the download-terrain and progress screens mean loading, anything else does not.
   */
  function ctmJoinScreen(m) {
    var screen = null;
    try { screen = m && m.$currentScreen; } catch (e) { screen = null; }
    if (!screen) return null;
    var name = ctmClassName(screen);
    if (name && /downloadterrain|working|progress|loading|connecting|reconnect/i.test(name)) return name;
    return null;
  }

  /** a world object exists -- set the moment a join starts, long before it is playable */
  function ctmWorldUp() {
    var m = mc();
    if (!m) return false;
    try { return !!m.$world; } catch (e) { return false; }
  }

  /** a world, with no screen over it: playable, not joining, not paused */
  function ctmInGame() {
    if (!ctmWorldUp()) return false;
    return !ctmJoinScreen(mc());
  }

  /**
   * Whether asking for a texture reload right now cannot land inside the client's own
   * load. This is the freeze, and it is what this function exists for.
   *
   * Three states, and only the last two are safe:
   *
   *  - no world: the menu. A reload here is what the packs screen does, and it cannot
   *    interrupt a join.
   *  - a world and a screen over it: joining, or paused. Never.
   *  - a world with nothing over it, some time after the world appeared: playing.
   *
   * The wait is there because joining a singleplayer world does not put a GuiScreen up
   * -- it uses the client's own loading screen, which on this build is never cleared --
   * so "a world with no screen over it" is also true in the middle of a singleplayer
   * load. Time is the only signal that covers that case, and a reload asked for at 15
   * seconds is a reload asked for after the terrain.
   */
  function ctmSettle() {
    var now = (typeof Date !== 'undefined' && Date.now) ? Date.now() : 0;
    /* how long after a world appears the game may be considered settled. A knob, not a
     * constant, because a slow machine joins slowly: window.__potatoCtmSettleMs */
    var settleMs = Number(window.__potatoCtmSettleMs);
    if (!(settleMs >= 0)) settleMs = 15000;
    /* Not at the menu either. The title screen is where the client's own startup load
     * runs, and a reload asked for there is the same reload inside a load. Nothing here
     * needs a rebuild without a world: the atlas that matters is built when one loads. */
    /* the clock starts when the player is actually in the world, and resets whenever
     * they are not: a world is created before its terrain arrives, and a timer started
     * there fires in the middle of the join, which is the freeze this waits out */
    if (!ctmInGame()) {
      ctmState.worldSeenAt = 0;
      return false;
    }
    if (!ctmState.worldSeenAt) ctmState.worldSeenAt = now;
    return (now - ctmState.worldSeenAt) >= settleMs;
  }

  /**
   * The name a resource location stands for, read off its two fields.
   *
   * Not location.toString(): that is a client method, and this runs on **every** lookup
   * the client's resource manager makes — thousands of them inside one texture reload.
   * A TeaVM method called from inside another client call is a state machine starting in
   * the middle of one that is already yielding, and a launch that does it a few thousand
   * times stops on the splash screen. The fields are two strings; reading them cannot
   * suspend, and they are what toString() would have concatenated anyway.
   */
  function ctmName(location) {
    if (!location || typeof location !== 'object') return null;
    var domain = null, path = null;
    try {
      domain = $rt_ustr(location.$resourceDomain);
      path = $rt_ustr(location.$resourcePath);
    } catch (e) { return null; }
    if (!path) return null;
    return (domain || 'minecraft') + ':' + path;
  }

  /**
   * The file the client asked for, if this seam is holding it.
   *
   * The atlas does not ask for the sprite's name: it asks for the texture file behind it,
   * textures/<name>.png. Both spellings are tried, because the rules name sprites and
   * the resource manager names files, and matching only one of them serves nothing.
   */
  function ctmServe(location) {
    var files = ctmState.files;
    if (window.__potatoCtmRebuild !== true || !files || !location) return null;
    /* A settled game, and nothing else.
     *
     * The client calls this from inside its own texture build, once per location, and
     * each call turns two client strings into a name. A join runs that build while the
     * terrain is still arriving, and doing this work a few thousand times inside a call
     * the client is already yielding from is a freeze on the way into the world. So
     * during a join this answers null and the client uses its own resource; the build
     * this seam asks for once the game has settled runs it for real. */
    if (!ctmSettle()) return null;
    var requested = ctmName(location);
    if (!requested) return null;
    var bytes = ctmFileFor(requested);
    if (!bytes) return null;
    /* built once per picture and handed out again: a resource is a client object, and
     * making a thousand of them per reload is work the client does not need twice */
    var built = ctmState.resources || (ctmState.resources = {});
    if (built[requested]) return built[requested];
    var made = ctmResource(location, bytes);
    built[requested] = made;
    return made;
  }

  function ctmRegister(map) {
    var names = ctmState.names;
    if (window.__potatoCtmRebuild !== true || !names || !names.length) return;
    /* The same rule, for the same reason: registering names into the build a join runs
     * is work inside a call that is yielding, and that is the freeze on the way in. */
    if (!ctmSettle()) return;
    /* A pack set can name more pictures than this machine can stitch: the read that
     * produced a thousand of them had every pack in storage in it, and registering all
     * of them turned one texture reload into a screen that never draws. The cap is a
     * budget, not a rule of the format: it is reported, so a pack whose picture is past
     * it says so instead of silently doing nothing. */
    var LIMIT = 320;
    var named = 0;
    for (var i = 0; i < names.length && named < LIMIT; i++) {
      try {
        nmcrt_TextureMap_registerSprite(map, ctmLocation(names[i]));
        named++;
      } catch (e) {
        if (!ctmState.error) ctmState.error = 'register ' + names[i] + ': ' + (e && e.message ? e.message : e);
      }
    }
    ctmState.registered = named;
    ctmState.budget = names.length > LIMIT ? names.length - LIMIT : 0;
  }

  /** After the atlas is built: which of those names actually got a picture. */
  function ctmVerify(map) {
    var names = ctmState.names;
    if (!names || !names.length || !map || !map.$mapUploadedSprites) return;
    /* an atlas built before the game settled has none of these names in it: the build
     * that counts is the one this seam asks for */
    if (!ctmSettle()) return;
    var uploaded = map.$mapUploadedSprites;
    var size = 0;
    try { size = ju_HashMap_size(uploaded); } catch (e) { size = 0; }
    /* a whole blocks atlas holds hundreds of sprites; anything smaller is a build in progress */
    if (size < 64) return;
    var live = 0, absent = 0;
    for (var i = 0; i < names.length; i++) {
      var sprite = null;
      try { sprite = ju_HashMap_get(uploaded, $rt_str(names[i])); } catch (e) { sprite = null; }
      if (sprite && sprite !== map.$missingImage && ctmBox(sprite)) live++;
      else absent++;
    }
    /* the pictures this page wrote into the atlas are not the client's sprites: a build
     * that never heard of those names would otherwise report zero and turn the seam off,
     * which is the one thing that must not happen after the pixels are in */
    if (ctmState.pixels && Object.keys(ctmState.pixels).length) {
      ctmState.missing = absent;
      ctmState.atlas = 'live';
      if (!ctmState.inAtlas) ctmState.inAtlas = Object.keys(ctmState.pixels).length;
      return;
    }
    ctmState.inAtlas = live;
    ctmState.missing = absent;
    ctmState.atlas = live ? 'live' : 'missing';
    /* the build these names were registered into has them: a rebuild would only throw
     * away the atlas the client just made */
    if (live) ctmState.reloadAsked = false;
    /* the pictures are in the atlas, but every chunk in the world was built from the model's own
     * coordinates and is still cached that way. Loaded chunks are re-meshed where the client owns
     * that: loadRenderers, on the game's thread, once. */
    if (live && !ctmState.worldRebuilt) ctmState.worldAsked = true;
  }

  /* ---------- the pictures, as pixels in the client's own atlas ----------
   *
   * Registering a name and waiting for the atlas to be built again is the path that needs
   * a reload, and a reload is what this client does not survive: a texture build inside a
   * running world stops the game. The atlas is a GL texture, though, and a texture this
   * page can write to. So the picture goes into texels no sprite occupies, and a quad's own
   * UVs are moved onto them. The client never learns a sprite was added, so there is
   * nothing for it to rebuild, and a face pointed at those coordinates draws the picture
   * with the atlas the client already has bound.
   *
   * The seam is the same one ctmSwap uses, minus the sprite. Everything that could be
   * guessed is refused instead: no atlas size, no place; no sprite list, no write. A
   * rectangle in the wrong place is not a missing connected texture, it is some block in
   * the game drawn with the wrong picture.
   */

  var CTM_BLIT_LIMIT = 96;      /* pictures per atlas: a budget, and it is reported */
  // Uploads share the render thread with joining and drawing. Keep batches small.
  var CTM_BLIT_PER_FRAME = 4;

  /** the page's own handle on the client's GPU, for reading and writing its textures */
  function ctmGl() {
    if (ctmState.gl !== undefined) return ctmState.gl;
    var seam = null;
    try {
      seam = window.ForgeJS.require('tools/forgejs/forge/gl.js').createGl({ bridge: window.forgejsClient || null });
    } catch (e) { seam = null; }
    ctmState.gl = seam;
    return seam;
  }

  function ctmPixelModule() {
    if (ctmState.pixelModule !== undefined) return ctmState.pixelModule;
    var module = null;
    try { module = window.ForgeJS.require('tools/forgejs/forge/atlasplan.js'); } catch (e) { module = null; }
    ctmState.pixelModule = module;
    return module;
  }

  /**
   * The bytes for a picture, however the pack spelled the key.
   *
   * The rules name sprites; the resource manager names files. Both spellings are tried,
   * and a name that already ends in .png is not given a second one.
   */
  function ctmFileFor(name) {
    var files = ctmState.files;
    if (!files || !name) return null;
    var bytes = files[name];
    if (!bytes) {
      var file = /^([^:]+):textures\/(.+)\.png$/i.exec(name);
      if (file) bytes = files[file[1] + ':' + file[2]];
    }
    if (!bytes && !/\.png$/i.test(name)) bytes = files[name + '.png'];
    return (bytes && bytes.length) ? bytes : null;
  }

  /** a PNG decoded by the browser that is already running: no client code in it */
  function ctmDecode(bytes) {
    try {
      var copy = new Uint8Array(bytes.length);
      copy.set(bytes);
      var blob = new window.Blob([copy], { type: 'image/png' });
      if (typeof window.createImageBitmap === 'function') return window.createImageBitmap(blob);
      return new Promise(function (resolve, reject) {
        var url = window.URL.createObjectURL(blob);
        var image = new window.Image();
        image.onload = function () { window.URL.revokeObjectURL(url); resolve(image); };
        image.onerror = function () { window.URL.revokeObjectURL(url); reject(new Error('not a picture')); };
        image.src = url;
      });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  /** the handle the client gave its blocks atlas, read as a field and never generated */
  function ctmAtlasHandle(map) {
    /* -1 is the client's own "not generated yet", and a negative handle is not a texture:
     * reading it as one sends every later lookup somewhere that does not exist */
    var names = ['glTextureId', 'field_110553_a'];
    for (var i = 0; i < names.length; i++) {
      var held = 0;
      try { held = map['$' + names[i]] | 0; } catch (e) { held = 0; }
      if (held > 0) return held;
    }
    return 0;
  }

  /** the client's own record of how large the texture it uploaded is, if it has one */
  function ctmTextureSize(wrapper, map) {
    var pairs = [['width5', 'height6'], ['width4', 'height5'], ['width', 'height']];
    for (var i = 0; i < pairs.length; i++) {
      var width = 0, height = 0;
      try { width = wrapper['$' + pairs[i][0]] | 0; } catch (e) { width = 0; }
      try { height = wrapper['$' + pairs[i][1]] | 0; } catch (e) { height = 0; }
      if (width >= 64 && height >= 64) return { width: width, height: height };
    }
    /* TextureMap on this build carries width/height as $width8 and $height11:
     * TeaVM appends a number when a name is used more than once in the class tree, and
     * the plain spelling is a field that does not exist. Read from the client's own
     * source, not guessed. */
    var byMap = [['width8', 'height11'], ['width', 'height']];
    for (var j = 0; j < byMap.length; j++) {
      var width2 = 0, height2 = 0;
      try { width2 = map['$' + byMap[j][0]] | 0; } catch (e) { width2 = 0; }
      try { height2 = map['$' + byMap[j][1]] | 0; } catch (e) { height2 = 0; }
      if (width2 >= 64 && height2 >= 64) return { width: width2, height: height2 };
    }
    return null;
  }

  /** two or three sprites the client always has, for the size when it does not record one */
  function ctmKnownSprites(map) {
    var known = ['minecraft:blocks/stone', 'minecraft:blocks/dirt', 'minecraft:blocks/glass'];
    var out = [];
    for (var i = 0; i < known.length; i++) {
      var sprite = null;
      try { sprite = nmcrt_TextureMap_getAtlasSprite(map, $rt_str(known[i])); } catch (e) { sprite = null; }
      if (sprite && sprite !== map.$missingImage) out.push(sprite);
    }
    return out;
  }

  /**
   * The atlas this page may write into, or null.
   *
   * Null is an answer, not a failure: the atlas is only writable once the client has
   * uploaded it, and the caller reports which of those it is missing.
   */
  function ctmAtlasTarget() {
    /* Every refusal names itself. "No target" on its own is a report that cannot be acted
     * on, and it is the difference between a texture handle that has not been generated and
     * a GPU object the page cannot find. */
    var map = ctmBlocksMap();
    if (!map) return { why: 'the client has no blocks atlas yet' };
    var handle = ctmAtlasHandle(map);
    if (!handle) return { why: 'the blocks atlas has no texture handle yet' };
    var seam = ctmGl();
    if (!seam) return { why: 'the page has no GL seam to write with' };
    var wrapper = null;
    try { wrapper = seam.textureOf ? seam.textureOf(handle) : null; } catch (e) { wrapper = null; }
    if (!wrapper) return { why: 'the client has no GPU object for atlas texture ' + handle };
    var raw = null;
    try { raw = wrapper.$ptr0 || wrapper.$texture || null; } catch (e) { raw = null; }
    if (!raw) return { why: 'atlas texture ' + handle + ' has no WebGL handle in it' };
    var target = { map: map, handle: handle, raw: raw, width: 0, height: 0, sprites: null, why: null };
    /* the sprite list is read once per atlas and kept: it is the list the plan needs and
     * the fallback for the size, and walking a thousand sprites twice is work the frame
     * that runs this cannot spare */
    target.sprites = ctmAtlasSprites(target);
    var size = ctmTextureSize(wrapper, map);
    if (!size && target.sprites) {
      var module = ctmPixelModule();
      var sized = module ? module.atlasSize(target.sprites) : null;
      if (sized) size = { width: sized.width, height: sized.height };
    }
    if (!size) {
      target.why = 'the atlas size could not be read (no texture size, and no sprite to measure)';
      return target;
    }
    target.width = size.width;
    target.height = size.height;
    return target;
  }

  /** the sprites the client uploaded, read out of its own map without calling it */
  function ctmAtlasSprites(target) {
    var module = ctmPixelModule();
    if (!module) return null;
    var map = target && target.map ? target.map : target;
    var uploaded = map ? map.$mapUploadedSprites : null;
    if (!uploaded) return null;
    var values = null;
    try { values = module.mapValues(uploaded); } catch (e) { values = null; }
    return values ? module.spritesIn(values, 64) : null;
  }

  /**
   * Whether this launch has turned the picture pass off.
   *
   * This is the one place in the page layer that writes into a texture the game is drawing
   * with, so it is the one thing that gets a switch a player can reach without a new build:
   *   localStorage.setItem('potato.ctmpixels', '0')  -> no writes, registration only
   *   localStorage.removeItem('potato.ctmpixels')    -> back to normal
   */
  function ctmPixelsOff() {
    try {
      if (window.localStorage && window.localStorage.getItem('potato.ctmpixels') === '0') return true;
    } catch (e) { /* a blocked storage is not a switch */ }
    return window.__potatoCtmPixels === false;
  }

  function ctmBlitState() {
    var blit = ctmState.blit;
    if (!blit) {
      blit = ctmState.blit = {
        map: null, handle: 0, width: 0, height: 0, generation: 0,
        prepared: false, done: false, uploads: [], images: null, names: null, raw: null, sprites: null,
        waiting: 0, count: 0, planned: 0, skipped: 0, budget: 0, failed: 0,
        full: false, error: null, why: null, at: 0, next: 0
      };
    }
    return blit;
  }

  /** a new atlas: what was written into the old one went with it, so nothing is claimed */
  function ctmForgetPixels(blit, target) {
    blit.map = target.map;
    blit.handle = target.handle;
    blit.width = target.width;
    blit.height = target.height;
    blit.prepared = false;
    blit.done = false;
    blit.uploads = [];
    blit.images = null;
    blit.names = null;
    blit.waiting = 0;
    blit.count = 0;
    blit.planned = 0;
    blit.skipped = 0;
    blit.budget = 0;
    blit.failed = 0;
    blit.full = false;
    blit.error = null;
    blit.why = null;
    blit.generation = (blit.generation | 0) + 1;
    ctmState.pixels = null;
    ctmState.pixelCount = 0;
    ctmState.inAtlas = 0;
    ctmState.atlas = 'writing';
  }

  function ctmDecoded(blit, generation, name, image) {
    if (blit.generation !== generation) return;
    if (image) blit.images[name] = image;
    blit.waiting = Math.max(0, (blit.waiting | 0) - 1);
    if (blit.waiting) return;
    var target = ctmAtlasTarget();
    if (!target || target.handle !== blit.handle) return;
    ctmPlacePictures(target, blit);
  }

  /**
   * The names, most asked for first.
   *
   * The atlas has room for a fraction of them, and rule order is the order the packs were
   * read in -- which is the order the launcher lists packs, not the order of anything in
   * front of the player. A stable sort, so the rule order still decides between equals.
   */
  function ctmOrderByWant(names, wanted) {
    var want = wanted || {};
    return names.slice().sort(function (a, b) {
      var wb = want[b] | 0;
      var wa = want[a] | 0;
      return wb - wa;
    });
  }

  /** one decode per picture, then a plan once they have all answered */
  function ctmPrepareBlit(target, blit) {
    var module = ctmPixelModule();
    if (!module) { blit.why = 'no atlas plan module'; blit.done = true; return; }
    var sprites = target.sprites || ctmAtlasSprites(target);
    if (!sprites) {
      /* the texels in use are what decides where a picture may go. Not knowing them is
       * not a reason to write anyway: it is the one mistake that is visible everywhere */
      blit.why = 'the client\'s sprite list could not be read, so no texel is known to be free';
      ctmState.atlas = 'unknown';
      blit.done = true;
      return;
    }
    var available = ctmOrderByWant(ctmState.names, ctmState.wanted);
    var names = available.slice(0, CTM_BLIT_LIMIT);
    blit.prepared = true;
    blit.images = {};
    blit.names = names;
    blit.waiting = names.length;
    var generation = blit.generation;
    for (var i = 0; i < names.length; i++) {
      (function (name) {
        var bytes = ctmFileFor(name);
        if (!bytes) { blit.waiting -= 1; return; }
        ctmDecode(bytes).then(function (image) {
          ctmDecoded(blit, generation, name, image);
        }, function () {
          ctmDecoded(blit, generation, name, null);
        });
      })(names[i]);
    }
    if (!blit.waiting) ctmPlacePictures(target, blit);
  }

  /** where every decoded picture goes, and what did not fit */
  function ctmPlacePictures(target, blit) {
    var module = ctmPixelModule();
    if (!module || !blit.images || !blit.names) { blit.done = true; return; }
    var pictures = [];
    for (var i = 0; i < blit.names.length; i++) {
      var image = blit.images[blit.names[i]];
      if (!image) continue;
      pictures.push({ name: blit.names[i], width: image.width | 0, height: image.height | 0 });
    }
    var sprites = target.sprites || ctmAtlasSprites(target);
    if (!sprites) { blit.why = 'the sprite list went away between the decode and the plan'; blit.done = true; return; }
    var planned = module.plan({
      width: target.width, height: target.height, sprites: sprites,
      pictures: pictures, limit: CTM_BLIT_LIMIT, pad: 1
    });
    blit.planned = planned.placements.length;
    blit.skipped = planned.skipped;
    blit.budget = planned.budget;
    blit.full = !!planned.full;
    blit.uploads = [];
    for (var k = 0; k < planned.placements.length; k++) {
      var place = planned.placements[k];
      blit.uploads.push({ place: place, image: blit.images[place.name] });
    }
    if (!blit.uploads.length) {
      blit.why = pictures.length
        ? 'no room in a ' + target.width + ' atlas for ' + planned.skipped + ' of these pictures'
        : 'none of the pictures could be decoded';
      ctmState.atlas = 'missing';
      blit.done = true;
      return;
    }
    ctmState.atlas = 'writing';
  }

  /** one texel, read back: "it uploaded" and "it has pixels in it" are different claims */
  function ctmReadTexel(gl, raw, x, y) {
    var framebuffer = null;
    var previous = null;
    try {
      framebuffer = gl.createFramebuffer();
      previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, raw, 0);
      var pixel = new Uint8Array(4);
      gl.readPixels(x | 0, y | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [pixel[0], pixel[1], pixel[2], pixel[3]];
    } catch (e) {
      return null;
    } finally {
      try { gl.bindFramebuffer(gl.FRAMEBUFFER, previous); } catch (e2) { /* nothing to put back */ }
      try { if (framebuffer) gl.deleteFramebuffer(framebuffer); } catch (e3) { /* the frame carries on */ }
    }
  }

  /**
   * Write the pictures into the atlas texture, a few per frame.
   *
   * The binding goes through the client (GlStateManager.bindTexture), and so does the
   * way back, because the client's cached handle is what every later bind compares
   * against: a cache that says one thing while the GPU holds another is how the client
   * skips a bind and draws with the wrong texture.
   */
  /**
   * A decoded picture as plain RGBA bytes.
   *
   * texSubImage2D accepts an ImageBitmap on paper, and every browser has its own opinion
   * about which overloads it takes. Four numbers and a byte array are not a question: they
   * are read off a 2D canvas once per picture -- the same canvas the sky uses to fit an
   * image -- and uploaded as width, height, format, type, pixels.
   */
  function ctmPicturePixels(image) {
    if (!image) return null;
    try { if (image.potatoPixels) return image.potatoPixels; } catch (e) { /* nothing cached */ }
    try {
      var width = image.width | 0;
      var height = image.height | 0;
      if (!width || !height) return null;
      var canvas = window.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      if (!context) return null;
      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0);
      var read = context.getImageData(0, 0, width, height);
      if (!read || !read.data || read.data.length !== width * height * 4) return null;
      var held = { width: width, height: height, data: new Uint8Array(read.data.buffer.slice(0)) };
      try { image.potatoPixels = held; } catch (e) { /* a picture that will not hold it */ }
      return held;
    } catch (e) {
      return null;
    }
  }

  /** write one picture into the atlas, in the form the context is most likely to take */
  function ctmWritePicture(gl, at, job) {
    var held = ctmPicturePixels(job.image);
    if (held) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, at.x, at.y, held.width, held.height,
        gl.RGBA, gl.UNSIGNED_BYTE, held.data);
      return 'bytes';
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, at.x, at.y, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, job.image);
    return 'image';
  }

  function ctmUploadBlit(target, blit) {
    var seam = ctmGl();
    var gl = null;
    try { gl = seam ? seam.context() : null; } catch (e) { gl = null; }
    if (!gl) {
      blit.why = 'no GL context to write into';
      blit.done = true;
      return 0;
    }
    /* The binding goes through the client when the client answers, because its cached handle
     * is what every later bind compares against. When it does not answer -- a resumable
     * method called from a page callback throws instead of returning -- the binding is done
     * directly and put back the same way, which is the same GPU state either way. */
    var bind = null;
    try { bind = C.lookup ? C.lookup('nleo_GlStateManager_bindTexture') : null; } catch (e) { bind = null; }
    var previous = 0;
    try { previous = seam.boundTexture ? (seam.boundTexture() | 0) : 0; } catch (e) { previous = 0; }
    var throughClient = false;
    if (typeof bind === 'function') {
      try { bind(target.handle); throughClient = true; } catch (e) {
        blit.bindError = blit.bindError || (e && e.message ? e.message : String(e));
        throughClient = false;
      }
    }
    try { gl.bindTexture(gl.TEXTURE_2D, target.raw); } catch (e) {
      blit.why = 'binding the atlas texture: ' + (e && e.message ? e.message : e);
      blit.done = true;
      return 0;
    }
    var flipped = null;
    try { flipped = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL); } catch (e) { flipped = null; }
    /* the picture's first row is the atlas's row 0, which is the row v = 0 samples -- the
     * client does not flip its own atlas, so neither does this */
    try { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); } catch (e) { /* no such pname */ }
    var batch = Math.min(CTM_BLIT_PER_FRAME, blit.uploads.length);
    var wrote = 0;
    for (var i = 0; i < batch; i++) {
      var job = blit.uploads.shift();
      var at = job.place;
      try {
        blit.via = ctmWritePicture(gl, at, job);
        ctmState.pixels = ctmState.pixels || {};
        if (!ctmState.pixels[at.name]) ctmState.pixelCount = (ctmState.pixelCount | 0) + 1;
        ctmState.pixels[at.name] = at.box;
        blit.count = (blit.count | 0) + 1;
        wrote += 1;
      } catch (e) {
        blit.failed = (blit.failed | 0) + 1;
        var glError = 0;
        try { glError = gl.getError ? (gl.getError() | 0) : 0; } catch (e2) { glError = 0; }
        if (!blit.error) {
          blit.error = 'texSubImage2D ' + at.name + ' at ' + at.x + ',' + at.y
            + ' for ' + at.width + 'x' + at.height + ': ' + (e && e.message ? e.message : e)
            + (glError ? ' (GL error ' + glError + ')' : '');
        }
      }
    }
    if (flipped !== null) {
      try { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipped); } catch (e) { /* put back failed */ }
    }
    if (!blit.uploads.length) {
      /* the picture is only in mip level 0. The whole chain is regenerated from level 0
       * once, which is the same work the client does after its own build, so a face at a
       * distance samples the picture and not whatever used to be in that corner */
      try { gl.generateMipmap(gl.TEXTURE_2D); } catch (e) { /* a texture with no mips */ }
      blit.done = true;
      blit.at = Date.now();
      ctmState.inAtlas = blit.count | 0;
      ctmState.atlas = ctmState.inAtlas ? 'live' : 'missing';
      if (ctmState.inAtlas) ctmState.reloadAsked = false;
      /* nothing written is a reason, not a silence: the first failure is what the report
       * has to say, because the alternative is another launch that cannot act on it */
      if (!ctmState.inAtlas && !blit.why) {
        blit.why = blit.error
          ? (blit.failed | 0) + ' of ' + (blit.planned | 0) + ' writes failed: ' + blit.error
          : 'the plan placed nothing to write';
      }
      var first = Object.keys(ctmState.pixels || {})[0];
      if (first) {
        var box = ctmState.pixels[first];
        var texel = ctmReadTexel(gl, target.raw,
          Math.round(box.minU * target.width) + 1, Math.round(box.minV * target.height) + 1);
        blit.readback = texel;
        if (texel && !(texel[0] || texel[1] || texel[2] || texel[3])) {
          blit.why = 'the picture was written and the texel came back empty';
        }
      }
    }
    /* the way back, in the same idiom as the way in */
    if (throughClient) {
      try { bind(previous || target.handle); } catch (e) { /* the frame carries on */ }
    } else {
      try {
        var back = (previous && seam.textureOf) ? seam.textureOf(previous) : null;
        var backRaw = back ? (back.$ptr0 || back.$texture || null) : null;
        gl.bindTexture(gl.TEXTURE_2D, backRaw || target.raw);
      } catch (e) { /* the frame carries on */ }
    }
    if (gl.getError) { try { gl.getError(); } catch (e) { /* clearing is best effort */ } }
    return wrote;
  }

  /**
   * One step of the picture pass, from the client's own frame.
   *
   * Nothing here starts client work: the decode is the browser's, the write is a plain
   * texSubImage2D, and the two calls into the client are bindTexture, which is what the
   * sky does every frame. A step that has nothing to do answers 0 and is not asked again
   * until the next atlas.
   */
  function ctmBlitStep() {
    var blit = ctmBlitState();
    blit.steps = (blit.steps | 0) + 1;
    /* Every way out of here leaves a sentence behind. A pass that quietly does nothing is
     * indistinguishable from a pass that was never asked for, and that ambiguity has
     * already cost this feature a launch. */
    if (!ctmState.names || !ctmState.names.length) { blit.why = 'no pictures named yet'; return 0; }
    if (ctmPixelsOff()) {
      blit.done = true;
      blit.why = 'the picture pass is off (potato.ctmpixels=0)';
      return 0;
    }
    /* As soon as a world is up, and not one second later. A face is baked into its chunk's
     * own buffer when that chunk is meshed, so a picture written after the mesh is a picture
     * that cannot appear until the chunk is meshed again. The join is the window: the atlas
     * exists (the client built it on the way in) and most chunks have not been meshed yet.
     * The 15 second settle is about touching the client -- registering names, serving files
     * -- and none of that happens here. */
    if (!ctmWorldUp()) {
      blit.why = 'no world yet';
      return 0;
    }
    var now = Date.now();
    if (!blit.firstSeen) blit.firstSeen = now;
    if (blit.next && now < blit.next) return 0;
    /* the identity of the atlas, not just whether this pass finished: a client that
     * builds a new atlas for its own reasons has thrown the pixels away with the old one,
     * and that is the one case where a finished pass starts again */
    var map = ctmBlocksMap();
    if (blit.done && blit.map && blit.map === map) return 0;
    /* The same atlas as the last frame reads the same sprites: walking a thousand of them
     * once per frame is the kind of cost that turns a join into a long one. */
    var target = null;
    if (map && blit.map === map && blit.handle === ctmAtlasHandle(map)
        && blit.width && blit.height && blit.sprites && blit.raw) {
      target = {
        map: map, handle: blit.handle, raw: blit.raw,
        width: blit.width, height: blit.height, sprites: blit.sprites, why: null
      };
    } else {
      target = ctmAtlasTarget();
      if (target && target.width) { blit.raw = target.raw; blit.sprites = target.sprites; }
    }
    if (!target || !target.width) {
      blit.why = (target && target.why) || 'no atlas to write into yet';
      blit.next = now + 1000;
      return 0;
    }
    /* A 256 atlas holds about seventy of these pictures and the pack set names a thousand,
     * so the plan is not "the first seventy": it is the seventy the faces ask for. Asking
     * starts with the first chunk mesh, which is a second or two into the join -- long
     * before the last chunk of the view is meshed, and the only moment when the answer can
     * still change what is drawn. After twenty seconds the world has been meshed with or
     * without asks, and the plan goes ahead on rule order. */
    var asked = ctmState.wantTotal | 0;
    var waited = (now - (blit.firstSeen | 0)) | 0;
    if (!blit.prepared && !asked && waited < 20000) {
      blit.why = 'waiting for a face to select its first CTM tile (' + Math.round(waited / 1000) + ' s)';
      return 0;
    }
    blit.why = null;
    if (blit.map !== target.map || blit.handle !== target.handle
        || blit.width !== target.width || blit.height !== target.height) {
      ctmForgetPixels(blit, target);
    }
    if (blit.done) return 0;
    if (!blit.prepared) { ctmPrepareBlit(target, blit); return 0; }
    if (blit.waiting) { blit.why = 'decoding the pictures'; return 0; }
    return ctmUploadBlit(target, blit);
  }

  /** whether the picture pass has anything left to do for the atlas on screen */
  function ctmWantsFrame() {
    if (!ctmState.names || !ctmState.names.length) return false;
    var blit = ctmState.blit;
    if (!blit) return true;
    if (!blit.done) return true;
    var map = ctmBlocksMap();
    if (!map) return false;
    return blit.map !== map;
  }

  /* ---------- the neighbour test and the re-bake ---------- */

  function ctmFace(face) {
    try {
      if (face === nmu_EnumFacing_UP) return 'up';
      if (face === nmu_EnumFacing_DOWN) return 'down';
      if (face === nmu_EnumFacing_NORTH) return 'north';
      if (face === nmu_EnumFacing_SOUTH) return 'south';
      if (face === nmu_EnumFacing_EAST) return 'east';
      if (face === nmu_EnumFacing_WEST) return 'west';
    } catch (e) { /* an enum that is not initialised yet */ }
    return null;
  }

  /** The same question the format means by connect=block: is that neighbour the same block. */
  function ctmSame(access, pos, blockId) {
    return function (dx, dy, dz) {
      if (!access || !pos) return false;
      var at = new nmum_BlockPos();
      nmum_BlockPos__init_1(at, (pos.$x0 | 0) + dx, (pos.$y0 | 0) + dy, (pos.$z0 | 0) + dz);
      var state = access.$getBlockState(at);
      if (!state || !state.$block) return false;
      var other = null;
      try { other = nmb_Block_getIdFromBlock(state.$block) | 0; } catch (e) { return false; }
      return other === (blockId | 0);
    };
  }

  /** One face asked for this picture. Counted, so the few texels go to what is in front. */
  function ctmWant(name) {
    var want = ctmState.wanted || (ctmState.wanted = {});
    want[name] = (want[name] | 0) + 1;
    ctmState.wantTotal = (ctmState.wantTotal | 0) + 1;
  }

  /** Which picture for this face, with these neighbours. The page owns the rules. */
  var ctmBlockCandidates = new WeakMap();

  function ctmResolve(blockId, texture, face, same, name, meta) {
    var resolve = window.__potatoCtmResolve;
    if (typeof resolve !== 'function') return null;
    try { return resolve(blockId, texture, face, same, name, meta); }
    catch (e) {
      if (!ctmState.error) ctmState.error = 'resolve: ' + (e && e.message ? e.message : e);
      return null;
    }
  }

  /**
   * Move a quad's texture coordinates from its own picture to another in the same atlas, on a copy.
   * A BakedQuad is shared by every block that uses that model: editing it in place would move the
   * texture of every glass block in the world at once.
   */
  /* VertexFormat.BLOCK, in floats: position 3, colour 1, texture 2, normal 1 — seven per vertex,
   * so the texture pair sits at 4 and every step is 7. */
  var CTM_STRIDE = 7;
  var CTM_UV = 4;

  function ctmVertexData(quad) {
    var data = quad.$vertexData;
    if (!data) return null;
    if (data.data && data.data.buffer) return data.data;         /* the port's int[] object */
    if (data.buffer && typeof data.length === 'number') return data; /* a plain typed array */
    return null;
  }

  function ctmMove(quad, from, to) {
    var original = ctmVertexData(quad);
    if (!original) return null;
    var fromWidth = from.maxU - from.minU;
    var fromHeight = from.maxV - from.minV;
    if (!(fromWidth > 0) || !(fromHeight > 0)) return null;
    /* the coordinates are read and written through the copy, so the model's own quad keeps the
     * texture every other block on that model is using */
    var moved = new Int32Array(original);
    var floats = null;
    try { floats = new Float32Array(moved.buffer, 0, moved.length); } catch (e) { return null; }

    var toWidth = to.maxU - to.minU;
    var toHeight = to.maxV - to.minV;
    var count = 0;
    for (var at = CTM_UV; at + 1 < floats.length; at += CTM_STRIDE) {
      var u = (floats[at] - from.minU) / fromWidth;
      var v = (floats[at + 1] - from.minV) / fromHeight;
      floats[at] = to.minU + u * toWidth;
      floats[at + 1] = to.minV + v * toHeight;
      count++;
    }
    if (!count) return null;

    var copyData = Object.create(Object.getPrototypeOf(quad.$vertexData));
    Object.keys(quad.$vertexData).forEach(function (key) { copyData[key] = quad.$vertexData[key]; });
    copyData.data = moved;
    var copy = Object.create(Object.getPrototypeOf(quad));
    Object.keys(quad).forEach(function (key) { copy[key] = quad[key]; });
    copy.$vertexData = quad.$vertexData.data ? copyData : moved;
    return copy;
  }

  /**
   * A list the renderer can read when the quads changed: it only ever asks for its size and its
   * index, so a plain array behind those two answers is a list as far as it is concerned.
   */
  function ctmList(items) {
    return {
      $size: function () { return items.length; },
      $get2: function (i) { return items[i]; },
      $isEmpty: function () { return items.length === 0; }
    };
  }

  /** The quads for one block, with the faces the pack has a picture for pointed at it. */
  C.ctmPictureTrace = function () {
    return {
      wanted: Object.assign({}, ctmState.wanted),
      written: Object.keys(ctmState.pixels || {})
    };
  };

  var ctmTrace = Object.create(null);
  function ctmCount(stage) {
    ctmTrace[stage] = (ctmTrace[stage] || 0) + 1;
  }

  // Never let the optional seam monopolize a chunk-meshing burst. Exhausted
  // batches keep vanilla quads until a later normal mesh, never force a rebuild.
  var ctmMeshLeft = 0;
  var ctmMeshMillis = 0;
  function ctmMeshNow() {
    return window.performance && typeof window.performance.now === 'function'
      ? window.performance.now() : Date.now();
  }
  function ctmResetMeshBudget() {
    ctmMeshLeft = 128;
    ctmMeshMillis = 0;
  }
  function ctmSpendMesh(started) {
    if (!ctmMeshLeft) { ctmCount('mesh count cap'); return false; }
    if (ctmMeshMillis + ctmMeshNow() - started >= 2) {
      ctmCount('mesh time cap');
      return false;
    }
    ctmMeshLeft--;
    return true;
  }

  var ctmMeshingChunk = null;
  var ctmWaitingChunks = new Map();
  var ctmBudgetRetries = new WeakMap();
  function ctmSameSection(chunk, saved) {
    var pos = chunk.$position19;
    return pos && chunk.$world9 === saved.world
      && pos.$x0 === saved.x && pos.$y0 === saved.y && pos.$z0 === saved.z;
  }
  function ctmRememberChunk(budget) {
    var chunk = ctmMeshingChunk;
    var pos = chunk && chunk.$position19;
    if (!pos || ctmWaitingChunks.has(chunk) || ctmWaitingChunks.size >= 64) return;
    if (!budget && ctmState.blit && ctmState.blit.done) return;
    var past = budget && ctmBudgetRetries.get(chunk);
    if (past && ctmSameSection(chunk, past) && past.tries >= 2) {
      ctmCount('chunk sections at retry limit');
      return;
    }
    ctmWaitingChunks.set(chunk, { x: pos.$x0, y: pos.$y0, z: pos.$z0, world: chunk.$world9,
      budget: !!budget, tries: past && ctmSameSection(chunk, past) ? past.tries : 0 });
    ctmCount(budget ? 'chunk sections waiting for mesh budget' : 'chunk sections waiting for tiles');
  }
  function ctmRetryOneChunk() {
    if (!ctmWaitingChunks.size || !ctmState.blit || !ctmState.blit.done) return;
    if (!ctmState.pixelCount || window.__potatoCtm === false) { ctmWaitingChunks.clear(); return; }
    var game = mc();
    if (!game || !game.$world || ctmJoinScreen(game)) return;
    var entry = ctmWaitingChunks.entries().next().value;
    var chunk = entry[0], saved = entry[1];
    if (saved.budget && ctmState.frames % 4 !== 0) return;
    ctmWaitingChunks.delete(chunk);
    if (saved.world === game.$world && ctmSameSection(chunk, saved)) {
      if (saved.budget) { saved.tries++; ctmBudgetRetries.set(chunk, saved); }
      // This client method only sets dirty flags. Its normal scheduler does the mesh.
      nmcrc_RenderChunk_setNeedsUpdate(chunk, 0);
      ctmCount(saved.budget ? 'chunk sections queued after budget skip' : 'chunk sections queued after upload');
    }
  }

  function ctmSwap(state, pos, access, list) {
    if (!ctmJoinReady || !ctmState.names || !ctmState.names.length || window.__potatoCtm === false) return null;
    if (!list || !state || !pos) { ctmCount('missing inputs'); return null; }
    /* Not gated on the pictures being in yet. The faces are baked into a chunk's own
     * buffer the moment they are meshed, so the ask has to be recorded on the way past even
     * when there is nothing to answer it with -- that list of asks is what decides which
     * pictures are worth the atlas's few free texels. */
    var live = (ctmState.inAtlas | 0) > 0;
    var block = state.$block;
    if (!block) { ctmCount('missing block'); return null; }
    var identity = ctmBlockCandidates.get(block);
    if (!identity) {
      var id, blockName = null;
      try { id = nmb_Block_getIdFromBlock(block) | 0; }
      catch (e) { ctmCount('block ID error'); return null; }
      try {
        var key = nmur_RegistryNamespacedDefaultedByKey_getNameForObject(nmb_Block_REGISTRY, block);
        if (key) blockName = $rt_ustr(nmu_ResourceLocation_toString(key));
      } catch (e) { /* numeric and sprite matches still work */ }
      var mayMatch = window.__potatoCtmMayMatchBlock;
      identity = { id: id, name: blockName,
        candidate: typeof mayMatch !== 'function' || mayMatch(blockName, id) };
      ctmBlockCandidates.set(block, identity);
    }
    if (!identity.candidate) { ctmCount('block excluded before mesh budget'); return null; }
    var started = ctmMeshNow();
    if (!ctmSpendMesh(started)) { ctmCount('mesh budget skipped candidate list'); ctmRememberChunk(true); return null; }
    try { return ctmSwapCandidate(state, pos, access, list, identity, live, started); }
    finally { ctmMeshMillis += ctmMeshNow() - started; }
  }

  function ctmSwapCandidate(state, pos, access, list, identity, live, started) {
    var blockId = identity.id;
    var name = identity.name;
    var size = 0;
    try { size = list.$size() | 0; } catch (e) { ctmCount('list size error'); return null; }
    if (!size) { ctmCount('empty list'); return null; }
    var map = ctmBlocksMap();
    if (!map) { ctmCount('atlas unavailable'); return null; }
    if (name == null) ctmCount('block name missing');
    var meta = null;
    try { meta = state.$block.$getMetaFromState(state); } catch (e) { ctmCount('metadata error'); }
    ctmCount('usable lists');
    var items = null;
    for (var i = 0; i < size; i++) {
      if (i && !ctmSpendMesh(started)) { ctmCount('mesh budget cut list short'); ctmRememberChunk(true); break; }
      var quad = list.$get2(i);
      if (!quad || !quad.$sprite) { ctmCount('no sprite'); continue; }
      var face = ctmFace(quad.$face);
      if (!face) { ctmCount('unknown face'); continue; }
      var texture = null;
      try { texture = $rt_ustr(quad.$sprite.$iconName); } catch (e) { texture = null; }
      if (texture == null) ctmCount('sprite name missing');
      var chosen = ctmResolve(blockId, texture, face, ctmSame(access, pos, blockId), name, meta);
      if (!chosen || !chosen.tile) { ctmCount('no tile selected'); continue; }
      ctmWant(chosen.tile);
      if (!live) { ctmCount('atlas not live'); ctmRememberChunk(); continue; }
      var from = ctmBox(quad.$sprite);
      if (!from) { ctmCount('source UV missing'); continue; }
      /* a picture this page wrote into the atlas needs no sprite: the UVs are already in
       * the texture the quad is drawn with, so only the numbers move */
      var written = ctmState.pixels ? ctmState.pixels[chosen.tile] : null;
      if (written) {
        var pointed = ctmMove(quad, from, written);
        if (!pointed) { ctmCount('pixel remap failed'); continue; }
        if (!items) {
          items = new Array(size);
          for (var k0 = 0; k0 < size; k0++) items[k0] = list.$get2(k0);
        }
        items[i] = pointed;
        ctmState.quads++;
        ctmState.pixelQuads++;
        ctmCount('pixel remapped');
        continue;
      }
      var sprite = null;
      try { sprite = nmcrt_TextureMap_getAtlasSprite(map, $rt_str(chosen.tile)); } catch (e) { sprite = null; }
      if (!sprite || sprite === map.$missingImage) { ctmCount('tile absent from atlas'); continue; }
      var to = ctmBox(sprite);
      if (!to) { ctmCount('target UV missing'); continue; }
      var swapped = ctmMove(quad, from, to);
      if (!swapped) { ctmCount('sprite remap failed'); continue; }
      swapped.$sprite = sprite;
      if (!items) {
        items = new Array(size);
        for (var k = 0; k < size; k++) items[k] = list.$get2(k);
      }
      items[i] = swapped;
      ctmCount('sprite remapped');
      ctmState.quads++;
    }
    ctmState.blocks++;
    return items ? ctmList(items) : null;
  }

  /* ---------- what the page hands over ---------- */

  /**
   * The atlas names the pack's rules want, e.g. minecraft:mcpatcher/ctm/glass/5.png.
   *
   * Nothing is stitched here: they are named, and the next atlas build picks them up. The page
   * asks for that build with ctmRequestReload.
   */
  C.ctmFeed = function (names, files) {
    if (!Array.isArray(names)) return false;
    ctmState.names = names.slice();
    ctmState.files = files || null;
    /* new rules are new pictures: nothing already written is claimed for them */
    ctmState.blit = null;
    ctmState.pixels = null;
    ctmState.pixelCount = 0;
    ctmState.pixelQuads = 0;
    ctmState.wanted = null;
    ctmState.wantTotal = 0;
    ctmState.blocks = 0;
    ctmTrace = Object.create(null);
    ctmBlockCandidates = new WeakMap();
    ctmWaitingChunks.clear();
    ctmBudgetRetries = new WeakMap();
    ctmState.atlas = 'waiting';
    ctmState.inAtlas = 0;
    ctmState.missing = 0;
    ctmState.registered = 0;
    ctmState.frames = 0;
    return true;
  };

  /**
   * Ask for the atlas to be rebuilt, on the game's thread.
   *
   * A rebuild is a resumable client method, so it is flagged here and run at the end of the next
   * frame from the same place the screen queue is answered, never called from a callback.
   */
  /**
   * Ask the client to rebuild its block atlas -- off by default, and that is the point.
   *
   * Everything else this seam does happens *inside* a build the client already runs:
   * it hands over a picture, registers a name, counts what made it. Asking for a build
   * is the one thing that starts something of its own, and on this client it stops the
   * game: a texture reload is not something a running world survives here.
   *
   * The price is that the pictures have to wait for a build that happens for the
   * client's own reasons -- the next pack change, or the client's own texture reload
   * key. Paying it is the difference between connected textures that appear late and a
   * game that does not appear at all. window.__potatoCtmRebuild = true asks anyway.
   */
  C.ctmRequestReload = function () {
    if (window.__potatoCtmRebuild === true) {
      ctmState.reloadAsked = true;
      return true;
    }
    ctmState.reloadDeferred = (ctmState.reloadDeferred | 0) + 1;
    return false;
  };

  function ctmFlushReload() {
    var m = mc();
    /* asked for only when the launch says so, and only once the game has settled: a
     * texture reload in a running world is the freeze */
    if (window.__potatoCtmRebuild !== true) { ctmState.reloadAsked = false; ctmState.worldAsked = false; return; }
    if (!ctmSettle()) return;
    if (ctmState.reloadAsked) {
      ctmState.reloadAsked = false;
      if (!m) { ctmState.error = 'no client instance to reload textures for'; return; }
      /* one rebuild per atlas this seam needs, and never a second one for the same
       * names: a rebuild loop is a game that never draws a frame */
      if ((ctmState.reloads | 0) >= 3) { ctmState.error = 'the atlas was rebuilt three times; not again'; return; }
      try {
        nmc_Minecraft_refreshResources(m);
        ctmState.reloads = (ctmState.reloads | 0) + 1;
      } catch (e) {
        ctmState.error = 'reload: ' + (e && e.message ? e.message : e);
      }
      return;
    }
    if (ctmState.worldAsked) {
      ctmState.worldAsked = false;
      ctmState.worldRebuilt = (ctmState.worldRebuilt | 0) + 1;
      if (!m || !m.$renderGlobal || !m.$world) return;
      try {
        nmcr_RenderGlobal_loadRenderers(m.$renderGlobal);
      } catch (e) {
        ctmState.error = 'world: ' + (e && e.message ? e.message : e);
      }
    }
  }

  C.ctmSummary = function () {
    return {
      named: ctmState.names ? ctmState.names.length : 0,
      held: ctmState.files ? Object.keys(ctmState.files).length : 0,
      registered: ctmState.registered, inAtlas: ctmState.inAtlas,
      budget: ctmState.budget | 0, missing: ctmState.missing, atlas: ctmState.atlas,
      quads: ctmState.quads, blocks: ctmState.blocks,
      reloads: ctmState.reloads, worldRebuilt: ctmState.worldRebuilt | 0,
      reloadAsked: !!ctmState.reloadAsked, worldAsked: !!ctmState.worldAsked,
      reloadDeferred: ctmState.reloadDeferred | 0,
      /* the pictures written into the atlas, and where that pass has got to */
      pixels: ctmState.pixels ? Object.keys(ctmState.pixels).length : 0,
      pixelQuads: ctmState.pixelQuads | 0,
      pixelPlan: (function () {
        var blit = ctmState.blit;
        if (!blit) return null;
        return {
          handle: blit.handle | 0, width: blit.width | 0, height: blit.height | 0,
          written: blit.count | 0, planned: blit.planned | 0,
          skipped: blit.skipped | 0, budget: blit.budget | 0, failed: blit.failed | 0,
          done: !!blit.done, full: !!blit.full,
          readback: blit.readback || null,
          via: blit.via || null,
          bindThroughClient: blit.bindError ? false : true,
          bindError: blit.bindError || null,
          why: blit.why || null, error: blit.error
        };
      })(),
      rebuildAllowed: window.__potatoCtmRebuild === true,
      pixelsOff: ctmPixelsOff(),
      frames: ctmState.frames | 0,
      frameHook: screens.queue || null,
      /* what the faces of this world ask for: the numbers that say whether the seam is
       * being reached at all, separately from whether anything was written */
      wanted: ctmState.wanted ? Object.keys(ctmState.wanted).length : 0,
      wantTotal: ctmState.wantTotal | 0,
      asked: ctmState.blocks | 0,
      trace: Object.assign({}, ctmTrace),
      chunksWaitingForTiles: ctmWaitingChunks.size,
      joinGate: { ready: ctmJoinReady, completedFrames: ctmJoinFrames },
      pixelState: (function () {
        var asked = (ctmState.blocks | 0) + ' block(s) asked, ' + (ctmState.wantTotal | 0)
          + ' face(s) wanted a picture';
        if (ctmPixelsOff()) return 'off (potato.ctmpixels=0)';
        if (!ctmState.names || !ctmState.names.length) return 'no pictures named yet';
        var blit = ctmState.blit;
        if (blit && blit.count) {
          return blit.count + ' written into the client\'s atlas; '
            + (ctmState.pixelQuads ? ctmState.pixelQuads + ' face(s) pointed at them; ' : 'no face pointed yet; ')
            + asked;
        }
        /* before any remembered reason: a sentence from an earlier frame is not a report
         * of this one, and a stale one is how a pass that is now fine still reads broken */
        if (!ctmWorldUp()) return 'no world yet';
        if (blit && blit.why) return blit.why + '; ' + asked;
        if (blit && !blit.done) return 'writing ' + (blit.count | 0) + ' of ' + (blit.planned | 0) + '; ' + asked;
        if (blit && blit.done) return 'finished with nothing written; ' + asked;
        return (ctmState.frames ? 'ready, and no step has run yet' : 'no frame has reached it yet') + '; ' + asked;
      })(),
      ready: ctmCanFlush(), inGame: ctmInGame(),
      /* the world itself, without the screen on top: they are two different facts and
       * one of them is not usable on every build */
      world: (function () {
        try { var m2 = mc(); return !!(m2 && m2.$world); } catch (e) { return false; }
      })(),
      screen: (function () {
        try {
          var m3 = mc();
          if (!m3 || !m3.$currentScreen) return null;
          return ctmClassName(m3.$currentScreen) || 'unnamed screen';
        } catch (e) { return null; }
      })(),
      joining: (function () { try { return ctmJoinScreen(mc()) || null; } catch (e) { return null; } })(),
      hooked: ctmState.hooked || null,
      installed: !!ctmState.installed,
      error: ctmState.error
    };
  };

  /** One step of the picture pass, so a test can drive it without waiting for frames. */
  C.ctmPixels = function () { return ctmBlitStep(); };

  /**
   * Whether the pictures are in the atlas right now.
   *
   * Asked once per face, so it is one integer and no map: the scan's own answer is a
   * snapshot from before the write, and a face that waits for that snapshot is a face that
   * never turns, however many pixels are in the texture behind it.
   */
  C.ctmLive = function () { return (ctmState.pixelCount | 0) > 0; };

  /**
   * A face asked for this picture.
   *
   * The renderer is the only thing that knows which pictures a world uses, and it says so
   * one face at a time through the seam. This is that count, reachable on its own, so a test
   * can stand in for the renderer without building a world.
   */
  C.ctmAsk = function (name) {
    ctmWant(String(name));
    return ctmState.wantTotal | 0;
  };

  /** The box one written picture is addressed by, or null when it was not written. */
  C.ctmPixelBox = function (name) {
    return (ctmState.pixels && ctmState.pixels[name]) || null;
  };

  /** Everything the picture pass knows, for the panel and the report. */
  C.ctmPixelSummary = function () { return C.ctmSummary().pixelPlan; };

  /** The mover, exposed so a test can check the arithmetic without an atlas. */
  C.ctmMoveQuad = function (quad, from, to) { return ctmMove(quad, from, to); };

  /** Put one picture in front of the client and say whether it can read it at all. */
  /** Whether the seam may touch the client at all (past its loading screen). */
  C.ctmCanFlush = ctmCanFlush;

  /** Whether a rebuild may be asked for now (a running world). */
  C.ctmInGame = ctmInGame;

  /** The name a location stands for — field reads only, no client call. */
  C.ctmNameOf = ctmName;

  /** What this seam would hand the client for a location, or null. */
  C.ctmServeLocation = function (location) {
    var served = ctmServe(location);
    return served ? { served: true, name: ctmName(location) } : { served: false, name: ctmName(location) };
  };

  /** Run the queue the frame hook runs, for a caller that has no frame. */
  C.ctmFlush = function () { ctmFlushReload(); return C.ctmSummary(); };

  C.ctmProbe = function (name) {
    var map = ctmBlocksMap();
    if (!map) return { ok: false, why: 'no blocks atlas' };
    var sprite = null;
    try { sprite = nmcrt_TextureMap_getAtlasSprite(map, $rt_str(String(name))); } catch (e) { sprite = null; }
    var box = ctmBox(sprite);
    return { ok: !!(box && sprite !== map.$missingImage), box: box, named: String(name) };
  };

  /* ---------- the hooks ---------- */

  var ctmMounted = null;
  C.ctmMountedPacks = function () { return ctmMounted; };

  // Capture handles during the real reload, including the first boot reload.
  // This wrapper only reads fields; no file I/O runs on the reload thread.
  C.wrap('nmcr_SimpleReloadableResourceManager_reloadResources', function (original) {
    return function (manager, list) {
      var result = original.apply(this, arguments);
      try { if (!$rt_suspending() && list && list.$array1 && list.$array1.data) {
        var mounted = [];
        // The resource manager searches the most recently added pack first.
        for (var i = list.$size0 - 1; i >= 0; i--) {
          var pack = list.$array1.data[i];
          if (pack && pack.$prefix && pack.$resourcePackFile) {
            mounted.push({ name: $rt_ustr(pack.$displayName || pack.$resourcePackFile), handle: pack });
          }
        }
        ctmMounted = mounted;
      } } catch (e) { /* observation must not break the client reload */ }
      return result;
    };
  });

  // Each VFS operation gets its own resumable TeaVM thread. Do not invoke these
  // methods from a render wrapper or chain two resumable calls in one runner.
  function ctmFilesystemCall(fn) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        try {
          $rt_startThread(fn, function (value) {
            if (value instanceof Error) reject(value);
            else resolve(value);
          });
        } catch (e) { reject(e); }
      }, 0);
    });
  }
  C.skyReleaseTextures = function (handles) {
    handles.reduce(function (chain, handle) {
      return chain.then(function () {
        return ctmFilesystemCall(function () { return nleo_GlStateManager_deleteTexture(handle); });
      });
    }, Promise.resolve()).catch(function () { /* leave cleanup to the client at exit */ });
  };
  function ctmMountedFile(pack, path) {
    var file = new nleiv_VFile2();
    var parts = $rt_createArrayFromData(jl_Object, [pack.$prefix, pack.$resourcePackFile, $rt_str(path)]);
    return ctmFilesystemCall(function () { return nleiv_VFile2__init_(file, parts); })
      .then(function () { return file; });
  }
  function readMountedPack(item, picturesFor, sky) {
    if (!ctmMounted || ctmMounted.indexOf(item) < 0) return Promise.reject(new Error('pack is no longer mounted'));
    var pack = item.handle;
    var files = new Map();
    var size = 0;
    function readPaths(paths) {
      if (paths.length > 4096) throw new Error('mounted pack exceeds 4096 files per stage');
      return paths.reduce(function (chain, path) {
        return chain.then(function () {
          if (!ctmMounted || ctmMounted.indexOf(item) < 0) throw new Error('pack changed during mounted read');
          if (files.has(path) || !/^assets\/[^/]+\//.test(path) || /[\\\x00-\x1f]/.test(path) ||
              path.split('/').some(function (part) { return !part || part !== part.trim() || part === '.' || part === '..'; })) return;
          return ctmMountedFile(pack, path).then(function (file) {
            return ctmFilesystemCall(function () { return nleiv_VFile2_getAllBytes(file); });
          }).then(function (bytes) {
            if (!bytes || !bytes.data) return;
            size += bytes.data.length;
            if (size > 32 * 1024 * 1024) throw new Error('mounted pack exceeds 32 MiB');
            files.set(path, new Uint8Array(bytes.data));
          });
        });
      }, Promise.resolve());
    }
    function listValues(list, visit) {
      var data = list && list.$array1 && list.$array1.data;
      for (var i = 0; data && i < list.$size0; i++) visit($rt_ustr(data[i]));
    }
    function isRule(path) {
      return /^assets\/[^/]+\/(?:optifine|mcpatcher)\/ctm\/.*\.properties$/i.test(path);
    }
    var stats = { indexEntries: 0, indexRules: 0, folderRules: 0, usedFolderFallback: false };
    if (sky) item.skyReadStats = stats;
    else item.readStats = stats;
    function readFolder(path) {
      return ctmMountedFile(pack, path).then(function (folder) {
        return ctmFilesystemCall(function () { return nleiv_VFile2_listFilenames(folder, 1); })
          .then(function (list) {
            var paths = [];
            var base = $rt_ustr(folder.$path0) + '/';
            listValues(list, function (name) {
              if (name.indexOf(base) !== 0) return;
              var relative = path + '/' + name.slice(base.length);
              if (sky ? /\.properties$/i.test(relative) : isRule(relative)) paths.push(relative);
            });
            stats.folderRules += paths.length;
            return readPaths(paths);
          });
      });
    }
    if (sky) {
      return readFolder('assets/minecraft/mcpatcher/sky').then(function () {
        return readFolder('assets/minecraft/optifine/sky');
      }).then(function () {
        return readPaths(picturesFor(files).concat('assets/minecraft/textures/environment/clouds.png'));
      }).then(function () { return files; });
    }
    var index = pack.$resourceIndex
      ? ctmFilesystemCall(function () { return nlem_ResourceIndex_getPropertiesFiles(pack.$resourceIndex); })
      : Promise.resolve(null);
    return index.then(function (list) {
      var paths = [];
      listValues(list, function (path) {
        stats.indexEntries++;
        path = path.replace(/^\/+/, '');
        if (!/^assets\//.test(path)) path = 'assets/minecraft/' + path;
        if (isRule(path)) paths.push(path);
      });
      stats.indexRules = paths.length;
      return readPaths(paths);
    }).then(function () {
      if (files.size) return;
      stats.usedFolderFallback = true;
      return readFolder('assets/minecraft/mcpatcher/ctm').then(function () {
        return readFolder('assets/minecraft/optifine/ctm');
      });
    }).then(function () { return readPaths(picturesFor(files)); })
      .then(function () { return files; });
  }
  C.ctmReadMountedPack = function (item, picturesFor) { return readMountedPack(item, picturesFor, false); };
  C.skyReadMountedPack = function (item, picturesFor) { return readMountedPack(item, picturesFor, true); };

  var ctmInstalled = false;
  function installCtm() {
    if (ctmInstalled) return ctmState.hooked;
    ctmInstalled = true;
    ctmState.installed = true;
    /* the client asks its resource manager for the file behind a sprite's name; for the pictures
     * this seam holds, the answer is here rather than "not found" */
    ctmState.resourceHook = C.wrap('nmcr_SimpleReloadableResourceManager_getResource', function (original) {
      return function (manager, location) {
        try {
          var served = ctmServe(location);
          if (served) return served;
        } catch (e) {
          if (!ctmState.error) ctmState.error = 'serve: ' + (e && e.message ? e.message : e);
        }
        return original.apply(this, arguments);
      };
    });

    /* the atlas build is where the pictures can still be given a place */
    var atlas = C.wrap('nmcrt_TextureMap_loadTextureAtlas', function (original) {
      return function (map) {
        var blocks = false;
        try { blocks = !!map && ctmIsBlocksAtlas(map); } catch (e) { blocks = false; }
        if (blocks) { try { ctmRegister(map); } catch (e2) { ctmState.error = 'atlas: ' + (e2 && e2.message ? e2.message : e2); } }
        var out = original.apply(this, arguments);
        if (blocks) { try { ctmVerify(map); } catch (e3) { /* a report is not worth a failed atlas */ } }
        return out;
      };
    });

    C.wrap('nmcrc_RenderChunk_rebuildChunk', function (original) {
      return function (chunk) {
        var previous = ctmMeshingChunk;
        ctmMeshingChunk = chunk;
        try { return original.apply(this, arguments); }
        finally { ctmMeshingChunk = previous; }
      };
    });

    /* the two paths that turn a block's quads into vertices; between them they are every face */
    ctmState.hooked = [
      'smooth: ' + C.wrap('nmcr_BlockModelRenderer_renderQuadsSmooth', function (original) {
        return function ($this, $access, $state, $pos, $buffer, $list) {
          var swapped = null;
          try { swapped = ctmSwap($state, $pos, $access, $list); }
          catch (e) { ctmCount('smooth exception'); if (!ctmState.error) ctmState.error = 'smooth: ' + (e && e.message ? e.message : e); }
          if (!swapped) return original.apply(this, arguments);
          var args = Array.prototype.slice.call(arguments);
          args[5] = swapped;
          return original.apply(this, args);
        };
      }),
      'flat: ' + C.wrap('nmcr_BlockModelRenderer_renderQuadsFlat', function (original) {
        return function ($this, $access, $state, $pos, $brightness, $own, $buffer, $list) {
          var swapped = null;
          try { swapped = ctmSwap($state, $pos, $access, $list); }
          catch (e) { ctmCount('flat exception'); if (!ctmState.error) ctmState.error = 'flat: ' + (e && e.message ? e.message : e); }
          if (!swapped) return original.apply(this, arguments);
          var args = Array.prototype.slice.call(arguments);
          args[7] = swapped;
          return original.apply(this, args);
        };
      }),
      'atlas: ' + atlas,
      'resource: ' + ctmState.resourceHook
    ].join(', ');
    if (window.console) window.console.log('[forgejs] connected textures: ' + ctmState.hooked);
    return ctmState.hooked;
  }

  /**
   * The packs the game itself has, in the game's own words.
   *
   * Not the page's opinion of them, and not a storage scan: this walks the client's
   * own repository — the entries it is drawing with, the settings list they are built
   * from, and everything it has installed — and prints each pack's name beside the
   * file it came from. Whatever the page thinks it read, this is what the game has,
   * and if the two disagree the file paths say why.
   */
  C.packDump = function () {
    var out = [];
    function keysOf(o) {
      try { return (o && (typeof o === 'object' || typeof o === 'function')) ? Object.keys(o) : []; }
      catch (e) { return []; }
    }
    function get(o, name) {
      if (!o || (typeof o !== 'object' && typeof o !== 'function')) return undefined;
      var spellings = ['$' + name, name, '_' + name];
      for (var i = 0; i < spellings.length; i++) {
        try { if (o[spellings[i]] !== undefined) return o[spellings[i]]; } catch (e) { /* next */ }
      }
      return undefined;
    }
    function asText(value) {
      if (value === null || value === undefined) return null;
      if (typeof value === 'string') return value;
      var native = get(value, 'nativeString');
      if (typeof native === 'string') return native;
      try {
        var text = String(value);
        return text === '[object Object]' ? null : text;
      } catch (e) { return null; }
    }
    function textLike(o, pattern) {
      var keys = keysOf(o);
      for (var i = 0; i < keys.length; i++) {
        if (!pattern.test(keys[i])) continue;
        var value;
        try { value = o[keys[i]]; } catch (e) { continue; }
        var text = asText(value);
        if (text) return text;
      }
      return null;
    }
    function listOf(list) {
      if (!list) return null;
      if (Array.isArray(list)) return list;
      var holder = get(list, 'array1') || get(list, 'array');
      var data = holder && holder.data;
      if (!Array.isArray(data)) return null;
      var size = get(list, 'size0');
      return (typeof size === 'number' && size < data.length) ? data.slice(0, size) : data;
    }
    var game = null;
    try {
      var table = (window.__forgejsRun && window.__forgejsRun.classTable) || null;
      var name = (table && table['net.minecraft.client.Minecraft']) || 'nmc_Minecraft';
      game = C.lookup(name + '_theMinecraft');
      out.push('minecraft: ' + name + (game ? ' (instance)' : ' (NO INSTANCE)'));
    } catch (e) { out.push('minecraft: cannot be asked (' + (e && e.message ? e.message : e) + ')'); }
    if (!game) return out.join('\n');
    var selected = null, installed = null, settings = null;
    var outer = keysOf(game);
    for (var i = 0; i < outer.length; i++) {
      var holder;
      try { holder = game[outer[i]]; } catch (e) { continue; }
      if (!holder || typeof holder !== 'object') continue;
      var inner = keysOf(holder);
      for (var j = 0; j < inner.length; j++) {
        if (/allentries|entriesall|all$/i.test(inner[j])) { if (!installed) installed = listOf(holder[inner[j]]); continue; }
        if (/repositoryentries/i.test(inner[j])) { if (!selected) selected = listOf(holder[inner[j]]); continue; }
        if (/resourcepacks?$/i.test(inner[j]) && !/incompatible/i.test(inner[j])) {
          if (!settings) settings = listOf(holder[inner[j]]);
        }
      }
    }
    function dump(label, list) {
      if (!list) { out.push(label + ': not found'); return; }
      out.push(label + ': ' + list.length);
      list.slice(0, 80).forEach(function (item, at) {
        if (typeof item === 'string') { out.push('  ' + (at + 1) + '. ' + item); return; }
        var pack = get(item, 'reResourcePack') || get(item, 'resourcePack') || item;
        var shown = textLike(pack, /displayname|packname|^name$/i) || '?';
        var file = textLike(pack, /resourcepack.*file|^file$/i) || '?';
        out.push('  ' + (at + 1) + '. ' + shown + '  <-  ' + file);
      });
    }
    dump('mounted (the entries it draws with)', selected);
    dump('settings.resourcePacks', settings);
    dump('installed (everything it has)', installed);
    return out.join('\n');
  };

  /** the page's way in: called once the client is up, and once only */
  C.ctmInstall = function () {
    try { return installCtm(); } catch (e) { return 'failed: ' + (e && e.message ? e.message : e); }
  };

  C.v = 2;

  /* last, because these need C.wrapMethod and C.wrap and the helpers above them.
   * Gated by the bisect: a bundle that is not this launch's is not installed at all. */
  if (C.only('menu')) {
    installScreenHooks();
    installLANWhitelist();
    C.wrapMethod('nlesg_GuiShareToLan', '$initGui', function (original) {
      return function () {
        var out = original.apply(this, arguments);
        if (!$rt_suspending()) installWhitelistButton(this);
        return out;
      };
    });
    try { installFriendConnection(); } catch (e) { fail('friend connection hooks', e); }
  try { installCrispWorldQueue(); } catch (e) { fail('Crisp world hooks', e); }
  }
  if (C.only('screen')) { installStartupSkip(); installScreenQueue(); }
  /* The connected-texture seam is installed here, at the end of the client's own body,
   * and not once the page decides the client is "up".
   *
   * That gate was the whole feature going quiet: the install waited for the client's title
   * screen, and a launch that goes straight into a world -- or a server -- never draws one,
   * so the two wrappers were never placed. Everything else still ran: the packs were read,
   * the pictures were written into the atlas, and not one face was ever asked about,
   * because the code that asks them was not there. A wrapper is a page-level assignment;
   * there is nothing here that needs the client to have started. */
  if (C.only('ctm')) { try { installCtm(); } catch (e4) { /* reported below */ } }

  if (window.console) window.console.log('[forgejs] epilogue live inside the client');
  } catch (e) {
    try {
      var B2 = window.forgejsBridge = window.forgejsBridge || {};
      B2.error = 'epilogue: ' + (e && e.message ? e.message : String(e));
      if (window.console) window.console.warn('[forgejs] ' + B2.error);
    } catch (x) { /* nothing left to report to */ }
  }
})();
