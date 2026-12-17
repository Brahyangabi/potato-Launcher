/* `net.minecraftforge.fml.common.eventhandler`, ported from 1.12.x.
 *
 * The semantics that matter, and where they come from in Forge's own source:
 *
 *  - `ListenerList` is per event class, cached per bus, and chained to the
 *    superclass's list (in Forge this is set up by EventSubclassTransformer,
 *    which gives every event class its own static listener list). A handler on
 *    `Event` therefore also receives every subclass's events.
 *  - The cache is not just listeners: before each non-empty priority group,
 *    `buildCache` inserts the `EventPriority` enum itself, whose `invoke` sets
 *    `event.phase`. So `getPhase()` is only correct because the markers run.
 *  - Cancellation is decided per listener, inside the generated handler
 *    (ASMEventHandler.invoke), not in `post`:
 *        if (!event.isCancelable() || !event.isCanceled() || receiveCanceled)
 *    which is why a cancelled event still reaches `receiveCanceled = true`
 *    handlers, and why priority markers keep running after cancellation.
 *  - `post` returns `event.isCancelable() && event.isCanceled()`.
 *  - `setCanceled` on a non-cancelable event throws UnsupportedOperationException.
 *
 * JS has no annotations and no parameter reflection, so the annotation becomes
 * data attached to the handler function (`SubscribeEvent(...)` below) and the
 * event type is declared with it, since it cannot be read off a signature.
 * Everything after registration is the same algorithm as the Java.
 */

const { contextAware, invokeWithOwner } = require('./forge/event-contracts');

class EventPriority {
  constructor(ordinal, name) {
    this.ordinal = ordinal;
    this.name = name;
  }
  invoke(event) {
    event.$phase = this;
  }
  toString() {
    return this.name;
  }
}

const PRIORITY_NAMES = ['HIGHEST', 'HIGH', 'NORMAL', 'LOW', 'LOWEST'];
EventPriority.values = PRIORITY_NAMES.map((n, i) => new EventPriority(i, n));
PRIORITY_NAMES.forEach(n => { EventPriority[n] = EventPriority.values[PRIORITY_NAMES.indexOf(n)]; });

const RESULT = { DENY: 'DENY', DEFAULT: 'DEFAULT', ALLOW: 'ALLOW' };

/* ---------- listener storage ---------- */

const ALL_LISTS = [];

class ListenerListInst {
  constructor(parent) {
    this.parent = parent || null;
    this.rebuild = true;
    this.listeners = [];
    this.priorities = PRIORITY_NAMES.map(() => []);
    this.children = [];
    if (this.parent) this.parent.children.push(this);
  }
  getListenersFor(priority) {
    const own = this.priorities[priority.ordinal];
    if (!this.parent) return own.slice();
    return own.concat(this.parent.getListenersFor(priority));
  }
  /* Forge's buildCache, including the priority markers. */
  buildCache() {
    if (this.parent && this.parent.rebuild) this.parent.buildCache();
    const ret = [];
    for (const p of EventPriority.values) {
      const list = this.getListenersFor(p);
      if (list.length) {
        ret.push(p);            /* the marker; invoke() sets event.phase */
        ret.push(...list);
      }
    }
    this.listeners = ret;
    this.rebuild = false;
  }
  getListeners() {
    if (this.rebuild) this.buildCache();
    return this.listeners;
  }
  forceRebuild() {
    this.rebuild = true;
    this.children.forEach(c => c.forceRebuild());
  }
  register(priority, listener) {
    this.priorities[priority.ordinal].push(listener);
    this.forceRebuild();
  }
  unregister(listener) {
    let removed = false;
    for (const list of this.priorities) {
      const at = list.indexOf(listener);
      if (at >= 0) { list.splice(at, 1); removed = true; }
    }
    if (removed) this.forceRebuild();
    return removed;
  }
  dispose() {
    this.priorities.forEach(l => l.length = 0);
    this.priorities = [];
    this.parent = null;
    this.listeners = [];
    this.children.length = 0;
    this.rebuild = true;
  }
}

