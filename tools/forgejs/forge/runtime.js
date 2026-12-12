/* The Forge side of the port: the objects a mod's bytecode asks for by name.
 *
 * The interpreter asks this module for every symbol the jar does not implement
 * itself. There are three kinds of answer, and they are kept apart on purpose:
 *
 *   - Forge API (this file + config.js + eventbus.js): written here, one
 *     implementation for every mod.
 *   - Client API (`net.minecraft.*`): bound to the client's own JS functions.
 *     Not this file's job, so an unbound one is recorded, not invented.
 *   - Anything else: recorded as unbound and thrown by name. A loader that
 *     silently returns `undefined` for a missing symbol produces a mod that
 *     half-works, which is worse than a message saying which symbol is missing.
 */

const { Configuration, ConfigCategory, Property } = require('./config');
const { EventBus, Event, EventPriority } = require('../eventbus');
const { memoryFile } = require('./file');

const SIDE = { CLIENT: { name: 'CLIENT' }, SERVER: { name: 'SERVER' } };

/* JS classes a mod may construct by name, as Forge spells them */
const CLASSES = {
  'net.minecraftforge.common.config.Configuration': Configuration,
  'net.minecraftforge.common.config.ConfigCategory': ConfigCategory,
  'net.minecraftforge.common.config.Property': Property,
  'net.minecraftforge.fml.common.eventhandler.EventBus': EventBus
};

/* Forge's event classes, only as far as their methods: a mod calls these from
 * bytecode, so they have to exist for a handler to run at all. */
const EVENT_SPECS = {
  'net.minecraftforge.fml.client.event.ConfigChangedEvent$OnConfigChangedEvent': {
    cancelable: true,
    methods: {
      getModID() { return this.modID || ''; },
      isConfigChanged() { return this.configChanged !== false; },
      getConfigPath() { return this.configPath || null; }
    }
  },
  'net.minecraftforge.fml.client.event.ConfigChangedEvent$PostConfigChangedEvent': {
    methods: { getModID() { return this.modID || ''; } }
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent$ClientTickEvent': {
    methods: { isCancelable() { return false; }, getPhase() { return this.phase || null; } }
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent$RenderTickEvent': {
    methods: { isCancelable() { return false; }, getPhase() { return this.phase || null; } }
  },
  'net.minecraftforge.event.entity.living.LivingEvent$LivingUpdateEvent': {
    methods: { getEntityLiving() { return this.entity || null; }, getEntity() { return this.entity || null; } }
  },
  'net.minecraftforge.fml.common.gameevent.PlayerEvent$PlayerLoggedInEvent': {
    methods: { getPlayer() { return this.player || null; } }
  },
  'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre': {
    cancelable: true,
    methods: {
      getType() { return this.elementType || null; },
      getResolution() { return this.resolution || null; },
      getPartialTicks() { return this.partialTicks || 0; }
    }
  },
  'net.minecraftforge.client.event.RenderGameOverlayEvent$Post': {
    cancelable: true,
    methods: {
      getType() { return this.elementType || null; },
      getResolution() { return this.resolution || null; }
    }
  },
  'net.minecraftforge.client.event.RenderGameOverlayEvent$Text': {
    cancelable: true,
    methods: {
      getType() { return this.elementType || null; },
      getResolution() { return this.resolution || null; },
      getPartialTicks() { return this.partialTicks || 0; }
    }
  },
  'net.minecraftforge.client.event.RenderTooltipEvent$PostText': {
    cancelable: true,
    methods: { getLines() { return this.lines || []; }, getStack() { return this.stack || null; } }
  }
};

/* The JDK is not optional either: a mod's own logic calls String.equals and
 * Math.max, and those are the mod's code, not the client's. */
