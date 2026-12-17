'use strict';
const marker = ':NOFML§r';
const MAX_MODS = 4096;

class FMLClientHandler {
  #responses;
  #servers;
  #textures = new Map();
  constructor(host) { this.host = host; this.$javaClass = 'net.minecraftforge.fml.client.FMLClientHandler'; this.setupServerList(); }
  getClient() { return this.host.client(); }
  getClientPlayerEntity() { return this.host.player(this.getClient()); }
  getWorldClient() { return this.host.world?.(this.getClient()) ?? null; }
  getSide() { return this.host.side; }
  getResourcePackFor(modId) { return this.host.resourcePackFor?.(modId) ?? null; }
  getCurrentLanguage() { return this.host.language?.() ?? 'en_US'; }
  getClientPlayHandler() { return this.host.playHandler?.() ?? null; }
  getClientToServerNetworkManager() { return this.getClientPlayHandler()?.getNetworkManager?.() ?? null; }
  setupServerList() { this.#responses = new WeakMap(); this.#servers = new WeakMap(); }
  captureAdditionalData(response, json) {
    this.#responses.delete(response);
    const info = json?.modinfo;
    if (info == null) return false;
    if (typeof info.type !== 'string' || !Array.isArray(info.modList) || info.modList.length > MAX_MODS) return false;
    const mods = new Map();
    for (const entry of info.modList) {
      if (typeof entry?.modid !== 'string' || !entry.modid || entry.modid.length > 64 ||
          typeof entry.version !== 'string' || entry.version.length > 1024 || mods.has(entry.modid)) return false;
      mods.set(entry.modid, entry.version);
    }
    this.#responses.set(response, { type: info.type, mods, blocked: info.clientModsAllowed === false });
    return true;
  }
  bindServerListData(server, response) {
    const extra = this.#responses.get(response);
    const metadata = extra ? { ...extra, rejection: this.host.checkMods(new Map(extra.mods), 'SERVER') } : {
      type: 'VANILLA', mods: new Map(), blocked: this.host.description(server).endsWith(marker), rejection: null
    };
    metadata.compatible = !!extra && metadata.rejection == null;
    this.#servers.set(server, metadata);
    return this.getServerListData(server);
  }
  getServerListData(server) {
    const data = this.#servers.get(server);
    return data ? { ...data, mods: new Map(data.mods) } : null;
  }
  fixDescription(description) { return description.endsWith(marker) ? description.slice(0,-marker.length) + '§r' : description; }
  trackMissingTexture(resource) { this.#trackTexture(resource, null); }
  trackBrokenTexture(resource, reason) { this.#trackTexture(resource, String(reason ?? 'Unknown error')); }
  #trackTexture(resource, reason) {
    const name = String(resource), domain = name.includes(':') ? name.split(':',1)[0] : 'minecraft';
    const message = reason == null ? null : String(reason);
    if (!this.#textures.has(domain)) this.#textures.set(domain, new Map());
    const reasons = this.#textures.get(domain);
    if (!reasons.has(message)) reasons.set(message, new Set());
    reasons.get(message).add(name);
  }
  logMissingTextureErrors() {
    for (const [domain, groups] of this.#textures) for (const [reason, paths] of groups) {
      this.host.textureError?.({ domain, reason, paths: [...paths].sort() });
    }
    this.#textures.clear();
  }
}
module.exports = { FMLClientHandler };
