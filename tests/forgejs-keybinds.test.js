#!/usr/bin/env node
/**
 * Keybinds: the part of a mod a player presses.
 *
 * A 1.12.2 mod makes one with `new KeyBinding(description, keyCode, category)`,
 * hands it to Forge's `ClientRegistry.registerKeyBinding`, and then asks it
 * `isKeyDown()` / `isPressed()` from its own code. All three are engine surface, so
 * all three are checked here through the runtime — the same entry points a jar's
 * bytecode reaches — rather than through the module directly.
 *
 * The key state itself belongs to the page, so this file passes its own: the point
 * is that a binding registered here is ticked, its `pressed` follows the key, and
 * `isPressed()` is an *edge* (once per press) and not "is the key held".
 */
'use strict';

const path = require('path');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { createClientBindings } = require('../tools/forgejs/forge/client');

const ROOT = path.join(__dirname, '..');
const KEY_BINDING = 'net.minecraft.client.settings.KeyBinding';
const CTOR = '(Ljava/lang/String;ILjava/lang/String;)V';

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* the key the client says is held, switched by the test */
const keys = { held: new Set(), asked: 0 };
const makeRuntime = extra => createRuntime(Object.assign({
  loadedMods: [],
  keyDown: code => { keys.asked++; return keys.held.has(code | 0); }
}, extra || {}));

const runtime = makeRuntime();
const call = (owner, name, desc, args, receiver, kind) => runtime.invoke({
  owner, name, desc, args: args || [], receiver,
  kind: kind || (receiver !== undefined ? 'invokevirtual' : 'invokestatic')
});

/* ---------- the class ---------- */

let guiOpen = false;
const held = new Set([30]);
const contextual = createRuntime({ keyDown: key => held.has(key), guiOpen: () => guiOpen });
const context = contextual.keybinds.contexts.GUI;
const control = contextual.keybinds.modifiers.CONTROL;
const combo = new contextual.keybinds.KeyBinding('ctrl-a', 30, 'fixture', context, control);
contextual.keybinds.register(combo);
held.add(29);
contextual.keybinds.tick();
check('GUI combo cannot fire outside a screen', !combo.isPressed());
guiOpen = true;
held.delete(29);
contextual.keybinds.tick();
check('GUI combo needs its modifier', !combo.isPressed());
held.add(29);
contextual.keybinds.tick();
check('GUI combo fires once with matching context and modifier', combo.isPressed() && !combo.isPressed());

const holder = runtime.newObject(KEY_BINDING);
runtime.construct(holder, KEY_BINDING, CTOR, ['key.zoom', 44, 'key.categories.misc']);
const zoom = holder.$instance;

check('a jar can allocate a KeyBinding', !!zoom && zoom.$javaClass === KEY_BINDING);
check('the constructor keeps the description, key and category it was given',
  zoom.keyDescription === 'key.zoom' && zoom.keyCode === 44
  && zoom.keyCategory === 'key.categories.misc', JSON.stringify([zoom.keyDescription, zoom.keyCode, zoom.keyCategory]));
check('a binding starts not pressed', zoom.isKeyDown() === false && zoom.isPressed() === false);
check('the accessors answer the fields',
  zoom.getKeyCode() === 44 && zoom.getKeyDescription() === 'key.zoom'
  && zoom.getKeyCategory() === 'key.categories.misc');
zoom.setKeyCode(45);
check('setKeyCode changes the key', zoom.getKeyCode() === 45);
zoom.setKeyCode(44);

/* ---------- the registry ---------- */

check('nothing is registered before the mod registers it', runtime.keybinds.count() === 0);
call('net.minecraftforge.fml.client.registry.ClientRegistry', 'registerKeyBinding',
  '(L' + KEY_BINDING.replace(/\./g, '/') + ';)V', [zoom]);
check('Forge\'s ClientRegistry.registerKeyBinding keeps the binding',
  runtime.keybinds.count() === 1 && runtime.keybinds.all()[0] === zoom);
const again = call('cpw.mods.fml.client.registry.ClientRegistry', 'registerKeyBinding',
  '(Lnet/minecraft/client/settings/KeyBinding;)V', [zoom]);
check('registering the same binding twice does not make two', runtime.keybinds.count() === 1 && again === zoom);
check('the registry knows each spelling of its own name',
  runtime.keybinds.isRegistry('net.minecraftforge.fml.client.registry.ClientRegistry')
  && runtime.keybinds.isRegistry('cpw.mods.fml.client.registry.ClientRegistry'));
check('a second binding is a second row',
  (() => {
    const other = new runtime.keybinds.KeyBinding('key.second', 46, 'key.categories.misc');
    runtime.keybinds.register(other);
    return runtime.keybinds.count() === 2 && runtime.keybinds.rows()[1].name === 'key.second';
  })());

/* ---------- the state ---------- */

keys.held.add(44);
runtime.keybinds.tick();
check('a held key reads as held', zoom.isKeyDown() === true);
check('and `pressed` follows the same tick', zoom.pressed === true);
check('isPressed() answers once per press, then nothing',
  zoom.isPressed() === true && zoom.isPressed() === false);
runtime.keybinds.tick();
check('holding it does not press it again', zoom.isPressed() === false);
keys.held.delete(44);
runtime.keybinds.tick();
check('releasing the key clears it', zoom.isKeyDown() === false);
keys.held.add(44);
runtime.keybinds.tick();
check('pressing it again is a new edge', zoom.isPressed() === true);
keys.held.delete(44);
runtime.keybinds.tick();

/* ---------- how a jar spells it ---------- */

const fs = require('fs');
const srgModule = require('../tools/forgejs/symbols/srg');
const srg = srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8'));
check('the srg table is available to translate a compiled name', !!srg);
if (srg) {
  const withSrg = createRuntime({ loadedMods: [], srg,
    keyDown: code => code === 44 });
  const h2 = withSrg.newObject(KEY_BINDING);
  withSrg.construct(h2, KEY_BINDING, CTOR, ['key.zoom', 44, 'key.categories.misc']);
  const kb2 = h2.$instance;
  withSrg.keybinds.register(kb2);
  withSrg.keybinds.tick();
  /* 1.12.2's compiled name for isKeyDown() */
  const bySrg = withSrg.invoke({ owner: KEY_BINDING, name: 'func_151470_d', desc: '()Z', args: [], receiver: kb2, kind: 'invokevirtual' });
  check('an srg call reaches the method by its MCP name', bySrg === true, String(bySrg));
}

/* ---------- a key state the client cannot answer ---------- */

const blind = makeRuntime({ keyDown: () => null });
const h3 = blind.newObject(KEY_BINDING);
blind.construct(h3, KEY_BINDING, CTOR, ['key.zoom', 44, 'key.categories.misc']);
const kb3 = h3.$instance;
blind.keybinds.register(kb3);
blind.keybinds.tick();
check('an unknown key state reads as not held, and does not throw', kb3.isKeyDown() === false);
check('and the port says so rather than pretending', blind.keybinds.state().unknown > 0,
  JSON.stringify(blind.keybinds.state()));

/* the report the page prints */
check('the report is the bindings by the names the mod gave them',
  runtime.keybinds.rows().map(r => r.name).join(',') === 'key.zoom,key.second',
  JSON.stringify(runtime.keybinds.rows()));

if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\nkeybinds: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('keybinds: ' + pass + ' passed, 0 failed');
