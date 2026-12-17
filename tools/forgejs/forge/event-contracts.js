'use strict';
const loaderContext = require('../loader-context');
const prefix = 'net.minecraftforge.fml.common.eventhandler.';
const CONTEXT_SETTER = prefix + 'IContextSetter';
const GENERIC_EVENT = prefix + 'IGenericEvent';
const CANCELABLE = prefix + 'Cancelable';
const contextAware = Symbol(CONTEXT_SETTER);

function invokeWithOwner(event, owner, invoke) {
  const previous = loaderContext.set(owner);
  try {
    // IContextSetter's Java default is intentionally empty.
    event.setModContainer?.(owner);
    return invoke();
  } finally {
    loaderContext.set(previous);
  }
}

function matchesGenericType(event, expected) {
  if (expected == null) return true;
  const actual = event.getGenericType?.();
  if (typeof actual === 'string') return actual === expected;
  return (actual?.$class ?? actual?.getName?.()) === expected;
}

module.exports = { CONTEXT_SETTER, GENERIC_EVENT, CANCELABLE, contextAware, invokeWithOwner, matchesGenericType };
