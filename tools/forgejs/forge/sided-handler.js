'use strict';
const { ClientCustomPacketEvent, ServerCustomPacketEvent, CustomPacketRegistrationEvent } = require('./embedded-network');
const NET = 'net.minecraft.network.play.INetHandlerPlay';

// Hosts provide a physical side delegate and world threads. Both packet and
// lifecycle calls remain bound to this runtime; no global side switch.
class SidedHandler {
  constructor(side, host, sideToken = side) {
    if (side !== 'CLIENT' && side !== 'SERVER') throw new TypeError('Invalid physical side');
    this.side = side; this.host = host; this.sideToken = sideToken;
    this.$javaClass = 'net.minecraftforge.fml.common.IFMLSidedHandler';
  }
  getSide() { return this.sideToken; }
  server() { return this.host.server?.() ?? null; }
  getWorldThread(handler) {
    const thread = this.host.worldThread?.(handler);
    if (thread) return thread;
    if (this.side === 'SERVER' && this.server()) return this.server();
    if (this.side === 'CLIENT' && this.host.clientThread) return this.host.clientThread();
    throw new Error('No hosted world thread for network handler');
  }
  getClientToServerNetworkManager() {
    if (this.side !== 'CLIENT') throw new Error('No client connection on the dedicated server');
    return this.host.clientConnection?.() ?? null;
  }
  getClientPlayHandler() { return this.getClientToServerNetworkManagerIfClient()?.getNetHandler() ?? null; }
  getClientToServerNetworkManagerIfClient() { return this.side === 'CLIENT' ? this.getClientToServerNetworkManager() : null; }
  fireNetRegistrationEvent(bus, manager, channels, operation, side) {
    const type = NET + (this.side === 'CLIENT' && (side?.name ?? side) === 'CLIENT' ? 'Client' : 'Server');
    const event = new CustomPacketRegistrationEvent(manager, channels, operation, side, type);
    bus.post(event);
    return event;
  }
  dispatchCustomPacket(bus, manager, packet) {
    const Ctor = this.side === 'CLIENT' ? ClientCustomPacketEvent : ServerCustomPacketEvent;
    const event = new Ctor(manager, packet);
    bus.post(event);
    return event.getReply();
  }
  getCurrentLanguage() { return this.side === 'CLIENT' ? this.host.language?.() ?? 'en_US' : 'en_US'; }
  showGuiScreen(screen) { if (this.side === 'CLIENT') return this.host.showGuiScreen?.(screen); }
  reloadRenderers() { if (this.side === 'CLIENT') return this.host.reloadRenderers?.(); }
  resetClientRecipeBook() { if (this.side === 'CLIENT') return this.host.resetClientRecipeBook?.(); }
  reloadSearchTrees() { if (this.side === 'CLIENT') return this.host.reloadSearchTrees?.(); }
  reloadCreativeSettings() { if (this.side === 'CLIENT') return this.host.reloadCreativeSettings?.(); }
  getDataFixer() { return this.host.dataFixer?.() ?? this.server()?.getDataFixer?.() ?? null; }
  shouldAllowPlayerLogins() { return this.host.serverHandler?.shouldAllowPlayerLogins() ?? false; }
  allowLogins() { return this.host.serverHandler?.allowLogins(); }
}
module.exports = { SidedHandler };
