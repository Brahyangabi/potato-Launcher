/* Minecraft classes that are pure data.
 *
 * This is the port, not a workaround: `ResourceLocation` in 1.12.2 *is* two
 * strings and a `toString`, and a mod builds them in `init` and hands them to the
 * texture manager later. A JS object with the same methods behaves identically for
 * everything the mod does with it, and there is no client state involved.
 *
 * The distinction that will matter later: an object like this is a value, and when
 * the client's own code wants one of its instances we construct *its* class and
 * copy the two strings across. So these are marked `$value` and the binder can
 * translate. Anything with real client state (an ItemStack's NBT, a World) is not
 * in this file — those have to come from the running client.
 */

const isDotted = name => String(name || '').toUpperCase() === String(name || '');

class ResourceLocation {
  constructor(namespace, path) {
    if (path === undefined) {
      const full = String(namespace === undefined ? '' : namespace);
      const at = full.indexOf(':');
      if (at >= 0) {
        this.namespace = full.slice(0, at).toLowerCase();
        this.path = full.slice(at + 1);
      } else {
        this.namespace = 'minecraft';
        this.path = full;
      }
    } else {
      this.namespace = String(namespace === undefined || namespace === null ? 'minecraft' : namespace).toLowerCase();
      this.path = String(path);
    }
    this.$value = true;
  }

  getNamespace() { return this.namespace; }
  /* the client's name for the same thing (this build was deobfuscated before MCP
   * renamed it), so a mod calling either spelling gets the same string */
  getResourceDomain() { return this.namespace; }
  getResourcePath() { return this.path; }
  getPath() { return this.path; }
  toString() { return this.namespace + ':' + this.path; }
  equals(other) {
    if (!other) return false;
    if (other === this) return true;
    const ns = typeof other.getNamespace === 'function' ? other.getNamespace()
      : typeof other.$getResourceDomain === 'function' ? other.$getResourceDomain()
        : other.namespace !== undefined ? other.namespace : other.$resourceDomain;
    const path = typeof other.getResourcePath === 'function' ? other.getResourcePath()
      : typeof other.$getResourcePath === 'function' ? other.$getResourcePath()
        : other.path !== undefined ? other.path : other.$resourcePath;
    return this.namespace === ns && this.path === path;
  }
  hashCode() {
    let h = this.namespace;
    for (let i = 0; i < this.path.length; i++) h = (Math.imul(31, h) + this.path.charCodeAt(i)) | 0;
    return h | 0;
  }
  compareTo(other) { return this.toString().localeCompare(String(other)); }

  static tryParse(text) {
    try { return new ResourceLocation(text); } catch (e) { return null; }
  }
  static splitObjectName(text) {
    const full = String(text);
    const at = full.indexOf(':');
    return at < 0 ? ['minecraft', full] : [full.slice(0, at), full.slice(at + 1)];
  }
}

/* ---------- the other direction: a value the client can use ----------
 *
 * A TeaVM object is not a Java object with JS accessors; it is the JS shape the
 * compiler emits: fields as `$resourcePath`, methods as `$getResourcePath`,
 * `$equals`, and a hash asked for as `$hashCode0`. A mod builds a location with
 * the MCP names (`getResourcePath`), then hands it to the client
 * (`getTextureManager().bindTexture(location)`), where the client looks up a map
 * with `location.$hashCode0()` and reads `location.$resourcePath`.
 *
 * So the model carries both spellings of the same object — one value, two names —
 * instead of being converted at every call site. Anything that reads either
 * spelling sees the same strings.
 */
const CLIENT_NAMES = {
  getResourceDomain: 'getNamespace',
  getResourcePath: 'getResourcePath',
  equals: 'equals',
  hashCode0: 'hashCode',
  toString: 'toString',
  compareTo: 'compareTo',
  compareTo0: 'compareTo'
};

function bridgeClientNames(Ctor, names, fields) {
  Object.keys(names).forEach(client => {
    Object.defineProperty(Ctor.prototype, '$' + client, {
      value: function () { return this[names[client]].apply(this, arguments); },
      writable: true,
      configurable: true
    });
  });
  Object.keys(fields || {}).forEach(client => {
    Object.defineProperty(Ctor.prototype, '$' + client, {
      get() { return this[fields[client]]; },
      set(value) { this[fields[client]] = value; },
      configurable: true
    });
  });
}

/* A block/item registry name, a biome id, a sound — all the same pair of strings.
 * Forge's own `net.minecraft.util.ResourceLocation` is what a mod imports. */
bridgeClientNames(ResourceLocation, CLIENT_NAMES, { resourceDomain: 'namespace', resourcePath: 'path' });

const CLASSES = {
  'net.minecraft.util.ResourceLocation': ResourceLocation
};

const STATICS = {
  'net.minecraft.util.ResourceLocation': {
    tryParse: text => ResourceLocation.tryParse(text),
    splitObjectName: text => ResourceLocation.splitObjectName(text)
  }
};

module.exports = { ResourceLocation, CLASSES, STATICS };
