/* Which mod is currently being loaded.
 *
 * Forge answers this with `Loader.instance().activeModContainer()`; the event
 * bus uses it to stamp every listener with its owning mod so a crash can be
 * blamed. In JS the loader sets it around each phase, and this module is the
 * one piece of shared state, kept tiny so the bus has no hard dependency on the
 * loader existing (tests run without one).
 */
let active = null;

module.exports = {
  active: () => active,
  set: container => { const old = active; active = container; return old; },
  clear: () => { active = null; }
};
