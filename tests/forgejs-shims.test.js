#!/usr/bin/env node
/**
 * The shims this client build needs back — and what they do when a texture is not
 * there yet.
 *
 * `TextureManager.bindTexture(ResourceLocation)` is a shim, because the client's
 * own copy was pruned. The interesting part is not the successful bind: it is the
 * frame in which a mod's texture is still being uploaded by the browser. That case
 * used to *throw*, on the theory that it would skip the caller's frame. It does
 * not skip a frame — it aborts a handler inside somebody else's client call, and on
 * a server join that left the client's overlay frame unfinished and the game frozen.
 *
 * So: bind when there is something to bind, say so once when there is not, and
 * never throw out of `bindTexture`.
 */
'use strict';

const { createShims } = require('../tools/forgejs/forge/shims.js');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) { pass += 1; console.log('  ok   ' + label); }
  else { failures.push(label + (extra !== undefined ? ' — ' + extra : '')); console.log('  FAIL ' + label + (extra !== undefined ? ' — ' + extra : '')); }
};

const BIND = 'net.minecraft.client.renderer.texture.TextureManager#bindTexture';

function harness(textures, client) {
  const calls = [];
  const logged = [];
  const invoke = spec => {
    calls.push(spec.owner + '#' + spec.name + (spec.args && spec.args.length ? '(' + spec.args.join(',') + ')' : '()'));
    if (client && typeof client[spec.name] === 'function') return client[spec.name](spec);
    if (spec.name === 'bindTexture') return undefined;
    return client && client[spec.name] !== undefined ? client[spec.name] : (spec.name === 'getTexture' ? null : 0);
  };
  const shims = createShims({ invoke, log: text => logged.push(text), textures, modelLocation: value => ({ value, variant: 'inventory' }) });
  const location = text => ({ toString: () => text, $resourcePath: text });
  const bind = loc => shims.get('net.minecraft.client.renderer.texture.TextureManager', 'bindTexture')({
    args: [location(loc)], receiver: {}
  });
  return { calls, logged, shims, bind };
}

{
  const h = harness(null, {}), field = { $isFocused: 0 };
  const focus = h.shims.get('net.minecraft.client.gui.GuiTextField', 'isFocused');
  check('the pruned GuiTextField getter reads the native backing boolean', focus({ receiver: field }) === false);
  field.$isFocused = 1;
  check('the GuiTextField getter observes native setFocused writes', focus({ receiver: field }) === true);
  const color = h.shims.get('net.minecraft.client.gui.GuiTextField', 'setTextColor');
  color({ receiver: field, args: [0xff112233] });
  check('GuiTextField setTextColor writes the native enabledColor field', field.$enabledColor === (0xff112233 | 0));
}

{
  const h = harness(null, {}), mesher = {};
  const getter = h.shims.get('net.minecraft.client.renderer.RenderItem', 'getItemModelMesher');
  check('the pruned RenderItem getter returns its native mesher', getter({ receiver: { $itemModelMesher: mesher } }) === mesher);
}

{
  const h = harness(null, {}); const getter = h.shims.get('net.minecraft.client.Minecraft', 'getRenderPartialTicks');
  const game = { $timer: { $field_194147_b: 0.75 }, $isGamePaused0: 0, $field_193996_ah: 0.25 };
  check('Minecraft render partial ticks use the native timer field', getter({ receiver: game }) === 0.75);
  game.$isGamePaused0 = 1;
  check('paused Minecraft render partial ticks use the frozen native value', getter({ receiver: game }) === 0.25);
}

