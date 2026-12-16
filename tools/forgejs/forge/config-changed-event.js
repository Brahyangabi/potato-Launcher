'use strict';
const { Event, RESULT } = require('../eventbus');
const type = 'net.minecraftforge.fml.client.event.ConfigChangedEvent';
class ConfigChangedEvent extends Event {
  constructor(modId, configId, worldRunning, requiresMcRestart) {
    super();
    Object.assign(this, { modId, configId, worldRunning: !!worldRunning, requiresMcRestart: !!requiresMcRestart });
  }
  getModID() { return this.modId; }
  getConfigID() { return this.configId; }
  isWorldRunning() { return this.worldRunning; }
  isRequiresMcRestart() { return this.requiresMcRestart; }
}
class OnConfigChangedEvent extends ConfigChangedEvent {}
class PostConfigChangedEvent extends ConfigChangedEvent {}
for (const [cls, name] of [[ConfigChangedEvent, type], [OnConfigChangedEvent, type+'$OnConfigChangedEvent'], [PostConfigChangedEvent, type+'$PostConfigChangedEvent']]) {
  Object.defineProperty(cls.prototype, '$javaClass', { value: name });
}
function fireConfigChanged(host, ...args) {
  const before = new OnConfigChangedEvent(...args);
  host.configEventBus?.post(before);
  if (host.onConfigChanging?.(before) === false || before.getResult() === RESULT.DENY) return false;
  const after = new PostConfigChangedEvent(...args);
  host.configEventBus?.post(after);
  host.onConfigChanged?.(after);
  return true;
}
module.exports = { ConfigChangedEvent, OnConfigChangedEvent, PostConfigChangedEvent, fireConfigChanged };
