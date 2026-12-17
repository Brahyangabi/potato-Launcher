#!/usr/bin/env node
/* EventBus semantics, checked against Forge's source rather than against what
 * felt reasonable: priority order, stable order inside a priority, parent lists,
 * cancellation reaching only `receiveCanceled` handlers, and the phase markers. */
const assert = require('assert');
const { EventBus, Event, EventPriority, SubscribeEvent, listenerListFor } = require('../eventbus');

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ok   ' + name);
  } catch (e) {
    fail++;
    console.log('  FAIL ' + name + ' — ' + (e && e.message));
  }
}

function handler(eventType, priority, opts, fn) {
  const obj = { fn };
  SubscribeEvent(obj, 'fn', eventType, Object.assign({ priority }, opts || {}));
  return obj;
}

class Base extends Event {}
class Sub extends Base {}
class Cancelable extends Event {
  isCancelable() { return true; }
}

check('priorities run HIGHEST -> LOWEST', () => {
  const bus = new EventBus();
  const order = [];
  [['HIGHEST', 0], ['LOW', 1], ['NORMAL', 2], ['LOWEST', 3], ['HIGH', 4]].forEach(([name, n]) => {
    bus.register(handler(Base, EventPriority[name], {}, () => order.push(n)));
  });
  bus.post(new Base());
  assert.deepStrictEqual(order, [0, 4, 2, 1, 3]);
});

check('handlers in the same priority keep registration order', () => {
  const bus = new EventBus();
  const order = [];
  for (let i = 0; i < 4; i++) bus.register(handler(Base, EventPriority.NORMAL, {}, () => order.push(i)));
  bus.post(new Base());
  assert.deepStrictEqual(order, [0, 1, 2, 3]);
});

check('a handler on the superclass receives subclass events (parent list)', () => {
  const bus = new EventBus();
  const seen = [];
  bus.register(handler(Base, EventPriority.NORMAL, {}, e => seen.push('base:' + e.constructor.name)));
  bus.register(handler(Sub, EventPriority.NORMAL, {}, () => seen.push('sub')));
  bus.post(new Sub());
  /* Forge's getListeners(priority) is own + parent, so the subclass's own
   * handler runs before the superclass's */
  assert.deepStrictEqual(seen, ['sub', 'base:Sub']);
});

check('cancel stops later handlers, except receiveCanceled ones', () => {
  const bus = new EventBus();
  const seen = [];
  bus.register(handler(Cancelable, EventPriority.HIGH, {}, e => { seen.push('cancel'); e.setCanceled(true); }));
  bus.register(handler(Cancelable, EventPriority.NORMAL, {}, () => seen.push('normal-should-not-run')));
  bus.register(handler(Cancelable, EventPriority.LOW, { receiveCanceled: true }, () => seen.push('receiveCanceled-ran')));
  bus.register(handler(Cancelable, EventPriority.LOW, {}, () => seen.push('low-should-not-run')));
  const cancelled = bus.post(new Cancelable());
  assert.strictEqual(cancelled, true);
  assert.deepStrictEqual(seen, ['cancel', 'receiveCanceled-ran']);
});

check('high priority cannot cancel a non-cancelable event', () => {
  const bus = new EventBus();
  bus.register(handler(Base, EventPriority.NORMAL, {}, e => {
    assert.throws(() => e.setCanceled(true), /non-cancelable/);
  }));
  assert.strictEqual(bus.post(new Base()), false);
});

check('a suspending listener stops dispatch without invoking later listeners', () => {
  const bus = new EventBus();
  const seen = [];
  bus.shouldYield = () => seen.includes('yield');
  bus.register(handler(Base, EventPriority.HIGH, {}, () => seen.push('yield')));
  bus.register(handler(Base, EventPriority.LOW, {}, () => seen.push('must-wait')));
  bus.post(new Base());
  assert.deepStrictEqual(seen, ['yield']);
});

check('post returns false when a cancelable event is not cancelled', () => {
  const bus = new EventBus();
  bus.register(handler(Cancelable, EventPriority.NORMAL, {}, () => {}));
  assert.strictEqual(bus.post(new Cancelable()), false);
});