class ListenerList {
  constructor(parent = null) {
    this.parent = parent;
    this.lists = [];
    if (parent) parent.instChildren.push(this);
    this.instChildren = [];
    ALL_LISTS.push(this);
  }
  getInstance(id) {
    let inst = this.lists[id];
    if (!inst) {
      inst = new ListenerListInst(this.parent ? this.parent.getInstance(id) : null);
      this.lists[id] = inst;
    }
    return inst;
  }
  register(id, priority, listener) {
    this.getInstance(id).register(priority, listener);
  }
  unregister(id, listener) {
    return this.getInstance(id).unregister(listener);
  }
  getListeners(id) {
    return this.getInstance(id).getListeners();
  }
}

/* the per-class lists; a subclass's list points at its superclass's */
const listByClass = new WeakMap();

function listenerListFor(cls) {
  if (!cls || cls === Event) return Event.$listenerListRoot;
  let list = listByClass.get(cls);
  if (list) return list;
  const sup = Object.getPrototypeOf(cls);
  const parentList = (sup && sup !== Function.prototype && sup.prototype instanceof Event)
    ? listenerListFor(sup)
    : Event.$listenerListRoot;
  list = new ListenerList(parentList);
  listByClass.set(cls, list);
  return list;
}

/* ---------- Event ---------- */

class Event {
  constructor() {
    this.$canceled = false;
    this.$result = RESULT.DEFAULT;
    this.$phase = null;
    this.setup();
  }
  setup() {}
  isCancelable() { return false; }
  isCanceled() { return this.$canceled; }
  setCanceled(cancel) {
    if (!this.isCancelable()) {
      throw new Error('Attempted to call Event#setCanceled() on a non-cancelable event of type: '
        + (this.constructor.name || 'anonymous'));
    }
    this.$canceled = !!cancel;
  }
  hasResult() { return false; }
  getResult() { return this.$result; }
  setResult(value) { this.$result = value; }
  getPhase() { return this.$phase; }
  /* The real client gets one of these per class from EventSubclassTransformer. */
  getListenerList() { return listenerListFor(this.constructor); }
}
Event.$listenerListRoot = new ListenerList();

/* ---------- the annotation, as data ---------- */

/**
 * The JS stand-in for `@SubscribeEvent`. The event type is required because a
 * JS function has no parameter types to read it from.
 *
 *   SubscribeEvent(HUDOverlay.prototype, 'onPreRender',
 *                  RenderGameOverlayEvent.Pre, { priority: EventPriority.LOW });
 */
function SubscribeEvent(target, method, eventType, opts = {}) {
  const fn = typeof target === 'string' ? method : target[method];
  if (typeof fn !== 'function') {
    throw new TypeError('SubscribeEvent: ' + String(method) + ' is not a function');
  }
  if (typeof eventType !== 'function' || !(eventType === Event || eventType.prototype instanceof Event)) {
    throw new TypeError('SubscribeEvent: event type must extend Event');
  }
  fn.$subscribeEvent = {
    eventType,
    priority: opts.priority || EventPriority.NORMAL,
    receiveCanceled: !!opts.receiveCanceled
  };
  return fn;
}

/* every function reachable from an object (own, prototype chain), like
 * Class#getMethods(); statics for a "class" registration */
function handlersOf(obj) {
  const out = [];
  const seen = new Set();
  let cur = obj;
  while (cur && cur !== Object.prototype && cur !== Function.prototype) {
    for (const key of Object.getOwnPropertyNames(cur)) {
      if (key === 'constructor' || seen.has(key)) continue;
      seen.add(key);
      const desc = Object.getOwnPropertyDescriptor(cur, key);
      if (!desc || typeof desc.value !== 'function') continue;
      if (desc.value.$subscribeEvent) out.push({ name: key, fn: desc.value });
    }
    cur = Object.getPrototypeOf(cur);
  }
  return out;
}

/* ---------- EventBus ---------- */

let maxID = 0;

class EventBus {
  constructor(exceptionHandler) {
    this.busID = maxID++;
    this.listeners = new Map();          /* target -> [listener] */
    /* events whose handlers threw, by event name — the client boundary absorbs
     * them, so this is how a report can still say it happened */
    this.failures = Object.create(null);
    this.lastFailure = null;
    this.listenerOwners = new Map();     /* target -> mod container */
    this.exceptionHandler = exceptionHandler || this;
    this.shutdown = false;
  }

