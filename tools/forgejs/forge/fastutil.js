'use strict';

const { JavaThrowable } = require('./java-lang');
const { JavaMap, JavaSet, JavaList, JavaIterator } = require('./jdk');
const CHARS = 'it.unimi.dsi.fastutil.chars.', INTS = 'it.unimi.dsi.fastutil.ints.';
const OBJECTS = 'it.unimi.dsi.fastutil.objects.';
const charMap = CHARS + 'Char2ObjectMap';
const charTypes = new Set([CHARS + 'Char2ObjectOpenHashMap', CHARS + 'Char2ObjectArrayMap']);
const intTypes = new Set([INTS + 'IntOpenHashSet', INTS + 'IntArraySet', INTS + 'IntArrayList']);
const names = new Set([...charTypes, ...intTypes, charMap, CHARS + 'Char2ObjectMaps', INTS + 'IntSet', INTS + 'IntCollection', INTS + 'IntIterator', INTS + 'IntList', OBJECTS + 'ObjectCollection', OBJECTS + 'ObjectSet', OBJECTS + 'ObjectIterator']);
const fail = name => { throw new JavaThrowable('java.lang.' + name); };
const keyOf = value => value?.$char ? value.code : typeof value === 'string' ? value.charCodeAt(0) : value | 0;
const boxed = code => ({ $char: true, code, charValue: () => code, toString: () => String.fromCharCode(code) });
const typed = (value, type) => { Object.defineProperty(value, '$javaClass', { value: type, configurable: true }); return value; };
function* values(other) {
  if (other == null) return;
  if (other.set instanceof Set) { yield* other.set; return; }
  if (Array.isArray(other.items)) { yield* other.items; return; }
  if (typeof other[Symbol.iterator] === 'function') { yield* other; return; }
  if (typeof other.iterator === 'function') { const cursor = other.iterator(); while (cursor.hasNext()) yield typeof cursor.nextInt === 'function' ? cursor.nextInt() : cursor.next(); }
}

class ObjectCollection extends JavaList {
  constructor(source, type = OBJECTS + 'ObjectCollection') { super(); this.source = source; this.$javaClass = type; }
  iterator() { return new JavaIterator([...this.source()]); }
  size() { return [...this.source()].length; }
  isEmpty() { return this.size() === 0; }
  toArray(array) { const values = [...this.source()]; return array == null ? values : super.toArray.call({ items: values }, array); }
  [Symbol.iterator]() { return this.source()[Symbol.iterator](); }
}
class CharMap extends JavaMap {
  constructor(owner = CHARS + 'Char2ObjectOpenHashMap', source, immutable = false) {
    super(); this.$javaClass = owner; this.immutable = immutable;
    if (source instanceof CharMap) for (const [key, value] of source.map) this.map.set(key, value);
  }
  get(key) { return this.map.get(keyOf(key)) ?? null; }
  put(key, value) {
    if (this.immutable) fail('UnsupportedOperationException');
    key = keyOf(key); const previous = this.map.has(key) ? this.map.get(key) : null; this.map.set(key, value); return previous;
  }
  containsKey(key) { return this.map.has(keyOf(key)); }
  remove(key) { if (this.immutable) fail('UnsupportedOperationException'); key = keyOf(key); const previous = this.get(key); this.map.delete(key); return previous; }
  clear() { if (this.immutable) fail('UnsupportedOperationException'); this.map.clear(); }
  values() { return new ObjectCollection(() => this.map.values()); }
  entrySet() {
    const map = this;
    return new ObjectCollection(function* () { for (const [key, value] of map.map) yield { getKey: () => boxed(key), getValue: () => value, setValue(next) { if (map.immutable) fail('UnsupportedOperationException'); const old = map.get(key); map.map.set(key, next); return old; } }; }, OBJECTS + 'ObjectSet');
  }
  toString() { return '{' + [...this.map].map(([key, value]) => String.fromCharCode(key) + '=' + String(value)).join(', ') + '}'; }
}
class IntIterator extends JavaIterator { nextInt() { return this.next(); } }
class IntSet extends JavaSet {
  constructor(owner = INTS + 'IntOpenHashSet') { super(); this.$javaClass = owner; }
  add(value) { return super.add(value | 0); }
  contains(value) { return super.contains(value | 0); }
  remove(value) { return super.remove(value | 0); }
  iterator() { return new IntIterator([...this.set], value => this.set.delete(value)); }
  addAll(other) { let changed = false; for (const value of values(other)) changed = this.add(value) || changed; return changed; }
  removeAll(other) { let changed = false; for (const value of values(other)) changed = this.remove(value) || changed; return changed; }
  retainAll(other) { const keep = new Set(values(other)); let changed = false; for (const value of this.set) if (!keep.has(value)) changed = this.remove(value) || changed; return changed; }
  toIntArray() { return typed([...this.set], '[I'); }
}
class IntList extends JavaList {
  constructor(owner = INTS + 'IntArrayList') { super(); this.$javaClass = owner; }
  add(value) { return super.add(value | 0); }
  contains(value) { return super.contains(value | 0); }
  getInt(index) { return this.get(index); }
  iterator() { return new IntIterator(this.items); }
  trim() {}
}

function create(owner, desc, args) {
  if (charTypes.has(owner)) {
    if (desc === '()V') return new CharMap(owner);
    if (desc === '(' + 'L' + charMap.replace(/\./g, '/') + ';)V') {
      if (args[0] == null) fail('NullPointerException'); return new CharMap(owner, args[0]);
    }
    if (desc === '(I)V' || desc === '(IF)V') { if (args[0] < 0 || (args.length === 2 && !(args[1] > 0 && args[1] <= 1))) fail('IllegalArgumentException'); return new CharMap(owner); }
  }
  if (intTypes.has(owner)) {
    if (desc !== '()V' && desc !== '(I)V' && desc !== '(IF)V') return null;
    if (args[0] < 0 || (args.length === 2 && !(args[1] > 0 && args[1] <= 1))) fail('IllegalArgumentException');
    return owner === INTS + 'IntArrayList' ? new IntList(owner) : new IntSet(owner);
  }
  return null;
}
function staticMethod(owner, name, args) {
  if (owner !== CHARS + 'Char2ObjectMaps') return null;
  if (name === 'emptyMap') return () => new CharMap(CHARS + 'Char2ObjectOpenHashMap', null, true);
  if (name === 'singleton') return () => { const map = new CharMap(CHARS + 'Char2ObjectOpenHashMap', null, true); map.map.set(keyOf(args[0]), args[1]); return map; };
  return null;
}
function instance(value, owner) {
  if (value instanceof CharMap) return [charMap, value.$javaClass, 'java.util.Map'].includes(owner);
  if (value instanceof IntSet) return [value.$javaClass, INTS + 'IntSet', INTS + 'IntCollection', 'java.util.Set', 'java.util.Collection', 'java.lang.Iterable'].includes(owner);
  if (value instanceof IntList) return [value.$javaClass, INTS + 'IntList', INTS + 'IntCollection', 'java.util.List', 'java.util.Collection', 'java.lang.Iterable'].includes(owner);
  if (value instanceof IntIterator) return [INTS + 'IntIterator', 'java.util.Iterator'].includes(owner);
  if (value instanceof ObjectCollection) return [value.$javaClass, OBJECTS + 'ObjectCollection', 'java.util.Collection', 'java.lang.Iterable'].includes(owner);
  return false;
}
module.exports = { names, charTypes, intTypes, CharMap, IntSet, IntList, IntIterator, ObjectCollection, create, staticMethod, instance };
