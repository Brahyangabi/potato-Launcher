#!/usr/bin/env node
/**
 * The runtime pieces a mod's code leans on, tested on their own.
 *
 * These are not the interesting part of the port, which is why they matter: a mod
 * calls `Map.put`, `String.format`, `new ResourceLocation(...)` and an enum
 * constant the way it calls its own methods, and if any of them is subtly wrong the
 * failure surfaces somewhere else entirely (a config that reads back as defaults, a
 * HUD handler that returns early). Each check here is a behaviour a mod could rely
 * on, not an implementation detail.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const srgModule = require('../tools/forgejs/symbols/srg');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { createClientBindings } = require('../tools/forgejs/forge/client');

const ROOT = path.join(__dirname, '..');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const runtime = createRuntime({ loadedMods: [] });
const call = (owner, name, desc, args, receiver, kind) => runtime.invoke({
    owner, name, desc, args: args || [], receiver, kind: kind || (receiver !== undefined ? 'invokevirtual' : 'invokestatic')
});

{
    const native = createClientBindings({ srg: srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8')) });
    const specialRuntime = createRuntime({ client: native });
    let nativeFocus = 0, virtualFocus = 0;
    native.mount('net.minecraft.client.gui.GuiTextField', 'setFocused', (receiver, focused) => { nativeFocus++; receiver.$isFocused = focused; });
    const field = { $jar: 'fixture.GuiTextField', $isFocused: 0, $setFocused() { virtualFocus++; } };
    const screen = { $guiLeft: 42, $guiTop: 17, $xSize: 176, $ySize: 166, $mc1: {}, $width7: 427, $height10: 240 };
    const inventory = 'net.minecraft.client.renderer.InventoryEffectRenderer';
    check('inventory effect renderer geometry comes from its native GuiContainer fields',
        call(inventory, 'getGuiLeft', '()I', [], screen) === 42 && call(inventory, 'getGuiTop', '()I', [], screen) === 17 &&
        call(inventory, 'getXSize', '()I', [], screen) === 176 && call(inventory, 'getYSize', '()I', [], screen) === 166);
    check('inventory effect renderer inherits native GuiScreen field spellings', specialRuntime.getField(screen, 'field_146297_k', 'Lnet/minecraft/client/Minecraft;', inventory) === screen.$mc1 && specialRuntime.getField(screen, 'width', 'I', inventory) === 427 && specialRuntime.getField(screen, 'height', 'I', inventory) === 240);
    const colorField = { $enabledColor: 0 };
    const colorResult = specialRuntime.invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.gui.GuiTextField', name: 'func_146193_g', desc: '(I)V', receiver: colorField, args: [0xff112233] });
    check('JEI search text color updates the native GuiTextField backing field', colorResult === undefined && colorField.$enabledColor === (0xff112233 | 0));
    const cameraModel = {}, camera = 'net.minecraftforge.client.ForgeHooksClient';
    check('Forge camera transforms leaves vanilla native baked models unchanged', call(camera, 'handleCameraTransforms', '(Lnet/minecraft/client/renderer/block/model/IBakedModel;Lnet/minecraft/client/renderer/block/model/ItemCameraTransforms$TransformType;Z)Lnet/minecraft/client/renderer/block/model/IBakedModel;', [cameraModel, null, false]) === cameraModel);
    const model = {}, stack = {}, modelCalls = [];
    native.mount('net.minecraft.client.renderer.RenderItem', 'renderItem0', (receiver, ...args) => { modelCalls.push([receiver, ...args]); });
    const renderer = { $itemModelMesher: {} };
    specialRuntime.invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.renderer.RenderItem', name: 'func_191961_a', desc: '(Lnet/minecraft/client/renderer/block/model/IBakedModel;Lnet/minecraft/item/ItemStack;)V', receiver: renderer, args: [model, stack] });
    check('JEI RenderItem model overload delegates to the native item/model renderer', modelCalls.length === 1 && modelCalls[0][0] === renderer && modelCalls[0][1] === stack && modelCalls[0][2] === model);
    check('vanilla Item font renderer defaults to null so JEI falls back to Minecraft', call('net.minecraft.item.Item', 'getFontRenderer', '(Lnet/minecraft/item/ItemStack;)Lnet/minecraft/client/gui/FontRenderer;', [stack], {}) === null);
    const boxed = [];
    const nativeFontRuntime = createRuntime({ srg: srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8')), nativeArgument: (type, value) => { boxed.push([type, value]); return { $characters: { data: [value.charCodeAt(0)] } }; } });
    class NativeFont {}
    NativeFont.$meta = {};
    const font = new NativeFont(), drawn = [];
    font.$drawString = function (text, x, y, color, shadow) { drawn.push([text, x, y, color, shadow]); };
    nativeFontRuntime.invoke({ owner: 'net.minecraft.client.gui.FontRenderer', name: 'func_175065_a', desc: '(Ljava/lang/String;FFIZ)I', receiver: font, args: ['x', 1, 2, 3, 1], kind: 'invokevirtual' });
    check('native FontRenderer virtual draws box JVM strings before TeaVM reads them', boxed.length === 1 && boxed[0][0] === 'Ljava/lang/String;' && drawn[0][0].$characters.data[0] === 120 && drawn[0][4] === 1);
    const glOwner = 'net.minecraft.client.renderer.GlStateManager', glCalls = [];
    native.mount(glOwner, 'blendFunc', (_, ...args) => glCalls.push(['blend', ...args]));
    native.mount(glOwner, 'tryBlendFuncSeparate', (_, ...args) => glCalls.push(['separate', ...args]));
    const factor = (kind, name) => specialRuntime.getStatic(glOwner + '$' + kind + 'Factor', name, 'Lnet/minecraft/client/renderer/GlStateManager$' + kind + 'Factor;');
    const source = factor('Source', 'SRC_ALPHA'), dest = factor('Dest', 'ONE_MINUS_SRC_ALPHA'), one = factor('Source', 'ONE'), zero = factor('Dest', 'ZERO');
    const sref = 'Lnet/minecraft/client/renderer/GlStateManager$SourceFactor;', dref = 'Lnet/minecraft/client/renderer/GlStateManager$DestFactor;';
    specialRuntime.invoke({ kind: 'invokestatic', owner: glOwner, name: 'func_187428_a', desc: '(' + sref + dref + sref + dref + ')V', args: [source, dest, one, zero] });
    specialRuntime.invoke({ kind: 'invokestatic', owner: glOwner, name: 'func_187401_a', desc: '(' + sref + dref + ')V', args: [source, dest] });
    check('vanilla GlStateManager blend enums retain identities and delegate their GL factors', source === factor('Source', 'SRC_ALPHA') && source.name() === 'SRC_ALPHA' && source.factor === 770 && glCalls[0].join(',') === 'separate,770,771,1,0' && glCalls[1].join(',') === 'blend,770,771');
    const mesher = renderer.$itemModelMesher;
    check('native RenderItem exposes its backing ItemModelMesher for JEI',
        call('net.minecraft.client.renderer.RenderItem', 'func_175037_a', '()Lnet/minecraft/client/renderer/ItemModelMesher;', [], renderer) === mesher);
    specialRuntime.invoke({ kind: 'invokespecial', owner: 'net.minecraft.client.gui.GuiTextField', name: 'func_146195_b', desc: '(Z)V', receiver: field, args: [1] });
    specialRuntime.invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.gui.GuiTextField', name: 'func_146195_b', desc: '(Z)V', receiver: field, args: [0] });
    check('explicit native superclass calls bypass the JAR virtual GUI slot', nativeFocus === 1 && field.$isFocused === 1 && virtualFocus === 1);
    const maps = 'com.google.common.collect.Maps';
    const original = call(maps, 'newLinkedHashMap', '()Ljava/util/LinkedHashMap;');
    original.put('second', 2);
    original.put('first', 1);
    const copied = call(maps, 'newLinkedHashMap', '(Ljava/util/Map;)Ljava/util/LinkedHashMap;', [original]);
    original.remove('first');
    check('Guava linked map copy is independent and preserves iteration order',
        JSON.stringify([...copied.map]) === JSON.stringify([['second', 2], ['first', 1]]) && original.size() === 1);
    require('node:assert/strict').throws(() => call(maps, 'newHashMapWithExpectedSize', '(I)Ljava/util/HashMap;', [-1]),
        { $throwable: 'java.lang.IllegalArgumentException' });
    const color = {};
    const rarity = { $javaClass: 'net.minecraft.item.EnumRarity', $rarityColor: color, $rarityName: 'Rare' };
    const type = 'net.minecraftforge.common.IRarity';
    check('vanilla rarity constants expose their Forge interface without replacing identity', runtime.isInstance(rarity, type) &&
        !runtime.isInstance({}, type) && call(type, 'getColor', '()Lnet/minecraft/util/text/TextFormatting;', [], rarity) === color &&
        call(type, 'getName', '()Ljava/lang/String;', [], rarity) === 'Rare');
}

{
    const assert = require('node:assert/strict');
    check('Integer.compare is signed and does not subtract overflowing values', call('java.lang.Integer', 'compare', '(II)I', [-2147483648, 2147483647]) === -1 && call('java.lang.Integer', 'compare', '(II)I', [1, 1]) === 0);
    const token = call('java.lang.Class', 'forName', '(Ljava/lang/String;)Ljava/lang/Class;', ['java.lang.String']);
    check('assertions are disabled for hosted classes by default', call('java.lang.Class', 'desiredAssertionStatus', '()Z', [], token) === false);
    const fastChars = 'it.unimi.dsi.fastutil.chars.', fastInts = 'it.unimi.dsi.fastutil.ints.';
    const chars = runtime.newObject(fastChars + 'Char2ObjectOpenHashMap'); runtime.construct(chars, fastChars + 'Char2ObjectOpenHashMap', '()V', []);
    const cmap = chars.$instance; cmap.put(97, 'a'); cmap.put(98, 'b');
    const intSet = runtime.newObject(fastInts + 'IntOpenHashSet'); runtime.construct(intSet, fastInts + 'IntOpenHashSet', '(I)V', [2]);
    const set = intSet.$instance; set.add(3); set.add(1); set.add(3);
    check('fastutil char maps and int sets preserve primitive keys and Java return types', cmap.get(97) === 'a' && cmap.get(99) === null && cmap.entrySet().iterator().next().getKey().charValue() === 97 && [...cmap.values()].join(',') === 'a,b' && set.iterator().nextInt() === 3 && set.toIntArray().join(',') === '3,1' && set.$javaClass === fastInts + 'IntOpenHashSet');
    const intList = runtime.newObject(fastInts + 'IntArrayList'); runtime.construct(intList, fastInts + 'IntArrayList', '(I)V', [2]);
    intList.$instance.add(4); intList.$instance.add(3);
    check('fastutil set addAll accepts an IntList despite its set(index,value) method', set.addAll(intList.$instance) && set.contains(4) && set.contains(3));
    check('fastutil retainAll and removeAll iterate lists without confusing set(index,value)', set.retainAll(intList.$instance) && !set.contains(1) && set.removeAll(intList.$instance) && set.isEmpty());
    const collectionList = new runtime.jdkClasses['java.util.ArrayList']();
    const listInput = { iterator() { return new runtime.jdkClasses['java.util.ArrayList']([3, 4]).iterator(); } };
    check('Java list addAll accepts an iterator-only collection and returns whether it changed', collectionList.addAll(listInput) && JSON.stringify(collectionList.items) === '[3,4]' && !collectionList.addAll({ iterator() { return new runtime.jdkClasses['java.util.ArrayList']().iterator(); } }));
    check('Java list removeAll accepts an iterator-only collection', collectionList.removeAll(listInput) && collectionList.isEmpty());
    const identityBacking = new runtime.jdkClasses['java.util.IdentityHashMap']();
    const backed = call('java.util.Collections', 'newSetFromMap', '(Ljava/util/Map;)Ljava/util/Set;', [identityBacking]);
    check('Collections.newSetFromMap is a live set view over an empty map', backed.add('a') && !backed.add('a') && identityBacking.get('a') === true && backed.contains('a') && backed.remove('a') && !identityBacking.containsKey('a'));
    identityBacking.put('x', true);
    assert.throws(() => call('java.util.Collections', 'newSetFromMap', '(Ljava/util/Map;)Ljava/util/Set;', [identityBacking]), { $throwable: 'java.lang.IllegalArgumentException' });
    const readonlySource = new runtime.jdkClasses['java.util.ArrayList']([8, 9]);
    const readonlyList = call('java.util.Collections', 'unmodifiableList', '(Ljava/util/List;)Ljava/util/List;', [readonlySource]);
    const copied = new runtime.jdkClasses['java.util.ArrayList']();
    call('java.util.List', 'addAll', '(Ljava/util/Collection;)Z', [readonlyList], copied);
    check('Java List.addAll copies the contents of a runtime unmodifiable collection wrapper', JSON.stringify(copied.items) === '[8,9]');
    const dequeHolder = runtime.newObject('java.util.ArrayDeque'); runtime.construct(dequeHolder, 'java.util.ArrayDeque', '(I)V', [128]); const deque = dequeHolder.$instance;
    call('java.util.ArrayDeque', 'add', '(Ljava/lang/Object;)Z', ['a'], deque); call('java.util.ArrayDeque', 'add', '(Ljava/lang/Object;)Z', ['b'], deque);
    check('ArrayDeque supports FIFO remove and rejects null', call('java.util.ArrayDeque', 'remove', '()Ljava/lang/Object;', [], deque) === 'a' && deque.poll() === 'b' && deque.poll() === null && runtime.isInstance(deque, 'java.util.Deque'));
    assert.throws(() => deque.add(null), { $throwable: 'java.lang.NullPointerException' });
    const duration = call('java.time.Duration', 'ofHours', '(J)Ljava/time/Duration;', [2n]);
    check('java.time.Duration converts long hours and seconds to milliseconds', call('java.time.Duration', 'toMillis', '()J', [], duration) === 7200000n && call('java.time.Duration', 'ofSeconds', '(J)Ljava/time/Duration;', [3n]).toMillis() === 3000n);
    const setA = new runtime.jdkClasses['java.util.HashSet'](); setA.add('a'); setA.add('b');
    const setB = new runtime.jdkClasses['java.util.HashSet'](); setB.add('b'); setB.add('a');
    check('Java Set.equals compares contents independent of insertion order', call('java.util.Set', 'equals', '(Ljava/lang/Object;)Z', [setB], setA) && setA.hashCode() === setB.hashCode());
    const empty = call(fastChars + 'Char2ObjectMaps', 'emptyMap', '()Lit/unimi/dsi/fastutil/chars/Char2ObjectMap;');
    assert.throws(() => empty.put(99, 'c'), { $throwable: 'java.lang.UnsupportedOperationException' });
    const nonNull = { values: [3, 1, 2], iterator() { return new runtime.jdkClasses['java.util.ArrayList'](this.values).iterator(); }, set(index, value) { this.values[index] = value; } };
    call('net.minecraft.util.NonNullList', 'sort', '(Ljava/util/Comparator;)V', [{ compare: (a, b) => a - b }], nonNull);
    check('NonNullList default sorting invokes the comparator and writes back through List.set', JSON.stringify(nonNull.values) === '[1,2,3]');
    const mapDesc = 'Ljava/util/Map;', obj = 'Ljava/lang/Object;';
    const collections = (name, desc, ...args) => call('java.util.Collections', name, desc, args);
    const singleton = collections('singletonMap', '(' + obj.repeat(2) + ')' + mapDesc, null, null);
    check('Collections.singletonMap supports a null key and null value without losing presence',
        singleton.size() === 1 && singleton.containsKey(null) && singleton.get(null) === null);
    assert.throws(() => singleton.entrySet().iterator().next().setValue('x'), /UnsupportedOperationException/);
    assert.throws(() => collections('singletonList', '(' + obj + ')Ljava/util/List;', 'x').add('y'), /UnsupportedOperationException/);
    assert.throws(() => collections('emptySet', '()Ljava/util/Set;').add('x'), /UnsupportedOperationException/);
    const backing = new runtime.jdkClasses['java.util.HashMap']();
    const view = collections('unmodifiableMap', '(' + mapDesc + ')' + mapDesc, backing);
    const map = (name, desc, ...args) => call('java.util.Map', name, desc, args, view);
    const keys = map('keySet', '()Ljava/util/Set;');
    const entries = map('entrySet', '()Ljava/util/Set;');
    backing.put('key', 5);
    const cursor = call('java.util.Set', 'iterator', '()Ljava/util/Iterator;', [], entries);
    const entry = cursor.next();
    check('unmodifiable maps and previously acquired views observe backing writes', runtime.isInstance(view, 'java.util.Map') &&
        map('get', '(' + obj + ')' + obj, 'key') === 5 && call('java.util.Set', 'size', '()I', [], keys) === 1 &&
        entry.getKey() === 'key' && entry.getValue() === 5);
    assert.throws(() => map('putIfAbsent', '(' + obj.repeat(2) + ')' + obj, 'other', 7), /UnsupportedOperationException/);
    assert.throws(() => entry.setValue(7), /UnsupportedOperationException/);
    assert.throws(() => cursor.remove(), /UnsupportedOperationException/);
    const item = { func_77619_b: () => 9, canApplyAtEnchantingTable: undefined };
    const stack = { func_77973_b: () => item };
    const enchantment = { $type3: { func_77557_a: candidate => candidate === item } };
    const stackDesc = 'Lnet/minecraft/item/ItemStack;';
    check('Forge enchantment defaults delegate to vanilla enchantability and the enchantment type',
        call('net.minecraft.item.Item', 'getItemEnchantability', '(' + stackDesc + ')I', [stack], item) === 9 &&
        call('net.minecraft.item.Item', 'isBookEnchantable', '(' + stackDesc.repeat(2) + ')Z', [stack, {}], item) &&
        call('net.minecraft.enchantment.Enchantment', 'canApplyAtEnchantingTable', '(' + stackDesc + ')Z', [stack], enchantment));
}

{
    const { HoverChecker } = require('../tools/forgejs/forge/gui/hover-checker');
    let now = 100;
    const region = new HoverChecker([10, 20, 30, 40, 5], () => now);
    const first = region.checkHover(30, 20);
    now += 5;
    const elapsed = region.checkHover(30, 20);
    const disabled = region.checkHover(30, 20, false);
    check('HoverChecker uses inclusive bounds, waits, and resets when hover is disabled',
        !first && elapsed && !disabled && !region.checkHover(30, 20));
    const button = { x: 0, y: 0, width: 4, height: 4, visible: true };
    const checkButton = new HoverChecker([button, 0], () => now);
    button.x = 10;
    check('HoverChecker follows button movement and visibility', !checkButton.checkHover(0, 0) &&
        checkButton.checkHover(10, 0) && !(button.visible = false) && !checkButton.checkHover(10, 0));
    const owner = 'net.minecraftforge.fml.client.config.HoverChecker';
    const child = { $jar: 'fixture.HoverChild', $fields: new Map() };
    runtime.construct(child, owner, '(IIIII)V', [0, 4, 0, 4, 0]);
    check('HoverChecker initializes its runtime state on JAR subclasses', child.checkHover(2, 2) && !child.checkHover(5, 2));
}

{
    const assert = require('node:assert/strict');
    const { Builder } = require('../tools/forgejs/forge/immutable-table');
    const tableBuilder = new Builder().put('z', 'b', 1).put('a', 'c', 2).put('a', 'a', 3);
    tableBuilder.rowCompare = tableBuilder.columnCompare = (a, b) => a.localeCompare(b);
    const table = tableBuilder.build();
    tableBuilder.put('z', 'a', 4);
    check('ImmutableTable snapshots cells, sorts both axes, and reads in both directions',
        JSON.stringify(table.rowKeySet().toArray()) === '["a","z"]' &&
        JSON.stringify(table.columnKeySet().toArray()) === '["a","b","c"]' &&
        table.size() === 3 && table.row('z').get('b') === 1 && table.column('a').get('a') === 3 && table.get('z', 'a') === null);
    assert.throws(() => table.column('a').put('a', 9), /UnsupportedOperationException/);
    assert.throws(() => tableBuilder.put('a', 'a', 5).build(), { $throwable: 'java.lang.IllegalArgumentException' });
    assert.throws(() => new Builder().put('r', null, 1), { $throwable: 'java.lang.NullPointerException' });
    const guava = 'com.google.common.collect.Immutable';
    const list = guava + 'List', set = guava + 'Set';
    const desc = name => 'L' + name.replace(/\./g, '/') + ';';
    const listBuilder = call(list, 'builder', '()' + desc(list + '$Builder'));
    call(list + '$Builder', 'add', '([Ljava/lang/Object;)' + desc(list + '$Builder'), [['a', 'b']], listBuilder);
    const snapshot = listBuilder.build();
    listBuilder.add('c');
    const cursor = snapshot.listIterator(1);
    check('Guava list builders snapshot, and iterators traverse in both directions',
        snapshot.size() === 2 && cursor.previous() === 'a' && cursor.next() === 'a' && cursor.next() === 'b' && !cursor.hasNext());
    assert.throws(() => cursor.remove(), { $throwable: 'java.lang.UnsupportedOperationException' });
    assert.throws(() => snapshot.get(2), { $throwable: 'java.lang.IndexOutOfBoundsException' });
    const unique = call(set, 'copyOf', '([Ljava/lang/Object;)' + desc(set), [['b', 'a', 'b']]);
    check('Guava set copy deduplicates in encounter order and exposes a read-only list',
        JSON.stringify(unique.asList().toArray()) === '["b","a"]' && runtime.isInstance(unique, guava + 'Collection'));
    assert.throws(() => call(set, 'copyOf', '([Ljava/lang/Object;)' + desc(set), [[null]]), { $throwable: 'java.lang.NullPointerException' });
    const object = { $javaClass: 'fixture.Example' };
    const id = call('java.lang.System', 'identityHashCode', '(Ljava/lang/Object;)I', [object]);
  check('Object.toString uses the Java class name and stable identity hash',
      call('java.lang.Object', 'toString', '()Ljava/lang/String;', [], object) === 'fixture.Example@' + id.toString(16));
  class NativeFormatting {}
  NativeFormatting.$meta = { name: 'net.minecraft.util.text.TextFormatting' };
  const formattingClient = createClientBindings({ srg: srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8')) });
  formattingClient.mount('net.minecraft.util.text.TextFormatting', 'toString', () => '§r');
  const formattingRuntime = createRuntime({ client: formattingClient });
  check('Object.toString dispatches to a native subclass override such as TextFormatting',
      formattingRuntime.invoke({ kind: 'invokevirtual', owner: 'java.lang.Object', name: 'toString', desc: '()Ljava/lang/String;', receiver: new NativeFormatting(), args: [] }) === '§r');
}

{
    const assert = require('node:assert/strict');
    const { EventBus, SubscribeEvent } = require('../tools/forgejs/eventbus');
    const local = createRuntime();
    const worldPrefix = 'net.minecraftforge.event.world.';
    const livingPrefix = 'net.minecraftforge.event.entity.living.';
    const base = 'net.minecraftforge.fml.common.eventhandler.Event';
    const w = 'Lnet/minecraft/world/World;', posType = 'Lnet/minecraft/util/math/BlockPos;';
    const stateType = 'Lnet/minecraft/block/state/IBlockState;', blockArgs = w + posType + stateType;
    const c = 'Lnet/minecraft/world/chunk/Chunk;', list = 'Ljava/util/List;';
    const make = (type, parameters, ...args) => {
        const holder = local.newObject(type);
        local.construct(holder, type, '(' + parameters + ')V', args);
        return holder.$instance;
    };
    const pos = {}, state = {}, world = { func_180495_p: target => target === pos ? state : null };
    const chunk = { func_177412_p: () => world, func_76632_l: () => pos }, data = {}, player = {};
    const chunkEvent = make(worldPrefix + 'ChunkDataEvent$Load', c + 'Lnet/minecraft/nbt/NBTTagCompound;', chunk, data);
    const fromPos = make(worldPrefix + 'ChunkWatchEvent$Watch', 'Lnet/minecraft/util/math/ChunkPos;Lnet/minecraft/entity/player/EntityPlayerMP;', pos, player);
    const fromChunk = make(worldPrefix + 'ChunkWatchEvent$UnWatch', c + 'Lnet/minecraft/entity/player/EntityPlayerMP;', chunk, player);
    check('chunk event inheritance and both watch overloads preserve the upstream payloads',
        local.isInstance(chunkEvent, worldPrefix + 'WorldEvent') && chunkEvent.getWorld() === world && chunkEvent.getChunk() === chunk &&
        chunkEvent.getData() === data && fromPos.getChunk() === pos && fromPos.getChunkInstance() === null &&
        fromChunk.getChunk() === pos && fromChunk.getChunkInstance() === chunk);
    const bus = new EventBus(), observed = [];
    const listener = { world: event => observed.push(event.getWorld()), all: event => observed.push(event) };
    SubscribeEvent(listener, 'world', local.eventType(worldPrefix + 'WorldEvent'));
    SubscribeEvent(listener, 'all', local.eventType(base));
    bus.register(listener);
    check('posting a chunk event also invokes WorldEvent and root Event subscribers', !bus.post(chunkEvent) &&
        observed[0] === world && observed[1] === chunkEvent);
    bus.unregister(listener);
    const listType = local.jdkClasses['java.util.ArrayList'];
    const original = new listType([state]);
    const spawns = make(worldPrefix + 'WorldEvent$PotentialSpawns', w + 'Lnet/minecraft/entity/EnumCreatureType;' + posType + list,
        world, {}, pos, original);
    spawns.getList().clear();
    const explosion = { func_180343_e: () => original };
    const detonate = make(worldPrefix + 'ExplosionEvent$Detonate', w + 'Lnet/minecraft/world/Explosion;' + list, world, explosion, original);
    const start = make(worldPrefix + 'ExplosionEvent$Start', w + 'Lnet/minecraft/world/Explosion;', world, explosion);
    const collision = make(worldPrefix + 'GetCollisionBoxesEvent', w + 'Lnet/minecraft/entity/Entity;Lnet/minecraft/util/math/AxisAlignedBB;' + list,
        world, null, pos, original);
    check('spawn list is copied while explosion and collision lists remain mutable references', original.size() === 1 &&
        spawns.getList().isEmpty() && spawns.isCancelable() && start.isCancelable() && !detonate.isCancelable() &&
        detonate.getAffectedBlocks() === original && detonate.getAffectedEntities() === original && collision.getCollisionBoxesList() === original);
    assert.throws(() => detonate.setCanceled(true), { $throwable: 'java.lang.UnsupportedOperationException' });
    const fluid = make(worldPrefix + 'BlockEvent$FluidPlaceBlockEvent', w + posType.repeat(2) + stateType, world, pos, pos, {});
    fluid.setNewState(data);
    const crop = make(worldPrefix + 'BlockEvent$CropGrowEvent$Pre', blockArgs, world, pos, state);
    const allow = local.getStatic(base + '$Result', 'ALLOW', '');
    local.invoke({ kind: 'invokevirtual', owner: base, name: 'setResult', desc: '(Lnet/minecraftforge/fml/common/eventhandler/Event$Result;)V',
        receiver: crop, args: [allow] });
    const rebound = local.invoke({ kind: 'invokevirtual', owner: worldPrefix + 'BlockEvent$CropGrowEvent$Pre', name: 'getResult',
        desc: '()Lnet/minecraftforge/fml/common/eventhandler/Event$Result;', receiver: crop });
    check('block event mutations retain original state and keep a typed result when called on a subclass',
        fluid.getOriginalState() === state && fluid.getNewState() === data && crop.hasResult() && !crop.isCancelable() && rebound === allow);
    const note = worldPrefix + 'NoteBlockEvent';
    const played = make(note + '$Play', blockArgs + 'II', world, pos, state, 14, -1);
    const high = local.getStatic(note + '$Octave', 'HIGH', '');
    assert.throws(() => played.setNote(played.getNote(), high), { $throwable: 'java.lang.IllegalArgumentException' });
    played.setNote(local.getStatic(note + '$Note', 'F_SHARP', ''), high);
    const changed = make(note + '$Change', blockArgs + 'II', world, pos, state, 24, 1);
    check('note events map pitch and octave, enforce high F-sharp and default bad instruments to piano',
        played.getVanillaNoteId() === 24 && played.getInstrument().name() === 'PIANO' && changed.getOldOctave() === high && changed.getNote().name() === 'G');
    const entity = {}, cause = {};
    const living = 'Lnet/minecraft/entity/EntityLivingBase;', source = 'Lnet/minecraft/util/DamageSource;';
    const damage = make(livingPrefix + 'LivingDamageEvent', living + source + 'F', entity, cause, 7);
    const attack = make(livingPrefix + 'LivingAttackEvent', living + source + 'F', entity, cause, 7);
    const death = make(livingPrefix + 'LivingDeathEvent', living + source, entity, cause);
    const heal = make(livingPrefix + 'LivingHealEvent', living + 'F', entity, 4);
    damage.setAmount(2); heal.setAmount(3); damage.setCanceled(true);
    check('living event family preserves source, cancellation, and mutation only on adjustable amounts',
        damage.getEntity() === entity && damage.getEntityLiving() === entity && damage.getAmount() === 2 && damage.isCanceled() &&
        attack.getAmount() === 7 && attack.setAmount === undefined && death.getSource() === cause && heal.getAmount() === 3);
    const canUpdate = make('net.minecraftforge.event.entity.EntityEvent$CanUpdate', 'Lnet/minecraft/entity/Entity;', entity);
    check('entity updates can be allowed without an event-result contract', !canUpdate.getCanUpdate() && !canUpdate.hasResult());
    canUpdate.setCanUpdate(true);
    assert.equal(canUpdate.getCanUpdate(), true);
    const pp = 'net.minecraftforge.event.entity.player.', pe = pp + 'PlayerEvent';
    const pl = 'Lnet/minecraft/entity/player/EntityPlayer;', itemStack = 'Lnet/minecraft/item/ItemStack;';
    const hand = 'Lnet/minecraft/util/EnumHand;', entityRef = 'Lnet/minecraft/entity/Entity;';
    const bow = {}, usedHand = {}, arrowAction = {};
    const loose = make(pp + 'ArrowLooseEvent', pl + itemStack + w + 'IZ', player, bow, world, 12, true);
    const nock = make(pp + 'ArrowNockEvent', pl + itemStack + hand + w + 'Z', player, bow, usedHand, world, false);
    assert.equal(nock.getAction(), null);
    nock.setAction(arrowAction);
    loose.setCharge(4);
    const events = new EventBus(), seen = [];
    const sub = { onPlayer(e) { seen.push(e.getEntityPlayer()); if (e.isCancelable()) e.setCanceled(true); } };
    SubscribeEvent(sub, 'onPlayer', local.eventType(pe));
    events.register(sub);
    check('bow events preserve mutable charge and action and dispatch to PlayerEvent with Forge cancellation',
        events.post(loose) && !events.post(nock) && seen.length === 2 && seen.every(e => e === player) &&
        loose.getCharge() === 4 && loose.hasAmmo() && nock.getHand() === usedHand && nock.getAction() === arrowAction &&
        local.isInstance(loose, livingPrefix + 'LivingEvent'));
    const speed = make(pe + '$BreakSpeed', pl + stateType + 'F' + posType, player, state, 3, pos);
    speed.setNewSpeed(1.1);
    const visibility = make(pe + '$Visibility', pl, player);
    visibility.modifyVisibility(0.5); visibility.modifyVisibility(0.25);
    const directory = new local.files.File('/players');
    const load = make(pe + '$LoadFromFile', pl + 'Ljava/io/File;Ljava/lang/String;', player, directory, 'uuid');
    check('nested player events retain original speed, multiply visibility, and derive the player file path',
        speed.getOriginalSpeed() === 3 && speed.getNewSpeed() === Math.fround(1.1) && speed.getPos() === pos &&
        visibility.getVisibilityModifier() === 0.125 && load.getPlayerFile('dat').getPath() === '/players/uuid.dat');
    const tooltip = make(pp + 'ItemTooltipEvent', itemStack + pl + list + 'Lnet/minecraft/client/util/ITooltipFlag;', bow, null, original, state);
    const opened = make(pp + 'PlayerContainerEvent$Open', pl + 'Lnet/minecraft/inventory/Container;', player, data);
    const hit = make(pp + 'AttackEntityEvent', pl + entityRef, player, entity);
    const pickup = make(pp + 'PlayerPickupXpEvent', pl + 'Lnet/minecraft/entity/item/EntityXPOrb;', player, entity);
    const spawn = make(pp + 'PlayerSetSpawnEvent', pl + posType + 'Z', player, null, true);
    const destroyed = make(pp + 'PlayerDestroyItemEvent', pl + itemStack + hand, player, bow, null);
    const advancement = make(pp + 'AdvancementEvent', pl + 'Lnet/minecraft/advancements/Advancement;', player, data);
    const fall = make(pp + 'PlayerFlyableFallEvent', pl + 'FF', player, 4, 1);
    fall.setMultiplier(0.5); fall.setDistance(3);
    check('player payloads cover nullable tooltip and spawn fields, containers, attacks, XP, destruction, advancements and flight',
        tooltip.getEntityPlayer() === null && tooltip.getToolTip() === original && tooltip.getFlags() === state &&
        opened.getContainer() === data && local.isInstance(opened, pp + 'PlayerContainerEvent') && hit.isCancelable() && hit.getTarget() === entity &&
        pickup.isCancelable() && pickup.getOrb() === entity && spawn.isCancelable() && spawn.isForced() && spawn.getNewSpawn() === null &&
        destroyed.getHand() === null && destroyed.getOriginal() === bow && advancement.getAdvancement() === data &&
        !fall.isCancelable() && fall.getDistance() === 3 && fall.getMultiplier() === 0.5);

    const ep = 'net.minecraftforge.event.entity.';
    const eventBatch = {
        '': 'EntityJoinWorldEvent EntityMobGriefingEvent EntityMountEvent EntityStruckByLightningEvent EntityTravelToDimensionEvent PlaySoundAtEntityEvent ProjectileImpactEvent ThrowableImpactEvent',
        'item.': 'ItemEvent ItemExpireEvent ItemTossEvent',
        'minecart.': 'MinecartEvent MinecartCollisionEvent MinecartInteractEvent MinecartUpdateEvent',
        'living.': 'AnimalTameEvent EnderTeleportEvent LivingDestroyBlockEvent LivingDropsEvent LivingEntityUseItemEvent LivingEquipmentChangeEvent LivingExperienceDropEvent LivingFallEvent LivingHurtEvent LivingKnockBackEvent LivingPackSizeEvent LivingSetAttackTargetEvent LootingLevelEvent PotionColorCalculationEvent ZombieEvent'
    };
    const names = Object.entries(eventBatch).flatMap(([prefix, names]) => names.split(' ').map(name => ep + prefix + name));
    names.push('net.minecraftforge.event.CommandEvent', 'net.minecraftforge.event.enchanting.EnchantmentLevelSetEvent');
    const { specs } = require('../tools/forgejs/forge/gameplay-events');
    assert.equal(new Set(names).size, 32);
    let constructions = 0;
    for (const name of names) {
        for (const key of Object.keys(specs).filter(key => key === name || key.startsWith(name + '$'))) {
            for (const desc of Object.keys(specs[key].constructors)) {
                const params = desc.slice(1, -2);
                const args = (params.match(/\[*L[^;]+;|\[*[IDFZ]/g) || []).map(type => type === 'Z' ? false : type.length === 1 ? 0 : {});
                const event = make(key, params, ...args);
                assert.ok(local.isInstance(event, key));
                assert.ok(local.isInstance(event, specs[key].parent));
                assert.equal(event.isCancelable(), !!specs[key].cancelable);
                assert.equal(event.hasResult(), !!specs[key].hasResult);
                constructions++;
            }
        }
    }
    check('32 new top-level gameplay event types and their nested constructors resolve through the runtime', constructions === 40);
    const grip = make(ep + 'EntityMobGriefingEvent', entityRef, entity);
    const deny = local.getStatic(base + '$Result', 'DENY', '');
    grip.setResult(deny);
    const knock = make(livingPrefix + 'LivingKnockBackEvent', living + entityRef + 'FDD', entity, player, 4, 0.5, 0.25);
    knock.setAttacker(null); knock.setStrength(2); knock.setRatioX(-1); knock.setCanceled(true);
    check('mob griefing retains a typed result and knockback preserves originals across mutation', grip.getResult() === deny &&
        !grip.isCancelable() && knock.isCanceled() && knock.getOriginalAttacker() === player && knock.getAttacker() === null &&
        knock.getOriginalStrength() === 4 && knock.getStrength() === 2 && knock.getOriginalRatioX() === 0.5 && knock.getRatioX() === -1);
    const use = livingPrefix + 'LivingEntityUseItemEvent';
    const finish = make(use + '$Finish', living + itemStack + 'I' + itemStack, entity, bow, 20, original);
    const tick = make(use + '$Tick', living + itemStack + 'I', entity, bow, 20);
    tick.setDuration(19); finish.setResultStack(data);
    const cartType = 'Lnet/minecraft/entity/item/EntityMinecart;';
    const cartPlayer = { func_184586_b: hand => hand === usedHand ? bow : null };
    const interaction = make(ep + 'minecart.MinecartInteractEvent', cartType + pl + hand, entity, cartPlayer, usedHand);
    check('item-use variants preserve duration and finish result; minecart interaction resolves the held stack',
        tick.isCancelable() && tick.getDuration() === 19 && finish.getDuration() === 20 && !finish.isCancelable() &&
        finish.getResultStack() === data && finish.getItem() === bow && interaction.getMinecart() === entity && interaction.getItem() === bow);
    const cast = make(ep + 'ProjectileImpactEvent$Arrow', 'Lnet/minecraft/entity/projectile/EntityArrow;Lnet/minecraft/util/math/RayTraceResult;', entity, pos);
    const command = make('net.minecraftforge.event.CommandEvent', 'Lnet/minecraft/command/ICommand;Lnet/minecraft/command/ICommandSender;[Ljava/lang/String;', data, player, ['x']);
    command.setParameters(['y']); command.setException(cause);
    const level = make('net.minecraftforge.event.enchanting.EnchantmentLevelSetEvent', w + posType + 'II' + itemStack + 'I', world, pos, 0, 15, bow, 30);
    level.setLevel(28);
    check('projectile nesting, command replacement and enchanting level changes preserve their separate contracts',
        cast.isCancelable() && cast.getArrow() === entity && cast.getRayTraceResult() === pos && command.isCancelable() &&
        command.getSender() === player && command.getParameters()[0] === 'y' && command.getException() === cause &&
        !level.isCancelable() && level.getOriginalLevel() === 30 && level.getLevel() === 28);

    const cp = 'net.minecraftforge.client.event.', terrain = 'net.minecraftforge.event.terraingen.';
    const brewing = 'net.minecraftforge.event.brewing.';
    const batch20 = [
        [cp, 'ClientChatEvent ClientChatReceivedEvent ColorHandlerEvent DrawBlockHighlightEvent FOVUpdateEvent GuiOpenEvent InputUpdateEvent ModelBakeEvent PlayerSPPushOutOfBlocksEvent RenderBlockOverlayEvent RenderHandEvent RenderItemInFrameEvent RenderLivingEvent RenderPlayerEvent RenderSpecificHandEvent RenderWorldLastEvent'],
        ['net.minecraftforge.event.', 'ServerChatEvent'],
        [pp, 'AnvilRepairEvent BonemealEvent CriticalHitEvent EntityItemPickupEvent FillBucketEvent PlayerSleepInBedEvent PlayerWakeUpEvent SleepingLocationCheckEvent SleepingTimeCheckEvent UseHoeEvent'],
        [brewing, 'PlayerBrewedPotionEvent PotionBrewEvent'],
        [terrain, 'BiomeEvent ChunkGeneratorEvent InitMapGenEvent SaplingGrowTreeEvent OreGenEvent']
    ].flatMap(([prefix, group]) => group.split(' ').map(name => prefix + name));
    assert.equal(new Set(batch20).size, 34);
    assert.equal(batch20.filter(name => names.includes(name)).length, 0);
    const fixtureClient = { canConstruct: () => true, construct: (owner, desc, args) => ({ ok: true, value: { owner, desc, args } }),
        call: (owner, name, args, receiver) => ({ called: typeof receiver?.[name] === 'function', value: receiver?.[name]?.(...args), name }) };
    const milestone = createRuntime({ client: fixtureClient });
    const make20 = (name, params, ...args) => {
        const holder = milestone.newObject(name);
        milestone.construct(holder, name, '(' + params + ')V', args);
        return holder.$instance;
    };
    let count20 = 0;
    for (const name of [...batch20, cp + 'TextureStitchEvent']) {
        for (const key of Object.keys(specs).filter(key => key === name || key.startsWith(name + '$'))) {
            for (const desc of Object.keys(specs[key].constructors)) {
                const params = desc.slice(1, -2);
                const args = (params.match(/\[*L[^;]+;|\[*[IDFZ]/g) || []).map(type => type === 'Z' ? false :
                    type.length === 1 ? 0 : { func_176223_P: () => state, func_82335_i: () => bow, func_146103_bH: () => ({ getName: () => 'Player' }) });
                const event = make20(key, params, ...args);
                assert.ok(milestone.isInstance(event, key));
                assert.ok(milestone.isInstance(event, specs[key].parent));
                assert.equal(event.isCancelable(), !!specs[key].cancelable);
                assert.equal(event.hasResult(), !!specs[key].hasResult);
                count20++;
            }
        }
    }
    check('34 new source files and all nested constructors resolve at the 20% milestone', count20 === 69, String(count20));
    const chat = make20(cp + 'ClientChatEvent', 'Ljava/lang/String;', 'first');
    chat.setMessage(null);
    const frame = make20(cp + 'RenderItemInFrameEvent', 'Lnet/minecraft/entity/item/EntityItemFrame;Lnet/minecraft/client/renderer/entity/RenderItemFrame;',
        { func_82335_i: () => bow }, data);
    const overlay = cp + 'RenderBlockOverlayEvent', overlayType = 'Lnet/minecraftforge/client/event/RenderBlockOverlayEvent$OverlayType;';
    const blockOverlay = milestone.getStatic(overlay + '$OverlayType', 'BLOCK', overlayType);
    const converted = make20(overlay, pl + 'F' + overlayType + 'Lnet/minecraft/block/Block;III', player, 1, blockOverlay, { func_176223_P: () => state }, 1, 2, 3);
    check('chat keeps its original message and rendering captures displayed item and legacy block state/position',
        chat.isCancelable() && chat.getOriginalMessage() === 'first' && chat.getMessage() === '' && frame.getItem() === bow &&
        converted.getBlockForOverlay() === state && converted.getBlockPos().args.join(',') === '1,2,3' && converted.getOverlayType() === blockOverlay);
    const sleep = make20(pp + 'PlayerSleepInBedEvent', pl + posType, player, pos);
    const sleepResultType = 'Lnet/minecraft/entity/player/EntityPlayer$SleepResult;';
    const call20 = (owner, name, desc, receiver, ...args) => milestone.invoke({ kind: 'invokevirtual', owner, name, desc, receiver, args });
    const resultDesc = 'Lnet/minecraftforge/fml/common/eventhandler/Event$Result;';
    call20(pp + 'PlayerSleepInBedEvent', 'setResult', '(' + sleepResultType + ')V', sleep, state);
    call20(base, 'setResult', '(' + resultDesc + ')V', sleep, deny);
    const armor = make20(cp + 'RenderPlayerEvent$SetArmorModel', pl + 'Lnet/minecraft/client/renderer/entity/RenderPlayer;IF' + itemStack, player, data, 3, 0.5, bow);
    assert.equal(armor.getResultValue(), -1);
    call20(cp + 'RenderPlayerEvent$SetArmorModel', 'setResult', '(I)V', armor, 2);
    call20(base, 'setResult', '(' + resultDesc + ')V', armor, deny);
    check('overloaded setResult methods do not overwrite the base Event result', sleep.getResultStatus() === state && armor.getResultValue() === 2 &&
        call20(base, 'getResult', '()' + resultDesc, sleep) === deny && call20(base, 'getResult', '()' + resultDesc, armor) === deny);
    const brewStacks = new listType([bow]);
    const brew = make20(brewing + 'PotionBrewEvent$Pre', 'Lnet/minecraft/util/NonNullList;', brewStacks);
    milestone.putStatic('net.minecraft.item.ItemStack', 'field_190927_a', itemStack, data);
    brew.setItem(1, data); brew.setItem(0, state);
    const color = make20(terrain + 'BiomeEvent$GetGrassColor', 'Lnet/minecraft/world/biome/Biome;I', data, 0x123456);
    color.setNewColor(0x112233);
    const sapling = make20(terrain + 'SaplingGrowTreeEvent', w + 'Ljava/util/Random;' + posType, world, data, pos);
    check('brewing mutates the backing list, terrain preserves original color, and sapling uses a world event result',
        brew.getLength() === 1 && brew.isCancelable() && brew.getItem(-1) === data && brewStacks.get(0) === state &&
        color.getOriginalColor() === 0x123456 && color.getNewColor() === 0x112233 && sapling.hasResult() && sapling.getWorld() === world);

    const batch25 = [
        [cp + 'sound.', 'SoundEvent PlaySoundEvent PlaySoundSourceEvent PlayStreamingSourceEvent SoundLoadEvent SoundSetupEvent'],
        ['net.minecraftforge.event.', 'AnvilUpdateEvent DifficultyChangeEvent GameRuleChangeEvent LootTableLoadEvent furnace.FurnaceFuelBurnTimeEvent village.MerchantTradeOffersEvent village.VillageSiegeEvent AttachCapabilitiesEvent'],
        [terrain, 'DecorateBiomeEvent PopulateChunkEvent WorldTypeEvent InitNoiseGensEvent'],
        [cp, 'EntityViewRenderEvent GuiContainerEvent GuiScreenEvent MouseEvent ScreenshotEvent'],
        [livingPrefix, 'BabyEntitySpawnEvent LivingSpawnEvent PotionEvent'],
        [pp, 'PlayerInteractEvent ItemFishedEvent'],
        ['net.minecraftforge.fml.common.', 'gameevent.InputEvent eventhandler.GenericEvent'],
        ['net.minecraftforge.fluids.', 'FluidEvent']
    ].flatMap(([prefix, group]) => group.split(' ').map(name => prefix + name));
    const supporting25 = ['net.minecraftforge.energy.EnergyStorage', 'net.minecraftforge.energy.IEnergyStorage',
        'net.minecraftforge.fluids.FluidActionResult', 'net.minecraftforge.fluids.FluidTankInfo'];
    assert.equal(new Set([...batch25, ...supporting25]).size, 35);
    assert.ok(batch25.every(name => !names.includes(name) && !batch20.includes(name)));
    const fakeAddr = { func_110623_a: () => 'sample' };
    const fake25 = {
        func_147650_b: () => fakeAddr, func_180331_a: () => pos,
        func_188419_a: () => data, func_70660_b: () => null, func_190619_l: () => player, func_191993_do: () => null,
        func_130014_f_: () => world, func_184586_b: () => bow,
        getFluid: () => state, getCapacity: () => 500, clone: () => ({ cloned: true }),
        field_70170_p: world, field_70165_t: 1.4, field_70163_u: 2.5, field_70161_v: 3.5, field_146297_k: null
    };
    fake25.field_146297_k = { field_71443_c: 800, field_71440_d: 600 };
    const dummySnapshot = { getEventX: 17, getEventY: 9, getEventDX: -2, getEventDY: 3, getEventDWheel: 1, getEventButton: 0,
        getEventButtonState: true, getEventNanoseconds: 42n, getX: 200, getY: 150 };
    const port25 = createRuntime({ client: {
        ...fixtureClient,
        translate: name => name,
        call(owner, name, args, receiver) {
            if (owner === 'org.lwjgl.input.Mouse' && name in dummySnapshot) return { called: true, value: dummySnapshot[name], name };
            if (owner === 'net.minecraft.util.NonNullList' && name === 'func_191196_a') return { called: true, value: new listType(), name };
            return fixtureClient.call(owner, name, args, receiver);
        },
        construct(owner, desc, args) {
            if (owner === 'net.minecraft.client.gui.ScaledResolution') return { ok: true, value: { func_78326_a: () => 400, func_78328_b: () => 300 } };
            return fixtureClient.construct(owner, desc, args);
        }
    } });
    port25.putStatic('net.minecraft.item.ItemStack', 'field_190927_a', itemStack, data);
    const enumHand = { name: 'MAIN_HAND' }, pass = { name: 'PASS' };
    port25.putStatic('net.minecraft.util.EnumHand', 'MAIN_HAND', hand, enumHand);
    port25.putStatic('net.minecraft.util.EnumActionResult', 'PASS', 'Lnet/minecraft/util/EnumActionResult;', pass);
    const make25 = (name, params, ...args) => {
        const holder = port25.newObject(name);
        port25.construct(holder, name, '(' + params + ')V', args);
        return holder.$instance;
    };
    let count25 = 0;
    for (const name of batch25) {
        for (const key of Object.keys(specs).filter(key => key === name || key.startsWith(name + '$'))) {
            for (const desc of Object.keys(specs[key].constructors)) {
                const params = desc.slice(1, -2);
                const args = (params.match(/\[*L[^;]+;|\[*[IDFZJ]/g) || []).map(type => {
                    if (type === 'Z') return false;
                    if (type === 'J') return 0n;
                    if (type.length === 1) return 0;
                    if (type.startsWith('[')) return [];
                    if (type === list) return new listType();
                    return fake25;
                });
                const event = make25(key, params, ...args);
                assert.ok(port25.isInstance(event, key), key);
                assert.ok(port25.isInstance(event, specs[key].parent), specs[key].parent);
                if (!specs[key].valueType) {
                    assert.equal(event.isCancelable(), !!specs[key].cancelable, key);
                    assert.equal(event.hasResult(), !!specs[key].hasResult, key);
                }
                count25++;
            }
        }
    }
    check('25% event API batch: all top-level and nested constructor signatures resolve', count25 === 95, String(count25));
    const energyName = supporting25[0];
    const energy = make25(energyName, 'IIII', 100, 25, 12, 90);
    const readonly = make25(energyName, 'III', 100, 0, 1);
    assert.equal(energy.receiveEnergy(25, true), 10);
    assert.equal(energy.getEnergyStored(), 90);
    assert.equal(energy.receiveEnergy(25, false), 10);
    assert.equal(energy.extractEnergy(99, false), 12);
    check('energy storage implements the interface, transfer limits, simulation and clamping',
        port25.isInstance(energy, supporting25[1]) && energy.getEnergyStored() === 88 &&
        readonly.receiveEnergy(10, false) === 0 && make25(energyName, 'IIII', 10, 5, 5, 99).getEnergyStored() === 10);
    const fluidResult = make25(supporting25[2], itemStack, bow);
    const failure = port25.getStatic(supporting25[2], 'FAILURE', 'Lnet/minecraftforge/fluids/FluidActionResult;');
    const info = make25(supporting25[3], 'Lnet/minecraftforge/fluids/IFluidTank;', fake25);
    check('fluid result keeps the native empty stack on failure and tank info snapshots its inputs',
        fluidResult.isSuccess() && fluidResult.getResult() === bow && !failure.isSuccess() && failure.getResult() === data && info.fluid === state && info.capacity === 500);
    const fluidEventName = 'net.minecraftforge.fluids.FluidEvent';
    const splash = make25(fluidEventName + '$FluidSpilledEvent', 'Lnet/minecraftforge/fluids/FluidStack;' + w + posType, state, world, pos);
    let fired = null;
    const watcher = { fluid(event) { fired = event; } };
    SubscribeEvent(watcher, 'fluid', port25.eventType(fluidEventName));
    port25.bus.register(watcher);
    port25.invoke({ kind: 'invokestatic', owner: fluidEventName, name: 'fireEvent', desc: '(Lnet/minecraftforge/fluids/FluidEvent;)V', args: [splash] });
    check('the fluid event shortcut posts to listeners of the base event', fired === splash && fired.getFluid() === state);
    const fuel = make25('net.minecraftforge.event.furnace.FurnaceFuelBurnTimeEvent', itemStack + 'I', bow, 15);
    fuel.setBurnTime(0);
    const sound = make25(cp + 'sound.PlaySoundEvent', 'Lnet/minecraft/client/audio/SoundManager;Lnet/minecraft/client/audio/ISound;', data, fake25);
    sound.setResultSound(null);
    const background = make25(cp + 'GuiScreenEvent$BackgroundDrawnEvent', 'Lnet/minecraft/client/gui/GuiScreen;', fake25);
    const mouse = make25(cp + 'MouseEvent', '');
    check('fuel override cancels vanilla, sound replacement preserves the original, and GUI input snapshots coordinates',
        fuel.isCanceled() && fuel.getBurnTime() === 0 && sound.getSound() === fake25 && sound.getName() === 'sample' && sound.getResultSound() === null &&
        background.getMouseX() === 100 && background.getMouseY() === 224 && mouse.getDx() === -2 && mouse.getNanoseconds() === 42n);
    const clicks = make25(pp + 'PlayerInteractEvent$RightClickBlock', pl + hand + posType + 'Lnet/minecraft/util/EnumFacing;Lnet/minecraft/util/math/Vec3d;', fake25, enumHand, pos, null, state);
    clicks.setCanceled(true);
    const fish = make25(pp + 'ItemFishedEvent', list + 'ILnet/minecraft/entity/projectile/EntityFishHook;', new listType([bow]), 4, fake25);
    assert.throws(() => fish.damageRodBy(-1), { $throwable: 'java.lang.IllegalArgumentException' });
    const attach = make25('net.minecraftforge.event.AttachCapabilitiesEvent', 'Ljava/lang/Class;Ljava/lang/Object;', data, state);
    const mapCall = (name, desc, ...args) => port25.invoke({ kind: 'invokeinterface', owner: 'java.util.Map', receiver: attach.getCapabilities(), name, desc, args });
    const capKey = make25('net.minecraft.util.ResourceLocation', 'Ljava/lang/String;', 'example:cap');
    const equivalent = make25('net.minecraft.util.ResourceLocation', 'Ljava/lang/String;', 'example:cap');
    attach.addCapability(capKey, bow);
    assert.throws(() => attach.addCapability(equivalent, state), { $throwable: 'java.lang.IllegalStateException' });
    assert.throws(() => mapCall('put', '(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;', data, state), { $throwable: 'java.lang.UnsupportedOperationException' });
    check('block interaction cancellation sets both typed results; fishing copies drops; capability view is live and read-only',
        clicks.isCanceled() && clicks.getUseBlock() === deny && clicks.getUseItem() === deny && clicks.getCancellationResult() === pass &&
        fish.getEntityPlayer() === player && fish.getDrops().get(0) === bow && mapCall('get', '(Ljava/lang/Object;)Ljava/lang/Object;', equivalent) === bow &&
        attach.getGenericType() === data && port25.isInstance(attach, 'net.minecraftforge.fml.common.eventhandler.IGenericEvent'));

}

const decode = text => call('java.lang.Integer', 'decode', '(Ljava/lang/String;)Ljava/lang/Integer;', [text]);
check('Integer.decode understands signed hexadecimal and octal', decode('-0x80000000') === -2147483648 && decode('+017') === 15);
for (const bad of ['09', '0x80000000', '12\n']) {
    try { decode(bad); check('Integer.decode rejects ' + JSON.stringify(bad), false); }
    catch (e) { check('Integer.decode rejects ' + JSON.stringify(bad), /NumberFormatException/.test(e.message)); }
}
const enumSet = call('java.util.EnumSet', 'noneOf', '(Ljava/lang/Class;)Ljava/util/EnumSet;',
    [{ $class: 'net.minecraftforge.fml.relauncher.Side' }]);
enumSet.add(runtime.SIDE.SERVER);
enumSet.add(runtime.SIDE.CLIENT);
check('EnumSet keeps declaration order regardless of insertion', enumSet.iterator().next() === runtime.SIDE.CLIENT);
const immutableMapOwner = 'com.google.common.collect.ImmutableMap';
const builder = call(immutableMapOwner, 'builder', '()Lcom/google/common/collect/ImmutableMap$Builder;');
const builtMap = builder.put('a', 1).build();
builder.put('b', 2);
check('ImmutableMap builder snapshots the current entries', builtMap.get('a') === 1 && !builtMap.containsKey('b'));
try { builtMap.entrySet().iterator().next().setValue(3); check('immutable entries reject updates', false); }
catch (e) { check('immutable entries reject updates', /UnsupportedOperationException/.test(e.message)); }
try { builder.put('a', 4).build(); check('immutable map rejects duplicate keys', false); }
catch (e) { check('immutable map rejects duplicate keys', /IllegalArgumentException/.test(e.message)); }

const imcOwner = 'net.minecraftforge.fml.common.event.FMLInterModComms';
const imcSender = {}, imcTarget = {}, imcStranger = {};
runtime.registerMod('fixture-sender', 'Fixture Sender', imcSender);
runtime.registerMod('fixture-target', 'Fixture Target', imcTarget);
const sendImc = (sender, target, key, value) => call(imcOwner, 'sendRuntimeMessage',
    '(Ljava/lang/Object;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V', [sender, target, key, value]);
const fetchImc = target => call(imcOwner, 'fetchRuntimeMessages',
    '(Ljava/lang/Object;)Lcom/google/common/collect/ImmutableList;', [target]);
sendImc(imcStranger, 'fixture-target', 'invalid', 'unknown sender');
sendImc(imcSender, 'missing', 'discard', 'unknown recipient');
sendImc('fixture-sender', 'fixture-target', 'first', 'message');
sendImc(imcSender, 'fixture-target', 'second', 'next');
const messages = fetchImc(imcTarget);
check('runtime IMC queues only known mods and drains recipients in order', messages.size() === 2 &&
    messages.get(0).key === 'first' && messages.get(0).getSender() === 'fixture-sender' &&
    messages.get(0).getStringValue() === 'message' && messages.get(1).key === 'second' && fetchImc(imcTarget).isEmpty());
try { messages.get(0).getNBTValue(); check('IMC typed getters reject mismatched payloads', false); }
catch (e) { check('IMC typed getters reject mismatched payloads', e.$throwable === 'java.lang.ClassCastException'); }
const { createAsmDataTable } = require('../tools/forgejs/forge/asm-data');
const annotation = { type: 'fixture.Plugin', values: { id: 'example' } };
const fixtureModel = { name: 'fixture.Example', annotations: [annotation], fields: [{ name: 'field', annotations: [annotation] }],
    methods: new Map([['run()V', { name: 'run', desc: '()V', annotations: [annotation] }]]), interfaces: [] };
const asm = createAsmDataTable({ entries: () => ['fixture/Example.class'], get: () => fixtureModel });
check('ASM discovery indexes class, field and method annotation metadata', asm.getAll('fixture.Plugin').toArray()
    .map(entry => entry.getObjectName()).join(',') === 'fixture.Example,field,run()V' &&
    asm.getAll('fixture.Plugin').iterator().next().getAnnotationInfo().get('id') === 'example' && asm.getAll('missing').isEmpty());

const EnumMap = runtime.jdkClasses['java.util.EnumMap'];
const nativeEnum = [{}, {}];
const nativeEnumRuntime = createRuntime();
nativeEnumRuntime.useNativeEnumValues(type => type === 'fixture.NativePriority' ? nativeEnum : null);
const nativeEnumHolder = nativeEnumRuntime.newObject('java.util.EnumMap');
nativeEnumRuntime.construct(nativeEnumHolder, 'java.util.EnumMap', '(Ljava/lang/Class;)V', [{ $class: 'fixture.NativePriority' }]);
const nativeEnumMap = nativeEnumHolder.$instance;
nativeEnumMap.put(nativeEnum[1], 'second');
nativeEnumMap.put(nativeEnum[0], 'first');
check('native EnumMap orders opaque enum constants by their native universe',
    [...nativeEnumMap.map.keys()][0] === nativeEnum[0] && nativeEnumMap.get(nativeEnum[1]) === 'second');
require('node:assert/strict').throws(() => nativeEnumMap.put({}, 0), /ClassCastException/);
{
    const dye = 'net.minecraftforge.oredict.DyeUtils';
    const empty = { func_190926_b: () => true };
    const lookup = (name, result) => call(dye, name, '(Lnet/minecraft/item/ItemStack;)' + result, [empty]);
    const meta = lookup('metaFromStack', 'Ljava/util/OptionalInt;');
    check('empty stacks produce neither metadata nor dye damage', !lookup('isDye', 'Z') &&
        lookup('rawDyeDamageFromStack', 'I') === -1 && call('java.util.OptionalInt', 'orElse', '(I)I', [99], meta) === 99);
    let consumed = false;
    const color = lookup('colorFromStack', 'Ljava/util/Optional;');
    call('java.util.Optional', 'ifPresent', '(Ljava/util/function/Consumer;)V', [{ accept: () => { consumed = true; } }], color);
    check('absent dye colors do not invoke consumers', !consumed);
}
const enumMap = new EnumMap({ $class: 'fixture.Priority' });
const low = { $jar: 'fixture.Priority', $ordinal: 0 };
const high = { $jar: 'fixture.Priority', $ordinal: 1 };
enumMap.put(high, 'high');
enumMap.put(low, null);
check('EnumMap keeps declaration order and permits null values',
    enumMap.keySet().iterator().next() === low && enumMap.containsKey(low) && enumMap.get(low) === null);
try { enumMap.put({ $jar: 'fixture.Other', $ordinal: 0 }, 'invalid'); check('EnumMap rejects a foreign enum', false); }
catch (e) { check('EnumMap rejects a foreign enum', /ClassCastException/.test(e.message)); }

/* ---------- collections: Java's contracts, not JS's conveniences ---------- */
const map = new (runtime.jdkClasses['java.util.HashMap'])();
check('Map.put answers the previous value', map.put('a', 1) === null && map.put('a', 2) === 1);
check('Map.get answers null for a missing key, not undefined', map.get('nope') === null);
check('Map.containsKey/remove follow Java', map.containsKey('a') === true
    && map.remove('a') === 2 && map.containsKey('a') === false);
