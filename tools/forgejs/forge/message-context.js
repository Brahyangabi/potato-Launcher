'use strict';
const OWNER = 'net.minecraftforge.fml.common.network.simpleimpl.MessageContext';

class MessageContext {
  constructor(netHandler, side) {
    const name = typeof side === 'string' ? side : side?.name;
    if (name !== 'CLIENT' && name !== 'SERVER') throw new TypeError('Invalid message receiving side');
    Object.defineProperties(this, {
      $javaClass: { value: OWNER },
      side: { value: side, enumerable: true },
      netHandler: { value: netHandler ?? null, enumerable: true },
    });
  }
  #getHandler(side) {
    if (this.netHandler == null || (this.side.name ?? this.side) !== side) return null;
    return this.netHandler;
  }
  getClientHandler() { return this.#getHandler('CLIENT'); }
  getServerHandler() { return this.#getHandler('SERVER'); }
}
module.exports = { OWNER, MessageContext };
