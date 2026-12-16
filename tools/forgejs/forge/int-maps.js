'use strict';
const { JavaThrowable } = require('./java-lang');
const { JavaMap, JavaList, JavaSet } = require('./jdk');
const PREFIX = 'it.unimi.dsi.fastutil.ints.';
const OBJECT = 'Ljava/lang/Object;';
const TYPES = { Boolean: ['Z', false], Int: ['I', 0], Long: ['J', 0n], Object: [OBJECT, null] };
const entry = /^Int2(Boolean|Int|Long|Object)(ArrayMap|OpenHashMap)$/;
const codeOf = owner => entry.exec(owner.slice(PREFIX.length));
const owns = owner => owner.startsWith(PREFIX) && !!codeOf(owner);
const fail = (name, message) => { throw new JavaThrowable('java.lang.' + name, message); };
const storage = array => array?.data ?? array;

class IntMap extends JavaMap {
  constructor(owner) {
    super();
    this.$javaClass = owner;
    this.valueKind = codeOf(owner)[1];
    [this.valueDesc, this.fallback] = TYPES[this.valueKind];
  }
  setPrimitive(key, value) {
    const previous = this.map.has(key) ? this.map.get(key) : this.fallback;
    this.map.set(key, this.valueDesc === 'Z' ? !!value : value);
    return previous;
  }
  primitive(key) { return this.map.has(key) ? this.map.get(key) : this.fallback; }
  deletePrimitive(key) {
    const previous = this.primitive(key);
    this.map.delete(key);
    return previous;
  }
  copy() {
    const copy = new IntMap(this.$javaClass);
    copy.fallback = this.fallback;
    copy.map = new Map(this.map);
    return copy;
  }
  primitiveEntries() {
    const map = this;
    return new JavaSet([...this.map.keys()].map(key => {
      const result = {
        getIntKey: () => key, getKey: () => key, getValue: () => map.map.get(key),
        setValue: value => map.setPrimitive(key, value)
      };
      result['get' + this.valueKind + 'Value'] = result.getValue;
      return result;
    }));
  }
}

function create(owner, desc, args, collectionItems, collectionCall) {
  const map = new IntMap(owner);
  if (desc === '()V') return map;
  if (desc === '(I)V' || desc === '(IF)V') {
    if (args[0] < 0 || (args.length === 2 && !(args[1] > 0 && args[1] <= 1))) fail('IllegalArgumentException');
    return map;
  }
  const arrayDesc = '([I[' + map.valueDesc;
  if (desc === arrayDesc + ')V' || desc === arrayDesc + 'I)V' || desc === arrayDesc + 'F)V') {
    const keys = storage(args[0]), values = storage(args[1]);
    if (!keys || !values) fail('NullPointerException');
    if (keys.length !== values.length) fail('IllegalArgumentException', 'Key and value arrays differ in size');
    const count = desc === arrayDesc + 'I)V' ? args[2] : keys.length;
    if (count < 0 || count > keys.length || (desc === arrayDesc + 'F)V' && !(args[2] > 0 && args[2] <= 1))) fail('IllegalArgumentException');
    for (let i = 0; i < count; i++) map.setPrimitive(keys[i], values[i]);
    return map;
  }
  if (desc === '(Ljava/util/Map;)V' || desc === '(Lit/unimi/dsi/fastutil/ints/Int2' + map.valueKind + 'Map;)V') {
    if (args[0] == null) fail('NullPointerException');
    const entries = collectionCall(args[0], 'java.util.Map', 'entrySet', '()Ljava/util/Set;');
    for (const item of collectionItems(entries)) {
      const read = name => collectionCall(item, 'java.util.Map$Entry', name, '()' + OBJECT);
      map.setPrimitive(read('getKey'), read('getValue'));
    }
    return map;
  }
  return null;
}

function invoke(map, name, desc, args) {
  if (!(map instanceof IntMap)) return null;
  const value = map.valueDesc, key = args[0];
  if (name === 'defaultReturnValue' && desc === '(' + value + ')V') return () => { map.fallback = value === 'Z' ? !!key : key; };
  if (name === 'defaultReturnValue' && desc === '()' + value) return () => map.fallback;
  if ((name === 'get' || name === 'get' + map.valueKind) && desc === '(I)' + value) return () => map.primitive(key);
  if ((name === 'remove' || name === 'remove' + map.valueKind) && desc === '(I)' + value) return () => map.deletePrimitive(key);
  if (name === 'put' && desc === '(I' + value + ')' + value) return () => map.setPrimitive(key, args[1]);
  if (name === 'putIfAbsent' && desc === '(I' + value + ')' + value) return () => map.map.has(key) ? map.map.get(key) : map.setPrimitive(key, args[1]);
  if (name === 'getOrDefault' && desc === '(I' + value + ')' + value) return () => map.getOrDefault(key, args[1]);
  if (name === 'remove' && desc === '(I' + value + ')Z') return () => {
    if (!map.map.has(key) || !Object.is(map.map.get(key), value === 'Z' ? !!args[1] : args[1])) return false;
    return map.map.delete(key);
  };
  if (name === 'replace' && desc === '(I' + value + ')' + value) return () => map.map.has(key) ? map.setPrimitive(key, args[1]) : map.fallback;
  if (name === 'replace' && desc === '(I' + value + value + ')Z') return () => {
    if (!map.map.has(key) || !Object.is(map.map.get(key), value === 'Z' ? !!args[1] : args[1])) return false;
    map.setPrimitive(key, args[2]); return true;
  };
  if (name === 'containsValue' && desc === '(' + value + ')Z' && value === 'Z') return () => map.containsValue(!!key);
  if (name === 'int2' + map.valueKind + 'EntrySet') return () => map.primitiveEntries();
  if (name === 'clone' && desc.startsWith('()')) return () => map.copy();
  if (name === 'values' && desc.startsWith('()Lit/unimi/dsi/fastutil/')) return () => new JavaList([...map.map.values()]);
  return null;
}

module.exports = { IntMap, owns, create, invoke, PREFIX };
