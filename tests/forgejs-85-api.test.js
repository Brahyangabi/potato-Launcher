'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { parse } = require('../tools/mod2efi/lib/classfile');
const { build, cat, tag, utf, u2, u4 } = require('./fixtures/coremod-block-state');
const { loadingSupport: gui, loaderDiagnostics: diagnostics, registryExtras: extras,
  forgeRemapping: transform, startupScreens } = createRuntime().hostedServices;

test('config factories route mod, Forge and FML settings to the correct hosted screen', () => {
  const host = { createConfigScreen: spec => spec, fmlConfigElements: () => ['logging'], forgeConfigElements: () => ['lighting'] };
  const mod = gui.DefaultGuiFactory.forMod({ getModId: () => 'example', getName: () => 'Example' }, host);
  assert.equal(mod.hasConfigGui(), true);
  assert.deepEqual(mod.createConfigGui('parent'), { parent: 'parent', modid: 'example', title: 'Example' });
  assert.deepEqual(new gui.FMLConfigGuiFactory(host).createConfigGui(null).elements, ['logging']);
  assert.deepEqual(new gui.ForgeGuiFactory(host).createConfigGui(null).elements, ['lighting']);
});

test('update badge honors opt-out and splash progress pairs lifecycle transitions', () => {
  const frames = []; let disabled = false;
  const overlay = gui.NotificationModUpdateScreen.init({ width: 300, height: 200 }, { x: 10, y: 20, width: 100, height: 20 }, {
    mods: () => ['mod'], result: () => ({ status: 'BETA_OUTDATED' }), now: () => 900, disabled: () => disabled,
    drawUpdateBadge: badge => frames.push(badge)
  });
  assert.equal(overlay.drawScreen(), true);
  disabled = true; assert.equal(overlay.drawScreen(), false);
  assert.deepEqual(frames, [{ x: 96, y: 26, size: 8, frame: 1 }]);
  const steps = [];
  const splash = new gui.SplashProgress(Object.fromEntries(['start', 'pause', 'resume', 'finish'].map(name => [name, () => steps.push(name)])));
  assert.equal(splash.pause(), false); splash.start(); splash.pause(); splash.resume(); splash.finish();
  assert.equal(splash.resume(), false); assert.deepEqual(steps, ['start', 'pause', 'resume', 'finish']);
});

test('loader errors carry dependency and cause details; hosted save callbacks preserve arguments', () => {
  const error = new diagnostics.MissingModsException('example', 'Example');
  const required = { getLabel: () => 'dep', getRangeString: () => '[2,3]' };
  error.addMissingMod(required, '1', true);
  assert.match(error.getMessage(), /Required dep: \[2,3\]; found 1/);
  assert.ok(error.createGui() instanceof startupScreens.GuiModsMissing);
  const group = new diagnostics.MultipleModsErrored([Error('bad version')], [error]);
  assert.ok(group instanceof diagnostics.EnhancedRuntimeException);
  assert.ok(group.createGui() instanceof startupScreens.GuiMultipleModsErrored);
  const printed = []; group.printStackTrace({ println: line => printed.push(line) }); assert.match(printed.join('\n'), /bad version/);
  const wrapped = new diagnostics.LoaderExceptionModCrash('failed', error);
  assert.equal(wrapped.cause, error); assert.equal(wrapped.fillInStackTrace(), wrapped); assert.equal(wrapped.stack, undefined);
  assert.equal(diagnostics.IFMLHandledException.isHandled(new startupScreens.CustomModLoadingErrorDisplayException()), true);
  assert.equal(diagnostics.FMLContainerHolder.getFMLContainer({ getFMLContainer: () => 'mod' }), 'mod');
  const tag = {}, save = {}, info = {}, props = new Map();
  const container = { getDataForWriting: (s, i) => [s, i], readData: (...args) => args };
  assert.deepEqual(diagnostics.WorldAccessContainer.write(container, save, info), [save, info]);
  assert.deepEqual(diagnostics.WorldAccessContainer.read(container, save, info, props, tag), [save, info, props, tag]);
  assert.deepEqual(diagnostics.SaveInspectionHandler.dispatch({ getAll: ann => {
    assert.match(ann, /SaveInspectionHandler$/); return [{ getClassName: () => 'M', getObjectName: () => 'method' }];
  } }, tag, (owner, name) => nbt => [owner, name, nbt]), [['M', 'method', tag]]);
});