check('Map.getOrDefault falls back', map.getOrDefault('x', 7) === 7);
check('Map.size is a call, not a property', map.put('b', 1) === null && map.size() === 1);

const list = new (runtime.jdkClasses['java.util.ArrayList'])();
check('List.add answers true', list.add('x') === true);
check('List.get out of range answers null rather than throwing', list.get(9) === null);
check('List.remove(object) answers whether it removed', list.remove('x') === true && list.remove('x') === false);

const empty = new (runtime.jdkClasses['java.util.ArrayList'])();
check('an empty iterator reports hasNext false', empty.iterator().hasNext() === false);
list.add('y');
const fresh = list.iterator();
check('an iterator over a list with an element sees it', fresh.hasNext() === true && fresh.next() === 'y');
check('and then runs out', fresh.hasNext() === false);
check('next() past the end throws, as Java does', (() => {
    try { fresh.next(); return false; } catch (e) { return /NoSuchElementException/.test(e.message); }
})());

/* ---------- String, Math and the rest of the JDK ---------- */
check('String.equals is value equality', call('java.lang.String', 'equals', '(Ljava/lang/Object;)Z', ['a'], 'a') === true);
check('and inequality is false', call('java.lang.String', 'equals', '(Ljava/lang/Object;)Z', ['b'], 'a') === false);
check('String.hashCode matches Java for the empty string',
    call('java.lang.String', 'hashCode', '()I', [], '') === 0);
