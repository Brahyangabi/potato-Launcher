/* Binding a jar's classes to the interpreter and to the outside world.
 *
 * The interpreter (`interp.js`) is deliberately ignorant: it asks a `host` for
 * every field, call and allocation. This file is that host. It answers from two
 * places, in this order:
 *
 *   1. the jar itself — a call the jar's own class declares is another
 *      method of the jar, so it is interpreted;
 *   2. the runtime — a Forge or Minecraft class, which is either a JS object the
 *      runtime implements (Forge's `Configuration`, the event bus) or a symbol
 *      this client provides under its own name.
 *
 * Which of the two a call needs is not guessed from the mod: it is decided by
 * whether the jar ships the class. That is also why nothing here names a mod.
 *
 * Java objects and JS objects are not the same shape, so a jar's instance is a
 * plain object with a class pointer and a field map, and a runtime object is
 * whatever the runtime returned. `new X()` of a runtime class arrives as a
 * holder that is filled in when `<init>` runs — the JVM pushes the reference
 * before the constructor body, so the box has to exist first and be unwrapped
 * afterwards.
 */

const interp = require('./interp');
const { JarClasses, defaultOf, dotted } = require('./classes');

const coerce = interp.coerce;

const unwrap = value => (value && value.$instance !== undefined ? value.$instance : value);

let instanceIDs = 0;

class JarModule {
  /**
   * @param {object} spec
   * @param {Map<string, Uint8Array>} spec.files  the jar's entries
   * @param {object} spec.runtime                 forge/runtime.js
   * @param {object} [spec.log]
   */
  constructor(spec = {}) {
    this.classes = new JarClasses(spec.files || new Map());
    this.runtime = spec.runtime || null;
    this.log = spec.log || (typeof console !== 'undefined' ? console : { log() {}, warn() {}, error() {} });
    this.interpreted = 0;
    this.calls = [];
    this.depth = 0;
    this.maxDepth = spec.maxDepth || 64;
    this.statics = new Map();          /* dottedClass -> Map(nameDesc -> value) */
    this.initialized = new Set();      /* classes whose <clinit> has run */
    this.clinitRuns = new Map();       /* class -> how many times, for tests */
    this.aliases = new Map();          /* 'mixin#name(desc)' -> the class that has it */
    this.mixinInterfaces = new Map();  /* interface a mixin adds -> the class it mixes into */
  }

  /* ---------- the jar's own objects ---------- */

  isJarClass(name) {
    return this.classes.has(dotted(name));
  }

  /**
   * Point a method this jar only *declares* at the class that actually has it.
   *
   * @param {string} owner dotted class in the jar (a mixin)
   * @param {string} name
   * @param {string} desc
   * @param {string} target dotted class the mixin patches
   */
  aliasMethod(owner, name, desc, target) {
    if (!target) return false;
    this.aliases.set(dotted(owner) + '#' + name + String(desc || ''), dotted(target));
    return true;
  }

  /**
   * Record that a mixin makes its target implement an interface.
   *
   * `Mixin implements PlayerSettings` means the target class *is* a
   * `PlayerSettings`, but only after weaving — so `instanceof` against the client's
   * object has to answer from the mixin's `implements`, not from the client's own
   * prototype chain (which never heard of it).
   */
  addMixinInterface(iface, target) {
    if (!iface || !target) return false;
    this.mixinInterfaces.set(dotted(iface), dotted(target));
    return true;
  }

  /** the class a mixin-declared interface was merged into, if any */
  mixinInterfaceTarget(name) {
    return this.mixinInterfaces.get(dotted(name)) || null;
  }

  instanceOf(name) {
    const cls = this.classes.get(name);
    if (!cls) throw new Error('bind: the jar does not ship ' + name);
    const fields = new Map();
    const fill = model => {
      model.fields.forEach(f => fields.set(f.name, defaultOf(f.desc)));
      return model.superName ? this.classes.get(model.superName) : null;
    };
    let cur = fill(cls);
    while (cur) cur = fill(cur);
    return { $jar: cls.name, $fields: fields, $id: ++instanceIDs };
  }

