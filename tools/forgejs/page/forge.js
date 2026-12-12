/* Starting ForgeJS inside the running client page.
 *
 * This is the part that has to happen where the client is: the mod's bytecode runs
 * here, and the symbols it asks the client for are the client page's own functions.
 * Order, and why:
 *
 *   1. the jar and the SRG table are fetched from the launcher origin (the page is
 *      a blob, so every URL has to be absolute and was handed over in the config);
 *   2. the runtime and a JarModule are built, and the client symbols we know how to
 *      mount are mounted;
 *   3. FML's phases run, in order, with the events FML would pass;
 *   4. one HUD event is posted to find out what the mod still wants from the client.
 *
 * Everything is wrapped: this cannot be allowed to take the client down. A failure
 * is recorded in `window.__forgejsRun` and reported, and the game carries on — which
 * is also the only way to find out where the next wall is without a debugger.
 */
(function () {
  'use strict';

  var cfg = window.__forgejsConfig || {};
  var run = window.__forgejsRun = {
    stage: 'start',
    ok: false,
    calls: 0,
    unbound: [],
    wanted: [],
    client: [],
    config: null,
    error: null,
    log: []
  };

  function note(stage, detail) {
    run.stage = stage;
    var line = '[' + stage + ']' + (detail === undefined ? '' : ' ' + detail);
    run.log.push(line);
    if (window.console && window.console.log) {
      window.console.log('%c[forgejs] ' + line, 'color:#29c');
    }
  }

  function fail(stage, error) {
    run.stage = stage;
    run.ok = false;
    run.error = (error && error.message) ? error.message : String(error);
    if (window.console && window.console.error) {
      window.console.error('[forgejs] ' + stage + ' failed: ' + run.error);
    }
  }

  function fetchBytes(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
      return res.arrayBuffer();
    }).then(function (buffer) {
      return new Uint8Array(buffer);
    });
  }

  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
      return res.json();
    });
  }

  /**
   * The client's own symbols, as far as they can be reached from here.
   *
   * Only statics and getters: a TeaVM method is resumable, and calling one from a
   * plain callback can suspend with no runtime thread to resume it — the crash this
   * port already paid for once. So the mounts below are the ones that cannot
   * suspend, and everything else is reported as wanted instead of guessed at.
   */
  function mountClient(runtime) {
    var mounts = [];
    var client = runtime.client;
    var w = window;

    function mount(owner, member, fn, what) {
      if (typeof fn !== 'function') return false;
      client.mount(owner, member, fn);
      mounts.push(owner + '.' + member + (what ? ' (' + what + ')' : ''));
      return true;
    }

    /* Minecraft.getMinecraft(): the instance is a static field in this build, and
     * the getter is a plain return, so both spellings are safe to mount. */
    var theMinecraft = w.nmc_Minecraft_theMinecraft || null;
    mount('net.minecraft.client.Minecraft', 'getMinecraft', function () {
      if (theMinecraft) return theMinecraft;
      if (typeof w.nmc_Minecraft_getMinecraft === 'function') return w.nmc_Minecraft_getMinecraft();
      return null;
    }, theMinecraft ? 'static instance' : 'getter');

    run.client = mounts;
    note('client', mounts.length + ' symbol(s) mounted');
    return mounts.length;
  }

  function start() {
    if (!window.ForgeJS) {
      fail('bundle', 'runtime.js did not run, so nothing can start');
      return Promise.resolve(run);
    }
    if (!cfg.jarUrl || !cfg.srgUrl) {
      fail('config', 'the launch did not hand over a jar or the mapping table');
      return Promise.resolve(run);
    }

    var jarBytes = null;
    note('fetch', cfg.jarUrl);
    return fetchBytes(cfg.jarUrl).then(function (bytes) {
      jarBytes = bytes;
      note('jar', jarBytes.length + ' bytes');
      return fetchJson(cfg.srgUrl);
    }).then(function (srgJson) {
      var srg = window.ForgeJS.require('tools/forgejs/symbols/srg.js').fromJson(srgJson);
      note('srg', srg.size + ' names');
      return begin(jarBytes, srg);
    }).catch(function (error) {
      fail('download', error);
      return run;
    });
  }

  /* an unzip in the page, since the jar arrives as bytes here rather than as a URL
   * the launcher already read */
  function unzip(bytes) {
    var meta = window.ForgeJarMeta;
    if (meta && meta.unzip) return meta.unzip(bytes);
    throw new Error('no jar reader in the page (jar-meta.js)');
  }

  function begin(jarBytes, srg) {
    var runtimeModule = window.ForgeJS.require('tools/forgejs/forge/runtime.js');
    var bindModule = window.ForgeJS.require('tools/forgejs/jvm/bind.js');
    var fileModule = window.ForgeJS.require('tools/forgejs/forge/file.js');

    note('unzip');
    return unzip(jarBytes).then(function (files) {
      note('unzip', files.size + ' entries');
      var runtime = runtimeModule.createRuntime({ srg: srg, loadedMods: [] });
      var jar = new bindModule.JarModule({ files: files, runtime: runtime });
      runtime.useJar(jar);
      window.__forgejsJarModule = jar;
      window.__forgejsRuntime = runtime;

      mountClient(runtime);
      return runPhases(runtime, jar, fileModule);
    }).catch(function (error) {
      fail('runtime', error);
      return run;
    });
  }

  /* the config file, backed by localStorage: a launcher has no filesystem, and the
   * mod's Configuration only needs read() and write() */
  function storedFile(fileModule, name) {
    var key = 'potato.forgejs.cfg.' + name;
    var content = '';
    try { content = window.localStorage.getItem(key) || ''; } catch (e) { content = ''; }
    return fileModule.storeFile(name, content, function (text) {
      try { window.localStorage.setItem(key, text); } catch (e) { /* full or blocked */ }
    });
  }

  function runPhases(runtime, jar, fileModule) {
    var modClass = window.__forgejsModClass || (window.__forgejsMods[0] && window.__forgejsMods[0].mainClass);
    if (!modClass) {
      fail('mod', 'no @Mod class in the launch config');
      return run;
    }

    var instance;
    try {
      instance = jar.instanceOf(modClass);
      note('instance', modClass);
    } catch (error) {
      fail('instance', error);
      return run;
    }

    var file = storedFile(fileModule, (window.__forgejsMods[0] && window.__forgejsMods[0].id) || 'mod');
    var phases = [
      ['preInit', '(Lnet/minecraftforge/fml/common/event/FMLPreInitializationEvent;)V',
        runtime.preInitEvent([file, { modId: cfg.instance }])],
      ['init', '(Lnet/minecraftforge/fml/common/event/FMLInitializationEvent;)V',
        runtime.initEvent([{ modId: cfg.instance }])]
    ];

    for (var i = 0; i < phases.length; i++) {
      try {
        jar.invokeJar(modClass, phases[i][0], phases[i][1], [phases[i][2]], instance);
        note(phases[i][0], jar.calls.length + ' calls so far');
      } catch (error) {
        fail(phases[i][0], error);
        run.unbound = runtime.unbound();
        return run;
      }
    }

    run.calls = jar.calls.length;
    run.unbound = runtime.unbound();
    run.config = file.read().length + ' bytes of config';
    note('phases', 'done: ' + jar.calls.length + ' interpreted calls, '
      + run.unbound.length + ' unbound');

    /* one HUD event, to find the next wall. If a client symbol is missing it throws
     * here, before any client code runs, and the list is the plan. */
    try {
      var elementType = runtime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'];
      var pre = runtime.makeEvent('net.minecraftforge.client.event.RenderGameOverlayEvent$Pre',
        { elementType: elementType.FOOD, partialTicks: 0 });
      runtime.bus.post(pre);
      note('hud', 'the food overlay handler ran without an unbound symbol');
      run.ok = true;
    } catch (error) {
      fail('hud', error);
      run.wanted = runtime.client.wanted();
      run.unbound = runtime.unbound();
    }
    return run;
  }

  /* start once the client has finished booting: the class table exists by then */
  function whenClientReady(callback, tries) {
    var left = tries === undefined ? 120 : tries;
    if (window.nmc_Minecraft_theMinecraft || window.nmc_Minecraft_getMinecraft
        || typeof window.nmc_Minecraft !== 'undefined') {
      callback();
      return;
    }
    if (left <= 0) { callback(); return; }
    window.setTimeout(function () { whenClientReady(callback, left - 1); }, 250);
  }

  note('waiting');
  whenClientReady(function () {
    note('client', 'classes are up');
    start();
  });

  window.forgejsStart = start;
})();
