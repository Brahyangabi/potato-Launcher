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
  /* the GL constants/interfaces the client also carries under its own package */
  ['net.minecraft.client.renderer.Tessellator', 'net.lax1dude.eaglercraft.opengl.Tessellator'],
  ['net.minecraft.client.renderer.BufferBuilder', 'net.lax1dude.eaglercraft.opengl.BufferBuilder'],
  ['net.minecraft.client.renderer.vertex.VertexFormat', 'net.lax1dude.eaglercraft.opengl.VertexFormat'],
  ['net.minecraft.client.renderer.vertex.DefaultVertexFormats', 'net.lax1dude.eaglercraft.opengl.DefaultVertexFormats']
]);
