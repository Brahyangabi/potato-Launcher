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
const { NetworkRegistry, SimpleNetworkWrapper } = require('./network');
const JDK_COLLECTIONS = require('./jdk');
const MINECRAFT = require('./minecraft');
const { createReflection } = require('./reflect');
const { createShims } = require('./shims');
const { createClientBindings } = require('./client');
const { EventBus, Event, EventPriority } = require('../eventbus');
const { memoryFile } = require('./file');

const SIDE = { CLIENT: { name: 'CLIENT' }, SERVER: { name: 'SERVER' } };

/* JS classes a mod may construct by name, as Forge spells them */
const CLASSES = {
  'net.minecraftforge.common.config.Configuration': Configuration,
  'net.minecraftforge.common.config.ConfigCategory': ConfigCategory,
  'net.minecraftforge.common.config.Property': Property,
  'net.minecraftforge.fml.common.eventhandler.EventBus': EventBus,
  'net.minecraftforge.fml.common.network.simpleimpl.SimpleNetworkWrapper': SimpleNetworkWrapper,
  'net.minecraft.util.ResourceLocation': MINECRAFT.ResourceLocation
};

/* A mod logs, and log4j is what Forge gives it. The logger is a real object with
 * real methods, so `logger.info(...)` from bytecode works; the output goes to the
 * console until the page wants to show it in the Mods menu instead. */
class Logger {
  constructor(name) {
    this.name = String(name || 'mod');
    this.lines = [];
  }
  _write(level, args) {
    const message = args.map(a => (typeof a === 'string' ? a : String(a))).join(' ');
    this.lines.push({ level, message });
    if (typeof console !== 'undefined' && console.log) console.log('[' + this.name + '/' + level + '] ' + message);
  }
  trace(...a) { this._write('TRACE', a); }
  debug(...a) { this._write('DEBUG', a); }
  info(...a) { this._write('INFO', a); }
  warn(...a) { this._write('WARN', a); }
  error(...a) { this._write('ERROR', a); }
  fatal(...a) { this._write('FATAL', a); }
  isDebugEnabled() { return false; }
  isInfoEnabled() { return true; }
  getName() { return this.name; }
}

/* Forge's enums. A mod compares against these constants and switches on them, so
 * each one is an object with a name and an ordinal (Java gives enums both). */
const makeEnum = (typeName, names) => {
  const constants = {};
  names.forEach((name, ordinal) => {
    constants[name] = { name, ordinal, toString: () => name, $enum: typeName };
  });
  return constants;
};

const ENUMS = {
  'net.minecraftforge.fml.relauncher.Side': makeEnum('Side', ['CLIENT', 'SERVER', 'BUKKIT']),
  'net.minecraftforge.fml.common.gameevent.TickEvent$Phase': makeEnum('Phase', ['START', 'END']),
  'net.minecraftforge.fml.common.gameevent.TickEvent$Type': makeEnum('Type', ['WORLD', 'PLAYER', 'CLIENT', 'SERVER', 'RENDER']),
  'net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType': makeEnum('ElementType', [
    'ALL', 'HELMET', 'PORTAL', 'CROSSHAIRS', 'HOTBAR', 'ARMOR', 'HEALTH', 'FOOD', 'AIR',
    'EXPERIENCE', 'TEXT', 'HEALTHMOUNT', 'JUMPBAR', 'CHAT', 'PLAYER_LIST', 'DEBUG',
    'POTION_ICONS', 'SUBTITLES', 'FPS_GRAPH', 'BOSSHEALTH', 'BOSSINFO', 'SLEEP'
  ]),
  'net.minecraftforge.fml.common.eventhandler.EventPriority': makeEnum('EventPriority',
    ['HIGHEST', 'HIGH', 'NORMAL', 'LOW', 'LOWEST'])
};

/* `GuiIngameForge`'s layout counters.
 *
 * Forge's own class holds ints that say how tall the HUD has grown on each side;
 * mods read them to place their overlay under the hunger bar. In a running client
 * these are written by the HUD renderer each frame — so these defaults are the
 * vanilla 1.12.2 values, and the page overwrites them as the client draws. They
 * are Forge state, not client objects, which is why they can live here at all. */