test('item stack holder injection is repeatable and villager careers preserve trade levels', () => {
  const set = [], host = { findStaticField: (owner, name) => ({ set: (_, stack) => set.push([owner, name, stack]) }),
    makeItemStack: (...args) => args };
  const entry = { getClassName: () => 'example.Items', getObjectName: () => 'APPLE', getAnnotationInfo: () => new Map([['value','minecraft:apple'], ['meta', 2]]) };
  const table = { getAll: () => [entry] }, injector = new extras.ItemStackHolderInjector(host);
  injector.findHolders(table); injector.findHolders(table); injector.inject();
  assert.equal(injector.holders[0] instanceof extras.ItemStackHolderRef, true);
  assert.deepEqual(set, [['example.Items', 'APPLE', ['minecraft:apple', 2, 1, '']]]);
  const villagers = new extras.VillagerRegistry(), prof = new extras.VillagerProfession('example:garden', 'normal', 'zombie');
  const career = new extras.VillagerCareer(prof, 'grower').addTrade(2, 'a', 'b').addTrade(2, 'c');
  assert.equal(prof.getCareer(99), career); assert.deepEqual(career.getTrades(1), ['a', 'b', 'c']); assert.deepEqual(career.getTrades(0), []); assert.equal(career.getTrades(2), null);
  villagers.registerProfession(17, prof);
  assert.throws(() => villagers.registerProfession(17, prof), extras.ExistingSubstitutionException);
  let selected; villagers.setRandomProfession({ setProfession: id => { selected = id; } }, { nextInt: () => 0 }); assert.equal(selected, 17);
});

test('dye metadata, recipe categories and mod dependency barriers are distinct', () => {
  const dye = extras.createDyeUtils({ getOreIDs: () => [0, 1], getOreName: id => ['unknown', 'dyeRed'][id] }, meta => `color-${meta}`);
  assert.equal(dye.rawMetaFromStack({ isEmpty: () => false }), 14);
  assert.equal(dye.rawDyeDamageFromStack({ isEmpty: () => false }), 1);
  assert.equal(dye.colorFromStack({ isEmpty: () => false }).orElse(null), 'color-14');
  assert.equal(dye.isDye({ isEmpty: () => true }), false);
  const recipe = new extras.RecipeSorter(r => r.kind);
  recipe.register('shaped', 1, 'SHAPED'); recipe.register('shapeless', 2, 'SHAPELESS', 'after:shaped');
  assert.ok(recipe.compare({ kind: 1 }, { kind: 2 }) < 0);
  const mod = (id, after = [], before = [], immutable = false) => ({ getModId: () => id, isImmutable: () => immutable,
    getDependencies: () => after.map(x => ({ getLabel: () => x })), getDependants: () => before.map(x => ({ getLabel: () => x })) });
  const sorter = new extras.ModSorter([mod('last', ['*']), mod('uses', ['lib']), mod('lib'), mod('first', [], ['*']), mod('fixed', [], [], true)]);
  assert.deepEqual(sorter.sort().map(m => m.getModId()), ['fixed', 'first', 'lib', 'uses', 'last']);
  assert.throws(() => new extras.ModSorter([mod('a', ['b']), mod('b', ['a'])]).sort(), /cycle/);
});

test('seekable storage and lazy LZMA input preserve resource handling', () => {
  let position = 0, closed = 0;
  const source = new extras.RandomAccessFileSeekableSource({ seek(pos) { position = pos; }, length: () => 9,
    read(bytes, offset, length) { for (let i = 0; i < length; i++) bytes[offset + i] = position++; return length; }, close() { closed++; } });
  source.seek(2); assert.equal(source.length(), 9);
  let written; source.readBuffer({ remaining: () => 3, put: bytes => { written = [...bytes]; } });
  assert.deepEqual(written, [2,3,4]); source.close(); assert.equal(closed, 1);
  const supplier = new transform.LZMAInputSupplier(() => ({ close() { closed++; } }), () => { throw Error('bad stream'); });
  assert.throws(() => supplier.getInput(), /bad stream/); assert.equal(closed, 2);
});

function redirectFixture(owner, type, bypass) {
  const original = build(owner, [utf('holder'), utf(type), tag(12, 6, 7), tag(9, 2, 8)], [
    { access: 1, name: bypass, desc: '()' + type, stack: 1, locals: 1, code: [42, 180, 0, 9, 176] },
    { access: 1, name: 'getValue', desc: '()' + type, stack: 1, locals: 1, code: [42, 180, 0, 9, 176] },
    { access: 1, name: 'useValue', desc: '()Ljava/lang/Object;', stack: 1, locals: 1, code: [42, 180, 0, 9, 176] }
  ]);
  const { fields } = require('../tools/forgejs/jvm/forge-transformers').layout(original);
  return cat(original.subarray(0, fields.start), u2(1), u2(2), u2(6), u2(7), u2(0), original.subarray(fields.end));
}

test('four concrete field redirect transformers patch class bytes and preserve raw getters', () => {
  const configurations = [
    [transform.ItemBlockTransformer, 'net/minecraft/item/ItemBlock', 'Lnet/minecraft/block/Block;', 'getBlockRaw'],
    [transform.ItemBlockSpecialTransformer, 'net/minecraft/item/ItemBlockSpecial', 'Lnet/minecraft/block/Block;', 'getBlockRaw'],
    [transform.ItemStackTransformer, 'net/minecraft/item/ItemStack', 'Lnet/minecraft/item/Item;', 'getItemRaw'],
    [transform.PotionEffectTransformer, 'net/minecraft/potion/PotionEffect', 'Lnet/minecraft/potion/Potion;', 'getPotionRaw']
  ];
  for (const [Transformer, owner, type, bypass] of configurations) {
    const bytes = redirectFixture(owner, type, bypass), transformer = new Transformer();
    assert.strictEqual(transformer.transform('unrelated', 'unrelated', bytes), bytes);
    const mapped = parse(Buffer.from(transformer.transform(owner, owner, bytes)));
    const method = name => mapped.methods.find(m => m.name === name).insns[1];
    assert.equal(method(bypass).op, 0xb4); assert.equal(method('getValue').op, 0xb4);
    assert.equal(method('useValue').op, 0xb6); assert.equal(method('useValue').ref.name, 'getValue');
    assert.equal(parse(bytes).methods.at(-1).insns[1].op, 0xb4);
  }
});

