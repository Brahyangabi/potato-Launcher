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
  getResourcePath() { return this.path; }
  getPath() { return this.path; }
  toString() { return this.namespace + ':' + this.path; }
  equals(other) {
    if (!other) return false;
    if (other === this) return true;
    const ns = typeof other.getNamespace === 'function' ? other.getNamespace() : other.namespace;
    const path = typeof other.getResourcePath === 'function' ? other.getResourcePath() : other.path;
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

/* A block/item registry name, a biome id, a sound — all the same pair of strings.
 * Forge's own `net.minecraft.util.ResourceLocation` is what a mod imports. */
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
