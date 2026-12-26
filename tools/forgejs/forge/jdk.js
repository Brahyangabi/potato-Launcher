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

const { JavaThrowable } = require('./java-lang');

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
    const [value] = this.items.splice(--this.index, 1);
    if (this.sink) this.sink(value);
    this.removed = true;
  }
}

class JavaMap {
  constructor(entries) {
    this.map = new Map();
    if (Array.isArray(entries)) entries.forEach(pair => this.map.set(pair[0], pair[1]));
    else if (entries?.map instanceof Map) entries.map.forEach((v, k) => this.map.set(k, v));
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
    return new JavaList([...this.map.keys()].map(k => ({
      getKey: () => k,
      getValue: () => this.map.get(k),
      setValue: next => this.put(k, next)
    })));
  }
  forEach(fn) { this.map.forEach((v, k) => fn(k, v)); }
  iterator() { return this.entrySet().iterator(); }
}

class JavaEnumMap extends JavaMap {
  constructor(type, universe = null) { super(); this.enumType = type.$class; this.universe = universe; }
  valid(key) { return this.universe ? this.universe.includes(key) : key != null && String(key.$jar).replace(/\//g, '.') === this.enumType; }
  put(key, value) {
    if (key == null) throw new Error('java.lang.NullPointerException');
    if (!this.valid(key)) throw new Error('java.lang.ClassCastException');
    const existed = this.map.has(key);
    const previous = super.put(key, value);
    if (!existed) this.map = new Map([...this.map].sort(([a], [b]) => this.universe ? this.universe.indexOf(a) - this.universe.indexOf(b) : a.$ordinal - b.$ordinal));
    return previous;
  }
}

class JavaList {
  constructor(items) {
    this.items = Array.isArray(items) ? items.slice() : (items ? [...items] : []);
  }
  add(value) { this.items.push(value); return true; }
  addAt(index, value) {
    if (index < 0 || index > this.items.length) throw new Error('java.lang.IndexOutOfBoundsException');
    this.items.splice(index, 0, value);
  }
  get(index) { return index >= 0 && index < this.items.length ? this.items[index] : null; }
  set(index, value) {
    if (index < 0 || index >= this.items.length) throw new Error('java.lang.IndexOutOfBoundsException');
    const previous = this.items[index];
    this.items[index] = value;
    return previous;
  }
  removeAt(index) {
    if (index < 0 || index >= this.items.length) throw new Error('java.lang.IndexOutOfBoundsException');
    return this.items.splice(index, 1)[0];
  }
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
  /* `Collection.toArray()` and `toArray(Object[])`: java returns the array it was
   * given when it is long enough (padding with nulls), a fresh one otherwise — and a
   * caller keeps the reference it passed in, so filling it in place matters. */
  toArray(array) {
    if (!Array.isArray(array)) return this.items.slice();
    for (let i = 0; i < array.length; i++) array[i] = i < this.items.length ? this.items[i] : null;
    return array.length >= this.items.length ? array : this.items.slice();
  }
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
  iterator() { return new JavaIterator([...this.set], value => this.set.delete(value)); }
  addAll(other) {
    (other ? [...(other.set || other)] : []).forEach(v => this.set.add(v));
    return true;
  }
  /* how a mod turns a set into an array it indexes — 3dSkinLayers' `setupModel`
   * walks the model parts it toggles; insertion order, as java's HashSet here is
   * index-ordered by the port's own set */
  toArray(array) {
    const items = [...this.set];
    if (!Array.isArray(array)) return items;
    for (let i = 0; i < array.length; i++) array[i] = i < items.length ? items[i] : null;
    return array.length >= items.length ? array : items;
  }
}

class JavaEnumSet extends JavaSet {
  constructor(universe, items) {
    super();
    this.ordinals = new Map(universe.map((value, ordinal) => [value, ordinal]));
    this.$javaClass = 'java.util.EnumSet';
    this.addAll(items);
  }
  add(value) {
    if (value == null) throw new Error('java.lang.NullPointerException');
    if (!this.ordinals.has(value)) throw new Error('java.lang.ClassCastException');
    const changed = super.add(value);
    if (changed) this.set = new Set([...this.set].sort((a, b) => this.ordinals.get(a) - this.ordinals.get(b)));
    return changed;
  }
  addAll(values) {
    let changed = false;
    for (const value of values?.set || values || []) changed = this.add(value) || changed;
    return changed;
  }
}

function immutableMutation() { throw new Error('java.lang.UnsupportedOperationException'); }

class TObjectIntHashMap extends JavaMap {
  constructor(capacity = 10, loadFactor = 0.5, noEntryValue = 0) {
    super();
    if (capacity < 0 || !(loadFactor > 0 && loadFactor < 1)) throw new JavaThrowable('java.lang.IllegalArgumentException');
    this.noEntry = noEntryValue | 0;
  }
  getNoEntryValue() { return this.noEntry; }
  get(key) { return this.containsKey(key) ? super.get(key) : this.noEntry; }
  put(key, value) { const old = this.get(key); super.put(key, value | 0); return old; }
  putIfAbsent(key, value) { return this.containsKey(key) ? this.get(key) : this.put(key, value); }
  remove(key) { const old = this.get(key); super.remove(key); return old; }
  adjustValue(key, amount) {
    if (!this.containsKey(key)) return false;
    this.put(key, this.get(key) + amount);
    return true;
  }
  increment(key) { return this.adjustValue(key, 1); }
  adjustOrPutValue(key, amount, value) {
    const next = this.containsKey(key) ? (this.get(key) + amount) | 0 : value | 0;
    this.put(key, next);
    return next;
  }
}

class JavaStack extends JavaList {
  push(value) { this.items.push(value); return value; }
  empty() { return this.items.length === 0; }
  peek() { if (this.empty()) throw new JavaThrowable('java.util.EmptyStackException'); return this.items[this.items.length - 1]; }
  pop() { const value = this.peek(); this.items.pop(); return value; }
  search(value) { const index = this.items.findLastIndex(item => sameMapKey(value, item)); return index < 0 ? -1 : this.items.length - index; }
}

class ImmutableSetView extends JavaSet {
  add() { return immutableMutation(); }
  addAll() { return immutableMutation(); }
  remove() { return immutableMutation(); }
  clear() { return immutableMutation(); }
  iterator() {
    const it = super.iterator();
    it.remove = immutableMutation;
    return it;
  }
}

class ImmutableListView extends JavaList {
  add() { return immutableMutation(); }
  addAt() { return immutableMutation(); }
  addAll() { return immutableMutation(); }
  set() { return immutableMutation(); }
  remove() { return immutableMutation(); }
  removeAt() { return immutableMutation(); }
  clear() { return immutableMutation(); }
  sort() { return immutableMutation(); }
  iterator() {
    const it = super.iterator();
    it.remove = immutableMutation;
    return it;
  }
}

function sameMapKey(a, b) {
  return Object.is(a, b) || (a != null && typeof a.equals === 'function' && !!a.equals(b)) ||
    (a != null && typeof a.$equals === 'function' && !!a.$equals(b));
}

class ImmutableJavaMap extends JavaMap {
  findKey(key) {
    for (const candidate of this.map.keys()) if (sameMapKey(key, candidate)) return candidate;
    return undefined;
  }
  get(key) { return super.get(this.findKey(key)); }
  containsKey(key) { return super.containsKey(this.findKey(key)); }
  getOrDefault(key, fallback) { return this.containsKey(key) ? this.get(key) : fallback; }
  put() { return immutableMutation(); }
  putAll() { return immutableMutation(); }
  remove() { return immutableMutation(); }
  clear() { return immutableMutation(); }
  keySet() { return new ImmutableSetView([...this.map.keys()]); }
  values() { return new ImmutableListView([...this.map.values()]); }
  entrySet() {
    return new ImmutableSetView([...this.map].map(([key, value]) => ({
      getKey: () => key, getValue: () => value, setValue: immutableMutation
    })));
  }
}

class ImmutableMapBuilder {
  constructor() { this.entries = []; }
  put(key, value) {
    if (key == null || value == null) throw new Error('java.lang.NullPointerException: ImmutableMap entry');
    this.entries.push([key, value]);
    return this;
  }
  build() {
    const keys = [];
    for (const [key] of this.entries) {
      if (keys.some(existing => sameMapKey(key, existing))) throw new Error('java.lang.IllegalArgumentException: duplicate key');
      keys.push(key);
    }
    const entries = this.compareValues ? this.entries.slice().sort((a, b) => this.compareValues(a[1], b[1])) : this.entries;
    return new ImmutableJavaMap(entries);
  }
  orderEntriesByValue(compare) {
    if (this.compareValues) throw new Error('java.lang.IllegalStateException: value ordering already set');
    this.compareValues = compare;
    return this;
  }
}

const multimapEntry = (key, value) => ({ getKey: () => key, getValue: () => value, setValue: immutableMutation });

// Aggregate views re-read the backing map on each operation. Iterators take
// snapshots; the mutable per-key lists themselves remain write-through.
class MultimapListView extends ImmutableListView {
  constructor(read) {
    super([]);
    Object.defineProperty(this, 'items', { get: read });
  }
}
class MultimapKeyView extends ImmutableSetView {
  constructor(read) {
    super([]);
    Object.defineProperty(this, 'set', { get: () => new Set(read()) });
  }
  contains(key) { return [...this.set].some(other => sameMapKey(key, other)); }
}

class ArrayListMultimap {
  constructor() { this.groups = []; }
  get(key) {
    let group = this.groups.find(([other]) => sameMapKey(key, other));
    if (!group) { group = [key, new JavaList()]; this.groups.push(group); }
    return group[1];
  }
  active() { return this.groups.filter(([, list]) => !list.isEmpty()); }
  put(key, value) { return this.get(key).add(value); }
  putValues(key, values) {
    const items = [...values]; // supports putAll(key, map.get(key))
    if (!items.length) return false;
    this.get(key).addAll(items);
    return true;
  }
  containsKey(key) { return this.active().some(([other]) => sameMapKey(key, other)); }
  containsValue(value) { return this.active().some(([, list]) => list.items.some(other => sameMapKey(value, other))); }
  containsEntry(key, value) {
    const group = this.active().find(([other]) => sameMapKey(key, other));
    return !!group && group[1].items.some(other => sameMapKey(value, other));
  }
  remove(key, value) {
    const group = this.active().find(([other]) => sameMapKey(key, other));
    if (!group) return false;
    const at = group[1].items.findIndex(other => sameMapKey(value, other));
    if (at < 0) return false;
    group[1].removeAt(at);
    return true;
  }
  removeAll(key) {
    const group = this.active().find(([other]) => sameMapKey(key, other));
    if (!group) return new JavaList();
    const copy = new JavaList(group[1].items);
    group[1].clear();
    return copy;
  }
  replaceValues(key, values) {
    const items = [...values];
    const old = this.removeAll(key);
    this.putValues(key, items);
    return old;
  }
  keySet() { return new MultimapKeyView(() => this.active().map(([key]) => key)); }
  values() { return new MultimapListView(() => this.active().flatMap(([, list]) => list.items)); }
  entries() {
    return new MultimapListView(() => this.active().flatMap(([key, list]) => list.items.map(value => multimapEntry(key, value))));
  }
  size() { return this.groups.reduce((total, [, list]) => total + list.size(), 0); }
  isEmpty() { return this.size() === 0; }
  clear() { for (const [, list] of this.groups) list.clear(); }
}

class ImmutableMultimap {
  constructor(groups, unique) {
    const View = unique ? ImmutableSetView : ImmutableListView;
    this.unique = unique;
    this.empty = new View([]);
    this.groups = new ImmutableJavaMap(groups.map(([key, values]) => [key, new View(values)]));
    this.count = groups.reduce((total, [, values]) => total + values.length, 0);
  }
  get(key) { return this.groups.get(key) || this.empty; }
  containsKey(key) { return this.groups.containsKey(key); }
  containsEntry(key, value) { return this.get(key).toArray().some(other => sameMapKey(value, other)); }
  containsValue(value) { return this.values().items.some(other => sameMapKey(value, other)); }
  values() { return new ImmutableListView([...this.groups.map.values()].flatMap(group => group.toArray())); }
  entries() {
    const View = this.unique ? ImmutableSetView : ImmutableListView;
    return new View([...this.groups.map].flatMap(([key, group]) => group.toArray().map(value => multimapEntry(key, value))));
  }
  inverse() {
    if (!this.inverted) {
      const builder = new ImmutableMultimapBuilder(this.unique);
      for (const [key, group] of this.groups.map) for (const value of group.toArray()) builder.put(value, key);
      this.inverted = builder.build();
      this.inverted.inverted = this;
    }
    return this.inverted;
  }
  put() { return immutableMutation(); }
  putAll() { return immutableMutation(); }
  remove() { return immutableMutation(); }
  removeAll() { return immutableMutation(); }
  replaceValues() { return immutableMutation(); }
  clear() { return immutableMutation(); }
  asMap() { return this.groups; }
  keySet() { return this.groups.keySet(); }
  size() { return this.count; }
  isEmpty() { return this.count === 0; }
}

class ImmutableMultimapBuilder {
  constructor(unique) { this.unique = unique; this.groups = []; }
  put(key, value) {
    if (key == null || value == null) throw new Error('java.lang.NullPointerException: ImmutableMultimap entry');
    let group = this.groups.find(([other]) => sameMapKey(key, other));
    if (!group) { group = [key, []]; this.groups.push(group); }
    if (!this.unique || !group[1].some(other => sameMapKey(value, other))) group[1].push(value);
    return this;
  }
  putValues(key, values) {
    if (key == null) throw new Error('java.lang.NullPointerException: ImmutableMultimap key');
    for (const value of values) this.put(key, value);
    return this;
  }
  build() { return new ImmutableMultimap(this.groups, this.unique); }
}

function immutableMultimapFactories(unique) {
  return {
    builder: () => new ImmutableMultimapBuilder(unique),
    of: (...pairs) => {
      const builder = new ImmutableMultimapBuilder(unique);
      for (let i = 0; i < pairs.length; i += 2) builder.put(pairs[i], pairs[i + 1]);
      return builder.build();
    }
  };
}

/* Localized decimal, integer and percent formatting. Keep Java's digit
 * settings on the instance; use Intl only for locale symbols and rendering. */
class JavaDecimalFormat {
  constructor(pattern = '#,##0.###', locale) {
    this.locale = locale?.tag || 'en-US';
    this.parseIntegerOnly = false;
    this.maxInteger = 309;
    this.applyPattern(pattern);
  }
  applyPattern(pattern) {
    this.pattern = String(pattern);
    const positive = this.pattern.split(';')[0];
    const [whole, fraction = ''] = positive.split('.');
    this.style = positive.includes('%') ? 'percent' : 'decimal';
    this.grouping = whole.includes(',');
    this.minInteger = (whole.match(/0/g) || []).length;
    this.minFraction = (fraction.match(/0/g) || []).length;
    this.maxFraction = (fraction.match(/[0#]/g) || []).length;
    this.formatter = null;
  }
  toPattern() { return this.pattern; }
  isGroupingUsed() { return this.grouping; }
  setGroupingUsed(value) { this.grouping = !!value; this.formatter = null; }
  isParseIntegerOnly() { return this.parseIntegerOnly; }
  setParseIntegerOnly(value) { this.parseIntegerOnly = !!value; }
  getMinimumIntegerDigits() { return this.minInteger; }
  getMaximumIntegerDigits() { return this.maxInteger; }
  getMinimumFractionDigits() { return this.minFraction; }
  getMaximumFractionDigits() { return this.maxFraction; }
  setMinimumIntegerDigits(value) { this.minInteger = Math.max(0, value); this.maxInteger = Math.max(this.maxInteger, this.minInteger); this.formatter = null; }
  setMaximumIntegerDigits(value) { this.maxInteger = Math.max(0, value); this.minInteger = Math.min(this.minInteger, this.maxInteger); this.formatter = null; }
  setMinimumFractionDigits(value) { this.minFraction = Math.max(0, value); this.maxFraction = Math.max(this.maxFraction, this.minFraction); this.formatter = null; }
  setMaximumFractionDigits(value) { this.maxFraction = Math.max(0, value); this.minFraction = Math.min(this.minFraction, this.maxFraction); this.formatter = null; }
  getFormatter() {
    return this.formatter ||= new Intl.NumberFormat(this.locale, {
      style: this.style, useGrouping: this.grouping,
      minimumIntegerDigits: Math.min(21, Math.max(1, this.minInteger)),
      minimumFractionDigits: Math.min(20, this.minFraction), maximumFractionDigits: Math.min(20, this.maxFraction),
      roundingMode: 'halfEven'
    });
  }
  format(value) {
    const formatter = this.getFormatter();
    let rendered = formatter.format(typeof value === 'bigint' ? value : Number(value));
    if (this.maxInteger < 309 || this.minInteger === 0) {
      const parts = formatter.formatToParts(value);
      const digits = parts.filter(part => part.type === 'integer').map(part => part.value).join('');
      let discard = Math.max(0, digits.length - this.maxInteger);
      if (this.minInteger === 0 && parts.some(part => part.type === 'fraction') && /^0+$/.test(digits)) discard = digits.length;
      if (discard) {
        let emitted = false;
        rendered = parts.map(part => {
          if (part.type === 'group') return emitted ? part.value : '';
          if (part.type !== 'integer') return part.value;
          const text = part.value.slice(discard);
          discard = Math.max(0, discard - part.value.length);
          emitted ||= text.length > 0;
          return text;
        }).join('');
      }
    }
    return rendered;
  }
  parse(text) {
    const parts = new Intl.NumberFormat(this.locale, { style: this.style }).formatToParts(-12345.67);
    const symbol = type => parts.find(part => part.type === type)?.value;
    let input = String(text).trim();
    for (const [type, replacement] of [['group', ''], ['decimal', '.'], ['minusSign', '-']]) {
      const token = symbol(type);
      if (token) input = input.split(token).join(replacement);
    }
    const digits = new Intl.NumberFormat(this.locale, { useGrouping: false });
    for (let i = 0; i <= 9; i++) input = input.split(digits.format(i)).join(String(i));
    const match = input.match(this.parseIntegerOnly ? /^-?\d+/ : /^-?(?:\d+(?:\.\d*)?|\.\d+)/);
    if (!match || (this.style === 'percent' && !input.slice(match[0].length).trimStart().startsWith(symbol('percentSign')))) {
      throw new Error('java.text.ParseException: Unparseable number');
    }
    return Number(match[0]) / (this.style === 'percent' ? 100 : 1);
  }
}

function numberFormat(kind, locale) {
  const format = new JavaDecimalFormat(kind === 'integer' ? '#,##0' : kind === 'percent' ? '#,##0%' : '#,##0.###', locale);
  if (kind === 'integer') format.setParseIntegerOnly(true);
  format.$javaClass = 'java.text.DecimalFormat';
  return format;
}

const isChar = value => !!value && value.$char === true;

/* A `char[]` reaches this as an array of codes — the parser that builds a string
 * one chunk at a time passes `append(char[])`, and each entry is the number Java
 * would have put in the array. */
const clientText = (value, offset, length) => {
  if (isChar(value)) return String.fromCharCode(value.code);
  if (Array.isArray(value)) {
    const from = Math.max(0, Number(offset) || 0);
    const to = length === undefined ? value.length : from + Number(length);
    return value.slice(from, to).map(code => String.fromCharCode(code)).join('');
  }
  return String(value);
};

class JavaColor {
  constructor(...args) {
    if (args.length <= 2) {
      this.rgba = args[1] ? args[0] | 0 : (0xff000000 | args[0]);
    } else {
      const [red, green, blue, alpha = 255] = args;
      if (![red, green, blue, alpha].every(value => Number.isInteger(value) && value >= 0 && value <= 255)) {
        throw new Error('java.lang.IllegalArgumentException: color component out of range');
      }
      this.rgba = alpha << 24 | red << 16 | green << 8 | blue;
    }
  }
  getRGB() { return this.rgba; }
  getRed() { return (this.rgba >>> 16) & 255; }
  getGreen() { return (this.rgba >>> 8) & 255; }
  getBlue() { return this.rgba & 255; }
  getAlpha() { return this.rgba >>> 24; }
  hashCode() { return this.rgba; }
  equals(other) { return other instanceof JavaColor && this.rgba === other.rgba; }
}

class JavaStringBuilder {
  constructor(initial) {
    this.parts = initial === undefined ? [] : [String(initial)];
    /* `char` is a number in this port, so `append(char c)` cannot be told from
     * `append(int i)` by the value alone — the runtime reads the descriptor and
     * hands a char over tagged. See `charArgs` there. */
    this.$chars = true;
  }
  append(value, offset, length) {
    this.parts.push(clientText(value, offset, length));
    return this;
  }
  appendCodePoint(code) { this.parts.push(String.fromCharCode(code)); return this; }
  insert(at, value) {
    const text = this.toString();
    const chunk = clientText(value);
    this.parts = [text.slice(0, at) + chunk + text.slice(at)];
    return this;
  }
  reverse() { this.parts = [[...this.toString()].reverse().join('')]; return this; }
  /* static `StringBuilder.valueOf(Object)` is `String.valueOf(Object)` — a jar
   * that builds a key from an arbitrary value calls it through the holder class */
  static valueOf(value) {
    if (value === null || value === undefined) return 'null';
    if (typeof value === 'string') return value;
    if (value.$enumName !== undefined) return String(value.$enumName);
    if (typeof value.toString === 'function') return String(value.toString());
    return String(value);
  }
  length() { return this.toString().length; }
  charAt(index) { return this.toString().charAt(index); }
  setLength(n) { this.parts = [this.toString().slice(0, n)]; }
  toString() { return this.parts.join(''); }
}

/* java.util.Objects and friends are used constantly around collections */
const STATICS = {
  /* the charsets a mod names when it opens a reader or writes bytes */
  'java.nio.charset.StandardCharsets': {
    UTF_8: { $javaClass: 'java.nio.charset.Charset', name: () => 'UTF-8', toString: () => 'UTF-8', displayName: () => 'UTF-8' },
    US_ASCII: { $javaClass: 'java.nio.charset.Charset', name: () => 'US-ASCII', toString: () => 'US-ASCII', displayName: () => 'US-ASCII' },
    ISO_8859_1: { $javaClass: 'java.nio.charset.Charset', name: () => 'ISO-8859-1', toString: () => 'ISO-8859-1', displayName: () => 'ISO-8859-1' },
    UTF_16: { $javaClass: 'java.nio.charset.Charset', name: () => 'UTF-16', toString: () => 'UTF-16', displayName: () => 'UTF-16' },
    UTF_16BE: { $javaClass: 'java.nio.charset.Charset', name: () => 'UTF-16BE', toString: () => 'UTF-16BE', displayName: () => 'UTF-16BE' },
    UTF_16LE: { $javaClass: 'java.nio.charset.Charset', name: () => 'UTF-16LE', toString: () => 'UTF-16LE', displayName: () => 'UTF-16LE' }
  },
  /* the boxed primitives' constants, which a jar pushes with `getstatic` */
  'java.lang.Boolean': { TRUE: true, FALSE: false },
  'java.lang.Integer': { MAX_VALUE: 2147483647, MIN_VALUE: -2147483648, SIZE: 32, BYTES: 4, TYPE: { $class: 'int' } },
  'java.lang.Long': { MAX_VALUE: Number.MAX_SAFE_INTEGER, MIN_VALUE: -Number.MAX_SAFE_INTEGER, SIZE: 64, BYTES: 8, TYPE: { $class: 'long' } },
  'java.lang.Short': { MAX_VALUE: 32767, MIN_VALUE: -32768, SIZE: 16, BYTES: 2, TYPE: { $class: 'short' } },
  'java.lang.Byte': { MAX_VALUE: 127, MIN_VALUE: -128, SIZE: 8, BYTES: 1, TYPE: { $class: 'byte' } },
  'java.lang.Double': { MAX_VALUE: Number.MAX_VALUE, MIN_VALUE: Number.MIN_VALUE, NaN: NaN, POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity, SIZE: 64, BYTES: 8, TYPE: { $class: 'double' } },
  'java.lang.Float': { MAX_VALUE: 3.4028235e38, MIN_VALUE: 1.4e-45, NaN: NaN, POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity, SIZE: 32, BYTES: 4, TYPE: { $class: 'float' } },
  'java.lang.Character': { MIN_VALUE: 0, MAX_VALUE: 65535, SIZE: 16, BYTES: 2, TYPE: { $class: 'char' } },
  /* `Character`'s category constants, as the class file numbers them */
  'java.lang.Character': {
    UNASSIGNED: 0, UPPERCASE_LETTER: 1, LOWERCASE_LETTER: 2, TITLECASE_LETTER: 3,
    MODIFIER_LETTER: 4, OTHER_LETTER: 5, NON_SPACING_MARK: 6, ENCLOSING_MARK: 7,
    COMBINING_SPACING_MARK: 8, DECIMAL_DIGIT_NUMBER: 9, LETTER_NUMBER: 10,
    OTHER_NUMBER: 11, SPACE_SEPARATOR: 12, LINE_SEPARATOR: 13, PARAGRAPH_SEPARATOR: 14,
    CONTROL: 15, FORMAT: 16, PRIVATE_USE: 18, SURROGATE: 19, DASH_PUNCTUATION: 20,
    START_PUNCTUATION: 21, END_PUNCTUATION: 22, CONNECTOR_PUNCTUATION: 23,
    OTHER_PUNCTUATION: 24, MATH_SYMBOL: 25, CURRENCY_SYMBOL: 26, MODIFIER_SYMBOL: 27,
    OTHER_SYMBOL: 28,
    MIN_RADIX: 2, MAX_RADIX: 36, MIN_VALUE: 0, MAX_VALUE: 65535,
    MIN_CODE_POINT: 0, MAX_CODE_POINT: 1114111
  },
  'java.util.Objects': {
    /* a lambda handed to `anyMatch` is usually a null check, and `isNull`/`nonNull`
     * are the two a Java 8 method starts with */
    isNull: value => value === null || value === undefined,
    nonNull: value => value !== null && value !== undefined,
    requireNonNullElse: (value, fallback) => (value === null || value === undefined ? fallback : value),
    compare: (a, b) => (a === b ? 0 : (a < b ? -1 : 1)),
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
    emptyList: () => new ImmutableListView([]),
    emptyMap: () => new ImmutableJavaMap(),
    emptySet: () => new ImmutableSetView([]),
    singletonList: value => new ImmutableListView([value]),
    singleton: value => new ImmutableSetView([value]),
    singletonMap: (key, value) => new ImmutableJavaMap([[key, value]]),
    sort: list => { list.sort(); return undefined; }
  },
  'java.text.NumberFormat': {
    getInstance: locale => numberFormat('number', locale),
    getNumberInstance: locale => numberFormat('number', locale),
    getIntegerInstance: locale => numberFormat('integer', locale),
    getPercentInstance: locale => numberFormat('percent', locale)
  },
  'java.util.Arrays': {
    asList: values => new JavaList(Array.isArray(values) ? values : [values]),
    toString: values => (Array.isArray(values) ? '[' + values.join(', ') + ']' : String(values))
  }
};

/* ---------- java.util.concurrent ----------
 * A mod that writes its config off the render thread guards it with a Semaphore and
 * counts with an AtomicInteger. There is one thread inside this port, so a permit
 * never has to wait for anyone; the counters and the lock still answer correctly,
 * which is all the mod's own logic reads back. */
class JavaSemaphore {
  constructor(permits) { this.permits = Number(permits === undefined || permits === null ? 1 : permits); }
  acquire(count) { this.permits -= Number(count === undefined ? 1 : count); }
  tryAcquire(count) {
    const wanted = Number(count === undefined ? 1 : count);
    if (this.permits >= wanted) { this.permits -= wanted; return true; }
    return false;
  }
  release(count) { this.permits += Number(count === undefined ? 1 : count); }
  availablePermits() { return this.permits; }
  drainPermits() { const taken = this.permits; this.permits = 0; return taken; }
  isFair() { return false; }
  hasQueuedThreads() { return false; }
  getQueueLength() { return 0; }
  toString() { return 'Semaphore[' + this.permits + ']'; }
}

/* A FutureTask wraps a Runnable or a Callable so a thread can run it. A mod that
 * hands one to `FMLCommonHandler.callFuture` (GeckoLib does, in preInit) expects
 * the body to have run once the call returns. This port has one thread, so the
 * body runs when `run` is called, and the value or failure is kept for `get`. */
function runFutureBody(task) {
  if (typeof task === 'function') return task();
  const iface = String(task.$lambda || '');
  if (/Callable$/.test(iface) || (!/Runnable$/.test(iface) && typeof task.call === 'function')) return task.call();
  return task.run();
}

class JavaFutureTask {
  constructor(task, result) {
    if (task == null) throw new Error('java.lang.NullPointerException');
    this.task = task;
    this.result = result === undefined ? null : result;
    this.state = 'NEW';
    this.value = null;
    this.failure = null;
  }
  run() {
    if (this.state !== 'NEW') return;
    this.state = 'RUNNING';
    try {
      const returned = runFutureBody(this.task);
      this.value = returned === undefined ? this.result : returned;
      this.state = 'DONE';
    } catch (error) {
      this.failure = error;
      this.state = 'DONE';
    }
  }
  get() {
    if (this.state === 'NEW') this.run();
    if (this.failure) {
      const wrapped = new JavaThrowable('java.util.concurrent.ExecutionException', this.failure.message);
      wrapped.$cause = this.failure;
      throw wrapped;
    }
    return this.value;
  }
  isDone() { return this.state === 'DONE'; }
  isCancelled() { return false; }
  cancel() { return false; }
  toString() { return 'FutureTask[' + this.state.toLowerCase() + ']'; }
}

class JavaAtomic {
  constructor(value) { this.value = value === undefined || value === null ? 0 : value; }
  get() { return this.value; }
  set(value) { this.value = value; }
  lazySet(value) { this.value = value; }
  getAndSet(value) { const previous = this.value; this.value = value; return previous; }
  compareAndSet(expected, update) {
    if (this.value === expected) { this.value = update; return true; }
    return false;
  }
  weakCompareAndSet(expected, update) { return this.compareAndSet(expected, update); }
  incrementAndGet() { this.value = Number(this.value) + 1; return this.value; }
  decrementAndGet() { this.value = Number(this.value) - 1; return this.value; }
  getAndIncrement() { const previous = this.value; this.value = Number(previous) + 1; return previous; }
  getAndDecrement() { const previous = this.value; this.value = Number(previous) - 1; return previous; }
  addAndGet(delta) { this.value = Number(this.value) + Number(delta); return this.value; }
  getAndAdd(delta) { const previous = this.value; this.value = Number(previous) + Number(delta); return previous; }
  updateAndGet(fn) { this.value = fn(this.value); return this.value; }
  toString() { return String(this.value); }
}

class JavaLock {
  constructor() { this.holds = 0; }
  lock() { this.holds++; }
  lockInterruptibly() { this.holds++; }
  unlock() { if (this.holds > 0) this.holds--; }
  tryLock() { this.holds++; return true; }
  isLocked() { return this.holds > 0; }
  isHeldByCurrentThread() { return this.holds > 0; }
  getHoldCount() { return this.holds; }
  newCondition() { return new JavaCondition(); }
  readLock() { return this; }
  writeLock() { return this; }
}

class JavaCondition {
  await() { return undefined; }
  awaitNanos() { return 0; }
  signal() { return undefined; }
  signalAll() { return undefined; }
}

/* ---------- java.lang.String ----------
 * A JS string already answers most of java's String methods by the same name, which
 * is why the runtime lets a receiver answer for itself. The ones it does not answer,
 * or answers with the wrong type, live here: a `char` is a code unit in this port
 * (java's `char` is a number), so `charAt` and `toCharArray` must not hand back
 * JS one-character strings, and `toCharArray` does not exist at all.
 */
const javaStringHash = text => {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
  return hash;
};

/* A boxed primitive is a JS number here, so `((Short) value).shortValue()` has
 * nothing to receive it. The declared owner does not matter — every widening and
 * narrowing conversion a mod asks for is the same arithmetic. */
const BOOLEAN_METHODS = {
  booleanValue: self => !!self,
  toString: self => String(!!self),
  equals: (self, other) => (typeof other === 'boolean' ? other : String(other) === 'true') === !!self,
  hashCode: self => (self ? 1231 : 1237),
  compareTo: (self, other) => (!!self === !!other ? 0 : (self ? 1 : -1))
};

const NUMBER_METHODS = {
  intValue: self => Math.trunc(self) | 0,
  longValue: self => Math.trunc(self),
  shortValue: self => ((Math.trunc(self) << 16) >> 16),
  byteValue: self => ((Math.trunc(self) << 24) >> 24),
  doubleValue: self => Number(self),
  floatValue: self => Math.fround(Number(self)),
  charValue: self => self,
  booleanValue: self => !!self,
  isNaN: self => Number.isNaN(Number(self)),
  isInfinite: self => !Number.isFinite(Number(self)) && !Number.isNaN(Number(self)),
  compareTo: (self, other) => (Number(self) < Number(other) ? -1 : (Number(self) > Number(other) ? 1 : 0)),
  equals: (self, other) => Number(self) === Number(other),
  hashCode: self => javaStringHash(String(self)),
  toString: self => String(self)
};

const STRING_METHODS = {
  charAt: (self, index) => {
    const at = Number(index) | 0;
    return at >= 0 && at < self.length ? self.charCodeAt(at) : 0;
  },
  toCharArray: self => {
    const out = new Array(self.length);
    for (let i = 0; i < self.length; i++) out[i] = self.charCodeAt(i);
    return out;
  },
  getBytes: (self) => {
    const out = new Array(self.length);
    for (let i = 0; i < self.length; i++) out[i] = self.charCodeAt(i) & 0xff;
    return out;
  },
  codePointAt: (self, index) => self.codePointAt(Number(index) | 0) | 0,
  codePointBefore: (self, index) => self.codePointAt((Number(index) | 0) - 1) | 0,
  codePointCount: (self, from, to) => (Number(to) - Number(from)) | 0,
  length: self => self.length,
  isEmpty: self => self.length === 0,
  isBlank: self => /^\s*$/.test(self),
  substring: (self, from, to) => self.substring(Number(from) | 0, to === undefined ? self.length : (Number(to) | 0)),
  subSequence: (self, from, to) => self.substring(Number(from) | 0, Number(to) | 0),
  indexOf: (self, needle, from) => self.indexOf(String(needle), from === undefined ? 0 : (Number(from) | 0)),
  lastIndexOf: (self, needle, from) => (from === undefined
    ? self.lastIndexOf(String(needle))
    : self.lastIndexOf(String(needle), Number(from) | 0)),
  startsWith: (self, prefix, from) => self.startsWith(String(prefix), from === undefined ? 0 : (Number(from) | 0)),
  endsWith: (self, suffix) => self.endsWith(String(suffix)),
  contains: (self, needle) => self.indexOf(String(needle)) >= 0,
  equals: (self, other) => self === other,
  equalsIgnoreCase: (self, other) => typeof other === 'string' && self.toLowerCase() === other.toLowerCase(),
  compareTo: (self, other) => {
    const text = String(other);
    return self === text ? 0 : (self < text ? -1 : 1);
  },
  compareToIgnoreCase: (self, other) => {
    const a = self.toLowerCase();
    const b = String(other).toLowerCase();
    return a === b ? 0 : (a < b ? -1 : 1);
  },
  toLowerCase: self => self.toLowerCase(),
  toUpperCase: self => self.toUpperCase(),
  trim: self => self.trim(),
  strip: self => self.trim(),
  concat: (self, other) => self + String(other),
  intern: self => self,
  toString: self => self,
  hashCode: self => javaStringHash(self),
  matches: (self, pattern) => new RegExp('^(?:' + String(pattern) + ')$').test(self),
  split: (self, pattern, limit) => {
    /* a java regex is close enough to a JS one for the patterns a config reader
     * uses; `split("")` is the one that differs, and it means "every character" */
    const text = String(pattern);
    const parts = text === '' ? self.split('') : self.split(new RegExp(text));
    return limit === undefined || Number(limit) <= 0 ? parts : parts.slice(0, Number(limit) | 0);
  },
  replace: (self, from, to) => self.split(String(from)).join(String(to)),
  replaceAll: (self, pattern, to) => self.replace(new RegExp(String(pattern), 'g'), String(to)),
  replaceFirst: (self, pattern, to) => self.replace(new RegExp(String(pattern)), String(to)),
  chars: self => ({
    $stream: self,
    forEach: fn => { for (let i = 0; i < self.length; i++) fn(self.charCodeAt(i)); },
    count: () => self.length
  })
};

class JavaPoint {
  constructor(x=0,y=0) { this.$javaClass='java.awt.Point'; this.x=x|0; this.y=y|0; }
  getX() { return this.x; }
  getY() { return this.y; }
  distance(other) { return Math.hypot(this.x-other.getX(),this.y-other.getY()); }
}
class JavaRectangle {
  constructor(x=0,y=0,width=0,height=0) {
    if (x instanceof JavaRectangle) ({x,y,width,height}=x);
    Object.assign(this,{$javaClass:'java.awt.Rectangle',x:x|0,y:y|0,width:width|0,height:height|0});
  }
  contains(x,y) { return this.width>0 && this.height>0 && x>=this.x && y>=this.y && x<this.x+this.width && y<this.y+this.height; }
  intersects(other) { return this.width>0 && this.height>0 && other.width>0 && other.height>0 &&
    this.x<other.x+other.width && other.x<this.x+this.width && this.y<other.y+other.height && other.y<this.y+this.height; }
  getMaxY() { return this.y+this.height; }
  translate(dx,dy) {
    const clamp=n=>Math.max(-2147483648,Math.min(2147483647,n));
    const x=this.x+dx,y=this.y+dy;
    this.x=clamp(x);this.y=clamp(y);
    if(this.width>=0)this.width=clamp(this.width+x-this.x);
    if(this.height>=0)this.height=clamp(this.height+y-this.y);
  }
  union(other) {
    if(this.width<0||this.height<0)return new JavaRectangle(other);
    if(other.width<0||other.height<0)return new JavaRectangle(this);
    const x=Math.min(this.x,other.x), y=Math.min(this.y,other.y);
    return new JavaRectangle(x,y,Math.min(2147483647,Math.max(this.x+this.width,other.x+other.width)-x),
      Math.min(2147483647,Math.max(this.y+this.height,other.y+other.height)-y));
  }
}

class JavaArrayDeque {
  constructor() { this.items = []; this.head = 0; }
  add(value) {
    if (value == null) throw new JavaThrowable('java.lang.NullPointerException');
    this.items.push(value);
    return true;
  }
  size() { return this.items.length - this.head; }
  isEmpty() { return this.size() === 0; }
  remove() {
    if (this.isEmpty()) throw new JavaThrowable('java.util.NoSuchElementException');
    const value = this.items[this.head];
    this.items[this.head++] = null;
    if (this.head * 2 >= this.items.length) {
      this.items = this.items.slice(this.head);
      this.head = 0;
    }
    return value;
  }
}

JavaColor.colors = Object.create(null);
for (const [name, rgb] of Object.entries({ white: 0xffffff, gray: 0x808080, black: 0, red: 0xff0000 })) {
  JavaColor.colors[name] = JavaColor.colors[name.toUpperCase()] = Object.freeze(Object.assign(new JavaColor(rgb), { $javaClass: 'java.awt.Color' }));
}

const CLASSES = {
  'java.util.ArrayDeque': JavaArrayDeque,
  'java.awt.Point': JavaPoint,
  'java.awt.Rectangle': JavaRectangle,
  'java.awt.Color': JavaColor,
  'java.util.concurrent.Semaphore': JavaSemaphore,
  'java.util.concurrent.FutureTask': JavaFutureTask,
  'java.util.concurrent.locks.ReentrantLock': JavaLock,
  'java.util.concurrent.locks.ReentrantReadWriteLock': JavaLock,
  'java.util.concurrent.locks.Lock': JavaLock,
  'java.util.concurrent.atomic.AtomicInteger': JavaAtomic,
  'java.util.concurrent.atomic.AtomicLong': JavaAtomic,
  'java.util.concurrent.atomic.AtomicBoolean': JavaAtomic,
  'java.util.concurrent.atomic.AtomicReference': JavaAtomic,
  'java.util.HashMap': JavaMap,
  'java.util.IdentityHashMap': JavaMap, // JS Map compares object keys by identity.
  'java.util.EnumMap': JavaEnumMap,
  'java.util.Map': JavaMap,
  'java.util.LinkedHashMap': JavaMap,
  'java.util.TreeMap': JavaMap,
  'java.util.concurrent.ConcurrentHashMap': JavaMap,
  'java.util.ArrayList': JavaList,
  'java.util.Stack': JavaStack,
  'gnu.trove.map.hash.TObjectIntHashMap': TObjectIntHashMap,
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
    /* char overloads: a `char` is a code unit here, so `String.valueOf(ch)`
     * must be the character, not the number's decimal text */
    'valueOf(C)Ljava/lang/String;': value => String.fromCharCode(Number(value) & 0xffff),
    'valueOf([C)Ljava/lang/String;': value => (value ? Array.from(value, item => String.fromCharCode(Number(item) & 0xffff)).join('') : ''),
    join: (separator, values) => (values ? [...(values.items || values)].join(String(separator)) : '')
  },
  'java.lang.Integer': {
    decode: text => {
      if (text == null) throw new Error('java.lang.NullPointerException');
      const match = /^([+-]?)(?:(?:0[xX]|#)([0-9a-fA-F]+)|0([0-7]+)|([0-9]+))$/.exec(String(text));
      if (!match || match[0].length !== String(text).length || (match[4] && match[4].length > 1 && match[4][0] === '0')) {
        throw new Error('java.lang.NumberFormatException');
      }
      const value = (match[1] === '-' ? -1 : 1) * parseInt(match[2] || match[3] || match[4], match[2] ? 16 : match[3] ? 8 : 10);
      if (value < -2147483648 || value > 2147483647) throw new Error('java.lang.NumberFormatException');
      return value === 0 ? 0 : value;
    },
    signum: value => value < 0 ? -1 : value > 0 ? 1 : 0,
    toString: value => String(value | 0),
    toHexString: value => (value >>> 0).toString(16),
    valueOf: value => value | 0,
    parseInt: (text, radix) => parseInt(String(text), radix === undefined ? 10 : radix),
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b)
  },
  'java.lang.Long': {
    toString: value => String(value),
    valueOf: value => value,
    parseLong: text => Math.trunc(Number(String(text).trim())),
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b)
  },
  /* `parse`/`valueOf`: every primitive a config file can hold arrives as text,
   * and a mapper converts it with the type's own parser */
  'java.lang.Double': {
    parseDouble: text => Number(String(text).trim()),
    valueOf: text => Number(String(text).trim()),
    toString: value => String(Number(value)),
    isNaN: value => Number.isNaN(Number(value)),
    isInfinite: value => !Number.isFinite(Number(value)) && !Number.isNaN(Number(value)),
    compare: (a, b) => (Number(a) < Number(b) ? -1 : (Number(a) > Number(b) ? 1 : 0)),
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b),
    doubleToLongBits: value => Number(value)
  },
  'java.lang.Float': {
    compare: (a, b) => {
      const x = Math.fround(a), y = Math.fround(b);
      if (Object.is(x, y)) return 0;
      if (Number.isNaN(x)) return 1;
      if (Number.isNaN(y)) return -1;
      if (x === 0 && y === 0) return Object.is(x, -0) ? -1 : 1;
      return x < y ? -1 : 1;
    },
    parseFloat: text => Math.fround(Number(String(text).trim())),
    valueOf: text => Math.fround(Number(String(text).trim())),
    toString: value => String(Math.fround(Number(value))),
    isNaN: value => Number.isNaN(Number(value)),
    isInfinite: value => !Number.isFinite(Number(value)) && !Number.isNaN(Number(value))
  },
  'java.lang.Short': {
    parseShort: text => ((Math.trunc(Number(String(text).trim())) << 16) >> 16),
    valueOf: text => ((Math.trunc(Number(text)) << 16) >> 16),
    toString: value => String(value),
    compare: (a, b) => (Number(a) < Number(b) ? -1 : (Number(a) > Number(b) ? 1 : 0)),
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b)
  },
  'java.lang.Byte': {
    parseByte: text => ((Math.trunc(Number(String(text).trim())) << 24) >> 24),
    valueOf: text => ((Math.trunc(Number(text)) << 24) >> 24),
    toString: value => String(value)
  },
  'java.lang.Boolean': {
    parseBoolean: text => typeof text === 'string' && text.toLowerCase() === 'true',
    // The interpreter stores primitive booleans as 0/1. The descriptor,
    // not the JS value's type, distinguishes boxing from string parsing.
    'valueOf(Z)Ljava/lang/Boolean;': value => !!value,
    'valueOf(Ljava/lang/String;)Ljava/lang/Boolean;': text => typeof text === 'string' && text.toLowerCase() === 'true',
    toString: value => String(!!value),
    compare: (a, b) => (a === b ? 0 : (a ? 1 : -1))
  },
  'java.lang.StringBuilder': {
    valueOf: value => (value === null || value === undefined ? 'null' : String(value))
  },
  'java.lang.StringBuffer': {
    valueOf: value => (value === null || value === undefined ? 'null' : String(value))
  },
  'java.lang.Number': {
    parseInt: text => parseInt(String(text), 10)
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
    /* the autoboxer: a boxed `Character` is its code unit here, like every other
     * boxed primitive is a number — `Character.valueOf('a')` is how a mod
     * validates or maps a `char` option in its config */
    'valueOf(C)Ljava/lang/Character;': c => (Number(c) & 0xffff),
    'valueOf(Ljava/lang/String;)Ljava/lang/Character;': text => {
      if (text == null) throw new JavaThrowable('java.lang.NullPointerException');
      const value = String(text);
      if (value.length === 0) throw new JavaThrowable('java.lang.NumberFormatException', 'Can\'t convert string "" to char');
      return value.charCodeAt(0) & 0xffff;
    },
    charCount: code => (Number(code) >= 0x10000 ? 2 : 1),
    /* `Character.getType` answers the java category, and a tokenizer compares it
     * with the constants below to decide what may appear in a bare identifier */
    getType: c => {
      const ch = String.fromCharCode(c);
      if (ch === '\u0000') return 0;
      if (/[A-Z]/.test(ch)) return 1;
      if (/[a-z]/.test(ch)) return 2;
      if (/[0-9]/.test(ch)) return 9;
      if (ch === '_') return 23;
      if (ch === '$') return 26;
      if (/\s/.test(ch)) return 12;
      if (/[\u0000-\u001f\u007f-\u009f]/.test(ch)) return 15;
      if (/[\u2000-\u206f]/.test(ch)) return 16;
      if (/[!,.;:?]/.test(ch)) return 24;
      if (/[(){}\[\]]/.test(ch)) return 21;
      if (/[-]/.test(ch)) return 20;
      if (/[+*/=%<>|&^~]/.test(ch)) return 25;
      if (/[\u00a2-\u00a5\u20a0-\u20bf]/.test(ch)) return 26;
      if (/[\u00a0-\u00bf\u00d7\u00f7]/.test(ch)) return 28;
      return 5;
    },
    isJavaIdentifierStart: c => /[A-Za-z$_\u00a2-\u00a5\u00aa\u00b5\u00ba\u00c0-\u00f6\u00f8-\u02ff\u0370-\u1fff\u20a0-\u20bf]/.test(String.fromCharCode(c)),
    isDigit: c => /[0-9]/.test(String.fromCharCode(c)),
    isLetter: c => /[a-zA-Z\u00c0-\u024f\u0370-\u1fff]/.test(String.fromCharCode(c)),
    isLetterOrDigit: c => /[0-9a-zA-Z\u00c0-\u024f\u0370-\u1fff]/.test(String.fromCharCode(c)),
    isAlphabetic: c => /[a-zA-Z\u00c0-\u024f\u0370-\u1fff]/.test(String.fromCharCode(c)),
    isWhitespace: c => /\s/.test(String.fromCharCode(c)),
    isSpaceChar: c => /\s/.test(String.fromCharCode(c)),
    isUpperCase: c => /[A-Z\u00c0-\u00d6]/.test(String.fromCharCode(c)),
    isLowerCase: c => /[a-z\u00df-\u00f6]/.test(String.fromCharCode(c)),
    isTitleCase: () => false,
    isDefined: () => true,
    /* the identifiers a JSON writer checks before it decides to quote a key */
    isJavaIdentifierPart: c => /[0-9A-Za-z$_\u00a2-\u00a5\u00aa\u00b5\u00ba\u00c0-\u00f6\u00f8-\u02ff\u0300-\u036f\u0370-\u1fff\u20a0-\u20bf]/.test(String.fromCharCode(c)),
    isUnicodeIdentifierStart: c => /[A-Za-z]/.test(String.fromCharCode(c)),
    isUnicodeIdentifierPart: c => /[0-9A-Za-z]/.test(String.fromCharCode(c)),
    toLowerCase: c => String.fromCharCode(c).toLowerCase().charCodeAt(0),
    toUpperCase: c => String.fromCharCode(c).toUpperCase().charCodeAt(0),
    toChars: c => [c],
    toString: c => String.fromCharCode(c),
    digit: (c, radix) => {
      const value = parseInt(String.fromCharCode(c), radix || 10);
      return isNaN(value) ? -1 : value;
    },
    forDigit: (digit, radix) => Number(digit).toString(radix || 10).charCodeAt(0),
    getNumericValue: c => {
      const value = parseInt(String.fromCharCode(c), 10);
      return isNaN(value) ? -1 : value;
    }
  },
  'java.util.UUID': {
    fromString: text => text,
    randomUUID: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
      const r = (Math.random() * 16) | 0;
      return (ch === 'x' ? r : ((r & 3) | 8)).toString(16);
    })
  }
};