check('phase markers are set by the priority entries in the cache', () => {
  const bus = new EventBus();
  const phases = [];
  bus.register(handler(Base, EventPriority.HIGH, {}, e => phases.push(String(e.getPhase()))));
  bus.register(handler(Base, EventPriority.LOW, {}, e => phases.push(String(e.getPhase()))));
  bus.post(new Base());
  assert.deepStrictEqual(phases, ['HIGH', 'LOW']);
  const cached = listenerListFor(Base).getListeners(bus.busID);
  assert.ok(cached.some(x => x instanceof EventPriority), 'cache must contain priority markers');
});

check('unregister removes the handler from every list', () => {
  const bus = new EventBus();
  let hits = 0;
  const h = handler(Base, EventPriority.NORMAL, {}, () => { hits++; });
  bus.register(h);
  bus.post(new Base());
  bus.unregister(h);
  bus.post(new Base());
  assert.strictEqual(hits, 1);
});

check('registering the same object twice is a no-op', () => {
  const bus = new EventBus();
  let hits = 0;
  const h = handler(Base, EventPriority.NORMAL, {}, () => { hits++; });
  bus.register(h);
  bus.register(h);
  bus.post(new Base());
  assert.strictEqual(hits, 1);
});

check('a shut down bus does not post', () => {
  const bus = new EventBus();
  let hits = 0;
  bus.register(handler(Base, EventPriority.NORMAL, {}, () => { hits++; }));
  bus.shutdownBus();
  assert.strictEqual(bus.post(new Base()), false);
  assert.strictEqual(hits, 0);
});

check('@Mod.EventBusSubscriber style static registration', () => {
  const bus = new EventBus();
  const seen = [];
  class Handlers {}
  Handlers.EventBusSubscriber = { modid: 'demo' };
  Handlers.onPost = function (e) { seen.push('static'); };
  SubscribeEvent(Handlers, 'onPost', Base, { priority: EventPriority.NORMAL });
  /* an instance method of the same class must not be picked up by a static
   * registration — that is Java's Modifier.isStatic split */
  Handlers.prototype.instanceOnly = function (e) { seen.push('should-not-run'); };
  SubscribeEvent(Handlers.prototype, 'instanceOnly', Base, { priority: EventPriority.NORMAL });
  bus.register(Handlers);
  bus.post(new Base());
  assert.deepStrictEqual(seen, ['static']);
});

check('a throwing handler names the event and rethrows', () => {
  const bus = new EventBus();
  bus.register(handler(Base, EventPriority.NORMAL, {}, () => { throw new Error('boom'); }));
  assert.throws(() => bus.post(new Base()), /boom/);
});

check('from inside a client frame a throwing handler is absorbed, not rethrown', () => {
  const bus = new EventBus();
  let errors = 0;
  const realError = console.error;
  console.error = () => { errors += 1; };
  let ok = null;
  try {
    bus.register(handler(Base, EventPriority.NORMAL, {}, () => { throw new Error('boom'); }));
    ok = bus.postFromClient(new Base());
  } finally {
    console.error = realError;
  }
  assert.strictEqual(ok, false);
  assert.strictEqual(errors, 1);
  assert.strictEqual(bus.failures.Base, 1);
  assert.ok(/boom/.test(bus.lastFailure.error.message));
});

check('the bus itself still rethrows for a direct call', () => {
  /* Forge's documented behaviour is log-and-rethrow; the client boundary is where
   * that stops, not this method, so a caller that can afford it still sees it */
  const bus = new EventBus();
  const realError = console.error;
  console.error = () => {};
  try {
    bus.register(handler(Base, EventPriority.NORMAL, {}, () => { throw new Error('boom'); }));
    assert.throws(() => bus.post(new Base()), /boom/);
  } finally {
    console.error = realError;
  }
});

check('every frame that throws is counted, not just the first', () => {
  const bus = new EventBus();
  const seen = [];
  const realError = console.error;
  console.error = () => {};
  try {
    bus.register(handler(Base, EventPriority.NORMAL, {}, () => { throw new Error('boom'); }));
    bus.register(handler(Base, EventPriority.NORMAL, {}, () => { seen.push('ran'); }));
    bus.postFromClient(new Base());
    bus.postFromClient(new Base());
  } finally { console.error = realError; }
  /* the throw stops the list, exactly as Forge's does — the difference is that the
   * frame after it still happens */
  assert.strictEqual(seen.length, 0);
  assert.strictEqual(bus.failures.Base, 2);
});

check('SubscribeEvent rejects a type that is not an Event', () => {
  assert.throws(() => SubscribeEvent({ fn() {} }, 'fn', class NotAnEvent {}, {}), /must extend Event/);
});

console.log('\neventbus: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
