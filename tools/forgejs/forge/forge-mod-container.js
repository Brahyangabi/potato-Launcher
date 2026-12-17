'use strict';
const { ModMetadata } = require('./loader-api');

// Explicit host boundary for Forge's own container, separate from FML's
// registry-snapshot container. No implicit mutation of compiled game state.
class ForgeModContainer {
  constructor(host) {
    this.host = host;
    this.metadata = new ModMetadata({ modid: 'forge', name: 'Minecraft Forge', version: host.version ?? '',
      authors: ['LexManos', 'cpw', 'fry'] });
  }
  getMetadata() { return this.metadata; }
  getModId() { return this.metadata.modId; }
  getName() { return this.metadata.name; }
  getVersion() { return this.metadata.version; }
  getMod() { return this; }
  getGuiClassName() { return 'net.minecraftforge.client.gui.ForgeGuiFactory'; }
  getConfig() { return this.host.config; }
  onConfigChanged(event) {
    if (event.getModID() !== this.getModId()) return;
    const host = this.host;
    if (event.getConfigID() === 'chunkLoader') {
      host.syncChunkConfigDefaults();
      host.loadChunkConfiguration();
      return;
    }
    const oldCulling = host.options.disableStairSlabCulling;
    host.syncConfig(false);
    if (event.isWorldRunning() && oldCulling !== host.options.disableStairSlabCulling) host.reloadRenderers();
  }
  getDataForWriting(_handler, _info) {
    const data = { DimensionData: this.host.saveDimensionDataMap() };
    this.host.writeDefaultFluidList(data);
    return data;
  }
  readData(_handler, _info, _properties, tag) {
    this.host.loadDimensionDataMap(tag.DimensionData ?? null);
    this.host.loadFluidDefaults(tag);
  }
  mappingChanged() {
    const host = this.host;
    host.rebakeOreDictionary();
    host.reinitializeStats();
    host.invalidateIngredients();
    host.resetClientRecipeBook?.();
    host.reloadSearchTrees?.();
    host.reloadCreativeSettings?.();
  }
}
module.exports = { ForgeModContainer };