/**
 * Guava's collection factories.
 *
 * Forge itself ships Guava, so a mod may call it freely — 3dSkinLayers builds the
 * set of head items that hide the 3D layers with `Sets.newHashSet(Items.SKULL)`
 * and its model parts with `Lists.newArrayList(...)`. The port supplies those two
 * factories (and the arity variants that share the name), built on the same
 * `JavaList`/`JavaSet` the rest of the JDK layer uses, so a mod's set behaves like
 * the client's sets: `contains` on a client item, `iterator` in insertion order.
 *
 * The varargs form arrives as a Java array (a JS array, or a TeaVM one with `.data`),
 * and the Iterable form arrives as one of those collections — both are unwrapped by
 * `guavaItems`, because guessing which overload was meant is how a set ends up
 * containing one array instead of its elements.
 */
const guavaItems = args => {
  const list = Array.isArray(args) ? args : [];
  if (list.length !== 1) return list.slice();
  const only = list[0];
  if (only === null || only === undefined) return [];
  if (Array.isArray(only)) return only.slice();
  if (only.data && Array.isArray(only.data)) return only.data.slice();
  if (only instanceof JavaList) return only.items.slice();
  if (only instanceof JavaSet) return [...only.set];
  if (only.items && Array.isArray(only.items)) return only.items.slice();
  return [only];
};

