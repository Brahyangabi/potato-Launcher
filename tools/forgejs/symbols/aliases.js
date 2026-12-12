/* Classes this particular client build moved or replaced.
 *
 * Declared, never guessed: a jar compiled for 1.12.2 names these types, and
 * EaglercraftX's 1.12.2 build has them under different java packages. Resolving
 * them as "missing" would be wrong, and resolving anything not listed here by
 * fuzzy name matching would be worse, so the list stays explicit and small.
 *
 * Verified against the bundle: `nleo_GlStateManager` is named
 * `net.lax1dude.eaglercraft.opengl.GlStateManager` by the client's own deobf
 * table, and `net.minecraft.client.renderer.GlStateManager` has no class at all
 * (5,612 of 5,778 classes named, this name among the absent).
 */
module.exports = new Map([
  ['net.minecraft.client.renderer.GlStateManager', 'net.lax1dude.eaglercraft.opengl.GlStateManager'],
  /* `Tessellator` and `DefaultVertexFormats` are *not* aliased: this build has
   * them under their Minecraft names (`nmcr_Tessellator`,
   * `nmcr_VertexFormat`/`nmcrv_DefaultVertexFormats`). An alias is only for a class
   * the build moved, and one that points at a name with no class behind it is worse
   * than no alias — `test:live-mixin` checks every entry against the real client's
   * class table for exactly that. */
  /* 1.12.2's `BufferBuilder` is Eaglercraft's `WorldRenderer`: same methods, same
   * order of them (`begin(int, VertexFormat)`, `pos`, `tex`, `color`, `endVertex`,
   * `finishDrawing`), and the class this build actually compiled. A jar that builds
   * its own geometry — a layer renderer drawing a helmet — names the 1.12.2 class,
   * and there is no `opengl.BufferBuilder` in this build to give it. */
  ['net.minecraft.client.renderer.BufferBuilder', 'net.lax1dude.eaglercraft.opengl.WorldRenderer'],
  ['net.minecraft.client.renderer.vertex.VertexFormat', 'net.lax1dude.eaglercraft.opengl.VertexFormat']
]);