const JDK = {
  'java.lang.String': {
    equals: (a, b) => String(a) === String(b),
    equalsIgnoreCase: (a, b) => String(a).toLowerCase() === String(b).toLowerCase(),
    length: a => String(a).length,
    isEmpty: a => String(a).length === 0,
    contains: (a, b) => String(a).indexOf(String(b)) >= 0,
    indexOf: (a, b) => String(a).indexOf(String(b)),
    startsWith: (a, b) => String(a).startsWith(String(b)),
    endsWith: (a, b) => String(a).endsWith(String(b)),
    toLowerCase: a => String(a).toLowerCase(),
    toUpperCase: a => String(a).toUpperCase(),
    trim: a => String(a).trim(),
    substring: (a, from, to) => String(a).substring(from, to === undefined ? String(a).length : to),
    charAt: (a, i) => String(a).charAt(i),
    hashCode: a => {
      let h = 0;
      const s = String(a);
      for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
      return h;
    },
    valueOf: v => String(v)
  },
  'java.lang.Math': {
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b),
    abs: a => Math.abs(a),
    floor: a => Math.floor(a),
    ceil: a => Math.ceil(a),
    round: a => Math.round(a),
    sqrt: a => Math.sqrt(a),
    pow: (a, b) => Math.pow(a, b),
    sin: a => Math.sin(a),
    cos: a => Math.cos(a),
    random: () => Math.random(),
    clamp: (v, lo, hi) => Math.min(Math.max(v, lo), hi)
  },
  'java.lang.Integer': {
    valueOf: v => v | 0,
    parseInt: (s, radix) => parseInt(String(s), radix === undefined ? 10 : radix),
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b)
  },
  'java.lang.Float': {
    valueOf: v => v,
    parseFloat: s => parseFloat(String(s)),
    isNaN: v => (v !== v ? 1 : 0)
  }
};

const FML_PRE_INIT = 'net.minecraftforge.fml.common.event.FMLPreInitializationEvent';
const FML_INIT = 'net.minecraftforge.fml.common.event.FMLInitializationEvent';
const FML_POST_INIT = 'net.minecraftforge.fml.common.event.FMLPostInitializationEvent';

