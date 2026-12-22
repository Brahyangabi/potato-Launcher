/* Forge 1.12.x SimpleIndexedCodec: a one-byte discriminator followed by
 * the bytes the registered IMessage reads or writes. A server-side runtime can
 * supply a targeted player transport; unsupported sends remain undelivered. */

const { EventBus } = require('../eventbus');
const { NetworkEventFiringHandler } = require('./network-support');
const PACKET_EVENT = 'net.minecraftforge.fml.common.network.FMLNetworkEvent$';

class FMLEventChannel extends EventBus {
  constructor(name) { super(); this.channelName = name; this.received = 0; this.eventHandler = new NetworkEventFiringHandler(this); }
  fireRead(packet, { handler, makeEvent, side }) {
    return this.post(makeEvent(PACKET_EVENT + (side === 'SERVER' ? 'Server' : 'Client') + 'CustomPacketEvent', {
      getPacket: () => packet, getHandler: () => handler
    }));
  }
  fireUserEvent(event) { return this.post(event); }
  receiveClient(payload, handler, makeEvent) {
    return this.receivePacket(payload, handler, makeEvent, 'CLIENT');
  }
  receivePacket(payload, handler, makeEvent, side) {
    if (!(payload instanceof Uint8Array) || payload.length > 1048576) return false;
    const buffer = new PayloadByteBuf(payload);
    const packet = { channel: () => this.channelName, payload: () => buffer };
    this.eventHandler.channelRead0({ handler, makeEvent, side }, packet);
    this.received++;
    return true;
  }
}

class PayloadByteBuf {
  constructor(bytes) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.offset = 0;
  }
  readableBytes() { return this.view.byteLength - this.offset; }
  readerIndex() { return this.offset; }
  read(method, size) {
    if (this.readableBytes() < size) throw new RangeError('network: truncated message');
    const value = this.view[method](this.offset, false);
    this.offset += size;
    return value;
  }
  readByte() { return this.read('getInt8', 1); }
  readUnsignedByte() { return this.read('getUint8', 1); }
  readBoolean() { return this.readByte() !== 0; }
  readShort() { return this.read('getInt16', 2); }
  readInt() { return this.read('getInt32', 4); }
  readFloat() { return this.read('getFloat32', 4); }
  readDouble() { return this.read('getFloat64', 8); }
}

class PayloadWriter {
  constructor(id) {
    this.bytes = new Uint8Array(32);
    this.offset = 0;
    this.writeByte(id);
  }
  write(method, size, value) {
    const end = this.offset + size;
    if (end > 1048576) throw new RangeError('network: message exceeds native custom payload limit');
    if (end > this.bytes.length) {
      const larger = new Uint8Array(Math.max(end, this.bytes.length * 2));
      larger.set(this.bytes);
      this.bytes = larger;
    }
    new DataView(this.bytes.buffer)[method](this.offset, value, false);
    this.offset = end;
    return this;
  }
  writeByte(value) { return this.write('setInt8', 1, value); }
  writeBoolean(value) { return this.writeByte(value ? 1 : 0); }
  writeShort(value) { return this.write('setInt16', 2, value); }
  writeInt(value) { return this.write('setInt32', 4, value); }
  writeFloat(value) { return this.write('setFloat32', 4, value); }
  writeDouble(value) { return this.write('setFloat64', 8, value); }
  finish() { return this.bytes.slice(0, this.offset); }
}

class TargetPoint {
  constructor(dimension, x, y, z, range) {
    Object.assign(this, { dimension, x, y, z, range });
  }
}

class SimpleNetworkWrapper {
  constructor(channelName, sendToPlayer, sendToServer, broadcast) {
    this.channelName = String(channelName || '');
    this.discriminators = new Map();      /* discriminator -> { handler, message, side } */
    this.sent = [];                       /* accepted and dropped, for tests to see */
    this.received = 0;
    this.sendToPlayer = sendToPlayer;
    this.serverTransport = sendToServer;
    this.broadcast = broadcast;
  }

  /** Forge signature: (Class handler, Class message, int discriminator, Side side) */
  registerMessage(handler, message, discriminator, side) {
    const id = (discriminator << 24) >> 24; // Forge stores the discriminator as a signed byte.
    if (this.discriminators.has(id)) {
      throw new Error('network: channel ' + this.channelName + ' already has discriminator ' + id);
    }
    this.discriminators.set(id, { handler, message, side });
    return this;
  }

  receive(payload, side, dispatch) {
    if (!(payload instanceof Uint8Array) || payload.length < 1 || payload.length > 1048576) return false;
    const id = (payload[0] << 24) >> 24;
    const registration = this.discriminators.get(id);
    if (!registration || registration.side !== side) return false;
    dispatch(registration, new PayloadByteBuf(payload.subarray(1)));
    this.received++;
    return true;
  }

  /* ---------- targeted delivery; unsupported routes are recorded ---------- */
  sendToServer(message) {
    if (this.serverTransport) {
      for (const [id, entry] of this.discriminators) {
        if (!entry.side?.isServer() || !entry.message || entry.message.$class !== message?.$jar) continue;
        this.serverTransport(this.channelName, message, new PayloadWriter(id));
        return this;
      }
      throw new Error('network: no server discriminator for the outgoing message');
    }
    this.sent.push({ to: 'server', message, delivered: false });
    return this;
  }

