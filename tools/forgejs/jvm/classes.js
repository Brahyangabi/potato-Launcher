/* A jar's classes as data, so the interpreter and the loader can both use them.
 *
 * Nothing here interprets anything: it reads each `.class` with the class reader
 * (with annotations on, because `@SubscribeEvent` is how Forge discovers handlers)
 * and hands back a model with the pieces FML actually looks at — the superclass,
 * the declared members keyed by name+descriptor, the static field storage, and the
 * handlers with the event class they take and their priority.
 *
 * Keyed by `name + desc` rather than by name: Java allows overloads, and a mod with
 * two `init()` methods is not a bug.
 */

const { parse } = require('../../mod2efi/lib/classfile');
const { compat } = require('../bytes');

const SUBSCRIBE = 'net.minecraftforge.fml.common.eventhandler.SubscribeEvent';
const PRIORITIES = ['HIGHEST', 'HIGH', 'NORMAL', 'LOW', 'LOWEST'];

const dotted = name => String(name || '').replace(/\//g, '.');
const key = (name, desc) => String(name) + String(desc || '');

/** the first parameter type of a method descriptor, as a dotted class name */
function firstParam(desc) {
  const text = String(desc || '');
  const end = text.indexOf(')');
  if (end < 0) return null;
  const args = text.slice(1, end);
  if (!args) return null;
  let at = 0;
  while (args[at] === '[') at++;
  if (args[at] === 'L') return dotted(args.slice(at + 1, args.indexOf(';', at)));
  const primitive = { I: 'int', J: 'long', F: 'float', D: 'double', Z: 'boolean', B: 'byte', C: 'char', S: 'short' };
  return primitive[args[at]] || null;
}

/** the initial value of a field, from its descriptor */
function defaultOf(desc) {
  const t = String(desc || '');
  if (t === 'I' || t === 'S' || t === 'B' || t === 'C' || t === 'Z') return 0;
  if (t === 'J') return 0n;
  if (t === 'F') return 0;
  if (t === 'D') return 0;
  return null;
}

function model(cls) {
  const methods = new Map();
  (cls.methods || []).forEach(m => methods.set(key(m.name, m.desc), m));

  const handlers = [];
  (cls.methods || []).forEach(m => {
    const ann = (m.annotations || []).find(a => a.type === SUBSCRIBE);
    if (!ann) return;
    const priority = ann.values && ann.values.priority && ann.values.priority.name
      ? String(ann.values.priority.name).toUpperCase()
      : 'NORMAL';
    // Forge's generic event handlers compare the declared type argument to
    // IGenericEvent.getGenericType(). A raw listener remains unfiltered.
    const generic = /^\(L[^;<]+<L([^;<]+);>;\)V$/.exec(m.signature || '');
    handlers.push({
      name: m.name,
      desc: m.desc,
      eventType: firstParam(m.desc),
      genericEventType: generic ? dotted(generic[1]) : null,
      priority: PRIORITIES.indexOf(priority) >= 0 ? priority : 'NORMAL',
      receiveCanceled: !!(ann.values && ann.values.receiveCanceled)
    });
  });

  return {
    name: dotted(cls.name),
    superName: cls.superName ? dotted(cls.superName) : null,
    access: cls.access,
    annotations: cls.annotations || [],
    fields: cls.fields || [],
    /* what the class implements: a Mixin's `implements` is how the methods it
     * merges into the target become reachable through an interface the mod casts
     * to, so the list is data the port needs, not decoration */
    interfaces: (cls.interfaces || []).map(dotted),
    methods,
    handlers,
    statics: new Map(),
    parsed: cls
  };
}

/**
 * Every class in a jar, parsed on demand.
 *
 * @param {Map<string, Uint8Array>} files entry name -> bytes
 */
class JarClasses {
  constructor(files) {
    this.files = files instanceof Map ? files : new Map(Object.entries(files || {}));
    this.loaded = new Map();
    this.inspected = new Map();
    this.problems = [];
    this.classSource = null;
    this.localTransformer = null;
  }

  useClassSource(source, pipeline) {
    if (this.classSource) throw new Error('A class definition source is already installed');
    for (const name of this.loaded.keys()) {
      if (source.has(name)) throw new Error('Class was resolved before coremod startup: ' + name);
    }
    this.classSource = { source, pipeline };
  }

  useLocalTransformer(transform) {
    if (this.localTransformer) throw new Error('Local class transformer already installed');
    this.localTransformer = transform;
  }

  readClassBytes(name) {
    const key = dotted(name);
    const local = this.files.get(key.replace(/\./g, '/') + '.class');
    if (local) return local;
    const source = this.classSource?.source;
    return source?.has(key) ? source.read(key).bytes : null;
  }

  /** entry names, e.g. `com/example/ModMain` */
  entries() {
    return [...this.files.keys()].filter(n => n.endsWith('.class') && !n.startsWith('META-INF/'));
  }

  // Discovery may inspect annotations from a different physical side without
  // defining the class or invoking SideTransformer.
  inspectClass(path) {
    if (this.inspected.has(path)) return this.inspected.get(path);
    const bytes = this.files.get(path);
    if (!bytes) return null;
    let metadata = null;
    try {
      const parsed = parse(compat(bytes), { annotations: true, invisibleAnnotations: true });
      metadata = { name: parsed.name, annotations: parsed.annotations, fields: parsed.fields };
    } catch (_) { /* Invalid classes are diagnosed on definition. */ }
    this.inspected.set(path, metadata);
    return metadata;
  }

  inspectAnnotations(path) { return this.inspectClass(path)?.annotations ?? []; }

  has(name) {
    const entry = dotted(name).replace(/\./g, '/') + '.class';
    return this.files.has(entry) || !!this.classSource?.source.has(dotted(name));
  }

  /**
   * The model for a class, or null when the jar does not ship it. A jar asking for
   * a class it does not carry is a question for the runtime (a Forge or Minecraft
   * class), not an error yet.
   */
  get(name) {
    const dottedName = dotted(name);
    if (this.loaded.has(dottedName)) return this.loaded.get(dottedName);
    const entry = dottedName.replace(/\./g, '/') + '.class';
    const external = this.classSource;
    if (external?.source.has(dottedName)) {
      if (this.files.has(entry)) throw new Error('Multiple sources for class ' + dottedName);
      const input = external.source.read(dottedName);
      return external.pipeline.define(input.rawName ?? dottedName, dottedName, input.bytes,
        (_, bytes) => {
          const parsed = parse(compat(bytes), { annotations: true, invisibleAnnotations: true, lineNumbers: true });
          if (dotted(parsed.name) !== dottedName) throw new Error('Expected definition for ' + dottedName);
          const built = model(parsed);
          this.loaded.set(dottedName, built);
          return built;
        });
    }
    const bytes = this.files.get(entry);
    if (!bytes) return null;
    const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const buf = this.localTransformer ? this.localTransformer(dottedName, input) : input;
    let parsed;
    try {
      /* Mixin's annotations are @Retention(CLASS), so they sit in
       * RuntimeInvisibleAnnotations: a reader that only asks for the visible ones
       * sees a mixin class with no target and an injector with no injection point. */
      parsed = parse(compat(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)),
        { annotations: true, invisibleAnnotations: true, lineNumbers: true });
    } catch (e) {
      this.problems.push(entry + ': ' + e.message);
      return null;
    }
    const built = model(parsed);
    this.loaded.set(dottedName, built);
    return built;
  }

  /** class -> superclasses -> ... , stopping when the jar runs out */
  chain(name) {
    const out = [];
    const seen = new Set();
    let cur = this.get(name);
    while (cur && !seen.has(cur.name)) {
      seen.add(cur.name);
      out.push(cur);
      cur = cur.superName ? this.get(cur.superName) : null;
    }
    return out;
  }

  /** every class that declares `@SubscribeEvent` handlers, for reporting */
  allHandlers() {
    const out = [];
    this.entries().forEach(entry => {
      const cls = this.get(entry.slice(0, -6));
      if (!cls) return;
      cls.handlers.forEach(h => out.push(Object.assign({ cls: cls.name }, h)));
    });
    return out;
  }
}

module.exports = { JarClasses, model, firstParam, defaultOf, key, dotted, SUBSCRIBE, PRIORITIES };