  /**
   * Run a class's static initialiser, once, before anything touches its statics.
   *
   * Java does this implicitly and mods depend on it: a channel or a config object
   * is usually created in `<clinit>`, and calling a static method without it sees
   * `null` where the mod expects its own object. Superclasses initialise first,
   * as in the JVM.
   */
  ensureInitialized(className) {
    const name = dotted(className);
    if (this.initialized.has(name)) return;
    this.initialized.add(name);              /* set first: <clinit> may recurse */
    const cls = this.classes.get(name);
    if (!cls) return;
    if (cls.superName) this.ensureInitialized(cls.superName);
    const clinit = cls.methods.get('<clinit>()V');
    if (!clinit || !clinit.insns) return;
    this.clinitRuns.set(name, (this.clinitRuns.get(name) || 0) + 1);
    this.invokeJar(name, '<clinit>', '()V', [], undefined);
  }

  /** the class that declares `name(desc)`, walking up the jar's own chain */
  findMethod(className, name, desc) {
    const key = String(name) + String(desc || '');
    for (const cls of this.classes.chain(className)) {
      const m = cls.methods.get(key);
      if (m) return { cls, method: m };
    }
    return null;
  }

  staticsOf(className) {
    const name = String(className);
    if (!this.statics.has(name)) this.statics.set(name, new Map());
    return this.statics.get(name);
  }

  /* ---------- calls ---------- */

  /**
   * Run one method of the jar.
   *
   * @param {string} className dotted
   * @param {string} name
   * @param {string} desc
   * @param {Array} args
   * @param {object} [receiver] `this` for an instance method
   */
  invokeJar(className, name, desc, args, receiver) {
    /* A `@Shadow` method has no body in the jar: the mixin class declares the
     * target's method so its own code can call it, and Mixin resolves that call to
     * the target class. The alias is what makes that resolution the port's job
     * rather than a "method is not bound" at the first shadow call. */
    const alias = this.aliases.get(dotted(className) + '#' + name + String(desc || ''));
    if (alias) return this.invokeJar(alias, name, desc, args, receiver);
    this.ensureInitialized(className);
    const found = this.findMethod(className, name, desc);
    if (!found || !found.method.insns) {
      /* not declared here: the runtime or a superclass outside the jar owns it */
      return this.invokeRuntime({ owner: className, name, desc, args, receiver, kind: 'invokevirtual' });
    }
    if (this.depth >= this.maxDepth) {
      throw new Error('bind: call depth ' + this.depth + ' exceeded at ' + className + '.' + name
        + ' — a mod calling itself in a loop is a mod bug, not a loader one');
    }
    this.depth++;
    try {
      this.interpretedMount = found.cls.name;
      this.calls.push(found.cls.name + '.' + name + desc);
      this.interpreted++;
      const isStatic = receiver === undefined || receiver === null;
      const methodArgs = isStatic ? args.slice() : [receiver].concat(args);
      return unwrap(interp.run({
        insns: found.method.insns,
        args: methodArgs,
        host: this.host()
      }));
    } finally {
      this.depth--;
    }
  }

  /**
   * Does this class (or a superclass inside the jar) declare `name(desc)`?
   *
   * Forge only calls the phase methods a `@Mod` class actually has. Asking first is
   * the difference between "this mod has no preInit" and a miss that reads like a
   * broken loader — an obfuscated or Mixin-only mod has neither, and is not at fault.
   */
  declaresMethod(className, name, desc) {
    return !!this.findMethod(className, name, desc);
  }

  /** `Mod.init()` from the outside: an entry point with no arguments */
  callStatic(className, name, desc, args = []) {
    return this.invokeJar(className, name, desc, args, undefined);
  }

  /* ---------- the interpreter's host ---------- */

  invokeRuntime(spec) {
    if (!this.runtime) {
      throw new Error('bind: no runtime to answer ' + spec.owner + '.' + spec.name + spec.desc);
    }
    return unwrap(this.runtime.invoke(spec));
  }

