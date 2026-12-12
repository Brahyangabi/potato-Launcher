/* The JDK pieces a mod's own code uses — collections, mostly.
 *
 * This is not the client's API and not Forge's: it is the language runtime every
 * mod is written against, and it has to behave, because a mod's logic is written
 * in terms of it. `Map.put` returning the previous value, `List.add` returning
 * whether the list changed, `Iterator.hasNext` running out — get those wrong and
 * a mod's config or packet handling breaks in a way that looks like our loader.
 *
 * The wrappers keep Java's method names so the dispatcher can be generic: a call
 * whose receiver has a JS method of that name is just called.
 */

class JavaIterator {
  constructor(items, sink) {
    this.items = items;
    this.index = 0;
    this.sink = sink || null;      /* a list/map, so remove() can act on it */
    this.removed = false;
  }
  hasNext() { return this.index < this.items.length; }
  next() {
    if (!this.hasNext()) throw new Error('java.util.NoSuchElementException');
    this.removed = false;
    return this.items[this.index++];
  }
  remove() {
    if (this.index === 0 || this.removed) throw new Error('java.lang.IllegalStateException');
    this.items.splice(--this.index, 1);
    this.removed = true;
  }
}

class JavaMap {
  constructor(entries) {
    this.map = new Map();
    if (entries && entries.map) entries.map.forEach((v, k) => this.map.set(k, v));
    else if (Array.isArray(entries)) entries.forEach(pair => this.map.set(pair[0], pair[1]));
  }
  put(key, value) {
    const had = this.map.has(key);
    const previous = this.map.get(key);
    this.map.set(key, value);
    return had ? previous : null;
  }
  get(key) { return this.map.has(key) ? this.map.get(key) : null; }
  getOrDefault(key, fallback) { return this.map.has(key) ? this.map.get(key) : fallback; }
  containsKey(key) { return this.map.has(key); }
  containsValue(value) {
    for (const v of this.map.values()) if (v === value) return true;
    return false;
  }
  remove(key) {
    const had = this.map.has(key);
    const previous = this.map.get(key);
    this.map.delete(key);
    return had ? previous : null;
  }
  size() { return this.map.size; }
  isEmpty() { return this.map.size === 0; }
  clear() { this.map.clear(); }
  putAll(other) { if (other && other.map) other.map.forEach((v, k) => this.map.set(k, v)); }
  keySet() { return new JavaSet([...this.map.keys()]); }
  values() { return new JavaList([...this.map.values()]); }
  entrySet() {
    return new JavaList([...this.map.entries()].map(([k, v]) => ({
      getKey: () => k,
      getValue: () => v,
      setValue: next => { this.map.set(k, next); return v; }
    })));
  }
  forEach(fn) { this.map.forEach((v, k) => fn(k, v)); }
  iterator() { return this.entrySet().iterator(); }
}

class JavaList {
  constructor(items) {
    this.items = Array.isArray(items) ? items.slice() : (items ? [...items] : []);
  }
  add(value) { this.items.push(value); return true; }
  addAt(index, value) { this.items.splice(index, 0, value); }
  get(index) { return index >= 0 && index < this.items.length ? this.items[index] : null; }
  set(index, value) {
    if (index < 0 || index >= this.items.length) throw new Error('java.lang.IndexOutOfBoundsException');
    const previous = this.items[index];
    this.items[index] = value;
    return previous;
  }
  removeAt(index) { return this.items.splice(index, 1)[0]; }
  remove(value) {
    const at = this.items.indexOf(value);
    if (at < 0) return false;
    this.items.splice(at, 1);
    return true;
  }
  contains(value) { return this.items.indexOf(value) >= 0; }
  indexOf(value) { return this.items.indexOf(value); }
  size() { return this.items.length; }
  isEmpty() { return this.items.length === 0; }
  clear() { this.items.length = 0; }
  addAll(other) {
    (other && other.items ? other.items : other || []).forEach(v => this.items.push(v));
    return true;
  }
  toArray() { return this.items.slice(); }
  iterator() { return new JavaIterator(this.items); }
  subList(from, to) { return new JavaList(this.items.slice(from, to)); }
  sort(fn) {
    if (fn) this.items.sort((a, b) => fn(a, b));
    else this.items.sort();
    return this;
  }
}

class JavaSet {
  constructor(items) {
    this.set = new Set(items || []);
  }
  add(value) { const had = this.set.has(value); this.set.add(value); return !had; }
  contains(value) { return this.set.has(value); }
  remove(value) { return this.set.delete(value); }
  size() { return this.set.size; }
  isEmpty() { return this.set.size === 0; }
  clear() { this.set.clear(); }
  iterator() { return new JavaIterator([...this.set]); }
  addAll(other) {
    (other ? [...(other.set || other)] : []).forEach(v => this.set.add(v));
    return true;
  }
}

/* `new DecimalFormat("#.##")` is how mods pretty-print numbers; `StringBuilder`
 * is how they build strings. Both are plain JS underneath. */
