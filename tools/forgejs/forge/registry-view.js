'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableListView, ImmutableSetView } = require('./jdk');

// Read-only facade over the actual client registry, never a second copy of its entries.
function createRegistryView({ type, iterate, lookup, keyOf }) {
  const values = () => {
    const cursor = iterate(), output = [];
    while (cursor.hasNext()) output.push(cursor.next());
    return output;
  };
  const readonly = () => { throw new JavaThrowable('java.lang.UnsupportedOperationException', 'Native registry is read-only'); };
  return {
    getRegistrySuperType: type,
    iterator: iterate,
    getValue: key => key == null ? null : lookup(key),
    getKey: value => value == null ? null : keyOf(value),
    containsKey: key => key != null && lookup(key) != null,
    containsValue: value => value != null && keyOf(value) != null,
    getValues: () => new ImmutableListView(values()),
    getValuesCollection: () => new ImmutableListView(values()),
    getKeys: () => new ImmutableSetView(values().map(keyOf)),
    getEntries: () => new ImmutableSetView(values().map(value => {
      const key = keyOf(value);
      return { getKey: () => key, getValue: () => value, setValue: readonly };
    })),
    register: readonly,
    registerAll: readonly,
    getSlaveMap: () => null
  };
}
module.exports = { createRegistryView };