/* LWJGL 2's `GL11`, as constants.
 *
 * A 1.12.2 overlay blends by hand — `GlStateManager.enableBlend();
 * GlStateManager.blendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA)` — and
 * those two names are *static ints on a class nobody ships in a browser*. They are
 * plain OpenGL enumerants, so they are data, not behaviour: the numbers below are
 * the ones LWJGL declares, and the client's own `GlStateManager.blendFunc(int,int)`
 * is what receives them.
 *
 * This is not a mod-specific path. A mod that draws anything with alpha on 1.12.2
 * names GL11, and before these existed every such draw stopped with
 * "static field org.lwjgl.opengl.GL11.GL_SRC_ALPHA is not bound" — which is what
 * kept a certain exhaustion bar invisible while everything drawn at full alpha
 * worked.
 */
const GL11 = {
  GL_FALSE: 0, GL_TRUE: 1,
  GL_ZERO: 0, GL_ONE: 1,
  GL_SRC_COLOR: 0x300, GL_ONE_MINUS_SRC_COLOR: 0x301,
  GL_SRC_ALPHA: 0x302, GL_ONE_MINUS_SRC_ALPHA: 0x303,
  GL_DST_ALPHA: 0x304, GL_ONE_MINUS_DST_ALPHA: 0x305,
  GL_DST_COLOR: 0x306, GL_ONE_MINUS_DST_COLOR: 0x307,
  GL_SRC_ALPHA_SATURATE: 0x308,
  GL_BLEND: 0xbe2, GL_BLEND_SRC: 0xbe1, GL_BLEND_DST: 0xbe0,
  GL_DEPTH_TEST: 0xb71, GL_ALPHA_TEST: 0xbc0, GL_LIGHTING: 0xb50,
  GL_CULL_FACE: 0xb44, GL_TEXTURE_2D: 0xde1, GL_NORMALIZE: 0xba1,
  GL_RESCALE_NORMAL: 0x803a, GL_COLOR_MATERIAL: 0xb57, GL_FOG: 0xb60,
  GL_SCISSOR_TEST: 0xc11, GL_STENCIL_TEST: 0xb90, GL_LINE_SMOOTH: 0xb20,
  GL_QUADS: 0x7, GL_TRIANGLES: 0x4, GL_LINES: 0x1, GL_POINTS: 0x0,
  GL_TEXTURE: 0x1702, GL_TEXTURE0: 0x84c0, GL_TEXTURE1: 0x84c1,
  GL_SMOOTH: 0x1d01, GL_FLAT: 0x1d00,
  GL_LEQUAL: 0x203, GL_LESS: 0x201, GL_EQUAL: 0x202, GL_ALWAYS: 0x207,
  GL_KEEP: 0x1e00, GL_REPLACE: 0x1e01,
  GL_RGBA: 0x1908, GL_RGB: 0x1907, GL_BGRA: 0x80e1,
  GL_MODULATE: 0x2100, GL_NEAREST: 0x2600, GL_LINEAR: 0x2601
};

/* the packages a jar names for these, side by side: LWJGL keeps one class per
 * version number and a mod picks whichever constant it wants */
const LWJGL_STATICS = {
  'org.lwjgl.opengl.GL11': GL11,
  'org.lwjgl.opengl.GL12': GL11,
  'org.lwjgl.opengl.GL13': GL11,
  'org.lwjgl.opengl.GL14': GL11,
  'org.lwjgl.opengl.GL20': GL11,
  'org.lwjgl.opengl.GL30': GL11,
  'org.lwjgl.opengl.GL': GL11
};

const FORGE_STATICS = {
  'net.minecraftforge.client.GuiIngameForge': {
    left_height: 39,
    right_height: 39,
    recordImages: false,
    renderCrosshairs: true,
    renderHotbar: true,
    renderHealth: true,
    renderFood: true,
    renderAir: true,
    renderArmor: true,
    renderExperience: true
  }
};

/* Locale is an object here only so it can be handed back to String methods */
const LOCALES = {
  ROOT: { name: 'ROOT', tag: '' },
  ENGLISH: { name: 'ENGLISH', tag: 'en' },
  US: { name: 'US', tag: 'en-US' }
};

