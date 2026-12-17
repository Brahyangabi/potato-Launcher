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
 * if it has none, it says so once and binds nothing — it does *not* throw. A throw
 * here does not skip a frame, it aborts a handler inside somebody else's client
 * call, and the frames after it can be left half-finished.
 */

function createShims({ invoke, log, textures, modelLocation }) {
  /* one line per location, not one per frame: the first frame a texture is asked for
   * is worth knowing about, the four-hundredth is noise */
  const noted = new Set();
  /* `log` is whatever the runtime was given: a console-like object, or a function */
  const write = text => {
    if (typeof log === 'function') { log(text); return; }
    if (log && typeof log.log === 'function') log.log('[forgejs] ' + text);
  };
  const noteOnce = (kind, location, text) => {
    const key = kind + ':' + location;
    if (noted.has(key)) return;
    noted.add(key);
    write(text);
  };

  const table = {
    // The TeaVM optimizer inlined this getter in the native UI; its backing
    // boolean remains on GuiTextField and setFocused writes it.
    'net.minecraft.client.Minecraft#getRenderPartialTicks'(spec) {
      const game = spec.receiver;
      return game.$isGamePaused0 ? (game.$field_193996_ah ?? 0) : (game.$timer?.$field_194147_b ?? 0);
    },
    'net.minecraft.client.gui.GuiTextField#isFocused'(spec) {
      return !!spec.receiver.$isFocused;
    },
    'net.minecraft.client.gui.GuiTextField#setTextColor'(spec) {
      spec.receiver.$enabledColor = spec.args[0] | 0;
    },
    'net.minecraft.client.renderer.RenderItem#getItemModelMesher'(spec) {
      return spec.receiver.$itemModelMesher ?? null;
    },
    'net.minecraft.client.renderer.block.model.ItemOverrideList#handleItemState'(spec) {
      const [model, stack, world, entity] = spec.args || [];
      const owner = 'net.minecraft.client.renderer.block.model.ItemOverrideList';
      const selected = invoke({ kind: 'invokevirtual', owner, name: 'applyOverride',
        desc: '(Lnet/minecraft/item/ItemStack;Lnet/minecraft/world/World;Lnet/minecraft/entity/EntityLivingBase;)Lnet/minecraft/util/ResourceLocation;',
        receiver: spec.receiver, args: [stack, world, entity] });
      if (selected == null) return model;
      const game = invoke({ kind: 'invokestatic', owner: 'net.minecraft.client.Minecraft', name: 'getMinecraft', desc: '()Lnet/minecraft/client/Minecraft;', args: [] });
      const render = invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.Minecraft', name: 'getRenderItem', desc: '()Lnet/minecraft/client/renderer/RenderItem;', receiver: game, args: [] });
      const mesher = invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.renderer.RenderItem', name: 'getItemModelMesher', desc: '()Lnet/minecraft/client/renderer/ItemModelMesher;', receiver: render, args: [] });
      const manager = invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.renderer.ItemModelMesher', name: 'getModelManager', desc: '()Lnet/minecraft/client/renderer/block/model/ModelManager;', receiver: mesher, args: [] });
      const location = modelLocation(selected);
      return invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.renderer.block.model.ModelManager', name: 'getModel', desc: '(Lnet/minecraft/client/renderer/block/model/ModelResourceLocation;)Lnet/minecraft/client/renderer/block/model/IBakedModel;', receiver: manager, args: [location] });
    },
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
      /* TextureObject tex = mapTextureObjects.get(location)
       *
       * The client's map is a java HashMap keyed by ResourceLocation, and the
       * location in hand was made by the *jar*: asking for it can throw inside the
       * client (a jar object has no java hashCode/equals in this build). A lookup
       * that cannot answer is not a broken frame — it means this location is not
       * in the client's map, which is exactly the case the mod's own jar assets
       * are for. Swallowing a *suspension* would hide a real one, so only ordinary
       * errors are treated as "not there". */
      let found = null;
      try {
        found = invoke({
          kind: 'invokevirtual',
          owner: 'net.minecraft.client.renderer.texture.TextureManager',
          name: 'getTexture',
          desc: '(Lnet/minecraft/util/ResourceLocation;)Lnet/minecraft/client/renderer/texture/ITextureObject;',
          args: [arg],
          receiver: spec.receiver
        });
      } catch (error) {
        if (error && (error.pending === true || error.unbound === true)) throw error;
        found = null;
      }
      if (!found) {
        /* Not in the client's map. The mod may have shipped this asset in its jar,
         * in which case the page has uploaded (or is uploading) it into a texture
         * the client generated — see forge/textures.js. */
        /* asking the cache starts an upload, and an upload that fails to even start
         * is a texture problem — not a reason to lose the caller's handler */
        let held = null;
        try { held = textures ? textures.lookup(shown) : null; } catch (e) { held = null; }
        if (held && held.state === 'bound') {
          return invoke({
            kind: 'invokestatic',
            owner: 'net.minecraft.client.renderer.GlStateManager',
            name: 'bindTexture',
            desc: '(I)V',
            args: [held.handle],
            receiver: undefined
          });
        }
        if (held && held.state === 'pending') {
          /* Texture reads suspend, so the upload is the browser's, not the client's:
           * this frame was asked for a texture that is not ready, and the next one
           * will have it.
           *
           * This used to throw, on the theory that it would skip the caller's frame.
           * It does not skip a frame — it aborts a *handler*, inside whatever client
           * call that handler was invoked from, and a handler is not a frame. Binding
           * nothing and returning leaves the frame intact; the cost is that a mod
           * drawing this texture draws whatever was bound before it for the frame or
           * two the upload takes, which nobody sees and which cannot freeze a game. */
          noteOnce('pending', shown, 'waiting for the upload of ' + shown);
          return undefined;
        }
        if (held && held.state === 'failed') {
          noteOnce('failed', shown, 'could not upload ' + shown + ' — ' + held.message);
          return undefined;
        }
        /* A location no loaded jar ships: a named miss, not a frame to lose */
        noteOnce('missing', shown, 'the client has no texture loaded for ' + shown);
        return undefined;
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
    },

    /**
     * 1.12.2 `DefaultPlayerSkin.getDefaultSkin(UUID)`:
     *
     *     public static ResourceLocation getDefaultSkin(UUID uniqueId) {
     *         return getSkinType(uniqueId).getTexture();
     *     }
     *
     * Both `getDefaultSkin` and `getSkinType` were pruned from this build: the only
     * thing left in the client that wants a default skin asks for the *legacy* one,
     * so TeaVM kept `getDefaultSkinLegacy()` and nothing else. A mod that skins a
     * player without a skin calls the UUID overload, and in 1.12.2 that is public
     * API — which is how a world launch stopped on it.
     *
     * The client's own `getDefaultSkinLegacy()` returns exactly the field the
     * pruned method would have returned when the skin type is STEVE
     * (`DefaultPlayerSkin.Skin`), and this build ships one default skin: it has the
     * steve texture and no alex texture at all. So the answer is the client's own,
     * not a ResourceLocation made up here — and it is *read*, not chosen, so nobody
     * gets a texture the build cannot draw.
     */
    'net.minecraft.client.resources.DefaultPlayerSkin#getDefaultSkin'(spec) {
      /* the UUID is deliberately unused: it can only pick between two skins, and
       * this build has one. Saying so is not the same as ignoring a parameter. */
      return invoke({
        kind: 'invokestatic',
        owner: 'net.minecraft.client.resources.DefaultPlayerSkin',
        name: 'getDefaultSkinLegacy',
        desc: '()Lnet/minecraft/util/ResourceLocation;',
        args: [],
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
