/* Key bindings: the one part of a mod that a player has to be able to *press*.
 *
 * A 1.12.2 mod makes a keybind in three lines and no more:
 *
 *   KeyBinding zoom = new KeyBinding("key.zoom", Keyboard.KEY_Z, "key.categories.misc");
 *   ClientRegistry.registerKeyBinding(zoom);
 *   ... later, every tick: if (zoom.isKeyDown()) ...
 *
 * All three are Forge surface, not mod surface, and each has a distinct job here:
 *
 *   the class       `net.minecraft.client.settings.KeyBinding`, with the fields and
 *                   methods 1.12.2 has, because a mod reads `keyCode` and calls
 *                   `isKeyDown()`/`isPressed()` on it directly;
 *   the registry    `ClientRegistry.registerKeyBinding` in both spellings Forge has
 *                   used (`net.minecraftforge.fml.client.registry` since 1.8,
 *                   `cpw.mods.fml.client.registry` before it), so a jar compiled
 *                   against either registers instead of failing on a class name;
 *   the state       whether the key is held, which only the page can answer — the
 *                   client has a keyboard, this module does not.
 *
 * `pressed`/`pressTime` follow 1.12.2's own `setKeyBindState`/`isPressed`: the game
 * ticks every binding once per frame with the key's state, `pressTime` counts the
 * presses that have not been consumed yet, and `isPressed()` consumes one. That
 * matters because a mod written against 1.12.2 calls both and expects the vanilla
 * edge behaviour — a `pressed` that never resets gives a zoom that cannot toggle.
 */

const KEY_BINDING = 'net.minecraft.client.settings.KeyBinding';
const REGISTRIES = [
  'net.minecraftforge.fml.client.registry.ClientRegistry',
  'cpw.mods.fml.client.registry.ClientRegistry',
  'net.minecraftforge.client.ClientRegistry'
];

/** 1.12.2's own default category, so a binding with no category still groups */
const DEFAULT_CATEGORY = 'key.categories.misc';

