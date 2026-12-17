'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { JavaList } = require('../tools/forgejs/forge/jdk');
const F = 'net.minecraftforge.fluids.', C = F + 'capability.', H = C + 'IFluidHandler', T = C + 'templates.';
const P = 'net.minecraftforge.common.animation.', TV = P + 'TimeValues$', N = 'Lnet/minecraft/nbt/NBTTagCompound;';
const S = 'Ljava/lang/String;', CS = 'Ljava/lang/CharSequence;';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const make = (rt, owner, desc, ...args) => { const h = rt.newObject(owner); rt.construct(h, owner, desc, args); return h.$instance; };
const stat = (rt, owner, name, desc, ...args) => rt.invoke({ owner, name, desc, args, kind: 'invokestatic' });
const fluid = (rt, name, amount) => make(rt, F + 'FluidStack', '(' + ref(F + 'Fluid') + 'I)V', rt.getStatic(F + 'FluidRegistry', name, ref(F + 'Fluid')), amount);

test('Java regex split handles zero-width and captured delimiters without retaining captures', () => {
  const rt = createRuntime(), type = 'java.util.regex.Pattern';
  const compile = expression => stat(rt, type, 'compile', '(' + S + ')' + ref(type), expression);
  const search = compile('(?=[A-Z_-])|\\s+');
  assert.deepEqual(search.split('Dark Oak_Stairs'), ['Dark', '', 'Oak', '_', 'Stairs']);
  assert.deepEqual(compile('(,)').split('a,b,', -1), ['a', 'b', '']);
  assert.deepEqual(compile(',').split('a,b,', 0), ['a', 'b']);
  assert.deepEqual(compile(',').split('a,b,c', 2), ['a', 'b,c']);
  assert.deepEqual(compile('x').split(''), ['']);
  assert.throws(() => compile('['), { $throwable: 'java.util.regex.PatternSyntaxException' });
  assert.throws(() => compile('a++'), { $throwable: 'java.lang.UnsupportedOperationException' });
  assert.equal(stat(rt, type, 'matches', '(' + S + CS + ')Z', 'a|ab', 'ab'), true);
  assert.equal(compile(stat(rt, type, 'quote', '(' + S + ')' + S, 'a.b\\Ec')).matcher('a.b\\Ec').matches(), true);
});

test('matchers track nullable groups and progress after an empty match', () => {
  const rt = createRuntime(), type = 'java.util.regex.Pattern';
  const matcher = stat(rt, type, 'compile', '(' + S + ')' + ref(type), '(?<letter>a)?').matcher('b');
  assert.equal(matcher.groupCount(), 1);
  assert.equal(matcher.find(), true);
  assert.equal(matcher.group('letter'), null);
  assert.equal(matcher.start(1), -1);
  assert.equal(matcher.find(), true);
  assert.equal(matcher.start(), 1);
  assert.equal(matcher.find(), false);
  assert.throws(() => matcher.group(), { $throwable: 'java.lang.IllegalStateException' });
  assert.equal(matcher.reset('ab').lookingAt(), true);
  assert.equal(matcher.group(1), 'a');
  const replace = (expression, text, replacement) => stat(rt, type, 'compile', '(' + S + ')' + ref(type), expression).matcher(text).replaceAll(replacement);
  assert.equal(replace('\\s', 'A B C', ''), 'ABC');
  assert.equal(replace('(a)(b)', 'ab ab', '$2$1'), 'ba ba');
  assert.equal(replace('a', 'aaa', '\\$'), '$$$');
  assert.equal(replace('(?<word>a)', 'a', '${word}b'), 'ab');
  assert.equal(stat(rt, type, 'compile', '(' + S + ')' + ref(type), 'a').matcher('aaa').replaceFirst('b'), 'baa');
});

test('AWT geometry and colors used by JEI overlays preserve Java bounds', () => {
  const rt = createRuntime(), rect = 'java.awt.Rectangle', point = 'java.awt.Point', color = 'java.awt.Color';
  const a = make(rt, rect, '(IIII)V', 2, 3, 4, 5), b = make(rt, rect, '(IIII)V', 6, 8, 2, 3);
  assert.equal(a.contains(5, 7), true); assert.equal(a.contains(6, 7), false);
  assert.equal(a.intersects(b), false); assert.equal(a.union(b).getMaxY(), 11);
  assert.equal(make(rt, rect, '(Ljava/awt/Rectangle;)V', a).equals(a), true);
  const p = make(rt, point, '(II)V', 3, 4); assert.equal(p.distance(make(rt, point, '(II)V', 0, 0)), 5);
  assert.equal(rt.getStatic(color, 'white', ref(color)).getRGB(), -1);
  assert.equal(make(rt, color, '(IIII)V', 1, 0, 0, 1).getRGB(), 0x01010000);
  assert.equal(make(rt, color, '(FFFF)V', 1, 0, 0, 0.5).getRGB(), -2130771968);
});

test('composed fluid handlers combine only matching fluid stacks and route typed operations', () => {
  const rt = createRuntime();
  const tank = (kind, amount, capacity) => make(rt, F + 'FluidTank', '(' + ref(F + 'FluidStack') + 'I)V', fluid(rt, kind, amount), capacity);
  const a = tank('WATER', 100, 200), b = tank('LAVA', 100, 200), c = tank('WATER', 50, 250);
  const combined = make(rt, T + 'FluidHandlerConcatenate', '([' + ref(H) + ')V', [a, b, c]);
  assert.equal(rt.isInstance(combined, H), true);
  assert.equal(combined.drain(500, false).amount, 150);
  assert.equal(c.getFluidAmount(), 50);
  assert.equal(combined.drain(140, true).amount, 140);
  assert.equal(b.getFluidAmount(), 100);
  assert.equal(c.getFluidAmount(), 10);
  const water = fluid(rt, 'WATER', 500);
  assert.equal(combined.fill(water, true), 440);
  assert.equal(water.amount, 500);
  assert.equal(combined.getTankProperties().length, 3);
  const map = make(rt, T + 'FluidHandlerFluidMap', '()V');
  map.addHandler(b.getFluid().getFluid(), b).addHandler(water.getFluid(), c);
  assert.equal(map.drain(500, false).getFluid(), b.getFluid().getFluid());
  assert.equal(map.drain(water, false).amount, 250);
});