  sendTo(message, player) {
    if (this.sendToPlayer) {
      this.sendToPlayer(this.channelName, player, message, this.clientWriter(message));
      return this;
    }
    this.sent.push({ to: player || 'player', message, delivered: false });
    return this;
  }

  clientWriter(message) {
    for (const [id, entry] of this.discriminators) {
      if (entry.side?.isClient() && entry.message?.$class === message?.$jar && message?.$jar) return new PayloadWriter(id);
    }
    throw new Error('network: no client discriminator for the outgoing message');
  }

  sendToAll(message) {
    if (this.broadcast) this.broadcast(this.channelName, 'all', null, message, this.clientWriter(message));
    else this.sent.push({ to: 'all', message, delivered: false });
    return this;
  }

  sendToAllAround(message, point) {
    if (this.broadcast) this.broadcast(this.channelName, 'around', point, message, this.clientWriter(message));
    else this.sent.push({ to: 'around', message, point, delivered: false });
    return this;
  }

  sendToDimension(message, dimension) {
    if (this.broadcast) this.broadcast(this.channelName, 'dimension', dimension, message, this.clientWriter(message));
    else this.sent.push({ to: 'dimension' + dimension, message, delivered: false });
    return this;
  }

  sendToAllTracking(message, point) {
    if (this.broadcast) this.broadcast(this.channelName, 'tracking', point, message, this.clientWriter(message));
    else this.sent.push({ to: 'tracking', message, point, delivered: false });
    return this;
  }
}

/** `NetworkRegistry.INSTANCE` */
class NetworkRegistry {
  constructor(sendToPlayer, sendToServer, broadcast, resolveContainer) {
    this.channels = new Map();
    this.sendToPlayer = sendToPlayer;
    this.sendToServer = sendToServer;
    this.broadcast = broadcast;
    /* mod object (or container) -> ModContainer, supplied by the runtime that
     * owns the loader's container maps. Forge resolves through
     * FMLCommonHandler.findContainerFor the same way. */
    this.resolveContainer = resolveContainer || (mod => typeof mod === 'string' ? mod : null);
    this.serverGuiHandlers = new Map();
    this.clientGuiHandlers = new Map();
  }

  containerFor(mod) {
    if (mod && typeof mod.modid === 'string') return mod;
    return this.resolveContainer(mod);
  }

  /** Forge: NetworkRegistry.INSTANCE.registerGuiHandler(Object mod, IGuiHandler handler).
   * Forge stores the handler in both maps at once, keyed by the mod's container;
   * a mod that registers with no container behind it hits Forge's own
   * construction-phase rejection. */
  registerGuiHandler(mod, handler) {
    const mc = this.containerFor(mod);
    if (!mc) {
      throw new Error('Invalid attempt to create a GUI during mod construction. Use an EventHandler instead');
    }
    this.serverGuiHandlers.set(mc.modid, handler);
    this.clientGuiHandlers.set(mc.modid, handler);
  }

  /** Forge getRemoteGuiContainer: the server element for a registered handler,
   * null when the mod registered none (Forge's null-handler path). */
  getRemoteGuiContainer(mc, player, modGuiId, world, x, y, z) {
    const id = typeof mc === 'string' ? mc : mc && mc.modid;
    const handler = id == null ? null : this.serverGuiHandlers.get(id);
    if (!handler) return null;
    return handler.getServerGuiElement(modGuiId, player, world, x, y, z) ?? null;
  }

  /** Forge getLocalGuiContainer: the client element (the GuiScreen or the
   * client Container the screen wraps). */
  getLocalGuiContainer(mc, player, modGuiId, world, x, y, z) {
    const id = typeof mc === 'string' ? mc : mc && mc.modid;
    const handler = id == null ? null : this.clientGuiHandlers.get(id);
    if (!handler) return null;
    return handler.getClientGuiElement(modGuiId, player, world, x, y, z) ?? null;
  }

  newSimpleChannel(name) {
    const key = String(name || '');
    if (!this.channels.has(key)) this.channels.set(key, new SimpleNetworkWrapper(key, this.sendToPlayer, this.sendToServer, this.broadcast));
    const channel = this.channels.get(key);
    if (!(channel instanceof SimpleNetworkWrapper)) throw new Error('network: incompatible channel already registered');
    return channel;
  }

  newEventDrivenChannel(name) {
    const key = String(name || '');
    if (!this.channels.has(key)) this.channels.set(key, new FMLEventChannel(key));
    const channel = this.channels.get(key);
    if (!(channel instanceof FMLEventChannel)) throw new Error('network: incompatible channel already registered');
    return channel;
  }

  /** `NetworkRegistry.INSTANCE.hasChannel(name)` / `.getChannel(name)` */
  hasChannel(name) { return this.channels.has(String(name || '')); }
  getChannel(name) { return this.channels.get(String(name || '')) || null; }
}

module.exports = { SimpleNetworkWrapper, NetworkRegistry, FMLEventChannel, TargetPoint };
