/* Forge 1.12.x SimpleIndexedCodec: a one-byte discriminator followed by
 * the bytes the registered IMessage decodes. Inbound custom payloads are
 * supported here; the send methods still only record undelivered messages. */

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

class SimpleNetworkWrapper {
  constructor(channelName) {
    this.channelName = String(channelName || '');
    this.discriminators = new Map();      /* discriminator -> { handler, message, side } */
    this.sent = [];                       /* accepted and dropped, for tests to see */
    this.received = 0;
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

  /* ---------- sends: accepted, recorded, and nobody is listening ---------- */
  sendToServer(message) {
    this.sent.push({ to: 'server', message, delivered: false });
    return this;
  }

  sendTo(message, player) {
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
  constructor() {
    this.channels = new Map();
  }

  newSimpleChannel(name) {
    const key = String(name || '');
    if (!this.channels.has(key)) this.channels.set(key, new SimpleNetworkWrapper(key));
    return this.channels.get(key);
  }

  /** `NetworkRegistry.INSTANCE.hasChannel(name)` / `.getChannel(name)` */
  hasChannel(name) { return this.channels.has(String(name || '')); }
  getChannel(name) { return this.channels.get(String(name || '')) || null; }
}

module.exports = { SimpleNetworkWrapper, NetworkRegistry };