function createKeyBindings(opts = {}) {
  /* the page's answer to "is this key held", or null when it cannot say */
  const keyDown = typeof opts.keyDown === 'function' ? opts.keyDown : null;
  const note = typeof opts.note === 'function' ? opts.note : () => {};
  const bindings = [];
  const byId = new Set();
  const state = { asked: 0, unknown: 0, noted: false };

  const contexts = {};
  for (const [ordinal, name] of ['UNIVERSAL', 'GUI', 'IN_GAME'].entries()) {
    contexts[name] = Object.freeze({ name, ordinal, $enum: 'KeyConflictContext', toString: () => name,
      isActive: () => name === 'UNIVERSAL' || (typeof opts.guiOpen === 'function' && !!opts.guiOpen()) === (name === 'GUI'),
      conflicts: other => name === 'UNIVERSAL' || other === contexts[name] });
  }
  const modifiers = {};
  const modifierKeys = { CONTROL: [29, 157], SHIFT: [42, 54], ALT: [56, 184], NONE: [] };
  for (const [ordinal, [name, codes]] of Object.entries(modifierKeys).entries()) {
    modifiers[name] = Object.freeze({ name, ordinal, $enum: 'KeyModifier', toString: () => name,
      matches: key => codes.includes(key),
      isActive: context => name === 'NONE'
        ? (!context || context.conflicts(contexts.IN_GAME) || !Object.keys(modifierKeys).some(key => key !== 'NONE' && modifiers[key].isActive()))
        : codes.some(key => isDown(key) === true) });
  }

  /**
   * `KeyBinding` as 1.12.2 has it.
   *
   * The fields are the MCP names, not `$`-prefixed: this object is built here, not
   * by the client, so a `getfield keyCode` lands on the property directly, and an
   * srg call like `func_151470_d()` reaches `isKeyDown` through the same
   * translation every other call does.
   */
  class KeyBinding {
    constructor(description, keyCode, category, context = contexts.UNIVERSAL, modifier = modifiers.NONE) {
      this.keyDescription = String(description === undefined || description === null ? '' : description);
      this.keyCode = Number(keyCode) | 0;
      this.keyCategory = String(category === undefined || category === null ? DEFAULT_CATEGORY : category);
      this.pressed = false;
      this.pressTime = 0;
      this.timesPressed = 0;
      this.keyConflictContext = context;
      this.keyModifier = this.keyModifierDefault = modifier;
      this.keyCodeDefault = this.keyCode;
      this.$javaClass = KEY_BINDING;
    }

    /** 1.12.2: `setKeyBindState(int, boolean)` — called by the game every tick */
    setKeyBindState(code, pressed) {
      if ((Number(code) | 0) !== this.keyCode) return;
      if (!!pressed !== this.pressed) {
        this.pressed = !!pressed;
        if (this.pressed) this.pressTime++;
      }
    }

    /** 1.12.2: `isPressed()` — true once per press, then consumed */
    isPressed() {
      if (this.pressTime === 0) return false;
      this.pressTime--;
      this.timesPressed++;
      return true;
    }

    isActiveAndMatches(code) { return code !== 0 && code === this.keyCode && this.isActive(); }
    isActive() { return this.keyConflictContext.isActive() && this.keyModifier.isActive(this.keyConflictContext); }
    isKeyDown() { return this.pressed && (!this.isActive || this.isActive()); }
    getKeyConflictContext() { return this.keyConflictContext; }
    setKeyConflictContext(context) { this.keyConflictContext = context; }
    getKeyModifier() { return this.keyModifier; }
    getKeyModifierDefault() { return this.keyModifierDefault; }
    getKeyCodeDefault() { return this.keyCodeDefault; }
    setKeyModifierAndCode(modifier, code) { this.keyModifier = modifier; this.setKeyCode(code); }
    getKeyCode() { return this.keyCode; }
    setKeyCode(code) { this.keyCode = Number(code) | 0; }
    getKeyDescription() { return this.keyDescription; }
    getKeyCategory() { return this.keyCategory; }
    toString() { return 'KeyBinding[' + this.keyDescription + ':' + this.keyCode + ']'; }
  }

  /** can the page say whether a key is held? */
  function isDown(code) {
    if (!keyDown) return null;
    state.asked++;
    let answer = null;
    try {
      answer = keyDown(Number(code) | 0);
    } catch (e) {
      answer = null;
    }
    if (answer === null || answer === undefined) {
      state.unknown++;
      if (!state.noted) {
        state.noted = true;
        note('keybinds: the client cannot report key state yet, so bindings read as not held');
      }
      return null;
    }
    return !!answer;
  }

  /**
   * Forge's `ClientRegistry.registerKeyBinding(KeyBinding)`.
   *
   * The binding is remembered and ticked here. It is deliberately *not* pushed into
   * the client's own `GameSettings.keyBindings`: those entries are the client's own
   * objects, read through its own scope functions, and a foreign object in that
   * array is a crash inside the client's controls screen rather than a key that
   * shows up. What a mod asks for is that its bind *works*, and that it does.
   */
  function register(binding, where) {
    if (!binding || typeof binding !== 'object') {
      note('keybinds: registerKeyBinding was called with ' + String(binding) + ', not a KeyBinding');
      return null;
    }
    if (byId.has(binding)) return binding;
    /* a jar is allowed to build one by hand; give it the fields the methods need */
    if (binding.pressed === undefined) binding.pressed = false;
    if (binding.pressTime === undefined) binding.pressTime = 0;
    if (typeof binding.isKeyDown !== 'function') {
      binding.isKeyDown = KeyBinding.prototype.isKeyDown;
      binding.isPressed = KeyBinding.prototype.isPressed;
      binding.setKeyBindState = KeyBinding.prototype.setKeyBindState;
    }
    byId.add(binding);
    bindings.push(binding);
    note('keybinds: ' + (binding.keyDescription || 'a binding') + ' on key '
      + binding.keyCode + (where ? ' (' + where + ')' : ''));
    return binding;
  }

  /**
   * One tick: hand every binding the state of the key it is bound to.
   *
   * This is what the client's `GameSettings` does for its own bindings each frame,
   * and it is what makes `isPressed()` mean "pressed since last tick" instead of
   * "held right now".
   */
  function tick() {
    for (const binding of bindings) {
      const down = binding.keyCode !== 0 && (!binding.isActive || binding.isActive()) && isDown(binding.keyCode);
      binding.setKeyBindState ? binding.setKeyBindState(binding.keyCode, !!down)
        : KeyBinding.prototype.setKeyBindState.call(binding, binding.keyCode, !!down);
    }
    return bindings.length;
  }

  return {
    KeyBinding, contexts, modifiers,
    getActiveModifier: () => Object.values(modifiers).find(modifier => modifier !== modifiers.NONE && modifier.isActive()) ?? modifiers.NONE,
    KEY_BINDING,
    REGISTRIES,
    register,
    tick,
    isDown,
    all: () => bindings.slice(),
    count: () => bindings.length,
    /** what the report shows: the bindings, by the description the mod gave */
    rows: () => bindings.map(b => ({
      name: String(b.keyDescription || ''),
      key: Number(b.keyCode) | 0,
      category: String(b.keyCategory || '')
    })),
    state: () => ({ registered: bindings.length, asked: state.asked, unknown: state.unknown }),
    /** is this a name a jar calls to register a keybind? */
    isRegistry: owner => REGISTRIES.indexOf(String(owner)) >= 0
  };
}

module.exports = { createKeyBindings, KEY_BINDING, REGISTRIES };
