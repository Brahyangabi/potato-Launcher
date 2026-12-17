/* Fields this client build spells differently from MCP stable_39.
 *
 * A method is resolved by name through the client's own symbol table, so
 * `func_78326_a` -> `getScaledWidth` -> `nmcg_ScaledResolution_getScaledWidth`
 * needs nothing here. A field is not: TeaVM emits it as a plain property
 * (`$player`), and the only name it has is the one the client was deobfuscated
 * with. For most of 1.12.2 that agrees with MCP stable_39 (`Minecraft#player`,
 * `#currentScreen`, `#ingameGUI`, `#gameSettings`, `#showDebugInfo`), and where it
 * agrees no entry is needed.
 *
 * Where it does not agree, the client is right and the table is wrong: the
 * build has `$fontRendererObj` and no `$fontRenderer`, verified against
 * `function nmc_Minecraft()`'s own field list. Entries stay explicit for the
 * same reason `aliases.js` does — a fuzzy match would silently read the wrong
 * field, which is worse than a named error.
 */
module.exports = new Map([
  ['net.minecraft.client.Minecraft#fontRenderer', 'fontRendererObj'],
  ['net.minecraft.client.gui.GuiScreen#mc', 'mc1'],
  ['net.minecraft.client.gui.GuiScreen#itemRender', 'itemRender'],
  ['net.minecraft.client.gui.GuiScreen#width', 'width7'],
  ['net.minecraft.client.gui.GuiScreen#height', 'height10'],
  ['net.minecraft.client.gui.GuiScreen#fontRenderer', 'fontRendererObj0'],
  ['net.minecraft.client.gui.GuiScreen#fontRendererObj', 'fontRendererObj0'],
  ['net.minecraft.client.renderer.InventoryEffectRenderer#mc', 'mc1'],
  ['net.minecraft.client.renderer.InventoryEffectRenderer#width', 'width7'],
  ['net.minecraft.client.renderer.InventoryEffectRenderer#height', 'height10'],
  ['net.minecraft.client.renderer.InventoryEffectRenderer#fontRenderer', 'fontRendererObj0'],
  ['net.minecraft.client.renderer.InventoryEffectRenderer#fontRendererObj', 'fontRendererObj0'],
  ['net.minecraft.client.renderer.InventoryEffectRenderer#itemRender', 'itemRender'],
  ['net.minecraft.client.gui.inventory.GuiContainer#mc', 'mc1'],
  ['net.minecraft.client.gui.inventory.GuiContainer#width', 'width7'],
  ['net.minecraft.client.gui.inventory.GuiContainer#height', 'height10'],
  ['net.minecraft.client.gui.inventory.GuiContainer#inventorySlots', 'inventorySlots0'],
  ['net.minecraft.client.gui.inventory.GuiContainer#theSlot', 'theSlot'],
  ['net.minecraft.client.gui.GuiButton#x', 'xPosition2'],
  ['net.minecraft.client.gui.GuiButton#y', 'yPosition'],
  ['net.minecraft.client.gui.GuiButton#width', 'width19'],
  ['net.minecraft.client.gui.GuiButton#height', 'height21'],
  ['net.minecraft.client.gui.GuiButton#id', 'id1'],
  ['net.minecraft.client.gui.GuiButton#enabled', 'enabled1'],
  ['net.minecraft.client.gui.GuiButton#visible', 'visible0'],
  ['net.minecraft.client.gui.GuiTextField#id', 'id17'],
  ['net.minecraft.client.gui.GuiTextField#fontRenderer', 'fontRendererInstance'],
  ['net.minecraft.client.gui.GuiTextField#fontRendererInstance', 'fontRendererInstance'],
  ['net.minecraft.client.gui.GuiTextField#x', 'xPosition1'],
  ['net.minecraft.client.gui.GuiTextField#y', 'yPosition0'],
  ['net.minecraft.client.gui.GuiTextField#width', 'width23'],
  ['net.minecraft.client.gui.GuiTextField#height', 'height25'],
  ['net.minecraft.client.gui.GuiTextField#text', 'text1'],
  ['net.minecraft.client.gui.GuiTextField#isEnabled', 'isEnabled1'],
  ['net.minecraft.inventory.Slot#xPos', 'xDisplayPosition'],
  ['net.minecraft.inventory.Slot#yPos', 'yDisplayPosition'],
  ['net.minecraft.client.gui.inventory.GuiContainer#guiLeft', 'guiLeft'],
  ['net.minecraft.client.gui.inventory.GuiContainer#guiTop', 'guiTop'],
  ['net.minecraft.client.gui.inventory.GuiContainer#xSize', 'xSize'],
  ['net.minecraft.client.gui.inventory.GuiContainer#ySize', 'ySize'],
  ['net.minecraft.client.renderer.RenderItem#zLevel', 'zLevel0'],
  ['net.minecraft.client.renderer.texture.TextureMap#mapRegisteredSprites', 'mapRegisteredSprites'],
  ['net.minecraft.client.renderer.texture.TextureMap#mapUploadedSprites', 'mapUploadedSprites'],
  ['net.minecraft.client.renderer.texture.TextureMap#listAnimatedSprites', 'listAnimatedSprites'],
  ['net.minecraft.client.renderer.texture.TextureMap#missingImage', 'missingImage'],
  ['net.minecraft.client.renderer.texture.TextureMap#basePath', 'basePath'],
  ['net.minecraft.world.biome.Biome#decorator', 'theBiomeDecorator'],
  ['net.minecraft.util.math.ChunkPos#x', 'chunkXPos'],
  ['net.minecraft.util.math.ChunkPos#z', 'chunkZPos'],
  ['net.minecraft.util.math.Vec3d#x', 'xCoord'],
  ['net.minecraft.util.math.Vec3d#y', 'yCoord'],
  ['net.minecraft.util.math.Vec3d#z', 'zCoord'],
  ['net.minecraft.enchantment.EnchantmentData#enchantment', 'enchantmentobj'],
  ['net.minecraft.enchantment.Enchantment#type', 'type3'],
  ['net.minecraft.enchantment.Enchantment#name', 'name15'],
  ['net.minecraft.item.crafting.Ingredient#matchingStacks', 'field_193371_b'],
  ['net.minecraft.item.crafting.Ingredient#matchingStacksPacked', 'field_194140_c'],
  ['net.minecraft.item.crafting.ShapedRecipes#group', 'field_194137_e'],
  ['net.minecraft.item.crafting.ShapelessRecipes#group', 'field_194138_c'],
  ['net.minecraft.item.crafting.ShapelessRecipes#recipeItems', 'recipeItems0'],
  ['net.minecraft.item.crafting.ShapelessRecipes#recipeOutput', 'recipeOutput0']
]);