check('String.hashCode matches Java for "abc"',
    call('java.lang.String', 'hashCode', '()I', [], 'abc') === 97 * 31 * 31 + 98 * 31 + 99);
check('String.format handles %s and %d', call('java.lang.String', 'format', '(Ljava/lang/String;[Ljava/lang/Object;)Ljava/lang/String;',
    ['%s has %d', 'apple', 3]) === 'apple has 3');
check('String.format unwraps a Java varargs array for JEI sprite paths', (() => {
    const format = args => call('java.lang.String', 'format', '(Ljava/lang/String;[Ljava/lang/Object;)Ljava/lang/String;', args);
    const sprite = 'textures/gui/sprites/icons/arrow_previous.png';
    return format(['%s:%s', 'jei', sprite]) === 'jei:' + sprite
        && format(['%s:%s', ['jei', sprite]]) === 'jei:' + sprite
        && format(['%s:%s', { data: ['jei', sprite] }]) === 'jei:' + sprite
        && format(['%s/%s%s', ['textures/gui/sprites', 'icons/arrow_previous', '.png']]) === sprite
        && format(['%s/%s%s', { data: ['textures/gui/sprites', 'icons/arrow_previous', '.png'] }]) === sprite
        && format(['%s%n%%', 'line']) === 'line\n%';
})());
check('Math.max/min are bound', call('java.lang.Math', 'max', '(II)I', [3, 9]) === 9
    && call('java.lang.Math', 'min', '(II)I', [3, 9]) === 3);
