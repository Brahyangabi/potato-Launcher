'use strict';

function createFurnaceRecipes({ smelting, experience, result, empty, add, itemExperience, matches, entries, unwrapExperience }) {
  return {
    getSmeltingList: smelting,
    addSmeltingRecipe(furnace, input, output, xp) {
      // Forge preserves the first recipe when an existing input already matches.
      if (!empty(result(furnace, input))) return;
      add(furnace, input, output, xp);
    },
    getSmeltingExperience(furnace, output) {
      const custom = itemExperience(output);
      if (custom !== -1) return custom;
      for (const [stack, xp] of entries(experience(furnace))) {
        if (matches(furnace, output, stack)) return unwrapExperience(xp);
      }
      return 0;
    }
  };
}
module.exports = { createFurnaceRecipes };
