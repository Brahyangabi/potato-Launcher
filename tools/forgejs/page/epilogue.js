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

  /* This text is spliced into the client's own script, at the end of its
   * function body: an exception here would propagate out of the client's
   * startup and take the launch with it. So the whole epilogue is a
   * guarded block — a broken button must cost the button, not the game. */
  try {

  var B = window.forgejsBridge = window.forgejsBridge || {};
  B.v = 2;
  B.ok = false;
  B.error = null;
  B.state = { tries: 0, added: false, where: null, how: null, geometry: null, handler: null, clicks: 0, screens: 0, menuOpen: false, modsCount: 0 };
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

    /* Neither Forge slot is guaranteed: this client numbers its rows its own
     * way, and a row Forge frees may already hold a button. So the last resort
     * is a search, not a magic coordinate — the first column-aligned cell with
     * nothing in it, top of the menu first. Off the edge is not an option. */
    (function () {
      var w = 98, h = 20, y0 = (H / 4 | 0) - 16, y1 = H - h - 4;
      var xs = [right, left];
      for (var y = y0; y <= y1; y += 24) {
        for (var xi = 0; xi < xs.length; xi++) {
          var x = xs[xi], clash = false;
          for (var i = 0; i < n; i++) {
            if (arr[i] && arr[i].$visible0 && overlaps(arr[i], x, y, w, h)) { clash = true; break; }
          }
          if (!clash && x + w <= W) { candidates.push({ x: x, y: y, w: w, h: h, tag: 'free-cell' }); return; }
        }
      }
    })();

    var pick = null;
    for (var ci = 0; ci < candidates.length && !pick; ci++) {
      var c = candidates[ci];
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
          if (window.forgejsUI && window.forgejsUI.openMods) opened = window.forgejsUI.openMods();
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
  }, 150);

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
  var C = window.forgejsClient = window.forgejsClient || {};
  C.lookup = function (name) {
    if (typeof name !== 'string' || !name) return null;
    try {
      var value = eval(name);
      return value === undefined ? null : value;
    } catch (e) {
      return null;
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

  C.v = 1;

  if (window.console) window.console.log('[forgejs] epilogue live inside the client');
  } catch (e) {
    try {
      var B2 = window.forgejsBridge = window.forgejsBridge || {};
      B2.error = 'epilogue: ' + (e && e.message ? e.message : String(e));
      if (window.console) window.console.warn('[forgejs] ' + B2.error);
    } catch (x) { /* nothing left to report to */ }
  }
})();