  host() {
    const self = this;
    return {
      getStatic(owner, name, desc) {
        owner = dotted(owner);
        if (self.classes.has(owner)) self.ensureInitialized(owner);
        const statics = self.classes.has(owner) ? self.staticsOf(owner) : null;
        if (statics && statics.has(name + desc)) return coerce(unwrap(statics.get(name + desc)), desc);
        if (statics) return coerce(unwrap(defaultOf(desc)), desc);
        return coerce(unwrap(self.runtime ? self.runtime.getStatic(owner, name, desc) : null), desc);
      },
      putStatic(owner, name, desc, value) {
        owner = dotted(owner);
        if (self.classes.has(owner)) {
          self.staticsOf(owner).set(name + desc, unwrap(value));
          return;
        }
        if (self.runtime && self.runtime.putStatic) self.runtime.putStatic(owner, name, desc, unwrap(value));
      },
      getField(receiver, name, desc, owner) {
        const obj = unwrap(receiver);
        if (obj && obj.$fields) return coerce(unwrap(obj.$fields.get(name)), desc);
        if (self.runtime && self.runtime.getField) return coerce(unwrap(self.runtime.getField(obj, name, desc, owner)), desc);
        return coerce(obj ? obj[name] : undefined, desc);
      },
      putField(receiver, name, desc, value, owner) {
        const obj = unwrap(receiver);
        if (obj && obj.$fields) { obj.$fields.set(name, unwrap(value)); return; }
        if (self.runtime && self.runtime.putField) { self.runtime.putField(obj, name, desc, unwrap(value), owner); return; }
        if (obj) obj[name] = unwrap(value);
      },
      invoke(spec) {
        return self.invokeFromHost(spec);
      },
      newObject(owner) {
        owner = dotted(owner);
        if (self.classes.has(owner)) return self.instanceOf(owner);
        if (self.runtime && self.runtime.newObject) return self.runtime.newObject(owner);
        throw new Error('bind: cannot allocate ' + owner + ' — the jar does not ship it and the runtime does not know it');
      },
      newArray(kind, length, component) {
        if (self.runtime && self.runtime.newArray) return self.runtime.newArray(kind, length, component);
        return new Array(length).fill(kind === 'ref' ? null : 0);
      },
      checkCast(value) { return unwrap(value); },
      isInstance(value, className) {
        const obj = unwrap(value);
        if (self.runtime && self.runtime.isInstance) return self.runtime.isInstance(obj, className);
        return !!obj;
      }
    };
  }

  invokeFromHost(spec) {
    const owner = dotted(spec.owner);
    const receiver = unwrap(spec.receiver);
    const args = (spec.args || []).map(unwrap);

    /* a constructor of a runtime class: fill the holder the JVM already pushed */
    if (spec.name === '<init>' && !this.classes.has(owner)) {
      if (this.runtime && this.runtime.construct) {
        const built = this.runtime.construct(spec.receiver, owner, spec.desc, args);
        return built;
      }
    }

    if (this.classes.has(owner)) {
      /* an instance of a runtime class can still be asked to run jar code? no:
       * dispatch on the jar class, with the receiver as `this` */
      const found = this.findMethod(owner, spec.name, spec.desc);
      if (found) {
        return this.invokeJar(owner, spec.name, spec.desc, args, spec.kind === 'invokestatic' ? undefined : receiver);
      }
      /* the jar does not declare it: inherited from a class outside the jar */
      return this.invokeRuntime(Object.assign({}, spec, { args, receiver }));
    }

    return this.invokeRuntime(Object.assign({}, spec, { args, receiver }));
  }

  /* ---------- Forge's view of a jar object ---------- */

  /**
   * `EventBus.register(this)` needs a JS object whose methods carry the
   * `@SubscribeEvent` metadata (see eventbus.js). A jar instance has no JS
   * methods at all, so this builds the equivalent: one function per handler, each
   * running the bytecode with the instance as `this`.
   */
  handlersFor(instance, eventTypeFor) {
    const obj = unwrap(instance);
    if (!obj || !obj.$jar) return null;
    const shim = { $jar: obj.$jar, $instance: obj, $handlers: [] };
    const seen = new Set();
    for (const cls of this.classes.chain(obj.$jar)) {
      cls.handlers.forEach(h => {
        if (seen.has(h.name + h.desc)) return;
        seen.add(h.name + h.desc);
        const eventType = eventTypeFor ? eventTypeFor(h.eventType) : null;
        if (!eventType) {
          this.log.warn('[forgejs] ' + obj.$jar + '.' + h.name + ' listens for '
            + h.eventType + ', which this runtime has no event class for');
          return;
        }
        const fn = event => this.invokeJar(obj.$jar, h.name, h.desc, [event], obj);
        fn.$subscribeEvent = {
          eventType,
          priority: eventType.__priority || undefined,
          receiveCanceled: h.receiveCanceled,
          priorityName: h.priority
        };
        shim[h.name] = fn;
        shim.$handlers.push(h);
      });
    }
    return shim;
  }
}

module.exports = { JarModule, unwrap };
