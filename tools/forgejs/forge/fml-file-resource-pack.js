'use strict';
const TYPE = 'net.minecraftforge.fml.client.FMLFileResourcePack';
const RESOURCE_PACK = 'net.minecraft.client.resources.IResourcePack';
const { ModResourcePack } = require('./fml-folder-resource-pack');

// The archive has already been decoded by the host. Snapshot entry names so
// later directory changes cannot turn a file-backed pack into a live folder.
class FMLFileResourcePack extends ModResourcePack {
  constructor(container, archiveEntries, decodeImage) {
    const entries = new Map(archiveEntries);
    super(container, {
      has: (_source, name) => entries.has(name),
      read: (_source, name) => entries.get(name),
      list: () => entries.keys(),
      decodeImage,
    });
    this.$javaClass = TYPE;
  }
}
module.exports = { FMLFileResourcePack, TYPE, RESOURCE_PACK };