check('System.currentTimeMillis is a clock', typeof call('java.lang.System', 'currentTimeMillis', '()J') === 'number');
check('Objects.requireNonNull throws on null', (() => {
    try { call('java.util.Objects', 'requireNonNull', '(Ljava/lang/Object;)Ljava/lang/Object;', [null]); return false; }
    catch (e) { return /NullPointerException/.test(e.message); }
})());
check('DecimalFormat formats the way mods expect', (() => {
    const df = new (require('../tools/forgejs/forge/jdk').JavaDecimalFormat)('#.##');
    return df.format(1.5) === '1.5' && df.format(2) === '2';
})());
check('StringBuilder appends and stringifies', (() => {
    const sb = new (require('../tools/forgejs/forge/jdk').JavaStringBuilder)();
    sb.append('a').append(1);
    return sb.toString() === 'a1';
})());
check('StringBuilder.append(Object) uses TextFormatting control string from TeaVM UTF-16 storage', (() => {
    class NativeFormatting {}
    NativeFormatting.$meta = { name: 'net.minecraft.util.text.TextFormatting' };
    const formatting = new NativeFormatting();
    formatting.$controlString = { $characters: { data: Uint16Array.from([0x00a7, 0x7c]) } };
    const sb = new (require('../tools/forgejs/forge/jdk').JavaStringBuilder)();
    sb.append(formatting);
    return sb.toString() === '§|';
})());
check('String.format %s uses TeaVM TextFormatting.toString control code', (() => {
    class NativeFormatting {}
    NativeFormatting.$meta = { name: 'net.minecraft.util.text.TextFormatting' };
    const formatting = new NativeFormatting();
    formatting.$controlString = { $characters: { data: Uint16Array.from([0x00a7, 0x63]) } };
    return call('java.lang.String', 'format', '(Ljava/lang/String;[Ljava/lang/Object;)Ljava/lang/String;', ['%sItem', [formatting]]) === '§cItem';
})());

/* ---------- log4j, because every mod logs ---------- */
check('LogManager.getLogger answers a logger with real methods', (() => {
    const logger = call('org.apache.logging.log4j.LogManager', 'getLogger', '(Ljava/lang/String;)Lorg/apache/logging/log4j/Logger;', ['test']);
    return logger && typeof logger.info === 'function' && logger.getName() === 'test';
})());

check('Log4j Level constants route generic Logger.log calls', (() => {
    const owner = 'org.apache.logging.log4j.Level', desc = 'Lorg/apache/logging/log4j/Level;';
    const warn = runtime.getStatic(owner, 'WARN', desc), error = runtime.getStatic(owner, 'ERROR', desc);
    const logger = call('org.apache.logging.log4j.LogManager', 'getLogger', '(Ljava/lang/String;)Lorg/apache/logging/log4j/Logger;', ['level-test']);
    call('org.apache.logging.log4j.Logger', 'log', '(' + desc + 'Ljava/lang/String;[Ljava/lang/Object;)V', [warn, 'message', ['detail']], logger);
    return warn === runtime.getStatic(owner, 'WARN', desc) && warn.name() === 'WARN' && error.intLevel() < warn.intLevel() && logger.lines.at(-1).level === 'WARN' && logger.lines.at(-1).message.includes('detail') && call('org.apache.logging.log4j.Logger', 'isEnabled', '(' + desc + ')Z', [warn], logger) && !call('org.apache.logging.log4j.Logger', 'isEnabled', '(' + desc + ')Z', [runtime.getStatic(owner, 'DEBUG', desc)], logger);
})());

/* ---------- networking: accepted, recorded, and honestly undelivered ---------- */
const channel = call('net.minecraftforge.fml.common.network.NetworkRegistry', 'newSimpleChannel',
    '(Ljava/lang/String;)Lnet/minecraftforge/fml/common/network/simpleimpl/SimpleNetworkWrapper;', ['demo'], runtime.registry);
check('a channel is created', !!channel && channel.channelName === 'demo');
check('and the same name gives the same channel',
    call('net.minecraftforge.fml.common.network.NetworkRegistry', 'newSimpleChannel', '(Ljava/lang/String;)V', ['demo'], runtime.registry) === channel);
const eventChannel = call('net.minecraftforge.fml.common.network.NetworkRegistry', 'newEventDrivenChannel',
    '(Ljava/lang/String;)Lnet/minecraftforge/fml/common/network/FMLEventChannel;', ['event-demo'], runtime.registry);
const { SubscribeEvent } = require('../tools/forgejs/eventbus');
const handler = {};
let packetObservation;
const listener = { packet(event) { packetObservation = [event.getHandler(), event.getPacket().channel(), event.getPacket().payload().readUnsignedByte()]; } };
SubscribeEvent(listener, 'packet', runtime.eventType('net.minecraftforge.fml.common.network.FMLNetworkEvent$ClientCustomPacketEvent'));
eventChannel.register(listener);
check('event-driven client channel preserves raw packet data without a codec discriminator',
    runtime.receiveClientPayload('event-demo', Uint8Array.of(237), handler) &&
    packetObservation[0] === handler && packetObservation[1] === 'event-demo' && packetObservation[2] === 237);
eventChannel.unregister(listener);
packetObservation = undefined;
runtime.receiveClientPayload('event-demo', Uint8Array.of(1), handler);
check('event channel unregister removes the listener', packetObservation === undefined);
channel.registerMessage('H', 'M', 1, runtime.SIDE.CLIENT);
check('a message is registered on its discriminator', channel.discriminators.get(1).message === 'M');
check('a duplicate discriminator is refused, as Forge does', (() => {
    try { channel.registerMessage('H', 'M', 1, runtime.SIDE.CLIENT); return false; }
    catch (e) { return /already has discriminator/.test(e.message); }
})());
channel.sendToServer('payload');
check('a send is accepted and marked undelivered', channel.sent.length === 1 && channel.sent[0].delivered === false);

/* ---------- enums: a name and an ordinal, as Java gives them ---------- */
const phase = runtime.getStatic('net.minecraftforge.fml.common.gameevent.TickEvent$Phase', 'END');
check('an enum constant has a name', phase && phase.name === 'END', phase && phase.name);
check('and an ordinal', phase.ordinal === 1);
check('and stringifies to its name', String(phase) === 'END');
const elementType = runtime.getStatic('net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType', 'FOOD');
check('RenderGameOverlayEvent.ElementType.FOOD exists', elementType && elementType.name === 'FOOD');

