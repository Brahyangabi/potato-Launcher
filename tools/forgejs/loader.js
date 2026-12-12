/* `net.minecraftforge.fml.common.Loader` — the parts that decide what runs when.
 *
 * Everything here is driven by the jar's own contract (contract.js): which
 * `@Mod` class it declares, which phase methods it wants, which class is its
 * `@Instance`, and which side proxy it names. Nothing is inferred from what a
 * mod "usually does".
 *
 * Two Forge behaviours are worth stating because they are load-order bugs when
 * you get them wrong:
 *
 *  - a phase runs per mod, and while it runs `Loader.instance().activeModContainer()`
 *    names that mod. The event bus stamps every listener with it, which is how a
 *    crash gets blamed on the right jar.
 *  - `@Instance` is one object for the life of the load: `preInit` and `init` see
 *    the same instance, and so does every event handler registered from it.
 *
 * The jar's classes are supplied by the binding layer (`classes`), so this file
 * never touches bytecode. Until the emitter exists, a test supplies plain JS
 * classes standing in for the jar's methods — which is why this can be verified
 * now instead of after the hardest piece.
 */

const context = require('./loader-context');

const PHASES = ['preInit', 'init', 'postInit', 'loadComplete'];

class ModContainer {
  constructor(spec) {
    this.modid = spec.modid;
    this.name = spec.name || spec.modid;
    this.version = spec.version || '';
    this.cls = spec.cls || null;
    this.source = spec.source || null;
    this.instance = null;
    this.state = 'discovered';
    this.phases = [];
  }
  toJSON() {
    return { modid: this.modid, name: this.name, version: this.version, cls: this.cls };
  }
  toString() {
    return this.modid + '@' + (this.version || '?');
  }
}

class Loader {
  /**
   * @param {object} [opts]
   * @param {object} [opts.bus]  the EventBus, for `@Mod.EventBusSubscriber` classes
   * @param {string} [opts.side] 'CLIENT' or 'SERVER'
   * @param {object} [opts.log]
   */
  constructor(opts = {}) {
    this.bus = opts.bus || null;
    this.side = opts.side || 'CLIENT';
    this.log = opts.log || (typeof console !== 'undefined' ? console : { log() {}, warn() {}, error() {} });
    this.mods = [];             /* ModContainer[] */
    this.byId = new Map();
    this.current = null;
  }

  activeModContainer() {
    return context.active() || this.current;
  }

  /**
   * Add one jar. `contract` is forgejs/contract.js output; `classes` is the
   * binding layer's map of java name -> class for this jar.
   *
   * @returns {ModContainer[]}
   */
  add(contract, classes = {}) {
    if (!contract || !contract.isForge) return [];
    const mods = (contract && contract.mods) || [];
    const added = [];
    for (const m of mods) {
      if (!m || !m.modid) continue;
      if (this.byId.has(m.modid)) {
        throw new Error('[forgejs] ' + m.modid + ' is declared by two jars');
      }
      const container = new ModContainer({
        modid: m.modid,
        name: m.name,
        version: m.version,
        cls: m.cls || null,
        source: m.source || null
      });
      container.classes = classes;
      container.contract = contract;
      /* the phase methods this mod asked for, in declaration order */
      container.phases = ((contract && contract.inits) || [])
        .filter(i => !m.cls || i.cls === m.cls)
        .map(i => ({ phase: i.phase, method: i.method }));
      this.mods.push(container);
      this.byId.set(container.modid, container);
      added.push(container);
    }
    return added;
  }

  /* Forge sorts before it constructs anything: dependencies first, then modid.
   * There is no dependency graph here yet, so the stable order is modid — and
   * saying that out loud is better than pretending the sort is complete. */
  sort() {
    this.mods.sort((a, b) => (a.modid < b.modid ? -1 : a.modid > b.modid ? 1 : 0));
    return this;
  }

  getModList() {
    return this.mods.slice();
  }

  isModLoaded(modid) {
    return this.byId.has(modid);
  }

  getModObjectById(modid) {
    const c = this.byId.get(modid);
    return c ? c.instance : null;
  }

  /**
   * Create `@Instance` objects and resolve `@SidedProxy` fields.
   * Both are done once, before any phase runs, because a mod's `preInit` may
   * already be called through its instance.
   */
  construct() {
    for (const container of this.mods) {
      const classes = container.classes || {};
      if (!container.cls) continue;
      const Cls = classes[container.cls];
      if (typeof Cls !== 'function') {
        throw new Error('[forgejs] ' + container.modid + ': class ' + container.cls
          + ' is not in the binding for this jar');
      }
      container.instance = Cls.INSTANCE instanceof Cls ? Cls.INSTANCE : new Cls();
      container.state = 'constructed';

      const proxy = Cls.sidedProxy;
      if (proxy) {
        const want = this.side === 'SERVER' ? proxy.server : proxy.client;
        const field = proxy.field || 'proxy';
        if (!want) {
          throw new Error('[forgejs] ' + container.modid + ': @SidedProxy has no ' + this.side.toLowerCase() + ' side');
        }
        const ProxyCls = classes[want];
        if (typeof ProxyCls !== 'function') {
          throw new Error('[forgejs] ' + container.modid + ': sided proxy ' + want
            + ' is not in the binding for this jar');
        }
        container.instance[field] = new ProxyCls();
        this.log.log('[forgejs] ' + container.modid + ': ' + this.side + ' proxy ' + want);
      }
    }
    return this;
  }

  /**
   * Run one phase for every mod that asked for it, each under its own container.
   * @returns {{modid: string, method: string}[]} what actually ran
   */
  runPhase(phase) {
    if (PHASES.indexOf(phase) < 0) throw new Error('[forgejs] unknown phase ' + phase);
    const ran = [];
    for (const container of this.mods) {
      const wanted = container.phases.filter(p => p.phase === phase);
      for (const p of wanted) {
        const instance = container.instance;
        if (!instance) throw new Error('[forgejs] ' + container.modid + ': construct() before runPhase()');
        const fn = instance[p.method];
        if (typeof fn !== 'function') {
          throw new Error('[forgejs] ' + container.modid + ': phase method ' + p.method
            + ' is missing on ' + container.cls);
        }
        const previous = context.set(container);
        try {
          fn.call(instance);
        } catch (e) {
          throw new Error('[forgejs] ' + container.modid + ' threw in ' + phase + '.' + p.method
            + ': ' + (e && e.message ? e.message : String(e)));
        } finally {
          context.set(previous);
        }
        container.state = phase;
        ran.push({ modid: container.modid, method: p.method });
      }
    }
    return ran;
  }

  /** preInit, init, postInit, loadComplete — in that order. */
  runAllPhases() {
    const all = [];
    for (const phase of PHASES) all.push(...this.runPhase(phase).map(r => Object.assign({ phase }, r)));
    return all;
  }

  /* `@Mod.EventBusSubscriber` classes: the bus registers their statics. */
  registerSubscribers(subscriberClasses = []) {
    if (!this.bus) throw new Error('[forgejs] no EventBus attached to the loader');
    subscriberClasses.forEach(c => this.bus.register(c));
    return subscriberClasses.length;
  }
}

module.exports = { Loader, ModContainer, PHASES };
