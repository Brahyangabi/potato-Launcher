'use strict';
const { FMLProxyPacket } = require('./embedded-network');
const { FMLNetworkException } = require('./network-support');
const serverOnly = new Set(['DISPATCHER', 'REPLY', 'PLAYER', 'ALL', 'DIMENSION', 'ALLAROUNDPOINT', 'TRACKING_POINT', 'TRACKING_ENTITY']);
class FMLOutboundHandler {
  constructor(host) { this.host = host; }
  async write(context, packet) {
    if (!(packet instanceof FMLProxyPacket)) return 0;
    if (context.dispatcher != null || context.target === 'NOWHERE') { await context.write(packet); return 1; }
    const side = context.side;
    let target = context.target;
    if (side === 'CLIENT' && target !== 'TOSERVER') target = 'TOSERVER';
    if (side !== 'CLIENT' && (side !== 'SERVER' || !serverOnly.has(target))) throw new FMLNetworkException('Packet has no valid outbound target');
    const { host } = this, value = context.targetArgs;
    let dispatchers;
    switch (target) {
      case 'TOSERVER': dispatchers = [host.clientDispatcher()]; break;
      case 'DISPATCHER':
        if (typeof value?.sendProxy !== 'function') throw new FMLNetworkException('DISPATCHER expects a dispatcher');
        dispatchers = [value]; break;
      case 'REPLY': dispatchers = [packet.getDispatcher()]; break;
      case 'PLAYER': dispatchers = [host.playerDispatcher(value)]; break;
      default:
        // Selection by dimension, radius or tracker stays with the game host.
        dispatchers = [...host.selectPlayers(target, value)].map(player => host.playerDispatcher(player));
    }
    let count = 0;
    for (const dispatcher of new Set(dispatchers)) {
      if (!dispatcher) continue;
      await dispatcher.sendProxy(packet.copy()); count++;
    }
    return count;
  }
}
module.exports = { FMLOutboundHandler };