/* LWJGL's blend constants: a mod that draws with alpha names GL11, and the client's
 * GlStateManager.blendFunc(int,int) is what receives the numbers. */
check('LWJGL\'s GL11 blend factors are bound',
    runtime.getStatic('org.lwjgl.opengl.GL11', 'GL_SRC_ALPHA', 'I') === 0x302
    && runtime.getStatic('org.lwjgl.opengl.GL11', 'GL_ONE_MINUS_SRC_ALPHA', 'I') === 0x303,
    String(runtime.getStatic('org.lwjgl.opengl.GL11', 'GL_SRC_ALPHA', 'I')));
check('a GL constant nobody declared is still a named miss', (() => {
    try { runtime.getStatic('org.lwjgl.opengl.GL11', 'GL_NOT_A_THING', 'I'); return false; }
    catch (error) { return /GL_NOT_A_THING.* is not bound/.test(error.message); }
})(), 'expected a named miss');
check('the jar ordering is preserved', elementType.ordinal === 7, String(elementType.ordinal));
/* LWJGL's keyboard: a mod's tooltip gate is `Keyboard.isKeyDown(42)`, and no JS
 * build ships LWJGL's input class. The page answers from the client's own input
 * state; with no such seam the answer stays a named miss, because "no key is
 * held" would look exactly like a working gate. */
const keyboardRuntime = createRuntime({ loadedMods: [], keyDown: key => key === 42 });
check('a key the browser does not have as LWJGL is answered by the page',
    keyboardRuntime.invoke({
        kind: 'invokestatic', owner: 'org.lwjgl.input.Keyboard',
        name: 'isKeyDown', desc: '(I)Z', args: [42]
    }) === 1,
    String(keyboardRuntime.invoke({
        kind: 'invokestatic', owner: 'org.lwjgl.input.Keyboard',
        name: 'isKeyDown', desc: '(I)Z', args: [42]
    })));
check('and a key that is not held reads as not held', keyboardRuntime.invoke({
    kind: 'invokestatic', owner: 'org.lwjgl.input.Keyboard',
    name: 'isKeyDown', desc: '(I)Z', args: [43]
}) === 0);
check('with no input seam the keyboard stays a named miss', (() => {
    try {
        runtime.invoke({ kind: 'invokestatic', owner: 'org.lwjgl.input.Keyboard',
            name: 'isKeyDown', desc: '(I)Z', args: [42] });
        return false;
    } catch (error) { return /Keyboard\.isKeyDown\(I\)Z is not bound/.test(error.message); }
})(), 'expected a named miss');


/* ---------- ResourceLocation is a value, and behaves like one ---------- */
const RL = runtime.minecraftClasses['net.minecraft.util.ResourceLocation'];
const tex = new RL('appleskin', 'textures/icons.png');
check('a location is namespace plus path', tex.getNamespace() === 'appleskin'
    && tex.getResourcePath() === 'textures/icons.png');
check('and prints as a location string', tex.toString() === 'appleskin:textures/icons.png');
check('two locations with the same parts are equal', tex.equals(new RL('appleskin', 'textures/icons.png')));
check('one argument means the minecraft namespace', new RL('textures/x.png').getNamespace() === 'minecraft');
check('one argument with a colon is split', new RL('a:b').getNamespace() === 'a' && new RL('a:b').getResourcePath() === 'b');

/* ---------- the seam to the client ---------- */
const srg = srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8'));
const client = createClientBindings({ srg });
check('an srg name translates to the mcp name', client.translate('func_71410_x') === 'getMinecraft');
check('a non-srg name is left alone', client.translate('getMinecraft') === 'getMinecraft');
check('an unmounted symbol is reported, not invented',
    client.call('net.minecraft.client.Minecraft', 'func_71410_x', [], undefined).called === false);
client.mount('net.minecraft.client.Minecraft', 'getMinecraft', () => 'the client');
check('mounting the mcp name answers the srg call',
    client.call('net.minecraft.client.Minecraft', 'func_71410_x', [], undefined).value === 'the client');
