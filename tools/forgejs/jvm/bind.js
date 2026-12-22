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
const { matchesGenericType } = require('../forge/event-contracts');
const { JavaThrowable } = require('../forge/java-lang');
const { JarClasses, defaultOf, dotted } = require('./classes');

const coerce = interp.coerce;

/**
 * Interface methods a jar class inherits as a *default*, which this build compiled
 * into each of its own implementing classes instead of keeping once.
 *
 * The client calls every layer as `obj.$shouldCombineTextures()`, and for its own
 * layers that method exists per class. A jar class that implements the interface
 * declares only what it overrides, so there is no function to find for the default —
 * and the JVM's answer is the interface's, which is `false` here. Written out by
 * name rather than guessed: an invented default would be a wrong answer that looks
 * like a working one.
 */
const INTERFACE_DEFAULTS = {
  'net.minecraft.client.renderer.entity.layers.LayerRenderer': {
    shouldCombineTextures: false
  }
};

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
    this.frames = [];
    this.maxDepth = spec.maxDepth || 64;
    this.statics = new Map();          /* dottedClass -> Map(nameDesc -> value) */
    this.initialized = new Set();      /* classes whose <clinit> has run */
    this.clinitErrors = new Map();     /* class -> the error its <clinit> threw */
    this.clinitRuns = new Map();       /* class -> how many times, for tests */
    this.aliases = new Map();          /* 'mixin#name(desc)' -> the class that has it */
    this.protos = new Map();            /* class -> the prototype its instances share */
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

  /**
   * The prototype every instance of a jar class shares.
   *
   * The client does not go through this port to call a jar object: it calls it the
   * way it calls its own, `obj.$doRenderLayer(...)` / `obj.$shouldCombineTextures()`,
   * because that is TeaVM's calling convention. A jar instance is a holder
   * (`$jar`, `$fields`), so without these shims the first client method that stores
   * one and calls it throws `$doRenderLayer is not a function` — and a mixin mod
   * that hands the client a layer renderer gets it back as a type error mid-frame.
   *
   * The shims are non-enumerable and inherited, so a jar object still looks like
   * `{ $jar, $fields }` to anything that enumerates it (gson, `for..in`), and the
   * client's virtual dispatch finds them where it looks: on the instance.
   */
  protoOf(name) {
    const dottedName = dotted(name);
    if (this.protos.has(dottedName)) return this.protos.get(dottedName);
    const proto = Object.create(null);
    const jar = this;
    const reserved = new Set(['$jar', '$class', '$fields', '$id', '$instance']);
    const define = (holder, fn) => {
      if (reserved.has(holder) || Object.prototype.hasOwnProperty.call(proto, holder)) return;
      Object.defineProperty(proto, holder, {
        value: fn, enumerable: false, writable: true, configurable: true
      });
    };
    for (const cls of this.classes.chain(dottedName)) {
      for (const [key, method] of cls.methods) {
        const at = key.indexOf('(');
        if (at <= 0) continue;
        const member = key.slice(0, at);
        if (member.charCodeAt(0) === 0x3C) continue;      /* <init>, <clinit> */
        define('$' + member, function () {
          return jar.invokeJar(cls.name, member, key.slice(at),
            Array.prototype.slice.call(arguments), this);
        });
      }
    }
    /* the interface defaults, by the class's own `implements` list */
    for (const cls of this.classes.chain(dottedName)) {
      for (const iface of cls.interfaces || []) {
        const defaults = INTERFACE_DEFAULTS[dotted(iface)];
        if (!defaults) continue;
        for (const member of Object.keys(defaults)) {
          const value = defaults[member];
          define('$' + member, () => value);
        }
      }
    }
    this.protos.set(dottedName, proto);
    return proto;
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
    const instance = Object.create(this.protoOf(cls.name));
    instance.$jar = cls.name;
    instance.$fields = fields;
    instance.$id = ++instanceIDs;
    return instance;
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
    if (this.initialized.has(name)) {
      /* A class whose initialiser threw is *erroneous*: the JVM rethrows
       * `NoClassDefFoundError` on every later use rather than handing out default
       * values. This matters — without it a failed static initialiser turns into a
       * `null` that the mod dereferences somewhere else entirely, and the report
       * names the symptom instead of the cause (3dSkinLayers' `Direction` enum is
       * built from `new Vec3i(...)`; a failed initialiser there surfaces as
       * "Vec3i.getX() was called on null" hundreds of frames later). */
      const failed = this.clinitErrors.get(name);
      if (failed) throw failed;
      return;
    }
    this.initialized.add(name);              /* set first: <clinit> may recurse */
    const cls = this.classes.get(name);
    if (!cls) return;
    if (cls.superName) this.ensureInitialized(cls.superName);
    const clinit = cls.methods.get('<clinit>()V');
    if (!clinit || !clinit.insns) return;
    this.clinitRuns.set(name, (this.clinitRuns.get(name) || 0) + 1);
    try {
      this.invokeJar(name, '<clinit>', '()V', [], undefined);
    } catch (error) {
      this.clinitErrors.set(name, error);
      throw error;
    }
  }

  /** Class declarations win; otherwise resolve a maximally specific interface default. */
  findMethod(className, name, desc) {
    const key = String(name) + String(desc || '');
    const chain = this.classes.chain(className);
    for (const cls of chain) {
      const m = cls.methods.get(key);
      if (m) return { cls, method: m };
    }
    if (String(name).startsWith('<') || !chain.some(cls => cls.interfaces?.length)) return null;
    const seen = new Set(), declarations = [];
    const visit = type => {
      if (seen.has(type)) return;
      seen.add(type);
      const cls = this.classes.get(type);
      if (!cls) return;
      const method = cls.methods.get(key);
      if (method && !(method.access & (0x0002 | 0x0008))) declarations.push({ cls, method });
      for (const parent of cls.interfaces || []) visit(parent);
    };
    for (const cls of chain) for (const type of cls.interfaces || []) visit(type);
    const extendsInterface = (cls, name, visited = new Set()) => {
      if (visited.has(cls.name)) return false;
      visited.add(cls.name);
      return (cls.interfaces || []).some(parent => parent === name ||
        (this.classes.has(parent) && extendsInterface(this.classes.get(parent), name, visited)));
    };
    const defaults = declarations.filter(candidate => candidate.method.insns && !declarations.some(other =>
      candidate !== other && extendsInterface(other.cls, candidate.cls.name)));
    if (defaults.length > 1) throw new JavaThrowable('java.lang.IncompatibleClassChangeError',
      'Conflicting interface defaults for ' + className + '.' + key);
    return defaults[0] || null;
  }

  injectSidedProxies(modClass, side, selectedFields) {
    const model = this.classes.get(dotted(modClass));
    if (!model) return;
    for (const field of model.fields) {
      if (selectedFields && !selectedFields.has(field.name + field.desc)) continue;
      const annotation = field.annotations.find(entry => entry.type === 'net.minecraftforge.fml.common.SidedProxy');
      if (!annotation) continue;
      if (!(field.access & 0x0008) || !/^L[^;]+;$/.test(field.desc)) {
        throw new Error('bind: @SidedProxy requires a static reference field: ' + model.name + '.' + field.name);
      }
      const target = dotted(annotation.values[side === 'SERVER' ? 'serverSide' : 'clientSide'])
        || model.name + (side === 'SERVER' ? '$ServerProxy' : '$ClientProxy');
      const fieldType = dotted(field.desc.slice(1, -1));
      if (!this.classes.has(target) || (fieldType !== 'java.lang.Object' &&
          ![...this.classes.chain(target)].some(cls => cls.name === fieldType || cls.interfaces.includes(fieldType)))) {
        throw new Error('bind: incompatible @SidedProxy ' + target + ' for ' + model.name + '.' + field.name);
      }
      const ctor = this.classes.get(target).methods.get('<init>()V');
      if (!ctor) throw new Error('bind: @SidedProxy requires a no-argument constructor: ' + target);
      this.ensureInitialized(model.name);
      const proxy = this.instanceOf(target);
      this.invokeJar(target, '<init>', '()V', [], proxy);
      this.staticsOf(model.name).set(field.name + field.desc, proxy);
    }
  }

  staticsOf(className) {
    const name = String(className);
    if (!this.statics.has(name)) this.statics.set(name, new Map());
    return this.statics.get(name);
  }

  /**
   * A jar class's static field, by name, for reflection (`Class.getEnumConstants`,
   * `getField(...).get(null)`). The initialiser runs first, exactly as a
   * `getstatic` would; the declared descriptor comes from the class file, so the
   * answer is coerced to the field's own type.
   */
  readStaticField(className, name) {
    const owner = dotted(className);
    const cls = this.classes.get(owner);
    if (!cls) return undefined;
    const field = (cls.fields || []).find(entry => entry.name === name && (entry.access & 0x0008));
    if (!field) {
      if (this.classes.has(owner)) {
        let parent = cls.superName;
        const seen = new Set([owner]);
        while (parent && !seen.has(parent)) {
          seen.add(parent);
          const sup = this.classes.get(parent);
          if (!sup) break;
          const onParent = (sup.fields || []).find(entry => entry.name === name && (entry.access & 0x0008));
          if (onParent) return this.host().getStatic(owner, name, onParent.desc);
          parent = sup.superName;
        }
        return undefined;
      }
      return undefined;
    }
    return this.host().getStatic(owner, name, field.desc);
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
    this.frames.push({ className: found.cls.name, methodName: name, pc: 0, lines: found.method.lines });
    try {
      this.interpretedMount = found.cls.name;
      this.calls.push(found.cls.name + '.' + name + desc);
      this.interpreted++;
      /* A static method has no `this`: local 0 is its first argument. Reading the
       * class file's own flags is what keeps a caller that passed a receiver out of
       * curiosity from shifting every argument by one — `aload_0` would have been
       * that receiver instead of the value the method was written for. */
      const isStatic = (found.method.access & 0x0008) !== 0
        || receiver === undefined || receiver === null;
      const methodArgs = isStatic ? [] : [receiver];
      interp.descriptorArgs(desc).forEach((type, index) => {
        methodArgs.push(coerce(args[index], type));
        if (type === 'J' || type === 'D') methodArgs.push(interp.HOLE);
      });
      return unwrap(interp.run({
        insns: found.method.insns,
        /* a jar's own `try { ... } catch (...)`: the ranges and handlers that say
         * which throws this method catches instead of passing on */
        handlers: found.method.handlers || [],
        args: methodArgs,
        host: this.host()
      }));
    } finally {
      this.frames.pop();
      this.depth--;
    }
  }

  getTraceFrames() {
    return this.frames.slice().reverse().map(({ className, methodName, pc, lines = [] }) => {
      let start = -1, lineNumber = -1;
      for (const line of lines) if (line.pc <= pc && line.pc >= start) { start = line.pc; lineNumber = line.line; }
      return { className, methodName, lineNumber };
    });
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

  /**
   * A lambda, built from its `invokedynamic` call site.
   *
   * Java's `LambdaMetafactory` turns a call site into an object whose one method
   * calls the body the bootstrap names. That is exactly what this does: the object
   * answers the call site's name (`test`, `accept`, `run`), and calling it goes back
   * through the same dispatch every other call takes, so a lambda that calls the
   * client suspends no differently from a method that does.
   *
   * @param {{name: string, desc: string, bootstrap: ?object}} indy
   * @param {Array} captures  values the call site closed over, in order
   */
  lambdaOf(indy, captures) {
    const bootstrap = indy && indy.bootstrap;
    const args = (bootstrap && bootstrap.args) || [];
    const impl = args[1] || null;
    const holder = String(indy.desc || '');
    const iface = holder.slice(holder.indexOf(')') + 1).replace(/^L/, '').replace(/;$/, '').replace(/\//g, '.');
    if (!impl || !impl.name) {
      throw new Error('bind: ' + String(indy.name) + ' has no lambda body — this bootstrap ('
        + String(bootstrap && bootstrap.method && bootstrap.method.name) + ') is not LambdaMetafactory');
    }
    const KIND = { 5: 'invokevirtual', 6: 'invokestatic', 7: 'invokespecial', 8: 'invokespecial', 9: 'invokeinterface' };
    const kind = KIND[impl.kind] || 'invokestatic';
    const closed = captures || [];
    const target = {
      $lambda: iface,
      $impl: impl.name + impl.desc,
      $captured: closed.length
    };
    target[String(indy.name)] = (...passed) => {
      const list = closed.concat(passed);
      if (impl.kind === 8) { // REF_newInvokeSpecial: a constructor reference allocates first
        const instance = this.host().newObject(impl.owner);
        this.invokeFromHost({ owner: impl.owner, name: '<init>', desc: impl.desc, args: list,
          receiver: instance, kind: 'invokespecial' });
        return unwrap(instance);
      }
      if (kind === 'invokestatic') {
        return unwrap(this.invokeFromHost({ owner: impl.owner, name: impl.name, desc: impl.desc, args: list, kind }));
      }
      /* an instance body: the receiver was captured when the lambda was made */
      const receiver = closed.length ? closed[0] : passed.shift();
      const rest = closed.length ? list.slice(1) : passed;
      return unwrap(this.invokeFromHost({ owner: impl.owner, name: impl.name, desc: impl.desc, args: rest, receiver, kind }));
    };
    /* the compiler's own naming of the body, so a report can name the code that runs */
    Object.defineProperty(target, 'toString', { value: () => 'lambda:' + impl.owner + '.' + impl.name });
    return target;
  }

  /* ---------- the interpreter's host ---------- */

  invokeRuntime(spec) {
    if (!this.runtime) {
      throw new Error('bind: no runtime to answer ' + spec.owner + '.' + spec.name + spec.desc);
    }
    const result = unwrap(this.runtime.invoke(spec));
    if (spec.owner === 'net.minecraft.client.renderer.texture.TextureMap' &&
        spec.desc === '(Lnet/minecraft/util/ResourceLocation;)Lnet/minecraft/client/renderer/texture/TextureAtlasSprite;' &&
        ['func_174942_a', 'registerSprite'].includes(spec.name)) {
      this.runtime.client?.observeSprite?.(spec.receiver, spec.args[0], result);
    }
    return result;
  }

  useNativeFieldLayout(layoutFor) {
    if (this.nativeFieldLayout) throw new Error('Native field layout already installed');
    this.nativeFieldLayout = layoutFor;
    this.nativeAddedFields = new WeakMap();
    this.nativeReceiverTypes = new WeakMap();
  }

  bindNativeReceiver(receiver, owner) {
    if (!receiver || typeof receiver !== 'object') return;
    const previous = this.nativeReceiverTypes.get(receiver);
    if (!previous || this.classes.chain(owner).some(cls => cls.name === previous)) {
      this.nativeReceiverTypes.set(receiver, owner);
    }
  }

  nativeAddedField(obj, name, desc, owner) {
    if (!obj || typeof obj !== 'object' || !this.nativeFieldLayout) return null;
    const type = dotted(owner);
    const layout = this.nativeFieldLayout(type);
    if (!layout || layout.has(name + ':' + desc)) return null;
    if (!this.classes.get(type)?.fields.some(field => field.name === name && field.desc === desc && !(field.access & 8))) return null;
    let fields = this.nativeAddedFields.get(obj);
    if (!fields) this.nativeAddedFields.set(obj, fields = new Map());
    return { fields, key: type + ':' + name + ':' + desc };
  }

  host() {
    const self = this;
    return this.interpreterHost ||= {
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
        if (obj && obj.$fields && obj.$fields.has(name)) return coerce(unwrap(obj.$fields.get(name)), desc);
        const added = self.nativeAddedField(obj, name, desc, owner);
        if (added) return coerce(added.fields.has(added.key) ? added.fields.get(added.key) : defaultOf(desc), desc);
        if (self.runtime && self.runtime.getField) return coerce(unwrap(self.runtime.getField(obj, name, desc, owner)), desc);
        return coerce(obj ? obj[name] : undefined, desc);
      },
      putField(receiver, name, desc, value, owner) {
        const obj = unwrap(receiver);
        if (obj && obj.$fields) {
          if (dotted(owner) === 'net.minecraftforge.common.ticket.SimpleTicket' && name === 'isValid' && desc === 'Z') { obj.valid = !!unwrap(value); return; }
          if (!obj.$fields.has(name) && self.runtime?.writeInheritedClientField?.(obj, name, unwrap(value), dotted(owner))) return;
          obj.$fields.set(name, unwrap(value)); return;
        }
        const added = self.nativeAddedField(obj, name, desc, owner);
        if (added) { added.fields.set(added.key, unwrap(value)); return; }
        if (self.runtime && self.runtime.putField) { self.runtime.putField(obj, name, desc, unwrap(value), owner); return; }
        if (obj) obj[name] = unwrap(value);
      },
      invoke(spec) {
        const frame = self.frames[self.frames.length - 1];
        if (frame && spec.pc !== undefined) frame.pc = spec.pc;
        return self.invokeFromHost(spec);
      },
      newObject(owner) {
        owner = dotted(owner);
        if (self.classes.has(owner)) return self.instanceOf(owner);
        if (self.runtime && self.runtime.newObject) return self.runtime.newObject(owner);
        throw new Error('bind: cannot allocate ' + owner + ' — the jar does not ship it and the runtime does not know it');
      },
      classToken(name) { return self.runtime?.classToken?.(name) ?? { $class: name }; },
      newArray(kind, length, component) {
        if (self.runtime && self.runtime.newArray) return self.runtime.newArray(kind, length, component);
        return new Array(length).fill(kind === 'ref' ? null : 0);
      },
      lambda(indy, captures) { return self.lambdaOf(indy, captures); },
      /* a new-object holder -> the instance the runtime built for it */
      unwrap(value) { return unwrap(value); },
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

    if (spec.kind === 'invokevirtual' || spec.kind === 'invokeinterface') {
      if (receiver == null && this.classes.has(owner)) throw new JavaThrowable('java.lang.NullPointerException');
      const receiverType = receiver?.$jar || (receiver && this.nativeReceiverTypes?.get(receiver));
      if (receiverType && this.findMethod(receiverType, spec.name, spec.desc)) {
        return this.invokeJar(receiverType, spec.name, spec.desc, args, receiver);
      }
    }

    if (this.classes.has(owner)) {
      /* an instance of a runtime class can still be asked to run jar code? no:
       * dispatch on the jar class, with the receiver as `this` */
      const found = this.findMethod(owner, spec.name, spec.desc);
      if (found) {
        return this.invokeJar(owner, spec.name, spec.desc, args, spec.kind === 'invokestatic' ? undefined : receiver);
      }
      /* Resolve inherited calls against the first parent outside the JAR. */
      const chain = this.classes.chain(owner);
      const parent = chain[chain.length - 1]?.superName;
      return this.invokeRuntime(Object.assign({}, spec, { owner: parent || owner, args, receiver }));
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
        const fn = event => {
          if (!matchesGenericType(event, h.genericEventType)) return;
          return this.invokeJar(obj.$jar, h.name, h.desc, [event], obj);
        };
        fn.$subscribeEvent = {
          eventType,
          priority: eventType.__priority || undefined,
          receiveCanceled: h.receiveCanceled,
          priorityName: h.priority
        };
        // Java permits overloaded subscribers; a single JS property per name loses them.
        const key = Object.hasOwn(shim, h.name) ? h.name + h.desc : h.name;
        Object.defineProperty(shim, key, { value: fn });
        shim.$handlers.push({ ...h, key });
      });
    }
    return shim;
  }
}

module.exports = { JarModule, unwrap };
