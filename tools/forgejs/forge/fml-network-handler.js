'use strict';
const { FMLEmbeddedChannel, FMLProxyPacket } = require('./embedded-network');
class FMLNetworkHandler {
  constructor(host = {}) { this.host = host; this.checks = new Map(); this.channels = null; }
  registerCompatibilityCheck(mod, check) {
    if (typeof check !== 'function') throw new TypeError('Expected a compatibility check');
    this.checks.set(mod, check);
  }
  checkModList(listData, side) {
    const failures = [];
    for (const [mod, check] of this.checks) {
      const rejection = check(new Map(listData), side);
      if (rejection != null) failures.push([mod.getName(), String(rejection)]);
    }
    if (!failures.length) return null;
    failures.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return 'Server Mod rejections:\n' + failures.map(([mod, error]) => `${mod}: ${error}`).join('\n');
  }
  enhanceStatusQuery(status, mods = this.host.activeMods()) {
    status.modinfo = { type: 'FML', modList: [...mods].map(mod => ({ modid: mod.getModId(), version: mod.getVersion() })) };
    return status;
  }
  registerChannel(container, side) {
    if (this.channels) throw new Error('FML channel already registered');
    const channels = new Map();
    for (const source of ['CLIENT', 'SERVER']) {
      const handlers = [['runtime', this.host.runtimeCodec(source)], ['handshake', this.host.handshakeCompletion(source)]];
      if (side === 'CLIENT' && source === 'CLIENT') handlers.splice(1, 0, ['spawn', this.host.entitySpawn], ['gui', this.host.openGui]);
      channels.set(source, new FMLEmbeddedChannel('FML', source, handlers.filter(([, handler]) => handler), this.host.send, container));
    }
    this.channels = channels;
    return channels;
  }
  forwardHandshake(message, dispatcher, side) {
    const channel = this.channels?.get(side);
    if (!channel) throw new Error('FML channel is not registered for this side');
    const inbound = new FMLProxyPacket(new Uint8Array(), 'FML');
    inbound.setDispatcher(dispatcher);
    return [channel.generatePacketFrom(message, { inbound })];
  }
}
module.exports = { FMLNetworkHandler };