class JavaDecimalFormat {
  constructor(pattern) {
    this.pattern = String(pattern === undefined ? '#,##0.###' : pattern);
  }
  format(value) {
    const n = Number(value);
    if (!isFinite(n)) return String(value);
    const pattern = this.pattern;
    const percent = pattern.indexOf('%') >= 0;
    const scaled = percent ? n * 100 : n;
    const dot = pattern.indexOf('.');
    const decimals = dot < 0 ? 0 : pattern.slice(dot + 1).replace(/[^0#]/g, '').length;
    const grouping = pattern.indexOf(',') >= 0;
    let text = scaled.toFixed(decimals);
    if (decimals > 0 && pattern.indexOf('0', dot + 1) < 0) {
      text = text.replace(/\.?0+$/, '');
    }
    if (grouping) {
      const parts = text.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      text = parts.join('.');
    }
    return text + (percent ? '%' : '');
  }
  parse(text) { return parseFloat(String(text).replace(/[^0-9.\-]/g, '')); }
}

class JavaStringBuilder {
  constructor(initial) {
    this.parts = initial === undefined ? [] : [String(initial)];
  }
  append(value) { this.parts.push(String(value)); return this; }
  appendCodePoint(code) { this.parts.push(String.fromCharCode(code)); return this; }
  insert(at, value) {
    const text = this.toString();
    this.parts = [text.slice(0, at) + String(value) + text.slice(at)];
    return this;
  }
  reverse() { this.parts = [[...this.toString()].reverse().join('')]; return this; }
  length() { return this.toString().length; }
  charAt(index) { return this.toString().charAt(index); }
  setLength(n) { this.parts = [this.toString().slice(0, n)]; }
  toString() { return this.parts.join(''); }
}

/* java.util.Objects and friends are used constantly around collections */
const STATICS = {
  'java.util.Objects': {
    requireNonNull: value => {
      if (value === null || value === undefined) throw new Error('java.lang.NullPointerException');
      return value;
    },
    equals: (a, b) => (a === b ? true : (a === null || b === null ? false : a === b)),
    hashCode: value => {
      if (value === null || value === undefined) return 0;
      if (typeof value === 'string') {
        let h = 0;
        for (let i = 0; i < value.length; i++) h = (Math.imul(31, h) + value.charCodeAt(i)) | 0;
        return h;
      }
      return 0;
    },
    toString: value => String(value)
  },
  'java.util.Collections': {
    emptyList: () => new JavaList([]),
    emptyMap: () => new JavaMap(),
    emptySet: () => new JavaSet([]),
    singletonList: value => new JavaList([value]),
    unmodifiableList: list => list,
    unmodifiableMap: map => map,
    sort: list => { list.sort(); return undefined; }
  },
  'java.util.Arrays': {
    asList: values => new JavaList(Array.isArray(values) ? values : [values]),
    toString: values => (Array.isArray(values) ? '[' + values.join(', ') + ']' : String(values))
  }
};

const CLASSES = {
  'java.util.HashMap': JavaMap,
  'java.util.Map': JavaMap,
  'java.util.LinkedHashMap': JavaMap,
  'java.util.TreeMap': JavaMap,
  'java.util.concurrent.ConcurrentHashMap': JavaMap,
  'java.util.ArrayList': JavaList,
  'java.util.List': JavaList,
  'java.util.LinkedList': JavaList,
  'java.util.HashSet': JavaSet,
  'java.util.Set': JavaSet,
  'java.util.LinkedHashSet': JavaSet,
  'java.util.TreeSet': JavaSet,
  'java.text.DecimalFormat': JavaDecimalFormat,
  'java.text.NumberFormat': JavaDecimalFormat,
  'java.lang.StringBuilder': JavaStringBuilder,
  'java.lang.StringBuffer': JavaStringBuilder
};

/* static methods of JDK classes: called with no receiver */
const STATIC_METHODS = {
  'java.lang.String': {
    format: (template, ...args) => {
      let at = 0;
      return String(template).replace(/%([sdif%.])/g, (match, kind) => {
        if (kind === '%') return '%';
        const value = args[at++];
        if (kind === 'd' || kind === 'i') return String(Math.trunc(Number(value)));
        if (kind === 'f') return Number(value).toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
        return String(value);
      });
    },
    valueOf: value => String(value),
    join: (separator, values) => (values ? [...(values.items || values)].join(String(separator)) : '')
  },
  'java.lang.Integer': {
    toString: value => String(value | 0),
    toHexString: value => (value >>> 0).toString(16),
    valueOf: value => value | 0,
    parseInt: (text, radix) => parseInt(String(text), radix === undefined ? 10 : radix),
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b)
  },
  'java.lang.Long': {
    toString: value => String(value),
    valueOf: value => value
  },
  'java.lang.System': {
    currentTimeMillis: () => Date.now(),
    nanoTime: () => (typeof performance !== 'undefined' ? Math.floor(performance.now() * 1e6) : Date.now() * 1e6),
    getProperty: key => (String(key).indexOf('os') === 0 ? 'linux' : 'forgejs'),
    arraycopy: (from, fromAt, to, toAt, length) => {
      for (let i = 0; i < length; i++) to[toAt + i] = from[fromAt + i];
    },
    lineSeparator: () => String.fromCharCode(10),
    exit: () => { /* a mod does not get to stop the launcher */ }
  },
  'java.lang.Character': {
    isDigit: c => /[0-9]/.test(String.fromCharCode(c)),
    isLetter: c => /[a-zA-Z]/.test(String.fromCharCode(c)),
    isWhitespace: c => /\s/.test(String.fromCharCode(c)),
    toLowerCase: c => String.fromCharCode(c).toLowerCase().charCodeAt(0),
    toUpperCase: c => String.fromCharCode(c).toUpperCase().charCodeAt(0)
  },
  'java.util.UUID': {
    fromString: text => text,
    randomUUID: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
      const r = (Math.random() * 16) | 0;
      return (ch === 'x' ? r : ((r & 3) | 8)).toString(16);
    })
  }
};

module.exports = { CLASSES, STATICS, STATIC_METHODS, JavaMap, JavaList, JavaSet, JavaIterator, JavaDecimalFormat, JavaStringBuilder };
