/* Forge's simple network wrapper — offline, so the packets go nowhere, but the API
 * exists because a mod's `init` calls it before anything else can happen.
 *
 * This is the distinction that matters for a launcher: `registerMessage` must
 * succeed and must be recorded (a mod may ask later which discriminator belongs to
 * which handler), while `sendToServer` has nobody to send to in a single-player
 * game with no server. So the sends are accepted and dropped, and nothing pretends
 * a message was delivered.
 *
 * `NetworkRegistry.INSTANCE.newSimpleChannel(name)` is the only way in, which is
 * why the registry is a singleton here — a mod gets one channel per name, as in
 * Forge, and calling it twice returns the same channel.
 */

class SimpleNetworkWrapper {
  constructor(channelName) {
    this.channelName = String(channelName || '');
    this.discriminators = new Map();      /* discriminator -> { handler, message, side } */
    this.sent = [];                       /* accepted and dropped, for tests to see */
    this.received = 0;
  }

  /** Forge signature: (Class handler, Class message, int discriminator, Side side) */
  registerMessage(handler, message, discriminator, side) {
    const id = discriminator | 0;
    if (this.discriminators.has(id)) {
      throw new Error('network: channel ' + this.channelName + ' already has discriminator ' + id);
    }
    this.discriminators.set(id, { handler, message, side });
    return this;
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
