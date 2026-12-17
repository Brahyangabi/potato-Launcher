'use strict';
const { resourceName } = require('./packs');

// Resolve only relative entries inside a host-supplied directory capability.
// The host owns filesystem access, including symlink handling.
function relativeEntry(name) {
  if (typeof name !== 'string' || name.includes('\\') || name.includes('\0') ||
      name.split('/').some(part => !part || part === '.' || part === '..' || part.includes(':'))) return null;
  return name;
}

class ModResourcePack {
  constructor(container, directory) {
    this.container = container;
    this.directory = directory;
    this.source = container.getSource();
    this.modid = container.getModId();
  }
  getPackName() { return 'FMLFileResourcePack:' + this.container.getName(); }
  getFMLContainer() { return this.container; }
  isListedInResourcePacks() { return false; }
  hasResourceName(name) {
    const entry = relativeEntry(name);
    return entry !== null && this.directory.has(this.source, entry);
  }
  getInputStream(name) {
    const entry = relativeEntry(name);
    if (entry === null) return null;
    const bytes = this.directory.read(this.source, entry);
    if (bytes != null || entry !== 'pack.mcmeta') return bytes ?? null;
    const metadata = JSON.stringify({ pack: {
      description: 'dummy FML pack for ' + this.container.getName(), pack_format: 2,
    } });
    // Escaping non-ASCII also works in hosts without TextEncoder.
    const ascii = metadata.replace(/[^\x00-\x7f]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
    return Uint8Array.from(ascii, char => char.charCodeAt(0));
  }
  getPackImage() {
    const name = this.container.getMetadata().logoFile;
    const data = this.getInputStream(name);
    return data == null ? null : this.directory.decodeImage?.(data) ?? null;
  }
  getResource(location, type) { return this.getInputStream(resourceName(location, type)); }
  hasResource(location, type) { return this.hasResourceName(resourceName(location, type)); }
  namespaces(type = 'assets') {
    const names = new Set();
    for (const entry of this.directory.list(this.source)) {
      const [root, namespace, file] = relativeEntry(entry)?.split('/') ?? [];
      if (root === type && namespace && file) names.add(namespace);
    }
    return [...names];
  }
}
class FMLFolderResourcePack extends ModResourcePack {}
module.exports = { FMLFolderResourcePack, ModResourcePack };
