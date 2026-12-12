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
  ['net.minecraft.client.Minecraft#fontRenderer', 'fontRendererObj']
]);
