'use strict';
const { JavaMap, JavaList, JavaSet } = require('./jdk');
const { JavaThrowable } = require('./java-lang');
const { CELL } = require('./immutable-table');
const TYPE = 'com.google.common.collect.HashBasedTable';
class AxisView extends JavaMap {
  constructor(table, axis, key) { super(); this.table = table; this.axis = axis; this.key = key; }
  get map() {
    if (!this.table) return new Map();
    if (this.axis === 'row') return this.table.rows.get(this.key) || new Map();
    return new Map([...this.table.rows].filter(([, row]) => row.has(this.key)).map(([key, row]) => [key, row.get(this.key)]));
  }
  set map(_) {} // JavaMap initializes its backing field; this view always reads through the table.
  put(key, value) { return this.axis === 'row' ? this.table.put(this.key, key, value) : this.table.put(key, this.key, value); }
  remove(key) { return this.axis === 'row' ? this.table.remove(this.key, key) : this.table.remove(key, this.key); }
  clear() { for (const key of this.map.keys()) this.remove(key); }
  putAll(other) { for (const [key, value] of other.map) this.put(key, value); }
}
class HashBasedTable {
  constructor() { this.$javaClass = TYPE; this.rows = new Map(); }
  get(r,c) { return this.rows.get(r)?.get(c) ?? null; }
  contains(r,c) { return this.rows.get(r)?.has(c) ?? false; }
  containsRow(r) { return this.rows.has(r); }
  containsColumn(c) { return [...this.rows.values()].some(row => row.has(c)); }
  containsValue(v) { return this.values().contains(v); }
  put(r,c,v) {
    if (r == null || c == null || v == null) throw new JavaThrowable('java.lang.NullPointerException');
    let row = this.rows.get(r);
    if (!row) this.rows.set(r, row = new Map());
    const old = row.get(c) ?? null; row.set(c,v); return old;
  }
  remove(r,c) {
    const row = this.rows.get(r); if (!row) return null;
    const old = row.get(c) ?? null; row.delete(c); if (!row.size) this.rows.delete(r); return old;
  }
  clear() { this.rows.clear(); }
  size() { return [...this.rows.values()].reduce((n,row) => n + row.size, 0); }
  isEmpty() { return this.rows.size === 0; }
  row(r) { if (r == null) throw new JavaThrowable('java.lang.NullPointerException'); return new AxisView(this,'row',r); }
  column(c) { if (c == null) throw new JavaThrowable('java.lang.NullPointerException'); return new AxisView(this,'column',c); }
  rowKeySet() { return new JavaSet(this.rows.keys()); }
  columnKeySet() { return new JavaSet([...this.rows.values()].flatMap(row => [...row.keys()])); }
  rowMap() { return new JavaMap([...this.rows.keys()].map(key => [key,this.row(key)])); }
  columnMap() { return new JavaMap([...this.columnKeySet().set].map(key => [key,this.column(key)])); }
  values() { return new JavaList([...this.rows.values()].flatMap(row => [...row.values()])); }
  cellSet() { return new JavaSet([...this.rows].flatMap(([r,row]) => [...row].map(([c,v]) => ({ $javaClass:CELL,getRowKey:()=>r,getColumnKey:()=>c,getValue:()=>v })))); }
}
module.exports = { TYPE, HashBasedTable };
