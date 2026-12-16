'use strict';
const { JavaThrowable } = require('./java-lang');

const TYPES = {
  'Ljava/lang/String;': ['String', 'java.lang.String'],
  'Lnet/minecraft/nbt/NBTTagCompound;': ['NBT', 'net.minecraft.nbt.NBTTagCompound'],
  'Lnet/minecraft/item/ItemStack;': ['ItemStack', 'net.minecraft.item.ItemStack'],
  'Lnet/minecraft/util/ResourceLocation;': ['ResourceLocation', 'net.minecraft.util.ResourceLocation']
};

function createRuntimeMailbox(findMod, immutableList) {
  const inboxes = new Map();
  return {
    send(source, target, key, value, descriptor) {
      const sender = findMod(source), recipient = findMod(target);
      if (!sender || !recipient) return;
      if (key == null || value == null) throw new JavaThrowable('java.lang.NullPointerException');
      const [type, cls] = TYPES[descriptor];
      const message = { key, getSender: () => sender.getModId(), toString: () => sender.getModId(),
        getMessageType: () => ({ $class: cls }), isFunctionMessage: () => false };
      for (const [name] of Object.values(TYPES)) {
        message['is' + name + 'Message'] = () => type === name;
        message['get' + name + 'Value'] = () => {
          if (type !== name) throw new JavaThrowable('java.lang.ClassCastException');
          return value;
        };
      }
      const id = recipient.getModId();
      if (!inboxes.has(id)) inboxes.set(id, []);
      inboxes.get(id).push(Object.freeze(message));
    },
    fetch(source) {
      const id = findMod(source)?.getModId();
      const messages = inboxes.get(id) || [];
      inboxes.delete(id);
      return immutableList(messages);
    }
  };
}

module.exports = { TYPES, createRuntimeMailbox };