function createRuntime(opts = {}) {
  const log = opts.log || (typeof console !== 'undefined' ? console : { log() {}, warn() {}, error() {} });
  const bus = opts.bus || new EventBus();
  const loadedMods = new Set((opts.loadedMods || []).map(m => String(m).toLowerCase()));
  const statics = new Map();                 /* owner.name -> value */
  const eventClasses = new Map();
  const unbound = new Map();                 /* 'owner.name(desc)' -> count */
  let jarModule = null;

  /**
   * A Forge event class, made on demand (the listener list is per class).
   *
   * The methods matter: a mod's handler calls them from bytecode, so an event
   * without `getModID()` is an event whose handler cannot run. The ones below are
   * the Forge events this port has met so far; anything else gets a plain Event
   * with a name, and a handler that calls a method it lacks fails by name.
   */
  function eventType(name) {
    const dottedName = String(name).replace(/\//g, '.');
    if (eventClasses.has(dottedName)) return eventClasses.get(dottedName);
    const spec = EVENT_SPECS[dottedName] || {};
    const made = class ForgeEvent extends Event {
      constructor(cancelable) {
        super(cancelable === undefined ? spec.cancelable !== false : cancelable);
        this.$type = dottedName;
      }
      getName() { return dottedName; }
    };
    Object.keys(spec.methods || {}).forEach(method => {
      made.prototype[method] = spec.methods[method];
    });
    Object.defineProperty(made, 'name', { value: dottedName.split('.').pop() });
    made.$forgeName = dottedName;
    eventClasses.set(dottedName, made);
    return made;
  }

  /** build an event object, for tests and for the loader firing lifecycle events */
  function makeEvent(name, init) {
    const cls = eventType(name);
    const event = new cls();
    Object.keys(init || {}).forEach(k => { event[k] = init[k]; });
    return event;
  }

  const miss = (owner, name, desc, what) => {
    const symbol = owner + '.' + name + (desc || '');
    unbound.set(symbol, (unbound.get(symbol) || 0) + 1);
    const error = new Error('runtime: ' + (what || 'symbol') + ' ' + symbol + ' is not bound');
    error.symbol = symbol;
    error.unbound = true;
    return error;
  };

  /* ---------- allocation ---------- */

  function newObject(owner) {
    if (CLASSES[owner]) return { $new: owner };
    if (owner === FML_PRE_INIT || owner === FML_INIT || owner === FML_POST_INIT) return { $new: owner };
    if (owner === 'java.io.File') return { $new: owner };
    if (owner === 'java.lang.Object') return {};
    if (owner === 'net.minecraftforge.fml.common.eventhandler.EventBus') return { $new: owner };
    /* a class the runtime cannot allocate yet: still throw by name, but keep the
     * box so the caller sees which class it was */
    const error = miss(owner, '<init>', '', 'class');
    throw error;
  }

  function construct(holder, owner, desc, args) {
    /* every class's chain ends here, and Object's constructor does nothing */
    if (owner === 'java.lang.Object') return undefined;
    if (!holder || holder.$new === undefined) {
      throw new Error('runtime: construct asked to fill something that is not a new-object holder (' + owner + ')');
    }
    let built;
    if (owner === FML_PRE_INIT) built = preInitEvent(args);
    else if (owner === FML_INIT) built = initEvent(args);
    else if (owner === FML_POST_INIT) built = initEvent(args);
    else if (owner === 'java.io.File') built = memoryFile(args[0] || '');
    else if (CLASSES[owner]) {
      const Ctor = CLASSES[owner];
      built = new Ctor(...args);
    } else {
      throw miss(owner, '<init>', desc, 'constructor');
    }
    holder.$instance = built;
    return undefined;
  }

  /* ---------- the FML lifecycle events ---------- */

  function preInitEvent(args) {
    const file = args[0] || null;
    const mod = args[1] || null;
    return {
      suggestedConfig: file,
      modMetadata: mod,
      side: SIDE.CLIENT,
      getSuggestedConfigurationFile() { return this.suggestedConfig; },
      getModMetadata() { return this.modMetadata; },
      getSide() { return this.side; },
      getModLogFile() { return null; },
      describeTo() {}
    };
  }

  function initEvent(args) {
    const mod = args[0] || null;
    return {
      modMetadata: mod,
      getModMetadata() { return this.modMetadata; },
      getSide() { return SIDE.CLIENT; }
    };
  }

  /* ---------- calls ---------- */

  function invoke(spec) {
    const owner = String(spec.owner);
    const receiver = spec.receiver;
    const args = spec.args || [];

    /* The event bus is the one call that has to understand a jar's objects: a
     * mod passes itself, and the bus wants JS functions with annotations. */
    if (receiver instanceof EventBus) {
      if (spec.name === 'register' && args[0] && args[0].$jar) {
        const shim = jarModule ? jarModule.handlersFor(args[0], eventType) : null;
        if (shim) {
          shim.$handlers.forEach(h => {
            const priority = (EventPriority && EventPriority[h.priority]) || EventPriority.NORMAL;
            shim[h.name].$subscribeEvent.priority = priority;
          });
          return receiver.register(shim);
        }
        return receiver.register(args[0]);
      }
      if (spec.name === 'unregister' && args[0] && args[0].$jar) {
        return receiver.unregister(args[0]);
      }
    }

    if (owner === 'net.minecraftforge.fml.common.Loader') {
      if (spec.name === 'isModLoaded') return loadedMods.has(String(args[0] || '').toLowerCase());
      if (spec.name === 'isModActive') return loadedMods.has(String(args[0] || '').toLowerCase());
      if (spec.name === 'instance') return loaderStub;
    }

    if (owner === 'net.minecraftforge.fml.relauncher.Side' && spec.name === 'values') {
      return [SIDE.CLIENT, SIDE.SERVER];
    }

    if (owner === 'net.minecraftforge.fml.common.FMLCommonHandler') {
      if (spec.name === 'instance') return fmlStub;
    }

    if (fmlStub[spec.name] && owner === 'net.minecraftforge.fml.common.FMLCommonHandler') {
      return fmlStub[spec.name](...args);
    }

    /* anything with a JS method of that name: Forge's own objects, and the
     * lifecycle event we just handed the mod. Argument count is not checked
     * because Java overloads are erased here. */
    if (receiver && typeof receiver[spec.name] === 'function') {
      return receiver[spec.name](...args);
    }

    /* a JS class asked to answer a static call */
    if (CLASSES[owner] && CLASSES[owner][spec.name]) {
      return CLASSES[owner][spec.name](...args);
    }

    /* the JDK: the mod's own logic, not the client's. A static call has no
     * receiver; an instance call has the JS primitive (a string) as one. */
    if (JDK[owner] && JDK[owner][spec.name]) {
      return spec.kind === 'invokestatic'
        ? JDK[owner][spec.name](...args)
        : JDK[owner][spec.name](receiver, ...args);
    }

    throw miss(owner, spec.name, spec.desc, 'method');
  }

  /* Minecraft.getMinecraft() is the most-used call in any mod; the client binds
   * it, so this runtime does not pretend to. Reported instead. */
  const loaderStub = {
    isModLoaded: id => loadedMods.has(String(id).toLowerCase()),
    activeModContainer: () => null,
    getModList: () => ({})
  };

  const fmlStub = {
    getSide: () => SIDE.CLIENT,
    getEffectiveSide: () => SIDE.CLIENT,
    getInstance: () => fmlStub
  };

  /* ---------- statics ---------- */

  function getStatic(owner, name, desc) {
    if (owner === 'net.minecraftforge.common.MinecraftForge' && name === 'EVENT_BUS') return bus;
    if (owner === 'net.minecraftforge.common.MinecraftForge' && name === 'TERRAIN_GEN_BUS') return terrainBus;
    if (owner === 'net.minecraftforge.fml.relauncher.Side' && (name === 'CLIENT' || name === 'SERVER')) return SIDE[name];
    if (owner === 'net.minecraftforge.fml.common.Loader') {
      if (name === 'instance') return () => loaderStub;
    }
    const key = owner + '.' + name + (desc || '');
    if (statics.has(key)) return statics.get(key);
    throw miss(owner, name, desc, 'static field');
  }

  function putStatic(owner, name, desc, value) {
    statics.set(owner + '.' + name + (desc || ''), value);
  }

  const terrainBus = new EventBus();

  return {
    bus,
    terrainBus,
    loadedMods,
    SIDE,
    CLASSES,
    eventType,
    makeEvent,
    eventTypes: eventClasses,
    newObject,
    construct,
    invoke,
    getStatic,
    putStatic,
    getField: (obj, name) => (obj ? obj[name] : undefined),
    putField: (obj, name, desc, value) => { if (obj) obj[name] = value; },
    newArray: (kind, length) => new Array(length).fill(kind === 'ref' ? null : 0),
    isInstance: (value, className) => {
      const cls = eventClasses.get(String(className).replace(/\//g, '.'));
      return cls ? value instanceof cls : !!value;
    },
    /** let the binder answer for jar objects (the bus needs it) */
    useJar(jar) { jarModule = jar; return jarModule; },
    /** unbound symbols, most-asked first: the binding backlog, in order */
    unbound() {
      return [...unbound.entries()].sort((a, b) => b[1] - a[1]).map(([symbol, count]) => ({ symbol, count }));
    },
    preInitEvent,
    log
  };
}

module.exports = { createRuntime, SIDE, FML_PRE_INIT, FML_INIT, FML_POST_INIT };