const GUAVA_STATIC_METHODS = {
  'com.google.common.collect.ArrayListMultimap': { create: () => new ArrayListMultimap() },
  'com.google.common.collect.ImmutableMultimap': immutableMultimapFactories(false),
  'com.google.common.collect.ImmutableListMultimap': immutableMultimapFactories(false),
  'com.google.common.collect.ImmutableSetMultimap': immutableMultimapFactories(true),
  'com.google.common.collect.ImmutableMap': {
    builder: () => new ImmutableMapBuilder(),
    of: (...entries) => {
      const builder = new ImmutableMapBuilder();
      for (let index = 0; index < entries.length; index += 2) builder.put(entries[index], entries[index + 1]);
      return builder.build();
    }
  },
  'com.google.common.collect.Sets': {
    newHashSet: (...args) => new JavaSet(guavaItems(args)),
    newHashSetWithExpectedSize: () => new JavaSet(),
    newConcurrentHashSet: () => new JavaSet(),
    newLinkedHashSet: (...args) => new JavaSet(guavaItems(args))
  },
  'com.google.common.collect.Lists': {
    newArrayList: (...args) => new JavaList(guavaItems(args)),
    newArrayListWithCapacity: () => new JavaList(),
    newLinkedList: (...args) => new JavaList(guavaItems(args))
  },
  /* `Strings` is the one Guava base class config writers reach for: `repeat`
   * builds the indentation a TOML serializer writes, `nullToEmpty` guards a
   * comment that may be absent */
  'com.google.common.base.Strings': {
    repeat: (text, count) => {
      const value = text == null ? '' : String(text);
      const times = Math.trunc(Number(count) || 0);
      if (times < 0) throw new JavaThrowable('java.lang.IllegalArgumentException', 'invalid count: ' + times);
      if (times === 0 || value.length === 0) return '';
      if (value.length * times > 0x7fffffff) throw new JavaThrowable('java.lang.ArrayIndexOutOfBoundsException');
      return value.repeat(times);
    },
    isNullOrEmpty: text => text == null || String(text).length === 0,
    nullToEmpty: text => (text == null ? '' : String(text)),
    emptyToNull: text => (text == null || String(text).length === 0 ? null : String(text)),
    isNotNullOrEmpty: text => text != null && String(text).length > 0,
    padStart: (text, minLength, pad) => {
      const value = text == null ? '' : String(text);
      const width = Math.trunc(Number(minLength) || 0);
      if (width < 0) throw new JavaThrowable('java.lang.IllegalArgumentException');
      const ch = typeof pad === 'number' ? String.fromCharCode(pad) : (pad == null ? '' : String(pad));
      if (!ch.length) throw new JavaThrowable('java.lang.IllegalArgumentException', 'padChar must be a single char');
      return value.length >= width ? value : ch.repeat(width - value.length) + value;
    },
    padEnd: (text, minLength, pad) => {
      const value = text == null ? '' : String(text);
      const width = Math.trunc(Number(minLength) || 0);
      if (width < 0) throw new JavaThrowable('java.lang.IllegalArgumentException');
      const ch = typeof pad === 'number' ? String.fromCharCode(pad) : (pad == null ? '' : String(pad));
      if (!ch.length) throw new JavaThrowable('java.lang.IllegalArgumentException', 'padChar must be a single char');
      return value.length >= width ? value : value + ch.repeat(width - value.length);
    },
    commonPrefix: (a, b) => {
      if (a == null || b == null) throw new JavaThrowable('java.lang.NullPointerException');
      const left = String(a), right = String(b);
      let at = 0;
      while (at < left.length && at < right.length && left[at] === right[at]) at++;
      return left.slice(0, at);
    },
    commonSuffix: (a, b) => {
      if (a == null || b == null) throw new JavaThrowable('java.lang.NullPointerException');
      const left = String(a), right = String(b);
      let at = 0;
      while (at < left.length && at < right.length && left[left.length - 1 - at] === right[right.length - 1 - at]) at++;
      return at ? left.slice(left.length - at) : '';
    }
  }
};

module.exports = {
  CLASSES, STATICS, STATIC_METHODS, GUAVA_STATIC_METHODS, STRING_METHODS, NUMBER_METHODS, BOOLEAN_METHODS, javaStringHash,
  JavaMap, JavaList, JavaSet, JavaEnumSet, JavaIterator, ImmutableListView, ImmutableSetView, ImmutableJavaMap, sameMapKey,
  JavaDecimalFormat, JavaStringBuilder, JavaSemaphore, JavaFutureTask, JavaAtomic, JavaLock
};
