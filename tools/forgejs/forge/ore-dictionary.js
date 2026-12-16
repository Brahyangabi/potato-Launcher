'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableListView } = require('./jdk');
const rows = require('./vanilla-ores');
const OWNER = 'net.minecraftforge.oredict.OreDictionary';
const WILDCARD = 32767;

function createOreDictionary({ vanilla, describe, copy, fromValue, items, onRegister = () => {} }) {
  const ids = new Map(), names = [], lists = [], byItem = new Map();
  const empty = new ImmutableListView([]);
  let seeded = false;
  function id(name) {
    if (!ids.has(name)) {
      ids.set(name, names.length);
      names.push(name);
      const entries = [], list = new ImmutableListView([]);
      Object.defineProperty(list, 'items', { value: entries });
      lists.push({ entries, list });
    }
    return ids.get(name);
  }
  function add(name, stack, notify) {
    if (name === 'Unknown' || stack == null) return;
    const info = describe(stack);
    if (info.empty || info.key == null) return;
    const ore = id(name);
    let byDamage = byItem.get(info.key);
    if (!byDamage) byItem.set(info.key, byDamage = new Map());
    let matches = byDamage.get(info.damage);
    if (!matches) byDamage.set(info.damage, matches = new Set());
    if (matches.has(ore)) return;
    matches.add(ore);
    const saved = copy(stack);
    lists[ore].entries.push(saved);
    if (notify) onRegister(name, saved);
  }
  function seed() {
    if (seeded) return;
    seeded = true;
    if (!vanilla) return;
    try {
      for (const [name, kind, field, meta] of rows) add(name, vanilla(kind, field, meta), false);
    } catch (error) {
      seeded = false;
      throw error;
    }
  }
  function itemMatches(target, input, strict) {
    if (target == null || input == null) throw new JavaThrowable('java.lang.NullPointerException');
    const a = describe(target), b = describe(input);
    return a.empty === b.empty && a.item === b.item && (a.meta === b.meta || (a.meta === WILDCARD && !strict));
  }
  return {
    getOreID(name) { seed(); return id(name); },
    getOreName(ore) { seed(); return names[ore] ?? 'Unknown'; },
    getOreNames() { seed(); return names.slice(); },
    doesOreNameExist(name) { seed(); return ids.has(name); },
    getOres(name, create = true) { seed(); return create ? lists[id(name)].list : lists[ids.get(name)]?.list ?? empty; },
    getOreIDs(stack) {
      seed();
      if (stack == null) throw new JavaThrowable('java.lang.NullPointerException');
      const info = describe(stack);
      if (info.empty) throw new JavaThrowable('java.lang.IllegalArgumentException', 'Stack can not be invalid!');
      const found = byItem.get(info.key);
      return Int32Array.from(new Set([...(found?.get(WILDCARD) ?? []), ...(found?.get(info.damage) ?? [])]));
    },
    registerOre(name, value, desc) { seed(); add(name, fromValue(value, desc), true); },
    itemMatches,
    containsMatch(strict, inputs, targets) {
      for (const input of items(inputs)) for (const target of items(targets)) if (itemMatches(target, input, strict)) return true;
      return false;
    }
  };
}
module.exports = { createOreDictionary, OWNER, WILDCARD };
