/* Forge 1.12.x SimpleIndexedCodec: a one-byte discriminator followed by
 * the bytes the registered IMessage reads or writes. A server-side runtime can
 * supply a targeted player transport; unsupported sends remain undelivered. */

const { EventBus } = require('../eventbus');
const CLIENT_PACKET_EVENT = 'net.minecraftforge.fml.common.network.FMLNetworkEvent$ClientCustomPacketEvent';

class FMLEventChannel extends EventBus {
  constructor(name) { super(); this.channelName = name; this.received = 0; }
  receiveClient(payload, handler, makeEvent) {
    if (!(payload instanceof Uint8Array) || payload.length > 1048576) return false;
    const buffer = new PayloadByteBuf(payload);
    const packet = { channel: () => this.channelName, payload: () => buffer };
    this.post(makeEvent(CLIENT_PACKET_EVENT, { getPacket: () => packet, getHandler: () => handler }));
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

class SimpleNetworkWrapper {
  constructor(channelName, sendToPlayer) {
    this.channelName = String(channelName || '');
    this.discriminators = new Map();      /* discriminator -> { handler, message, side } */
    this.sent = [];                       /* accepted and dropped, for tests to see */
    this.received = 0;
    this.sendToPlayer = sendToPlayer;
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
    this.sent.push({ to: 'server', message, delivered: false });
    return this;
  }

  sendTo(message, player) {
    if (this.sendToPlayer) {
      for (const [id, entry] of this.discriminators) {
        if (!entry.side || !entry.side.isClient() || !entry.message || entry.message.$class !== message.$jar) continue;
        const writer = new PayloadWriter(id);
        this.sendToPlayer(this.channelName, player, message, writer);
        return this;
      }
      throw new Error('network: no client discriminator for the outgoing message');
    }
    this.sent.push({ to: player || 'player', message, delivered: false });
    return this;
  }

  sendToAll(message) {
    this.sent.push({ to: 'all', message, delivered: false });
    return this;
  }

  sendToAllAround(message, point) {
    this.sent.push({ to: 'around', message, point, delivered: false });
    return this;
  }

  sendToDimension(message, dimension) {
    this.sent.push({ to: 'dimension' + dimension, message, delivered: false });
    return this;
  }

  sendToAllTracking(message, point) {
    this.sent.push({ to: 'tracking', message, point, delivered: false });
    return this;
  }
}

/** `NetworkRegistry.INSTANCE` */
class NetworkRegistry {
  constructor(sendToPlayer) {
    this.channels = new Map();
    this.sendToPlayer = sendToPlayer;
  }

  newSimpleChannel(name) {
    const key = String(name || '');
    if (!this.channels.has(key)) this.channels.set(key, new SimpleNetworkWrapper(key, this.sendToPlayer));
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

module.exports = { SimpleNetworkWrapper, NetworkRegistry, FMLEventChannel };
