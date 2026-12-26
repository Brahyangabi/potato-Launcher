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
(function forgePage(window, serverSide) {
  'use strict';

  var cfg = window.__forgejsConfig || {};
  function startupProperties() {
    var answer = cfg.startupQueryResult;
    return typeof answer === 'string' && /^(confirm|cancel)$/i.test(answer)
      ? { 'fml.queryResult': answer } : {};
  }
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
    if (window.__forgejsSplash) window.__forgejsSplash.progress(stage, detail);
    var line = '[' + stage + ']' + (detail === undefined ? '' : ' ' + detail);
    run.log.push(line);
    if (window.console && window.console.log) {
      window.console.log('%c[forgejs] ' + line, 'color:#29c');
    }
  }

  /**
   * A line for the log that is not a *stage*.
   *
   * `note()` records where the launch got to, and the report reads that back ("the
   * last thing that happened was X"). Work that lands after the launch — reading
   * the player's packs, for instance — must not rewrite that answer: a launch that
   * got to the HUD did get to the HUD, whatever a zip did afterwards.
   */
  function noteDetail(stage, detail) {
    var line = '[' + stage + ']' + (detail === undefined ? '' : ' ' + detail);
    run.log.push(line);
    if (window.console && window.console.log) {
      window.console.log('%c[forgejs] ' + line, 'color:#29c');
    }
  }

  function fail(stage, error) {
    run.stage = stage;
    run.ok = false;
    if (window.__forgejsSplash) window.__forgejsSplash.close();
    run.error = (error && error.message) ? error.message : String(error);
    if (window.console && window.console.error) {
      window.console.error('[forgejs] ' + stage + ' failed: ' + run.error);
    }
  }

  /* A jar the launcher staged because it is too big to inline (ForgeJarStore.stage
   * in jar-store.js) is read from Cache Storage, which this origin's documents share.
   * The name is the SHA-256 of the bytes, so it can be recognised by its path alone.
   * The cache name is the one jar-store.js uses: change both together. */
  var STAGED_JAR = /\/forgejs-jars\/[0-9a-f]{64}\.jar$/;
  var STAGED_JAR_CACHE = 'launcher-jars';

  function fetchBytes(url) {
    if (STAGED_JAR.test(String(url).split('?')[0]) && typeof caches !== 'undefined') {
      return caches.open(STAGED_JAR_CACHE).then(function (cache) {
        return cache.match(url);
      }).then(function (hit) {
        if (!hit) throw new Error('the jar for this launch is no longer kept (' + url + '); launch again');
        return hit.arrayBuffer();
      }).then(function (buffer) {
        return new Uint8Array(buffer);
      });
    }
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
   * The client's own values, reached the only way that works in a browser.
   *
   * The client is evaluated as one big function body, so its classes and its
   * `Minecraft` instance are *bindings in that function's scope* — `window.nmc_Minecraft`
   * is undefined, always. Reading `window` looked right in a sandbox where the
   * fake client was a global, and in the real page it left the overlay waiting for
   * a game that was already running.
   *
   * The epilogue is spliced into that scope and publishes `forgejsClient.lookup`,
   * so that is the way in. `window[name]` stays as a fallback for a build that
   * does put its classes on the page global; it is never the first choice.
   */
  function clientValue(name) {
    var bridge = window.forgejsClient;
    if (bridge && typeof bridge.lookup === 'function') {
      try {
        var found = bridge.lookup(name);
        if (found !== null && found !== undefined) return found;
      } catch (e) { /* the bridge guards itself; do not trust it twice */ }
    }
    return typeof window[name] === 'undefined' ? null : window[name];
  }

  function clientInstance() {
    return clientValue('nmc_Minecraft_theMinecraft') || null;
  }

  /**
   * Objects of one client class that already exist.
   *
   * A constructor injection is only early on the JVM. Here the client is running
   * before any jar is read — `Minecraft.init` has already made the render manager
   * and its two `RenderPlayer`s — so wrapping a constructor body only reaches
   * objects built after the launch. A mod that builds its layer renderers in
   * `@Inject("<init>")` would then load, report its injections placed, and draw
   * nothing, because the renderers it wanted to extend were built without it.
   *
   * Finding them is a bounded walk from the client's own `Minecraft` instance: the
   * fields are plain own properties (`$renderManager`, `$skinMap`), so the objects
   * are reachable without knowing any of their names. The caps are the honest part:
   * a walk that gave up says so rather than pretending the class has no instances.
   */
  function clientInstances(jsName, opts) {
    var bridge = window.forgejsClient || {};
    if (typeof bridge.lookup !== 'function') return [];
    var cls = null;
    try { cls = bridge.lookup(String(jsName)); } catch (e) { cls = null; }
    if (typeof cls !== 'function') return [];
    var settings = opts || {};
    var maxDepth = settings.maxDepth || 6;
    var maxNodes = settings.maxNodes || 20000;
    var maxFound = settings.maxFound || 200;
    var roots = [clientInstance()];
    var seen = new Set();
    var found = [];
    var queue = [];
    roots.forEach(function (root) { if (root && typeof root === 'object') queue.push([root, 0]); });
    while (queue.length && found.length < maxFound && seen.size < maxNodes) {
      var item = queue.shift();
      var value = item[0];
      if (seen.has(value)) continue;
      seen.add(value);
      if (value instanceof cls) { found.push(value); continue; }
      var depth = item[1];
      if (depth >= maxDepth) continue;
      var children = null;
      if (Array.isArray(value)) children = value;
      else if (value.data && Array.isArray(value.data)) children = value.data;   /* TeaVM array */
      if (children) {
        for (var i = 0; i < children.length && i < 400; i++) {
          var element = children[i];
          if (element && typeof element === 'object' && !seen.has(element)) queue.push([element, depth + 1]);
        }
        continue;
      }
      var keys = [];
      try { keys = Object.keys(value); } catch (e) { keys = []; }
      for (var k = 0; k < keys.length && k < 200; k++) {
        var child = null;
        try { child = value[keys[k]]; } catch (e) { child = null; }
        if (child && typeof child === 'object' && !seen.has(child)) queue.push([child, depth + 1]);
      }
    }
    return found;
  }

  /**
   * The client's own symbols, as far as they can be reached from here.
   *
   * Only statics and getters: a TeaVM method is resumable, and calling one from a
   * plain callback can suspend with no runtime thread to resume it — the crash this
   * port already paid for once. So the mounts below are the ones that cannot
   * suspend, and everything else is reported as wanted instead of guessed at.
   */
  /**
   * A static, found in the client by its own name.
   *
   * The mod asks for `net.minecraft.client.renderer.GlStateManager.enableBlend`;
   * the client spells that `nleo_GlStateManager_enableBlend` and nothing indexes
   * those, so the epilogue — which lives inside the client's own function body —
   * evaluates the name for us. The java class -> js class direction is the
   * client's own obfuscation map, decoded here; `aliases.js` covers the classes
   * this build moved to another package (its GL is Eaglercraft's).
   */
  function recordInherited(owner, member, jsName) {
    if (!run.inherited) run.inherited = [];
    var line = owner + '.' + member + ' -> ' + jsName;
    if (run.inherited.indexOf(line) < 0 && run.inherited.length < 16) run.inherited.push(line);
  }

  function staticLookup(bridge) {
    var meta = window.ForgeJS.require('tools/forgejs/symbols/metadata.js');
    var aliases = window.ForgeJS.require('tools/forgejs/symbols/aliases.js');
    var raw = bridge && bridge.deobf ? bridge.deobf() : null;
    var table = meta.classesFromDeobf(raw);
    var javaToJs = Object.create(null);
    table.classes.forEach(function (java, js) { javaToJs[java] = js; });
    run.classes = table.classes.size;
    run.classTable = javaToJs;

    /* Which class *declares* a method, for the names this build declares once.
     *
     * A method is emitted on the class that owns it, while a jar names the class it
     * was called on: `EntityPlayer.getHeldItemMainhand` is a call to
     * `nme_EntityLivingBase_getHeldItemMainhand` here, because that is where 1.12.2
     * declares it. One declaration is that method; a name this build declares in
     * several classes is *not* guessed at, and is reported by name instead. */
    var declaredOnce = Object.create(null);
    var declaredTwice = Object.create(null);
    table.functions.forEach(function (java, js) {
      if (declaredTwice[java]) return;
      if (declaredOnce[java]) {
        declaredTwice[java] = true;
        delete declaredOnce[java];
        return;
      }
      declaredOnce[java] = js;
    });

    /* The java superclass chain, from the client's own class metadata.
     *
     * Every class constructor in this build carries `$meta.superclass`, and the
     * superclass's `$meta.name` is its java name — so the hierarchy a jar relied on
     * is *data the client has*, not something to guess. It matters because a method
     * is emitted on the class that declares it while a jar names the class it was
     * called on: `GuiIngame.drawTexturedModalRect` is `nmcg_Gui_...` here.
     *
     * Resolved lazily and cached: each step is an eval inside the client's scope. */
    var superOf = Object.create(null);
    function superJs(js) {
      if (js in superOf) return superOf[js];
      superOf[js] = null;
      var ctor = bridge.lookup(js);
      var parent = ctor && ctor.$meta && ctor.$meta.superclass;
      if (!parent) return null;
      /* the *js* name: this build leaves `$meta.name` null for classes no jar has
       * ever reflected on, so the superclass is named the way it is declared —
       * `function nmcg_Gui(...)` — and the lookup confirms it is that function */
      var name = parent.name || null;
      if (name && bridge.lookup(name) !== parent) name = null;
      superOf[js] = name;
      return superOf[js];
    }
    function chainOf(owner) {
      var chain = [];
      var moved = aliases.get ? aliases.get(owner) : null;
      if (moved && javaToJs[moved]) chain.push(javaToJs[moved]);
      var js = javaToJs[owner];
      for (var guard = 0; js && guard < 16; guard++) {
        if (chain.indexOf(js) < 0) chain.push(js);
        js = superJs(js);
      }
      return chain;
    }

    /* how many parameters a descriptor asks for, e.g. `(IIIIII)V` -> 6 */
    function arity(desc) {
      if (typeof desc !== 'string') return -1;
      var open = desc.indexOf('(');
      var close = desc.indexOf(')');
      if (open < 0 || close < 0) return -1;
      var count = 0;
      for (var i = open + 1; i < close; i++) {
        var c = desc.charAt(i);
        if (c === 'L') {
          while (i < close && desc.charAt(i) !== ';') i++;
          count++;
        } else if (c === '[') {
          continue;                       /* the element type is counted once */
        } else {
          count++;
        }
      }
      return count;
    }

    var missed = Object.create(null);     /* never pay for the same miss twice */

    /**
     * Where a client method *lives*, not just what it is.
     *
     * A call only needs the function; a mixin needs the binding to replace it. In
     * this build a virtual method is `Class.prototype.$name` (dispatch goes through
     * the prototype) and a static or scope-level one is a plain function name, so
     * the answer carries which of the two it is.
     */
    function address(owner, member, spelled, desc) {
      var cacheKey = 'addr#' + owner + '#' + member + '#' + (desc || '');
      if (cacheKey in missed) return missed[cacheKey];
      var members = [member];
      if (spelled && spelled !== member) members.push(spelled);
      var wanted = arity(desc);
      /* An exact match wins; when there is none, the first member of that name is
       * still the member — this build sometimes passes an extra parameter a jar's
       * descriptor does not mention, and refusing to wrap it would be refusing the
       * method the jar named. */
      var fallback = null;

      for (var js = javaToJs[owner], guard = 0; js && guard < 16; guard++) {
        var ctor = bridge.lookup(js);
        var proto = ctor && ctor.prototype;
        for (var m = 0; m < members.length; m++) {
          for (var n = -1; n < 10; n++) {
            var suffix = n < 0 ? '' : String(n);
            var key = '$' + members[m] + suffix;
            var fn = proto ? proto[key] : null;
            if (typeof fn !== 'function') continue;
            var candidate = {
              ok: true, kind: 'virtual', jsClass: js, key: key, java: javaToJs[owner],
              where: js + '.prototype.' + key,
              call: (function (target, key2) { return function (self, args) { return target[key2].apply(self, args || []); }; })(proto, key),
              fn: fn
            };
            if (wanted >= 0 && fn.length !== wanted) {
              if (!fallback) fallback = candidate;
              continue;
            }
            missed[cacheKey] = candidate;
            return candidate;
          }
        }
        js = superJs(js);
      }

      /* a scope-level function: statics, and the methods this build keeps outside a
       * prototype (`nmcg_GuiIngame_renderPlayerStats`) */
      for (var c = 0; c < members.length; c++) {
        for (var k = -1; k < 10; k++) {
          var name = javaToJs[owner] + '_' + members[c] + (k < 0 ? '' : String(k));
          var found = bridge.lookup(name);
          if (typeof found !== 'function') continue;
          var stat = {
            ok: true, kind: 'static', name: name, jsClass: javaToJs[owner],
            where: name, fn: found,
            call: function (self, args) { return found.apply(null, [self].concat(args || [])); }
          };
          if (wanted >= 0 && found.length - 1 !== wanted && found.length !== wanted) {
            if (!fallback) fallback = stat;
            continue;
          }
          missed[cacheKey] = stat;
          return stat;
        }
      }

      missed[cacheKey] = fallback;
      return fallback;
    }

    /**
     * The constructor *bodies* of a class in this build.
     *
     * TeaVM emits each constructor twice: `X__init_($this, args...)` is the body,
     * and `X__init_<n>(args...)` makes the instance and calls the body. A Mixin
     * `@Inject(method = "<init>", at = @At("RETURN"))` means "after the body ran",
     * so either of those is a place the handler can run after construction — and
     * the body is the one every path goes through, including a jar's own `new`.
     *
     * A descriptor picks the constructors of that arity: a body takes `$this`
     * first, so it has arity + 1 parameters, and a factory has arity. `<init>*`
     * takes every constructor of the class, which is what the wildcard means.
     */
    lookup.constructors = function (owner, opts) {
      var js = javaToJs[owner];
      if (!js) return { ok: false, why: 'this build has no class ' + owner };
      var names = [];
      var base = js + '__init_';
      if (typeof bridge.lookup(base) === 'function') names.push(base);
      for (var n = 0; n < 10; n++) {
        var one = base + String(n);
        if (typeof bridge.lookup(one) === 'function') names.push(one);
      }
      if (!names.length) return { ok: false, why: 'this build has no constructor for ' + owner };
      var all = names.map(function (name) {
        var fn = bridge.lookup(name);
        return { name: name, params: fn.length };
      });
      var wanted = arity(opts && opts.desc);
      var bodies = (opts && opts.wildcard) || wanted < 0 ? all : all.filter(function (body) {
        return body.params === wanted || body.params === wanted + 1;
      });
      if (!bodies.length) {
        return { ok: false, why: 'this build has no ' + owner + ' constructor of arity ' + wanted
          + ' (it has ' + all.map(function (body) { return body.params; }).join(', ') + ')' };
      }
      return { ok: true, jsClass: js, bodies: bodies };
    };

    /**
     * Build a client object the way the client itself would.
     *
     * A jar constructs client classes too — 3dSkinLayers' own `Direction` enum is
     * built out of `new Vec3i(x, y, z)`, and `new BlockPos(…)`/`new ResourceLocation(…)`
     * are ordinary in a mod. On the JVM that is just a constructor; here the class
     * belongs to the compiled client, so the object has to be one of *its* objects,
     * with its fields and methods.
     *
     * TeaVM emits two shapes for one constructor: a body taking `$this` first
     * (`Cls__init_($this, x, y, z)`) and a factory taking the java arguments
     * (`Cls__init_1(x, y, z)` → `new Cls(); Cls__init_(obj, x, y, z); return obj`).
     * The factory is preferred because it is exactly what the client's own code
     * calls, and a class that has only the body is built here from the body's own
     * first parameter.
     *
     * Nothing is guessed: a class with no constructor of that arity is a named miss.
     */
    var numericArrays = { '[Z': 'Boolean', '[B': 'Byte', '[C': 'Char', '[S': 'Short',
      '[I': 'Int', '[J': 'Long', '[F': 'Float', '[D': 'Double' };
    function toNativeArgument(type, value) {
      if (type === 'Ljava/lang/String;' && typeof value === 'string') {
        var box = bridge.lookup('$rt_str');
        if (typeof box === 'function') return box(value);
      }
      if (type === 'Ljava/lang/Object;' && value != null && typeof value !== 'object' && typeof value !== 'function') {
        if (typeof value === 'string') return toNativeArgument('Ljava/lang/String;', value);
        var boxer = typeof value === 'boolean' ? 'jl_Boolean_valueOf' : typeof value === 'bigint' ? 'jl_Long_valueOf' :
          (value | 0) === value ? 'jl_Integer_valueOf0' : 'jl_Double_valueOf';
        var convert = bridge.lookup(boxer);
        if (typeof convert === 'function') return convert(value);
      }
      if (/^\[+L/.test(type) && Array.isArray(value)) {
        var actual = /^\[+L/.test(value.$javaClass || '') ? value.$javaClass.replace(/\./g, '/') : type;
        var component = actual.slice(1);
        var wrapRef = bridge.lookup('$rt_createArrayFromData');
        var arrayClass = bridge.lookup('$rt_arraycls');
        function classForArrayComponent(desc) {
          if (desc.startsWith('[')) {
            var inner = classForArrayComponent(desc.slice(1));
            return inner && typeof arrayClass === 'function' ? arrayClass(inner) : null;
          }
          var java = desc.slice(1, -1).replace(/\//g, '.');
          var nativeName = javaToJs[java];
          return nativeName ? bridge.lookup(nativeName) : null;
        }
        var ctor = classForArrayComponent(component);
        if (ctor && typeof wrapRef === 'function') {
          var data = value.map(function (item) { return toNativeArgument(component, item); });
          if (data.every(function (item, i) { return item === value[i]; })) data = value;
          return wrapRef(ctor, data);
        }
      }
      if (numericArrays[type] && (Array.isArray(value) || ArrayBuffer.isView(value))) {
        var wrap = bridge.lookup('$rt_create' + numericArrays[type] + 'ArrayFromData');
        if (typeof wrap === 'function') {
          var nativeArray = wrap(value);
          if (value.constructor === nativeArray.data.constructor) nativeArray.data = value;
          return nativeArray;
        }
      }
      return value;
    }
    // Snapshot a runtime map for native APIs that consume but do not mutate it.
    lookup.toNativeMapSnapshot = function (value) {
      if (!value || !(value.map instanceof Map)) return value;
      var make = bridge.lookup('ju_LinkedHashMap__init_');
      var put = bridge.lookup('ju_LinkedHashMap_put');
      if (typeof make !== 'function' || typeof put !== 'function') throw new Error('ForgeJS: missing native map snapshot support');
      var target = make();
      value.map.forEach(function (entry, key) {
        put(target, toNativeArgument('Ljava/lang/Object;', key), toNativeArgument('Ljava/lang/Object;', entry));
      });
      return target;
    };
    lookup.toNativeArgument = toNativeArgument;

    lookup.instantiate = function (owner, desc, args) {
      var js = javaToJs[owner];
      if (!js) return { ok: false, why: 'this build has no class ' + owner };
      if (owner === 'net.minecraft.util.ResourceLocation') {
        var locationFactory = desc === '(Ljava/lang/String;Ljava/lang/String;)V' ? '__init_4' :
          desc === '(Ljava/lang/String;)V' ? '__init_3' : null;
        var makeLocation = locationFactory && bridge.lookup(js + locationFactory);
        return typeof makeLocation === 'function' ? { ok: true, value: makeLocation.apply(null,
          (args || []).map(function (value) { return toNativeArgument('Ljava/lang/String;', value); })) }
          : { ok: false, why: 'no native ResourceLocation constructor for ' + desc };
      }
      if (owner === 'net.minecraft.item.crafting.ShapelessRecipes' &&
          desc === '(Ljava/lang/String;Lnet/minecraft/item/ItemStack;Lnet/minecraft/util/NonNullList;)V') {
        var Recipe = bridge.lookup(js);
        if (typeof Recipe !== 'function') return { ok: false, why: 'no native ShapelessRecipes class' };
        // The compiler inlined the constructor into the JSON recipe factory.
        var recipe = new Recipe();
        recipe.$field_194138_c = toNativeArgument('Ljava/lang/String;', args[0]);
        recipe.$recipeOutput0 = args[1];
        recipe.$recipeItems0 = args[2];
        return { ok: true, value: recipe };
      }
      if (owner === 'net.minecraft.item.ItemStack') {
        // Block, Item and NBT overloads share arities, but not native factories.
        var stackFactories = {
          '(Lnet/minecraft/block/Block;)V': 4,
          '(Lnet/minecraft/block/Block;I)V': 5,
          '(Lnet/minecraft/block/Block;II)V': 7,
          '(Lnet/minecraft/item/Item;)V': 9,
          '(Lnet/minecraft/item/Item;I)V': 10,
          '(Lnet/minecraft/item/Item;II)V': 11,
          '(Lnet/minecraft/nbt/NBTTagCompound;)V': 12
        };
        var makeStack = bridge.lookup(js + '__init_' + stackFactories[desc]);
        return typeof makeStack === 'function' ? { ok: true, value: makeStack.apply(null, args || []) }
          : { ok: false, why: 'no native ItemStack constructor for ' + desc };
      }
      var textureMapCtor = '(Ljava/lang/String;Lnet/minecraft/client/renderer/texture/ITextureMapPopulator;Z)V';
      if (owner === 'net.minecraft.client.renderer.texture.TextureMap' && desc === textureMapCtor) {
        if (args[1] != null) return { ok: false, why: 'native TextureMap does not support Forge populators' };
        args = [args[0]];
        desc = '(Ljava/lang/String;)V';
      }
      var types = desc.slice(1, desc.indexOf(')')).match(/\[*(?:L[^;]+;|[BCDFIJSZ])/g) || [];
      args = (args || []).map(function (arg, index) { return toNativeArgument(types[index], arg); });
      var wanted = arity(desc);
      if (wanted < 0) wanted = (args || []).length;
      var factory = null;
      var body = null;
      var names = [js + '__init_'];
      for (var n = 0; n < 10; n++) names.push(js + '__init_' + n);
      for (var i = 0; i < names.length; i++) {
        var fn = bridge.lookup(names[i]);
        if (typeof fn !== 'function') continue;
        /* TeaVM's bodies take the instance as their first parameter */
        if (fn.length === wanted + 1) { if (!body) body = fn; }
        else if (fn.length === wanted) { if (!factory) factory = fn; }
      }
      try {
        if (factory) return { ok: true, value: factory.apply(null, args || []) };
        // This Eaglercraft build split the vanilla constructor into allocation
        // and update(Minecraft), which its own renderer invokes on a reused object.
        if (!body && owner === 'net.minecraft.client.gui.ScaledResolution' &&
            desc === '(Lnet/minecraft/client/Minecraft;)V') {
          var resolutionClass = bridge.lookup(js);
          var updateResolution = bridge.lookup(js + '_update');
          if (typeof resolutionClass === 'function' && typeof updateResolution === 'function') {
            var resolution = new resolutionClass();
            updateResolution(resolution, args[0]);
            return { ok: true, value: resolution };
          }
        }
        if (!body) {
          return { ok: false, why: 'this build has no ' + owner + ' constructor of arity ' + wanted };
        }
        var ctor = bridge.lookup(js);
        if (typeof ctor !== 'function') return { ok: false, why: 'this build has no class function ' + js };
        var made = new ctor();
        body.apply(null, [made].concat(args || []));
        return { ok: true, value: made };
      } catch (e) {
        return { ok: false, why: String((e && e.message) || e) };
      }
    };

    /**
     * Is this member in the client's own name table but absent from the build?
     *
     * TeaVM keeps only what the client still calls, and its deobfuscation table is
     * generated *before* that pruning — so a name can be listed with no function
     * behind it (`DefaultPlayerSkin.getDefaultSkin`, `ActiveRenderInfo
     * .projectViewFromEntity`). That is a different answer from "this class never
     * had the method", and the difference is the whole question a report asks: one
     * is a build this port cannot reach into, the other is a name that was never
     * there.
     */
    var prunedCache = Object.create(null);
    lookup.pruned = function (owner, member) {
      var js = javaToJs[owner];
      if (!js) return false;
      var key = js + '#' + member;
      if (key in prunedCache) return prunedCache[key];
      var wanted = js + '_' + member;
      var found = false;
      table.functions.forEach(function (java, name) {
        if (found) return;
        if (name === wanted) found = true;
        else if (name.length > wanted.length && name.indexOf(wanted) === 0
          && /^\d+$/.test(name.slice(wanted.length))) found = true;
      });
      prunedCache[key] = found;
      return found;
    };

    lookup.address = address;
    lookup.javaToJs = javaToJs;
    lookup.chainOf = chainOf;
    lookup.superJs = superJs;

    return lookup;

    function lookup(owner, member, spelled, desc) {
      var cacheKey = owner + '#' + member + '#' + (desc || '');
      if (cacheKey in missed) return missed[cacheKey];

      /* the build names some of its own functions with the SRG name, because MCP
       * never named a method whose only callers were compiled away — so both
       * spellings are tried, and the one that answers is the one the client has */
      var members = [member];
      if (spelled && spelled !== member) members.push(spelled);
      var wanted = arity(desc);
      var chain = chainOf(owner);

      for (var c = 0; c < chain.length; c++) {
        var js = chain[c];
        for (var m = 0; m < members.length; m++) {
          /* TeaVM numbers the overloads of one java name — `_name`, `_name0`,
           * `_name1` — in declaration order. The descriptor's parameter count picks
           * the right one whenever it can; when it cannot (two overloads of the
           * same arity), the unsuffixed name wins, because that is the first one
           * declared. Nothing is silently swapped for a call with a different
           * shape than the jar asked for. */
          var fallback = null;
          for (var n = -1; n < 10; n++) {
            var suffix = n < 0 ? '' : String(n);
            var found = bridge.lookup(js + '_' + members[m] + suffix);
            if (found === null || found === undefined) continue;
            if (typeof found !== 'function') return found;      /* a static field */
            if (wanted < 0) return found;
            var count = found.length;
            if (count === wanted || count - 1 === wanted) {
              if (c > 0) recordInherited(owner, members[m], js + '_' + members[m] + suffix);
              return found;
            }
            if (!fallback) fallback = { fn: found, name: js + '_' + members[m] + suffix };
          }
          if (fallback) {
            if (c > 0) recordInherited(owner, members[m], fallback.name);
            return fallback.fn;
          }
        }
      }

      /* an inherited method this build declares exactly once, with no chain entry */
      for (var i = 0; i < members.length; i++) {
        var inherited = declaredOnce[members[i]];
        if (!inherited) continue;
        var byDeclaration = bridge.lookup(inherited);
        if (byDeclaration !== null && byDeclaration !== undefined) {
          recordInherited(owner, members[i], inherited);
          return byDeclaration;
        }
      }

      missed[cacheKey] = null;
      return null;
    };
  }

  /* the resolver the client seams were built from, kept for the mixin weaver */
  var clientLookup = null;

  function mountClient(runtime, jarFiles) {
    var mounts = [];
    var client = runtime.client;
    var w = window;

    function mount(owner, member, fn, what) {
      if (typeof fn !== 'function') return false;
      client.mount(owner, member, fn);
      mounts.push(owner + '.' + member + (what ? ' (' + what + ')' : ''));
      return true;
    }

    /* Minecraft.getMinecraft() is the most-used call in any mod, and in this build
     * it is a static field plus a resumable getter. Reading the field cannot
     * suspend, so that is what this answers — and it re-reads it, because the
     * instance does not exist until the game creates it. */
    var theMinecraft = clientInstance();
    if (!serverSide) mount('net.minecraft.client.Minecraft', 'getMinecraft', function () {
      return clientInstance() || theMinecraft || null;
    }, theMinecraft ? 'static instance' : 'not created yet');

    /* every other static is found in the client itself, when it has it */
    var bridge = w.forgejsClient || null;
    /* The 1.12.2 API methods on Minecraft and friends that this build does not
     * carry: the client's fork dropped them, so jar bytecode reaching for one is
     * told the client has no answer and the mod dies — JEI's loadComplete
     * reports through Minecraft.isCallingFromMinecraftThread() and stopped on
     * the miss. These answers are the port's: one thread runs the client, the
     * loader, and mod code; the fields read are the client's own; realms do not
     * exist here. */
    if (!serverSide) {
      mount('net.minecraft.client.Minecraft', 'isCallingFromMinecraftThread', function () {
        return true;
      }, 'single-threaded port');
      mount('net.minecraft.server.MinecraftServer', 'isCallingFromMinecraftThread', function () {
        return true;
      }, 'single-threaded port');
      mount('net.minecraft.client.Minecraft', 'getTextureMapBlocks', function (game) {
        return (game && game.$textureMapBlocks) || null;
      }, 'instance field');
      mount('net.minecraft.client.Minecraft', 'getCurrentServerData', function (game) {
        return (game && game.$currentServerData) || null;
      }, 'instance field');
      mount('net.minecraft.client.Minecraft', 'isConnectedToRealms', function () {
        return false;
      }, 'no realms in this port');
      mount('net.minecraft.client.Minecraft', 'getRenderPartialTicks', function () {
        return (bridge && bridge.partialTicks) || 0;
      }, 'captured from the frame');
      mount('net.minecraft.client.Minecraft', 'getFolderName', function (server) {
        return (server && server.$folderName) || '';
      }, 'instance field');
      mount('net.minecraft.item.crafting.FurnaceRecipes', 'getSmeltingList', function (recipes) {
        return (recipes && recipes.$smeltingList) || null;
      }, 'instance field');
      /* the vanilla walk: the smelting map's keys are ItemStacks, which compare
       * by item and damage — not by identity — so map.get would miss them */
      mount('net.minecraft.item.crafting.FurnaceRecipes', 'getSmeltingExperience', function (recipes, stack) {
        var list = recipes && recipes.$smeltingList;
        if (!list || !stack) return -1;
        var buckets = (list.$elementData && list.$elementData.data) || [];
        for (var i = 0; i < buckets.length; i++) {
          for (var node = buckets[i]; node !== null; node = node.$next5) {
            var key = node.$key;
            if (!key || key.$item !== stack.$item) continue;
            if (key.$itemDamage !== 32767 && stack.$itemDamage !== key.$itemDamage) continue;
            return node.$value3;
          }
        }
        return -1;
      }, 'smelting list walk');
      mount('net.minecraft.block.BlockShulkerBox', 'getColoredItemStack', function (_, color) {
        var blockFor = bridge && bridge.lookup('nmb_BlockShulkerBox_func_190952_a');
        var toItem = bridge && bridge.lookup('nmi_Item_getItemFromBlock');
        var block = typeof blockFor === 'function' ? blockFor(color) : null;
        var item = block && typeof toItem === 'function' ? toItem(block) : null;
        if (!item) return null;
        var stack = new (bridge.lookup('nmi_ItemStack'))();
        bridge.lookup('nmi_ItemStack__init_0')(stack, item, 1, 0);
        return stack;
      }, 'static vanilla helper');
      mount('net.minecraft.item.ItemStack', 'isItemEnchantable', function (stack) {
        var item = stack && stack.$item;
        if (!item) return false;
        if ((item.$enchantability | 0) > 0) return true;
        var material = item.$toolMaterial || item.$armorMaterial || item.$material;
        return !!(material && (material.$enchantability | 0) > 0);
      }, 'tool/armor material enchantability');
      mount('net.minecraft.creativetab.CreativeTabs', 'getTranslationKey', function (tab) {
        return 'itemGroup.' + ((tab && tab.$tabLabel) || '');
      }, 'tab label key');
      mount('net.minecraft.crash.CrashReportCategory', 'addDetail', function (category) {
        return category;
      }, 'details dropped; no crash reports in this port');
    }
    if (bridge && typeof bridge.lookup === 'function') {
      if (!serverSide) ['getX', 'getY', 'getEventX', 'getEventY', 'getEventDX', 'getEventDY',
        'getEventDWheel', 'getEventButton', 'getEventButtonState', 'getEventNanoseconds'].forEach(function (name) {
        mount('org.lwjgl.input.Mouse', name, bridge.lookup('nle_Mouse_' + name), 'native client sample');
      });
      if (!serverSide) {
        var mouseEventFields = { getEventX: '$posX9', getEventY: '$posY9' };
        Object.keys(mouseEventFields).forEach(function (name) {
          if (typeof bridge.lookup('nle_Mouse_' + name) !== 'function' && typeof bridge.lookup('nle_Mouse_next') === 'function') {
            mount('org.lwjgl.input.Mouse', name, function () {
              var event = bridge.lookup('nlei_PlatformInput_currentEvent');
              return event ? event[mouseEventFields[name]] : -1;
            }, 'native mouse event position');
          }
        });
        ['getEventCharacter', 'getEventKey', 'getEventKeyState', 'enableRepeatEvents'].forEach(function (name) {
          mount('org.lwjgl.input.Keyboard', name, bridge.lookup('nle_Keyboard_' + name), 'native keyboard event');
        });
        if (typeof bridge.lookup('nle_Keyboard_enableRepeatEvents') === 'function') {
          mount('org.lwjgl.input.Keyboard', 'areRepeatEventsEnabled', function () {
            return !!bridge.lookup('nlei_PlatformInput_enableRepeatEvents');
          }, 'native keyboard repeat state');
        }
        var getKeyCode = bridge.lookup('nmcs_KeyBinding_getKeyCode');
        if (typeof getKeyCode === 'function') mount('net.minecraft.client.settings.KeyBinding', 'isActiveAndMatches', function (binding, key) {
          return key !== 0 && getKeyCode(binding) === key;
        }, 'vanilla key binding match');
      }
      var randomClass = bridge.lookup('nle_EaglercraftRandom');
      if (typeof randomClass === 'function') {
        ['nextInt', 'nextFloat', 'nextDouble', 'nextBoolean', 'nextGaussian', 'nextLong'].forEach(function (name) {
          var native = bridge.lookup('nle_EaglercraftRandom_' + name);
          var unbounded = name === 'nextInt' ? bridge.lookup('nle_EaglercraftRandom_nextInt0') : null;
          if (typeof native === 'function') mount('java.util.Random', name, function (receiver, bound) {
            if (!(receiver instanceof randomClass)) throw new Error('ForgeJS: unsupported Random receiver');
            if (unbounded && bound === undefined) return unbounded(receiver);
            var value = name === 'nextInt' ? native(receiver, bound) : native(receiver);
            if (name === 'nextLong' && value && typeof value === 'object') return (BigInt(value.hi) << 32n) | BigInt(value.lo >>> 0);
            return value;
          }, 'native world-generation random');
        });
      }
      bridge.onTextureStitch = function (phase, atlas) {
        var name = 'net.minecraftforge.client.event.TextureStitchEvent$' + phase;
        runtime.bus.postFromClient(runtime.makeEvent(name, { map: atlas }));
        run.textureStitchHooks = true;
        var stitches = run.textureStitches || (run.textureStitches = { Pre: 0, Post: 0 });
        stitches[phase]++;
      };
      var registerReloadListener = bridge.lookup('nmcr_SimpleReloadableResourceManager_registerReloadListener');
      var NativeReloadManager = bridge.lookup('nmcr_SimpleReloadableResourceManager');
      if (typeof registerReloadListener === 'function' && typeof NativeReloadManager === 'function') {
        function addReloadListener(manager, listener) {
          if (!(manager instanceof NativeReloadManager)) throw new Error('ForgeJS: unsupported reload manager');
          if (listener && typeof listener.$onResourceManagerReload === 'function') return registerReloadListener(manager, listener);
          if (listener == null) throw new Error('ForgeJS: invalid resource reload listener');
          return registerReloadListener(manager, {
            $onResourceManagerReload: function (resources) { return runtime.nativeResourceListener(listener, resources); }
          });
        }
        if (!serverSide) bridge.addForgeModelLoader = function (listener) {
          var game = clientInstance(), manager = game && game.$mcResourceManager;
          if (!(manager instanceof NativeReloadManager)) return false;
          addReloadListener(manager, listener);
          return true;
        };
        ['IReloadableResourceManager', 'SimpleReloadableResourceManager'].forEach(function (name) {
          mount('net.minecraft.client.resources.' + name, 'registerReloadListener', addReloadListener, 'native resource reload listener');
        });
      }
      if (typeof bridge.lookup('nmcgi_GuiContainer') === 'function') {
        mount('net.minecraft.client.gui.inventory.GuiContainer', 'getSlotUnderMouse', function (screen) {
          return screen.$theSlot ?? null;
        }, 'native hovered slot');
        var guiBounds = { getGuiLeft: '$guiLeft', getGuiTop: '$guiTop', getXSize: '$xSize', getYSize: '$ySize' };
        ['net.minecraft.client.gui.inventory.GuiContainer', 'net.minecraft.client.renderer.InventoryEffectRenderer'].forEach(function (owner) {
          Object.keys(guiBounds).forEach(function (name) {
            mount(owner, name, function (screen) { return screen[guiBounds[name]]; }, 'native container bounds');
          });
          [['mc', '$mc1'], ['width', '$width7'], ['height', '$height10']].forEach(function (entry) {
            runtime.client.mountField(owner, entry[0], function (screen) { return screen[entry[1]]; });
          });
        });
        mount('net.minecraft.client.Minecraft', 'getRenderPartialTicks', function (game) {
          return game.$timer.$field_194147_b;
        }, 'native render clock');
      }
      if (typeof bridge.lookup('nmcr_RenderItem') === 'function') {
        mount('net.minecraft.client.renderer.RenderItem', 'getItemModelMesher', function (renderer) {
          return renderer.$itemModelMesher;
        }, 'native item model mesher');
      }
      var renderModelWithColor = bridge.lookup('nmcr_RenderItem_func_191967_a');
      var renderModelColorOnly = bridge.lookup('nmcr_RenderItem_func_191965_a');
      if (typeof renderModelWithColor === 'function' && typeof renderModelColorOnly === 'function') {
        mount('net.minecraft.client.renderer.RenderItem', 'renderModel', function (renderer, model, colorOrStack, stack) {
          if (typeof colorOrStack !== 'number') return renderModelWithColor(renderer, model, -1, colorOrStack);
          if (stack === undefined) return renderModelColorOnly(renderer, model, colorOrStack);
          return renderModelWithColor(renderer, model, colorOrStack, stack);
        }, 'native baked model rendering');
      }
      var applyItemOverride = bridge.lookup('nmcrbm_ItemOverrideList_applyOverride');
      var ModelLocation = bridge.lookup('nmcrbm_ModelResourceLocation');
      var initModelLocation = bridge.lookup('nmcrbm_ModelResourceLocation__init_1');
      var nativeGetModel = bridge.lookup('nmcrbm_ModelManager_getModel');
      var javaString = bridge.lookup('$rt_str');
      if ([applyItemOverride, ModelLocation, initModelLocation, nativeGetModel, javaString].every(function (fn) { return typeof fn === 'function'; })) {
        mount('net.minecraft.client.renderer.block.model.ItemOverrideList', 'handleItemState', function (overrides, original, stack, world, entity) {
          var location = applyItemOverride(overrides, stack, world, entity);
          if (location == null) return original;
          var key = new ModelLocation();
          initModelLocation(key, location, javaString('inventory'));
          return nativeGetModel(clientInstance().$renderItem.$itemModelMesher.$modelManager2, key);
        }, 'native item override lookup');
      }
      ['blendFunc', 'tryBlendFuncSeparate'].forEach(function (name) {
        var native = bridge.lookup('nleo_GlStateManager_' + name);
        if (typeof native === 'function') mount('net.minecraft.client.renderer.GlStateManager', name, function (_) {
          return native.apply(null, Array.prototype.slice.call(arguments, 1).map(function (value) {
            return typeof value === 'number' ? value : value.gl;
          }));
        }, 'native GL blend factors');
      });
      var guiUtils = 'net.minecraftforge.fml.client.config.GuiUtils';
      var nativeGradient = bridge.lookup('nmcg_Gui_drawGradientRect');
      if (typeof nativeGradient === 'function') mount(guiUtils, 'drawGradientRect', function (_, z, left, top, right, bottom, start, end) {
        return nativeGradient({ $zLevel: z }, left, top, right, bottom, start, end);
      }, 'native GUI gradient');
      var makeTooltipList = bridge.lookup('ju_ArrayList__init_');
      var addTooltipLine = bridge.lookup('ju_ArrayList_add');
      var wrapTooltipLine = bridge.lookup('nmcg_FontRenderer_listFormattedStringToWidth');
      if ([makeTooltipList, addTooltipLine, javaString].every(function (fn) { return typeof fn === 'function'; })) {
        mount(guiUtils, 'drawHoveringText', function (_, stack, lines, x, y, width, height, maxWidth, font) {
          var game = clientInstance(), screen = game && game.$currentScreen;
          var nativeTooltip = bridge.lookup('nmcg_GuiScreen_drawHoveringText');
          if (!screen || typeof nativeTooltip !== 'function' || !lines.length) return;
          var list = makeTooltipList();
          lines.forEach(function (line) {
            var text = typeof line === 'string' ? javaString(line) : line;
            var wrapped = maxWidth > 0 && typeof wrapTooltipLine === 'function' ? wrapTooltipLine(font, text, maxWidth) : null;
            if (wrapped && typeof wrapped.$size === 'function' && typeof wrapped.$get2 === 'function') {
              for (var i = 0; i < wrapped.$size(); i++) addTooltipLine(list, wrapped.$get2(i));
            } else addTooltipLine(list, text);
          });
          var surface = Object.create(screen);
          Object.assign(surface, { $fontRendererObj0: font, $width7: width, $height10: height });
          var z = surface.$itemRender.$zLevel0;
          try { return nativeTooltip(surface, list, x, y); }
          finally { surface.$itemRender.$zLevel0 = z; }
        }, 'native hovering text');
      }
      var formatCode = bridge.lookup('nmut_TextFormatting_toString');
      var decodeNativeString = bridge.lookup('$rt_ustr');
      if (typeof formatCode === 'function' && typeof decodeNativeString === 'function') {
        mount('net.minecraft.util.text.TextFormatting', 'toString', function (format) {
          return format && format.$controlString != null ? decodeNativeString(formatCode(format)) : null;
        }, 'native text formatting code');
      }
      if (!serverSide && jarFiles && typeof javaString === 'function' && typeof decodeNativeString === 'function') {
        var jarTextures = new Map();
        // A JAR-provided texture atlas (any mod shipping its own TextureMap)
        // never runs its loadTexture override: the compiled texture manager
        // loads the base class instead. Pack each atlas's registered sprites
        // out of the JAR and give the original sprite objects the UVs the
        // drawables read. Nothing here is keyed on a mod's identity: the
        // atlas's own name decides where its artwork comes from.
        var hostedAtlases = new Map();
        runtime.client.hostedAtlases = hostedAtlases;
        var spriteRegions = new WeakMap();
        var stringOf = function (value) { return typeof value === 'string' ? value : decodeNativeString(value); };
        function setSpriteRegion(sprite, region) {
          if (sprite && region) spriteRegions.set(sprite, region);
        }
        runtime.client.getGuiSpriteUv = function (sprite, method) {
          var region = spriteRegions.get(sprite);
          return region && region['$' + method.slice(3, 4).toLowerCase() + method.slice(4)];
        };
        // TextureMap only stores a base-path string, so the atlas's identity
        // comes from the namespace its sprites live in: one hosted atlas per
        // mod namespace, named after the first bind it answers. The vanilla
        // namespace is never claimed — the compiled block atlas keeps it.
        function hostedAtlasOf(resource) {
          var ns = resource && (resource.$resourceDomain || resource.getNamespace?.());
          if (ns == null) return null;
          ns = stringOf(ns);
          if (ns === 'minecraft') return null;
          var atlas = hostedAtlases.get(ns);
          if (!atlas) {
            atlas = { name: null, namespace: ns, sprites: new Map(), regions: new Map(), started: false, handle: null };
            hostedAtlases.set(ns, atlas);
          }
          return atlas;
        }
        runtime.client.observeSprite = function (map, resource, sprite) {
          run.hostedAtlasSeen = { jar: String(map && map.$jar), base: String(map && map.$basePath), sprite: String(resource && (resource.$resourcePath || resource.getPath?.())) };
          if (!map?.$jar || !sprite) return;
          var value = resource?.$resourcePath ?? resource?.getPath?.();
          if (value == null) return;
          var atlas = hostedAtlasOf(resource);
          if (!atlas) return;
          var path = typeof value === 'string' ? value : decodeNativeString(value);
          atlas.sprites.set(path, sprite);
          setSpriteRegion(sprite, atlas.regions.get(path));
        };
        async function uploadHostedAtlas(atlas) {
          var prefix = 'assets/' + atlas.namespace + '/textures/';
          var entries = [...jarFiles].filter(function (entry) {
            return entry[0].startsWith(prefix) && entry[0].endsWith('.png') &&
              atlas.sprites.has(entry[0].slice(prefix.length, -4));
          });
          if (!entries.length) throw new Error('hosted atlas PNGs not found: ' + atlas.name);
          var images = await Promise.all(entries.map(function (entry) { return decodeImage(entry[1]); }));
          var canvas = document.createElement('canvas');
          canvas.width = images.reduce(function (width, image) { return width + image.width + 2; }, 0);
          canvas.height = Math.max.apply(null, images.map(function (image) { return image.height + 2; }));
          var context = canvas.getContext('2d');
          if (!context) throw new Error('hosted atlas canvas is unavailable: ' + atlas.name);
          var x = 1;
          images.forEach(function (image, index) {
            context.drawImage(image, x, 1);
            var path = entries[index][0].slice(prefix.length, -4);
            atlas.regions.set(path, {
              $minU: x / canvas.width, $maxU: (x + image.width) / canvas.width,
              $minV: 1 / canvas.height, $maxV: (1 + image.height) / canvas.height
            });
            x += image.width + 2;
            image.close?.();
          });
          var png = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
          if (!png) throw new Error('could not encode hosted atlas: ' + atlas.name);
          atlas.handle = await uploadAssetBytes(new Uint8Array(await png.arrayBuffer()), atlas.name);
          atlas.sprites.forEach(function (sprite, path) { setSpriteRegion(sprite, atlas.regions.get(path)); });
          run.hostedAtlases = [...hostedAtlases.values()].map(function (entry) {
            return { name: entry.name, sprites: entry.sprites.size, regions: entry.regions.size,
              matched: [...entry.sprites.keys()].filter(function (path) { return entry.regions.has(path); }).length,
              handle: entry.handle };
          });
        }
        var nativeBind = bridge.lookup('nmcrt_TextureManager_bindTexture');
        var bindHandle = bridge.lookup('nleo_GlStateManager_bindTexture');
        if (typeof nativeBind === 'function' && typeof bindHandle === 'function') {
          mount('net.minecraft.client.renderer.texture.TextureManager', 'bindTexture', function (manager, resource) {
            var stringOf = function (value) { return typeof value === 'string' ? value : decodeNativeString(value); };
            var domain = resource && (resource.$resourceDomain || resource.getNamespace?.());
            var path = resource && (resource.$resourcePath || resource.getPath?.());
            if (domain && path) {
              var hosted = hostedAtlases.get(stringOf(domain));
              if (hosted && hosted.sprites.size) {
                if (!hosted.name) hosted.name = stringOf(domain) + ':' + stringOf(path);
                if (hosted.handle) return bindHandle(hosted.handle);
                if (!hosted.started) {
                  hosted.started = true;
                  uploadHostedAtlas(hosted).catch(function (error) { run.hostedAtlasError = String(error && error.message || error); });
                }
                // There is no native resource at this atlas key while it uploads.
                return bindHandle(0);
              }
              var key = 'assets/' + stringOf(domain) + '/' + stringOf(path);
              var bytes = jarFiles.get(key);
              if (bytes && key.endsWith('.png')) {
                var entry = jarTextures.get(key);
                if (entry?.handle) return bindHandle(entry.handle);
                if (!entry) {
                  entry = {};
                  jarTextures.set(key, entry);
                  Promise.resolve().then(function () { return uploadAssetBytes(bytes, key); }).then(function (handle) {
                    entry.handle = handle;
                  }).catch(function (error) {
                    run.jarTextureErrors = run.jarTextureErrors || {};
                    run.jarTextureErrors[key] = String(error && error.message || error);
                  });
                }
                return bindHandle(0);
              }
            }
            return nativeBind(manager, resource);
          }, 'native texture binding with JAR assets');
        }
        var translations = new Map();
        /* Stored as the chat component parser will read it: `TextComponentTranslation`
         * parses the row itself and accepts only `%s`, so a row saying `%1$d`
         * (DurabilityTooltip did) would die with "Unsupported format" inside the
         * listener that is drawing the tooltip. The tokens are rewritten the way
         * Mojang rewrites them when lang files become JSON. */
        var rewriteFormat = window.ForgeJS.require('tools/forgejs/forge/lang-format.js').rewriteComponentFormats;
        jarFiles.forEach(function (bytes, key) {
          var match = /^assets\/[^/]+\/lang\/([^/]+)\.lang$/.exec(key);
          if (!match) return;
          var lang = match[1].toLowerCase();
          var rows = translations.get(lang);
          if (!rows) translations.set(lang, rows = new Map());
          new TextDecoder().decode(bytes).split(/\r?\n/).forEach(function (line) {
            var equal = line.indexOf('=');
            if (equal > 0 && !line.startsWith('#')) rows.set(line.slice(0, equal), rewriteFormat(line.slice(equal + 1)));
          });
        });
        ['canTranslate', 'translateToLocal', 'translateToFallback'].forEach(function (name) {
          var native = bridge.lookup('nmutt_I18n_' + name);
          if (typeof native !== 'function' || translations.size === 0) return;
          mount('net.minecraft.util.text.translation.I18n', name, function (_, key) {
            var text = typeof key === 'string' ? key : decodeNativeString(key);
            var lang = clientInstance()?.$gameSettings?.$language;
            lang = lang ? (typeof lang === 'string' ? lang : decodeNativeString(lang)).toLowerCase() : 'en_us';
            var fallback = translations.get('en_us');
            var translated = (name === 'translateToFallback' ? undefined : translations.get(lang)?.get(text)) ?? fallback?.get(text);
            if (translated !== undefined) return name === 'canTranslate' ? true : translated;
            var result = native(typeof key === 'string' ? javaString(key) : key);
            return name === 'canTranslate' ? !!result : decodeNativeString(result);
          }, 'JAR language entries');
        });
        /* The client's own TextComponentTranslation never reads the deprecated
         * I18n mounted above — it goes through LanguageMap.tryTranslateKey and
         * the live $languageList, which a resource reload clears and refills
         * from the vanilla packs alone. Answer the jar's keys at that read: the
         * reload can then drop them with everything else and the next lookup
         * still finds them; every other key falls through untouched. */
        if (translations.size > 0) {
          var jarLangResuming = bridge.lookup('$rt_resuming');
          var jarTranslate = function (key) {
            if (key == null) return undefined;
            var text = typeof key === 'string' ? key : decodeNativeString(key);
            var lang = clientInstance()?.$gameSettings?.$language;
            lang = lang ? (typeof lang === 'string' ? lang : decodeNativeString(lang)).toLowerCase() : 'en_us';
            var translated = translations.get(lang)?.get(text);
            if (translated === undefined) translated = translations.get('en_us')?.get(text);
            return translated;
          };
          bridge.wrap('nmutt_LanguageMap_tryTranslateKey', function (nativeTry) {
            return function (map, key) {
              /* A resume re-enters here with the native call's own state on the
               * stack; the jar's answer needs no state, so only fresh calls take
               * it and resumes go straight through to the original. */
              if (!(typeof jarLangResuming === 'function' && jarLangResuming())) {
                var jarText = jarTranslate(key);
                if (jarText !== undefined) return javaString(jarText);
              }
              return nativeTry.apply(this, arguments);
            };
          });
        }
      }
      var FontRenderer = bridge.lookup('nmcg_FontRenderer');
      var fontWidth = bridge.lookup('nmcg_FontRenderer_getStringWidth');
      if (typeof FontRenderer === 'function' && typeof javaString === 'function') {
        var fontText = function (text) { return typeof text === 'string' ? javaString(text) : text; };
        mount('net.minecraft.client.gui.FontRenderer', 'drawString', function (font, text, x, y, color, shadow) {
          return font.$drawString(fontText(text), x, y, color, shadow ? 1 : 0);
        }, 'native font text conversion');
        mount('net.minecraft.client.gui.FontRenderer', 'drawStringWithShadow', function (font, text, x, y, color) {
          return font.$drawString(fontText(text), x, y, color, 1);
        }, 'native font text conversion');
        if (typeof fontWidth === 'function') mount('net.minecraft.client.gui.FontRenderer', 'getStringWidth', function (font, text) {
          return fontWidth(font, fontText(text));
        }, 'native font text conversion');
      }
      var getCameraTransform = bridge.lookup('nmcrbm_ItemCameraTransforms_getTransform');
      var applyCameraTransform = bridge.lookup('nmcrbm_ItemCameraTransforms_applyTransformSide');
      if (typeof getCameraTransform === 'function' && typeof applyCameraTransform === 'function') {
        mount('net.minecraftforge.client.ForgeHooksClient', 'handleCameraTransforms', function (_, model, type, leftHand) {
          applyCameraTransform(getCameraTransform(model.$getItemCameraTransforms(), type), leftHand ? 1 : 0);
          return model;
        }, 'native baked model camera transform');
      }
      var nativeSetFocused = bridge.lookup('nmcg_GuiTextField_setFocused');
      if (typeof nativeSetFocused === 'function') {
        mount('net.minecraft.client.gui.GuiTextField','setFocused',nativeSetFocused,'native text-field focus');
      }
      if (typeof bridge.lookup('nmcg_GuiTextField') === 'function') {
        var setText = bridge.lookup('nmcg_GuiTextField_setText');
        var getText = bridge.lookup('nmcg_GuiTextField_getText');
        if (typeof setText === 'function' && typeof javaString === 'function') mount('net.minecraft.client.gui.GuiTextField', 'setText', function (field, text) {
          return setText(field, typeof text === 'string' ? javaString(text) : text);
        });
        if (typeof getText === 'function' && typeof decodeNativeString === 'function') mount('net.minecraft.client.gui.GuiTextField', 'getText', function (field) {
          var text = getText(field);
          return typeof text === 'string' ? text : decodeNativeString(text);
        });
        mount('net.minecraft.client.gui.GuiTextField', 'setTextColor', function (field, color) {
          field.$enabledColor = color;
        }, 'native text color');
        mount('net.minecraft.client.gui.GuiTextField','isFocused',function (field) {
          return !!field.$isFocused;
        },'native text-field focus');
      }
      if (typeof javaString === 'function') mount('java.util.List', 'add', function (list, value) {
        return list.$add(typeof value === 'string' ? javaString(value) : value);
      }, 'native List virtual add');
      var NativeArrayList = bridge.lookup('ju_ArrayList'), nativeListClear = bridge.lookup('ju_ArrayList_clear');
      if (typeof NativeArrayList === 'function' && typeof nativeListClear === 'function') {
        mount('java.util.List', 'clear', function (list) {
          if (typeof list.$clear === 'function') return list.$clear();
          if (list instanceof NativeArrayList) return nativeListClear(list);
          throw new Error('ForgeJS: unsupported native List.clear receiver');
        }, 'native List clear');
      }
      var NativeListString = bridge.lookup('jl_String'), decodeListString = bridge.lookup('$rt_ustr');
      if (typeof NativeListString === 'function' && typeof decodeListString === 'function') {
        mount('java.util.List', 'get', function (list, index) {
          var get = list && (list.$get2 || list.get);
          if (typeof get !== 'function') throw new Error('ForgeJS: unsupported List receiver');
          var value = get.call(list, index);
          return value instanceof NativeListString ? decodeListString(value) : value;
        }, 'native List virtual get');
      }
      var nativeLocation = bridge.lookup('nmu_ResourceLocation');
      var decodeLocationString = bridge.lookup('$rt_ustr');
      if (typeof nativeLocation === 'function' && typeof decodeLocationString === 'function') {
        [['getNamespace', '$resourceDomain'], ['getPath', '$resourcePath']].forEach(function (entry) {
          mount('net.minecraft.util.ResourceLocation', entry[0], function (location) {
            if (!(location instanceof nativeLocation)) return location[entry[0]]();
            var value = location[entry[1]];
            return typeof value === 'string' ? value : decodeLocationString(value);
          }, 'native resource location field');
        });
      }
      var resolve = staticLookup(bridge);
      clientLookup = resolve;
      /* kept where a report or a test can ask it the same questions the loader
       * asks: "where is this client method", and "does this class exist" */
      window.__forgejsLookup = resolve;
      var nativeRegistryName = bridge.lookup('nmur_RegistryNamespaced_getNameForObject');
      var registryIterator = bridge.lookup('nmur_RegistryNamespaced_iterator');
      var registryContains = bridge.lookup('nmur_RegistryNamespaced_containsKey');
      var registryGet = bridge.lookup('nmur_RegistryNamespaced_getObject');
      var makeRegistryKey = bridge.lookup('nmu_ResourceLocation__init_3');
      var boxRegistryKey = bridge.lookup('$rt_str');
      if ([nativeRegistryName, registryIterator, registryContains, registryGet, makeRegistryKey, boxRegistryKey]
          .every(function (fn) { return typeof fn === 'function'; })) {
        [
          ['BLOCKS', 'net.minecraft.block.Block', 'nmb_Block_REGISTRY'],
          ['ITEMS', 'net.minecraft.item.Item', 'nmi_Item_REGISTRY'],
          ['POTIONS', 'net.minecraft.potion.Potion', 'nmp_Potion_REGISTRY'],
          ['BIOMES', 'net.minecraft.world.biome.Biome', 'nmwb_Biome_REGISTRY'],
          ['SOUND_EVENTS', 'net.minecraft.util.SoundEvent', 'nmu_SoundEvent_REGISTRY'],
          ['POTION_TYPES', 'net.minecraft.potion.PotionType', 'nmp_PotionType_REGISTRY'],
          ['ENCHANTMENTS', 'net.minecraft.enchantment.Enchantment', 'nme_Enchantment_REGISTRY'],
          ['RECIPES', 'net.minecraft.item.crafting.IRecipe', 'nmic_CraftingManager_field_193380_a']
        ].forEach(function (entry) {
          function registry() {
            var native = bridge.lookup(entry[2]);
            if (native == null) throw new Error('ForgeJS: native registry ' + entry[0] + ' is not initialized');
            return native;
          }
          var view = runtime.mountNativeRegistry(entry[0], entry[1], {
            iterate: function () {
              var cursor = registryIterator(registry());
              return { hasNext: function () { return cursor.$hasNext(); }, next: function () { return cursor.$next(); } };
            },
            lookup: function (key) {
              if (key instanceof runtime.minecraftClasses['net.minecraft.util.ResourceLocation']) {
                key = makeRegistryKey(boxRegistryKey(key.toString()));
              }
              var native = registry();
              return registryContains(native, key) ? registryGet(native, key) : null;
            },
            keyOf: function (value) { return nativeRegistryName(registry(), value); }
          });
          mount(entry[1], 'getRegistryName', function (value) { return view.getKey(value); }, 'native registry reverse lookup');
        });
      }
      var itemTab = bridge.lookup('nmi_Item_getCreativeTab');
      if (typeof itemTab === 'function') {
        mount('net.minecraft.item.Item', 'getCreativeTabs', function (item) {
          var tab = typeof item.$getCreativeTab === 'function' ? item.$getCreativeTab() : itemTab(item);
          return [tab];
        }, 'native item creative tab');
      }
      var furnaceOwner = 'net.minecraft.item.crafting.FurnaceRecipes';
      var furnaceResult = bridge.lookup('nmic_FurnaceRecipes_getSmeltingResult');
      var furnaceAdd = bridge.lookup('nmic_FurnaceRecipes_addSmeltingRecipe');
      var furnaceMatches = bridge.lookup('nmic_FurnaceRecipes_compareItemStacks');
      var stackEmpty = bridge.lookup('nmi_ItemStack_func_190926_b');
      var stackItem = bridge.lookup('nmi_ItemStack_getItem');
      var floatValue = bridge.lookup('jl_Float_floatValue');
      var mapEntries = bridge.lookup('ju_HashMap_entrySet');
      if ([furnaceResult, furnaceAdd, furnaceMatches, stackEmpty, stackItem, floatValue, mapEntries]
          .every(function (fn) { return typeof fn === 'function'; })) {
        var itemType = 'net.minecraft.item.Item';
        if (!resolve(itemType, 'getSmeltingExperience', 'getSmeltingExperience', '(Lnet/minecraft/item/ItemStack;)F')) {
          mount(itemType, 'getSmeltingExperience', function () { return -1; }, 'Forge default XP override sentinel');
        }
        var furnaceRecipes = runtime.createFurnaceRecipes({
          smelting: function (furnace) { return furnace.$smeltingList; },
          experience: function (furnace) { return furnace.$experienceList; },
          result: furnaceResult, empty: stackEmpty, add: furnaceAdd, matches: furnaceMatches,
          itemExperience: function (stack) {
            return runtime.invoke({ kind: 'invokevirtual', owner: itemType, name: 'getSmeltingExperience',
              desc: '(Lnet/minecraft/item/ItemStack;)F', receiver: stackItem(stack), args: [stack] });
          },
          entries: function* (map) {
            for (var entry of runtime.collectionItems(mapEntries(map))) yield [entry.$getKey(), entry.$getValue()];
          },
          unwrapExperience: floatValue
        });
        mount(furnaceOwner, 'getSmeltingList', furnaceRecipes.getSmeltingList, 'native furnace map');
        mount(furnaceOwner, 'getSmeltingExperience', furnaceRecipes.getSmeltingExperience, 'Forge furnace XP');
        mount(furnaceOwner, 'addSmeltingRecipe', furnaceRecipes.addSmeltingRecipe, 'Forge furnace conflict check');
      }
      var ingredientOwner = 'net.minecraft.item.crafting.Ingredient';
      var ingredientRaw = bridge.lookup('nmic_Ingredient_func_193365_a');
      var ingredientCreate = bridge.lookup('nmic_Ingredient__init_0');
      var ingredientPack = bridge.lookup('nmic_Ingredient_func_194139_b');
      var nativeItemStack = bridge.lookup('nmi_ItemStack');
      var wrapArray = bridge.lookup('$rt_createArrayFromData');
      if ([ingredientRaw, ingredientCreate, ingredientPack, nativeItemStack, wrapArray].every(function (fn) { return typeof fn === 'function'; })) {
        var stackOwner = 'net.minecraft.item.ItemStack';
        var itemOwner = 'net.minecraft.item.Item';
        function invokeIngredient(owner, name, desc, receiver, args) {
          return runtime.invoke({ kind: receiver === undefined ? 'invokestatic' : 'invokevirtual', owner: owner,
            name: name, desc: desc, receiver: receiver, args: args || [] });
        }
        var ingredients = runtime.createIngredients({
          raw: function (part) { return ingredientRaw(part).data; },
          empty: function (stack) { return invokeIngredient(stackOwner, 'func_190926_b', '()Z', stack); },
          itemOf: function (stack) { return invokeIngredient(stackOwner, 'func_77973_b', '()Lnet/minecraft/item/Item;', stack); },
          damage: function (stack) { return invokeIngredient(stackOwner, 'func_77960_j', '()I', stack); },
          damageable: function (item) { return invokeIngredient(itemOwner, 'func_77645_m', '()Z', item); },
          variants: function (item) {
            var list = invokeIngredient('net.minecraft.util.NonNullList', 'func_191196_a', '()Lnet/minecraft/util/NonNullList;');
            var search = runtime.getStatic('net.minecraft.creativetab.CreativeTabs', 'field_78027_g', 'Lnet/minecraft/creativetab/CreativeTabs;');
            invokeIngredient(itemOwner, 'func_150895_a', '(Lnet/minecraft/creativetab/CreativeTabs;Lnet/minecraft/util/NonNullList;)V', item, [search, list]);
            return runtime.collectionItems(list);
          },
          create: function (stacks) { return ingredientCreate(wrapArray(nativeItemStack, stacks)); },
          pack: ingredientPack,
          resetNative: function (ingredient) { ingredient.$field_194140_c = null; }
        });
        mount(ingredientOwner, 'isSimple', function (ingredient) {
          return ingredients.isSimple(ingredient, bridge.lookup('nmic_Ingredient_field_193370_a'));
        }, 'Forge ingredient simplicity');
        mount(ingredientOwner, 'getMatchingStacks', ingredients.matching, 'Forge wildcard expansion');
        mount(ingredientOwner, 'getValidItemStacksPacked', ingredients.packed, 'Forge expanded ingredient packing');
        mount(ingredientOwner, 'merge', function (_, parts) { return ingredients.merge(runtime.collectionItems(parts)); }, 'Forge ingredient merge');
        mount(ingredientOwner, 'invalidate', ingredients.invalidate, 'Forge ingredient cache reset');
        mount(ingredientOwner, 'invalidateAll', ingredients.invalidateAll, 'Forge ingredient cache reset');
      }
      var tagCount = bridge.lookup('nmn_NBTTagList_tagCount');
      var tagAt = bridge.lookup('nmn_NBTTagList_get');
      if (typeof tagCount === 'function' && typeof tagAt === 'function') {
        mount('net.minecraft.nbt.NBTTagList', 'iterator', function (list) {
          var index = 0;
          return {
            hasNext: function () { return index < tagCount(list); },
            next: function () {
              if (index >= tagCount(list)) throw new Error('java.util.NoSuchElementException');
              return tagAt(list, index++);
            }
          };
        }, 'native NBT list traversal');
      }
      var compoundSize = bridge.lookup('nmn_NBTTagCompound_getSize');
      if (typeof compoundSize === 'function') {
        mount('net.minecraft.nbt.NBTTagCompound', 'isEmpty', function (tag) {
          return compoundSize(tag) === 0;
        }, 'native compound size');
      }
      var newCompound = bridge.lookup('nmn_NBTTagCompound__init_0');
      var writeStack = bridge.lookup('nmi_ItemStack_writeToNBT');
      if (typeof newCompound === 'function' && typeof writeStack === 'function') {
        mount('net.minecraft.item.ItemStack', 'serializeNBT', function (stack) {
          return writeStack(stack, newCompound());
        }, 'native stack NBT serialization');
      }
      var nonNullList = window.ForgeJS.require('tools/forgejs/forge/native-non-null-list.js');
      runtime.client.useStaticResolver(function (owner, member, spelled, descriptor) {
        if (owner === nonNullList.OWNER && descriptor && descriptor.endsWith(')Lnet/minecraft/util/NonNullList;')) {
          // Don't let the cross-class name fallback pick a Guava `from` overload.
          return nonNullList.resolveNonNullListFactory(bridge.lookup, resolve.toNativeArgument, spelled || member, descriptor);
        }
        if (owner === 'net.minecraft.client.Minecraft' && ['isCallingFromMinecraftThread', 'func_152345_ab'].includes(member) && descriptor === '()Z') {
          var currentThread = bridge.lookup('jl_Thread_currentThread');
          if (bridge.startup && typeof currentThread === 'function') return function () {
            return bridge.startup.clientThread != null && currentThread() === bridge.startup.clientThread;
          };
        }
        if (owner === 'net.minecraft.client.Minecraft' && member === 'addScheduledTask' &&
            descriptor === '(Ljava/lang/Runnable;)Lcom/google/common/util/concurrent/ListenableFuture;' &&
            typeof bridge.scheduleRunnable === 'function') return bridge.scheduleRunnable;
        var native = resolve(owner, member, spelled, descriptor);
        if (typeof native === 'function' && owner === 'net.minecraft.enchantment.EnchantmentHelper' &&
            descriptor === '(Ljava/util/Map;Lnet/minecraft/item/ItemStack;)V') {
          return function (map, stack) { return native(resolve.toNativeMapSnapshot(map), stack); };
        }
        var locationType = 'Lnet/minecraft/util/ResourceLocation;';
        if (typeof native !== 'function' || !descriptor ||
            (!descriptor.includes('Ljava/lang/String;') && !descriptor.includes(locationType) && !/\[[LZBCSIJFD]/.test(descriptor))) return native;
        var box = bridge.lookup('$rt_str'), unbox = bridge.lookup('$rt_ustr'), NativeString = bridge.lookup('jl_String');
        if (typeof box !== 'function' || typeof unbox !== 'function') return native;
        var types = descriptor.slice(1, descriptor.indexOf(')')).match(/\[*(?:L[^;]+;|[BCDFIJSZ])/g) || [];
        return function () {
          var args = Array.prototype.slice.call(arguments);
          var first = args.length - types.length;
          types.forEach(function (type, index) {
            var at = first + index;
            args[at] = resolve.toNativeArgument(type, args[at]);
            if (type === locationType && args[at] instanceof runtime.minecraftClasses['net.minecraft.util.ResourceLocation']) {
              var makeLocation = bridge.lookup('nmu_ResourceLocation__init_3');
              if (typeof makeLocation !== 'function') throw new Error('ForgeJS: missing native ResourceLocation constructor');
              args[at] = makeLocation(box(args[at].toString()));
            }
          });
          var value = native.apply(null, args);
          return descriptor.endsWith(')Ljava/lang/String;') && typeof NativeString === 'function' && value instanceof NativeString
            ? unbox(value) : value;
        };
      });
      /* TeaVM inlined the FoodStats saturation setter into the native health
       * packet handler. Keep the original method callable by JAR bytecode. */
      if (!resolve('net.minecraft.util.FoodStats', 'setFoodSaturationLevel', 'func_75119_b', '(F)V')) {
        mount('net.minecraft.util.FoodStats', 'setFoodSaturationLevel', function (stats, value) {
          stats.$foodSaturationLevel = value;
        }, 'native FoodStats field');
      }
      /* `getstatic` runs a class's `<clinit>` on the JVM, and this build keeps it as
       * `jsClass_$callClinit`: an enum constant or a registry static read before the
       * client touched the class would otherwise be `null` */
      /* `new Vec3i(x, y, z)` from a jar's own `<clinit>`: the object has to be the
       * client's, so the client builds it with its own constructor */
      runtime.client.useConstructor(function (owner, desc, args) {
        if (typeof clientLookup.instantiate !== 'function') {
          return { ok: false, why: 'no client class table, so no object can be built' };
        }
        return clientLookup.instantiate(owner, desc, args);
      });
      runtime.client.useClassInitializer(function (owner) {
        var map = clientLookup && clientLookup.javaToJs;
        if (!map) return false;
        var js = map[owner];
        if (!js) return false;
        var run = bridge.lookup(js + '_$callClinit');
        if (typeof run !== 'function') return false;
        run();
        return true;
      });
      /* `stack.getItem() instanceof ItemFood` decides whether a mod draws at all,
       * and only the client knows what its own objects are */
      runtime.useNativeEnumValues(function (java) {
        var js = resolve.javaToJs[java];
        if (!js) return null;
        var ctor = bridge.lookup(js);
        var values = bridge.lookup(js + '_values');
        if (!ctor || !ctor.$meta || !ctor.$meta.enum || typeof values !== 'function') return null;
        var result = values();
        return result && (result.data || result);
      });
      runtime.useClassResolver(function (java) {
        var js = run.classTable && run.classTable[java];
        if (!js) return null;
        var ctor = bridge.lookup(js);
        return typeof ctor === 'function' ? ctor : null;
      });
      mounts.push('statics from the client\'s own table');
      note('symbols', run.classes + ' class names');
    } else {
      note('symbols', 'no client bridge (forgejsClient), only mounted symbols answer');
    }

    run.client = mounts;
    note('client', mounts.length + ' symbol(s) mounted');
    return mounts.length;
  }

  /**
   * Forge hands its overlay events a `ScaledResolution` made for that frame, and
   * a mod reads the HUD geometry off it. The client already keeps exactly that
   * object (`Minecraft.$scaledResolution`, updated every frame), so the event
   * carries a view of the client's own numbers instead of a second calculation
   * that could disagree with what is on screen.
   */
  function resolutionFrom(mc) {
    var r = mc && mc.$scaledResolution;
    if (!r) return null;
    return {
      $client: r,
      getScaledWidth: function () { return r.$scaledWidth; },
      getScaledHeight: function () { return r.$scaledHeight; },
      getScaleFactor: function () { return r.$scaleFactor; }
    };
  }

  function start() {
    if (!window.ForgeJS) {
      fail('bundle', 'runtime.js did not run, so nothing can start');
      return Promise.resolve(run);
    }
    /* one jar or several: a classpath is a list of jars, and a launch that adds a
     * second mod means exactly that — the classes of both, over one file map.
     * `jars` is the list the launcher fills in (`{name, url}`); a jar the user added
     * in the launcher arrives as a data URL, because this page is a different
     * document and cannot read the launcher's storage. */
    var jarEntries = (cfg.jars && cfg.jars.length)
      ? cfg.jars.map(function (entry) { return (entry && (entry.url || entry)) || ''; })
      : ((cfg.jarUrls && cfg.jarUrls.length) ? cfg.jarUrls : (cfg.jarUrl ? [cfg.jarUrl] : []));
    var jarNames = (cfg.jars && cfg.jars.length)
      ? cfg.jars.map(function (entry, i) { return (entry && entry.name) || ('jar ' + (i + 1)); })
      : jarEntries.map(function (url, i) {
        var tail = String(url).split('/').pop().split('?')[0];
        return tail || ('jar ' + (i + 1));
      });
    var jarUrls = jarEntries;
    if (!jarUrls.length || !cfg.srgUrl) {
      fail('config', 'the launch did not hand over a jar or the mapping table');
      return Promise.resolve(run);
    }

    var jarBytesList = null;
    run.jars = jarNames.map(function (name) { return { name: name }; });
    return Promise.all(jarUrls.map(async function (url, i) {
      note('fetch', url);
      var bytes = await fetchBytes(url), report = run.jars[i];
      report.bytes = bytes.length;
      try {
        var pin = cfg.jars?.[i]?.sha256;
        if (pin == null && cfg.requireJarSha256 !== true) {
          report.integrity = { status: 'unpinned' };
        } else {
          var verifyJar = window.ForgeJS.require('tools/forgejs/forge/startup-services.js').verifyJarSha256;
          if (typeof verifyJar !== 'function') throw new Error('JAR verifier unavailable; reload the launcher');
          report.integrity = await verifyJar(bytes, pin, { required: cfg.requireJarSha256 === true, name: report.name });
        }
      } catch (error) {
        report.integrity = { status: 'rejected', error: error.message };
        throw error;
      }
      return bytes;
    })).then(function (all) {
      jarBytesList = all;
      note('jar', all.length + ' jar(s), ' + all.reduce(function (n, b) { return n + b.length; }, 0) + ' bytes');
      return fetchJson(cfg.srgUrl);
    }).then(function (srgJson) {
      var srg = window.ForgeJS.require('tools/forgejs/symbols/srg.js').fromJson(srgJson);
      note('srg', srg.size + ' names');
      return begin(jarBytesList, srg);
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

  /**
   * The game's own WebGL context.
   *
   * The client made its canvas itself and holds the context; asking the same canvas
   * for the same kind of context answers that context, not a second one. Both kinds
   * are tried because the build asks for `webgl2` and falls back to `webgl`, and a
   * canvas answers `null` for the kind it was not created with.
   */
  /** The context the client itself draws with, which is the one that matters: a
   * texture uploaded into some other context is a texture nobody samples. */
  function clientContext() {
    var bridge = window.forgejsClient || {};
    if (typeof bridge.lookup !== 'function') return null;
    var ctx = null;
    try { ctx = bridge.lookup('nlei_PlatformOpenGL_ctx'); } catch (e) { ctx = null; }
    return (ctx && typeof ctx.bindTexture === 'function') ? ctx : null;
  }

  /**
   * Read the uploaded texture back, once.
   *
   * "It uploaded" and "it has pixels in it" are different claims, and a texture
   * that is all zeroes draws nothing at all — which looks exactly like a mod that
   * never ran. Attaching it to a framebuffer and reading 32x32 pixels is the only
   * way to know from inside the page which of those happened.
   */
  function verifyUpload(gl, texture) {
    var out = { ok: false };
    try {
      var fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      var status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status === gl.FRAMEBUFFER_COMPLETE) {
        var w = 32;
        var h = 32;
        var px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        var visible = 0;
        for (var i = 3; i < px.length; i += 4) if (px[i] > 0) visible++;
        out = { ok: true, visible: visible, sampled: w * h };
      } else {
        out = { ok: false, status: status };
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
    } catch (error) {
      out = { ok: false, error: String(error && error.message || error) };
    }
    return out;
  }

  function gameContext() {
    var doc = window.document;
    if (!doc || !doc.getElementsByTagName) return null;
    var canvases = doc.getElementsByTagName('canvas') || [];
    for (var i = 0; i < canvases.length; i++) {
      var gl = null;
      try { gl = canvases[i].getContext('webgl2') || canvases[i].getContext('webgl'); } catch (e) { gl = null; }
      if (gl) return gl;
    }
    return null;
  }

  // Custom Sky receives only bytes from the exact mounted handles captured by
  // Minecraft's resource manager; no display-name lookups or storage scans.
  function watchMountedSky(bridge, packsModule, skyModule, skyPacks, textureModule) {
    var observed = null;
    function scan() {
      var snapshot = bridge.ctmMountedPacks();
      if (!snapshot || snapshot === observed) return;
      observed = snapshot;
      skyPacks.userPacks = [];
      var oldTextures = run.skyTextures;
      run.skyTextures = null;
      if (oldTextures && bridge.skyReleaseTextures) {
        var handles = [];
        oldTextures.entries().forEach(function (entry) { if (entry.handle) handles.push(entry.handle); });
        bridge.skyReleaseTextures(handles);
      }
      run.sky.refresh();
      var loaded = [], problems = [];
      run.packSource = { source: 'running resource manager: mounted folder handles',
        folders: Array.from(snapshot, function (item) { return item.name; }), state: 'reading', problems: problems };
      var report = run.packSource;
      snapshot.reduce(function (chain, item) {
        return chain.then(function () {
          if (snapshot !== observed || snapshot !== bridge.ctmMountedPacks()) return;
          return bridge.skyReadMountedPack(item, function (files) {
            var paths = [];
            files.forEach(function (bytes, path) {
              var match = /^assets\/minecraft\/((?:mcpatcher|optifine)\/sky\/)(.+\/sky\d+)\.properties$/i.exec(path);
              if (!match) return;
              var source = skyModule.parseProperties(new TextDecoder().decode(bytes)).source;
              var location = source === undefined ? 'minecraft:' + match[1] + match[2] + '.png'
                : skyModule.resolveSource(source, match[2] + '.properties', match[1]);
              if (location) paths.push('assets/' + location.replace(':', '/'));
            });
            return paths;
          }).then(function (files) {
            var pack = packsModule.openPack({ name: item.name, files: files });
            pack.fromGame = true;
            loaded.push(pack);
          }, function (error) { problems.push(item.name + ': ' + error.message); });
        });
      }, Promise.resolve()).then(function () {
        if (snapshot !== observed || snapshot !== bridge.ctmMountedPacks()) return;
        skyPacks.userPacks = loaded;
        var cache = textureModule.createTextureCache({
          upload: function (shown) {
            var bytes = skyPacks.getResource(shown, 'assets');
            if (!bytes) return null;
            return uploadAssetBytes(bytes, shown, function () { return run.skyTextures === cache; });
          }, note: note
        });
        run.skyTextures = cache;
        report.state = 'finished';
        run.sky.refresh();
        noteDetail('sky', run.sky.summary());
      }).catch(function (error) { report.state = 'failed'; problems.push(String(error)); });
    }
    scan();
    setInterval(scan, 1500);
  }

  function assetIn(files, shown) {
    var text = String(shown);
    var colon = text.indexOf(':');
    var domain = colon < 0 ? 'minecraft' : text.slice(0, colon);
    var path = colon < 0 ? text : text.slice(colon + 1);
    var entry = 'assets/' + domain + '/' + path;
    if (run.packs && typeof run.packs.getResource === 'function') {
      try {
        var fromPack = run.packs.getResource(domain + ':' + path, 'assets');
        if (fromPack) return fromPack;
      } catch (e) { /* a pack that will not answer is not a texture */ }
    }
    if (!files || !files.has) return null;
    return files.has(entry) ? files.get(entry) : null;
  }

  /**
   * An image no larger than this GPU will take, scaled down if it has to be.
   *
   * A custom sky is usually six 2048px faces — 6144x4096 — and `MAX_TEXTURE_SIZE`
   * is 4096 on a lot of hardware and 2048 on older phones. `texImage2D` with a
   * bigger picture is a GL error and the texture keeps whatever it had, which
   * samples white: the sky looks blank while every layer reports it drew. So the
   * picture is scaled to fit, and the report says it happened rather than leaving
   * the difference between "the pack is wrong" and "this GPU is smaller" unexplained.
   */
  function fitImage(image, gl) {
    var limit = 0;
    try { limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) | 0; } catch (e) { limit = 0; }
    var width = image && image.width | 0;
    var height = image && image.height | 0;
    if (!limit || !width || !height || (width <= limit && height <= limit)) {
      return { image: image, scaled: null, limit: limit };
    }
    var sky = window.ForgeJS.require('tools/forgejs/forge/customsky.js');
    var size = sky.fitTextureSize(width, height, limit);
    var canvas = window.document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    var context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!context) return { image: image, scaled: null, limit: limit };
    try {
      context.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in context) context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, size.width, size.height);
    } catch (e) {
      return { image: image, scaled: null, limit: limit };
    }
    return {
      image: canvas,
      scaled: { from: size.from, to: size.width + 'x' + size.height, limit: limit },
      limit: limit
    };
  }

  /** a PNG from the jar, decoded by the browser that is already running */
  function decodeImage(bytes) {
    var copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    var blob = new window.Blob([copy], { type: 'image/png' });
    if (typeof window.createImageBitmap === 'function') {
      return Promise.resolve(window.createImageBitmap(blob));
    }
    return new Promise(function (resolve, reject) {
      var url = window.URL.createObjectURL(blob);
      var image = new window.Image();
      image.onload = function () { window.URL.revokeObjectURL(url); resolve(image); };
      image.onerror = function () {
        window.URL.revokeObjectURL(url);
        var error = new Error('the browser could not decode the image');
        error.missingAsset = true;
        reject(error);
      };
      image.src = url;
    });
  }

  /**
   * The client's own WebGLTexture for the handle its texture map gave out.
   *
   * `GlStateManager.generateTexture` answers a java-side handle; the GL object it
   * stands for lives in `EaglercraftGPU.mapTexturesGL`, and that object's `$ptr0`
   * is the WebGLTexture. Going through it means the upload lands on the texture
   * the client will bind, with no question about what GL happens to have bound.
   */
  function clientTexture(handle) {
    var bridge = window.forgejsClient || {};
    if (typeof bridge.lookup !== 'function') return null;
    var get = bridge.lookup('nlei_GLObjectMap_get');
    var map = bridge.lookup('nleo_EaglercraftGPU_mapTexturesGL');
    if (typeof get !== 'function' || !map) return null;
    var object = null;
    try { object = get(map, handle); } catch (error) { return null; }
    return (object && object.$ptr0) ? object.$ptr0 : null;
  }

  /**
   * Upload a jar asset as a texture the *client* owns.
   *
   * The handle has to come from the client (`GlStateManager.generateTexture`), because
   * `GlStateManager.bindTexture(int)` translates handles through the client's own
   * texture map: a texture this page created on its own would be a number the client
   * has never heard of. Uploading the pixels is then a plain WebGL call on that same
   * object — no client code reads anything, so nothing can suspend.
   */
  function uploadAsset(files, shown) {
    return uploadAssetBytes(assetIn(files, shown), shown);
  }
  function uploadAssetBytes(bytes, shown, stillCurrent) {
    if (!bytes) return null;                       /* not our asset: reported as a miss */
    var gl = clientContext() || gameContext();
    if (!gl) {
      var noGl = new Error('the page found no WebGL context to upload into');
      noGl.missingAsset = false;
      throw noGl;
    }
    var bridge = window.forgejsClient || {};
    var generate = bridge.lookup ? bridge.lookup('nleo_GlStateManager_generateTexture') : null;
    var bind = bridge.lookup ? bridge.lookup('nleo_GlStateManager_bindTexture') : null;
    if (typeof generate !== 'function' || typeof bind !== 'function') {
      throw new Error('the client does not answer generateTexture/bindTexture');
    }
    return decodeImage(bytes).then(function (image) {
      if (stillCurrent && !stillCurrent()) throw new Error('mounted sky pack changed');
      var handle = generate();
      if (!handle) throw new Error('the client refused to generate a texture');
      bind(handle);
      /* The client's own texture object, out of its own object map — and only that
       * one. Asking the GL context what is bound and uploading there was worse than
       * useless: when the answer is anything but this handle (a bind that has not
       * flushed, an older texture, none at all) the asset's pixels land inside
       * *another* texture the client is drawing with, and the picture it was meant
       * for appears somewhere else entirely. A handle the client's own map does not
       * contain is a miss to report, not a texture to guess at. */
      var texture = clientTexture(handle);
      if (!texture && run.gl && typeof run.gl.boundTexture === 'function'
          && run.gl.boundTexture() === handle) {
        /* the client's map could not answer, but the client's own texture state says
         * *this* handle is what it just bound — so the object at the binding is this
         * texture, and only then is asking GL for it safe. When the cache says
         * something else, the answer is a miss, not another texture's pixels. */
        texture = gl.getParameter(gl.TEXTURE_BINDING_2D);
      }
      if (!texture) {
        throw new Error('the client generated texture ' + handle
          + ' but neither its map nor its bound texture has one (bound: '
          + (run.gl && typeof run.gl.boundTexture === 'function' ? run.gl.boundTexture() : '?') + ')');
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      /* the client's cache is what every later `bindTexture` compares against, so a
       * cache that says something else while the GPU holds this one is how the next
       * bind gets skipped and the wrong picture stays on screen */
      if (run.gl && typeof run.gl.boundTexture === 'function') {
        var cached = run.gl.boundTexture();
        if (cached !== handle) {
          run.bindingCheck = run.bindingCheck || { misses: 0, last: null };
          run.bindingCheck.misses += 1;
          run.bindingCheck.last = { wanted: handle, cached: cached, asset: shown };
        }
      }
      var fitted = fitImage(image, gl);
      image = fitted.image;
      /* The picture's first row is the format's `v = 0` — the six cells are read
       * top row first — so an upload that flips it puts the whole sky, and whatever
       * the artist drew standing in it, upside down. The client may have left the
       * flip on for its own textures; it is turned off for this upload and put back
       * exactly as it was, because changing it for good would flip every texture the
       * client uploads afterwards. */
      var flipped = null;
      try { flipped = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL); } catch (e) { flipped = null; }
      try { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); } catch (e) { /* no such pname */ }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (flipped !== null) {
        try { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipped); } catch (e) { /* put back failed */ }
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      var error = gl.getError ? gl.getError() : 0;
      var check = verifyUpload(gl, texture);
      run.textureCheck = shown + ': ' + (check.ok
        ? check.visible + ' of ' + check.sampled + ' sampled pixels have alpha'
        : 'could not be read back (' + (check.status || check.error) + ')')
        + (error ? ', GL error ' + error : '')
        + (fitted.scaled
          ? ' (scaled ' + fitted.scaled.from + ' to ' + fitted.scaled.to
            + ', because this GPU stops at ' + fitted.scaled.limit + ')'
          : '');
      /* The Texture row shows the *last* upload, and a mod's own texture usually
       * comes later — so the one picture the sky depends on was being verified and
       * then thrown away. A sky layer's picture is kept, and shown on the sky row. */
      try {
        var skyModule = window.ForgeJS.require('tools/forgejs/forge/customsky.js');
        if (skyModule.isSkyPicture(shown)) run.skyTextureCheck = run.textureCheck;
      } catch (e) { /* no sky reader: nothing to keep */ }
      note('texture', run.textureCheck);
      return handle;
    });
  }

  /**
   * The bisect bundle this launch is running (see the epilogue).
   *
   * The epilogue runs inside the client's own script and normally has the last word,
   * but the page can be asked first: so the group is read here from the same key when
   * the epilogue has not spoken yet, and the key is never advanced from here — only
   * the epilogue advances it, once, so the two can never disagree about which bundle
   * a launch is. An absent key is every bundle, which is a normal launch.
   */
  function pageGroupName() {
    if (window.__forgejsGroup) return window.__forgejsGroup;
    var groups = ['none', 'page', 'menu', 'screen', 'ctm', 'all'];
    try {
      var raw = window.localStorage && window.localStorage.getItem('potato.forgejs.bisect');
      if (raw !== null && raw !== undefined && raw !== '') {
        var at = parseInt(raw, 10);
        if (!isNaN(at) && at >= 0 && at < groups.length) return groups[at];
      }
    } catch (e) { /* no storage: a normal launch */ }
    return 'all';
  }

  function begin(jarBytes, srg) {
    /* an array: every jar the launch handed over, merged into one file map the way a
     * classpath merges them */
    var jarList = Array.isArray(jarBytes) ? jarBytes : [jarBytes];
    var runtimeModule = window.ForgeJS.require('tools/forgejs/forge/runtime.js');
    var bindModule = window.ForgeJS.require('tools/forgejs/jvm/bind.js');
    var fileModule = window.ForgeJS.require('tools/forgejs/forge/file.js');

    note('unzip');
    return Promise.all(jarList.map(function (bytes) { return unzip(bytes); })).then(function (maps) {
      /* merged in order, so the first jar wins a path two of them ship (the same
       * rule a classpath uses) */
      var files = new Map();
      /* which jar each entry came from: the classpath is one file map, but the Mods
       * panel speaks per mod, so the mixin report below is also totalled per jar
       * instead of one mod's numbers being read as another's */
      var owners = new Map(), archiveOwners = new Map();
      maps.forEach(function (one, index) {
        var from = (run.jars && run.jars[index] && run.jars[index].name) || ('jar ' + (index + 1));
        one.forEach(function (value, key) {
          if (files.has(key)) return;
          files.set(key, value);
          owners.set(key, from);
          if (key.endsWith('.class')) archiveOwners.set(key, one);
        });
      });
      var browserLaunch = window.ForgeJS.require('tools/forgejs/forge/browser-launch.js');
      // Libraries are classpath inputs, not discovered mods. The compiler's
      // startup bootstrap supplies verified, unpacked class entries here.
      var classBackend = window.forgejsClient && window.forgejsClient.coremodClassDefinitions;
      if (classBackend && classBackend.libraries) {
        classBackend.libraries.forEach(function (bytes, entry) {
          if (entry.endsWith('.class') && !files.has(entry)) files.set(entry, bytes);
        });
      }
      function prepareLaunch(jar, side) {
        try {
          var prepared = browserLaunch.prepareLaunch(jar, maps.map(function (files, index) {
            return { files: files, name: ((run.jars || [])[index] || {}).name || ('jar ' + (index + 1)) };
          }), { side: side, backend: classBackend });
          run.discoveredMods = prepared.mods;
          if (prepared.diagnostics.length) {
            run.launchDiagnostic = prepared.diagnostics;
            note('launch', prepared.diagnostics.join('\n'));
          }
          if (prepared.plugins.length) run.coremods = { plugins: prepared.plugins.map(function (entry) { return entry.plugin; }),
            installed: true, status: 'installed', transformers: prepared.transformers };
        } catch (error) {
          if (error.coremods) run.coremods = error.coremods;
          if (typeof error.printStackTrace === 'function') {
            var lines = [];
            error.printStackTrace({ println: function (line) { lines.push(line); } });
            run.launchDiagnostic = lines;
            note('launch', lines.join('\n'));
          }
          throw error;
        }
      }
      run.fileOwners = owners;
      if (serverSide) {
        var bridge = window.forgejsClient;
        var server = runtimeModule.createRuntime({ srg: srg, side: 'SERVER',
          forgeLightPipelineEnabled: cfg.forgeLightPipelineEnabled !== false,
          systemProperties: startupProperties(),
          sendToPlayer: bridge.queuePlayerPayload, broadcastPayload: bridge.queueBroadcastPayload,
          sendOpenGui: bridge.sendOpenGui });
        var serverJar = new bindModule.JarModule({ files: files, runtime: server });
        server.useJar(serverJar, { deferDiscovery: true });
        mountClient(server);
        prepareLaunch(serverJar, 'SERVER');
        server.useJar(serverJar);
        runPhases(server, serverJar, fileModule);
        bridge.useSingleplayerRuntime(server);
        return run;
      }

      var perJar = maps.map(function (one) { return one.size; });
      note('unzip', files.size + ' entries' + (maps.length > 1 ? ' from ' + maps.length + ' jars (' + perJar.join('+') + ')' : ''));
      /* the jars this launch loaded, so a texture the client lacks can still be
       * uploaded from the mod's own assets */
      run.files = files;
      var textureModule = window.ForgeJS.require('tools/forgejs/forge/textures.js');
      var textures = textureModule.createTextureCache({
        upload: function (shown) { return uploadAsset(files, shown); },
        note: note
      });
      run.textures = textures;
      /* ---------- connected textures ----------
       *
       * The format, the mask and the re-bake are forge/ctm.js's, and they are tested against the
       * format rather than against this client. What this does is the part only the page can do:
       * ask the packs which ctm rules exist, work out which pictures those rules name, and answer
       * the renderer's question about a face.
       *
       * The pictures are under mcpatcher/ctm, outside textures/, so nothing stitches them. They
       * are not read here at all — they are *named* to the client, which reads them out of the
       * same pack through its own resource manager the next time it builds its atlas. Naming them
       * is enough because the client's atlas loader walks the sprites it was told about, not a
       * folder; all it needs is the name.
       */
      function installCtm() {
        var ctmModule = null;
        try { ctmModule = window.ForgeJS.require('tools/forgejs/forge/ctm.js'); } catch (e) { ctmModule = null; }
        var bridge = window.forgejsClient || null;
        if (!ctmModule || !bridge || typeof bridge.ctmFeed !== 'function') {
          note('ctm', 'no connected-texture seam in this build');
          return;
        }
        var ctm = ctmModule.createCtm({ note: note });
        var state = run.ctm = {
          enabled: window.__potatoCtm !== false,
          rules: 0, pictures: 0, held: 0, status: 'reading the packs',
          atlas: 'idle', inAtlas: 0, quads: 0, error: null, summary: null
        };

        function packReport() {
          if (!appliedSnapshot) return 'waiting for the running resource manager';
          return 'running resource manager: ' + (appliedSnapshot.map(function (item) { return item.name; }).join(', ') || 'no mounted folder packs');
        }

        /** the rule files one pack carries, in the two folder layouts the format allows */
        function filesOf(pack) {
          var out = [];
          var names = [];
          try { names = pack.listResources('assets') || []; } catch (e) { names = []; }
          names.forEach(function (name) {
            if (!/\.properties$/i.test(name)) return;
            if (!/(mcpatcher|optifine)\/ctm\//i.test(name)) return;
            out.push({ path: name, pack: pack });
          });
          return out;
        }

        var appliedSnapshot = null;
        var ctmPackScan = null;
        var appliedPacks = [];
        var appliedRead = { state: 'waiting for the resource manager', packs: [] };
        function refreshAppliedPacks() {
          var snapshot = typeof bridge.ctmMountedPacks === 'function' && bridge.ctmMountedPacks();
          if (!snapshot || snapshot === appliedSnapshot) return;
          ctm = ctmModule.createCtm({ note: note });
          bridge.ctmFeed([], null);
          appliedSnapshot = snapshot;
          appliedPacks = [];
          var progress = appliedRead = { state: 'reading mounted files', packs: [] };
          var loaded = [];
          snapshot.reduce(function (chain, item) {
            return chain.then(function () {
              if (appliedSnapshot !== snapshot || snapshot !== bridge.ctmMountedPacks()) return;
              return bridge.ctmReadMountedPack(item, function (files) {
                var rules = [];
                files.forEach(function (bytes, path) {
                  rules.push(ctmModule.compileRule(path, new TextDecoder().decode(bytes)));
                });
                return ctmModule.atlasNames(rules).map(ctmModule.atlasPath);
              }).then(function (files) {
                progress.packs.push({ pack: item.name, files: files.size, discovery: item.readStats });
                loaded.push(window.ForgeJS.require('tools/forgejs/forge/packs.js').openPack({ name: item.name, files: files }));
              }, function (error) {
                progress.packs.push({ pack: item.name, discovery: item.readStats, error: String(error && error.message || error) });
              });
            });
          }, Promise.resolve()).then(function () {
            if (appliedSnapshot !== snapshot || snapshot !== bridge.ctmMountedPacks()) return;
            appliedPacks = loaded;
            progress.state = 'finished';
            if (state.enabled) scan();
          }).catch(function (error) {
            if (appliedSnapshot === snapshot) {
              progress.state = 'failed';
              state.error = String(error && error.message || error);
            }
          });
        }

        function ruleFiles() {
          var out = [];
          var rows = [];
          appliedPacks.forEach(function (pack) {
            var files = filesOf(pack);
            rows.push({ pack: ctmPackName(pack), user: true, mounted: true, eligible: true, ruleFiles: files.length });
            out = out.concat(files);
          });
          ctmPackScan = { source: 'running resource manager: mounted folder handles', openedPacks: rows };
          return out;
        }

        /* an entry name (`assets/minecraft/...`) is not a resource location (`minecraft:...`):
         * the pack API takes the second, the zip lists the first */
        function locationOf(path) {
          var m = /^assets\/([^/]+)\/(.+)$/.exec(String(path));
          return m ? (m[1] + ':' + m[2]) : String(path);
        }

        /** the bytes of one entry, by whichever of the pack's two readers has it */
        function bytesOf(pack, path) {
          var bytes = null;
          try {
            if (pack && typeof pack.getInputStream === 'function') bytes = pack.getInputStream(path);
          } catch (e) { bytes = null; }
          if (!bytes) {
            try { bytes = pack.getResource(locationOf(path), 'assets'); } catch (e) { bytes = null; }
          }
          return bytes && bytes.length ? bytes : null;
        }

        function readText(entry) {
          var bytes = bytesOf(entry.pack, entry.path);
          if (!bytes) return null;
          try {
            if (typeof bytes === 'string') return bytes;
            return new TextDecoder('utf-8', { ignoreBOM: false }).decode(bytes);
          } catch (e) { return null; }
        }

        /* the pack path -> the name the client's atlas is keyed by; the format owns that rule */
        function spriteName(path) { return ctmModule.atlasName(path); }

        function report() {
          var summary = null;
          try { summary = bridge.ctmSummary(); } catch (e) { summary = null; }
          if (summary) {
            state.summary = summary;
            state.atlas = summary.atlas;
            state.inAtlas = summary.inAtlas;
            state.quads = summary.quads;
            if (summary.error) state.error = summary.error;
          }
          return summary;
        }

        /**
         * Wait for the client to build the atlas it was asked for. It is not instant — a rebuild
         * reads every texture in every pack — so the answer is asked for until it arrives rather
         * than assumed on the next tick.
         */
        function watch(tries) {
          var summary = report();
          /* Not in a game yet: either there is no world, or the client is still putting
           * this one up (the download-terrain screen is a screen). Either way the atlas
           * build waits -- asking for a texture reload in the middle of a join is what
           * freezes the join on that screen. */
          if (summary && summary.inGame === false) {
            state.status = summary.world
              ? 'the client is still joining this world (' + (summary.joining || summary.screen || 'a screen')
                + '); the atlas follows'
              : 'waiting for a world — the atlas is built when it loads';
            setTimeout(function () { watch(tries); }, 1000);
            return;
          }
          /* The pictures this page writes into the client's atlas are the path that needs
           * no rebuild at all, and they land a few texels per frame -- so the report is
           * about the write, not about a build that is being waited for. */
          var pixels = summary ? summary.pixelPlan : null;
          /* One sentence from the seam, printed as it is: which gate is closed, if any.
           * A pass that silently does nothing is what this feature kept answering with,
           * and the panel is where the answer has to be. */
          if (summary && summary.pixelState && summary.pixels === 0) {
            state.status = 'the pictures: ' + summary.pixelState;
            note('ctm', state.rules + ' rule(s), ' + summary.named + ' picture(s) named, '
              + summary.held + ' held; ' + summary.pixelState
              + ' (frame hook: ' + (summary.frameHook || 'not installed') + ', '
              + summary.frames + ' frame(s) seen)');
            var terminal = /^off /.test(summary.pixelState) || /^no pictures/.test(summary.pixelState);
            if (!terminal && tries < 120) setTimeout(function () { watch(tries + 1); }, 1000);
            return;
          }
          if (summary && summary.pixels > 0) {
            state.status = 'in the atlas: ' + summary.pixels + ' picture(s) written as pixels, no rebuild'
              + (summary.pixelQuads
                ? ', ' + summary.pixelQuads + ' face(s) connected'
                : ', no face connected yet')
              + ' · ' + summary.asked + ' block(s) asked the seam, '
              + summary.wantTotal + ' face(s) wanted a picture (' + summary.wanted + ' different ones)';
            note('ctm', state.rules + ' rule(s), ' + summary.pixels + '/' + summary.named
              + ' picture(s) written into the atlas at ' + (summary.pixelPlan ? summary.pixelPlan.width : '?')
              + ' texels a side, ' + summary.pixelQuads + ' quad(s) re-pointed, 0 rebuilds');
            return;
          }
          if (pixels && !pixels.done) {
            state.status = 'writing the pictures into the atlas ('
              + pixels.written + ' of ' + pixels.planned + ')';
            setTimeout(function () { watch(tries); }, 400);
            return;
          }
          if (pixels && pixels.done && pixels.why) {
            /* the honest answer for a pass that could not write: no texel is known to be
             * free, or the atlas had no room, or the pictures did not decode */
            state.status = 'the pictures could not go into the atlas: ' + pixels.why;
            note('ctm', state.status);
            return;
          }
          if (summary && summary.atlas === 'live') {
            state.status = 'in the atlas: ' + summary.inAtlas + ' of ' + summary.named + ' pictures';
            note('ctm', state.rules + ' rule(s), ' + summary.inAtlas + '/' + summary.named
              + ' picture(s) in the atlas, ' + summary.quads + ' quad(s) re-pointed');
            return;
          }
          if (summary && summary.atlas === 'missing') {
            state.status = 'the client has none of those names in its atlas; the pixels are the other way in'
              + (summary.pixelState ? ' — ' + summary.pixelState : '');
            note('ctm', state.status);
            return;
          }
          /* A rebuild is asked for and queued, but the client is still joining: the seam
           * runs it once the world has settled, and waiting for that is the client's time,
           * not a missing atlas. Counting tries here gave up after sixteen seconds and
           * called a slow join a failure. */
          if (summary && summary.reloadAsked === true) {
            state.status = 'the atlas rebuild is queued; it runs once the join has settled';
            setTimeout(function () { watch(tries); }, 1000);
            return;
          }
          /* A texture reload asked for from here is what freezes this client, so it is not
           * asked for: the pictures are in hand and are written into the atlas the game is
           * already using. The write waits for the world to settle, so this keeps looking
           * rather than reporting a wait that has an end. */
          if (summary && summary.reloadDeferred > 0 && summary.rebuildAllowed !== true) {
            state.status = 'the pictures are ready (' + summary.held + ' of ' + summary.named
              + '); they are written into the atlas once the world has settled, with no rebuild';
            if (tries < 120) setTimeout(function () { watch(tries + 1); }, 1000);
            return;
          }
          if (tries > 40) {
            state.status = 'the atlas did not rebuild';
            return;
          }
          state.status = 'waiting for the atlas';
          setTimeout(function () { watch(tries + 1); }, 400);
        }

        function ctmPackName(pack) {
          return pack && (pack.folder || pack.name || pack.modid) || null;
        }
        var ruleInventory = [];
        var ruleTrace = new WeakMap();
        var pictureInventory = [];

        function scan() {
          refreshAppliedPacks();
          var files = ruleFiles();
          // Replace, rather than append to, the active rules when the game changes packs.
          ctm = ctmModule.createCtm({ note: note });
          ruleTrace = new WeakMap();
          selection = Object.create(null);
          examples = Object.create(null);
          pictureInventory = [];
          state.pictures = state.held = 0;
          state.sources = files.length;
          state.files = files.length;
          state.signature = signature(files);
          state.where = packReport();
          ruleInventory = files.map(function (entry) {
            var text = readText(entry);
            var rule = text && ctm.add(entry.path, text);
            if (rule) ruleTrace.set(rule, { pack: ctmPackName(entry.pack), counts: Object.create(null) });
            return { pack: ctmPackName(entry.pack), file: entry.path,
              status: rule ? 'indexed' : text ? 'not indexed (duplicate path or unrecognized)' : 'empty or unreadable' };
          });
          state.rules = ctm.rules().length;
          if (!state.rules) {
            bridge.ctmFeed([], null);
            state.status = whyNothing(files.length);
            note('ctm', state.status);
            return 0;
          }
          return prepare(files);
        }

        /**
         * Why nothing was read, in the words of the step that came back empty.
         *
         * Three different answers, and only one of them is about the packs: the client's
         * pack list may not have been read yet (a zip is inflated per pack, so the list
         * fills in after the launch), it may be empty, or it may carry every pack and no
         * rule file in any of them.
         */
        function whyNothing(seen) {
          if (seen) return seen + ' CTM rule file(s) found but none indexed';
          if (appliedRead.state !== 'finished') return 'CTM: ' + appliedRead.state;
          var opened = ctmPackScan.openedPacks.filter(function (row) { return row.user && row.eligible; });
          if (!opened.length) return 'no mounted folder packs could be read for CTM';
          return 'no CTM rule files in the mounted packs: '
            + opened.map(function (row) { return row.pack; }).join(', ');
        }

        /** the pictures the rules name, read out of the pack that named them */
        function prepare(files) {
          /* every picture the rules name, by the name the client knows it by */
          var names = ctmModule.atlasNames(ctm.rules());
          state.pictures = names.length;
          if (!names.length) {
            bridge.ctmFeed([], null);
            state.status = 'the rules name no picture';
            return 0;
          }

          /* the bytes with the names: the client may not have this pack, the page does */
          var held = {};
          pictureInventory = names.map(function (name) {
            var path = ctmModule.atlasPath(name);
            var bytes = null;
            var pack = null;
            for (var i = 0; i < files.length && !bytes; i++) {
              bytes = bytesOf(files[i].pack, path);
              if (bytes) pack = ctmPackName(files[i].pack);
            }
            if (bytes) held[name] = bytes;
            return { name: name, path: path, pack: pack, readable: !!bytes };
          });
          state.held = Object.keys(held).length;

          // Do not reuse tiles from the previous pack set if this set has no bytes.
          if (!state.held) {
            state.status = 'the packs name ' + names.length + ' picture(s) and hold none of them';
            bridge.ctmFeed([], null);
            note('ctm', state.status);
            return 0;
          }
          bridge.ctmFeed(names, held);
          bridge.ctmRequestReload();
          state.status = 'named ' + names.length + ' picture(s)';
          if (state.held < names.length) {
            state.status += ', ' + (names.length - state.held) + ' unreadable in the pack';
          }
          state.status += '; writing them into the atlas, no rebuild asked for';
          /* Name the mounted packs the rules came from, so a report that says
           * "the rules came out of these" can be checked against the sky's line */
          var from = [];
          files.forEach(function (file) {
            var pack = file.pack || {};
            var name = pack.folder || pack.name || pack.modid || null;
            if (name && from.indexOf(name) < 0) from.push(name);
          });
          note('ctm', state.rules + ' rule(s) from ' + files.length + ' file(s) in '
            + (from.length ? from.slice(0, 3).join(', ') + (from.length > 3 ? ' +' + (from.length - 3) + ' more' : '')
              : 'no pack')
            + ', ' + names.length + ' picture(s) named, ' + state.held + ' read out of the pack');
          watch(0);
          return names.length;
        }

        /**
         * The question the renderer asks, once per face: which picture, if any.
         * `same` is the client's neighbour test, handed in rather than reached for.
         */
        var selection = Object.create(null);
        var examples = Object.create(null);
        function record(stage, id, name, meta, texture, face, rule, mask, tile) {
          selection[stage] = (selection[stage] || 0) + 1;
          var trace = rule && ruleTrace.get(rule);
          if (trace) trace.counts[stage] = (trace.counts[stage] || 0) + 1;
          if (!examples[stage]) examples[stage] = {
            id: id, name: name, meta: meta, texture: texture, face: face,
            rule: rule && rule.file, method: rule && rule.method, mask: mask, tile: tile
          };
        }
        window.__potatoCtmMayMatchBlock = function (name, id) {
          return ctm.mayMatchBlock(name, id);
        };
        window.__potatoCtmResolve = function (blockId, texture, face, same, name, meta) {
          if (!state.enabled) {
            record('disabled', blockId, name, meta, texture, face);
            return null;
          }
          /* Answered whatever the atlas holds right now, and deliberately: the caller is the
           * renderer, one face at a time, and its answer is the only list of which pictures
           * this world actually uses. Whether a face can be pointed at one is the seam's
           * business, not this function's -- gating here meant no face ever asked while the
           * atlas was still being filled, which is every face a chunk is meshed from. */
          var rules = ctm.rulesFor(name, meta, texture, blockId);
          if (!rules.length) {
            record('no rule', blockId, name, meta, texture, face);
            return null;
          }
          record('matched face', blockId, name, meta, texture, face, rules[0]);
          for (var i = 0; i < rules.length; i++) {
            var rule = rules[i];
            var trace = ruleTrace.get(rule);
            if (trace) {
              trace.counts.evaluated = (trace.counts.evaluated || 0) + 1;
              if (!trace.example) trace.example = { id: blockId, name: name, meta: meta, texture: texture, face: face };
            }
            if (rule.faces && rule.faces.indexOf(face) < 0) {
              record('face filtered', blockId, name, meta, texture, face, rule);
              continue;
            }
            if (rule.method === 'ctm_compact' || /^overlay/.test(rule.method)) {
              record('unsupported method', blockId, name, meta, texture, face, rule);
              continue;
            }
            var mask = rule.single ? 0 : ctmModule.maskFor(face, same);
            var tile = ctm.tileFor(rule, mask);
            if (!tile) {
              record('rule returned no tile', blockId, name, meta, texture, face, rule, mask);
              continue;
            }
            record('tile chosen', blockId, name, meta, texture, face, rule, mask, tile);
            return { tile: spriteName(tile), mask: mask, rule: rule.file };
          }
          return null;
        };

        run.ctmDiagnostics = function () {
          refreshAppliedPacks();
          report();
          var snapshot = typeof bridge.ctmPictureTrace === 'function' ? bridge.ctmPictureTrace() : null;
          return {
            source: 'Folder packs applied by the running resource manager',
            packSelection: ctmPackScan,
            appliedPackRead: appliedRead,
            status: state.status, error: state.error, packReport: packReport(),
            renderer: state.summary, selection: selection, examples: examples,
            discoveredFiles: ruleInventory,
            rules: ctm.rules().map(function (rule) {
              return { file: rule.file, method: rule.method, properties: rule.properties,
                tiles: rule.tiles, trace: ruleTrace.get(rule) || null };
            }),
            pictures: pictureInventory, pictureActivity: snapshot
          };
        };

        /** one sentence for the Tweaks tab, so the client says what it is doing */
        run.ctmStatus = function () {
          /* asked now rather than remembered: the write pass finishes after the scan, and
           * a panel that showed the numbers from the scan would never say it happened */
          try { refreshAppliedPacks(); report(); } catch (e) { /* the panel still has something to show */ }
          var parts = [];
          parts.push(state.rules + ' rule' + (state.rules === 1 ? '' : 's'));
          parts.push(state.pictures + ' picture' + (state.pictures === 1 ? '' : 's'));
          /* asked now, not remembered: the panel is opened later than the scan, and the
           * packs it is about may have landed in between */
          var where = null;
          try { where = packReport(); } catch (e) { where = null; }
          if (where && where !== state.where) state.where = where;
          if (state.where) parts.push(state.where);
          parts.push(state.status);
          if (state.held) parts.push(state.held + ' file' + (state.held === 1 ? '' : 's') + ' held');
          if (state.quads) parts.push(state.quads + ' quad' + (state.quads === 1 ? '' : 's') + ' connected');
          var now = state.summary;
          if (now && now.pixels) {
            parts.push(now.pixels + ' picture' + (now.pixels === 1 ? '' : 's') + ' written as pixels'
              + (now.pixelQuads ? ', ' + now.pixelQuads + ' quad' + (now.pixelQuads === 1 ? '' : 's') : ''));
          }
          var summary = state.summary;
          parts.push('CTM details: ' + JSON.stringify({
            renderer: summary && summary.trace, selection: selection, examples: examples,
            atlas: summary && summary.pixelPlan, error: summary && summary.error
          }));
          if (summary && summary.registered && summary.atlas === 'live') {
            parts.push(summary.reloads + ' atlas rebuild' + (summary.reloads === 1 ? '' : 's'));
          }
          if (summary && summary.hooked) {
            /* the wrappers, named: a seam that never installed and a seam whose faces never
             * arrive look the same in every count on this line */
            parts.push('seam: ' + String(summary.hooked));
          }
          if (summary && summary.frames === 0 && summary.installed) {
            parts.push('no frame has reached the picture pass');
          }
          if (state.error) parts.push('error: ' + state.error);
          return parts.join(' · ');
        };

        /** what a scan read, so a re-read that finds the same thing is not repeated */
        function signature(files) {
          return JSON.stringify(files.map(function (entry) { return [ctmPackName(entry.pack), entry.path]; }));
        }

        // Check the handle snapshot without recompiling rules every poll.
        run.ctmWatchPacks = function () { if (state.enabled) refreshAppliedPacks(); };
        run.ctmRefresh = function () {
          if (!state.enabled) return;
          refreshAppliedPacks();
          var files = [];
          try { files = ruleFiles(); } catch (e) { files = []; }
          var stamp = signature(files);
          if (state.signature === stamp) return;
          noteDetail('ctm', 'the packs changed (' + files.length + ' rule file(s)), reading again');
          try { scan(); } catch (e) { state.error = String(e && e.message || e); }
        };

        run.ctmScan = function () { return scan(); };
        note('ctm', 'reading connected-texture rules from the packs');
        // Late retries handle a client that reaches its initial reload slowly.
        var ATTEMPTS = [30000, 45000];
        function attempt(index) {
          try { scan(); } catch (e) { state.error = String(e && e.message || e); }
          if (state.rules) return;
          if (index + 1 < ATTEMPTS.length) {
            setTimeout(function () { attempt(index + 1); }, ATTEMPTS[index + 1] - ATTEMPTS[index]);
          }
        }
        setTimeout(function () { attempt(0); }, ATTEMPTS[0]);
      }

      /* Which bundles of the page layer this launch installs.
       *
       * Normally everything. Under the bisect (see the epilogue, potato.forgejs.bisect)
       * one bundle at a time, so a launch that stops on the splash screen can say which
       * part of the page layer it was. */
      var GROUP = pageGroupName();
      function inGroup(name) { return GROUP === 'all' || GROUP === name; }
      var generalOn = inGroup('page');          /* hud, frames, tick, sky, title line */
      var ctmOn = inGroup('ctm');               /* the connected-texture reader */
      if (GROUP !== 'all') note('page', 'bisect: this launch installs "' + GROUP + '"');

      /* Mod resource registration is separate from Sky/CTM's mounted-pack source. */
      var packList = null, startMountedPacks = null;
      run.packs = null;
      try {
        var packsModule = window.ForgeJS.require('tools/forgejs/forge/packs.js');
        var skyModule = window.ForgeJS.require('tools/forgejs/forge/customsky.js');
        packList = new packsModule.ClientResourcePacks();
        maps.forEach(function (one, index) {
          var from = (run.jars && run.jars[index]) || {};
          var modid = String(from.modid || from.name || ('jar' + (index + 1)));
          packList.add(packsModule.openPack({ modid: modid, name: from.name || modid, files: one }));
        });
        run.packs = packList;
        var skyPacks = new packsModule.ClientResourcePacks();
        if (generalOn) run.sky = skyModule.createCustomSky({ packs: skyPacks, note: note });
        /* the client menu's switch is the truth, not the default: a launch that turned
         * custom skies off must not draw one for the frames before anyone opens the menu */
        if (window.__potatoCustomSky === false && run.sky) run.sky.setEnabled(false);
        if (run.sky) note('sky', run.sky.summary());
        startMountedPacks = function readMountedPacksWhenClientIsUp(tries) {
          var bridge = window.forgejsClient;
          /* Up means on its own title screen, or in a world. Not "a screen is on
           * display": the client displays one while it is still loading, and answering
           * that way is how the seam came to register a thousand atlas sprites into the
           * splash screen — the launch stopped exactly there. */
          var up = false;
          try { up = !!(bridge && typeof bridge.onTitleScreen === 'function' && bridge.onTitleScreen()); }
          catch (e) { up = false; }
          if (!up) {
            try {
              var here = clientInstance();
              up = !!(here && here.$world);
            } catch (e2) { up = false; }
          }
          if (!up && (tries | 0) > 0) {
            if ((tries | 0) === 60) note('packs', 'the client is still loading: nothing is read and '
              + 'nothing is installed until it is on its title screen');
            setTimeout(function () { readMountedPacksWhenClientIsUp((tries | 0) - 1); }, 500);
            return;
          }
          if (up && run.sky && bridge && bridge.ctmMountedPacks && bridge.skyReadMountedPack) {
            watchMountedSky(bridge, packsModule, skyModule, skyPacks, textureModule);
          }
          if (up && run.ctm && run.ctm.enabled) {
            var hooked = 'no seam';
            try {
              hooked = (bridge && typeof bridge.ctmInstall === 'function')
                ? String(bridge.ctmInstall()) : 'no ctmInstall';
            } catch (e) { hooked = 'failed: ' + String(e && e.message || e); }
            note('ctm', 'installed after the client was up: ' + hooked);
          } else if (!up) {
            note('ctm', 'not installed: the client never reached its title screen');
          } else {
            note('ctm', 'connected textures are off in the tweaks: nothing installed');
          }
          if (up && run.ctm && run.ctm.enabled && run.ctmRefresh) {
            run.ctmRefresh();
            setInterval(run.ctmWatchPacks, 1500);
          }
        };
      } catch (skyError) {
        run.sky = null;
        note('sky', 'no sky reader: ' + String(skyError && skyError.message || skyError));
      }
      if (ctmOn) {
        try { installCtm(); } catch (ctmError) {
          note('ctm', 'no connected textures: ' + String(ctmError && ctmError.message || ctmError));
        }
      }
      if (startMountedPacks && (generalOn || ctmOn)) startMountedPacks(60);
      /* LWJGL's GL functions, over the client's own GPU state: a mod that reads a
       * texture back (`glGetTexImage`) gets the pixels the client uploaded, because
       * the seam attaches that texture to a framebuffer and reads it. */
      var glSeam = null;
      try {
        var glModule = window.ForgeJS.require('tools/forgejs/forge/gl.js');
        glSeam = glModule.createGl({ bridge: window.forgejsClient || null });
      } catch (glError) {
        glSeam = null;
        note('gl', 'no GL seam: ' + String(glError && glError.message || glError));
      }
      run.gl = glSeam;
      var runtime = runtimeModule.createRuntime({
        srg: srg, loadedMods: [], textures: textures, gl: glSeam,
        onHostedGuiError: function (owner, method, error) {
          run.hostedGuiErrors = run.hostedGuiErrors || {};
          run.hostedGuiErrors[owner + '.' + method] = String(error && error.message || error);
        },
        sendToServer: window.forgejsClient?.sendForgePayloadToServer,
        systemProperties: startupProperties(),
        selectiveResourceReloadEnabled: cfg.selectiveResourceReloadEnabled === true,
        forgeLightPipelineEnabled: cfg.forgeLightPipelineEnabled !== false,
        queryStartupUser: function (text, confirm) {
          if (confirm) return window.confirm(text);
          window.alert(text);
        },
        registerModelReloadListener: function (listener) {
          var bridge = window.forgejsClient;
          return !!(bridge && bridge.addForgeModelLoader && bridge.addForgeModelLoader(listener));
        },
        /* Everything the runtime wants to say lands in the report instead of the
         * console: a texture that is not in the client yet, and a mod's handler that
         * threw and was absorbed, are both things the panel has to be able to show. */
        log: {
          log: function (text) { note('texture', text); },
          warn: function (text) { note('texture', text); },
          error: function (text) { note('texture', text); }
        },
        /* What the mod reads, when what it reads decides whether anything is
         * drawn: the underlay is exhaustion/4 * 81 pixels wide, so an
         * exhaustion of 0 is a strip of nothing — correct, and invisible. */
        onField: function (owner, name, value, found) {
          if (!/FoodStats$/.test(String(owner))) return;
          if (!/exhaustion/i.test(String(name))) return;
          if (run.exhaustionRead) return;
          run.exhaustionRead = {
            field: String(owner) + '.' + String(name),
            value: found ? Number(value) : null,
            found: !!found
          };
        },
        /* What the client answers when the *mod* asks. A renderer that asks
         * "is this player wearing the jacket?" and gets "no" draws nothing, and
         * nothing about that is visible from the outside: the call succeeded, the
         * answer was false. Counted per method so the report can print the answers. */
        onAnswer: function (owner, name, value) {
          var key = String(owner).replace(/^net\.minecraft\.(client\.|entity\.|)/, '') + '.' + String(name);
          var seen = run.answers = run.answers || {};
          var slot = seen[key] = seen[key] || { yes: 0, no: 0, other: 0 };
          if (value === true) slot.yes += 1;
          else if (value === false) slot.no += 1;
          else slot.other += 1;
        },
        /* LWJGL's keyboard, answered by the client's own input state */
        guiOpen: function () { var game = clientInstance(); return !!(game && game.$currentScreen); },
        keyDown: function (key) {
          var b = window.forgejsClient;
          return b && typeof b.keyDown === 'function' ? b.keyDown(key) : null;
        },
        /* `Class.forName`: is this class in the client? Answered from the same class
         * table every other client symbol comes from, so a jar probing for an
         * optional integration gets the truth about *this* build. */
        hasClass: function (name) {
          if (!clientLookup || !clientLookup.javaToJs) return false;
          var js = clientLookup.javaToJs[String(name)];
          if (!js) return false;
          var b = window.forgejsClient;
          return !!(b && typeof b.lookup === 'function' && b.lookup(js));
        }
      });
      var jar = new bindModule.JarModule({ files: files, runtime: runtime });
      runtime.useJar(jar, { deferDiscovery: true });
      window.__forgejsJarModule = jar;
      window.__forgejsRuntime = runtime;
      watchOverlayNumbers(jar, run);
      watchLayerRenders(jar, run);

      var startup = window.forgejsClient && window.forgejsClient.startup;
      function launch(beforeResources) {
        if (startup) run.preInitBeforeInitialAtlas = beforeResources;
        mountClient(runtime, files);
        var bridge = window.forgejsClient;
        if (bridge && bridge.installForgeModels) bridge.installForgeModels(runtime);
        var phases;
        try {
          prepareLaunch(jar, 'CLIENT');
          runtime.useJar(jar);
          if (bridge && bridge.installClientCommands) {
            run.clientCommandHook = bridge.installClientCommands(runtime);
            run.clientCommandCompletionHook = bridge.clientCommandCompletionHook;
          }
          if (bridge && bridge.installForgeRenderContext) run.forgeRenderContext = bridge.installForgeRenderContext(runtime);
          if (bridge && bridge.installForgeFlatLighting) {
            var lightPipelineEnabled = function () {
              return !!runtime.getStatic('net.minecraftforge.common.ForgeModContainer', 'forgeLightPipelineEnabled', 'Z');
            };
            run.forgeFlatLighting = bridge.installForgeFlatLighting(lightPipelineEnabled);
            run.forgeSmoothLightmap = bridge.installForgeSmoothLightmap?.();
            run.forgeLightPipelineEnabled = lightPipelineEnabled();
          }
          phases = runPhases(runtime, jar, fileModule, startup, archiveOwners);
        }
        finally { if (startup) startup.release(); }
        return Promise.resolve(phases).then(function () {
          applyMixins(runtime, jar, srg);
          tickKeybinds(runtime);
          return run;
        });
      }
      return startup ? startup.beforeResources.then(launch) : launch(false);
    }).catch(function (error) {
      var startup = window.forgejsClient && window.forgejsClient.startup;
      if (startup) startup.release();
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

  /* The underlay is a strip whose width the mod computes inside itself:
   * drawExhaustionOverlay(exhaustion, mc, left, top, partial) draws
   * (int)(clamp(exhaustion / maxExhaustion, 0, 1) * 81) pixels wide. A player
   * standing still has exhaustion 0, so the honest width is 0 and the dark bar
   * is correct and invisible. Watching the call says which it is, instead of
   * leaving "0x9 at (323,207)" to look like a decode bug. */
  /**
   * Did the mod's own render layers run?
   *
   * A mod that draws nothing is in one of three states, and from the outside they
   * look identical: its objects were never built, they were built and never called,
   * or they were called and stopped at the first thing they did not like. Every
   * interpreted call into the mod's renderer classes is counted here, and the first
   * failure is kept with the symbol that caused it, so the panel can say which.
   */
  /* ---------- the client's matrix stack ----------
   *
   * A mod's render code pushes a matrix, draws, and pops it. If it stops in the
   * middle — a missing symbol, a null field — the pop never happens, and the
   * client goes on drawing with the mod's leftover transform still on the stack.
   * The visible result is not "the mod's layer is missing": it is the *world*
   * sheared, the player shrunk, everything after that point in the frame
   * transformed by a matrix nobody asked for. One failing layer renderer, called
   * a thousand times a frame, compounds that.
   *
   * So a jar call is bracketed by the stack's depth, and a jar call that throws
   * is followed by popping back to where it started. The stack is the client's
   * own (`GlStateManager`'s pointer into its modelview stack) and the pops are
   * the client's own `popMatrix`, so this restores the state the client had
   * rather than imitating it.
   */
  function matrixDepth() {
    var b = window.forgejsClient;
    if (!b || typeof b.lookup !== 'function') return null;
    try {
      var value = b.lookup('nleo_GlStateManager_modelMatrixStackPointer');
      return typeof value === 'number' && isFinite(value) ? value : null;
    } catch (e) {
      return null;
    }
  }

  /** pop back to `depth`; answers how many were undone (0 when it was already there) */
  function unwindMatrix(depth) {
    if (depth === null || depth === undefined) return 0;
    var b = window.forgejsClient;
    var now = matrixDepth();
    if (now === null || now <= depth) return 0;
    var pop = null;
    try { pop = b.lookup('nleo_GlStateManager_popMatrix'); } catch (e) { pop = null; }
    if (typeof pop !== 'function') return 0;
    var suspending = null;
    try { suspending = b.lookup('$rt_suspending'); } catch (e) { suspending = null; }
    var undone = 0;
    while (now > depth) {
      try { pop(); } catch (e) { break; }
      /* a pop that suspended is a frame the scheduler owns now: leaving the rest
       * of the stack alone is the only safe thing left to do */
      if (typeof suspending === 'function' && suspending()) break;
      undone += 1;
      now -= 1;
    }
    return undone;
  }

  /** the texture bound right now, described — the picture a layer draw would use */
  function layerTextureNow() {
    try {
      var seam = run.gl;
      if (!seam || typeof seam.describeTexture !== 'function') {
        return { id: 0, found: false, why: 'no GL seam' };
      }
      var id = seam.boundTexture();
      if (!id) return { id: 0, found: false, why: 'nothing bound' };
      return seam.describeTexture(id);
    } catch (e) {
      return { id: 0, found: false, why: String((e && e.message) || e) };
    }
  }

  /** the client's own `GlStateManager.bindTexture`, looked up once */
  function clientBindTexture(run) {
    if (run.clientBind !== undefined) return run.clientBind;
    var bind = null;
    try {
      var b = window.forgejsClient;
      bind = b && b.lookup ? b.lookup('nleo_GlStateManager_bindTexture') : null;
    } catch (e) { bind = null; }
    run.clientBind = typeof bind === 'function' ? bind : null;
    return run.clientBind;
  }

  /**
   * Put the texture a layer is meant to draw with back before it draws.
   *
   * A `LayerRenderer` binds nothing: vanilla binds the entity's texture once in
   * `doRender` and every layer runs with it — `shouldCombineTextures` exists because
   * that is the contract. In this client the binding a layer actually sees is
   * whatever was left over, and the report measured it: the skin was read as a
   * 64x64 texture (id 32) and the layers drew with a 1024x512 atlas (id 29), which
   * on screen is the wrong picture stitched over the model and nowhere near an
   * error. So the port restores the contract with the one texture it can name
   * without guessing — the texture the mod itself read to build this geometry,
   * which for a layer renderer is the player's skin — and puts the client's own
   * binding back afterwards so nothing downstream is changed by it.
   */
  function bindForLayerDraw(run) {
    var seam = run.gl;
    if (!seam || typeof seam.boundTexture !== 'function') return null;
    var reads = typeof seam.textureReads === 'function' ? seam.textureReads() : null;
    var wanted = reads && reads.last;
    if (!wanted || !wanted.id) return null;
    /* Only a skin: the format has exactly two sizes for one (64x64 and the older
     * 64x32), so a mod that read something else — an icon atlas, a font sheet — is
     * not mistaken for a layer drawing with a player's skin. */
    var skinSized = wanted.width === 64 && (wanted.height === 64 || wanted.height === 32);
    if (!skinSized) return null;
    var bind = clientBindTexture(run);
    if (!bind) return null;
    var had = seam.boundTexture();
    if (had === wanted.id) return { had: had, bind: bind, changed: false };
    /* what the client had, described *before* the bind: reading it afterwards is how
     * the first version of this line reported the skin it had just bound as the wrong
     * texture the client was using */
    var first = !run.layers.bindFix;
    var before = first ? layerTextureNow() : null;
    try { bind(wanted.id); } catch (e) { return null; }
    if (seam.boundTexture() !== wanted.id) {
      /* the bind is a resumable client function and can return before it lands */
      run.layers.bindMisses = (run.layers.bindMisses || 0) + 1;
      return { had: had, bind: bind, changed: false };
    }
    if (first) {
      run.layers.bindFix = {
        draws: 0, wanted: wanted.id, width: wanted.width, height: wanted.height,
        had: had, hadWidth: before && before.width, hadHeight: before && before.height
      };
    }
    run.layers.bindFix.draws += 1;
    return { had: had, bind: bind, changed: true };
  }

  /** put the client's own binding back after a layer draw */
  function restoreBoundTexture(frame) {
    if (!frame || !frame.changed || !frame.had) return;
    try { frame.bind(frame.had); } catch (e) { /* the client's state is its own */ }
  }

  /** per part: how many cubes it holds, and whether it is visible at all */
  function describeParts(parts) {
    var out = [];
    for (var i = 0; i < parts.length && i < 8; i++) {
      var part = parts[i];
      var fields = part && part.$fields;
      var cubes = fields && typeof fields.get === 'function' ? fields.get('cubes') : null;
      var count = -1;
      if (cubes && cubes.items && typeof cubes.items.length === 'number') count = cubes.items.length;
      else if (cubes && typeof cubes.size === 'function') count = cubes.size();
      var visible = fields && typeof fields.get === 'function' ? fields.get('visible') : null;
      out.push({ cubes: count, visible: !!visible });
    }
    return out;
  }

  function watchLayerRenders(jar, run) {
    /* the record exists from the start for a jar that ships renderers, so "no call
     * yet" is a fact the panel can print rather than an absence it has to explain */
    var ships = false;
    try {
      var entries = jar.classes.entries();
      for (var i = 0; i < entries.length; i++) {
        if (/renderlayers/i.test(String(entries[i]))) { ships = true; break; }
      }
    } catch (e) { ships = false; }
    if (ships) run.layers = run.layers || { calls: {}, errors: [] };
    var invoke = jar.invokeJar;
    jar.invokeJar = function (className, name, desc, args, receiver) {
      var cls = String(className);
      if (!/renderlayers/i.test(cls)) return invoke.call(this, className, name, desc, args, receiver);
      if (!run.layers) run.layers = { calls: {}, errors: [] };
      var key = cls.slice(cls.lastIndexOf('.') + 1) + '.' + name;
      run.layers.calls[key] = (run.layers.calls[key] || 0) + 1;
      /* whether a layer renderer that ran actually submitted geometry: a renderer
       * that runs and submits nothing failed a condition, one that submits and shows
       * nothing is a state problem, and they need different fixes */
      run.layers.inCall = key;
      run.layers.draws = run.layers.draws || {};
      /* The layer renderer draws its geometry with whatever texture the client has
       * bound — it binds nothing itself, exactly like vanilla's layer pipeline,
       * which leaves the entity's skin bound. So "which texture was bound at this
       * exact moment" is the whole answer to "why does the skin show that picture".
       * Asked once, on the first layer draw, because that is the frame that matters
       * and reading a texture costs a framebuffer round trip. */
      if (!run.layerTexture && (name === 'doRenderLayer' || name === 'renderLayers')) {
        run.layerTexture = layerTextureNow();
      }
      /* What the body renderer was handed to draw. Its gates can all pass — the
       * player wears the part, the vanilla model does not hide it, the mod's config
       * enables it — and the frame still come out empty, because the part objects
       * themselves carry no cubes or are marked invisible. That is the difference
       * between "the mod decided not to draw" and "it asked and got nothing", and
       * it is one array read once. */
      if (name === 'renderLayers' && !run.layers.parts && args && args[1] && args[1].length) {
        run.layers.parts = describeParts(args[1]);
      }
      var matrix = matrixDepth();
      var layerFrame = null;
      if (name === 'doRenderLayer' || name === 'renderLayers') layerFrame = bindForLayerDraw(run);
      var drawsBefore = run.drawCapture ? run.drawCapture.draws : null;
      try {
        var answer = invoke.call(this, className, name, desc, args, receiver);
        /* `setupModel` is the mod's own question — "does this player have a skin I
         * can turn into 3D layers" — and its boolean is the difference between a
         * renderer that draws and one that politely declines every frame. The JVM
         * would throw the answer away; here it is the report. */
        if (name === 'setupModel' && typeof answer === 'boolean') {
          run.layers.setup = run.layers.setup || { yes: 0, no: 0 };
          if (answer) run.layers.setup.yes += 1;
          else run.layers.setup.no += 1;
        }
        return answer;
      } catch (error) {
        /* the mod stopped inside a frame: whatever it pushed is still pushed */
        var undone = unwindMatrix(matrix);
        if (undone) run.layers.matrixRepairs = (run.layers.matrixRepairs || 0) + undone;
        if (run.layers.errors.length < 4) {
          run.layers.errors.push({
            call: key,
            why: String((error && error.message) || error)
              + (undone ? ' (stopped mid-matrix: ' + undone + ' pushed transform'
                + (undone === 1 ? '' : 's') + ' popped back)' : '')
          });
        }
        throw error;
      } finally {
        restoreBoundTexture(layerFrame);
        if (drawsBefore !== null && run.drawCapture) {
          var submitted = run.drawCapture.draws - drawsBefore;
          var bucket = run.layers.draws[key] = run.layers.draws[key] || { calls: 0, draws: 0 };
          bucket.calls += 1;
          bucket.draws += submitted;
        }
        run.layers.inCall = null;
      }
    };
  }

  function watchOverlayNumbers(jar, run) {
    var invoke = jar.invokeJar;
    jar.invokeJar = function (className, name, desc, args, receiver) {
      var value = invoke.call(jar, className, name, desc, args, receiver);
      if (name === 'getExhaustion' && typeof value === 'number') {
        run.exhaustion = Math.round(value * 1000) / 1000;
      } else if (name === 'getMaxExhaustion' && typeof value === 'number') {
        run.maxExhaustion = Math.round(value * 1000) / 1000;
      } else if (name === 'drawExhaustionOverlay' && args && args.length >= 4) {
        var level = Number(args[0]) || 0;
        var max = run.maxExhaustion > 0 ? run.maxExhaustion : 4;
        var fraction = Math.min(1, Math.max(0, level / max));
        /* the mod draws it flush with the right edge of the hunger row: the blit's
         * x is the row's right edge minus the width, which is the coordinate that
         * shows up in the trace */
        var width = Math.floor(fraction * 81);
        run.underlay = {
          exhaustion: Math.round(level * 1000) / 1000,
          max: max,
          width: width,
          x: args[2] - width,
          right: args[2],
          y: args[3]
        };
      }
      return value;
    };
  }

  /**
   * Mixin, placed where this build can place it.
   *
   * A mixin does not call the game, it rewrites it — and here the game is
   * JavaScript, so the same request becomes a different act: `@Mixin(RenderPlayer)`
   * is a client class, `@Inject(at=HEAD)` is a wrapper around that class's method,
   * and a mixin field is a property on the client's object. `forge/mixins.js` reads
   * the jar and says what it wants; this is the half that knows the client.
   *
   * Nothing is guessed at. An injection whose target this build does not have, or
   * an injector that rewrites a method rather than adding an edge (`@Redirect`,
   * `@ModifyArg`, `@Overwrite`), is recorded by name — a mixin that is half applied
   * is worse than one that says it could not be.
   */
  /**
   * The one mixin report, split by the jar each mixin came from.
   *
   * A config names its mixin classes, the config is a file, and the file came out of
   * one jar — so attributing a mixin is a lookup, not a guess. A report item keeps
   * the mixin class it belongs to, which is what makes the split exact.
   */
  function perJarMixins(planned, report, mixinModule) {
    var owners = run.fileOwners || null;
    if (!owners) return [];
    var configJar = new Map();
    (planned.configs || []).forEach(function (config) {
      if (owners.has(config.name)) configJar.set(config.name, owners.get(config.name));
    });
    var mixinJar = new Map();
    (planned.mixins || []).forEach(function (mixin) {
      var jarName = configJar.get(mixin.config);
      if (jarName) mixinJar.set(mixin.name, jarName);
    });
    var jars = [];
    (run.jars || []).forEach(function (one) { if (jars.indexOf(one.name) < 0) jars.push(one.name); });
    var out = [];
    jars.forEach(function (jarName) {
      var mine = function (item) { return item && mixinJar.get(item.mixin) === jarName; };
      var subset = {
        applied: (report.applied || []).filter(mine),
        failed: (report.failed || []).filter(mine),
        rewrites: (report.rewrites || []).filter(mine),
        fields: (report.fields || []).filter(mine),
        fieldShadows: (report.fieldShadows || []).filter(mine),
        merged: (report.merged || []).filter(mine),
        shadowMethods: (report.shadowMethods || []).filter(mine),
        shadows: (report.shadows || []).filter(mine),
        missingTargets: (report.missingTargets || []).filter(mine),
        unsupported: (report.unsupported || []).filter(mine),
        handlerErrors: (report.handlerErrors || []).filter(mine)
      };
      var plannedForJar = (planned.mixins || []).filter(function (mixin) {
        return mixinJar.get(mixin.name) === jarName;
      }).length;
      if (!plannedForJar) return;
      out.push({
        jar: jarName,
        mixins: plannedForJar,
        applied: subset.applied.length,
        failed: subset.failed.length,
        unsupported: subset.unsupported.length,
        summary: mixinModule.summary(subset)
      });
    });
    return out;
  }

  function applyMixins(runtime, jar, srg) {
    var mixinModule = window.ForgeJS.require('tools/forgejs/forge/mixins.js');
    var bridge = window.forgejsClient;
    /* the bounded walk is reachable from the bridge too: "does this class have
     * objects already?" is the whole question a constructor injection has to answer
     * here, and it is worth being able to ask it from the console */
    if (bridge && typeof bridge === 'object') bridge.instancesOf = clientInstances;
    var planned;
    try {
      planned = mixinModule.plan(run.files, jar.classes, {
        note: function (text) { note('mixin', text); },
        /* the config's `plugin`: a class in the jar that Mixin starts before it
         * reads the mixin list, so that one jar can carry the mixins of several
         * game versions and answer for the one it is running in. Starting it is the
         * same act as starting any other class in the jar. */
        plugin: function (className) {
          var instance = jar.instanceOf(className);
          return {
            object: instance,
            call: function (object, name, desc, args) {
              return jar.invokeJar(className, name, desc, args, object);
            }
          };
        }
      });
    } catch (error) {
      note('mixin', 'the mixin config could not be read: ' + (error && error.message ? error.message : error));
      run.mixins = { planned: 0, applied: 0, failed: [], unsupported: [], summary: 'unreadable' };
      return run.mixins;
    }
    if (!planned.mixins.length) {
      run.mixins = { planned: 0, applied: 0, failed: [], unsupported: [], summary: 'no mixins in this jar' };
      return run.mixins;
    }

    var methodAliases = window.ForgeJS.require('tools/forgejs/symbols/method-aliases.js');
    var translate = function (name) {
      var alias = methodAliases.get(name);
      if (alias) return alias;
      if (!srg || typeof srg.translate !== 'function') return name;
      return srg.translate(name) || name;
    };

    var seam = {
      note: function (text) { note('mixin', text); },
      /* a handler that throws part-way through a transform must not leave the
       * client's matrix stack deeper than it found it — see matrixDepth above */
      matrixDepth: matrixDepth,
      unwindMatrix: unwindMatrix,
      /* does this build have the class the mixin patches? A variant list for other
       * game versions is not a list of failures, and saying which classes are absent
       * is one line instead of one per injection inside them. */
      target: function (mixin) {
        var name = mixin.targets[0];
        if (!name) return { ok: false, why: 'the mixin names no target class' };
        if (!clientLookup || !clientLookup.javaToJs) return { ok: false, why: 'no client class table' };
        var js = clientLookup.javaToJs[name];
        var ctor = js ? bridge.lookup(js) : null;
        if (!ctor) return { ok: false, why: 'this build has no class ' + name };
        return { ok: true, jsClass: js };
      },
      method: function (injection) {
        if (!clientLookup) return { ok: false, why: 'no client class table, so no mixin can be placed' };
        if (injection.method === '<init>' || injection.method === '<clinit>') {
          return { ok: false, why: 'the target is a constructor, and this port wraps methods' };
        }
        var name = String(injection.method).replace(/\*$/, '');
        if (name === '<init>' || name === '<clinit>') {
          return { ok: false, why: 'the target is a constructor, and this port wraps methods' };
        }
        var found = clientLookup.address(injection.target, translate(name), name, injection.desc);
        if (!found) {
          /* "never had it" and "had it and the build pruned it" are different
           * reports, and only one of them is about this port's reach */
          if (typeof clientLookup.pruned === 'function' && clientLookup.pruned(injection.target, name)) {
            return { ok: false, why: 'the client names ' + injection.target + '.' + name
              + ' but this build pruned it, so there is no function to wrap' };
          }
          return { ok: false, why: 'this build has no ' + injection.target + '.' + name };
        }
        return found;
      },
      /* the constructor bodies a `<init>` injection can wrap, and the wrapper */
      constructors: function (injection) {
        if (!clientLookup || typeof clientLookup.constructors !== 'function') {
          return { ok: false, why: 'no client class table, so no constructor can be found' };
        }
        return clientLookup.constructors(injection.target, {
          wildcard: !!injection.wildcard,
          desc: injection.desc
        });
      },
      /* the objects of this class that were built before the mod was read */
      instances: function (jsClass) {
        return clientInstances(jsClass);
      },
      wrapConstructor: function (jsClass, name, factory) {
        var verdict = bridge.wrap(name, factory);
        return { ok: verdict === 'wrapped', why: verdict };
      },
      wrapAsMethod: function (address, injection, factory) {
        var verdict = address.kind === 'virtual'
          ? bridge.wrapMethod(address.jsClass, address.key, factory)
          : bridge.wrap(address.name, factory);
        return { ok: verdict === 'wrapped', why: verdict };
      },
      field: function (mixin, field) {
        var target = mixin.targets[0];
        var js = clientLookup ? clientLookup.javaToJs[target] : null;
        var ctor = js ? bridge.lookup(js) : null;
        if (!ctor || !ctor.prototype) return { ok: false, why: 'this build has no class ' + target };
        var proto = ctor.prototype;
        if (field.shadow) {
          /* a @Shadow field is the target's own field, which this build spells
           * `$<mcpName>`; the mixin's code says the SRG name */
          var mcp = translate(field.name);
          Object.defineProperty(proto, field.name, {
            configurable: true, enumerable: false,
            get: function () { return ('$' + mcp) in this ? this['$' + mcp] : undefined; },
            set: function (value) { if (('$' + mcp) in this) this['$' + mcp] = value; }
          });
          return { ok: true, mixin: mixin.name, field: field.name, where: js + '.prototype.' + field.name, shadow: true };
        }
        /* a field the mixin *adds*: Mixin merges it into the target object, so it
         * becomes a property there, with the descriptor's default until it is set */
        if (!(field.name in proto)) {
          var zero = /^(I|J|F|D|Z|B|C|S)$/.test(String(field.desc)) ? 0 : null;
          Object.defineProperty(proto, field.name, { configurable: true, enumerable: false, writable: true, value: zero });
        }
        return { ok: true, mixin: mixin.name, field: field.name, where: js + '.prototype.' + field.name };
      },
      mergedMethod: function (mixin, merged) {
        /* `interface X { ... }` plus `@Mixin(Target) implements X`: a call on X with
         * a Target as the receiver has to land on the mixin's own method, and
         * `instanceof X` on a Target has to be true. Both follow from that one
         * declaration, so both are recorded here. */
        var target = mixin.targets[0];
        if (!target) return { ok: false, why: 'the mixin names no target class' };
        (mixin.interfaces || []).forEach(function (iface) {
          jar.aliasMethod(iface, merged.name, merged.desc, mixin.name);
          jar.addMixinInterface(iface, target);
        });
        return { ok: true, mixin: mixin.name, method: merged.name, target: target, interfaces: mixin.interfaces || [] };
      },
      shadowMethod: function (mixin, shadow) {
        /* the mixin only declares it: the body is the target class's */
        jar.aliasMethod(mixin.name, shadow.name, shadow.desc, mixin.targets[0]);
        return { ok: true, mixin: mixin.name, method: shadow.name, target: mixin.targets[0] };
      },
      /* the call a `@Redirect`/`@ModifyArg`/`@ModifyExpressionValue` names: the
       * binding that has to be swapped for the target method to run */
      callSite: function (rewrite) {
        var call = rewrite && rewrite.call;
        if (!call || !call.owner || !call.name) return { ok: false, why: 'the injector names no call' };
        if (!clientLookup) return { ok: false, why: 'no client class table, so no call binding to swap' };
        var found = clientLookup.address(call.owner, translate(call.name), call.name, call.desc);
        if (!found) {
          return { ok: false, why: 'this build has no binding for ' + call.owner + '.' + call.name
            + ', so there is no call to rewrite' };
        }
        return found;
      },
      /* `@ModifyReturnValue`: the method's value, through the handler */
      invokeValue: function (rewrite, target, args, value) {
        return jar.invokeJar(rewrite.mixin, rewrite.handler.name, rewrite.handler.desc,
          [value].concat(Array.prototype.slice.call(args || [])), target);
      },
      /**
       * The call-scoped rewrites: swap the callee, run the target method, put it back.
       *
       * What the handler's answer *means* is the difference between the three:
       *
       *   @Redirect             the handler replaces the call — the callee never runs
       *   @ModifyExpressionValue the call runs, and the handler replaces its value
       *   @ModifyArg            one argument is replaced, and the call runs with it
       *
       * and in every case Mixin hands the handler the call's arguments followed by
       * the enclosing method's, which is what makes a handler able to decide on
       * more than the one number it was given.
       */
      withCall: function (rewrite, site, target, args, run) {
        var bridgeSwap = window.forgejsClient && window.forgejsClient.swap;
        if (typeof bridgeSwap !== 'function') return run();
        var enclosing = Array.prototype.slice.call(args || []);
        var callee = site;
        /* the *original* function, captured before the swap: `address.call` looks the
         * binding up again when it runs, which would now find the replacement */
        var originalCall = function (self, passed) {
          return callee.kind === 'static'
            ? callee.fn.apply(null, [self].concat(passed))
            : callee.fn.apply(self, passed);
        };
        var replacement = function () {
          var callArgs = Array.prototype.slice.call(arguments);
          var self = callee.kind === 'static' ? callArgs[0] : this;
          var passed = callee.kind === 'static' ? callArgs.slice(1) : callArgs;
          var invoke = function (given) {
            return jar.invokeJar(rewrite.mixin, rewrite.handler.name, rewrite.handler.desc,
              given.concat(enclosing), target);
          };
          if (rewrite.form === 'redirect') return invoke(passed);
          if (rewrite.form === 'expression') return invoke([originalCall(self, passed)]);
          /* modifyArg: the handler is handed the one argument it changes */
          var swapped = passed.slice();
          swapped[rewrite.index | 0] = invoke([passed[rewrite.index | 0]]);
          return originalCall(self, swapped);
        };
        var restore = bridgeSwap(site, replacement);
        try {
          return run();
        } finally {
          if (typeof restore === 'function') restore();
        }
      },
      /* the client's "a function is resuming" mark, cleared while a handler runs:
       * a handler that calls client methods during a resume pops another call's
       * state and TeaVM answers "Invalid recorded state" (see the epilogue) */
      withoutFrameBudget: function (fn) {
        var clientBridge = window.forgejsClient;
        if (clientBridge && typeof clientBridge.withoutFrameBudget === 'function') {
          return clientBridge.withoutFrameBudget(fn);
        }
        return fn();
      },
      invoke: function (injection, target, args, info) {
        /* the handler's own signature is `(the method's arguments..., CallbackInfo)`,
         * and what arrives here is whatever the client was called with: an array, a
         * TeaVM array-like, an `arguments` object. Copying it into a real array is
         * the difference between a handler that runs and a frame that dies with
         * `concat is not a function`. */
        var list = Array.prototype.slice.call(args || []);
        list.push(info);
        return jar.invokeJar(injection.mixin, injection.handler.name, injection.handler.desc,
          list, target);
      }
    };

    var report;
    try {
      report = mixinModule.apply(planned, seam);
    } catch (error) {
      note('mixin', 'applying them failed: ' + (error && error.message ? error.message : error));
      report = { applied: [], failed: [{ why: String(error && error.message || error) }], fields: [], unsupported: planned.unsupported };
    }
    if (planned.skipped && planned.skipped.length) {
      note('mixin', planned.skipped.length + ' mixin(s) the jar\'s own plugin declined here');
    }
    run.mixins = {
      planned: planned.injects.length + (planned.rewrites || []).length,
      skipped: (planned.skipped || []).slice(0, 6),
      applied: report.applied.length,
      rewrites: (report.rewrites || []).length,
      rewritesList: (report.rewrites || []).slice(0, 6),
      fields: report.fields.length,
      shadows: report.shadows.length,
      merged: (report.merged || []).length,
      /* constructors whose objects were already built: the panel says how many
       * were caught up, because a mod whose renderers predate the launch otherwise
       * looks exactly like one that never made any */
      replayed: (report.applied || []).reduce(function (n, one) { return n + (one.replayed || 0); }, 0),
      shadowMethods: (report.shadowMethods || []).length,
      fieldShadows: report.fieldShadows.length,
      failed: report.failed.slice(0, 8),
      /* the handlers that ran and threw: the injection is placed, so this is the
       * only place that difference can be reported */
      handlerErrors: (report.handlerErrors || []).slice(0, 6),
      missingTargets: report.missingTargets.slice(0, 8),
      unsupported: report.unsupported.slice(0, 8),
      appliedList: report.applied.slice(0, 6),
      summary: mixinModule.summary(report)
    };
    note('mixin', run.mixins.summary);
    /* The report above is about the whole launch: every jar's configs are read into
     * one plan and applied against one client. The panel is per mod, so the same
     * report is split back by which jar the mixin's config was shipped in — a mod's
     * own line, and only that mod's, unless it is the only one with mixins. */
    run.mixins.perJar = perJarMixins(planned, report, mixinModule);
    return run.mixins;
  }

  /* FML's ModSorter, to the degree a launch can feel it: `after:`/`required-after:`
   * load the named mod first, `before:`/`required-before:` load it last, and mods
   * that do not name each other keep the order the list gave them. The loader's own
   * ids never tie two entries together — every mod names Forge, and Forge is never
   * an entry in this list. A required id absent from the list is reported as a line
   * rather than a throw: FML refuses to load there, but a launch that dies here says
   * nothing about WHICH dependency was missing. */
  function sortModsForLoad(mods, jar, warn) {
    var report = typeof warn === 'function' ? warn : function () {};
    var byId = new Map();
    mods.forEach(function (m) {
      var id = m && (m.id || m.modid);
      if (id && !byId.has(id)) byId.set(id, m);
    });
    var order = new Map();
    mods.forEach(function (m) { order.set(m, []); });
    mods.forEach(function (m) {
      var raw = null;
      try {
        var model = m.mainClass && jar && jar.classes && jar.classes.get(m.mainClass);
        var annotation = model && model.annotations && model.annotations.find(function (a) {
          return a.type === 'net.minecraftforge.fml.common.Mod';
        });
        raw = annotation && annotation.values ? annotation.values.dependencies : null;
      } catch (e) { raw = null; }
      if (typeof raw !== 'string' || !raw) return;
      String(raw).split(';').forEach(function (part) {
        var token = part.trim();
        var colon = token.indexOf(':');
        if (colon < 0) return;
        var kind = token.slice(0, colon);
        var rest = token.slice(colon + 1);
        var range = rest.indexOf('@');
        var id = (range >= 0 ? rest.slice(0, range) : rest).trim();
        if (!id || /^(forge|fml|minecraft)$/i.test(id)) return;
        var loadsFirst = kind === 'after' || kind === 'required-after';
        var loadsLast = kind === 'before' || kind === 'required-before';
        if (!loadsFirst && !loadsLast) return;
        var required = kind === 'required-after' || kind === 'required-before';
        var other = byId.get(id);
        if (!other) {
          if (required) report('required dependency "' + id + '" is not in this launch (named by ' + (m.id || m.modid) + ')');
          return;
        }
        if (other === m) return;
        var deps = order.get(m);
        var otherDeps = order.get(other);
        if (loadsFirst) { if (deps.indexOf(other) < 0) deps.push(other); }
        else { if (otherDeps.indexOf(m) < 0) otherDeps.push(m); }
      });
    });
    /* Kahn, taking the earliest still-free entry each round so mods that do not
     * tie to each other keep their list order; a cycle (two mods each naming the
     * other) breaks by taking the earliest remaining entry, deterministically. */
    var placed = [];
    var done = new Set();
    while (placed.length < mods.length) {
      var pick = null;
      for (var i = 0; i < mods.length; i++) {
        var candidate = mods[i];
        if (done.has(candidate)) continue;
        var blocked = false;
        var deps = order.get(candidate) || [];
        for (var d = 0; d < deps.length; d++) if (!done.has(deps[d])) { blocked = true; break; }
        if (!blocked) { pick = candidate; break; }
      }
      if (pick === null) {
        for (var j = 0; j < mods.length; j++) if (!done.has(mods[j])) { pick = mods[j]; break; }
        if (pick === null) break;
        report('load order has a cycle at ' + (pick.id || pick.modid || pick.name || '?') + '; keeping list order around it');
      }
      done.add(pick);
      placed.push(pick);
    }
    return placed;
  }

  function runPhases(runtime, jar, fileModule, startup, archiveOwners) {
    /* Every mod the launch handed over, in the order the list has them — that is
     * what FML.loadMods does, and one mod's failure does not unload the rest. */
    var mods = (window.__forgejsMods || []).filter(function (m) { return !!m; });
    if (!mods.length && run.discoveredMods && run.discoveredMods.length) {
      mods = run.discoveredMods.map(function (mod) { return Object.assign({}, mod, { id: mod.modid }); });
    }
    if (!mods.length) {
      if (!run.coremods?.installed) mods = [{ name: window.__forgejsModClass || 'mod', mainClass: window.__forgejsModClass || null }];
    }
    /* A library entry can sort first — its modid is what every other entry names
     * in `required-after:` — and libraries have no @Mod class of their own. The
     * launch needs ONE entry with a main class, not for it to be the first. */
    var primary = null;
    for (var pm = 0; pm < mods.length; pm++) if (mods[pm] && mods[pm].mainClass) { primary = mods[pm]; break; }
    if (!primary && mods[0] && window.__forgejsModClass) {
      mods[0].mainClass = window.__forgejsModClass;
      primary = mods[0];
    }
    if (!primary && mods.length) {
      fail('mod', 'no @Mod class in the launch config');
      return run;
    }
    mods = sortModsForLoad(mods, jar, function (line) { noteDetail('deps', line); });
    run.mods = [];
    var jobs = [];
    var proxySide = serverSide ? 'SERVER' : 'CLIENT';
    var proxyOwners = run.fileOwners && runtime.hostedServices.proxyInjector.planSidedProxies(jar.classes,
      mods.filter(function (mod) { return mod.mainClass; }).map(function (mod) {
        return { id: mod.id || mod.modid, mainClass: mod.mainClass,
          source: run.fileOwners.get(mod.mainClass.replace(/\./g, '/') + '.class') };
      }), function (path) { return run.fileOwners.get(path); }, proxySide, function (warning) { noteDetail('proxy', warning); });
    if (archiveOwners) mods.forEach(function (mod) {
      if (!mod.mainClass) return;
      var entry = mod.mainClass.replace(/\./g, '/') + '.class';
      runtime.registerModResourcePack({ id: mod.id || mod.modid, name: mod.name,
        source: run.fileOwners.get(entry), logoFile: mod.logoFile }, archiveOwners.get(entry));
    });
    function runPhase(name, eventName, event, fallback, eligible) {
      jobs.forEach(function (job) {
        var report = job.report;
        var desc = '(Lnet/minecraftforge/fml/common/event/' + eventName + ';)V';
        if (report.error || (eligible && !eligible(job))) return;
        var model = jar.classes.get(report.mainClass);
        var callbacks = Array.from(model.methods.values()).filter(function (method) {
          return method.desc === desc && method.annotations.some(function (annotation) {
            return annotation.type === 'net.minecraftforge.fml.common.Mod$EventHandler';
          });
        }).map(function (method) { return method.name; });
        if (!callbacks.length && fallback !== false && jar.declaresMethod(report.mainClass, name, desc)) callbacks.push(name);
        if (!callbacks.length) {
          if (fallback !== false) report.missing = (report.missing || []).concat(name);
          return;
        }
        var before = jar.calls.length;
        try {
          var payload = event(job);
          callbacks.forEach(function (callback) {
            jar.invokeJar(report.mainClass, callback, desc, [payload], job.instance);
          });
          report.completedPhases.push(name);
          note(name, report.mainClass + ': ' + jar.calls.length + ' calls so far');
        } catch (error) {
          report.error = name + ': ' + String(error && error.message || error);
          /* the message alone ("java.lang.NullPointerException") hides which
           * call NPE'd; keep the stack beside it for the mods menu and logs */
          if (error && error.stack) report.errorStack = String(error.stack);
          if (mods.length === 1) fail('phase', error);
          else note('phases', report.mainClass + ' stopped in ' + name);
        } finally { report.calls += jar.calls.length - before; }
      });
    }
    if (serverSide) runtime.installServerLifecycle(function (name, server) {
      runPhase(name, name, function () { return runtime.serverLifecycleEvent(name, server); }, false);
    });
    /* Construction through ModelRegistryEvent run only once the native client is
     * up: a mod's constructor or preInit may call
     * Minecraft.getTextureManager().loadTickableTexture(...), and `$renderEngine`
     * is not installed until `startGame` has resumed past the first resource
     * reload — the reload this page freezes until the mod resource packs above
     * are registered. */
    var file; /* the config file of the last constructed mod; completeLoading reports it */
    function loadModPhases() {
    runtime.postInjectedLifecycle('FMLConstructionEvent');

    for (var m = 0; m < mods.length; m++) {
      var mod = mods[m];
      var modClass = mod.mainClass;
      if (!modClass) {
        /* the reader says why there is no class (several @Mod classes, none for this modid):
         * that is what the player needs to see, not a bare "no @Mod class" */
        run.mods.push({ id: mod.id || mod.modid, name: mod.name || mod.jar, error: mod.modClassNote || 'no @Mod class found in this jar' });
        continue;
      }
      var report = { id: mod.id || mod.modid, name: mod.name || mod.jar, mainClass: modClass, calls: 0, completedPhases: [], error: null };
      run.mods.push(report);

      var instance;
      try {
        instance = jar.instanceOf(modClass);
        note('instance', modClass);
        /* Forge makes the mod object with `new`, and a mod is allowed to do its
         * setup there. 3dSkinLayers does exactly that — its `@Mod` constructor calls
         * `onInitialize()`, which creates the config its layer renderers read — and
         * has no preInit or init at all, so a bare holder would leave `config` null
         * and its layers would throw the first time the game drew a player. */
        if (jar.declaresMethod(modClass, '<init>', '()V')) {
          try {
            jar.invokeJar(modClass, '<init>', '()V', [], instance);
            note('constructor', modClass + ' ran its own <init>');
          } catch (constructorError) {
            /* the object exists and the phases can still run: report, do not abort */
            report.constructorError = String((constructorError && constructorError.message) || constructorError);
            note('constructor', modClass + ' <init> stopped: ' + report.constructorError);
          }
        }
        if (proxyOwners && run.fileOwners.has(modClass.replace(/\./g, '/') + '.class')) {
          runtime.hostedServices.proxyInjector.injectSidedProxyPlan(jar, proxyOwners.get(modClass), proxySide);
        } else jar.injectSidedProxies(modClass, proxySide);
        runtime.registerMod(mod.id, mod.name, instance, mod.version);
      } catch (error) {
        /* "does not ship it" and "could not read it" are different bugs */
        var problems = jar.classes && jar.classes.problems ? jar.classes.problems : [];
        run.jarProblems = problems.slice(0, 5);
        report.error = String(error && error.message || error);
        if (mods.length === 1) {
          fail('instance', error);
          return run;
        }
        note('instance', modClass + ' stopped: ' + report.error);
        continue;
      }

      file = storedFile(fileModule, mod.id || mod.name || 'mod');
      var annotation = jar.classes.get(modClass)?.annotations?.find(function (a) { return a.type === 'net.minecraftforge.fml.common.Mod'; });
      var expected = annotation?.values?.certificateFingerprint;
      var sourceName = run.fileOwners?.get(modClass.replace(/\./g, '/') + '.class') || mod.jar || mod.name || 'mod.jar';
      var fingerprint = typeof expected === 'string' && expected ? { expected: expected, source: sourceName } : null;
      if (fingerprint) {
        report.fingerprint = { status: 'unverified', expected: expected, source: sourceName };
        note('fingerprint', sourceName + ': expected ' + expected + '; no verified JAR signer available');
      }
      jobs.push({ instance: instance, report: report, file: file, fingerprint: fingerprint, source: sourceName,
        metadata: runtime.modMetadata(Object.assign({ modId: mod.id || cfg.instance }, mod)) });
    }

    if (run.fileOwners) {
      var subscribers = runtime.hostedServices.automaticEventSubscriber.injectAutomaticSubscribers(jar,
        jobs.filter(function (job) { return job.report.id; }).map(function (job) {
          return { id: job.report.id, mainClass: job.report.mainClass, source: job.source };
        }), {
          side: serverSide ? 'SERVER' : 'CLIENT', ownerOf: function (path) { return run.fileOwners.get(path); },
          bus: runtime.bus, eventType: runtime.eventType,
          warn: function (warning) { noteDetail('subscriber', warning); }
        });
      run.automaticSubscribers = Array.from(subscribers, function (entry) { return { modId: entry[0], count: entry[1].length }; });
    }

    runPhase('fingerprintViolation', 'FMLFingerprintViolationEvent', function (job) {
      return runtime.fingerprintViolationEvent(job.fingerprint.source, job.fingerprint.expected);
    }, false, function (job) { return !!job.fingerprint; });
    runtime.postInjectedLifecycle('FMLPreInitializationEvent');
    runPhase('preInit', 'FMLPreInitializationEvent', function (job) { return runtime.preInitEvent([job.file, job.metadata]); });
    if (!serverSide) runtime.bus.postFromClient(runtime.makeEvent('net.minecraftforge.client.event.ModelRegistryEvent'));
    }
    /* Mod phases run mod bytecode — a constructor or preInit may call
     * Minecraft.getTextureManager().loadTickableTexture(...) — so nothing loads
     * before the client has installed that object (`$renderEngine`, set partway
     * through startGame). `hard` fails when it never appears; the soft poll is
     * for a page that fakes a client without ever booting one. */
    function waitForTextureManager(hard) {
      var attempts = 0;
      function poll() {
        var game = clientInstance();
        if (game && game.$renderEngine) {
          run.initAfterClientStartup = true;
          run.textureManagerReady = true;
          return Promise.resolve(null);
        }
        if (++attempts >= (hard ? 600 : 20)) {
          run.textureManagerReady = false;
          if (hard) {
            fail('client startup', 'Minecraft.textureManager was not created after native startup');
            return Promise.resolve(run);
          }
          note('client', 'Minecraft.textureManager never appeared; loading mods without it');
          return Promise.resolve(null);
        }
        return new Promise(function (resolve) { setTimeout(resolve, 50); }).then(poll);
      }
      return poll();
    }
    function enterModPhases() {
      var stopped = loadModPhases();
      if (stopped) return stopped;
      return finishPhases();
    }
    function waitForBootEntry(ms) {
      var waited = 0;
      function poll() {
        var boot = window.forgejsClient && window.forgejsClient.clientBoot;
        if (boot && boot.entered) return Promise.resolve(true);
        if (waited >= ms) return Promise.resolve(false);
        waited += 50;
        return new Promise(function (resolve) { setTimeout(resolve, 50); }).then(poll);
      }
      return poll();
    }
    if (startup) {
      startup.release();
      return startup.finished.then(function (ready) {
        if (!ready) { fail('client startup', startup.error || 'native client startup failed'); return run; }
        // `startGame` can finish its async continuation before the final fields are
        // visible to a scheduled loader callback. A mod's init may dereference
        // Minecraft.textureManager (`$renderEngine`) directly, so do not enter
        // INIT until the native client has actually installed that object.
        return waitForTextureManager(true).then(function (abort) { return abort || enterModPhases(); });
      });
    }
    /* Server-side phases (the integrated worker, the same-thread server) have no
     * client boot to wait for and their caller continues synchronously after this
     * returns — keep them inline exactly as before. */
    if (serverSide) return enterModPhases();
    /* The native startup gate is opt-in and this page does not have it: the
     * client boots on its own while the jar loads. The epilogue marks whether
     * startGame has run. In production that boot is still on its way when this
     * runs: the page calls main() only after its launch countdown, and the
     * constructor publishes Minecraft.theMinecraft before startGame enters —
     * so an unentered marker (or a bare instance) is a client still on its way,
     * and a mod phase entered ahead of it reads Minecraft.getMinecraft() as
     * null or half-built and NPEs on renderEngine (loadTickableTexture on
     * null). Wait the countdown out before any phase. A headless fixture
     * declares `clientBoot.headless`: it never runs the client's main thread,
     * so it gets the old short beat and then loads the mods. Without the
     * marker, only an actual client instance can produce a texture manager. */
    if (!clientValue('nmc_Minecraft')) return enterModPhases();
    var clientBoot = window.forgejsClient && window.forgejsClient.clientBoot;
    if (clientBoot) {
      if (clientBoot.entered) return waitForTextureManager(true).then(function (abort) { return abort || enterModPhases(); });
      if (clientBoot.headless) {
        return new Promise(function (resolve) { setTimeout(resolve, 50); }).then(function () {
          if (clientBoot.entered) return waitForTextureManager(true);
          if (clientInstance()) return null; /* a sandbox's own instance never boots further */
          /* no instance yet: a scheduled boot still gets one beat to show up first */
          return waitForBootEntry(1500).then(function (entered) {
            return entered ? waitForTextureManager(true) : null;
          });
        }).then(function (abort) { return abort || enterModPhases(); });
      }
      /* production: the launch countdown always ends in main() — hold the mod
       * phases until startGame has entered, then until its TextureManager */
      return waitForBootEntry(30000).then(function (entered) {
        if (entered) return waitForTextureManager(true);
        note('client', 'startGame never entered; loading mods without a booted client');
        return null;
      }).then(function (abort) { return abort || enterModPhases(); });
    }
    if (!clientInstance()) return enterModPhases();
    return waitForTextureManager(false).then(function (abort) { return abort || enterModPhases(); });

    function finishPhases() {
      runtime.enterInit();
      runtime.postInjectedLifecycle('FMLInitializationEvent');
      runPhase('init', 'FMLInitializationEvent', function (job) { return runtime.initEvent([job.metadata]); });
      runtime.postInjectedLifecycle('FMLPostInitializationEvent');
      runPhase('postInit', 'FMLPostInitializationEvent', function (job) { return runtime.postInitEvent([job.metadata]); });
      if (window.__forgejsSplash && typeof requestAnimationFrame === 'function') {
        window.__forgejsSplash.progress('loadComplete', 'Completing mod loading');
        // Let the splash paint the current stage before a synchronous mod callback.
        return new Promise(function (resolve) {
          var fallback = setTimeout(resolve, 100);
          requestAnimationFrame(function () { requestAnimationFrame(function () {
            clearTimeout(fallback); resolve();
          }); });
        }).then(completeLoading);
      }
      return completeLoading();
    }

    function completeLoading() {
      /* Forge fires FMLLoadCompleteEvent after the initial resource load: a mod's
       * loadComplete reads the stitched atlas (JEI builds its Textures on
       * TextureStitchEvent.Pre and null-checks it here). These phases begin as
       * soon as the TextureManager exists — before the client's first reload has
       * stitched anything — so hold the loadComplete event until that first
       * stitch has run. A client that never booted has no stitch to wait for,
       * and a client that stalls cannot hold the phase chain forever. */
      var boot = window.forgejsClient && window.forgejsClient.clientBoot;
      if (!run.error && !serverSide && !run.stitchWaitDone && boot && boot.entered &&
          !(run.textureStitches && run.textureStitches.Pre > 0)) {
        var waited = 0;
        note('loadComplete', 'waiting for the first texture stitch');
        return (function poll() {
          if (run.textureStitches && run.textureStitches.Pre > 0) {
            run.stitchWaitDone = true;
            note('loadComplete', 'first texture stitch after ' + waited + 'ms');
            return completeLoading();
          }
          if (waited >= 20000) {
            run.stitchWaitDone = true;
            note('loadComplete', 'no texture stitch after 20s; firing FMLLoadCompleteEvent anyway');
            return completeLoading();
          }
          waited += 50;
          return new Promise(function (resolve) { setTimeout(resolve, 50); }).then(poll);
        })();
      }
      runtime.postInjectedLifecycle('FMLLoadCompleteEvent');
      runPhase('loadComplete', 'FMLLoadCompleteEvent', function (job) { return runtime.loadCompleteEvent([job.metadata]); });
      if (run.error) { run.unbound = runtime.unbound(); return run; }
      run.calls = jar.calls.length;
      run.unbound = runtime.unbound();
      run.config = (file ? file.read().length : 0) + ' bytes of config';
      note('phases', 'done: ' + jar.calls.length + ' interpreted calls, '
        + run.unbound.length + ' unbound');

      if (serverSide) { run.ok = true; return run; }
      if (window.__forgejsSplash) window.__forgejsSplash.finished();

      /* from here on the loader rides the client's own HUD render; the probe stays
       * only to say what is missing while no frame has arrived yet */
      installFrameHook(runtime);
      installPresentClock();
      /* the client may not have a present path yet: ask again, quietly, until it does */
      if (!run.presentClock) {
        var presentTries = 0;
        var presentTimer = setInterval(function () {
          if (installPresentClock() || ++presentTries > 30) clearInterval(presentTimer);
        }, 1000);
        if (presentTimer && presentTimer.unref) presentTimer.unref();
      }
      watchBusy();
      readGpu();
      /* the context may not exist yet, and the renderer cannot change under it, so ask a
       * few times and then stop */
      var gpuTries = 0;
      var gpuTimer = setInterval(function () {
        if ((run.gpu && !run.gpu.error) || ++gpuTries > 20) clearInterval(gpuTimer);
        else readGpu();
      }, 1000);
      if (gpuTimer && gpuTimer.unref) gpuTimer.unref();
      var pageGroup = pageGroupName();
      var pageOn = pageGroup === 'all' || pageGroup === 'page';
      if (pageOn) {
      watchLongFrames();
      installPresentPath();
      installAlwaysRendering();
      installAdaptiveScale();
      installAdaptiveScale();
      /* one line, once, twelve seconds in: the frame as the client and the page see it.
       * Nothing has to be opened for it, and it is the same line the panel shows. */
      try {
        var announce = setTimeout(function () {
          try {
            var stats = run.frameStats ? run.frameStats() : null;
            if (!stats || !stats.samples || !window.console || typeof console.log !== 'function') return;
            console.log('[forgejs] frame: ' + Math.round(stats.fps) + ' fps, '
              + stats.ms.toFixed(1) + ' ms (worst ' + Math.round(stats.worst) + ' ms)'
              + (typeof stats.busyMs === 'number' ? ', JS ' + stats.busyMs.toFixed(1) + ' ms' : '')
              + (typeof stats.presentMs === 'number' ? ', present ' + stats.presentMs.toFixed(1) + ' ms' : '')
              + (stats.gpu && stats.gpu.renderer ? ', ' + stats.gpu.renderer : '')
              + (stats.presentPath ? ', ' + stats.presentPath : '')
              + (stats.renderScale ? ', scale ' + stats.renderScale : ''));
          } catch (e) { /* the announcement is not worth a crash */ }
        }, 12000);
        if (announce && announce.unref) announce.unref();
      } catch (e) { /* no timers, no announcement */ }
      installSleepClock();
      installSkyHook();
      installCloudHook();
      installDrawCapture();
      if (window.forgejsClient && typeof window.forgejsClient.hookCustomPayload === 'function') {
        run.customPayloadHook = window.forgejsClient.hookCustomPayload(
          function (channel) { return runtime.registry.hasChannel(channel); },
          runtime.receiveClientPayload,
          function (error) {
            if (!run.customPayloadError) note('network', 'custom payload rejected: ' + String(error && error.message || error));
            run.customPayloadError = String(error && error.message || error);
          }
        );
      }
      if (typeof window.forgejsClient?.hookRemoteForge === 'function') {
        run.remoteForgeHook = window.forgejsClient.hookRemoteForge(function (send, reject, validateRegistry) {
          return runtime.hostedServices.handshake.createRemoteClient({
            mods: new Map([['minecraft', '1.12.2'], ['mcp', '9.42'], ...runtime.remoteModList()]),
            channels: [...runtime.registry.channels.keys()], send, reject,
            checkMods: runtime.checkRemoteMods,
            injectSnapshot: validateRegistry,
            complete: function () { note('network', 'remote FML handshake complete'); }
          });
        });
      }
      installTooltipHook(runtime);
      installTitleLine(runtime);
      installTick(runtime);
      run.guiEvents = window.forgejsClient?.installForgeGuiEvents?.(runtime);
      run.worldEvents = window.forgejsClient?.installForgeWorldEvents?.(runtime);
      run.entityEvents = window.forgejsClient?.installForgeEntityEvents?.(runtime);
      run.blockEvents = window.forgejsClient?.installForgeBlockEvents?.(runtime);
      probeHud(runtime, 0);
      }
      return run;
      }
    }

    /**
     * One overlay event, once there is a game to draw on.
     *
     * Forge fires this from `GuiIngameForge` every frame, with the frame's own
     * `ScaledResolution` and a player holding a hunger bar. At launch the client
     * has neither — the title screen has no world and no resolution — so posting it
     * here and now would hand the mod a null and get a null-pointer exception out
     * of the mod's own bytecode, which says nothing about the port.
     *
     * So the probe waits for a game (the shape Forge's event has: a resolution and a
     * player), and says it is waiting. That is a different state from "stopped at a
     * missing symbol", and the report distinguishes them.
     */
    /**
     * The HUD render hook: Forge's own place for this event.
     *
     * A probe from a timer can only ever ask "is there a game yet". This runs where
     * the client draws its overlay, so the resolution and the player exist by
     * construction, once per frame, exactly as GuiIngameForge does it. Everything is
     * guarded and it gives up after three failures rather than costing a frame
     * forever.
     */
    /**
     * Forge's two overlay events for the food row.
     *
     * `Pre(FOOD)` is fired before the client draws the hunger bar and `Post(FOOD)`
     * after it, which is why a mod's handlers are split across both: one draws
     * exhaustion behind the bar, the other saturation and food values over it.
     * Firing only one of them is half the mod, and looks like "nothing happened".
     */
    function postOverlay(runtime, resolution, partialTicks) {
      var elementType = runtime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'];
      var init = { elementType: elementType.FOOD, partialTicks: partialTicks || 0, resolution: resolution };
      /* `postFromClient`, not `post`: a handler that throws must not unwind into the
       * client's overlay frame — that is a freeze, not a logged error. A mod's icons
       * are uploaded by the browser, so the first frames of a world bind a texture
       * that is not in the client yet; Forge would have the game carry on regardless,
       * and so does this. */
      var pre = runtime.bus.postFromClient(runtime.makeEvent('net.minecraftforge.client.event.RenderGameOverlayEvent$Pre', init));
      var post = runtime.bus.postFromClient(runtime.makeEvent('net.minecraftforge.client.event.RenderGameOverlayEvent$Post', init));
      if (!pre || !post) {
        /* absorbed, but not hidden: the console has the stack, the panel has the count */
        run.busFailures = runtime.bus.failures;
        run.busLastFailure = runtime.bus.lastFailure;
      }
    }

    /* ============================================================
     * CUSTOM SKY
     * ============================================================
     *
     * The sky is drawn where the client draws its own: inside
     * `RenderGlobal.renderSky(float, int)`, after the vanilla sky it already drew,
     * with the camera transform already on the stack. Six quads of a box around the
     * camera, textured from the layer's 3x2 face atlas, blended the way the layer's
     * `skyN.properties` asks.
     *
     * Three rules hold this together, and each of them is the difference between a
     * sky and a broken frame:
     *
     *   1. The hook runs *instead of* the client's own method whenever a layer drew:
     *      a `replace` layer cannot be under the client's dome, and a dome drawn after
     *      a picture paints the picture out. When no layer draws, the client's method
     *      runs untouched, so a pack with nothing to say for this hour still gets a
     *      normal sky.
     *   2. Every client call is followed by the same suspension check. If one of
     *      them suspends anyway, the pass stops where it is, is counted, and after
     *      three failures the sky turns itself off rather than cost frames for a
     *      feature that is not working.
     *   3. The GL state it touches is put back: matrix pushed and popped, blend and
     *      depth and cull restored, colour reset. A sky that leaves blending on
     *      changes how the world is drawn, which looks like a client bug.
     *
     * What it does not do is stated in the report rather than approximated: the sun
     * and moon are not replaced yet, and a layer whose blend mode needs fragment
     * maths (subtract, dodge, burn, overlay) is not drawn at all. `screen` is drawn —
     * it is a blendFunc pair, not fragment maths.
     */

    function suspended() {
      var b = window.forgejsClient;
      try {
        var fn = b && b.lookup ? b.lookup('$rt_suspending') : null;
        return typeof fn === 'function' ? !!fn() : false;
      } catch (e) {
        return true;                        /* unknown is not a licence to draw */
      }
    }

    /** the client functions the sky pass needs, looked up once, or null */
    function skyGl() {
      if (run.skyGl !== undefined) return run.skyGl;
      var b = window.forgejsClient;
      var one = function (name) {
        var fn = b && b.lookup ? b.lookup('nleo_GlStateManager_' + name) : null;
        return typeof fn === 'function' ? fn : null;
      };
      var get = function (name) {
        var value = b && b.lookup ? b.lookup(name) : null;
        return value === null ? null : value;
      };
      /* `DefaultVertexFormats` fills its own statics in a `<clinit>`; without it the
       * format is null and `begin` would be handed nothing */
      var clinit = get('nmcrv_DefaultVertexFormats__clinit_');
      if (typeof clinit === 'function') {
        try { clinit(); } catch (e) { /* reported by the missing format below */ }
      }
      var gl = {
        push: one('pushMatrix'), pop: one('popMatrix'), rotate: one('rotate'),
        bind: one('bindTexture'), color: one('color'),
        /* `resetColor` is a convenience, not a requirement: `restoreSkyState` falls
         * back to `color(1,1,1,1)` when it is missing, and a build that pruned it must
         * not lose the whole sky over it */
        resetColor: one('resetColor'),
        enableTexture: one('enableTexture2D'),
        /* the sky is not fogged: vanilla's own sky turns fog off, and the layers draw
         * where that would have happened. Fog on here would wash the whole sky to the
         * fog colour, which is a flat pale sheet — the exact symptom this is for */
        disableFog: one('disableFog'),
        /* put back: vanilla's sky turns fog off part way through, and the world drawn
         * after it expects the fog its own `setupFog` asked for. A sky that leaves fog
         * off makes the horizon sharp and the far plane visible */
        enableFog: one('enableFog'),
        enableBlend: one('enableBlend'), disableBlend: one('disableBlend'),
        blendFunc: one('blendFunc'),
        enableDepth: one('enableDepth'), disableDepth: one('disableDepth'),
        enableCull: one('enableCull'), disableCull: one('disableCull'),
        /* the instance is a static the client fills in on its first `getInstance()`;
         * on the very first frame the sky can draw *before* the client gets there, so
         * it is asked for rather than assumed */
        tessellator: null,
        getTessellator: get('nmcr_Tessellator_getInstance'),
        draw: get('nmcr_Tessellator_draw'),
        buffer: get('nmcr_Tessellator_getBuffer'),
        begin: get('nleo_WorldRenderer_begin'),
        pos: get('nleo_WorldRenderer_pos'),
        tex: get('nleo_WorldRenderer_tex'),
        endVertex: get('nleo_WorldRenderer_endVertex'),
        format: get('nmcrv_DefaultVertexFormats_POSITION_TEX')
      };
      var optional = { resetColor: true, disableFog: true, enableFog: true,
        getTessellator: true, tessellator: true };
      var missing = Object.keys(gl).filter(function (key) {
        return !gl[key] && !optional[key];
      });
      if (missing.length) {
        run.skyGlWhy = 'this build has no ' + missing.join(', ') + ', so nothing can be drawn';
        note('sky', run.skyGlWhy);
        gl = null;
      }
      run.skyGl = gl;
      return gl;
    }

    /**
     * The client's tessellator, asked for the way the client asks for it.
     *
     * `Tessellator.instance` is a static that stays null until the first call to
     * `getInstance()`, and the sky can draw before that has happened. Asking for it
     * each time costs one function call and removes a whole class of "the sky needs a
     * buffer that is not there yet".
     */
    function skyTessellator() {
      var gl = run.skyGl;
      if (gl && gl.tessellator) return gl.tessellator;
      var getInstance = (gl && gl.getTessellator) || null;
      var instance = null;
      if (typeof getInstance === 'function') {
        try { instance = getInstance(); } catch (e) { instance = null; }
      }
      if (!instance && window.forgejsClient && window.forgejsClient.lookup) {
        instance = window.forgejsClient.lookup('nmcr_Tessellator_instance');
      }
      if (instance && gl) gl.tessellator = instance;
      return instance || null;
    }

    /** the page's own handle on the GL context the client draws with */
    function skyRawGl() {
      if (run.skyRawGl !== undefined) return run.skyRawGl;
      var gl = null;
      try { gl = window.forgejsClient.lookup('nlei_PlatformRuntime_webgl'); } catch (e) { gl = null; }
      run.skyRawGl = (gl && typeof gl.readPixels === 'function') ? gl : null;
      return run.skyRawGl;
    }

    /**
     * One pixel near the top of the frame, as `#rrggbbaa`.
     *
     * The question this answers is the one no counter can: did the layer's draw
     * change the picture? Everything above could be perfect — the pack read, the
     * layer planned, the texture bound, the quads submitted — and the sky still be
     * white, either because the draw does not land (state, or geometry somewhere else)
     * or because something paints over it afterwards. Reading the same pixel before
     * and after the draw tells those two apart in one line.
     */
    function skyPixel(gl) {
      try {
        var w = gl.drawingBufferWidth || 0;
        var h = gl.drawingBufferHeight || 0;
        if (!w || !h) return null;
        var hex = function (n) { var t = n.toString(16); return t.length < 2 ? '0' + t : t; };
        var px = new Uint8Array(4);
        var out = [];
        /* three points down the middle of the frame, above the horizon — a player
         * looking at the ground would make one point say nothing changed even though
         * the sky did */
        [0.95, 0.85, 0.75].forEach(function (where) {
          gl.readPixels(Math.floor(w / 2), Math.floor(h * where), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          out.push('#' + hex(px[0]) + hex(px[1]) + hex(px[2]) + hex(px[3]));
        });
        return out.join(' ');
      } catch (e) {
        return null;
      }
    }

    /** the dimension the player is standing in, read as fields, never as calls */
    function skyDimension() {
      try {
        var mc = window.forgejsClient.lookup('nmc_Minecraft_theMinecraft');
        var world = mc && mc.$world;
        var provider = world && world.$provider;
        /* the build's own name for `getDimensionId()`'s field; `$dimension` is what
         * the first guess was, and it is on no world provider — which made every
         * dimension look like the overworld */
        var id = provider && (provider.$dimensionId !== undefined ? provider.$dimensionId : provider.$dimension);
        return typeof id === 'number' ? id : 0;
      } catch (e) {
        return 0;
      }
    }

    /**
     * The client's own day clock, as the angle the sky turns by.
     *
     * Vanilla's `getCelestialAngle` is `(time % 24000) / 24000 - 0.25`, wrapped into
     * `[-0.25, 0.75)`; it is a *method*, and a method here is a resumable call this
     * page must not make. The clock under it is a field (`WorldInfo.$worldTime0`,
     * behind a `DerivedWorldInfo`), so the same number is computed from that — through
     * `customsky.js`'s `worldClock`, because a `long` in this build is a BigInt or a
     * `{lo, hi}` pair and a plain `typeof` check reads it as absent. A world with no
     * clock answers null and the layer is drawn unrotated rather than not drawn at all.
     */
    /**
     * What the world is doing, as fields: the clock, the day and the weather.
     *
     * `WorldInfo` keeps all three (`$worldTime0`, `$raining`, `$thundering`), and
     * reading them is a property read — the methods over them (`isRaining`,
     * `getWorldTime`) are resumable calls this page must not make from a frame.
     */
    /** the world the client is in, or null — the sky only exists once there is one */
    function skyWorldObject() {
      try {
        var mc = window.forgejsClient.lookup('nmc_Minecraft_theMinecraft');
        return (mc && mc.$world) || null;
      } catch (e) {
        return null;
    }
  }

  function skyWorld() {
    try {
      var mc = window.forgejsClient.lookup('nmc_Minecraft_theMinecraft');
      var world = mc && mc.$world;
      var info = world && world.$worldInfo;
      var clock = info && run.sky ? run.sky.worldClock(info) : null;
      if (!clock) {
        /* say which object had no clock in it: "the pack's times do nothing" and
         * "the world has no clock" look the same on screen and are not the same
         * bug. A `long` here is a BigInt or a `{lo, hi}` pair, never a JS number, so
         * this is the shape the read has to accept. */
        if (run.skyState) {
          run.skyState.clockWhy = !world ? 'there is no world yet'
            : !info ? 'the world has no $worldInfo'
              : 'WorldInfo has no $worldTime0/$worldTime/$totalTime that reads as a number';
        }
        return null;
      }
      if (run.skyState) run.skyState.clockWhy = null;
      var weather = 'clear';
      if (info.$raining) weather = info.$thundering ? 'thunder' : 'rain';
      var ticks = clock.ticks;
      return {
        time: ticks,
        day: Math.floor(ticks / 24000),
        weather: weather
      };
    } catch (e) {
      return null;
    }
  }

  function skyAngle(partialTicks) {
    try {
      var mc = window.forgejsClient.lookup('nmc_Minecraft_theMinecraft');
      var world = mc && mc.$world;
      var info = world && world.$worldInfo;
      var clock = info && run.sky ? run.sky.worldClock(info) : null;
      if (!clock) return null;
      var total = clock.ticks;
      var f = ((total + (Number(partialTicks) || 0)) % 24000) / 24000;
      var angle = f - 0.25;
      if (angle < 0) angle += 1;
      else if (angle > 1) angle -= 1;
      /* The format turns a rotating layer by `celestialAngle * 360` about its axis,
       * and the celestial angle is the number this just computed — so the sign is
       * the sign of the formula, not a choice. A sky that turns the other way is a
       * sky whose clouds drift against the sun. */
      return angle * 360;
    } catch (e) {
      return null;
    }
  }

  /* The blend pairs come from the sky module, so the layer that decides whether a
   * pack's mode is drawable and the code that draws it read the same table. Screen
   * is in there: the result is `src + dst - src*dst`, factorised as
   * `src*(1-dst) + dst*1`, which is one blendFunc and no fragment maths. */
  var BLEND_FUNCS = (function () {
    try {
      return window.ForgeJS.require('tools/forgejs/forge/customsky.js').BLEND_GL;
    } catch (e) {
      return { add: [770, 1], alpha: [770, 771], multiply: [774, 0], replace: [1, 0], screen: [773, 1] };
    }
  })();

  /**
   * One layer: its box, its texture, its blend mode.
   *
   * Answers 'drawn', 'pending' (its texture is still decoding — not this frame),
   * 'missing' (no texture anywhere) or 'stopped' (a client call suspended, which
   * ends the pass).
   */
  function drawSkyLayer(layer, state, angle) {
    var gl = skyGl();
    if (!gl) return 'no-gl';
    var blend = BLEND_FUNCS[layer.blend];
    if (!blend) return 'skipped';
    var texture = run.skyTextures ? run.skyTextures.lookup(layer.source) : null;
    if (!texture || texture.state === 'pending') return 'pending';
    if (texture.state !== 'bound' || !texture.handle) {
      state.missing = state.missing || (layer.source + ': ' + (texture && (texture.message || texture.state)));
      return 'missing';
    }

    if (typeof gl.push === 'function') gl.push();
    if (layer.rotate && angle !== null) {
      var speed = typeof layer.speed === 'number' ? layer.speed : 1;
      gl.rotate(angle * speed, layer.axis[0], layer.axis[1], layer.axis[2]);
    }
    gl.disableDepth();
    gl.disableCull();
    if (typeof gl.disableFog === 'function') gl.disableFog();
    gl.enableTexture();
    gl.enableBlend();
    gl.blendFunc(blend[0], blend[1]);
    /* the fade times are a brightness, and brightness in this pipeline is the
     * vertex colour: a layer at 0.5 draws half as strongly, which is exactly what
     * "fades in at 19:18" means */
    var bright = typeof layer.brightness === 'number' ? Math.max(0, Math.min(1, layer.brightness)) : 1;
    /* a layer at zero brightness is invisible, and drawing it still fills the screen:
     * with `add` it contributes nothing to the picture and everything to the cost */
    if (bright <= 0.001) { restoreSkyState(gl); return 'dim'; }
    gl.color(bright, bright, bright, 1);
    gl.bind(texture.handle);

    var tessellator = skyTessellator();
    if (!tessellator) { state.waiting = 'the client has no tessellator yet'; restoreSkyState(gl); return 'pending'; }
    var buffer = gl.buffer(tessellator);
    if (!buffer) { state.waiting = 'the tessellator has no buffer'; restoreSkyState(gl); return 'pending'; }
    /* `$rt_suspending` is the client's own frame budget, and it is *sticky*: once
     * one of its calls yields, it stays set until the client resumes. Using it as a
     * gate on this draw meant that in the second half of a frame — the pass that
     * draws after the client has already spent its budget — every layer answered
     * "stopped" before emitting a vertex, no layer drew, and the client's own sky
     * was called in its place. On screen that is the picture appearing and vanishing
     * frame by frame, with the vanilla sky flashing through: exactly what was
     * reported. The six quads are plain buffer writes and one `draw`; they do not
     * need the client's budget, and they are saved and put back afterwards. So the
     * flag is counted here and no longer obeyed. */
    gl.begin(buffer, 7 /* GL_QUADS */, gl.format);
    var quads = run.sky.cube(100);
    for (var q = 0; q < quads.length; q++) {
      var face = quads[q];
      for (var v = 0; v < face.vertices.length; v++) {
        var point = face.vertices[v];
        gl.pos(buffer, point.x, point.y, point.z);
        gl.tex(buffer, point.u, point.v);
        gl.endVertex(buffer);
      }
    }
    var raw = state.probes < 5 ? skyRawGl() : null;
    var before = raw ? skyPixel(raw) : null;
    gl.draw(tessellator);
    if (raw) {
      var after = skyPixel(raw);
      if (before && after) {
        state.probes = (state.probes || 0) + 1;
        /* the first draw with a picture is the interesting one; later ones repeat it */
        if (!state.lastProbe) {
          state.lastProbe = { source: layer.source, blend: layer.blend, before: before, after: after };
        }
      }
    }
    if (suspended()) state.suspends = (state.suspends || 0) + 1;
    restoreSkyState(gl);
    return 'drawn';
  }

  /** put back what a sky layer changed, whatever happened inside it */
  function restoreSkyState(gl) {
    try {
      gl.disableBlend();
      gl.enableDepth();
      gl.enableCull();
      if (typeof gl.resetColor === 'function') gl.resetColor();
      else gl.color(1, 1, 1, 1);
      if (typeof gl.enableFog === 'function') gl.enableFog();
      if (typeof gl.pop === 'function') gl.pop();
    } catch (e) { /* the frame is already over */ }
  }

  /**
   * One frame's sky: the layers of the dimension the player is in.
   *
   * It runs once per frame, answers nothing, and never throws into the client —
   * a sky is decoration, and a decoration that can take a frame down is a bug.
   */
  function drawCustomSky(partialTicks) {
    /* `drawn` is the layers that put pixels on screen this call; `wanted` is the
     * layers the pack has for *this hour*, whether or not they got that far. The
     * difference is what the caller needs to decide whether the client's own sky may
     * be shown: a picture that is still decoding or one that ran out of frame is not
     * a reason to paint the vanilla sky over the picture that is already there. */
    var out = { drawn: 0, wanted: 0, stopped: false };
    var state = run.skyState;
    /* Every way out of this function leaves a sentence behind. A sky that silently
     * draws nothing is indistinguishable from a sky that was never asked, and that
     * ambiguity has cost more time on this feature than the drawing itself. */
    if (!state) return out;
    if (!run.sky) { state.waiting = 'no sky reader'; return out; }
    if (!run.sky.isEnabled()) { state.waiting = 'custom sky is off'; return out; }
    /* `RenderGlobal` builds its sky geometry in its constructor, so `renderSky` runs
     * during `startGame`, before there is a world, a player or a camera. Drawing then
     * is drawing into the title screen's frame at best; the honest answer is that
     * there is no sky yet. */
    if (!skyWorldObject()) {
      state.waiting = 'no world yet';
      return out;
    }
    if (!run.skyTextures) { state.waiting = 'waiting for the mounted sky textures'; return out; }
    var plan;
    try {
      plan = run.sky.plan(skyDimension(), skyWorld());
    } catch (error) {
      state.error = String(error && error.message || error);
      return out;
    }
    if (!plan.layers.length) {
      state.waiting = plan.problems[0] || 'no layers';
      return out;
    }
    state.waiting = null;
    state.pending = false;
    for (var w = 0; w < plan.layers.length; w++) {
      var wanted = plan.layers[w];
      if (wanted.active === false || wanted.canDraw === false || wanted.visible === false) continue;
      out.wanted += 1;
    }
    var angle = skyAngle(partialTicks);
    if (angle === null) state.noClock = state.noClock !== false;
    state.asked += 1;
    state.worldUnknown = !!plan.worldUnknown;
    state.undrawable = 0;
    state.faded = 0;
    state.filteredCount = 0;
    for (var i = 0; i < plan.layers.length; i++) {
      var layer = plan.layers[i];
      if (layer.active === false) {
        state.filtered = layer.inactive;
        state.filteredCount = (state.filteredCount || 0) + 1;
        continue;
      }
      /* a layer the pack shipped without a picture, or one whose blend needs a shader,
       * is skipped on its own — the layers after it still draw. That is the difference
       * between "this pack is odd" and "the port does nothing", and it is the normal
       * case: packs in the wild have holes in them. */
      if (layer.canDraw === false) {
        state.undrawable = (state.undrawable || 0) + 1;
        continue;
      }
      /* faded out: nothing to draw, and drawing it black would blank the sky the
       * pack is fading away from */
      if (layer.visible === false) {
        state.faded = (state.faded || 0) + 1;
        continue;
      }
      var verdict = drawSkyLayer(plan.layers[i], state, angle);
      if (verdict === 'pending') { state.pending = true; return out; }
      if (verdict === 'no-gl') {
        /* the seam itself is absent, and no number of frames will bring it back */
        state.error = run.skyGlWhy || 'the GL seam the sky draws through is not there';
        run.sky.setEnabled(false);
        note('sky', 'custom sky cannot draw here: ' + state.error);
        return out;
      }
      if (verdict === 'stopped') {
        /* A suspending client call is a frame that ran out of time, not a sky that
         * cannot be drawn: the client resumes it and the next frame tries again. It is
         * counted and reported — and it is *not* a reason to turn the feature off. A
         * sky that switched itself off because the client was busy would look exactly
         * like a sky that never worked, which is the one thing this must not do. */
        state.failures += 1;
        state.stopped = (state.stopped || 0) + 1;
        out.stopped = true;
        /* the other layers are still worth drawing: a pack's sky is a stack, and one
         * layer that ran out of frame is not a reason to lose the rest of it */
        continue;
      }
      if (verdict === 'skipped') {
        /* the layer's blend mode has no blendFunc pair in this port (subtract, dodge,
         * burn, overlay): skipped on purpose, and counted rather than swallowed */
        state.blendSkipped = (state.blendSkipped || 0) + 1;
        continue;
      }
      if (verdict === 'drawn') {
        state.pending = false;
        state.layersDrawn += 1;
        state.framesDrawn = state.asked;
        out.drawn += 1;
      }
    }
    return out;
  }

  /* ============================================================
   * THE DRAW STREAM — the seam a shader pipeline would need
   * ============================================================
   *
   * Every triangle this client submits goes through one function:
   * `Tessellator.draw()`, which finishes the buffer it was given and hands it to
   * the vertex uploader. That means the geometry of a whole frame is visible in
   * *one* place — the vertices are in the buffer's own typed array, the attribute
   * layout in its `VertexFormat`, the primitive in its draw mode — which is what
   * makes a port-side renderer possible at all: capture the draw, and draw it
   * again through your own program.
   *
   * This is that capture, in the least invasive form: the buffer is read, the
   * client's own draw runs unchanged, and the counts are reported. Nothing is
   * re-drawn, nothing is intercepted, and a frame that throws here is not a frame
   * that changed. It answers the question that comes before writing a shader
   * pipeline — "can this port see the geometry, and how much of it is there" —
   * with numbers instead of an opinion.
   */
  /**
   * The pack's empty cloud picture, applied.
   *
   * 1.12.2 draws its clouds from `textures/environment/clouds.png`, and this build
   * does the same: `RenderGlobal.renderClouds` binds `locationCloudsPng` before it
   * draws them. A pack that ships a 1x1 transparent picture of that name is asking
   * for no vanilla clouds, which is what a custom sky covering the whole sky needs.
   *
   * What the port cannot do here is swap the *pixels*: the client's texture was
   * uploaded from its own asset bundle, and re-uploading into its GL object from
   * outside a TeaVM frame is the kind of surgery that corrupts state quietly. What
   * it can do is not draw the clouds, which is the visible result the picture asks
   * for and the only difference between a pack with the file and one without. So a
   * pack with an empty cloud picture gets a sky with no clouds, and the report says
   * that is what happened rather than leaving a missing cloud layer to be guessed at.
   */
  function installCloudHook() {
    var bridge = window.forgejsClient;
    if (!bridge || typeof bridge.wrap !== 'function' || !run.sky || !run.sky.hidesClouds) return null;
    var state = { hooked: [], skipped: 0, why: null };
    ['nmcr_RenderGlobal_renderClouds', 'nmcr_RenderGlobal_renderCloudsFancy'].forEach(function (name) {
      if (typeof bridge.lookup(name) !== 'function') return;
      var verdict = bridge.wrap(name, function (original) {
        return function () {
          try {
            if (run.sky.hidesClouds()) {
              state.skipped += 1;
              return undefined;
            }
          } catch (e) { /* a plan that cannot be read is not a reason to stop drawing clouds */ }
          return original.apply(null, arguments);
        };
      });
      if (verdict === 'wrapped') state.hooked.push(name);
    });
    run.cloudHook = state;
    return state;
  }

  function installDrawCapture() {
    var bridge = window.forgejsClient;
    if (!bridge || typeof bridge.wrap !== 'function') return null;
    var name = 'nmcr_Tessellator_draw';
    if (typeof bridge.lookup(name) !== 'function') {
      noteDetail('draws', 'this build has no ' + name + ' to read the geometry from');
      return null;
    }
    var state = { hooked: name, draws: 0, vertices: 0, modes: {}, strides: {}, frames: 0,
      gl: null, error: null };
    run.drawCapture = state;
    var verdict = bridge.wrap(name, function (original) {
      return function ($this) {
        var count = 0;
        var mode = 0;
        var stride = 0;
        try {
          var buffer = $this && $this.$worldRenderer;
          if (buffer) {
            count = Number(buffer.$vertexCount0) || 0;
            mode = Number(buffer.$drawMode) || 0;
            var format = buffer.$vertexFormat;
            stride = format ? Number(format.$attribStride) || 0 : 0;
          }
        } catch (error) {
          state.error = 'draws: ' + (error && error.message ? error.message : error);
        }
        if (count > 0) {
          state.draws += 1;
          state.vertices += count;
          state.modes[mode] = (state.modes[mode] || 0) + 1;
          if (stride) state.strides[stride] = (state.strides[stride] || 0) + 1;
        }
        if (!state.gl) state.gl = glVersion();
        return original($this);
      };
    });
    if (verdict !== 'wrapped') noteDetail('draws', 'the draw capture was not installed: ' + verdict);
    return verdict === 'wrapped' ? state : null;
  }

  /**
   * Which GL context the client got.
   *
   * It asks for `webgl2` and falls back to `webgl`, and the difference decides
   * whether a shader pipeline can exist here at all: multiple render targets,
   * float and depth textures, and GLSL ES 3.00 are the things deferred shading and
   * shadow passes are made of, and WebGL1 has none of them. So the version is
   * reported rather than assumed.
   */
  function glVersion() {
    var gl = null;
    try {
      gl = window.forgejsClient.lookup('nlei_PlatformRuntime_webgl');
    } catch (e) {
      return null;
    }
    if (!gl || typeof gl.getParameter !== 'function') return null;
    try {
      if (typeof window.WebGL2RenderingContext !== 'undefined'
        && gl instanceof window.WebGL2RenderingContext) return 'webgl2';
      if (typeof window.WebGLRenderingContext !== 'undefined'
        && gl instanceof window.WebGLRenderingContext) return 'webgl1';
    } catch (e) { /* a context wrapper that is not a real instance */ }
    return null;
  }

  /**
   * Hook the client's own overworld sky.
   *
   * `RenderGlobal.renderSky(float partialTicks, int pass)` is where 1.12.2 draws
   * the sky, and this build keeps it as `nmcr_RenderGlobal_renderSky`. It is a
   * resumable TeaVM function, so it is called first and unchanged, and the sky is
   * drawn only if it came back without suspending — the same bracket the HUD hook
   * uses, for the same reason.
   *
   * `nmcr_RenderGlobal_renderSky0` is a different method with a similar name, and
   * hooking it was wrong: its signature is `(WorldRenderer, float, boolean)` — the
   * *display-list builder* that compiles the sky dome into `glSkyList`, exactly
   * `RenderGlobal.renderSky(WorldRenderer, float, boolean)` in vanilla — so the
   * layers were being emitted while a list was built, not into the frame. That is a
   * sky that reports draws and never appears, which is indistinguishable on screen
   * from a pack with no sky. The per-frame method is the one with `(float, int)`.
   *
   * The layers are drawn *instead of* the client's own sky on every call of this
   * method, and the order is the format's: `blend=replace` means "this picture is
   * the sky", which cannot be under the client's dome because the dome would paint
   * over it. That the same method runs twice per frame (pass 0 for the dome, pass 1
   * for the sun and moon) is why the replacement cannot be done once and latched:
   * the second pass would paint the client's dome straight over the picture, which
   * is what "stretched out, and then the vanilla sky flashes" is. When the layers
   * draw nothing — no pack, out of its window, still decoding — the client's sky
   * runs untouched, so a pack with nothing to say for this hour still gets a
   * normal sky.
   */
  function installSkyHook() {
    var bridge = window.forgejsClient;
    if (!run.sky) return null;
    if (!bridge || typeof bridge.wrap !== 'function') {
      note('sky', 'no client bridge, so the sky cannot be drawn');
      return null;
    }
    /* Every name the method may be under: this build has `renderSky` and `renderSky0`
     * for its two overloads, and *which* of them is the per-frame one is not something
     * to assume. In the 1.8 client `renderSky(float, int)` draws the frame and
     * `renderSky0(WorldRenderer, float, boolean)` builds the lists; in the 1.12 client
     * it is the other way round — `renderSky0(float, int)` draws, and `renderSky(
     * BufferBuilder, float, int)` is the builder. A hook that guessed wrong reports
     * "wrapped" and never runs, which is exactly what a sky that does not change looks
     * like. So every name that exists is wrapped, and the panel says which one the
     * client actually called. */
    var NAMES = ['nmcr_RenderGlobal_renderSky', 'nmcr_RenderGlobal_renderSky0',
      'nmcr_RenderGlobal_renderSky1'];
    /* and every other spelling the scope actually has: the client's functions are
     * bare globals, so the scope can be asked instead of guessed at */
    try {
      Object.keys(window).forEach(function (key) {
        if (/(^|_)renderSky\d*$/.test(key) && NAMES.indexOf(key) < 0) NAMES.push(key);
      });
    } catch (e) { /* an unreadable scope is the same as no extra names */ }
    var have = NAMES.filter(function (n) { return typeof bridge.lookup(n) === 'function'; });
    if (!have.length) {
      note('sky', 'this build has no RenderGlobal.renderSky(float, int) to draw the sky from');
      return null;
    }
    var name = have[0];
    var state = { hooked: name, hook: 'wrapped', installed: [], hits: {}, asked: 0,
      layersDrawn: 0, framesDrawn: 0, pending: false, failures: 0, error: null,
      waiting: null, noClock: false, missing: null, probes: 0, lastProbe: null, passes: 0,
      builders: 0, lastPass: undefined, lastShape: null, drawing: false,
      skippedVanilla: 0, heldVanilla: 0, suspends: 0 };
    run.skyState = state;

    /**
     * Whether the argument is a vertex buffer — the one thing the display-list
     * builder takes and a frame never does.
     *
     * This client keeps TeaVM methods as functions in the client's scope, not as
     * properties on the object: `nleo_WorldRenderer` has no `begin` and no `$begin`
     * on its prototype at all (checked against the shipping client). What a buffer
     * does have is its own fields, so those are what is looked for.
     */
    function bufferLike(value) {
      if (!value || typeof value !== 'object') return false;
      try {
        if (typeof value.begin === 'function' || typeof value.$begin === 'function') return true;
        if (typeof value.pos === 'function' || typeof value.$pos === 'function') return true;
        if (typeof value.endVertex === 'function' || typeof value.$endVertex === 'function') return true;
        /* the fields the client's own `Tessellator.draw` reads off it */
        if (value.$byteBuffer !== undefined) return true;
        if (value.$vertexCount0 !== undefined) return true;
        if (value.$drawMode !== undefined && value.$vertexFormat !== undefined) return true;
      } catch (e) { /* a getter that throws is not a buffer */ }
      return false;
    }

    /**
     * Whether the call is the display-list builder rather than a frame.
     *
     * `renderSky` has two overloads and the per-frame one carries no buffer at all:
     * `(float, int)` in the 1.8 build, `($this, float, int)` in the 1.12 one. The
     * builder — `(WorldRenderer, float, boolean)` here, `(BufferBuilder, float, int)`
     * in the 1.12 build — is handed a buffer, and it is called from *inside* the
     * frame method, with `0` and `1` as its last argument. So "is one of these a
     * buffer" is the discriminator, and it does not depend on how many arguments a
     * binding takes or on where the renderer object happens to sit.
     */
    function builderCall(args) {
      for (var i = 0; i < args.length; i++) {
        if (bufferLike(args[i])) return true;
      }
      return false;
    }

    /**
     * One frame of sky, whichever binding reaches it.
     *
     * The layers draw first and the client's own sky is skipped when they did: a
     * `replace` layer cannot be under the client's dome, because the dome paints over
     * it. Arguments are forwarded exactly as they arrived — a wrapper that reshapes
     * them has already crashed this client once, in the constructor, on the other
     * overload.
     */
    function frame(original, self, args, where) {
      state.hits[where] = (state.hits[where] || 0) + 1;
      var pass = args[args.length - 1];
      var ticks = args[args.length - 2];
      state.lastPass = pass;
      state.lastShape = args.map(function (a) {
        return a === null ? 'null' : Array.isArray(a) ? 'array' : typeof a;
      }).join(' ');

      /* The display-list builder draws no sky and must be passed through exactly as
       * it arrived; it is recognised by its buffer, nothing else. */
      if (builderCall(args)) {
        state.builders = (state.builders || 0) + 1;
        return original.apply(self, args);
      }

      /* A wrapper chain (prototype entry calling the global function) is one call,
       * not two skies: the flag is only true while the draw is running. */
      if (state.drawing) return original.apply(self, args);

      /* Every call of this method draws a sky — this client runs the world render
       * twice (`renderWorldPass` for pass 0 and pass 1) and `renderSky` has no pass
       * test of its own, so the client paints its dome, sun, moon, stars and the
       * alpha sky-colour fill twice per frame. Replacing the sky therefore has to
       * happen on every one of those calls: replace it once and the second pass
       * paints the client's grey dome over the picture, which is exactly the
       * "stretched and washed out, sometimes flashing vanilla" that gets reported.
       *
       * So there is no frame tracking, no pass test and no dedupe here: if the pack
       * has a layer for this hour, it is drawn and the client's sky is skipped; if
       * it has none, the call is passed straight through and the vanilla sky runs
       * as it always did. Nothing to latch, nothing to fall out of step. */
      state.passes += 1;
      var drew = null;
      state.drawing = true;
      try {
        drew = drawCustomSky(ticks);
      } catch (error) {
        /* a throwing sky is turned off, not retried every frame */
        state.error = 'sky: ' + (error && error.message ? error.message : error);
        note('sky', state.error);
        run.sky.setEnabled(false);
      } finally {
        state.drawing = false;
      }
      /* The client's own sky is not called when the pack has one for this hour.
       *
       * Not only when a layer *drew*: a texture still decoding, or a call that ran
       * out of the client's frame budget, would otherwise hand the frame back to the
       * vanilla sky — and the vanilla sky does not merely fill the gap, it paints a
       * solid dome over the picture the previous call of this same frame already
       * put there. That is the wash and the flashing: the pack's sky is underneath,
       * and the dome is on top of it every other call. A layer that cannot draw at
       * all (its picture is missing) is not in `wanted`, so a broken pack still gets
       * a normal sky rather than an empty one. */
      if (drew && drew.drawn > 0) {
        state.skippedVanilla = (state.skippedVanilla || 0) + 1;
        return undefined;
      }
      if (drew && drew.wanted > 0) {
        state.heldVanilla = (state.heldVanilla || 0) + 1;
        return undefined;
      }
      return original.apply(self, args);
    }

    /* Three bindings for one method, and only one of them is what this build's frame
     * actually calls. Hooking the global name is not enough on its own: the client's
     * virtual dispatch reads the prototype entry, which is a different function, and a
     * wrapper on the wrong one reports "wrapped" while never running. All of them are
     * installed, and the panel says which ones were hit — that is the measurement, not
     * a guess about which name the client uses. */
    function install(label, wrapIt, quiet) {
      var verdict = 'not tried';
      try { verdict = wrapIt(); } catch (e) { verdict = 'threw: ' + (e && e.message ? e.message : e); }
      if (verdict === 'wrapped') state.installed.push(label);
      else if (!quiet) state.missed = (state.missed ? state.missed + ', ' : '') + label + ': ' + verdict;
      return verdict === 'wrapped';
    }

    /* Every name the method may be under: this build has `renderSky` and
     * `renderSky0` for its two overloads, and which of them is the per-frame one is
     * not something to assume — a build that names the builder `renderSky` and the
     * frame `renderSky0` looks exactly like the reverse from here. All of them are
     * wrapped, in both the scope-level and the prototype form, and the ones that are
     * never called simply never count a hit. */
    have.forEach(function (global) {
      var label = global.replace('nmcr_RenderGlobal_', 'global.');
      install(label, function () {
        return bridge.wrap(global, function (original) {
          return function () {
            return frame(original, null, Array.prototype.slice.call(arguments), label);
          };
        });
      });
    });
    if (typeof bridge.wrapMethod === 'function') {
      ['$renderSky', '$renderSky0', '$renderSky1', '$renderSky2'].forEach(function (key) {
        install('prototype.' + key, function () {
          return bridge.wrapMethod('nmcr_RenderGlobal', key, function (original) {
            return function () {
              return frame(original, this, Array.prototype.slice.call(arguments), 'prototype.' + key);
            };
          });
        }, true);
      });
    }
    if (!state.installed.length) {
      state.hook = 'nothing could be wrapped';
      note('sky', 'the sky hook was not installed: ' + state.hook);
      return null;
    }
    state.hook = state.installed.join(', ');
    return state;
  }

  /** A monotonic clock, or the wall one on a browser without `performance`. */
  function nowMs() {
    return (window.performance && typeof performance.now === 'function')
      ? performance.now() : Date.now();
  }

  /**
   * What the frame actually costs, kept where the panel can read it.
   *
   * The client has its own counter (`Minecraft.debugFPS`) and the launcher shows it,
   * but a single number cannot tell "the game is slow" from "something we do is
   * slow" — and every round of this so far has been an argument about which. So both
   * are measured here: the interval between frames, and the milliseconds inside our
   * own handlers. If the client's number and the interval agree while our cost is
   * small, the frame is the client's; if our cost is large, it is ours.
   */
  function noteFrame(phase, cost) {
    var now = nowMs();
    if (!run.frameSamples) run.frameSamples = [];
    if (phase === 'pre') {
      var last = run.lastFrameAt || 0;
      run.lastFrameAt = now;
      run.frames = (run.frames || 0) + 1;
      if (last) {
        var dt = now - last;
        if (dt > 0 && dt < 2000) {
          run.frameSamples.push(dt);
          if (run.frameSamples.length > 240) run.frameSamples.shift();
        }
      }
    }
    if (typeof cost === 'number' && cost >= 0) {
      run.hookCost = (run.hookCost || 0) + cost;
      run.hookCosts = (run.hookCosts || 0) + 1;
    }
  }

  /**
   * The frame, described: the client's own FPS, ours, the spread, our own share.
   *
   * `client` is `null` on a build whose counter is not a scope variable, and the
   * panel says so rather than showing our number as if it were the client's.
   */
  /**
   * Name the frames that take too long, from inside the page.
   *
   * Every measurement so far has said the same thing from a different angle — the frame
   * is long, the JavaScript we can see is short — because the time is inside a task
   * that no instrument of ours was sitting in. Chrome's long-animation-frame entries
   * carry the scripts that ran in the frame, with their names, so this does not need
   * DevTools and does not need anybody to reproduce anything: it reports the client's
   * own functions by name, worst first, as they happen.
   *
   * Where the API is missing, a watchdog measures how late a 50 ms timer fires, which is
   * the same "the main thread was busy" fact without the name.
   */
  /**
   * Which piece of hardware, or which piece of software, is drawing the game.
   *
   * A frame that costs 220 ms with 22 ms of JavaScript in it, on hardware that can run
   * anything, has one unexamined explanation: WebGL is not on the hardware. Chrome falls
   * back to a software rasteriser (SwiftShader) when the GPU process is unavailable,
   * blocklisted, or when hardware acceleration is off, and in that mode every pass costs
   * tens of milliseconds, resolution changes barely help, and nothing that is fixed in
   * JavaScript can move the number at all.
   *
   * The renderer string says which of those it is, so it is read from the client's own
   * context and shown, once, in the panel and the console.
   */
  function readGpu() {
    var bridge = window.forgejsClient || null;
    var gl = null;
    var names = ['nlei_PlatformOpenGL_ctx', 'nleit_WebGLBackBuffer_ctx'];
    for (var i = 0; i < names.length && !gl; i++) {
      try {
        if (bridge && typeof bridge.lookup === 'function') gl = bridge.lookup(names[i]);
      } catch (e) { gl = null; }
    }
    if (!gl) {
      try {
        var probe = document.createElement('canvas');
        gl = probe.getContext('webgl2') || probe.getContext('webgl');
      } catch (e) { gl = null; }
    }
    if (!gl || typeof gl.getParameter !== 'function') {
      run.gpu = { error: 'no WebGL context to ask' };
      return null;
    }
    var renderer = null;
    var vendor = null;
    try {
      var info = gl.getExtension('WEBGL_debug_renderer_info');
      if (info) {
        renderer = gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
        vendor = gl.getParameter(info.UNMASKED_VENDOR_WEBGL);
      }
      if (!renderer) renderer = gl.getParameter(gl.RENDERER);
      if (!vendor) vendor = gl.getParameter(gl.VENDOR);
    } catch (e) {
      run.gpu = { error: e && e.message ? e.message : String(e) };
      return null;
    }
    var text = String(renderer || 'unknown');
    var software = /swiftshader|llvmpipe|softwarerasterizer|microsoft basic render|angle \(google, vulkan 1\.\d+ \(swiftshader/i.test(text);
    run.gpu = { vendor: String(vendor || ''), renderer: text, software: software };
    var key = 'gpu:' + text;
    if (run.gpuNoted !== key) {
      run.gpuNoted = key;
      if (window.console && typeof console.log === 'function') {
        console.log('[forgejs] WebGL renderer: ' + text + (software
          ? '  (software rasteriser: nothing drawn here runs on the GPU)'
          : ''));
      }
    }
    return run.gpu;
  }

  function watchLongFrames() {
    if (run.longFrameWatching) return;
    run.longFrameTotals = run.longFrameTotals || {};
    run.longFrameReports = run.longFrameReports || 0;
    var report = function (entry) {
      var name = 'unattributed';
      var detail = '';
      var scripts = entry.scripts || [];
      var worst = null;
      for (var j = 0; j < scripts.length; j++) {
        var script = scripts[j];
        if (!worst || (script.duration || 0) > (worst.duration || 0)) worst = script;
      }
      if (worst) {
        name = worst.sourceFunctionName || worst.invoker || 'anonymous';
        if (worst.invoker && worst.invoker !== name) detail = ' via ' + worst.invoker;
        if (worst.sourceURL) detail += ' @ ' + String(worst.sourceURL).replace(/^.*\//, '');
      }
      var bucket = run.longFrameTotals[name] || (run.longFrameTotals[name] = { count: 0, worst: 0, total: 0 });
      bucket.count += 1;
      bucket.total += entry.duration || 0;
      if ((entry.duration || 0) > bucket.worst) bucket.worst = entry.duration || 0;
      run.longFrameList = Object.keys(run.longFrameTotals).map(function (key) {
        var item = run.longFrameTotals[key];
        return { name: key, count: item.count, worst: Math.round(item.worst), total: Math.round(item.total) };
      }).sort(function (a, b) { return b.total - a.total; }).slice(0, 6);
      /* the browser console is where a player already looks; three of each is enough to
       * identify a culprit without burying anything */
      if (bucket.count <= 3 && window.console && typeof console.log === 'function') {
        console.log('[forgejs] long frame ' + Math.round(entry.duration || 0) + ' ms — ' + name + detail);
      }
      run.longFrameReports += 1;
    };
    try {
      if (typeof PerformanceObserver === 'function') {
        var observer = new PerformanceObserver(function (list) {
          var entries = list.getEntries();
          for (var i = 0; i < entries.length; i++) {
            if ((entries[i].duration || 0) >= 80) report(entries[i]);
          }
        });
        observer.observe({ type: 'long-animation-frame', buffered: true });
        run.longFrameWatching = 'long-animation-frame';
        return;
      }
    } catch (e) {
      run.longFrameWhy = e && e.message;
    }
    /* no long-animation-frame: at least say when and how long the thread was blocked */
    try {
      var last = nowMs();
      var watchdog = setInterval(function () {
        var now = nowMs();
        var late = now - last - 50;
        last = now;
        if (late >= 80) {
          report({ duration: late + 50, scripts: [] });
        }
      }, 50);
      if (watchdog && watchdog.unref) watchdog.unref();
      run.longFrameWatching = 'watchdog';
    } catch (e) {
      run.longFrameWatching = false;
    }
  }

  function frameStats() {
    var client = null;
    try {
      var name = ((run.classTable && run.classTable['net.minecraft.client.Minecraft'])
        || 'nmc_Minecraft') + '_debugFPS';
      var value = window.forgejsClient && window.forgejsClient.lookup
        ? window.forgejsClient.lookup(name) : null;
      if (typeof value === 'number') client = value;
    } catch (e) { client = null; }
    var heap = null;
    try {
      if (window.performance && performance.memory) {
        heap = Math.round(performance.memory.usedJSHeapSize / 1048576);
      }
    } catch (e) { heap = null; }
    var samples = run.frameSamples || [];
    var out = { client: client === 0 ? null : client, counterIdle: client === 0,
      clock: run.presentClock ? 'flipBuffer' : (run.presentClockWhy || 'none'),
      heap: heap, frames: run.frames || 0, samples: samples.length,
      ourMs: run.hookCosts ? run.hookCost / run.hookCosts : 0,
      renderScale: run.renderScale || null };
    if (!samples.length) return out;
    var sum = 0;
    var worst = 0;
    for (var i = 0; i < samples.length; i++) {
      sum += samples[i];
      if (samples[i] > worst) worst = samples[i];
    }
    out.ms = sum / samples.length;
    out.fps = out.ms > 0 ? 1000 / out.ms : 0;
    out.worst = worst;
    out.gpu = run.gpu || null;
    out.longFrames = run.longFrameList || [];
    out.longFrameClock = run.longFrameWatching || false;
    out.presentPath = run.presentPathWhy || null;
    out.hiddenPathBlocked = run.alwaysRenderingInstalled === true;
    try {
      var screens = (window.forgejsClient && window.forgejsClient.screens) || null;
      out.screens = screens ? {
        startupProfileSkipped: screens.skipped | 0,
        skipInstalled: screens.hooked === 'wrapped',
        opened: screens.opened | 0,
        lastOpened: screens.hosted || null,
        error: screens.error || null
      } : null;
    } catch (e) { out.screens = null; }
    if (run.presentCosts) out.presentMs = run.presentCost / run.presentCosts;
    if (run.sleeps) {
      out.sleepAskedMs = run.sleepAsked / run.sleeps;
      out.sleepMaxMs = run.sleepMax || 0;
      if (run.sleepLanded) out.sleepLateMs = run.sleepActual / run.sleepLanded;
    }
    var busy = run.busySamples || [];
    if (busy.length) {
      var busySum = 0;
      for (var b = 0; b < busy.length; b++) busySum += busy[b];
      out.busyMs = busySum / busy.length;
    }
    return out;
  }

  /**
   * Render at a fraction of the display's pixel ratio.
   *
   * The client sizes its canvas from `window.devicePixelRatio` every frame
   * (`PlatformInput.update0`), so this is the one rendering knob that can be turned
   * without touching the client: it is read again on the next frame, and the CSS size
   * is left alone, so the picture is scaled rather than cropped. 1 is native; below 1
   * trades sharpness for fragments. `null` gives the browser's real value back.
   */
  function setRenderScale(scale) {
    if (scale === null || scale === undefined) {
      try { delete window.devicePixelRatio; } catch (e) { /* not ours to remove */ }
      run.renderScale = null;
      return null;
    }
    var value = Number(scale);
    if (!isFinite(value) || value <= 0) return run.renderScale || null;
    value = Math.max(0.25, Math.min(4, value));
    try {
      Object.defineProperty(window, 'devicePixelRatio', {
        configurable: true, enumerable: true, get: function () { return value; }
      });
    } catch (e) { return run.renderScale || null; }
    run.renderScale = value;
    return value;
  }

  /**
   * How much of each frame the browser spends running JavaScript before our callback.
   *
   * A frame that is slow because of JavaScript and a frame that is slow because it is
   * waiting for the GPU look identical from FPS alone, and that is the difference
   * between a patch and a dead end. `requestAnimationFrame` hands its callback the
   * frame's start time, so `now - timestamp` at the top of a callback registered after
   * the client's own is the JavaScript time already spent in that frame — the game's
   * work plus whatever the browser did before it. If that is a few milliseconds while
   * the frame interval is 50, the main thread is not the cost: the wait is downstream.
   */
  function watchBusy() {
    if (run.busyWatching) return;
    if (typeof requestAnimationFrame !== 'function') return;
    run.busyWatching = true;
    run.busySamples = run.busySamples || [];
    var step = function (stamp) {
      try {
        var spent = nowMs() - stamp;
        if (spent >= 0 && spent < 2000) {
          run.busySamples.push(spent);
          if (run.busySamples.length > 240) run.busySamples.shift();
        }
      } catch (e) { /* a clock that cannot be read is not a frame */ }
      try { requestAnimationFrame(step); } catch (e) { run.busyWatching = false; }
    };
    requestAnimationFrame(step);
  }

  /**
   * A clock that does not depend on the mods, the HUD, or the client's debug counter.
   *
   * `flipBuffer` is called exactly once per presented frame, at the end of one
   * (`PlatformInput.update0`, case 3). Wrapping it is therefore the frame boundary
   * itself: interval, worst frame and frame rate come from there whether or not a
   * mod's overlay is installed, and whether or not `Minecraft.debugFPS` is being
   * maintained (it reads 0 unless the client's own F3 screen has run).
   */
  function installPresentClock() {
    var bridge = window.forgejsClient || null;
    if (!bridge || typeof bridge.wrap !== 'function') return false;
    if (run.presentClock) return true;
    var verdict = 'not tried';
    try {
      verdict = bridge.wrap('nleit_WebGLBackBuffer_flipBuffer', function (original) {
        return function () {
          var startedAt = nowMs();
          var out = original.apply(this, arguments);
          var spent = nowMs() - startedAt;
          if (spent >= 0 && spent < 5000) {
            run.presentCost = (run.presentCost || 0) + spent;
            run.presentCosts = (run.presentCosts || 0) + 1;
          }
          noteFrame('pre');
          return out;
        };
      });
    } catch (e) {
      verdict = 'threw: ' + (e && e.message ? e.message : e);
    }
    run.presentClock = verdict === 'wrapped';
    run.presentClockWhy = verdict;
    return run.presentClock;
  }

  /**
   * What the frame pacer asks the browser for, and what it actually gets.
   *
   * The client paces itself with `Thread.sleep`: `PlatformRuntime.sleep0` hands the delay
   * to `otp_Platform_schedule`, which is a `setTimeout`. A frame that takes 200 ms while
   * only 20 ms of it is JavaScript is either a pacer that asked for 200 ms, or a browser
   * that gave a 10 ms timer 200 ms. Those have different fixes, so both numbers are kept.
   */
  function installSleepClock() {
    var bridge = window.forgejsClient || null;
    if (!bridge || typeof bridge.wrap !== 'function') return false;
    if (run.sleepClock) return true;
    var verdict = 'not tried';
    try {
      verdict = bridge.wrap('otp_Platform_schedule', function (original) {
        return function (handler, millis) {
          var asked = Number(millis);
          if (!isFinite(asked)) asked = 0;
          run.sleepAsked = (run.sleepAsked || 0) + asked;
          run.sleeps = (run.sleeps || 0) + 1;
          if (asked > (run.sleepMax || 0)) run.sleepMax = asked;
          var startedAt = nowMs();
          var wrapped = typeof handler === 'function' ? handler : null;
          if (wrapped) {
            /* the handler object is a Java object the runtime launches; its `run` is what
             * the launch calls, so timing it measures the delay the browser added */
          }
          var id = original.apply(this, arguments);
          var scheduledAt = startedAt;
          setTimeout(function () {
            if (run.sleeps) run.sleepActual = (run.sleepActual || 0) + (nowMs() - scheduledAt - asked);
            run.sleepLanded = (run.sleepLanded || 0) + 1;
          }, Math.max(0, asked));
          return id;
        };
      });
    } catch (e) {
      verdict = 'threw: ' + (e && e.message ? e.message : e);
    }
    run.sleepClock = verdict === 'wrapped';
    run.sleepClockWhy = verdict;
    return run.sleepClock;
  }

  /**
   * Draw straight into the canvas, and stop copying a framebuffer nothing draws into.
   *
   * This build never renders into the default framebuffer: `wglBindFramebuffer(target, null)`
   * does not unbind, it binds `PlatformRuntime.mainFramebuffer`, because that is the
   * client's idea of "the screen". Every frame is then composited by hand: `flipBuffer`
   * binds a read framebuffer, blits the whole surface to the canvas with
   * `blitFramebuffer`, and binds the framebuffer back.
   *
   * That copy is a full surface of fragments per frame — a second pass over every pixel
   * the world just drew — and it exists only because the client was written to have an
   * explicit back buffer. A canvas already has one: the browser composites it for free.
   * So the null bind is pointed at the canvas, and the copy is skipped. Render-to-texture
   * is untouched: those passes bind a real FramebufferGL, not null.
   */
  /**
   * Trade resolution for frames only when the trade actually pays.
   *
   * Resolution is the one lever that helps when the cost is fragments per frame, which is
   * what a deferred frame is made of — and it is worthless when the cost is anywhere else.
   * So it is never assumed: the interval is measured, one step is taken, and it is measured
   * again. If the step bought less than a tenth of the frame it is undone and the walk stops
   * for the session. A softer picture is only worth having when it is visibly faster, and
   * every further step has to justify itself against the interval the last one left behind.
   */
  function installAdaptiveScale() {
    if (run.adaptiveScaleInstalled) return;
    run.adaptiveScaleInstalled = true;
    if (run.adaptiveScale === false) return;
    var current = function () {
      return run.renderScale === null || run.renderScale === undefined ? 1 : run.renderScale;
    };
    var trial = null;
    var step = function () {
      try {
        if (run.adaptiveScale === false) return;
        var stats = run.frameStats ? run.frameStats() : null;
        var ms = stats && stats.samples >= 60 ? stats.ms : null;
        if (ms === null) {
          run.adaptiveTimer = setTimeout(step, 3000);
          /* a sandbox that never draws keeps this poll alive forever: it must not
           * hold the process open (the browser has no `unref`, so guard it) */
          if (run.adaptiveTimer && run.adaptiveTimer.unref) run.adaptiveTimer.unref();
          return;
        }
        if (trial) {
          if (ms < trial.before * 0.9) {
            run.adaptiveWins = (run.adaptiveWins || 0) + 1;
            trial = null;
          } else {
            setRenderScale(trial.scale);
            run.adaptiveScale = false;
            run.adaptiveStopped = true;
            run.adaptiveWhy = 'resolution was not the cost ('
              + Math.round(trial.before) + ' ms -> ' + Math.round(ms) + ' ms): scaling stopped';
            if (window.console && typeof console.log === 'function') {
              console.log('[forgejs] ' + run.adaptiveWhy);
            }
            return;
          }
        }
        if (!run.adaptiveStopped && ms > 45 && current() > 0.51) {
          var next = Math.max(0.5, Math.round(current() * 0.85 * 100) / 100);
          if (next < current()) {
            trial = { before: ms, scale: current() };
            setRenderScale(next);
            if (window.console && typeof console.log === 'function' && !run.adaptiveNoted) {
              run.adaptiveNoted = true;
              console.log('[forgejs] frame is ' + Math.round(ms) + ' ms; trying ' + next
                + ' render scale to see whether fragments are the cost');
            }
          }
        }
      } catch (e) { /* a scale that cannot be read is not a frame */ }
      run.adaptiveTimer = setTimeout(step, 5000);
    };
    step();
  }

  /**
   * Why the client cannot draw straight into the canvas, recorded once.
   *
   * The page asks for its context with `depth: false` — no depth buffer on the canvas at
   * all — and the back buffer it renders into carries a DEPTH_COMPONENT16 renderbuffer.
   * That is what makes the framebuffer necessary rather than wasteful: without it there is
   * no depth test, so this client draws its world into a framebuffer and copies the colour
   * out on purpose. Anything that renders to the canvas instead loses the depth test and
   * draws terrain in the wrong order, which looks like the cost of a copy being saved and
   * is not.
   */
  /**
   * Never let the client fall into its "the document is hidden" frame path.
   *
   * The frame pump asks the document whether it is visible:
   *
   *     if (!getVisibilityState(document)) { syncTimer = 0.0; $fpsLimit = 50; sleep(50); }
   *
   * That is a 50 ms sleep per frame — a hard ceiling of 20 frames a second, plus whatever the
   * frame itself costs. It is meant for a tab nobody is looking at. But `visibilityState` is
   * not "is the player watching": a popup window that opened behind another window, a window
   * the compositor considers occluded, or a remote session all report `hidden` while the game
   * is being played and looks perfectly fine — and then every frame carries a 50 ms sleep,
   * which reads as "it starts at 60 and settles at 12" and is unaffected by every setting,
   * every server and every rendering change.
   *
   * So the answer is fixed at visible. The cost is that a minimised window keeps drawing; the
   * alternative cost was 80% of the frame spent asleep while the player was looking at it.
   */
  function installAlwaysRendering() {
    var bridge = window.forgejsClient || null;
    if (!bridge || typeof bridge.wrap !== 'function') return false;
    if (run.alwaysRenderingInstalled) return true;
    var verdict = 'not tried';
    try {
      verdict = bridge.wrap('nlei_PlatformInput_getVisibilityState$js_body$_28', function () {
        return function () { return true; };
      });
    } catch (e) {
      verdict = 'threw: ' + (e && e.message ? e.message : e);
    }
    run.alwaysRenderingInstalled = verdict === 'wrapped';
    run.alwaysRenderingWhy = verdict;
    return run.alwaysRenderingInstalled;
  }

  function installPresentPath() {
    var bridge = window.forgejsClient || null;
    if (!bridge || typeof bridge.lookup !== 'function') return false;
    var depth = null;
    try {
      var gl = bridge.lookup('nlei_PlatformOpenGL_ctx');
      if (gl && typeof gl.getContextAttributes === 'function') {
        var attrs = gl.getContextAttributes();
        depth = attrs ? attrs.depth === true : null;
      }
    } catch (e) { depth = null; }
    run.presentPathWhy = depth === false
      ? 'canvas has no depth buffer; the client draws into its own framebuffer on purpose'
      : (depth === true ? 'canvas has a depth buffer' : 'depth attribute not readable');
    return true;
  }

  function installFrameHook(runtime) {
    var bridge = window.forgejsClient || null;
    if (!bridge || typeof bridge.hookFrame !== 'function') {
      note('frame', 'no client bridge, so no per-frame hook');
      return null;
    }
    var jsClass = run.classTable && run.classTable['net.minecraft.client.gui.GuiIngame'];
    if (!jsClass) {
      note('frame', 'the client has no GuiIngame class to hook');
      return null;
    }
    run.frameHookClass = jsClass;
    run.frameSamples = run.frameSamples || [];
    run.frameStats = frameStats;
    run.setRenderScale = setRenderScale;
    /**
     * Open one of the client's own screens by name, from the page.
     *
     * The client's menu classes are resolvable: GuiOptions, GuiVideoSettings, GuiControls,
     * GuiLanguage, GuiCustomizeSkin, GuiMultiplayer, GuiMainMenu, and the profile editor it no
     * longer shows at startup. The request is answered at the end of the next frame, on the
     * game's own thread, because a screen's constructor is resumable and TeaVM only resumes work
     * started there. Anything a click handler could open, this can open.
     */
    run.openScreen = function (name) {
      if (!bridge || typeof bridge.openScreen !== 'function') return 'no client bridge';
      var queued = bridge.openScreen(name);
      if (!queued) note('screen', 'no screen named ' + name);
      return queued ? 'queued ' + name : 'no screen named ' + name;
    };
    watchBusy();
    /* the launcher may have decided this before the client booted */
    if (typeof window.__forgejsRenderScale === 'number') setRenderScale(window.__forgejsRenderScale);

    /**
     * One half of Forge's food event: `Pre` before the client draws the row,
     * `Post` after it.
     *
     * The split is the difference between the mod's two draws landing where it
     * puts them and both landing in front of everything: the exhaustion
     * underlay belongs *behind* the hunger icons, and the saturation/value overlay
     * in front. Firing both at the end of the frame — which one hook on the whole
     * overlay can only do — draws the underlay over the icons instead.
     */
    function postHalf(type, resolution, partialTicks) {
      var elementType = runtime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'];
      runtime.bus.postFromClient(runtime.makeEvent(type, {
        elementType: elementType.FOOD, partialTicks: partialTicks || 0, resolution: resolution
      }));
    }

    /* record what the mod draws through the client, so a frame that drew nothing
     * and a frame that drew off-screen can be told apart in the report */
    if (bridge && typeof bridge.hookDrawTrace === 'function') {
      run.drawTrace = bridge.hookDrawTrace();
    }

    window.forgejsRenderHalf = function (phase, resolution, partialTicks) {
      if (run.frameFailures >= 3) return;
      var startedAt = nowMs();
      try {
        var tracing = bridge && typeof bridge.startTrace === 'function';
        if (tracing) bridge.startTrace();
        postHalf(phase === 'pre' ? 'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre'
          : 'net.minecraftforge.client.event.RenderGameOverlayEvent$Post', resolution, partialTicks);
        if (tracing) run['draws_' + phase] = bridge.stopTrace();
        run['half_' + phase] = (run['half_' + phase] || 0) + 1;
      } catch (error) {
        if (error && error.nullReceiver) return;
        if (error && error.pending) { run.texturePending = error.texture; return; }
        run.frameFailures = (run.frameFailures || 0) + 1;
        run.halfError = phase + ': ' + ((error && error.message) ? error.message : String(error));
        if (run.frameFailures === 1) note('render', 'the ' + phase + ' half stopped: ' + run.halfError);
        run.wanted = runtime.client.wanted();
        run.unbound = runtime.unbound();
      } finally {
        /* the `pre` half is the frame's own clock: it runs once per frame, before
         * the client has drawn anything. `post` only adds to the cost total. */
        noteFrame(phase, nowMs() - startedAt);
      }
    };

    window.forgejsRenderFrame = function (gui, partialTicks) {
      if (run.frameFailures >= 3) return;
      /* the client ticks its own keybinds every frame; the mod's are ticked here,
       * so `isPressed()` is an edge and `isKeyDown()` is this frame's truth */
      tickKeybinds(runtime);
      var mc = clientInstance();
      if (!mc || !mc.$scaledResolution || !mc.$player) return;
      var resolution = resolutionFrom(mc);
      if (!resolution) return;
      try {
        postOverlay(runtime, resolution, partialTicks);
        run.frames = (run.frames || 0) + 1;
        if (run.stage !== 'render' || !run.ok) {
          note('render', 'the overlay handler ran on frame ' + run.frames);
        }
        run.stage = 'render';
        run.waitingFor = null;
        run.texturePending = null;
        /* a frame that drew is the latest word: an earlier miss that the game has
         * since answered is not what the menu should say */
        run.error = null;
        run.notYet = null;
        run.ok = true;
      } catch (error) {
        if (error && error.nullReceiver) {
          /* the client has not made that object yet (a world is loading, or one is
           * being torn down): the frame has nothing to draw and the next one will */
          run.notYet = error.message.replace(/^runtime: /, '');
          if (!run.notYetNote) {
            note('render', 'skipping a frame: ' + run.notYet);
            run.notYetNote = true;
          }
          return;
        }
        if (error && error.pending) {
          /* the texture is being uploaded: this frame had nothing to draw with, and
           * the next one will — not a failure, and not something to give up on */
          run.texturePending = error.texture;
          if (!run.textureNote) {
            note('render', 'the overlay is ready; ' + error.texture + ' is uploading');
            run.textureNote = true;
          }
          return;
        }
        run.frameFailures = (run.frameFailures || 0) + 1;
        fail('render', error);
        run.wanted = runtime.client.wanted();
        run.unbound = runtime.unbound();
        if (run.frameFailures >= 3) note('render', 'giving up on the frame hook after ' + run.frameFailures + ' failures');
      }
    };
    /* Forge's seam is the food row, not the whole overlay: renderPlayerStats is
     * the pass that draws it, and a wrapper around that pass can fire Pre before
     * the client's own draw and Post after it. The whole-overlay hook stays as the
     * fallback for a build without that pass — one event instead of two, said so
     * in the menu rather than silently drawing in the wrong order. */
    if (typeof bridge.hookStats === 'function') {
      var statsName = jsClass + '_renderPlayerStats';
      /* the frame's own ScaledResolution, the object the client was handed: the
       * mod calls getScaledWidth/Height on it, so it has to be the client's */
      var frameResolution = function (resolution) {
        var r = bridge.resolutionOf ? bridge.resolutionOf(resolution) : null;
        if (r && r.resolution) return r.resolution;
        return resolutionFrom(clientInstance()) || resolution;
      };
      var pair = bridge.hookStats(statsName,
        function (gui, resolution) {
          window.forgejsRenderHalf('pre', frameResolution(resolution), 1);
        },
        function (gui, resolution) {
          window.forgejsRenderHalf('post', frameResolution(resolution), 1);
          if (!run.frames) note('render', 'the mod ran between the client\'s own HUD passes');
          run.frames = (run.frames || 0) + 1;
          run.stage = 'render';
          run.waitingFor = null;
          run.texturePending = null;
          run.error = null;
          run.notYet = null;
          run.ok = true;
        });
      if (pair === 'wrapped') {
        run.frameHook = 'renderPlayerStats (Pre and Post split)';
        note('frame', pair + ' (' + statsName + '): Pre before the food row, Post after it');
        return pair;
      }
      note('frame', 'no stats pass (' + pair + '), falling back to the whole overlay');
    }
    var verdict = bridge.hookFrame(jsClass + '_renderGameOverlay');
    run.frameHook = verdict;
    note('frame', verdict + ' (' + jsClass + '_renderGameOverlay)');
    return verdict;
  }

  /**
   * One tick of the mod's keybinds.
   *
   * Runs before the frame's handlers rather than after, because a key pressed this
   * frame is exactly what those handlers are supposed to see. Cheap and guarded:
   * a key state the client cannot answer reads as not held, and the count of
   * bindings is reported once so the Mods menu can show them.
   */
  function tickKeybinds(runtime) {
    if (!runtime || !runtime.keybinds) return 0;
    var count = runtime.keybinds.count();
    if (!count) return 0;
    try {
      runtime.keybinds.tick();
    } catch (error) {
      if (!run.keybindError) {
        run.keybindError = String(error && error.message || error);
        note('keybinds', 'the tick failed: ' + run.keybindError);
      }
      return 0;
    }
    if (!run.keybinds) {
      run.keybinds = { count: count, rows: runtime.keybinds.rows() };
      note('keybinds', count + ' binding' + (count === 1 ? '' : 's') + ' registered by the jar');
    }
    return count;
  }

  /**
   * Forge's tooltip event, at the point the client has finished its own box.
   *
   * The epilogue wraps `GuiScreen.renderToolTip` (which is handed the ItemStack)
   * and `GuiScreen.drawHoveringText` (which draws the box) and calls this with
   * both. Posting here is what makes `RenderTooltipEvent$PostText` real for a mod:
   * A food mod's handler reads the stack, decides whether it is food, and draws its
   * own hunger/saturation numbers under the box the client drew.
   *
   * Guarded like the frame hook: a mod that throws on one tooltip must not take
   * the tooltip down, and the reason is kept for the menu rather than swallowed.
   */
  function installTooltipHook(runtime) {
    var bridge = window.forgejsClient || null;
    if (!bridge || typeof bridge.hookTooltip !== 'function') {
      run.tooltipHook = 'no client bridge';
      return null;
    }
    try {
      run.tooltipHook = bridge.hookTooltip();
    } catch (error) {
      run.tooltipHook = 'hook failed';
      run.tooltipError = String(error && error.message || error);
      return null;
    }
    note('tooltip', String(run.tooltipHook));
    window.forgejsRenderTooltip = function (stack, lines, x, y, width, height, font) {
      if ((run.tooltipFailures || 0) >= 3) return;
      try {
        runtime.bus.postFromClient(runtime.makeEvent('net.minecraftforge.client.event.RenderTooltipEvent$PostText', {
          stack: stack, lines: lines, x: x, y: y, width: width, height: height, font: font || null
        }));
        run.tooltips = (run.tooltips || 0) + 1;
        /* A box nobody's lines changed is the client's own tooltip: the note
         * belongs to a listener that actually edited the list. */
        var changed = false;
        try { changed = !!(bridge.tooltipState && bridge.tooltipState().changed); } catch (e) { /* no state yet */ }
        if (!run.tooltipOk && changed) note('tooltip', 'the mod drew on a tooltip (' + x + ',' + y + ' ' + width + 'x' + height + ')');
        if (changed) run.tooltipOk = true;
        run.tooltipError = null;
      } catch (error) {
        if (error && error.nullReceiver) return;      /* the client has no such object yet */
        run.tooltipFailures = (run.tooltipFailures || 0) + 1;
        run.tooltipError = (error && error.message) ? error.message : String(error);
        if (run.tooltipFailures === 1) note('tooltip', 'the tooltip handler stopped: ' + run.tooltipError);
        if (run.tooltipFailures >= 3) note('tooltip', 'giving up on the tooltip hook after ' + run.tooltipFailures + ' failures');
      }
    };
    return run.tooltipHook;
  }

  /**
   * Forge ticks follow the native game loop, including its pause and resume behavior.
   */
  function installTick(runtime) {
    run.ticks = 0;
    function tick(phase) {
      try {
        runtime.nativeTick(phase);
        if (phase === 'END') run.ticks++;
      } catch (error) {
        if (error && error.nullReceiver) return;
        run.tickError = error && error.message ? error.message : String(error);
        if (!run.tickNote) { note('tick', run.tickError); run.tickNote = true; }
      }
    }
    var bridge = window.forgejsClient;
    if (bridge && bridge.installForgeLifecycle && bridge.installForgeLifecycle(runtime, tick)) {
      run.nativeTicks = true;
    } else {
      run.tickNote = 'native client tick unavailable';
    }
  }

  /**
   * The loader's line on the title screen.
   *
   * A modded 1.12.2 title screen says which loader is running and how many mods it
   * read, and that line is the only place the answer is visible without opening a
   * menu. This is the port's own line — not a mod's — so the number is the mods the
   * launcher handed over and the name is this port's.
   */
  function installTitleLine(runtime) {
    var bridge = window.forgejsClient || null;
    if (!bridge || typeof bridge.hookTitleLine !== 'function') {
      run.titleLine = null;
      return null;
    }
    var mods = 0;
    try { mods = (window.__forgejsMods || []).length; } catch (error) { mods = 0; }
    var version = (cfg && cfg.version) || window.__forgejsVersion || '1.0.0';
    var text = 'ForgeJS ' + version + ' (' + mods + (mods === 1 ? ' mod installed)' : ' mods installed)');
    run.titleLine = text;
    try {
      bridge.setTitleLine(text);
      run.titleLineHook = bridge.hookTitleLine();
      note('title', String(run.titleLineHook) + ': ' + text);
    } catch (error) {
      run.titleLineHook = 'failed';
      run.titleLineError = String(error && error.message || error);
    }
    return run.titleLineHook;
  }

  /* a half of Forge's food event that threw: the epilogue catches it inside the
   * client so the frame survives, and this is where it becomes visible */
  window.forgejsStatsError = function (phase, error) {
    if (error && error.nullReceiver) return;
    run.halfError = phase + ': ' + ((error && error.message) ? error.message : String(error));
    if (!run.halfNote) {
      note('render', 'the ' + run.halfError);
      run.halfNote = true;
    }
  };

  function probeHud(runtime, attempt) {
    var mc = clientInstance();
    run.instance = !!mc;
    var resolution = resolutionFrom(mc);
    run.resolution = resolution
      ? [resolution.getScaledWidth(), resolution.getScaledHeight(), resolution.getScaleFactor()]
      : null;
    run.player = !!(mc && mc.$player);

    if (resolution && !run.player) {
      /* the HUD can be measured before a world exists, but the overlay's handlers
       * ask the player for things: that is "not yet", not a failure */
      run.waitingFor = 'a running game: the client has no player yet';
      note('hud', 'waiting: ' + run.waitingFor);
      if (attempt < 60) {
        window.setTimeout(function () { probeHud(runtime, attempt + 1); }, 250);
      }
      return;
    }

    if (!resolution) {
      run.waitingFor = mc
        ? 'a drawn frame: the client has no ScaledResolution yet'
        : 'the client\'s Minecraft instance (there is none yet)';
      note('hud', 'waiting: ' + run.waitingFor);
      if (attempt < 60) {
        window.setTimeout(function () { probeHud(runtime, attempt + 1); }, 250);
      }
      return;
    }
    run.waitingFor = null;

    try {
      postOverlay(runtime, resolution, 0);
      note('hud', 'the food overlay handler ran without an unbound symbol');
      run.texturePending = null;
      run.ok = true;
    } catch (error) {
      if (error && error.pending) {
        run.texturePending = error.texture;
        note('hud', 'the overlay is ready; ' + error.texture + ' is uploading');
        if (attempt < 120) {
          window.setTimeout(function () { probeHud(runtime, attempt + 1); }, 250);
        }
        return;
      }
      if (error && error.nullReceiver) {
        run.notYet = error.message.replace(/^runtime: /, '');
        note('hud', 'not yet: ' + run.notYet);
        if (attempt < 60) {
          window.setTimeout(function () { probeHud(runtime, attempt + 1); }, 250);
        }
        return;
      }
      fail('hud', error);
      run.wanted = runtime.client.wanted();
      run.unbound = runtime.unbound();
    }
  }

  /* start once the client has finished booting: the class table exists by then */
  function whenClientReady(callback, tries) {
    var left = tries === undefined ? 60 : tries;
    if (clientInstance() || clientValue('nmc_Minecraft') || clientValue('nmc_Minecraft_getMinecraft')) {
      callback();
      return;
    }
    if (left <= 0) { callback(); return; }
    window.setTimeout(function () { whenClientReady(callback, left - 1); }, 250);
  }

  if (serverSide) {
    return window.__forgejsServerReady = start();
  }

  var localServer;
  if (window.forgejsClient && window.forgejsClient.prepareSingleplayer) {
    window.forgejsClient.prepareSingleplayer(function () {
      if (!localServer) {
        var scope = {
          ForgeJS: window.ForgeJS, ForgeJarMeta: window.ForgeJarMeta,
          __forgejsConfig: cfg, __forgejsMods: window.__forgejsMods,
          __forgejsModClass: window.__forgejsModClass,
          forgejsClient: window.forgejsClient, console: window.console
        };
        localServer = forgePage(scope, true);
      }
      return localServer;
    });
  }

  note('waiting');
  whenClientReady(function () {
    note('client', 'classes are up');
    start();
  });

  window.forgejsStart = start;
})(typeof window === 'undefined' ? self : window, typeof window === 'undefined');
