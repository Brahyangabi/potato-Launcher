'use strict';

const BUS = 'com.google.common.eventbus.EventBus';
const SUBSCRIBE = 'com.google.common.eventbus.Subscribe';
const REGISTER = '(Lcom/google/common/eventbus/EventBus;Lnet/minecraftforge/fml/common/LoadController;)Z';
const EVENT_ARGUMENT = /^\(L([^;]+);\)V$/;

// Guava lifecycle channels belong to individual containers. They are separate
// from the gameplay/event-priority bus even when both happen to have a register method.
function createLifecycleBus(jar, accepts, onError) {
  const listeners = new Map(), pending = [];
  let posting = false;
  return {
    $javaClass: BUS,
    register(target) {
      if (!target?.$jar) throw new TypeError('Lifecycle subscribers must be JAR instances');
      if (listeners.has(target)) return;
      const handlers = new Map();
      for (const model of jar.classes.chain(target.$jar)) for (const method of model.methods.values()) {
        if (method.access & 0x1040 || !method.annotations?.some(annotation => annotation.type === SUBSCRIBE)) continue;
        const match = EVENT_ARGUMENT.exec(method.desc);
        if (!match) throw new TypeError('Invalid @Subscribe method: ' + model.name + '.' + method.name + method.desc);
        const key = method.name + method.desc;
        if (!handlers.has(key)) handlers.set(key, { type: match[1].replace(/\//g, '.'), name: method.name, desc: method.desc });
      }
      listeners.set(target, [...handlers.values()]);
    },
    unregister(target) {
      if (!listeners.delete(target)) throw new Error('Lifecycle subscriber is not registered');
    },
    post(event) {
      const recipients = [];
      for (const [target, handlers] of listeners) for (const handler of handlers) {
        if (accepts(handler.type, event)) recipients.push({ target, handler });
      }
      pending.push({ event, recipients });
      if (posting) return;
      posting = true;
      try {
        while (pending.length) {
          const delivery = pending.shift();
          for (const { target, handler } of delivery.recipients) {
            try { jar.invokeJar(target.$jar, handler.name, handler.desc, [delivery.event], target); }
            catch (error) { onError(error, target, handler, delivery.event); }
          }
        }
      } finally { posting = false; pending.length = 0; }
    },
  };
}

function connectLifecycleContainer(jar, owner, receiver, container, controller, accepts, onError) {
  const channel = createLifecycleBus(jar, accepts, onError);
  if (!jar.declaresMethod(owner, 'registerBus', REGISTER)) return null;
  const enabled = jar.invokeJar(owner, 'registerBus', REGISTER, [channel, controller], receiver);
  return enabled ? { container, channel } : null;
}
module.exports = { BUS, REGISTER, createLifecycleBus, connectLifecycleContainer };
