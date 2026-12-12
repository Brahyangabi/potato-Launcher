/* Methods this client build no longer has.
 *
 * A TeaVM build keeps only what something in the client still calls. That is a
 * real, measurable gap: `TextureManager.bindTexture` exists as
 * `bindTexture(ITextureObject)` but *not* as `bindTexture(ResourceLocation)`,
 * because nothing left in the client binds a texture by name — while every
 * mod-compiled-for-1.12.2 overlay does exactly that, and it is public API.
 *
 * So the port writes those methods back, in the terms vanilla wrote them, using
 * only methods this build did keep. Each entry is about the *client build*, not
 * about a mod: it applies to anybody who calls the 1.12.2 API.
 *
 * The rule that keeps this honest is the same one the rest of the port follows: a
 * shim never invents data. `bindTexture` binds a texture the client already has;
 * if it has none, it says which location is missing and stops, so the caller's
 * frame is skipped rather than drawn with whatever happened to be bound.
 */

function createShims({ invoke, log }) {
  const table = {
    /**
     * 1.12.2 `TextureManager.bindTexture(ResourceLocation)`:
     *
     *     TextureObject tex = mapTextureObjects.get(location);
     *     if (tex == null) { tex = new SimpleTexture(location); loadTexture(location, tex); }
     *     GlStateManager.bindTexture(tex.getGlTextureId());
     *
     * The client kept `getTexture` and `GlStateManager.bindTexture`, so the first
     * and last lines are the client's own code. The middle line — loading — needs
     * `SimpleTexture.<init>(ResourceLocation)`, which was pruned with the rest of
     * the method. Loading from here would run the resource manager's image decode
     * from outside a TeaVM frame, which is the one thing this port must not do, so
     * a location the client has not loaded is reported instead of guessed at.
     */
    'net.minecraft.client.renderer.texture.TextureManager#bindTexture'(spec) {
      const arg = (spec.args || [])[0];

      /* The build *did* keep bindTexture(ITextureObject), and both overloads share
       * one JS name. A texture object answers getGlTextureId; a location does not,
       * so the argument decides which method was meant — no guessing involved. */
      if (arg && typeof arg.$getGlTextureId === 'function') {
        return invoke({
          kind: 'invokestatic',
          owner: 'net.minecraft.client.renderer.GlStateManager',
          name: 'bindTexture',
          desc: '(I)V',
          args: [arg.$getGlTextureId()],
          receiver: undefined
        });
      }

      const shown = (arg && typeof arg.toString === 'function') ? String(arg.toString()) : String(arg);
      /* TextureObject tex = mapTextureObjects.get(location) */
      const found = invoke({
        kind: 'invokevirtual',
        owner: 'net.minecraft.client.renderer.texture.TextureManager',
        name: 'getTexture',
        desc: '(Lnet/minecraft/util/ResourceLocation;)Lnet/minecraft/client/renderer/texture/ITextureObject;',
        args: [arg],
        receiver: spec.receiver
      });
      if (!found) {
        const error = new Error('runtime: the client has no texture loaded for ' + shown);
        error.texture = shown;
        error.hint = 'the mod\'s assets are not in the client\'s resource manager yet';
        throw error;
      }
      /* GlStateManager.bindTexture(tex.getGlTextureId()) */
      return invoke({
        kind: 'invokestatic',
        owner: 'net.minecraft.client.renderer.GlStateManager',
        name: 'bindTexture',
        desc: '(I)V',
        args: [invoke({
          kind: 'invokevirtual',
          owner: 'net.minecraft.client.renderer.texture.AbstractTexture',
          name: 'getGlTextureId',
          desc: '()I',
          args: [],
          receiver: found
        })],
        receiver: undefined
      });
    }
  };

  const key = (owner, member) => String(owner) + '#' + String(member);

  return {
    /** the shim for this call, or null */
    get(owner, member) {
      return table[key(owner, member)] || null;
    },
    has(owner, member) {
      return Object.prototype.hasOwnProperty.call(table, key(owner, member));
    },
    names() {
      return Object.keys(table).sort();
    }
  };
}

module.exports = { createShims };
