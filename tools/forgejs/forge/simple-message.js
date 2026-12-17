'use strict';
const prefix = 'net.minecraftforge.fml.common.network.simpleimpl.';
const MESSAGE = prefix + 'IMessage';
const HANDLER = prefix + 'IMessageHandler';
const byteBuf = '(Lio/netty/buffer/ByteBuf;)V';
const descriptor = name => 'L' + name.replaceAll('.', '/') + ';';
const onMessage = '(' + descriptor(MESSAGE) + descriptor(prefix + 'MessageContext') + ')' + descriptor(MESSAGE);

function messageContracts(invoke) {
  return {
    encode(message, buffer) { invoke(message, MESSAGE, 'toBytes', byteBuf, [buffer]); },
    decode(message, buffer) { invoke(message, MESSAGE, 'fromBytes', byteBuf, [buffer]); },
    handle(handler, message, context) { return invoke(handler, HANDLER, 'onMessage', onMessage, [message, context]); },
  };
}
module.exports = { MESSAGE, HANDLER, messageContracts };