check('and the wanted list is in the names a person can search for',
    client.wanted().some(w => /Minecraft#getMinecraft/.test(w.symbol)), JSON.stringify(client.wanted()));

/* ---------- client fields, named the way the client names them ---------- */
/* a TeaVM object: a field is a plain property, `$` + the java field name */
/* a runtime with the mapping table, which is what the page builds */
const fieldRuntime = createRuntime({ srg, loadedMods: [] });
const mc = {
    $player: { $foodStats: { $foodLevel: 20 } },
    $fontRendererObj: { name: 'font' },
    $scaledResolution: { $scaledWidth: 854, $scaledHeight: 480, $scaleFactor: 1 }
};
check('a field read finds the client\'s `$name`',
    fieldRuntime.getField(mc, 'field_71439_g', 'Lnet/minecraft/client/entity/EntityPlayerSP;', 'net.minecraft.client.Minecraft')
    === mc.$player);
check('an exact name needs no translation',
    fieldRuntime.getField(mc, 'player', '', 'net.minecraft.client.Minecraft') === mc.$player);
check('a spelling this build disagrees with is data, and it works',
    fieldRuntime.getField(mc, 'field_71466_p', 'Lnet/minecraft/client/renderer/FontRenderer;', 'net.minecraft.client.Minecraft')
    === mc.$fontRendererObj);
check('a missing client field is named, not silently undefined', (() => {
    try {
        fieldRuntime.getField(mc, 'field_999999_x', '', 'net.minecraft.client.Minecraft');
        return false;
    } catch (e) { return /client field/.test(e.message) && /field_999999_x|Minecraft/.test(e.message); }
})());
check('and it lands on the wanted list as a field',
    fieldRuntime.client.wanted().some(w => w.kind === 'field' && /Minecraft#/.test(w.symbol)),
    JSON.stringify(fieldRuntime.client.wanted().slice(-3)));

/* ---------- java.lang.reflect, the way a mod reads a private field ---------- */
const field = call('net.minecraftforge.fml.relauncher.ReflectionHelper', 'findField',
    '(Ljava/lang/Class;[Ljava/lang/String;)Ljava/lang/reflect/Field;',
    ['net/minecraft/util/FoodStats', ['foodExhaustionLevel', 'field_75126_c', 'c']], undefined, 'invokestatic');
check('ReflectionHelper.findField answers a field', !!field && field.$reflection === 'field', JSON.stringify(field));
check('and it kept the names in the order the mod trusts them',
    field.names[0] === 'foodExhaustionLevel' && field.names.length === 3);
const foodStats = { $foodExhaustionLevel: 2.5, $foodLevel: 20 };
check('Field.getFloat reads the first name that exists',
    call('java.lang.reflect.Field', 'getFloat', '(Ljava/lang/Object;)F', [foodStats], field) === 2.5);
check('a write goes to the same field',
    (call('java.lang.reflect.Field', 'set', '(Ljava/lang/Object;Ljava/lang/Object;)V', [foodStats, 4.5], field),
        foodStats.$foodExhaustionLevel === 4.5));
check('Field.getName answers the name Forge would show', field.names[0] === 'foodExhaustionLevel');
check('a field on an object that lacks it is an error, not a zero', (() => {
    try { call('java.lang.reflect.Field', 'getFloat', '(Ljava/lang/Object;)F', [{}], field); return false; }
    catch (e) { return /reflected field/.test(e.message); }
})());

const method = call('net.minecraftforge.fml.relauncher.ReflectionHelper', 'findMethod',
    '(Ljava/lang/Class;Ljava/lang/String;[Ljava/lang/Class;)Ljava/lang/reflect/Method;',
    ['net/minecraft/client/Minecraft', 'getTextureManager', ['']], undefined, 'invokestatic');
check('ReflectionHelper.findMethod answers a method', !!method && method.$reflection === 'method');
check('and invoking it reaches the client object\'s own method',
    call('java.lang.reflect.Method', 'invoke', '(Ljava/lang/Object;[Ljava/lang/Object;)Ljava/lang/Object;',
        [{ $renderEngine: 'textures', $getTextureManager: function () { return this.$renderEngine; } }], method)
    === 'textures');

/* ---------- statics the client finds in its own scope ---------- */
const found = [];
const scoped = createClientBindings({ srg });
scoped.useStaticResolver((owner, member) => {
    found.push(owner + '#' + member);
    return owner === 'net.minecraft.client.renderer.GlStateManager' && member === 'enableBlend'
        ? () => 'blended'
        : null;
});
check('an unmounted static is looked for in the client',
    scoped.call('net.minecraft.client.renderer.GlStateManager', 'func_179147_l', [], undefined).value === 'blended',
    JSON.stringify(found));
check('and the lookup was asked in mcp terms', found[0].endsWith('#enableBlend'), String(found[0]));
check('what the client answered is reported as such',
    scoped.fromClient().some(s => /GlStateManager#enableBlend/.test(s)), JSON.stringify(scoped.fromClient()));
check('a symbol the client does not have is still a miss, once',
    scoped.call('net.minecraft.client.renderer.GlStateManager', 'func_9999999_z', [], undefined).called === false
    && scoped.wanted().some(w => /GlStateManager/.test(w.symbol)),
    JSON.stringify(scoped.wanted()));

/* ---------- a *static* method this client build pruned ----------
 * `DefaultPlayerSkin.getDefaultSkin(UUID)` is public 1.12.2 API and is exactly
 * what a mod skins a player without a skin with. This build kept only
 * `getDefaultSkinLegacy()`, because that is all the client itself still calls —
 * so the pruned method has to be answered, in the client's own terms, and only
 * after the client has been asked and cannot answer.
 */
const skinRuntime = createRuntime({ srg, loadedMods: [] });
const SKIN_OWNER = 'net.minecraft.client.resources.DefaultPlayerSkin';
const SKIN_DESC = '(Ljava/util/UUID;)Lnet/minecraft/util/ResourceLocation;';
check('the pruned static is a shim, not an invention',
    skinRuntime.shims.names().indexOf(SKIN_OWNER + '#getDefaultSkin') >= 0,
    JSON.stringify(skinRuntime.shims.names()));

const skinAsked = [];
skinRuntime.client.useStaticResolver((owner, member) => {
    skinAsked.push(owner + '#' + member);
    return owner === SKIN_OWNER && member === 'getDefaultSkinLegacy'
        ? () => 'the client\'s own default skin'
        : null;
});
const skin = skinRuntime.invoke({ kind: 'invokestatic', owner: SKIN_OWNER, name: 'func_177334_a',
    desc: SKIN_DESC, args: [{ $mostSigBits: 1, $leastSigBits: 2 }] });
check('a mod\'s getDefaultSkin answers with a skin the client itself made',
    skin === 'the client\'s own default skin', String(skin));
check('and it is read from the method this build kept, not built here',
    skinAsked.indexOf(SKIN_OWNER + '#getDefaultSkinLegacy') >= 0, JSON.stringify(skinAsked));
check('the client was asked for the method the mod named, first',
    skinAsked.indexOf(SKIN_OWNER + '#getDefaultSkin') === 0, JSON.stringify(skinAsked));

/* a build that does keep the method is answered by its own code: the shim is a
 * fallback for a pruned method, not a replacement for a present one */
const presentRuntime = createRuntime({ srg, loadedMods: [] });
presentRuntime.client.mount(SKIN_OWNER, 'getDefaultSkin', () => 'the client\'s own answer');
const presentSkin = presentRuntime.invoke({ kind: 'invokestatic', owner: SKIN_OWNER,
    name: 'func_177334_a', desc: SKIN_DESC, args: [{}] });
check('a client that has the method is never overruled by the shim',
    presentSkin === 'the client\'s own answer', String(presentSkin));

/* ---------- what the client answers the mod, when the answer is yes/no ---------- */

/* A renderer decides by asking the client a boolean: "is this player wearing the
 * jacket?" was answered NO for every part in a real launch while the client's own
 * code answered yes, and nothing in the report said which. The answer is handed out
 * as data so the page can print it. */
const answers = [];
const askedRuntime = createRuntime({
    srg, loadedMods: [],
    onAnswer: (owner, member, value) => answers.push(owner + '#' + member + '=' + value)
});
askedRuntime.client.mount('net.minecraft.entity.player.EntityPlayer', 'isWearing', () => 0);
askedRuntime.invoke({ kind: 'invokevirtual', owner: 'net.minecraft.entity.player.EntityPlayer',
    name: 'func_175148_a', desc: '(Lnet/minecraft/entity/player/EnumPlayerModelParts;)Z',
    args: [{}], receiver: {} });
check('a boolean the client answered is handed out as data',
    answers.length === 1 && answers[0] === 'net.minecraft.entity.player.EntityPlayer#isWearing=false',
    JSON.stringify(answers));
askedRuntime.client.mount('net.minecraft.entity.player.EntityPlayer', 'isWearing', () => 1);
askedRuntime.invoke({ kind: 'invokevirtual', owner: 'net.minecraft.entity.player.EntityPlayer',
    name: 'func_175148_a', desc: '(Lnet/minecraft/entity/player/EnumPlayerModelParts;)Z',
    args: [{}], receiver: {} });
check('and 1 from the client is a yes', answers[1] === 'net.minecraft.entity.player.EntityPlayer#isWearing=true',
    JSON.stringify(answers));
askedRuntime.client.mount('net.minecraft.entity.player.EntityPlayer', 'getFoodStats', () => 20);
askedRuntime.invoke({ kind: 'invokevirtual', owner: 'net.minecraft.entity.player.EntityPlayer',
    name: 'func_71024_bL', desc: '()Lnet/minecraft/util/FoodStats;', args: [], receiver: {} });
check('a method whose answer is not a boolean is not reported as one',
    answers.length === 2, JSON.stringify(answers));

/* ---------- methods this client build pruned ---------- */
/* a log that remembers, so a shim that reports instead of throwing is still
 * checkable: reporting is the whole point of not throwing */
const shimLog = [];
const shimRuntime = createRuntime({ srg, loadedMods: [],
    log: { log: m => shimLog.push(String(m)), warn: m => shimLog.push(String(m)), error: m => shimLog.push(String(m)) } });
const callShim = (owner, name, desc, args, receiver) => shimRuntime.invoke({
    owner, name, desc, args: args || [], receiver,
    kind: receiver !== undefined && receiver !== null ? 'invokevirtual' : 'invokestatic'
});
/* a client-shaped object: what TeaVM makes, `$` names and `$meta` on the class */
function clientTexture(id) {
  const Ctor = function () {};
  Ctor.$meta = { name: 'net.minecraft.client.renderer.texture.SimpleTexture' };
  const tex = new Ctor();
  tex.$getGlTextureId = function () { return id; };
  return tex;
}
function clientTextureManager(textures) {
  const Ctor = function () {};
  Ctor.$meta = { name: 'net.minecraft.client.renderer.texture.TextureManager' };
  const mgr = new Ctor();
  mgr.$getTexture = function (rl) { return textures[String(rl)] || null; };
  return mgr;
}
check('the pruned overload is a shim, not an invention',
    shimRuntime.shims.names().indexOf('net.minecraft.client.renderer.texture.TextureManager#bindTexture') >= 0,
    JSON.stringify(shimRuntime.shims.names()));

const bound = [];
shimRuntime.client.useStaticResolver((owner, member) => (owner === 'net.minecraft.client.renderer.GlStateManager'
    && member === 'bindTexture' ? (id) => { bound.push(id); } : null));
const manager = clientTextureManager({})
manager.$mapTextureObjects = {};
const RL2 = shimRuntime.minecraftClasses['net.minecraft.util.ResourceLocation'];
/* the client has no texture for it: the shim says which location, and stops */
/* the client has no texture for it: the shim names the location and binds nothing.
 * It must not throw — a throw here does not skip a frame, it aborts a handler inside
 * whatever client call invoked it, which is a frozen game, not a skipped frame. */
let textureError = null;
let boundBefore = bound.length;
try {
    callShim('net.minecraft.client.renderer.texture.TextureManager', 'func_110577_a',
        '(Lnet/minecraft/util/ResourceLocation;)V',
        [new RL2('appleskin', 'textures/icons.png')], manager);
} catch (e) {
    textureError = e;
}
check('a location the client has not loaded does not throw out of bindTexture',
    textureError === null, textureError && textureError.message);
check('and nothing is bound in its place', bound.length === boundBefore, JSON.stringify(bound));
check('and the location is reported by name',
    shimLog.some(l => /appleskin:textures\/icons\.png/.test(l)), shimLog.slice(-2).join(' | '));
/* once, not once a frame: three frames of the same missing texture are one line */
const linesBefore = shimLog.filter(l => /appleskin:textures\/icons\.png/.test(l)).length;
callShim('net.minecraft.client.renderer.texture.TextureManager', 'func_110577_a',
    '(Lnet/minecraft/util/ResourceLocation;)V',
    [new RL2('appleskin', 'textures/icons.png')], manager);
check('...reported once, not once per frame',
    shimLog.filter(l => /appleskin:textures\/icons\.png/.test(l)).length === linesBefore,
    shimLog.slice(-2).join(' | '));

/* with the texture present, the shim does what 1.12.2 does: bind its GL id */
const withTexture = clientTextureManager({
    'appleskin:textures/icons.png': clientTexture(17)
});
withTexture.$mapTextureObjects = {};
callShim('net.minecraft.client.renderer.texture.TextureManager', 'func_110577_a',
    '(Lnet/minecraft/util/ResourceLocation;)V',
    [new RL2('appleskin', 'textures/icons.png')], withTexture);
check('and a loaded one is bound by its gl id', bound[0] === 17, JSON.stringify(bound));
check('bindTexture(ITextureObject), the overload this build kept, still works',
    (() => {
        bound.length = 0;
        callShim('net.minecraft.client.renderer.texture.TextureManager', 'func_110577_a',
            '(Lnet/minecraft/client/renderer/texture/ITextureObject;)V',
            [clientTexture(23)], withTexture);
        return bound[0] === 23;
    })(), JSON.stringify(bound));

/* a client object the game has not made yet is not a missing symbol */
let nullError = null;
try {
    /* the receiver was null on the stack: the object exists in the build, the
     * game has not made one — an invokevirtual either way */
    shimRuntime.invoke({
        kind: 'invokevirtual', owner: 'net.minecraft.client.gui.GuiIngame',
        name: 'func_73729_b', desc: '(IIIII)V', args: [0, 0, 0, 0, 0], receiver: null
    });
} catch (e) { nullError = e; }
check('calling a client method on a null object says so',
    !!nullError && /on null/.test(nullError.message) && /GuiIngame/.test(nullError.message),
    nullError && nullError.message);

/* ---------- Guava: the collection factories Forge ships ----------
 * 3dSkinLayers builds the set of items that hide its 3D layers with
 * `Sets.newHashSet(Items.SKULL)` and its model parts with `Lists.newArrayList(...)`.
 * Both arrive as the varargs array, and the answer has to be a Java collection the
 * client's own `contains`/`iterator` can take — not a JS Set a mod cannot read.
 */
const guava = createRuntime({ srg, loadedMods: [] });
const skull = { $class: 'net.minecraft.item.Item', $name: 'skull' };
const hashSet = guava.invoke({ kind: 'invokestatic', owner: 'com.google.common.collect.Sets',
    name: 'newHashSet', desc: '([Ljava/lang/Object;)Ljava/util/HashSet;', args: [[skull]] });
check('Sets.newHashSet(Object...) answers with a java Set holding the argument',
    hashSet && typeof hashSet.contains === 'function' && hashSet.contains(skull)
    && hashSet.size() === 1, JSON.stringify(hashSet && hashSet.size && hashSet.size()));
check('and it is not a one-element set of the array itself',
    hashSet && !hashSet.contains([skull]));
const emptySet = guava.invoke({ kind: 'invokestatic', owner: 'com.google.common.collect.Sets',
    name: 'newHashSet', desc: '()Ljava/util/HashSet;', args: [] });
check('the no-argument overload is an empty set, not a miss',
    emptySet && emptySet.size() === 0);
const fromIterable = guava.invoke({ kind: 'invokestatic', owner: 'com.google.common.collect.Lists',
    name: 'newArrayList', desc: '(Ljava/lang/Iterable;)Ljava/util/ArrayList;', args: [hashSet] });
check('Lists.newArrayList(Iterable) copies the elements out of that collection',
    fromIterable && fromIterable.size() === 1 && fromIterable.get(0) === skull,
    JSON.stringify(fromIterable && fromIterable.size && fromIterable.size()));
const listed = guava.invoke({ kind: 'invokestatic', owner: 'com.google.common.collect.Lists',
    name: 'newArrayList', desc: '([Ljava/lang/Object;)Ljava/util/ArrayList;', args: [[1, 2, 3]] });
check('and the varargs form keeps the order it was given',
    listed && listed.size() === 3 && listed.get(0) === 1 && listed.get(2) === 3);

/* ---------- `getstatic` initialises the class, as the JVM does ----------
 * `EnumPlayerModelParts.LEFT_PANTS_LEG` is a static variable this build fills in
 * `<clinit>`; a mod that reads it before the client touched the class would get
 * `null` for a constant it treats as present. So the port runs the class's
 * initialiser once, on the first read, and never twice.
 */
const initRuntime = createRuntime({ srg, loadedMods: [] });
const PARTS = 'net.minecraft.entity.player.EnumPlayerModelParts';
let partInits = 0;
initRuntime.client.useClassInitializer(function (owner) {
    if (owner !== PARTS) return false;
    partInits += 1;
    /* the client's `<clinit>` fills the variable; the resolver then finds it */
    initRuntime.client.mount(PARTS, 'LEFT_PANTS_LEG', function () {
        return { $enum: 'LEFT_PANTS_LEG' };
    });
    return true;
});
const part = initRuntime.getStatic(PARTS, 'LEFT_PANTS_LEG',
    'Lnet/minecraft/entity/player/EnumPlayerModelParts;');
check('a static read before the client touched the class is initialised, not null',
    part && part.$enum === 'LEFT_PANTS_LEG', JSON.stringify(part));
check('and the class is initialised once, not on every read',
    partInits === 1 && (initRuntime.getStatic(PARTS, 'LEFT_PANTS_LEG',
        'Lnet/minecraft/entity/player/EnumPlayerModelParts;') || {}).$enum === 'LEFT_PANTS_LEG'
    && partInits === 1, String(partInits));

/* ---------- `Collection.toArray(Object[])` ----------
 * 3dSkinLayers' `SolidPixelWrapper.addPixel` turns the set of model parts into an
 * array and writes through it; java returns the array it was given when it is long
 * enough, and the caller keeps that reference.
 */
const collections = createRuntime({ srg, loadedMods: [] });
const setParts = new (require('../tools/forgejs/forge/jdk').JavaSet)(['a', 'b']);
const outParts = collections.invoke({ kind: 'invokevirtual', owner: 'java.util.Set',
    name: 'toArray', desc: '([Ljava/lang/Object;)[Ljava/lang/Object;',
    args: [[null, null, null]], receiver: setParts });
check('Set.toArray(Object[]) fills the array it was handed',
    Array.isArray(outParts) && outParts[0] === 'a' && outParts[1] === 'b' && outParts[2] === null,
    JSON.stringify(outParts));
check('and a too-small array comes back grown, not truncated',
    JSON.stringify(collections.invoke({ kind: 'invokevirtual', owner: 'java.util.List',
        name: 'toArray', desc: '([Ljava/lang/Object;)[Ljava/lang/Object;',
        args: [[]], receiver: new (require('../tools/forgejs/forge/jdk').JavaList)([1, 2]) })) === '[1,2]');
check('the no-argument form is still the collection\'s own array',
    JSON.stringify(collections.invoke({ kind: 'invokevirtual', owner: 'java.util.Set',
        name: 'toArray', desc: '()[Ljava/lang/Object;', args: [], receiver: setParts })) === '["a","b"]');

/* ---------- what loader is this? ----------
 * zume decides which of its mixin sets to use by asking whether a class file is on
 * the classpath, and refuses to start when the answer is "none of them". 1.12.2
 * Forge has `cpw.mods.fml.client.registry.ClientRegistry` and the port implements
 * `registerKeyBinding` on it, so the port must answer that it is there — and must
 * still say no for a 1.7.10-only class.
 */
const loaderRuntime = createRuntime({ srg, loadedMods: [] });
const forName = name => {
    try {
        return loaderRuntime.invoke({ kind: 'invokestatic', owner: 'java.lang.Class',
            name: 'forName', desc: '(Ljava/lang/String;)Ljava/lang/Class;', args: [name] });
    } catch (e) { return e; }
};
const legacyRegistry = forName('cpw.mods.fml.client.registry.ClientRegistry');
check('Class.forName finds the legacy keybind registry the port answers',
    legacyRegistry && legacyRegistry.$class === 'cpw.mods.fml.client.registry.ClientRegistry',
    JSON.stringify(legacyRegistry));
check('and a class nobody has is still a ClassNotFoundException',
    /ClassNotFoundException/.test(String(forName('cpw.mods.fml.client.registry.KeyBindingRegistry').$throwable)));
check('ClassLoader.getResource agrees with Class.forName',
    JSON.stringify(loaderRuntime.invoke({ kind: 'invokevirtual', owner: 'java.lang.ClassLoader',
        name: 'getResource', desc: '(Ljava/lang/String;)Ljava/net/URL;',
        args: ['cpw/mods/fml/client/registry/ClientRegistry.class'], receiver: { $classLoader: true } }))
    === JSON.stringify({ $resource: 'cpw/mods/fml/client/registry/ClientRegistry.class' }));

/* ---------- `Enum.valueOf(Class, String)` ----------
 * Every jar enum's generated `valueOf(String)` ends in this call, and it is how a
 * config value becomes a constant. The name has to match a constant the enum really
 * has; anything else is java's IllegalArgumentException, not a null.
 */
const enumRuntime = createRuntime({ srg, loadedMods: [] });
const sideEnum = enumRuntime.invoke({ kind: 'invokestatic', owner: 'java.lang.Enum', name: 'valueOf',
    desc: '(Ljava/lang/Class;Ljava/lang/String;)Ljava/lang/Enum;',
    args: [{ $class: 'net.minecraftforge.fml.relauncher.Side' }, 'CLIENT'] });
check('Enum.valueOf answers the constant the port declared for that class',
    sideEnum && sideEnum.name === 'CLIENT', JSON.stringify(sideEnum && sideEnum.name));
check('and a name the enum does not have is an IllegalArgumentException',
    (() => {
        try {
            enumRuntime.invoke({ kind: 'invokestatic', owner: 'java.lang.Enum', name: 'valueOf',
                desc: '(Ljava/lang/Class;Ljava/lang/String;)Ljava/lang/Enum;',
                args: [{ $class: 'net.minecraftforge.fml.relauncher.Side' }, 'SIDEWAYS'] });
            return false;
        } catch (e) { return /IllegalArgumentException/.test(String(e.$throwable)); }
    })(), 'expected IllegalArgumentException');

/* ---------- LWJGL's vectors ----------
 * 3dSkinLayers builds its cube vertices out of `new Vector3f(x, y, z)` and reads
 * `getX()`/`x` off them; LWJGL ships with the game, not with Minecraft, so no build
 * of the client has the class and the port has to answer it.
 */
const V = 'org.lwjgl.util.vector.Vector3f';
const vec = createRuntime({ srg, loadedMods: [] });
const makeVec = (x, y, z) => {
    const holder = vec.newObject(V);
    vec.construct(holder, V, '(FFF)V', [x, y, z]);
    return holder.$instance;
};
const vertex = makeVec(0.5, -1, 2);
check('a Vector3f keeps the three numbers it was built with',
    vertex.x === 0.5 && vertex.y === -1 && vertex.z === 2 && vertex.getX() === 0.5,
    JSON.stringify([vertex.x, vertex.y, vertex.z]));
check('and the field a jar writes is the field it reads back',
    (vertex.setX(3), vertex.x === 3 && vertex.getX() === 3));
check('components are stored at float precision, like a float field',
    makeVec(0.1, 0, 0).x === Math.fround(0.1) && makeVec(0.1, 0, 0).x !== 0.1,
    String(makeVec(0.1, 0, 0).x));

/* LWJGL's chaining habit: the arithmetic mutates the receiver *and* returns it */
const moved = makeVec(1, 2, 3);
check('add mutates in place and answers the same object',
    moved.add({ x: 1, y: 1, z: 1 }) === moved && moved.x === 2 && moved.y === 3 && moved.z === 4,
    JSON.stringify([moved.x, moved.y, moved.z]));
check('normalise answers a unit vector in place',
    Math.abs(makeVec(0, 3, 4).normalise().length() - 1) < 1e-6);
check('a zero vector normalises to itself rather than NaN',
    makeVec(0, 0, 0).normalise().y === 0);
check('cross product is right-handed, as LWJGL computes it',
    JSON.stringify((() => { const v = makeVec(1, 0, 0).cross({ x: 0, y: 1, z: 0 }); return [v.x, v.y, v.z]; })())
    === '[0,0,1]');

check('the class is on the classpath, so a mod probing for it is told yes',
    (() => {
        try {
            return vec.invoke({ kind: 'invokestatic', owner: 'java.lang.Class', name: 'forName',
                desc: '(Ljava/lang/String;)Ljava/lang/Class;', args: [V] }).$class === V;
        } catch (e) { return false; }
    })());

/* ---------- a stopped method says which java exception it was ----------
 * `zume.b.<init>` throws `AssertionError("Mixins did not load! …")` when it cannot
 * recognise the loader. The panel prints the error's message, so "java exception"
 * alone would leave the player with a mod that silently refuses to start.
 */
const { JsException } = require('../tools/forgejs/jvm/interp');
const refusal = new JsException({ $throwable: 'java.lang.AssertionError',
    $javaMessage: 'Mixins did not load! Zume requires Mixins.' });
check('a thrown java object is reported by type and text',
    /java\.lang\.AssertionError: Mixins did not load! Zume requires Mixins\./.test(refusal.message),
    refusal.message);
check('and it is still a java exception, so a report can tell it apart',
    /^java exception/.test(refusal.message), refusal.message);

{
    const assert = require('node:assert/strict');
    const { Stopwatch, TIME_UNIT } = require('../tools/forgejs/forge/stopwatch');
    let now = 0;
    const watch = new Stopwatch(() => now).start();
    now = 1500000;
    watch.stop();
    now = 8000000;
    assert.throws(() => watch.stop(), { $throwable: 'java.lang.IllegalStateException' });
    check('Stopwatch truncates units and excludes stopped time', watch.elapsed(TIME_UNIT.MILLISECONDS) === 1 &&
        watch.elapsed(TIME_UNIT.MICROSECONDS) === 1500 && watch.reset().elapsed(TIME_UNIT.NANOSECONDS) === 0);

    for (const [type, count] of [['ImmutableSetMultimap', 1], ['ImmutableListMultimap', 2]]) {
        const owner = 'com.google.common.collect.' + type;
        const desc = 'L' + owner.replace(/\./g, '/') + ';';
        const builderDesc = desc.slice(0, -1) + '$Builder;';
        const builder = call(owner, 'builder', '()' + builderDesc);
        const values = call('com.google.common.collect.ImmutableList', 'of',
            '(Ljava/lang/Object;Ljava/lang/Object;)Lcom/google/common/collect/ImmutableList;', ['alias', 'alias']);
        call(owner + '$Builder', 'putAll', '(Ljava/lang/Object;Ljava/lang/Iterable;)' + builderDesc, ['mod', values], builder);
        const snapshot = call(owner + '$Builder', 'build', '()' + desc, [], builder);
        builder.put('mod', 'later');
        check(type + ' bulk builder preserves its collection semantics and snapshots', snapshot.size() === count &&
            snapshot.get('mod').size() === count && snapshot.get('missing').isEmpty());
    }

    const { OWNER, BAR } = require('../tools/forgejs/forge/progress');
    const bar = call(OWNER, 'push', '(Ljava/lang/String;I)' + BAR, ['Loading', 1]);
    const active = () => call(OWNER, 'barIterator', '()Ljava/util/Iterator;');
    const pop = () => call(OWNER, 'pop', '(' + BAR + ')V', [bar]);
    assert.throws(pop, { $throwable: 'java.lang.IllegalStateException' });
    check('Forge progress retains an unfinished bar', active().next() === bar && bar.getStep() === 0);
    call(OWNER + '$ProgressBar', 'step', '(Ljava/lang/String;)V', ['Indexing'], bar);
    assert.throws(() => bar.step('Overflow'), { $throwable: 'java.lang.IllegalStateException' });
    pop();
    check('Forge progress tracks the message and removes completed bars', bar.getMessage() === 'Indexing' && !active().hasNext());
}

{
    const cap = 'Lnet/minecraftforge/common/capabilities/Capability;';
    const fluidItem = runtime.getStatic('net.minecraftforge.fluids.capability.CapabilityFluidHandler',
        'FLUID_HANDLER_ITEM_CAPABILITY', cap);
    const query = '(' + cap + 'Lnet/minecraft/util/EnumFacing;)';
    const stack = {};
    check('stock stacks report no Forge fluid item provider', fluidItem != null &&
        call('net.minecraft.item.ItemStack', 'hasCapability', query + 'Z', [fluidItem, null], stack) === false &&
        call('net.minecraft.item.ItemStack', 'getCapability', query + 'Ljava/lang/Object;', [fluidItem, null], stack) === null);
}

{
    const source = { data: new Int32Array([7, -3]) };
    const padded = call('java.util.Arrays', 'copyOf', '([II)[I', [source, 3]);
    const trimmed = call('java.util.Arrays', 'copyOf', '([II)[I', [source, 1]);
    padded[0] = 12;
    check('Arrays.copyOf int[] preserves input and supports padding and truncation',
        source.data[0] === 7 && padded.join(',') === '12,-3,0' && trimmed.join(',') === '7');
    const owner = 'com.google.common.collect.ArrayListMultimap';
    const map = call(owner, 'create', '()Lcom/google/common/collect/ArrayListMultimap;');
    const view = map.get('key');
    check('ArrayListMultimap reads absent keys without adding entries', view.isEmpty() && !map.containsKey('key'));
    view.add('a');
    map.put('key', 'a');
    check('ArrayListMultimap views are live and preserve duplicates', map.size() === 2 && view.size() === 2);
    map.clear();
    check('ArrayListMultimap clear also clears outstanding views', view.isEmpty() && map.isEmpty());
}

{
    const invokeArray = (name, desc, ...args) => call('java.util.Arrays', name, desc, args);
    for (const kind of 'ZBCSIJFD') {
        const one = kind === 'J' ? 1n : 1;
        const zero = kind === 'J' ? 0n : 0;
        const array = [one, zero];
        const copied = invokeArray('copyOfRange', `([${kind}II)[${kind}`, array, 1, 4);
        invokeArray('fill', `([${kind}II${kind})V`, copied, 1, 3, one);
        check(`Arrays range copy, fill and equals support ${kind}[]`, array[1] === zero &&
            invokeArray('equals', `([${kind}[${kind})Z`, copied, [zero, one, one]));
    }
    const unsorted = { data: new Int32Array([10, -2, 4, 1]) };
    invokeArray('sort', '([I)V', unsorted);
    check('Arrays.sort int[] sorts TeaVM storage numerically in place', Array.from(unsorted.data).join(',') === '-2,1,4,10');
    const ranged = [10, 4, 1, -2];
    invokeArray('sort', '([III)V', ranged, 1, 3);
    check('Arrays.sort range preserves elements outside the range', ranged.join(',') === '10,1,4,-2');
    const floats = [NaN, 0, -0, -1];
    invokeArray('sort', '([D)V', floats);
    check('Arrays.sort puts negative zero before positive zero and NaN last', floats[0] === -1 && Object.is(floats[1], -0) && Object.is(floats[2], 0) && Number.isNaN(floats[3]));
    const obj = {};
    const objects = invokeArray('copyOf', '([Ljava/lang/Object;I)[Ljava/lang/Object;', [obj], 2);
    check('Object array copying preserves references and pads with null', objects[0] === obj && objects[1] === null);
    check('Floating array equality distinguishes signed zero and recognizes NaN',
        invokeArray('equals', '([D[D)Z', [NaN], [NaN]) && !invokeArray('equals', '([D[D)Z', [-0], [0]));
    require('node:assert/strict').throws(() => invokeArray('fill', '([IIII)V', [0], 1, 2, 3),
        { $throwable: 'java.lang.ArrayIndexOutOfBoundsException' });
}

{
    const prefix = 'com.google.common.collect.';
    const type = name => 'Lcom/google/common/collect/' + name + ';';
    const map = call(prefix + 'ArrayListMultimap', 'create', '()' + type('ArrayListMultimap'));
    const keys = map.keySet(), values = map.values(), entries = map.entries();
    const list = map.get('a');
    list.add('x');
    call(prefix + 'ListMultimap', 'putAll', '(Ljava/lang/Object;Ljava/lang/Iterable;)Z', ['a', list], map);
    check('mutable multimap bulk insertion handles its own per-key view', list.size() === 2 && keys.contains('a') &&
        entries.size() === 2 && values.size() === 2);
    const unique = call(prefix + 'ImmutableSetMultimap', 'copyOf', '(' + type('Multimap') + ')' + type('ImmutableSetMultimap'), [map]);
    const ordered = call(prefix + 'ImmutableListMultimap', 'copyOf', '(' + type('Multimap') + ')' + type('ImmutableListMultimap'), [map]);
    check('immutable multimap snapshots preserve list duplicates or deduplicate set values', ordered.size() === 2 &&
        unique.size() === 1 && unique.containsEntry('a', 'x') && unique.containsValue('x'));
    check('immutable multimap inverse swaps pairs and caches the reverse', ordered.inverse().get('x').size() === 2 &&
        ordered.inverse().inverse() === ordered);
    const old = call(prefix + 'ListMultimap', 'replaceValues', '(Ljava/lang/Object;Ljava/lang/Iterable;)Ljava/util/List;',
        ['a', list], map);
    check('replaceValues snapshots its input before clearing the existing key', old !== list && old.size() === 2 && list.size() === 2);
    check('remove and removeAll update outstanding aggregate and per-key views', map.remove('a', 'x') &&
        map.removeAll('a').size() === 1 && keys.isEmpty() && values.isEmpty() && entries.isEmpty() && list.isEmpty() && ordered.size() === 2);
    const assert = require('node:assert/strict');
    assert.throws(() => ordered.put('b', 'y'), /UnsupportedOperationException/);
    assert.throws(() => unique.entries().iterator().remove(), /UnsupportedOperationException/);
}

{
    const { createFluids } = require('../tools/forgejs/forge/fluids');
    const makeNBT = (data = {}) => ({ data });
    const nativeBlocks = new Map();
    const fluidRuntime = createFluids({
        block: name => { if (!nativeBlocks.has(name)) nativeBlocks.set(name, { name }); return nativeBlocks.get(name); }, translate: key => `localized:${key}`, rarity: () => 'common',
        nbt: (tag, method, desc, args = []) => {
            const [key, value] = args;
            if (method === 'copy') return makeNBT(structuredClone(tag.data));
            if (method === 'equals') return require('node:util').isDeepStrictEqual(tag.data, key.data);
            if (method === 'hasKey') return Object.hasOwn(tag.data, key) && (value !== 8 || typeof tag.data[key] === 'string');
            if (method.startsWith('set')) { tag.data[key] = value; return; }
            return tag.data[key];
        }
    });
    const base = 'net.minecraftforge.fluids.';
    const registry = fluidRuntime.methods[base + 'FluidRegistry'];
    const { WATER, LAVA } = fluidRuntime.fields[base + 'FluidRegistry'];
    check('vanilla fluids retain native block links, properties, and translation keys', WATER.getBlock().name === 'WATER' &&
        LAVA.getTemperature() === 1300 && LAVA.getLuminosity() === 15 && WATER.getLocalizedName() === 'localized:tile.water.name');
    check('default fluid names expose the namespace used by ingredient helpers', registry.getDefaultFluidName(WATER) === 'water' && registry.getDefaultFluidName(LAVA) === 'lava');
    check('fluid registry resolves native blocks and ignores unrelated blocks', registry.lookupFluidForBlock(WATER.getBlock()) === WATER && registry.lookupFluidForBlock(LAVA.getBlock()) === LAVA && registry.lookupFluidForBlock({}) === null);
    const flowingWater = { name: 'FLOWING_WATER' }; nativeBlocks.set('FLOWING_WATER', flowingWater);
    check('fluid registry resolves flowing water without treating ordinary blocks as fluids', registry.lookupFluidForBlock(flowingWater) === WATER && registry.lookupFluidForBlock({}) === null);
    const view = registry.getRegisteredFluids();
    const Fluid = fluidRuntime.classes[base + 'Fluid'];
    const custom = new Fluid('TestOil').setDensity(-10).setGaseous(true);
    const alternate = new Fluid('testoil');
    check('registry is live, first registration wins, and alternate stacks resolve to the default',
        registry.registerFluid(custom) && !registry.registerFluid(alternate) && registry.isFluidRegistered(alternate) &&
        !registry.isFluidDefault(alternate) && registry.getDefaultFluidName(alternate) === 'testoil' && view.get('testoil') === custom && custom.isLighterThanAir() && custom.isGaseous());
    const customBlock = {}; custom.setBlock(customBlock);
    check('fluid registry resolves registered custom blocks and IFluidBlock instances', registry.lookupFluidForBlock(customBlock) === custom && registry.lookupFluidForBlock({ getFluid: () => custom }) === custom && registry.lookupFluidForBlock(null) === null);
    const Stack = fluidRuntime.classes[base + 'FluidStack'];
    const tag = makeNBT({ quality: 2 });
    const stack = new Stack(alternate, 750, tag);
    const encoded = stack.writeToNBT(makeNBT());
    tag.data.quality = 0;
    const load = fluidRuntime.methods[base + 'FluidStack'].loadFluidStackFromNBT;
    const restored = load(encoded);
    check('fluid stacks copy tags and round-trip fluid identity, amount, and tag data', restored.isFluidStackIdentical(stack) &&
        restored.getFluid() === custom && restored.tag.data.quality === 2 && restored.copy().tag !== restored.tag);
    check('fluid stack containment compares amounts while equality ignores them', stack.containsFluid(new Stack(stack, 500)) &&
        stack.equals(new Stack(stack, 900)) && !stack.containsFluid(new Stack(stack, 900)));
    check('fluid decoding rejects unknown fluid names and invalid name tags',
        load(makeNBT({ FluidName: 'missing' })) === null && load(makeNBT({ FluidName: 42 })) === null);
    check('fluid registrations are isolated per runtime', createRuntime().invoke({ kind: 'invokestatic',
        owner: base + 'FluidRegistry', name: 'getFluid', desc: '(Ljava/lang/String;)Lnet/minecraftforge/fluids/Fluid;',
        args: ['testoil'] }) == null);
    require('node:assert/strict').throws(() => view.clear(), /UnsupportedOperationException/);
}

{
    const assert = require('node:assert/strict');
    const { JavaIterator } = require('../tools/forgejs/forge/jdk');
    const registryRuntime = createRuntime();
    const entries = new Map();
    const owner = 'net.minecraft.item.Item';
    const field = 'Lnet/minecraftforge/registries/IForgeRegistry;';
    const view = registryRuntime.mountNativeRegistry('ITEMS', owner, {
        iterate: () => new JavaIterator([...entries.values()]),
        lookup: key => entries.get(key) ?? null,
        keyOf: item => [...entries].find(([, value]) => value === item)?.[0] ?? null
    });
    const item = {}, key = 'test:item';
    const before = view.getValues();
    entries.set(key, item);
    const found = registryRuntime.invoke({ kind: 'invokestatic', owner: 'net.minecraftforge.fml.common.registry.GameRegistry',
        name: 'findRegistry', desc: '(Ljava/lang/Class;)' + field, args: [view.getRegistrySuperType()] });
    check('registry fields and GameRegistry.findRegistry share one facade', found === view &&
        registryRuntime.getStatic('net.minecraftforge.fml.common.registry.ForgeRegistries', 'ITEMS', field) === view);
    check('registry supports bidirectional lookup without substituting a default', view.containsKey(key) &&
        view.containsValue(item) && view.getValue(key) === item && view.getKey(item) === key &&
        view.getValue('missing') === null && view.getKey({}) === null);
    const entry = view.getEntries().iterator().next();
    check('registry enumeration observes current state and previous collection snapshots stay unchanged',
        before.isEmpty() && view.getValuesCollection().get(0) === item && view.getKeys().contains(key) &&
        entry.getKey() === key && entry.getValue() === item);
    const unregistered = { $javaClass: owner };
    const entryOwner = 'net.minecraftforge.registries.IForgeRegistryEntry';
    const location = 'Lnet/minecraft/util/ResourceLocation;';
    const entryCall = (name, desc, args = []) => registryRuntime.invoke({ kind: 'invokeinterface',
        owner: entryOwner, name, desc, receiver: unregistered, args });
    const setName = '(Ljava/lang/String;Ljava/lang/String;)Lnet/minecraftforge/registries/IForgeRegistryEntry;';
    check('native entries can be named once without inserting them into the registry',
        registryRuntime.isInstance(unregistered, entryOwner) && entryCall('getRegistryName', '()' + location) === null &&
        entryCall('setRegistryName', setName, ['test', 'new']) === unregistered &&
        String(entryCall('getRegistryName', '()' + location)) === 'test:new' &&
        entryCall('getRegistryType', '()Ljava/lang/Class;').$class === owner && !view.containsValue(unregistered));
    assert.throws(() => entryCall('setRegistryName', setName, ['test', 'different']), { $throwable: 'java.lang.IllegalStateException' });
    assert.throws(() => view.register(item), { $throwable: 'java.lang.UnsupportedOperationException' });
    assert.throws(() => entry.setValue({}), { $throwable: 'java.lang.UnsupportedOperationException' });
}

{
    const { JavaList, JavaIterator, JavaSet } = require('../tools/forgejs/forge/jdk');
    const local = createRuntime();
    const store = ['alpha', 'beta'];
    const target = { $jar: 'example.ModSet' };
    local.construct(target, 'java.util.AbstractSet', '()V', []);
    local.useJar({ classes: new Map(), invokeFromHost(spec) {
        if (spec.receiver === target) {
            if (spec.name === 'size') return store.length;
            if (spec.name === 'iterator') return new JavaIterator(store);
            if (spec.name === 'add') {
                if (store.includes(spec.args[0])) return false;
                store.push(spec.args[0]); return true;
            }
        }
        if (typeof spec.receiver?.[spec.name] === 'function') return spec.receiver[spec.name](...spec.args);
        return local.invoke(spec);
    } });
    const invoke = (name, desc, ...args) => local.invoke({ owner: 'java.util.Set', name, desc, receiver: target, args, kind: 'invokeinterface' });
    check('a JAR AbstractSet is a Set, Collection and Iterable, but not a List',
        local.isInstance(target, 'java.util.Set') && local.isInstance(target, 'java.util.Collection') &&
        local.isInstance(target, 'java.lang.Iterable') && !local.isInstance(target, 'java.util.List'));
    check('inherited collection operations dispatch to the JAR overrides', invoke('contains', '(Ljava/lang/Object;)Z', 'beta') &&
        invoke('addAll', '(Ljava/util/Collection;)Z', new JavaList(['beta', 'gamma'])) && store.length === 3);
    check('inherited set equality compares membership, not iteration order',
        invoke('equals', '(Ljava/lang/Object;)Z', new JavaSet(['gamma', 'alpha', 'beta'])));
    const array = { data: ['old', 'old', 'old', 'old', 'tail'] };
    check('inherited toArray fills and returns the caller array',
        invoke('toArray', '([Ljava/lang/Object;)[Ljava/lang/Object;', array) === array &&
        array.data.join('|') === 'alpha|beta|gamma||tail');
    check('inherited retainAll removes through the overriding iterator', invoke('retainAll', '(Ljava/util/Collection;)Z',
        new JavaList(['beta'])) && store.join(',') === 'beta');
    invoke('clear', '()V');
    check('inherited clear removes all elements and isEmpty uses virtual size', invoke('isEmpty', '()Z'));
}

{
    const assert = require('node:assert/strict');
    const { JavaList, JavaMap } = require('../tools/forgejs/forge/jdk');
    const source = new JavaList(['x', 'x']);
    const construct = (owner, desc, args) => {
        const holder = runtime.newObject(owner);
        runtime.construct(holder, owner, desc, args);
        return holder.$instance;
    };
    const copy = construct('java.util.ArrayList', '(Ljava/util/Collection;)V', [source]);
    const set = construct('java.util.LinkedHashSet', '(Ljava/util/Collection;)V', [source]);
    check('collection copy constructors consume Java iterators', copy.size() === 2 && set.size() === 1 &&
        construct('java.util.ArrayList', '(I)V', [8]).isEmpty());
    const sourceMap = new JavaMap([['second', 2], ['first', 1]]);
    const owner = 'com.google.common.collect.ImmutableMap';
    const mapDesc = 'Lcom/google/common/collect/ImmutableMap;';
    const builderDesc = 'Lcom/google/common/collect/ImmutableMap$Builder;';
    const snapshot = call(owner, 'copyOf', '(Ljava/util/Map;)' + mapDesc, [sourceMap]);
    const builder = call(owner, 'builder', '()' + builderDesc);
    call(owner + '$Builder', 'putAll', '(Ljava/lang/Iterable;)' + builderDesc, [sourceMap.entrySet()], builder);
    call(owner + '$Builder', 'orderEntriesByValue', '(Ljava/util/Comparator;)' + builderDesc,
        [{ compare: (a, b) => a - b }], builder);
    sourceMap.put('third', 3);
    check('immutable map copy and bulk builder snapshot independently and support value ordering',
        snapshot.size() === 2 && builder.build().keySet().toArray().join(',') === 'first,second');
    const view = call('java.util.Collections', 'unmodifiableList', '(Ljava/util/List;)Ljava/util/List;', [source]);
    source.add('later');
    const cursor = call('java.util.List', 'iterator', '()Ljava/util/Iterator;', [], view);
    check('unmodifiable collections are live views and preserve their interface', runtime.isInstance(view, 'java.util.List') &&
        call('java.util.List', 'get', '(I)Ljava/lang/Object;', [2], view) === 'later' && cursor.next() === 'x');
    assert.throws(() => cursor.remove(), { $throwable: 'java.lang.UnsupportedOperationException' });
    assert.throws(() => call('java.util.List', 'add', '(Ljava/lang/Object;)Z', ['blocked'], view),
        { $throwable: 'java.lang.UnsupportedOperationException' });

    const fieldClient = createClientBindings({ translate: name => name });
    const enchant = {};
    check('native enchantment and recipe data aliases resolve explicitly',
        fieldClient.field('net.minecraft.enchantment.EnchantmentData', { $enchantmentobj: enchant }, 'enchantment').value === enchant &&
        fieldClient.field('net.minecraft.item.crafting.ShapelessRecipes', { $recipeItems0: source }, 'recipeItems').value === source &&
        fieldClient.field('net.minecraft.item.crafting.Ingredient', { $field_194140_c: [1] }, 'matchingStacksPacked').value[0] === 1);
}

{
    const assert = require('node:assert/strict');
    const local = createRuntime();
    const Root = function () {};
    const Interface = function () {};
    const Native = function () {};
    Root.$meta = { name: 'example.Root', superclass: null, supertypes: [] };
    Interface.$meta = { name: 'example.Interface', superclass: null, supertypes: [] };
    Native.$meta = { name: 'example.Native', superclass: Root, supertypes: [Root, Interface] };
    local.useClassResolver(name => ({ 'example.Root': Root, 'example.Native': Native, 'example.Interface': Interface })[name]);
    const classOf = receiver => local.invoke({ owner: 'java.lang.Object', name: 'getClass',
        desc: '()Ljava/lang/Class;', kind: 'invokevirtual', receiver });
    const reflect = (receiver, name, desc, args = []) => local.invoke({ owner: 'java.lang.Class', name, desc,
        kind: 'invokevirtual', receiver, args });
    const native = new Native();
    const token = classOf(native);
    check('native class identity matches a canonical class literal and shares native hierarchy',
        token === local.classToken('example/Native') && token === classOf(new Native()) &&
        reflect(token, 'getSuperclass', '()Ljava/lang/Class;') === local.classToken('example.Root') &&
        reflect(token, 'getInterfaces', '()[Ljava/lang/Class;')[0] === local.classToken('example.Interface'));
    check('class casts and type tests respect native assignability',
        reflect(local.classToken('example.Interface'), 'cast', '(Ljava/lang/Object;)Ljava/lang/Object;', [native]) === native &&
        !reflect(token, 'isInstance', '(Ljava/lang/Object;)Z', [new Root()]));
    assert.throws(() => reflect(token, 'cast', '(Ljava/lang/Object;)Ljava/lang/Object;', [new Root()]),
        { $throwable: 'java.lang.ClassCastException' });
    assert.throws(() => classOf(null), { $throwable: 'java.lang.NullPointerException' });
    const array = classOf(local.newArray('long', 1));
    const refs = classOf(local.newArray('ref', 1, 'example/Native'));
    check('array class tokens expose primitive and reference component types', reflect(array, 'isArray', '()Z') &&
        reflect(array, 'getComponentType', '()Ljava/lang/Class;') === local.classToken('long') &&
        reflect(refs, 'getComponentType', '()Ljava/lang/Class;') === token);
    check('class literals and class lookups use the same token', local.invoke({ owner: 'java.lang.Class', name: 'forName',
        kind: 'invokestatic', desc: '(Ljava/lang/String;)Ljava/lang/Class;', args: ['java.lang.String'] }) === classOf('text'));
}

{
    const assert = require('node:assert/strict');
    const owner = 'java.text.NumberFormat';
    const type = 'Ljava/text/NumberFormat;';
    const decimal = call(owner, 'getNumberInstance', '()' + type);
    decimal.setMaximumFractionDigits(2);
    decimal.setMinimumFractionDigits(1);
    check('decimal formatting respects grouping, fraction bounds and 64-bit inputs',
        decimal.format(1234.5) === '1,234.5' && decimal.format(9007199254740993n) === '9,007,199,254,740,993.0');
    decimal.setGroupingUsed(false);
    decimal.setMaximumFractionDigits(0);
    check('digit bounds stay consistent when reducing the maximum', decimal.getMinimumFractionDigits() === 0 && decimal.format(1234) === '1234');
    const german = runtime.getStatic('java.util.Locale', 'GERMANY', 'Ljava/util/Locale;');
    const localized = call(owner, 'getInstance', '(Ljava/util/Locale;)' + type, [german]);
    check('locale overload formats and parses localized separators', localized.format(1234.5) === '1.234,5' && localized.parse('1.234,5') === 1234.5);
    const integer = call(owner, 'getIntegerInstance', '()' + type);
    const percent = call(owner, 'getPercentInstance', '()' + type);
    check('integer and percent factory modes apply their own rounding and parsing', integer.parse('12.75') === 12 &&
        integer.format(2.5) === '2' && percent.format(0.25) === '25%' && percent.parse('25%') === 0.25);
    const pre = 'com.google.common.base.Preconditions';
    check('Guava checks return values and distinguish element and position bounds',
        call(pre, 'checkNotNull', '(Ljava/lang/Object;Ljava/lang/String;Ljava/lang/Object;)Ljava/lang/Object;', ['kept', '%s', 'ignored']) === 'kept' &&
        call(pre, 'checkPositionIndex', '(II)I', [3, 3]) === 3);
    assert.throws(() => call(pre, 'checkElementIndex', '(II)I', [3, 3]), { $throwable: 'java.lang.IndexOutOfBoundsException' });
    assert.throws(() => call(pre, 'checkPositionIndexes', '(III)V', [2, 1, 3]), { $throwable: 'java.lang.IndexOutOfBoundsException' });
    assert.throws(() => call(pre, 'checkArgument', '(ZLjava/lang/String;[Ljava/lang/Object;)V',
        [false, 'Invalid %s', { data: ['entry', 7] }]), { $throwable: 'java.lang.IllegalArgumentException', message: 'Invalid entry [7]' });
    assert.throws(() => call(pre, 'checkState', '(ZLjava/lang/String;CI)V', [false, '%s:%s', 65, 2]),
        { $throwable: 'java.lang.IllegalStateException', message: 'A:2' });
}

{
    const { createIngredients } = require('../tools/forgejs/forge/ingredients');
    const normal = { item: 'stone', damage: 1 }, wild = { item: 'wood', damage: 32767 };
    const variant = { item: 'wood', damage: 2 }, tool = { item: 'tool', damage: 4 };
    const empty = { stacks: [] }, combined = { stacks: [normal, wild] };
    let expansions = 0, packs = 0;
    const batch = createIngredients({ raw: ingredient => ingredient.stacks, empty: stack => !!stack.empty,
        itemOf: stack => stack.item, damage: stack => stack.damage, damageable: item => item === 'tool',
        variants: () => { expansions++; return [variant]; }, create: stacks => ({ stacks }),
        pack: ingredient => { packs++; return ingredient.stacks.map(stack => stack.damage); }, resetNative: () => {} });
    check('ingredient expansion retains raw wildcard matching and applies Forge simplicity rules',
        batch.matching(combined)[1] === variant && combined.stacks[1] === wild && batch.isSimple(combined, empty) &&
        batch.isSimple(empty, empty) && !batch.isSimple({ stacks: [tool] }, empty));
    check('ingredient packing caches expanded stacks and merge keeps raw alternatives', batch.packed(combined).join(',') === '1,2' &&
        batch.packed(combined).join(',') === '1,2' && expansions === 1 && packs === 1 &&
        batch.merge([combined, { stacks: [tool] }]).stacks[1] === wild);
    batch.invalidate(combined);
    batch.packed(combined);
    batch.invalidateAll();
    batch.packed(combined);
    check('ingredient caches can be invalidated individually and together', expansions === 3 && packs === 3);

    const base = 'org.apache.commons.lang3.tuple.';
    const make = (name, ...args) => call(base + name, 'of',
        '(Ljava/lang/Object;Ljava/lang/Object;)Lorg/apache/commons/lang3/tuple/' + name + ';', args);
    const immutable = make('Pair', 'left', 2);
    const mutable = make('MutablePair', 'left', 1);
    check('pair factory, null-first ordering and Map.Entry mutability agree with the tuple contracts',
        runtime.isInstance(immutable, 'java.util.Map$Entry') && immutable.getLeft() === 'left' &&
        mutable.compareTo(immutable) < 0 && make('ImmutablePair', null, 2).compareTo(immutable) < 0 &&
        mutable.setValue(2) === 1 && mutable.equals(immutable) && mutable.hashCode() === immutable.hashCode());
    require('node:assert/strict').throws(() => immutable.setValue(4), { $throwable: 'java.lang.UnsupportedOperationException' });
}

{
    const assert = require('node:assert/strict');
    const { JavaList, JavaSet, JavaMap, ImmutableListView } = require('../tools/forgejs/forge/jdk');
    const list = new JavaList([3, 2, 11, 4]);
    const even = { test: value => value % 2 === 0 };
    const removeIf = (owner, collection, predicate) => call(owner, 'removeIf', '(Ljava/util/function/Predicate;)Z', [predicate], collection);
    const set = new JavaSet([1, 2, 3]);
    check('removeIf mutates through list and set iterators and reports changes',
        removeIf('java.util.List', list, even) && list.items.join(',') === '3,11' &&
        removeIf('java.util.Set', set, even) && !set.contains(2) && !removeIf('java.util.Set', set, even));
    assert.throws(() => removeIf('java.util.List', new ImmutableListView([]), even), { $throwable: 'java.lang.UnsupportedOperationException' });
    call('java.util.List', 'replaceAll', '(Ljava/util/function/UnaryOperator;)V', [{ apply: n => n + 1 }], list);
    call('java.util.Collections', 'sort', '(Ljava/util/List;Ljava/util/Comparator;)V', [list, { compare: (a, b) => b - a }]);
    const observed = [];
    const iterator = list.iterator();
    observed.push(iterator.next());
    call('java.util.Iterator', 'forEachRemaining', '(Ljava/util/function/Consumer;)V', [{ accept: n => observed.push(n) }], iterator);
    check('replaceAll, comparator sort and iterator forEachRemaining dispatch callbacks', observed.join(',') === '12,4');
    const map = new JavaMap([['null', null], ['present', 3]]);
    const m = (name, desc, ...args) => call('java.util.Map', name, desc, args, map);
    const O = 'Ljava/lang/Object;', F = 'Ljava/util/function/Function;', BF = 'Ljava/util/function/BiFunction;';
    const events = [];
    check('map getOrDefault distinguishes null values from absent keys', m('getOrDefault', '(' + O + O + ')' + O, 'null', 9) === null &&
        m('getOrDefault', '(' + O + O + ')' + O, 'absent', 9) === 9);
    check('map computeIfAbsent and merge handle null insertion and computed deletion',
        m('computeIfAbsent', '(' + O + F + ')' + O, 'null', { apply: () => 2 }) === 2 &&
        m('merge', '(' + O + O + BF + ')' + O, 'present', 4, { apply: (a, b) => a + b }) === 7 &&
        m('computeIfPresent', '(' + O + BF + ')' + O, 'present', { apply: () => null }) === null && !map.containsKey('present'));
    m('replaceAll', '(' + BF + ')V', { apply: (key, value) => value * 2 });
    m('forEach', '(Ljava/util/function/BiConsumer;)V', { accept: (key, value) => events.push([key, value]) });
    check('map replaceAll writes through entries and forEach visits updated values', events[0][0] === 'null' && events[0][1] === 4 &&
        m('remove', '(' + O + O + ')Z', 'null', 4) && map.isEmpty());
}

{
    const { JarModule } = require('../tools/forgejs/jvm/bind');
    const local = createRuntime();
    const jar = new JarModule({ runtime: local });
    const make = (name, desc, captured) => jar.lambdaOf({ name: 'get', desc: '()Ljava/util/function/Supplier;',
        bootstrap: { args: [null, { kind: 8, owner: name, name: '<init>', desc }] } }, captured);
    const listFactory = make('java.util.ArrayList', '(I)V', [4]);
    const first = listFactory.get(), second = listFactory.get();
    first.add('first');
    check('constructor references allocate a new object for each call and keep captured arguments',
        first !== second && first.get(0) === 'first' && second.isEmpty() &&
        make('java.lang.StringBuilder', '(Ljava/lang/String;)V', ['captured']).get().toString() === 'captured');
    for (const [owner, type] of [['java.util.ArrayList', 'java.util.List'], ['java.util.LinkedHashSet', 'java.util.Set'], ['java.util.HashMap', 'java.util.Map']]) {
        const holder = Object.assign(Object.create({ $overridden() { return 'JAR'; } }), { $jar: 'example.Collection', $fields: new Map([['field', 3]]) });
        local.construct(holder, owner, '()V', []);
        check('runtime collection superclass keeps JAR identity and shims: ' + owner,
            local.isInstance(holder, type) && holder.$overridden() === 'JAR' && holder.$fields.get('field') === 3 && holder.isEmpty());
    }

    const { createFurnaceRecipes } = require('../tools/forgejs/forge/furnace-recipes');
    const furnace = { recipes: new Map(), xp: new Map() };
    const matches = (_furnace, a, b) => a.item === b.item && (b.damage === 32767 || a.damage === b.damage);
    const api = createFurnaceRecipes({ smelting: f => f.recipes, experience: f => f.xp,
        result: (f, input) => [...f.recipes].find(([key]) => matches(f, input, key))?.[1], empty: value => value == null,
        add: (f, input, output, xp) => { f.recipes.set(input, output); f.xp.set(output, xp); },
        itemExperience: output => output.experience ?? -1, matches, entries: map => map, unwrapExperience: value => value });
    const iron = { item: 'iron', damage: 0 };
    api.addSmeltingRecipe(furnace, { item: 'ore', damage: 32767 }, iron, 0.7);
    api.addSmeltingRecipe(furnace, { item: 'ore', damage: 2 }, { item: 'wrong' }, 1.0);
    check('furnace map is live and registration keeps the first wildcard match',
        api.getSmeltingList(furnace) === furnace.recipes && furnace.recipes.size === 1 && [...furnace.recipes.values()][0] === iron);
    check('furnace experience observes item overrides then registered values and zero fallback',
        api.getSmeltingExperience(furnace, iron) === 0.7 && api.getSmeltingExperience(furnace, { ...iron, experience: 2 }) === 2 &&
        api.getSmeltingExperience(furnace, { item: 'other' }) === 0);
}

{
    const assert = require('node:assert/strict');
    const prefix = 'it.unimi.dsi.fastutil.ints.Int2';
    for (const [kind, desc, initial, stored] of [
        ['Boolean', 'Z', false, true], ['Int', 'I', 0, 17], ['Long', 'J', 0n, 9007199254740993n],
        ['Object', 'Ljava/lang/Object;', null, 'value']
    ]) {
        const owner = prefix + kind + 'ArrayMap';
        const holder = runtime.newObject(owner);
        runtime.construct(holder, owner, '([I[' + desc + ')V', [{ data: [3] }, { data: [stored] }]);
        const map = holder.$instance;
        const invoke = (name, signature, ...args) => call(prefix + kind + 'Map', name, signature, args, map);
        check(kind + ' int map constructor and primitive reads preserve typed values', runtime.isInstance(map, prefix + kind + 'Map') &&
            invoke('get', '(I)' + desc, 3) === stored && invoke('get', '(I)' + desc, 4) === initial);
        invoke('defaultReturnValue', '(' + desc + ')V', stored);
        check(kind + ' default values are distinct from missing boxed mappings', invoke('get', '(I)' + desc, 4) === stored &&
            !invoke('containsKey', '(I)Z', 4) && call('java.util.Map', 'get', '(Ljava/lang/Object;)Ljava/lang/Object;', [4], map) === null &&
            invoke('put', '(I' + desc + ')' + desc, 4, initial) === stored && invoke('containsKey', '(I)Z', 4));
        const copy = call(owner, 'clone', '()L' + owner.replace(/\./g, '/') + ';', [], map);
        check(kind + ' primitive maps clone independently and remove typed values', invoke('remove', '(I)' + desc, 4) === initial &&
            !map.containsKey(4) && copy.containsKey(4));
    }
    const { createOreDictionary } = require('../tools/forgejs/forge/ore-dictionary');
    const notices = [];
    const ore = createOreDictionary({ describe: stack => stack, copy: stack => ({ ...stack }), fromValue: value => value,
        items: value => value, onRegister: (name, stack) => notices.push([name, stack]) });
    const wood = { item: 'wood', key: 10, meta: 32767, damage: 32767, empty: false };
    const birch = { ...wood, meta: 2, damage: 2 };
    const oak = { ...wood, meta: 0, damage: 0 };
    const cached = ore.getOres('logWood');
    ore.registerOre('logWood', wood, '');
    ore.registerOre('logWood', { ...wood }, '');
    ore.registerOre('logBirch', birch, '');
    check('ore registration deduplicates and updates pre-existing read-only lists with copies', cached.size() === 1 &&
        cached.get(0) !== wood && notices.length === 2 && !ore.doesOreNameExist('missing') && ore.getOres('missing', false).isEmpty());
    check('ore IDs include wildcard and exact damage memberships without allocating new names',
        [...ore.getOreIDs(birch)].map(ore.getOreName).join(',') === 'logWood,logBirch' &&
        [...ore.getOreIDs(oak)].map(ore.getOreName).join(',') === 'logWood' && ore.getOreName(-1) === 'Unknown' && ore.getOreNames().length === 2);
    check('ore matching applies a wildcard only on the target in non-strict mode', ore.itemMatches(wood, birch, false) &&
        !ore.itemMatches(wood, birch, true) && !ore.itemMatches(birch, wood, false) && ore.containsMatch(false, [birch], [wood]));
    assert.throws(() => cached.add(birch), /UnsupportedOperationException/);
    assert.throws(() => ore.getOreIDs({ ...wood, empty: true }), { $throwable: 'java.lang.IllegalArgumentException' });
}

{
    const assert = require('node:assert/strict');
    const { JavaList } = require('../tools/forgejs/forge/jdk');
    const { createBrewing } = require('../tools/forgejs/forge/brewing');
    const EMPTY = { count: 0 }, water = { item: 'water', count: 1 }, wart = { item: 'wart', count: 1 };
    const potion = { item: 'awkward', count: 1 }, special = { item: 'special', count: 1 };
    const brew = createBrewing({ access: { empty: stack => !stack?.count, count: stack => stack.count, copy: stack => ({ ...stack }),
        emptyStack: () => EMPTY, vanillaInput: stack => stack.item === 'water', reagent: stack => stack.item === 'wart',
        reaction: (ingredient, input) => input.item === 'water' && ingredient.item === 'wart' ? potion : input },
        call: (receiver, owner, name, desc, args = []) => receiver[name](...args), items: list => list.items,
        ores: { itemMatches: (target, input) => target.item === input.item, getOres: () => new JavaList([special]) }
    });
    const api = brew.methods, recipes = api.getRecipes();
    check('brewing dispatches native reactions and rejects stacked inputs', api.getOutput(water, wart) === potion &&
        api.getOutput({ ...water, count: 2 }, wart) === EMPTY && api.getOutput(potion, wart) === EMPTY);
    api.addRecipe(water, 'oreSpecial', special);
    const custom = api.getOutput(water, special), slots = new JavaList([water, water]);
    check('ore brewing presents a live registry and returns a copy of the custom output', recipes.size() === 2 &&
        custom !== special && custom.item === special.item && api.canBrew(slots, special, [0]));
    api.brewPotions(slots, special, { data: [1] });
    check('brewing replaces only selected slots and validates ingredients and inputs', slots.get(0) === water &&
        slots.get(1).item === special.item && api.isValidInput(water) && api.isValidIngredient(special));
    assert.throws(() => recipes.clear(), /UnsupportedOperationException/);

    const object = {};
    const identity = () => call('java.lang.System', 'identityHashCode', '(Ljava/lang/Object;)I', [object]);
    const hash = call('com.google.common.base.Objects', 'hashCode', '([Ljava/lang/Object;)I', [{ data: ['a', null, 4] }]);
    check('Objects helpers hash varargs in order and preserve object identity', hash === ((31 + 97) * 31 * 31 + 4) &&
        identity() === identity() && call('java.util.Objects', 'hashCode', '(Ljava/lang/Object;)I', [object]) === identity());
    const comparator = call('java.util.Comparator', 'comparingInt', '(Ljava/util/function/ToIntFunction;)Ljava/util/Comparator;',
        [{ applyAsInt: value => value.rank }]);
    const chained = call('java.util.Comparator', 'thenComparing', '(Ljava/util/function/Function;)Ljava/util/Comparator;',
        [{ apply: value => value.name }], comparator);
    const reversed = call('java.util.Comparator', 'reversed', '()Ljava/util/Comparator;', [], chained);
    check('primitive comparator factories compose, break ties and reverse order', chained.compare({ rank: 1, name: 'A' }, { rank: 2, name: 'Z' }) < 0 &&
        reversed.compare({ rank: 1, name: 'A' }, { rank: 1, name: 'Z' }) > 0);
}

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nruntime: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('runtime: ' + pass + ' passed, 0 failed');
console.log('RUNTIME OK');
