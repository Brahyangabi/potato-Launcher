'use strict';
const { ImmutableJavaMap, ImmutableListView, ImmutableSetView, sameMapKey } = require('./jdk');
const { JavaThrowable } = require('./java-lang');
const TABLE = 'com.google.common.collect.ImmutableTable';
const BUILDER = TABLE + '$Builder';
const CELL = 'com.google.common.collect.Table$Cell';
const unsupported = () => { throw new JavaThrowable('java.lang.UnsupportedOperationException'); };

class Cell {
  constructor(row, column, value) {
    this.$javaClass = CELL;
    this.row = row;
    this.column = column;
    this.value = value;
    Object.freeze(this);
  }
  getRowKey() { return this.row; }
  getColumnKey() { return this.column; }
  getValue() { return this.value; }
}

function axis(cells, primary, secondary, compare) {
  const groups = [];
  for (const cell of cells) {
    let group = groups.find(([key]) => sameMapKey(cell[primary], key));
    if (!group) groups.push(group = [cell[primary], []]);
    group[1].push([cell[secondary], cell.value]);
  }
  if (compare) groups.sort(([a], [b]) => compare(a, b));
  return new ImmutableJavaMap(groups.map(([key, items]) => [key, new ImmutableJavaMap(items)]));
}

class ImmutableTable {
  constructor(cells, rowCompare, columnCompare) {
    this.$javaClass = TABLE;
    this.cells = new ImmutableSetView(cells);
    this.valueList = new ImmutableListView(cells.map(cell => cell.value));
    this.rows = axis(cells, 'row', 'column', rowCompare);
    this.columns = axis(cells, 'column', 'row', columnCompare);
  }
  get(row, column) { return this.rows.get(row)?.get(column) ?? null; }
  contains(row, column) { return this.rows.get(row)?.containsKey(column) ?? false; }
  containsRow(row) { return this.rows.containsKey(row); }
  containsColumn(column) { return this.columns.containsKey(column); }
  containsValue(value) { return this.valueList.items.some(candidate => sameMapKey(value, candidate)); }
  row(row) {
    if (row == null) throw new JavaThrowable('java.lang.NullPointerException');
    return this.rows.get(row) ?? new ImmutableJavaMap();
  }
  column(column) {
    if (column == null) throw new JavaThrowable('java.lang.NullPointerException');
    return this.columns.get(column) ?? new ImmutableJavaMap();
  }
  rowMap() { return this.rows; }
  columnMap() { return this.columns; }
  rowKeySet() { return this.rows.keySet(); }
  columnKeySet() { return this.columns.keySet(); }
  values() { return this.valueList; }
  cellSet() { return this.cells; }
  size() { return this.cells.size(); }
  isEmpty() { return this.size() === 0; }
  put() { return unsupported(); }
  putAll() { return unsupported(); }
  remove() { return unsupported(); }
  clear() { return unsupported(); }
}

class Builder {
  constructor() { this.$javaClass = BUILDER; this.cells = []; }
  put(row, column, value) {
    if (row == null || column == null || value == null) throw new JavaThrowable('java.lang.NullPointerException');
    this.cells.push(new Cell(row, column, value));
    return this;
  }
  build() {
    const cells = this.cells.slice();
    const rows = [];
    for (const cell of cells) {
      let row = rows.find(([key]) => sameMapKey(cell.row, key));
      if (!row) rows.push(row = [cell.row, []]);
      if (row[1].some(key => sameMapKey(cell.column, key))) {
        throw new JavaThrowable('java.lang.IllegalArgumentException', 'Duplicate row/column pair');
      }
      row[1].push(cell.column);
    }
    if (this.rowCompare || this.columnCompare) cells.sort((a, b) =>
      (this.rowCompare?.(a.row, b.row) ?? 0) || (this.columnCompare?.(a.column, b.column) ?? 0));
    return new ImmutableTable(cells, this.rowCompare, this.columnCompare);
  }
}

module.exports = { TABLE, BUILDER, CELL, ImmutableTable, Builder };