{
  const original = {}, stack = {}, world = {}, entity = {}, game = {}, render = {}, mesher = {}, manager = {}, selected = {}, overridden = {};
  let hit = null;
  const h = harness(null, { applyOverride: spec => { hit = spec; return selected; }, getMinecraft: game, getRenderItem: render, getItemModelMesher: mesher, getModelManager: manager, getModel: spec => spec.receiver === manager && spec.args[0].value === selected && spec.args[0].variant === 'inventory' ? overridden : null });
  const override = h.shims.get('net.minecraft.client.renderer.block.model.ItemOverrideList', 'handleItemState');
  check('native override selection passes stack, world and entity through and resolves the inventory model', override({ receiver: {}, args: [original, stack, world, entity] }) === overridden && hit.args[0] === stack && hit.args[1] === world && hit.args[2] === entity);
  const none = harness(null, { applyOverride: null });
  check('an empty native override list returns the original baked model', none.shims.get('net.minecraft.client.renderer.block.model.ItemOverrideList', 'handleItemState')({ receiver: {}, args: [original, stack, world, entity] }) === original && none.calls.length === 1);
}

/* ---------- the ordinary case: the client already has it ---------- */

{
  const h = harness(null, { getTexture: { $glTextureId: 9 }, getGlTextureId: 9 });
  h.bind('minecraft:textures/blocks/stone.png');
  check('a texture the client has is bound by its gl id',
    h.calls.some(c => c === 'net.minecraft.client.renderer.GlStateManager#bindTexture(9)'),
    h.calls.join(' | '));
}

/* a texture object handed over directly: both overloads share one JS name */
{
  const h = harness(null, {});
  h.shims.get('net.minecraft.client.renderer.texture.TextureManager', 'bindTexture')({
    args: [{ $getGlTextureId: () => 12 }], receiver: {}
  });
  check('bindTexture(ITextureObject) is told apart by getGlTextureId',
    h.calls.some(c => c.endsWith('bindTexture(12)')), h.calls.join(' | '));
}

/* ---------- the cases that used to freeze a game ---------- */

{
  const h = harness({ lookup: () => ({ state: 'pending', handle: 0 }) }, { getTexture: null });
  let threw = null;
  try { h.bind('appleskin:textures/icons.png'); } catch (e) { threw = e; }
  check('a texture that is still uploading does not throw', threw === null, threw && threw.message);
  check('and nothing is bound in its place',
    !h.calls.some(c => /GlStateManager#bindTexture/.test(c)), h.calls.join(' | '));
  check('and it says which texture it is waiting for, once',
    h.logged.filter(l => /appleskin/.test(l)).length === 1, h.logged.join(' | '));
  h.bind('appleskin:textures/icons.png');
  h.bind('appleskin:textures/icons.png');
  check('...not once per frame', h.logged.filter(l => /appleskin/.test(l)).length === 1,
    h.logged.join(' | '));
}

{
  const h = harness({
    lookup: loc => (loc === 'a:uploaded.png' ? { state: 'bound', handle: 44 }
      : loc === 'a:broken.png' ? { state: 'failed', message: 'not a png' } : null)
  }, { getTexture: null });
  let threw = null;
  try { h.bind('a:uploaded.png'); } catch (e) { threw = e; }
  check('a texture whose upload finished is bound by the jar handle',
    threw === null && h.calls.some(c => c.endsWith('bindTexture(44)')), h.calls.join(' | '));

  threw = null;
  try { h.bind('a:broken.png'); } catch (e) { threw = e; }
  check('a texture whose upload failed does not throw either', threw === null, threw && threw.message);
  check('and the reason is said out loud', h.logged.some(l => /not a png/.test(l)), h.logged.join(' | '));

  threw = null;
  try { h.bind('a:nobody-ships-this.png'); } catch (e) { threw = e; }
  check('a location no jar ships is a named miss, not a lost frame',
    threw === null && h.logged.some(l => /no texture loaded for a:nobody-ships-this/.test(l)),
    h.logged.join(' | '));
}

/* a lookup that itself throws must not become the frame's problem either */
{
  const h = harness({ lookup: () => { throw new Error('asset source is broken'); } }, { getTexture: null });
  let threw = null;
  try { h.bind('a:anything.png'); } catch (e) { threw = e; }
  check('an asset lookup that throws does not throw out of bindTexture', threw === null,
    threw && threw.message);
}

console.log('');
if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\nshims: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('shims: ' + pass + ' passed, 0 failed');
console.log('SHIMS OK');
