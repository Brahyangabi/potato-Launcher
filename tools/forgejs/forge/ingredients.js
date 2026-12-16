'use strict';

// Keep matching (which uses original wildcard stacks) separate from the
// display/packed representation (which uses concrete stacks), as Forge does.
function createIngredients({ raw, empty, itemOf, damage, damageable, variants, create, pack, resetNative }) {
  let cache = new WeakMap();
  function describe(ingredient) {
    let entry = cache.get(ingredient);
    if (entry) return entry;
    let simple = true;
    const stacks = [];
    for (const stack of raw(ingredient)) {
      if (stack == null || empty(stack)) continue;
      const item = itemOf(stack);
      if (damageable(item)) simple = false;
      if (damage(stack) === 32767) {
        for (const variant of variants(item)) stacks.push(variant);
      } else stacks.push(stack);
    }
    entry = { stacks, simple: simple && stacks.length !== 0 };
    cache.set(ingredient, entry);
    return entry;
  }
  return {
    matching: ingredient => describe(ingredient).stacks,
    isSimple: (ingredient, emptyIngredient) => ingredient === emptyIngredient || describe(ingredient).simple,
    packed(ingredient) {
      const entry = describe(ingredient);
      return entry.packed ??= pack(create(entry.stacks));
    },
    merge(parts) {
      const stacks = [];
      for (const part of parts) for (const stack of raw(part)) stacks.push(stack);
      return create(stacks);
    },
    invalidate(ingredient) {
      cache.delete(ingredient);
      resetNative(ingredient);
    },
    invalidateAll() { cache = new WeakMap(); }
  };
}
module.exports = { createIngredients };