  /* Loader.instance().activeModContainer() : resolved lazily so this module
   * does not depend on the loader existing. */
  activeModContainer() {
    const loader = require('./loader-context');
    return loader && loader.active ? loader.active() : null;
  }

  register(target) {
    if (this.listeners.has(target)) return;
    const owner = this.activeModContainer();
    this.listenerOwners.set(target, owner);

    /* `@Mod.EventBusSubscriber` on a class means register its statics */
    const isStatic = typeof target === 'function';
    const events = isStatic
      ? (target.EventBusSubscriber || null)
      : (target.constructor && target.constructor.EventBusSubscriber) || null;
    if (events && events.disabled) return;

    /* Class#getMethods(), statics for a class and instance methods otherwise */
    for (const m of handlersOf(target)) {
      this.registerOne(m.fn.$subscribeEvent.eventType, target, m.fn, m.fn.$subscribeEvent, owner);
    }
  }

  registerOne(eventType, target, fn, info, owner) {
    const invoke = event => {
      if (!event.isCancelable() || !event.isCanceled() || info.receiveCanceled) fn.call(target, event);
    };
    const asm = {
      priority: info.priority,
      receiveCanceled: info.receiveCanceled,
      event: eventType,
      invoke: eventType[contextAware] ? event => invokeWithOwner(event, owner, () => invoke(event)) : invoke,
    };
    /* event.getListenerList().register(busID, priority, listener) — the list is
     * per event class, so the event type is what matters here */
    listenerListFor(eventType).register(this.busID, info.priority, asm);
    if (!this.listeners.has(target)) this.listeners.set(target, []);
    this.listeners.get(target).push(asm);
  }

  unregister(target) {
    const list = this.listeners.get(target);
    if (!list) return;
    this.listeners.delete(target);
    for (const listener of list) {
      for (const each of ALL_LISTS) each.unregister(this.busID, listener);
    }
  }

  post(event) {
    if (this.shutdown) return false;
    const listeners = event.getListenerList().getListeners(this.busID);
    let index = 0;
    try {
      for (; index < listeners.length; index++) {
        listeners[index].invoke(event);
        // A TeaVM-native call made by an interpreted listener may yield. The
        // remaining listeners belong to the now-suspended frame and must wait too.
        if (typeof this.shouldYield === 'function' && this.shouldYield()) break;
      }
    } catch (throwable) {
      this.exceptionHandler.handleException(this, event, listeners, index, throwable);
      throw throwable;
    }
    return event.isCancelable() && event.isCanceled();
  }

  /**
   * Post an event from *inside a client frame*: no exception leaves this call.
   *
   * Forge's bus logs and rethrows, and in the real game that is survivable — the
   * exception unwinds into Forge's own wrapper around the client's render loop, and
   * the loop is entered again next frame. Here the loop is the client's own TeaVM
   * frame: a JavaScript exception crossing it leaves the frame's state machine
   * unfinished, and the client stops drawing. That is a freeze, not a stack trace.
   *
   * So the boundary is here: the mod's exception is logged with the mod's name (as
   * Forge does), counted per event, and dropped. The frame carries on without that
   * handler, which is what a broken handler deserves.
   *
   * @returns {boolean} whether the event was delivered without a handler throwing
   */
  postFromClient(event) {
    try {
      return this.post(event);
    } catch (throwable) {
      const name = (event && event.constructor && event.constructor.name) || '?';
      this.failures[name] = (this.failures[name] || 0) + 1;
      this.lastFailure = { event: name, error: throwable };
      return false;
    }
  }

  handleException(bus, event, listeners, index, throwable) {
    /* Forge logs and rethrows; a loader should also name the mod whose handler
     * threw, which is what listenerOwners is for. */
    const at = listeners[index];
    const mod = at && at.event ? at.event.name || '?' : '?';
    if (typeof console !== 'undefined') {
      console.error('[forgejs] event handler threw on ' + (event.constructor.name || '?')
        + ' at index ' + index + ' (' + mod + ')', throwable);
    }
  }

  start() { this.shutdown = false; }
  shutdownBus() { this.shutdown = true; }
}

module.exports = {
  EventBus, Event, EventPriority, ListenerList, ListenerListInst,
  SubscribeEvent, listenerListFor, RESULT
};
