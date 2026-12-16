'use strict';
const { JavaMap, sameMapKey } = require('./jdk');
const { JavaThrowable } = require('./java-lang');
const TYPE = 'com.google.common.collect.HashBiMap';
const find = (map, key) => {
  if (map.has(key)) return [true, key];
  for (const candidate of map.keys()) if (sameMapKey(key, candidate)) return [true, candidate];
  return [false, key];
};
class HashBiMap extends JavaMap {
  constructor(inverse) {
    super();
    this.$javaClass = TYPE;
    this.reverse = inverse || new HashBiMap(this);
  }
  inverse() { return this.reverse; }
  containsKey(key) { return find(this.map, key)[0]; }
  get(key) { return this.map.get(find(this.map, key)[1]) ?? null; }
  containsValue(value) { return this.reverse.containsKey(value); }
  values() { return this.reverse.keySet(); }
  put(key, value) { return this.change(key, value, false); }
  forcePut(key, value) { return this.change(key, value, true); }
  change(key, value, force) {
    const [hadKey, actualKey] = find(this.map, key);
    const old = this.map.get(actualKey) ?? null;
    if (hadKey && sameMapKey(old, value)) return old;
    const [hadValue, actualValue] = find(this.reverse.map, value);
    if (hadValue && !force) throw new JavaThrowable('java.lang.IllegalArgumentException', 'value already present: ' + value);
    if (hadValue) this.reverse.remove(actualValue);
    if (hadKey) this.reverse.map.delete(old);
    this.map.set(actualKey, value);
    this.reverse.map.set(value, actualKey);
    return old;
  }
  remove(key) {
    const [present, actual] = find(this.map, key);
    if (!present) return null;
    const value = super.remove(actual);
    this.reverse.map.delete(value);
    return value;
  }
  clear() { super.clear(); this.reverse.map.clear(); }
  putAll(other) { for (const [key,value] of other.map) this.put(key,value); }
}
module.exports = { TYPE, HashBiMap };
