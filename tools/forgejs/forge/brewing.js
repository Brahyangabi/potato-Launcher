'use strict';
const { ImmutableListView } = require('./jdk');
const PREFIX = 'net.minecraftforge.common.brewing.';
const RECIPE = PREFIX + 'IBrewingRecipe';
const REGISTRY = PREFIX + 'BrewingRecipeRegistry';
const STACK = 'Lnet/minecraft/item/ItemStack;';

function createBrewing({ access, call, items, ores }) {
  class VanillaBrewingRecipe {
    isInput(stack) { return access.vanillaInput(stack); }
    isIngredient(stack) { return access.reagent(stack); }
    getOutput(input, ingredient) {
      if (access.empty(input) || access.empty(ingredient) || !this.isIngredient(ingredient)) return access.emptyStack();
      const result = access.reaction(ingredient, input);
      return result !== input ? result : access.emptyStack();
    }
  }
  class AbstractBrewingRecipe {
    constructor(input, ingredient, output) { this.input = input; this.ingredient = ingredient; this.output = output; }
    getInput() { return this.input; }
    getIngredient() { return this.ingredient; }
    isInput(stack) { return ores.itemMatches(this.getInput(), stack, false); }
    getOutput(...args) {
      if (!args.length) return this.output;
      return recipeCall(this, 'isInput', '(' + STACK + ')Z', [args[0]]) &&
        recipeCall(this, 'isIngredient', '(' + STACK + ')Z', [args[1]]) ? access.copy(this.output) : access.emptyStack();
    }
  }
  class BrewingRecipe extends AbstractBrewingRecipe {
    isIngredient(stack) { return ores.itemMatches(this.getIngredient(), stack, false); }
  }
  class BrewingOreRecipe extends AbstractBrewingRecipe {
    constructor(input, ingredient, output) { super(input, typeof ingredient === 'string' ? ores.getOres(ingredient) : ingredient, output); }
    isIngredient(stack) {
      for (const target of items(this.getIngredient())) if (ores.itemMatches(target, stack, false)) return true;
      return false;
    }
  }
  const classes = Object.fromEntries([VanillaBrewingRecipe, AbstractBrewingRecipe, BrewingRecipe, BrewingOreRecipe]
    .map(type => [PREFIX + type.name, type]));
  for (const [name, type] of Object.entries(classes)) Object.defineProperty(type.prototype, '$javaClass', { value: name });
  const list = new ImmutableListView([]);
  list.items.push(new VanillaBrewingRecipe());
  const recipeCall = (recipe, name, desc, args) => call(recipe, RECIPE, name, desc, args);
  const validInput = stack => !access.empty(stack) && access.count(stack) === 1;
  function getOutput(input, ingredient) {
    if (!validInput(input) || access.empty(ingredient)) return access.emptyStack();
    for (const recipe of list.items) {
      const output = recipeCall(recipe, 'getOutput', '(' + STACK + STACK + ')' + STACK, [input, ingredient]);
      if (!access.empty(output)) return output;
    }
    return access.emptyStack();
  }
  const hasOutput = (input, ingredient) => !access.empty(getOutput(input, ingredient));
  const slot = (input, i) => call(input, 'java.util.List', 'get', '(I)Ljava/lang/Object;', [i]);
  return {
    classes, isRecipe: value => value instanceof AbstractBrewingRecipe || value instanceof VanillaBrewingRecipe,
    methods: {
      addRecipe(...args) {
        const recipe = args.length === 1 ? args[0] : typeof args[1] === 'string' ? new BrewingOreRecipe(...args) : new BrewingRecipe(...args);
        list.items.push(recipe);
        return true;
      },
      getRecipes: () => list,
      getOutput, hasOutput,
      isValidInput: stack => validInput(stack) && list.items.some(recipe => recipeCall(recipe, 'isInput', '(' + STACK + ')Z', [stack])),
      isValidIngredient: stack => !access.empty(stack) && list.items.some(recipe => recipeCall(recipe, 'isIngredient', '(' + STACK + ')Z', [stack])),
      canBrew(input, ingredient, indices) {
        if (access.empty(ingredient)) return false;
        for (const i of indices.data ?? indices) if (hasOutput(slot(input, i), ingredient)) return true;
        return false;
      },
      brewPotions(input, ingredient, indices) {
        for (const i of indices.data ?? indices) {
          const output = getOutput(slot(input, i), ingredient);
          if (!access.empty(output)) call(input, 'java.util.List', 'set', '(ILjava/lang/Object;)Ljava/lang/Object;', [i, output]);
        }
      }
    }
  };
}
module.exports = { createBrewing, REGISTRY, RECIPE, STACK };
