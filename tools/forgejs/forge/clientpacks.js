/* The packs the running client has on, read from the client's own objects.
 *
 * Everything else that decides which packs to open has to guess: storage is spread
 * over one database per platform, the enabled list is a gzipped options blob under
 * a namespace nobody tells the page, and a build that is neither 1.8.8 nor 1.12.2
 * keeps its own. The client knows all of it, and it is one field away — the method
 * the custom sky is drawn from is `RenderGlobal.renderSky`, so the receiver of that
 * call is the RenderGlobal, and from there:
 *
 *   RenderGlobal.$mc                       the Minecraft instance
 *   Minecraft.$mcResourcePackRepository    the repository
 *   …$repositoryEntries                    the entries the player has *on*
 *   entry.$reResourcePack.$resourcePackFile   the pack's own file name
 *   entry.$reResourcePack.$displayName        what the pack calls itself
 *
 * Those are the field names this client's own code uses — its `Entry.getResourcePackName`
 * compiles to exactly `$this.$reResourcePack.$resourcePackFile` — so this is reading
 * the client as it is written, not a naming convention guessed from MCP.
 *
 * Nothing is called. TeaVM keeps a field as a plain property and a call may be a
 * state machine that yields, so a field chain can be walked inside a frame while a
 * method call cannot — which is the whole reason this module exists.
 *
 * The Minecraft field on RenderGlobal is *not* looked up by name: this build renames
 * collided fields with numeric suffixes (`$mc6`), and a wrong name is an empty sky
 * that looks like a pack problem. The object is found by what it has
 * (`$mcResourcePackRepository`) instead.
 */

/** A TeaVM string is usually a native string and sometimes a `java.lang.String`. */
function asText(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value.$nativeString === 'string') return value.$nativeString;
  if (typeof value.string === 'string') return value.string;
  try {
    const out = String(value);
    return out && out !== '[object Object]' ? out : null;
  } catch (e) {
    return null;
  }
}

/**
 * The elements of a TeaVM list, or null.
 *
 * `ArrayList` is `$array1.data` with `$size0` elements; a plain JS array is also
 * accepted, because a build may hand one over. Anything else is "not a list" and
 * the caller falls back rather than reading `undefined[i]`.
 */
function elements(list) {
  if (!list) return null;
  if (Array.isArray(list)) return list;
  const data = list.$array1 && list.$array1.data;
  if (!Array.isArray(data)) return null;
  const size = typeof list.$size0 === 'number' ? list.$size0 : data.length;
  return size >= data.length ? data : data.slice(0, size);
}

/** The Minecraft instance behind a renderer, found by what it carries. */
function minecraftOf(renderer) {
  if (!renderer || typeof renderer !== 'object') return null;
  let keys = [];
  try { keys = Object.keys(renderer); } catch (e) { return null; }
  for (let i = 0; i < keys.length; i++) {
    let value;
    try { value = renderer[keys[i]]; } catch (e) { continue; }
    if (value && typeof value === 'object' && value.$mcResourcePackRepository) return value;
  }
  return null;
}

/**
 * The Minecraft instance, from the client's own static.
 *
 * `Minecraft.theMinecraft` is a static field, and this build keeps statics in the
 * client's scope — `forgejsClient.lookup` is `eval` in that scope, so it answers the
 * *value*. That is the shortest route to the client and it does not need a frame,
 * which matters: the hook may be a plain global function called without a receiver,
 * so the RenderGlobal is not always in hand.
 *
 * @param {{lookup?: (name: string) => any}} bridge the epilogue's client bridge
 */
function minecraftFromClient(bridge) {
  try {
    if (!bridge || typeof bridge.lookup !== 'function') return null;
    const mc = bridge.lookup('nmc_Minecraft_theMinecraft');
    return mc && typeof mc === 'object' && mc.$mcResourcePackRepository ? mc : null;
  } catch (e) {
    return null;
  }
}

/**
 * The packs the client has mounted: `[{ file, name }]`, or null when the client
 * cannot be asked (a different build, a field that moved, no Minecraft instance yet).
 *
 * Two routes to the same answer: the client's own static (works before the first
 * frame), and the receiver of the sky call (works if that static was renamed). The
 * second is tried with `renderer` — and the caller passes the *first argument* when
 * the hook is a plain function, because then there is no receiver at all.
 *
 * @param {object} renderer the RenderGlobal: its receiver, or its first argument
 * @param {{lookup?: (name: string) => any}} [bridge]
 */
function readMounts(renderer, bridge) {
  try {
    const mc = minecraftFromClient(bridge) || minecraftOf(renderer);
    const repository = mc && mc.$mcResourcePackRepository;
    const entries = elements(repository && repository.$repositoryEntries);
    if (!entries) return null;
    const out = [];
    for (let i = 0; i < entries.length && out.length < 64; i++) {
      const entry = entries[i];
      const pack = entry && entry.$reResourcePack;
      if (!pack) continue;
      const file = asText(pack.$resourcePackFile);
      const name = asText(pack.$displayName);
      if (!file && !name) continue;
      out.push({ file, name });
    }
    return out.length ? out : null;
  } catch (e) {
    return null;
  }
}

/**
 * Mounted packs as pack folder names — the thing storage rows are keyed by.
 *
 * `resourcepacks/RemSky.zip` and `RemSky` are the same pack; the launcher may keep
 * either. A name that is not a path is passed through, because a folder is a folder.
 */
function folderNames(mounts) {
  const out = [];
  (mounts || []).forEach(mount => {
    const raw = String((mount && mount.file) || '');
    if (!raw) return;
    const folder = raw.replace(/^resourcepacks\//i, '').replace(/\.zip$/i, '').replace(/\/$/, '');
    if (folder && out.indexOf(folder) < 0) out.push(folder);
  });
  return out;
}

module.exports = { readMounts, folderNames, elements, asText, minecraftOf, minecraftFromClient };
