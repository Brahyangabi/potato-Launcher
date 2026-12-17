'use strict';
const OWNER = 'net.minecraftforge.common.crafting.IRecipeContainer';

// The inventory objects are owned by the container. Recipe-book callers must
// see those same objects, not copies or snapshots of their slots.
class RecipeContainer {
  constructor(matrix, result) {
    if (matrix == null || result == null) throw new TypeError('A recipe container needs a craft matrix and result inventory');
    this.$javaClass = OWNER;
    this.matrix = matrix;
    this.result = result;
  }
  getCraftMatrix() { return this.matrix; }
  getCraftResult() { return this.result; }
}

const methods = new Map([
  ['getCraftMatrix()Lnet/minecraft/inventory/InventoryCrafting;', 'getCraftMatrix'],
  ['getCraftResult()Lnet/minecraft/inventory/InventoryCraftResult;', 'getCraftResult'],
]);
module.exports = { OWNER, RecipeContainer, methods };