const loggers = new Map();
const loggerFor = name => {
  const key = String(name || 'mod');
  if (!loggers.has(key)) loggers.set(key, new Logger(key));
  return loggers.get(key);
};

const LOG4J = {
  'org.apache.logging.log4j.LogManager': {
    getLogger: name => loggerFor(name),
    getRootLogger: () => loggerFor('root')
  },
  'org.apache.logging.log4j.Logger': {
    getLogger: name => loggerFor(name)
  }
};

/* the JDK's collections, which are the mod's own language runtime */
const { JavaMap, JavaList, JavaSet } = JDK_COLLECTIONS;

/* the singleton a mod reaches for by name; Forge has exactly one registry */
const registry = new NetworkRegistry();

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
  /* Fired at the end of GuiScreen.drawHoveringText — after the client has drawn
   * its own box, which is the moment a mod is allowed to add to it. The geometry
   * is the box's, not the mouse's: `getX`/`getY` are where the box was asked to
   * start and `getWidth`/`getHeight` are the widest line and the box height, which
   * is what Forge's own event carries. */
  'net.minecraftforge.client.event.RenderTooltipEvent$PostText': {
    cancelable: true,
    methods: {
      getLines() { return this.lines || []; },
      getStack() { return this.stack || null; },
      getX() { return this.x | 0; },
      getY() { return this.y | 0; },
      getWidth() { return this.width | 0; },
      getHeight() { return this.height | 0; },
      getFontRenderer() { return this.font || null; }
    }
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
  let classResolver = null;               /* java class name -> the client's constructor */
  /* the client symbols: mounted by the page, empty in Node */
  const client = opts.client || createClientBindings({ srg: opts.srg });
  /* the keyboard, which a browser does not have as org.lwjgl.input.Keyboard:
   * a 1.12.2 mod gates its tooltip on Keyboard.isKeyDown(42), and LWJGL's input
   * class is not part of any JS build. The page answers from the client's own
   * input state; null means this build has none, and that stays a named miss
   * rather than a guess at "not held". */
  const keys = typeof opts.keyDown === 'function' ? opts.keyDown : null;
  /* told every time the mod reads a field off a client object: the page uses it
   * to report the numbers a blank overlay is made of */
  const onField = typeof opts.onField === 'function' ? opts.onField : null;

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
    if (JDK_COLLECTIONS.CLASSES[owner]) return { $new: owner };
    if (MINECRAFT.CLASSES[owner]) return { $new: owner };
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
    }
    else if (JDK_COLLECTIONS.CLASSES[owner]) {
      built = new JDK_COLLECTIONS.CLASSES[owner](...args);
    }
    else if (MINECRAFT.CLASSES[owner]) {
      built = new MINECRAFT.CLASSES[owner](...args);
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
      /* `FMLPreInitializationEvent.getModLog()` is log4j's Logger, and a mod logs
       * through it before it does anything else — often as its very first call.
       * The port answers with the console the page already has: a logger that
       * drops the message would silently lose the one thing a mod says about
       * itself, so the level and the mod id are kept in the line. */
      getModLog() { return modLogger((this.modMetadata && (this.modMetadata.id || this.modMetadata.name)) || 'mod'); },
      describeTo() {}
    };
  }

  /**
   * A log4j `Logger`, as much of it as a 1.12.2 mod actually calls.
   *
   * log4j is not shipped in any JS build and a mod configures none of it, so the
   * methods are the ones in the interface with the same names: info/warn/error/
   * debug/trace/fatal, `isXxxEnabled`, and the message-format overloads. The page's
   * console is the sink, which is where a browser puts everything else anyway.
   */
  function modLogger(name) {
    const write = (level) => (...parts) => {
      const text = parts.filter(p => p !== undefined && p !== null).map(p => {
        if (typeof p === 'string') return p;
        if (p && p.$str !== undefined) return String(p.$str);
        return String(p);
      }).join(' ');
      if (level === 'error' || level === 'fatal') log.error('[' + name + '] ' + text);
      else if (level === 'warn') log.warn('[' + name + '] ' + text);
      else log.log('[' + name + '] ' + text);
    };
    return {
      $modLog: name,
      getName: () => name,
      debug: write('debug'), info: write('info'), warn: write('warn'),
      error: write('error'), fatal: write('fatal'), trace: write('trace'),
      isDebugEnabled: () => false,
      isInfoEnabled: () => true,
      isWarnEnabled: () => true,
      isErrorEnabled: () => true,
      isTraceEnabled: () => false,
      isFatalEnabled: () => true
    };
  }

  function postInitEvent(args) {
    const mod = args[0] || null;
    return {
      modMetadata: mod,
      getModMetadata() { return this.modMetadata; },
      getSide() { return SIDE.CLIENT; }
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
    let receiver = spec.receiver;
    const args = spec.args || [];

    /* A mixin's handler runs with the *target object* as `this`, which is Mixin's
     * own semantics: its fields were merged into the target. Anything it does with
     * that object through the client has to reach the client's object, not this
     * port's view of it. */
    if (receiver && receiver.$clientTarget) receiver = receiver.$clientTarget;

    /* Mixin's callback objects: the only thing an injected handler can say back to
     * the method it was woven into. Handled by name so a jar's `ci.cancel()` is the
     * call the bytecode wrote, not a class it has to ship. */
    if (owner.indexOf('org.spongepowered.asm.mixin.injection.callback.') === 0) {
      if (receiver && typeof receiver[spec.name] === 'function') return receiver[spec.name](...args);
      throw miss(owner, spec.name, spec.desc, 'mixin callback');
    }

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

    /* LWJGL's input: `Keyboard.isKeyDown(int)`, which the client keeps in its own
     * platform input state under another name */
    if (owner === 'org.lwjgl.input.Keyboard' && spec.name === 'isKeyDown' && keys) {
      const down = keys(args[0] | 0);
      if (down !== null && down !== undefined) return down ? 1 : 0;
    }

    /* A pruned client method, before anything asks the object for it: the build
     * may still have the *other* overload under the same name, and picking that
     * one is worse than not answering (it would bind the wrong object). */
    if (spec.kind !== 'invokestatic' && receiver && receiver.constructor && receiver.constructor.$meta) {
      const shim = shims.get(owner, client.translate(spec.name));
      if (shim) return shim(spec);
    }

    /* Forge's reflection helper, and a Field/Method receiver */
    if (owner === 'net.minecraftforge.fml.relauncher.ReflectionHelper') {
      const helped = reflection.helper(spec, args);
      if (helped && helped.handled !== false) return helped;
    }
    const reflected = reflection.reflective(spec, receiver, args);
    if (reflected.handled) return reflected.value;

    /* anything with a JS method of that name: Forge's own objects, and the
     * lifecycle event we just handed the mod. Argument count is not checked
     * because Java overloads are erased here. */
    if (receiver && typeof receiver[spec.name] === 'function') {
      return receiver[spec.name](...args);
    }

    /* the same object, named the way Forge names it: a mod calls `func_78326_a`
     * and the thing that answers is a model built in MCP terms
     * (`getScaledWidth`). Forge's own events need no translation; anything
     * carrying client data does.
     *
     * This is for objects that *carry* their methods — Forge's own models, and
     * test doubles. The client does not: its instance methods are scope functions
     * taking `$this` as their first parameter, so those go through
     * `client.call`, which hands the receiver over. A `$`-named method on the
     * object is therefore neither the real shape nor evidence about it. */
    if (receiver) {
      const deobf = client.translate(spec.name);
      const candidates = deobf === spec.name ? [deobf] : [deobf, spec.name];
      for (const name of candidates) {
        if (typeof receiver[name] === 'function') return receiver[name](...args);
        if (typeof receiver['$' + name] === 'function') return receiver['$' + name](...args);
      }
    }

    /* a JS class asked to answer a static call */
    if (CLASSES[owner] && CLASSES[owner][spec.name]) {
      return CLASSES[owner][spec.name](...args);
    }

    if (LOG4J[owner] && LOG4J[owner][spec.name]) {
      return LOG4J[owner][spec.name](...args);
    }

    if (MINECRAFT.STATICS[owner] && MINECRAFT.STATICS[owner][spec.name]) {
      return MINECRAFT.STATICS[owner][spec.name](...args);
    }

    if (JDK_COLLECTIONS.STATICS[owner] && JDK_COLLECTIONS.STATICS[owner][spec.name]) {
      return JDK_COLLECTIONS.STATICS[owner][spec.name](...args);
    }

    /* a static call on a JDK class: String.format, System.currentTimeMillis */
    if (spec.kind === 'invokestatic' && JDK_COLLECTIONS.STATIC_METHODS[owner]
        && JDK_COLLECTIONS.STATIC_METHODS[owner][spec.name]) {
      return JDK_COLLECTIONS.STATIC_METHODS[owner][spec.name](...args);
    }

    /* the JDK: the mod's own logic, not the client's. A static call has no
     * receiver; an instance call has the JS primitive (a string) as one. */
    if (JDK[owner] && JDK[owner][spec.name]) {
      return spec.kind === 'invokestatic'
        ? JDK[owner][spec.name](...args)
        : JDK[owner][spec.name](receiver, ...args);
    }

    /* anything in Minecraft is the client's, and is either bound by the page or
     * reported by its *translated* name, so the message is about MCP and not about
     * an srg string nobody can search for */
    if (/^net\.minecraft\./.test(owner)) {
      /* a null receiver is not a missing symbol: the client object exists in this
       * build, and the game has not made one yet (no HUD before a world). Saying
       * so is the difference between "port it" and "play a world first". */
      if (spec.kind !== 'invokestatic' && (receiver === null || receiver === undefined)) {
        const named = client.translate(spec.name);
        const error = new Error('runtime: ' + owner + '.' + named + '() was called on null — '
          + 'the client has not made that object yet');
        error.unbound = true;
        error.nullReceiver = true;
        throw error;
      }
      const attempt = client.call(owner, spec.name, args, receiver, spec.desc);
      if (attempt.called) return attempt.value;
      throw miss(owner, attempt.name, spec.desc, 'client method (' + spec.name + ')');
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
    if (owner === 'net.minecraftforge.fml.common.network.NetworkRegistry' && name === 'INSTANCE') return registry;
    if (ENUMS[owner] && ENUMS[owner][name]) return ENUMS[owner][name];
    /* Locale constants are only ever passed back into String.toLowerCase(locale) */
    if (owner === 'java.util.Locale') return LOCALES[name] || LOCALES.ROOT;
    if (owner === 'net.minecraftforge.fml.common.Loader') {
      if (name === 'instance') return () => loaderStub;
    }
    const key = owner + '.' + name + (desc || '');
    if (statics.has(key)) return statics.get(key);
    if (FORGE_STATICS[owner] && Object.prototype.hasOwnProperty.call(FORGE_STATICS[owner], name)) {
      return FORGE_STATICS[owner][name];
    }
    /* LWJGL's constants: the numbers `GlStateManager.blendFunc` takes */
    if (LWJGL_STATICS[owner] && Object.prototype.hasOwnProperty.call(LWJGL_STATICS[owner], name)) {
      return LWJGL_STATICS[owner][name];
    }
    if (/^net\.minecraft\./.test(owner)) {
      const attempt = client.call(owner, name, [], undefined, '');
      if (attempt.called) return attempt.value;
      throw miss(owner, attempt.name, desc, 'client static (' + name + ')');
    }
    throw miss(owner, name, desc, 'static field');
  }

  function putStatic(owner, name, desc, value) {
    statics.set(owner + '.' + name + (desc || ''), value);
  }

  const terrainBus = new EventBus();

  /* `java.lang.reflect` and Forge's helper: a reflected read is the same `$name`
   * lookup a direct one is, so it is the same seam. */
  /* methods this client build pruned but the 1.12.2 API has */
  const shims = createShims({ invoke: spec => invoke(spec), log, textures: opts.textures || null });

  const reflection = createReflection({
    client,
    miss: (owner, name, desc, what) => miss(owner, name, desc, what),
    invokeClient: spec => invoke(spec)
  });

  return {
    bus,
    terrainBus,
    loadedMods,
    SIDE,
    CLASSES,
    jdkClasses: JDK_COLLECTIONS.CLASSES,
    minecraftClasses: MINECRAFT.CLASSES,
    shims,
    ENUMS,
    client,
    registry,
    eventType,
    makeEvent,
    eventTypes: eventClasses,
    newObject,
    construct,
    invoke,
    getStatic,
    putStatic,
    /* A field read: the object's own property first (jar objects and Forge's
     * models keep their fields under the java name), then anything in
     * `net.minecraft` is the client's, whose fields are `$mcpName`. */
    getField: (obj, name, desc, owner) => {
      if (obj === undefined || obj === null) return undefined;
      if (obj.$fields) return obj.$fields.get(name);
      if (Object.prototype.hasOwnProperty.call(obj, name)) return obj[name];
      if (/^net\.minecraft\./.test(String(owner || ''))) {
        const attempt = client.field(owner, obj, name);
        /* A field a mod asks for is often the whole reason its overlay is blank:
         * an exhaustion of zero draws a strip zero pixels wide. Hand the reading
         * out so the page can say the number instead of "nothing drew". */
        if (onField) {
          try { onField(owner, attempt.name, attempt.found ? attempt.value : undefined, attempt.found); }
          catch (e) { /* a probe must never be the reason a read fails */ }
        }
        if (attempt.found) return attempt.value;
        throw miss(owner, attempt.name, desc, 'client field (' + name + ')');
      }
      return obj[name];
    },
    putField: (obj, name, desc, value) => { if (obj) obj[name] = value; },
    newArray: (kind, length) => new Array(length).fill(kind === 'ref' ? null : 0),
    getResourceStream: () => null,
    /**
     * `instanceof`, answered by whoever owns the class.
     *
     * A mod asks `stack.getItem() instanceof ItemFood`, and that answer decides
     * whether the food overlay draws at all — so "yes for everything" (the old
     * fallback) is a wrong answer that looks like a mod that does nothing.
     *
     * Three kinds of object reach this, and each has its own truth:
     *   * a Forge event this port modelled     -> a JS class of its own;
     *   * an object the jar allocated          -> its class chain is in the jar;
     *   * an object the *client* allocated     -> this build links JS prototypes
     *     along the java hierarchy (`cls.prototype = Object.create(super.prototype)`),
     *     so the client's own `instanceof` is the answer.
     */
    isInstance: (value, className) => {
      const name = String(className).replace(/\//g, '.');
      const cls = eventClasses.get(name);
      if (cls) return value instanceof cls;
      if (value === null || value === undefined) return false;

      /* a mixin's `implements`: the target object is that interface, because the
       * mixin added its methods to it */
      if (jarModule && typeof jarModule.mixinInterfaceTarget === 'function') {
        const target = jarModule.mixinInterfaceTarget(name);
        if (target && classResolver) {
          const ctor = classResolver(target);
          if (typeof ctor === 'function') {
            try { return value instanceof ctor; } catch (e) { /* not that class */ }
          }
        }
      }

      if (jarModule && value.$jar) {
        let model = jarModule.classes.get(String(value.$jar).replace(/\//g, '.'));
        let guard = 0;
        while (model && guard++ < 32) {
          if (model.name === name) return true;
          model = model.superName ? jarModule.classes.get(String(model.superName).replace(/\//g, '.')) : null;
        }
        return false;
      }

      if (classResolver) {
        const ctor = classResolver(name);
        if (typeof ctor === 'function') {
          try { return value instanceof ctor; } catch (e) { /* not that class */ }
        }
      }
      return !!value;
    },
    /** let the binder answer for jar objects (the bus needs it) */
    useJar(jar) { jarModule = jar; return jarModule; },
    /** let the client answer `instanceof` for its own objects */
    useClassResolver(resolver) {
      classResolver = typeof resolver === 'function' ? resolver : null;
      return classResolver !== null;
    },
    /** unbound symbols, most-asked first: the binding backlog, in order */
    unbound() {
      return [...unbound.entries()].sort((a, b) => b[1] - a[1]).map(([symbol, count]) => ({ symbol, count }));
    },
    preInitEvent,
    initEvent,
    postInitEvent,
    log
  };
}

module.exports = { createRuntime, SIDE, FML_PRE_INIT, FML_INIT, FML_POST_INIT };
