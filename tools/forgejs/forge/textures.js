/* Textures for assets the *client* never had.
 *
 * A mod ships its own PNGs inside its jar (`assets/<domain>/<path>`), and 1.12.2
 * code binds them the way it binds a vanilla one:
 *
 *     mc.getTextureManager().bindTexture(new ResourceLocation("mod", "textures/x.png"))
 *
 * This client build cannot answer that: `TextureManager.bindTexture(ResourceLocation)`
 * was pruned, and the method that would load it (`SimpleTexture` →
 * `TextureUtil.readBufferedImage`) *suspends* — it goes through the client's async
 * resource manager, which cannot be entered from a page callback. So the texture is
 * put into the client's GL state a different way, without asking the client to read
 * anything:
 *
 *   * the page decodes the jar's PNG with the browser and uploads it into a texture
 *     the client itself generated (`GlStateManager.generateTexture`), so the handle
 *     is in the client's own texture map and its `bindTexture(int)` accepts it;
 *   * until that upload finishes, a bind of that location is not a failure — it is
 *     `pending`, which the frame hook reports as "not this frame, retry the next one".
 *
 * Nothing is invented: a location with no asset in any loaded jar stays a named
 * miss, and an upload that fails says why instead of drawing something else.
 */

/**
 * @param {object} opts
 * @param {(location: string) => (Promise<number>|null)} [opts.upload]
 *        Upload a location and answer the client's own texture handle. `null` means
 *        "there is no such asset", which is reported as a miss, not as a failure.
 * @param {(stage: string, detail: string) => void} [opts.note]
 */
function createTextureCache(opts = {}) {
  const upload = typeof opts.upload === 'function' ? opts.upload : null;
  const note = typeof opts.note === 'function' ? opts.note : () => {};
  const entries = new Map();          /* location -> { state, handle?, message? } */

  /**
   * What the port knows about a location, starting the upload the first time it is
   * asked for. `bound` carries the handle to bind; `pending` means the answer is
   * "not this frame"; `missing` and `failed` are reported, with the reason.
   */
  function lookup(location) {
    const shown = String(location);
    const known = entries.get(shown);
    if (known) return known;

    const entry = { state: 'pending', handle: 0, location: shown };
    entries.set(shown, entry);
    if (!upload) {
      entry.state = 'missing';
      entry.message = 'no asset source in this page';
      return entry;
    }

    let started;
    try {
      started = upload(shown);
    } catch (error) {
      started = { error };
    }
    if (started === null || started === undefined) {
      entry.state = 'missing';
      entry.message = 'no asset for this location in the jars that were loaded';
      return entry;
    }
    if (started && started.error) {
      entry.state = 'failed';
      entry.message = started.error.message || String(started.error);
      return entry;
    }

    Promise.resolve(started).then(handle => {
      entry.state = 'bound';
      entry.handle = handle;
      note('texture', 'uploaded ' + shown + ' into the client as texture ' + handle);
    }, error => {
      entry.state = error && error.missingAsset ? 'missing' : 'failed';
      entry.message = (error && error.message) || String(error);
      note('texture', 'could not upload ' + shown + ': ' + entry.message);
    });
    return entry;
  }

  return {
    lookup,
    /* for the report: 'bound' / 'pending' / 'missing' / 'failed' per location */
    entries: () => entries,
    known: location => entries.get(String(location)) || null
  };
}

module.exports = { createTextureCache };
