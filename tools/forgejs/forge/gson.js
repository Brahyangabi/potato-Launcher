/* Gson: the JSON library every 1.12.2 mod is compiled against.
 *
 * Minecraft ships Gson, so no mod bundles it and every mod's config class is written
 * as `new GsonBuilder().setPrettyPrinting().create()` plus `gson.fromJson(reader,
 * Config.class)`. Without it a mod cannot start at all, and it is not one mod's
 * problem: packets, model files and lang overrides use it too.
 *
 * The pieces, and what each has to do to be usable by bytecode:
 *
 *   JsonElement  object / array / primitive / null, with java's accessors
 *   JsonObject   an ordered map of name -> element (order is the file's order)
 *   JsonArray    a list of elements
 *   JsonParser   text -> element
 *   Gson         element <-> a jar's own object, walking its fields by reflection
 *
 * The serialiser goes through `jar-reflection.js`, so a field is the field the class
 * file declares: private, inherited, annotated or not. A field the class marks
 * `transient` or `static` is skipped, which is what Gson does and what a mod's
 * `@Expose`-free config expects.
 */

const JAVA_ESCAPES = { '"': '\\"', '\\': '\\\\', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f' };

/* The collection views a JsonObject answers as a Map. The runtime dispatches
 * `iterator()`, `size()`, `toArray()` and the rest on these by method name, so
 * they need the same methods the JDK shims carry — imported lazily to avoid a
 * cycle with jdk.js, which does not require gson. */
let _jdk = null;
const jdk = () => (_jdk ??= require('./jdk'));
function* javaEntries(map) {
  if (!map) return;
  if (map.entries instanceof Map) { yield* map.entries.entries(); return; }
  if (map.map instanceof Map) { yield* map.map.entries(); return; }
  if (Array.isArray(map)) { for (const pair of map) yield pair; }
}

function quote(text) {
  return '"' + String(text).replace(/[\\"\n\r\t\b\f\u0000-\u001f]/g, ch => JAVA_ESCAPES[ch]
    || '\\u' + ('000' + ch.charCodeAt(0).toString(16)).slice(-4)) + '"';
}

/* ---------- the element types ---------- */

class JsonElement {
  isJsonObject() { return false; }
  isJsonArray() { return false; }
  isJsonPrimitive() { return false; }
  isJsonNull() { return false; }
  getAsJsonObject() { return this; }
  getAsJsonArray() { return this; }
  getAsJsonPrimitive() { return this; }
  getAsString() { return String(this); }
  getAsInt() { return Number(this.getAsString()) | 0; }
  getAsLong() { return Number(this.getAsString()); }
  getAsDouble() { return Number(this.getAsString()); }
  getAsFloat() { return Number(this.getAsString()); }
  getAsShort() { return Number(this.getAsString()) | 0; }
  getAsByte() { return Number(this.getAsString()) | 0; }
  getAsBoolean() { return !!this.getAsString(); }
  getAsCharacter() { return this.getAsString().charCodeAt(0) || 0; }
  getAsNumber() { return Number(this.getAsString()); }
  getAsBigInteger() { return this.getAsString(); }
  getAsBigDecimal() { return this.getAsString(); }
  deepCopy() { return this; }
  toString() { return 'null'; }
}

class JsonNull extends JsonElement {
  isJsonNull() { return true; }
  getAsString() { return null; }
  toString() { return 'null'; }
  deepCopy() { return this; }
}

class JsonPrimitive extends JsonElement {
  constructor(value) {
    super();
    if (value instanceof JsonPrimitive) this.value = value.value;
    else if (value === undefined || value === null) this.value = null;
    else if (typeof value === 'boolean') this.value = value;
    else if (typeof value === 'number') this.value = value;
    else this.value = String(value);
  }
  isJsonPrimitive() { return true; }
  isBoolean() { return typeof this.value === 'boolean'; }
  isNumber() { return typeof this.value === 'number'; }
  isString() { return typeof this.value === 'string'; }
  getAsString() { return this.value === null ? null : String(this.value); }
  getAsInt() { return Number(this.value) | 0; }
  getAsLong() { return Number(this.value); }
  getAsDouble() { return Number(this.value); }
  getAsFloat() { return Number(this.value); }
  getAsShort() { return Number(this.value) | 0; }
  getAsByte() { return Number(this.value) | 0; }
  getAsBoolean() { return typeof this.value === 'boolean' ? this.value : !!Number(this.value); }
  getAsCharacter() { return String(this.value).length ? String(this.value).charCodeAt(0) : 0; }
  getAsNumber() { return Number(this.value); }
  deepCopy() { return new JsonPrimitive(this.value); }
  equals(other) {
    return !!(other && other.$javaClass === 'com.google.gson.JsonPrimitive' && other.value === this.value);
  }
  hashCode() { return typeof this.value === 'number' ? (Number(this.value) | 0) : String(this.value).length; }
  toString() {
    if (this.value === null) return 'null';
    if (typeof this.value === 'boolean') return this.value ? 'true' : 'false';
    if (typeof this.value === 'number') return String(this.value);
    return quote(this.value);
  }
}

class JsonArray extends JsonElement {
  constructor() {
    super();
    this.items = [];
    this.$javaClass = 'com.google.gson.JsonArray';
  }
  isJsonArray() { return true; }
  add(value) {
    this.items.push(value instanceof JsonElement ? value : toElement(value));
    return undefined;
  }
  set(index, value) {
    this.items[Number(index) | 0] = value instanceof JsonElement ? value : toElement(value);
    return this.items[Number(index) | 0];
  }
  get(index) { return this.items[Number(index) | 0] || null; }
  remove(index) { return this.items.splice(Number(index) | 0, 1)[0] || null; }
  size() { return this.items.length; }
  isEmpty() { return this.items.length === 0; }
  iterator() {
    let at = 0;
    const items = this.items;
    return { hasNext: () => at < items.length, next: () => items[at++], remove: () => undefined };
  }
  forEach(fn) { this.items.forEach(fn); }
  deepCopy() {
    const copy = new JsonArray();
    this.items.forEach(item => copy.add(item.deepCopy ? item.deepCopy() : item));
    return copy;
  }
  equals(other) {
    return !!(other && other.items && other.items.length === this.items.length
      && other.items.every((item, at) => (item.equals ? item.equals(this.items[at]) : item === this.items[at])));
  }
  hashCode() { return this.items.length; }
  toString() { return '[' + this.items.map(item => item.toString()).join(',') + ']'; }
}

class JsonObject extends JsonElement {
  constructor() {
    super();
    this.entries = new Map();
    this.$javaClass = 'com.google.gson.JsonObject';
  }
  isJsonObject() { return true; }
  add(name, value) {
    this.entries.set(String(name), value instanceof JsonElement ? value : toElement(value));
    return undefined;
  }
  addProperty(name, value) { this.add(name, new JsonPrimitive(value)); }
  remove(name) { const had = this.entries.get(String(name)) || null; this.entries.delete(String(name)); return had; }
  get(name) {
    const key = String(name);
    return this.entries.has(key) ? this.entries.get(key) : null;
  }
  has(name) { return this.entries.has(String(name)); }
  /* `JsonObject` is a Map<String, JsonElement>, and a mod iterates it that way:
   * `entrySet()`, `keySet()` and `get()` are mixed with the Gson names in one
   * method. LinkedTreeMap (`TomlTable`) additionally calls `put`/`containsKey`
   * and `keySet().toArray(new String[0])`. */
  entrySet() {
    const map = this;
    return new (jdk().JavaSet)([...this.entries.keys()].map(key => ({
      getKey: () => key,
      getValue: () => map.entries.get(key),
      setValue: next => { const previous = map.entries.get(key); map.entries.set(key, next); return previous; },
      $javaClass: 'java.util.Map$Entry'
    })));
  }
  keySet() { return new (jdk().JavaSet)([...this.entries.keys()]); }
  values() { return new (jdk().JavaList)([...this.entries.values()]); }
  put(key, value) {
    const name = String(key);
    const had = this.entries.has(name);
    const previous = this.entries.get(name);
    this.entries.set(name, value);
    return had ? previous : null;
  }
  containsKey(key) { return this.entries.has(String(key)); }
  containsValue(value) {
    for (const entry of this.entries.values()) if (entry === value) return true;
    return false;
  }
  clear() { this.entries.clear(); }
  putAll(other) {
    if (!other) return;
    for (const [key, value] of javaEntries(other)) this.entries.set(String(key), value);
  }
  forEach(fn) {
    this.entries.forEach((value, key) => {
      /* a BiConsumer from a jar answers `accept`, a JS closure is called directly */
      if (fn && typeof fn.accept === 'function') fn.accept(key, value);
      else if (typeof fn === 'function') fn(key, value);
    });
  }
  iterator() { return this.entrySet().iterator(); }
  remove(key) { const name = String(key); const had = this.entries.has(name); const previous = this.entries.get(name); this.entries.delete(name); return had ? previous : null; }
  size() { return this.entries.size; }
  isEmpty() { return this.entries.size === 0; }
  deepCopy() {
    const copy = new JsonObject();
    this.entries.forEach((value, key) => copy.add(key, value.deepCopy ? value.deepCopy() : value));
    return copy;
  }
  equals(other) {
    return !!(other && other.entries && other.entries.size === this.entries.size
      && [...this.entries.entries()].every(([key, value]) => {
        const mine = other.entries.get(key);
        return mine !== undefined && (value.equals ? value.equals(mine) : value === mine);
      }));
  }
  hashCode() { return this.entries.size; }
  toString() { return '{"' + [...this.entries.entries()].map(([key, value]) => key + '":' + value.toString()).join(',"') + '}'; }
}

/** any JS value -> a JsonElement, which is what `add(boolean)` and friends need */
function toElement(value) {
  if (value instanceof JsonElement) return value;
  if (value === null || value === undefined) return new JsonNull();
  return new JsonPrimitive(value);
}

/* ---------- parsing ---------- */

function parseJson(text) {
  let at = 0;
  const source = String(text === undefined || text === null ? '' : text);

  const skip = () => {
    while (at < source.length) {
      const ch = source[at];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { at++; continue; }
      /* comments: json5 allows them and a mod's config file is json5 */
      if (ch === '/' && source[at + 1] === '/') { while (at < source.length && source[at] !== '\n') at++; continue; }
      if (ch === '/' && source[at + 1] === '*') {
        at += 2;
        while (at < source.length && !(source[at] === '*' && source[at + 1] === '/')) at++;
        at += 2;
        continue;
      }
      break;
    }
  };

  const fail = what => { throw new Error('com.google.gson.JsonSyntaxException: ' + what + ' at ' + at); };

  const string = () => {
    const mark = source[at];
    if (mark !== '"' && mark !== "'") fail('expected a string');
    const close = mark;
    at++;
    let out = '';
    while (at < source.length) {
      const ch = source[at++];
      if (ch === close) return out;
      if (ch !== '\\') { out += ch; continue; }
      const escape = source[at++];
      if (escape === 'n') out += '\n';
      else if (escape === 't') out += '\t';
      else if (escape === 'r') out += '\r';
      else if (escape === 'b') out += '\b';
      else if (escape === 'f') out += '\f';
      else if (escape === 'u') { out += String.fromCharCode(parseInt(source.substr(at, 4), 16)); at += 4; }
      else out += escape;
    }
    return fail('unterminated string');
  };

  const number = () => {
    const start = at;
    if (source[at] === '-' || source[at] === '+') at++;
    while (at < source.length && /[0-9.]/.test(source[at])) at++;
    if (source[at] === 'e' || source[at] === 'E') {
      at++;
      if (source[at] === '-' || source[at] === '+') at++;
      while (at < source.length && /[0-9]/.test(source[at])) at++;
    }
    const text = source.slice(start, at);
    const value = Number(text);
    return isNaN(value) ? fail('bad number ' + text) : value;
  };

  const word = () => {
    const start = at;
    while (at < source.length && /[A-Za-z_$]/.test(source[at])) at++;
    return source.slice(start, at);
  };

  const value = () => {
    skip();
    const ch = source[at];
    if (ch === '{') {
      at++;
      const object = new JsonObject();
      skip();
      if (source[at] === '}') { at++; return object; }
      while (at < source.length) {
        skip();
        const key = (source[at] === '"' || source[at] === "'") ? string() : String(word());
        skip();
        if (source[at] !== ':') fail('expected :');
        at++;
        object.add(key, value());
        skip();
        if (source[at] === ',') { at++; continue; }
        if (source[at] === '}') { at++; return object; }
        fail('expected , or }');
      }
    }
    if (ch === '[') {
      at++;
      const array = new JsonArray();
      skip();
      if (source[at] === ']') { at++; return array; }
      while (at < source.length) {
        array.add(value());
        skip();
        if (source[at] === ',') { at++; continue; }
        if (source[at] === ']') { at++; return array; }
        fail('expected , or ]');
      }
    }
    if (ch === '"' || ch === "'") return new JsonPrimitive(string());
    if (ch === '-' || ch === '+' || /[0-9]/.test(ch || '')) return new JsonPrimitive(number());
    const token = word();
    if (token === 'true') return new JsonPrimitive(true);
    if (token === 'false') return new JsonPrimitive(false);
    if (token === 'null') return new JsonNull();
    return fail('unexpected ' + token);
  };

  skip();
  if (at >= source.length) return new JsonNull();
  return value();
}

/* ---------- writing ---------- */

function writeElement(element, pretty, indent) {
  const pad = pretty ? indent || '' : '';
  const inner = pretty ? (indent || '') + '  ' : '';
  if (element instanceof JsonObject) {
    if (!element.entries.size) return '{}';
    const parts = [...element.entries.entries()].map(([key, item]) =>
      (pretty ? inner : '') + quote(key) + (pretty ? ': ' : ':') + writeElement(item, pretty, inner));
    return pretty ? '{\n' + parts.join(',\n') + '\n' + pad + '}' : '{' + parts.join(',') + '}';
  }
  if (element instanceof JsonArray) {
    if (!element.items.length) return '[]';
    const parts = element.items.map(item => (pretty ? inner : '') + writeElement(item, pretty, inner));
    return pretty ? '[\n' + parts.join(',\n') + '\n' + pad + ']' : '[' + parts.join(',') + ']';
  }
  return element.toString();
}

/* ---------- the factory ---------- */

/**
 * @param {object} opts
 * @param {object} opts.reflection  `createJarReflection`'s return value
 * @param {function} [opts.callStatic] `(owner, name, desc, args)` for `values()` on an enum
 * @param {function} [opts.isJarClass]
 */
function createGson(opts = {}) {
  const reflection = opts.reflection;
  const isJarClass = typeof opts.isJarClass === 'function' ? opts.isJarClass : () => false;

  const ACC_STATIC = 0x0008;
  const ACC_TRANSIENT = 0x0080;
  const ACC_SYNTHETIC = 0x1000;

  /** `Config.class` -> 'a.b.Config', whether it arrived as a token, a name or a TypeToken */
  function classNameOf(type) {
    if (!type) return null;
    if (typeof type === 'string') return type.replace(/\//g, '.');
    if (type.$class) return String(type.$class).replace(/\//g, '.');
    if (type.$type && type.$type.$class) return String(type.$type.$class).replace(/\//g, '.');
    if (type.$raw && type.$raw.$class) return String(type.$raw.$class).replace(/\//g, '.');
    return null;
  }

  /* ----- jars -> elements ----- */

  function elementOf(value, seen) {
    if (value === null || value === undefined) return new JsonNull();
    if (value instanceof JsonElement) return value;
    if (typeof value === 'boolean') return new JsonPrimitive(value);
    if (typeof value === 'number') return new JsonPrimitive(value);
    if (typeof value === 'string') return new JsonPrimitive(value);
    if (value.$enumName !== undefined) return new JsonPrimitive(value.$enumName);
    if (Array.isArray(value)) {
      const array = new JsonArray();
      value.forEach(item => array.add(elementOf(item, seen)));
      return array;
    }
    if (value instanceof Map) {
      const object = new JsonObject();
      value.forEach((item, key) => object.add(String(key), elementOf(item, seen)));
      return object;
    }
    if (value.items && value.map === undefined && typeof value.size === 'function') {
      /* this port's JavaList */
      const array = new JsonArray();
      value.items.forEach(item => array.add(elementOf(item, seen)));
      return array;
    }
    if (value.map instanceof Map) {
      /* this port's JavaMap */
      const object = new JsonObject();
      value.map.forEach((item, key) => object.add(String(key), elementOf(item, seen)));
      return object;
    }
    if (value.$jar) {
      const guard = seen || new Set();
      if (guard.has(value)) return new JsonNull();       /* a cycle: gson emits null */
      guard.add(value);
      const object = new JsonObject();
      fieldsFor(value.$jar).forEach(field => {
        if (field.access & ACC_STATIC || field.access & ACC_TRANSIENT || field.access & ACC_SYNTHETIC) return;
        const fieldValue = reflection.readField(value, field);
        if (fieldValue === undefined) return;
        if (typeof fieldValue === 'number' && field.desc === 'Z') {
          object.add(field.name, new JsonPrimitive(!!fieldValue));
          return;
        }
        /* a `float` field written as java writes it: `Float.toString` is the shortest
         * text that round-trips through a 32-bit float, not the double's expansion */
        if (typeof fieldValue === 'number' && field.desc === 'F') {
          object.add(field.name, new JsonPrimitive(Number(Number(fieldValue).toPrecision(7))));
          return;
        }
        object.add(field.name, elementOf(fieldValue, guard));
      });
      guard.delete(value);
      return object;
    }
    return new JsonNull();
  }

  /** the fields gson sees: the superclass's first, then this class's, no duplicates */
  function fieldsFor(className) {
    const chain = [];
    let name = className;
    const seen = new Set();
    while (name && isJarClass(name) && !seen.has(name)) {
      seen.add(name);
      chain.unshift(name);
      const model = reflection.modelOf ? reflection.modelOf(name) : null;
      name = model ? model.superName : null;
    }
    const out = [];
    const named = new Set();
    chain.forEach(owner => {
      reflection.fieldsOf(owner, false).forEach(field => {
        if (field.owner !== owner) return;
        if (named.has(field.name)) return;
        named.add(field.name);
        out.push(field);
      });
    });
    return out;
  }

  function jsonFor(value, pretty) {
    return writeElement(elementOf(value), !!pretty);
  }

  /* ----- elements -> jars ----- */

  function valueFor(element, desc, className) {
    const type = String(desc || '');
    if (type === 'Z') return element instanceof JsonNull ? false : element.getAsBoolean();
    if (type === 'I' || type === 'S' || type === 'B') return element instanceof JsonNull ? 0 : (element.getAsInt() | 0);
    if (type === 'J') return element instanceof JsonNull ? 0 : element.getAsLong();
    if (type === 'F' || type === 'D') return element instanceof JsonNull ? 0 : element.getAsDouble();
    if (type === 'C') return element instanceof JsonNull ? 0 : element.getAsCharacter();
    if (type === 'Ljava.lang.String;' || type === 'Ljava/lang/String;') {
      return element instanceof JsonNull ? null : element.getAsString();
    }
    if (type === 'Ljava.lang.Object;' || type === 'Ljava/lang/Object;') return plainOf(element);
    if (type.charAt(0) === '[') {
      const component = type.slice(1);
      if (!(element instanceof JsonArray)) return [];
      const out = [];
      element.items.forEach(item => out.push(valueFor(item, component, null)));
      return out;
    }
    if (type.charAt(0) === 'L') {
      const target = type.slice(1, -1).replace(/\//g, '.');
      if (target === 'java.util.List' || target === 'java.util.ArrayList' || target === 'java.util.Collection') {
        const out = [];
        if (element instanceof JsonArray) element.items.forEach(item => out.push(plainOf(item)));
        return out;
      }
      if (target === 'java.util.Map' || target === 'java.util.LinkedHashMap' || target === 'java.util.HashMap') {
        return plainOf(element);
      }
      return objectFor(element, target);
    }
    return plainOf(element);
  }

  function plainOf(element) {
    if (element instanceof JsonObject) {
      const object = {};
      element.entries.forEach((item, key) => { object[key] = plainOf(item); });
      return object;
    }
    if (element instanceof JsonArray) return element.items.map(item => plainOf(item));
    if (element instanceof JsonNull) return null;
    return element.value;
  }

  /** JSON object -> an instance of a jar class, through its no-arg constructor */
  function objectFor(element, className) {
    if (element instanceof JsonNull) return null;
    if (!isJarClass(className)) return plainOf(element);
    let instance = null;
    try {
      instance = reflection.constructObject(className, '()V', []);
    } catch (e) {
      /* a class with no no-arg constructor: gson would fail too, but an unsupported
       * constructor here is not worth losing the whole file over */
      return plainOf(element);
    }
    if (!(element instanceof JsonObject)) return instance;
    fieldsFor(className).forEach(field => {
      if (field.access & ACC_STATIC || field.access & ACC_TRANSIENT || field.access & ACC_SYNTHETIC) return;
      if (!element.has(field.name)) return;
      const value = valueFor(element.get(field.name), field.desc, className);
      reflection.writeField(instance, field, value);
    });
    return instance;
  }

  /* ----- the classes a jar constructs ----- */

  class GsonBuilder {
    constructor() {
      this.$javaClass = 'com.google.gson.GsonBuilder';
      this.pretty = false;
      this.nulls = false;
    }
    setPrettyPrinting() { this.pretty = true; return this; }
    serializeNulls() { this.nulls = true; return this; }
    setLenient() { return this; }
    disableHtmlEscaping() { return this; }
    setDateFormat() { return this; }
    excludeFieldsWithModifiers() { return this; }
    excludeFieldsWithoutExposeAnnotation() { return this; }
    setFieldNamingPolicy() { return this; }
    registerTypeAdapter() { return this; }
    registerTypeHierarchyAdapter() { return this; }
    setVersion() { return this; }
    addSerializationExclusionStrategy() { return this; }
    addDeserializationExclusionStrategy() { return this; }
    create() { return new Gson(this); }
  }

  class Gson {
    constructor(builder) {
      this.$javaClass = 'com.google.gson.Gson';
      this.pretty = !!(builder && builder.pretty);
      this.nulls = !!(builder && builder.nulls);
    }
    toJson(value, typeOrWriter, writer) {
      const text = jsonFor(value, this.pretty);
      /* `toJson(Object, Appendable)` writes into the stream; `toJson(Object, JsonWriter)`
       * goes through the writer's own sink; `toJson(Object, Type)` returns the text */
      if (typeOrWriter && typeOrWriter.$javaClass === 'com.google.gson.stream.JsonWriter' && typeof typeOrWriter.$write === 'function') {
        typeOrWriter.$write(text); return null;
      }
      if (typeOrWriter && typeof typeOrWriter.write === 'function') { typeOrWriter.write(text); return null; }
      if (writer && writer.$javaClass === 'com.google.gson.stream.JsonWriter' && typeof writer.$write === 'function') {
        writer.$write(text); return null;
      }
      if (writer && typeof writer.write === 'function') { writer.write(text); return null; }
      return text;
    }
    toJsonTree(value) { return elementOf(value); }
    fromJson(source, type) {
      if (source && source.$javaClass === 'com.google.gson.stream.JsonReader' && source.$reader) source = source.$reader;
      const text = typeof source === 'string' ? source
        : (source && typeof source.readAll === 'function' ? source.readAll()
          : (source && typeof source.getText === 'function' ? source.getText() : String(source)));
      const element = source instanceof JsonElement ? source : parseJson(text);
      const name = classNameOf(type);
      if (!name) return plainOf(element);
      if (name === 'com.google.gson.JsonElement' || name === 'com.google.gson.JsonObject'
        || name === 'com.google.gson.JsonArray' || name === 'com.google.gson.JsonPrimitive') {
        return element;
      }
      if (name === 'java.lang.String') return element instanceof JsonNull ? null : element.getAsString();
      if (name === 'java.lang.Integer' || name === 'java.lang.Long' || name === 'java.lang.Double'
        || name === 'java.lang.Float' || name === 'java.lang.Number') {
        return element instanceof JsonNull ? 0 : element.getAsDouble();
      }
      if (name === 'java.lang.Boolean') return element instanceof JsonNull ? false : element.getAsBoolean();
      return objectFor(element, name);
    }
    fromJsonReader(reader, type) { return this.fromJson(reader, type); }
    newJsonReader(reader) {
      return {
        $javaClass: 'com.google.gson.stream.JsonReader',
        $reader: reader,
        setLenient() {},
        isLenient() { return true; },
        peek() { return { name: () => 'BEGIN_OBJECT' }; },
        beginObject() {}, endObject() {}, beginArray() {}, endArray() {}, close() {},
        nextName() { return null; }, nextString() { return null; }, nextInt() { return 0; },
        nextBoolean() { return false; }, skipValue() {}
      };
    }
    newJsonWriter(writer) {
      /* `toJson(element, writer)` serialises into the underlying Writer; the
       * writer object also answers the builder calls a mod makes on it by hand */
      const sink = writer && typeof writer.write === 'function' ? writer : null;
      const jsonWriter = {
        $javaClass: 'com.google.gson.stream.JsonWriter',
        $writer: sink,
        $indent: '  ',
        $pretty: this.pretty,
        $write: text => { if (sink) sink.write(text); },
        setIndent(indent) { jsonWriter.$indent = String(indent); jsonWriter.$pretty = true; return jsonWriter; },
        setSerializeNulls(flag) { return jsonWriter; },
        serializeNulls() { return jsonWriter; },
        setLenient() { return jsonWriter; },
        setHtmlSafe() { return jsonWriter; },
        name() { return jsonWriter; },
        value() { return jsonWriter; },
        nullValue() { return jsonWriter; },
        beginObject() { return jsonWriter; }, endObject() { return jsonWriter; },
        beginArray() { return jsonWriter; }, endArray() { return jsonWriter; },
        flush() { if (sink && typeof sink.flush === 'function') sink.flush(); },
        close() { jsonWriter.flush(); if (sink && typeof sink.close === 'function') sink.close(); },
        write(text) { jsonWriter.$write(String(text)); return jsonWriter; }
      };
      return jsonWriter;
    }
    getAdapter() { return { toJsonTree: value => elementOf(value), fromJsonTree: element => plainOf(element) }; }
    getDelegateAdapter() { return this.getAdapter(); }
  }

  const CLASSES = {
    'com.google.gson.Gson': Gson,
    'com.google.gson.GsonBuilder': GsonBuilder,
    'com.google.gson.JsonObject': JsonObject,
    'com.google.gson.JsonArray': JsonArray,
    'com.google.gson.JsonPrimitive': JsonPrimitive,
    'com.google.gson.JsonNull': JsonNull,
    'com.google.gson.internal.LinkedTreeMap': JsonObject
  };

  const STATICS = {
    'com.google.gson.JsonNull': { INSTANCE: new JsonNull() },
    'com.google.gson.internal.$Gson$Types': {}
  };

  const STATIC_METHODS = {
    'com.google.gson.JsonParser': {
      parseString: text => parseJson(text),
      parse: text => parseJson(text),
      parseReader: reader => parseJson(reader && (reader.readAll ? reader.readAll() : reader.getText ? reader.getText() : String(reader)))
    },
    'com.google.gson.JsonPrimitive': {
      createBoolean: value => new JsonPrimitive(!!value),
      createNumber: value => new JsonPrimitive(Number(value)),
      createString: value => new JsonPrimitive(String(value))
    }
  };

  return {
    CLASSES, STATICS, STATIC_METHODS,
    parseJson, jsonFor, elementOf, objectFor, valueFor, plainOf,
    JsonObject, JsonArray, JsonPrimitive, JsonNull, JsonElement, Gson, GsonBuilder
  };
}

module.exports = { createGson, parseJson, toElement };