class Tag {
  constructor() { this.values = new Map(); }
  setString(k, v) { this.values.set(k, v); }
  setInteger(k, v) { this.values.set(k, v); }
  getString(k) { return this.values.get(k); }
  getInteger(k) { return this.values.get(k); }
  hasKey(k) { return this.values.has(k); }
  func_74764_b(k) { return this.values.has(k); }
  func_74775_l(k) { return this.values.get(k); }
  func_74782_a(k, v) { this.values.set(k, v); }
  func_82580_o(k) { this.values.delete(k); }
}
class Item {
  constructor(count = 1) { this.count = count; this.tag = null; }
  func_190916_E() { return this.count; }
  func_77978_p() { return this.tag; }
  func_77982_d(tag) { this.tag = tag; }
  func_190918_g(amount) { this.count -= amount; }
}
test('item fluid handlers persist only executed operations and support binary, consumable and swap-empty behavior', () => {
  const rt = createRuntime();
  rt.client.useConstructor(owner => owner === 'net.minecraft.nbt.NBTTagCompound' ? { ok: true, value: new Tag() } : { ok: false });
  const I = 'Lnet/minecraft/item/ItemStack;';
  const partial = T + 'FluidHandlerItemStack', simple = partial + 'Simple';
  const resource = fluid(rt, 'WATER', 200), item = new Item();
  const handler = make(rt, partial, '(' + I + 'I)V', item, 500);
  assert.equal(rt.isInstance(handler, C + 'IFluidHandlerItem'), true);
  assert.equal(handler.fill(resource, false), 200);
  assert.equal(item.tag, null);
  assert.equal(handler.fill(resource, true), 200);
  assert.equal(make(rt, partial, '(' + I + 'I)V', item, 500).getFluid().amount, 200);
  assert.equal(handler.drain(80, true).amount, 80);
  assert.equal(handler.getFluid().amount, 120);
  const binaryItem = new Item(), empty = new Item(), binary = make(rt, simple + '$SwapEmpty', '(' + I + I + 'I)V', binaryItem, empty, 500);
  assert.equal(binary.fill(resource, true), 0);
  assert.equal(binary.fill(fluid(rt, 'WATER', 600), true), 500);
  assert.equal(binary.drain(499, true), null);
  assert.equal(binary.drain(500, true).amount, 500);
  assert.equal(binary.getContainer(), empty);
  const consumableItem = new Item(), consumable = make(rt, partial + '$Consumable', '(' + I + 'I)V', consumableItem, 500);
  consumable.fill(resource, true);
  consumable.drain(200, true);
  assert.equal(consumableItem.count, 0);
  assert.equal(handler.getCapability(rt.getStatic(C + 'CapabilityFluidHandler', 'FLUID_HANDLER_ITEM_CAPABILITY', ref('net.minecraftforge.common.capabilities.Capability'))), handler);
});

test('recipe matching reserves unique inputs and rejects a graph without a complete assignment', () => {
  const rt = createRuntime();
  const find = (inputs, predicates) => stat(rt, 'net.minecraftforge.common.util.RecipeMatcher', 'findMatches', '(Ljava/util/List;Ljava/util/List;)[I',
    new JavaList(inputs), new JavaList(predicates.map(apply => ({ apply }))));
  assert.deepEqual(find(['a', 'b', 'c'], [x => x !== 'c', x => x !== 'c', x => x === 'c']), [0, 1, 2]);
  assert.deepEqual(find(['a', 'b'], [() => true, x => x === 'a']), [1, 0]);
  assert.equal(find(['a', 'b', 'c'], [x => x !== 'c', x => x !== 'c', x => x !== 'c']), null);
  assert.equal(find(['a'], []), null);
});

test('time value expressions and composition preserve float arithmetic and lazy parameter resolution', () => {
  const rt = createRuntime(), time = ref(P + 'ITimeValue');
  const variable = make(rt, TV + 'VariableValue', '(F)V', 4);
  const identity = rt.getStatic(TV + 'IdentityValue', 'INSTANCE', ref(TV + 'IdentityValue'));
  const expression = make(rt, TV + 'SimpleExprValue', '(' + S + 'Lcom/google/common/collect/ImmutableList;)V', '*+', new JavaList([variable, identity]));
  let calls = 0;
  const parameter = make(rt, TV + 'ParameterValue', '(' + S + 'Ljava/util/function/Function;)V', 'width', { apply: () => (calls++, expression) });
  const composed = make(rt, TV + 'CompositionValue', '(' + time + time + ')V', parameter, identity);
  assert.equal(rt.isInstance(composed, P + 'ITimeValue'), true);
  assert.equal(calls, 0);
  assert.equal(composed.apply(2), 10);
  variable.setValue(2);
  assert.equal(composed.apply(2), 6);
  assert.equal(calls, 1);
  const makeEvent = offset => make(rt, P + 'Event', '(' + S + 'F)V', 'step', offset);
  assert.equal(makeEvent(-0).compareTo(makeEvent(0)), -1);
  assert.equal(makeEvent(NaN).compareTo(makeEvent(1)), 1);
});