test('marker and sound source transformers make idempotent structural classfile edits', () => {
  const owner = 'paulscode/sound/Source', base = build(owner, [], []);
  const sound = new transform.SoundEngineFixTransformer();
  const soundBytes = sound.transform(owner, owner, base);
  assert.deepEqual(parse(Buffer.from(soundBytes)).fields.map(field => [field.name, field.desc]), [['removed', 'Z']]);
  assert.strictEqual(sound.transform(owner, owner, soundBytes), soundBytes);
  const marker = new transform.MarkerTransformer('paulscode.sound.Source example/Marker,example/Other # comment');
  const marked = marker.transform(owner, owner, soundBytes);
  assert.deepEqual(parse(Buffer.from(marked)).interfaces, ['example/Marker', 'example/Other']);
  assert.strictEqual(marker.transform(owner, owner, marked), marked);
  const annotated = build('example/Annotated', [utf('RuntimeVisibleAnnotations'), utf('Lnet/minecraftforge/fml/common/asm/ReobfuscationMarker;')], [],
    [cat(u2(6), u4(6), u2(1), u2(7), u2(0))]);
  assert.equal(transform.ReobfuscationMarker.isPresent(annotated), true);
  assert.equal(transform.ReobfuscationMarker.isPresent(base), false);
});

test('SRG inheritance, field type changes and lambda SAM remapping are applied by the adapter', () => {
  const remapper = new transform.FMLDeobfuscatingRemapper([
    'CL: a net/minecraft/Thing', 'CL: b net/minecraft/Other', 'CL: iface example/Action',
    'FD: a/f net/minecraft/Thing/field_0', 'MD: iface/a ()V example/Action/runMapped ()V'
  ].join('\n'), { parents: owner => owner === 'child' ? ['a'] : [], staticFieldType: () => 'La;' });
  assert.equal(remapper.mapFieldName('child', 'f'), 'field_0');
  const adapter = new transform.FMLRemappingAdapter(remapper);
  assert.deepEqual(adapter.mapField({ owner: 'a', name: 'f', desc: 'Lb;', op: 'GETSTATIC' }),
    { owner: 'net/minecraft/Thing', name: 'field_0', desc: 'Lnet/minecraft/Thing;', op: 'GETSTATIC' });
  assert.equal(adapter.mapLambda({ name: 'a', desc: '()Liface;', sam: '()V', bootstrap: 'java/lang/invoke/LambdaMetafactory' }).name, 'runMapped');
  let observed;
  const transformer = new transform.DeobfuscationTransformer(remapper, (bytes, mapping) => { observed = mapping; return bytes; });
  const bytes = Uint8Array.of(1);
  assert.strictEqual(transformer.transform('java.lang.String', null, bytes), bytes); assert.equal(observed, undefined);
  transformer.transform('example.Mod', null, bytes); assert.ok(observed instanceof transform.FMLRemappingAdapter);
  assert.equal(transformer.unmapClassName('net.minecraft.Thing$Nested'), 'a$Nested');
});

test('Forge core plugin injects launch state and hosted sanity policy rejects unverified live client provenance', () => {
  const plugin = new transform.FMLForgePlugin(); plugin.injectData(new Map([['runtimeDeobfuscationEnabled', true], ['coremodLocation', '/forge.jar']]));
  assert.equal(plugin.getModContainerClass(), 'net.minecraftforge.common.ForgeModContainer');
  assert.equal(plugin.forgeLocation, '/forge.jar'); assert.equal(plugin.RUNTIME_DEOBF, true);
  const calls = [];
  let verified = [];
  const check = new transform.FMLSanityChecker({ side: 'CLIENT', setupPatches: side => calls.push(side),
    setupRemapper: (...args) => calls.push(args), warn: text => calls.push(text),
    verifiedFingerprints: source => source === 'minecraft' ? verified : ['e3c3d50c7c986df74c645c0ac54639741c90a557'] });
  check.injectData({ runtimeDeobfuscationEnabled: true, mcLocation: '/game', classLoader: 'loader', deobfuscationFileName: 'mapping' });
  assert.deepEqual(calls, ['CLIENT', ['/game', 'loader', 'mapping']]);
  assert.throws(() => check.call(), /could not be verified/);
  verified = ['cd99959656f753dc28d863b46769f7f8fbaefcfc']; assert.equal(check.call(), null);
});
