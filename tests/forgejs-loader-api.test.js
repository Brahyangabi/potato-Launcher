'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { JavaList, JavaMap } = require('../tools/forgejs/forge/jdk');
const { JavaThrowable } = require('../tools/forgejs/forge/java-lang');
const { TYPES } = require('../tools/forgejs/forge/loader-api');
const { PREFIX: V, ComparableVersion, DefaultArtifactVersion, VersionRange, VersionParser } = require('../tools/forgejs/forge/versioning');
const F = 'net.minecraftforge.fml.common.';
const E = F + 'event.';
const S = 'Ljava/lang/String;', LIST = 'Ljava/util/List;', MAP = 'Ljava/util/Map;';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const make = (rt, owner, argumentsType = '', ...args) => {
    const holder = rt.newObject(owner);
    rt.construct(holder, owner, '(' + argumentsType + ')V', args);
    return holder.$instance;
};
const staticCall = (rt, owner, name, desc, ...args) => rt.invoke({ owner, name, desc, args, kind: 'invokestatic' });
const invoke = (rt, receiver, owner, name, desc, ...args) => rt.invoke({ receiver, owner, name, desc, args, kind: 'invokevirtual' });

test('Forge version ordering normalizes aliases, zero tails and numeric qualifier lists', () => {
    const cv = value => new ComparableVersion(value);
    for (const [a, b] of [['1.0.0', '1'], ['1.0-final', '1'], ['1-a1', '1-alpha-1'], ['1-cr2', '1-rc-2'], ['1.0-0','1']]) {
        assert.equal(cv(a).compareTo(cv(b)), 0, `${a} versus ${b}`);
        assert.equal(cv(a).hashCode(), cv(b).hashCode());
    }
    const ordered = ['1-alpha', '1-beta', '1-milestone', '1-rc', '1-snapshot', '1', '1-sp', '1-zzz', '1-1', '1.1'];
    for (let i = 1; i < ordered.length; i++) assert.ok(cv(ordered[i - 1]).compareTo(cv(ordered[i])) < 0, ordered[i]);
    assert.ok(cv('2.9007199254740993').compareTo(cv('2.9007199254740992')) > 0);
});

test('version ranges handle union, intersection, exact versions and typed errors', () => {
    const version = value => new DefaultArtifactVersion(value);
    const range = value => VersionRange.createFromVersionSpec(value);
    const both = range('(,1],[2,4)').restrict(range('[1,3]'));
    assert.ok(both.containsVersion(version('1')));
    assert.ok(!both.containsVersion(version('1.5')));
    assert.ok(both.containsVersion(version('3')));
    assert.ok(!both.containsVersion(version('4')));
    const exact = range('[2]');
    assert.equal(exact.matchVersion(new JavaList([version('1'), version('2.0'), version('3')])).getVersionString(), '2.0');
    assert.ok(range('2').containsVersion(version('3'))); // recommended, not exact
    assert.throws(() => range('(2)'), { $throwable: V + 'InvalidVersionSpecificationException' });
    assert.throws(() => VersionParser.parseRange('[4,2]'), error => error.$throwable === F + 'LoaderException' &&
        error.$cause.$throwable === V + 'InvalidVersionSpecificationException');
    const rt = createRuntime();
    const parsed = staticCall(rt, V + 'VersionParser', 'parseVersionReference', '(' + S + ')' + ref(V + 'ArtifactVersion'), 'sample@[1,3)');
    assert.ok(rt.isInstance(parsed, V + 'ArtifactVersion'));
    assert.ok(parsed.containsVersion(new DefaultArtifactVersion('sample', '2')));
    assert.ok(!parsed.containsVersion(new DefaultArtifactVersion('other', '2')));
    assert.equal(rt.getStatic(V + 'Restriction', 'EVERYTHING', ref(V + 'Restriction')).containsVersion(version('99')), true);
});

test('dependency declarations preserve required, before/after, wildcard and side semantics', () => {
    const rt = createRuntime({ side: 'SERVER' });
    const side = rt.getStatic('net.minecraftforge.fml.relauncher.Side', 'SERVER', '');
    const parser = make(rt, V + 'DependencyParser', S + 'Lnet/minecraftforge/fml/relauncher/Side;', 'mine', side);
    const info = parser.parseDependencies('required-after:base@[1,2); client-after:clientOnly; server-before:*; after:later');
    assert.deepEqual(info.dependencies.items.map(value => value.getLabel()), ['base', 'later']);
    assert.deepEqual(info.dependants.items.map(value => value.getLabel()), ['*']);
    assert.equal(info.requirements.size(), 1);
    assert.throws(() => parser.parseDependencies('required-before:*'), error => rt.isInstance(error, F + 'LoaderException'));
});

test('FML state objects are typed, carry physical side, and do not inherit gameplay Event', () => {
    const rt = createRuntime({ side: 'SERVER' });
    const data = [{}, {}, {}];
    const construction = make(rt, E + 'FMLConstructionEvent', '[Ljava/lang/Object;', data);
    assert.equal(construction.getASMHarvestedData(), data[1]);
    assert.equal(construction.getReverseDependencies(), data[2]);
    assert.equal(construction.getModState().getMarker(), 'C');
    assert.equal(construction.getSide().name, 'SERVER');
    assert.equal(construction.description(), 'Construction');
    assert.ok(rt.isInstance(construction, E + 'FMLEvent'));
    assert.equal(typeof construction.isCancelable, 'undefined');
    const states = staticCall(rt, TYPES.STATE, 'values', '()[' + ref(TYPES.STATE));
    const state = name => states.find(x => x.name() === name);
    assert.equal(state('SERVER_STOPPED').transition(false), state('AVAILABLE'));
    assert.equal(state('CONSTRUCTING').transition(true), state('ERRORED'));
    assert.equal(state('NOINIT').requiredState(), state('NOINIT'));
    assert.ok(rt.isInstance(state('PREINITIALIZATION').getEvent([]), E + 'FMLPreInitializationEvent'));
    const available = rt.loadCompleteEvent([]);
    assert.equal(available.getEventType(), 'FMLLoadCompleteEvent');
    assert.equal(available.getModState().name(), 'AVAILABLE');
    for (const suffix of ['AboutToStart', 'Starting', 'Started', 'Stopping', 'Stopped']) {
        const event = make(rt, E + 'FMLServer' + suffix + 'Event', '[Ljava/lang/Object;', data);
        assert.equal(event.getModState().name(), 'AVAILABLE');
        if (typeof event.getServer === 'function') assert.equal(event.getServer(), data[0]);
    }
    assert.ok(rt.isInstance(make(rt, E + 'FMLLoadEvent'), E + 'FMLLoadEvent'));
    assert.ok(rt.isInstance(make(rt, E + 'FMLModDisabledEvent'), E + 'FMLEvent'));
    assert.equal(make(rt, E + 'FMLFingerprintViolationEvent', 'ZLjava/io/File;Lcom/google/common/collect/ImmutableSet;' + S,
        true, data[0], data[1], 'abc').getExpectedFingerprint(), 'abc');
    const key = 'registry', mappings = new JavaMap([[key, new JavaMap([['later', [1, 4]], ['earlier', [2, 3]]])]]);
    const event = make(rt, E + 'FMLModIdMappingEvent', MAP + 'Z', mappings, true);
    assert.deepEqual(event.getRemaps(key).items.map(entry => [entry.key, entry.oldId, entry.newId]), [['earlier', 2, 3], ['later', 1, 4]]);
});

test('metadata stream and formatted table adapters expose real data through the runtime', () => {
    const rt = createRuntime();
    const bytes = Buffer.from(JSON.stringify([{ modid: 'test', name: 'Café', authorList: ['A', 'B'], dependencies: ['example@[1,2)'] }]));
    let index = 0;
    const stream = { read: () => index < bytes.length ? bytes[index++] : -1 };
    const metadata = staticCall(rt, TYPES.COLLECTION, 'from', '(Ljava/io/InputStream;' + S + ')' + ref(TYPES.COLLECTION), stream, 'fixture');
    const testMod = metadata.getMetadataForId('test', new JavaMap());
    assert.equal(testMod.name, 'Café');
    assert.equal(testMod.getAuthorList(), 'A, B');
    assert.equal(testMod.dependencies.get(0).getLabel(), 'example');
    const generated = metadata.getMetadataForId('fallback', new JavaMap([['name', 'Fallback'], ['version', '1']]));
    assert.equal(generated.name, 'Fallback');
    assert.ok(generated.autogenerated);
    const pre = rt.preInitEvent([null, testMod]);
    assert.equal(pre.getModMetadata(), testMod);
    assert.equal(pre.getEventType(), 'FMLPreInitializationEvent');
    assert.equal(staticCall(rt, TYPES.SHORT_NAME, 'shortName', '(Ljava/lang/Class;)' + S, { $class: 'one.two.Outer$Inner' }), 'Outer$Inner');
    const right = rt.getStatic(TYPES.TABLE + '$Alignment', 'RIGHT', '');
    const column = staticCall(rt, TYPES.TABLE, 'column', '(' + S + ref(TYPES.TABLE + '$Alignment') + ')' + ref(TYPES.TABLE + '$Column'), 'Count', right);
    const table = make(rt, TYPES.TABLE, LIST, new JavaList([column]));
    table.add([12]);
    assert.equal(table.build('\n'), '| Count |\n| -----:|\n|    12 |');
    table.clear();
    assert.equal(table.build('\n'), '| Count |\n| -----:|');
});

test('key binding maps and chunk sorting work without installing client hooks', () => {
    const held = new Set([29]);
    const rt = createRuntime({ keyDown: code => held.has(code) });
    const map = make(rt, TYPES.KEYMAP), other = make(rt, TYPES.KEYMAP);
    const mods = name => rt.getStatic('net.minecraftforge.client.settings.KeyModifier', name, '');
    const makeKey = name => ({ getKeyModifier: () => mods(name), func_151463_i: () => 30, isActiveAndMatches: key => key === 30 });
    const normal = makeKey('NONE'), ctrl = makeKey('CONTROL');
    map.addKey(30, normal); map.addKey(30, ctrl);
    assert.equal(other.lookupActive(30), ctrl);
    assert.equal(other.lookupActive(29), null);
    held.clear();
    assert.equal(map.lookupActive(30), normal);
    other.removeKey(normal);
    assert.deepEqual(map.lookupAll(30).items, [ctrl]);
    map.clearMap();
    assert.equal(other.lookupAll(30).size(), 0);
    const cmp = make(rt, TYPES.CHUNKS, 'Lnet/minecraft/entity/player/EntityPlayerMP;', { field_70165_t: 32, field_70161_v: -16 });
    const chunk = (x, z) => ({ field_77276_a: x, field_77275_b: z });
    assert.equal(cmp.compare(chunk(2, -1), chunk(2, -1)), 0);
    assert.ok(cmp.compare(chunk(2, -1), chunk(3, -1)) < 0);
    assert.ok(cmp.compare(chunk(1, -1), chunk(3, -1)) < 0);
});

test('context, teleporter default, and loader exception ancestry are visible to bytecode', () => {
    const rt = createRuntime();
    const event = make(rt, 'net.minecraftforge.client.event.ModelRegistryEvent');
    assert.ok(rt.isInstance(event, TYPES.CONTEXT));
    assert.equal(invoke(rt, event, TYPES.CONTEXT, 'setModContainer', '(Lnet/minecraftforge/fml/common/ModContainer;)V', {}), undefined);
    assert.equal(invoke(rt, { $javaClass: 'net.minecraft.world.Teleporter' }, TYPES.TELEPORTER, 'isVanilla', '()Z'), true);
    assert.equal(invoke(rt, { $javaClass: 'fixture.Teleporter' }, TYPES.TELEPORTER, 'isVanilla', '()Z'), false);
    const cause = new JavaThrowable('java.lang.IllegalStateException', 'cause');
    const crash = make(rt, F + 'LoaderExceptionModCrash', S + 'Ljava/lang/Throwable;', 'failure', cause);
    assert.ok(rt.isInstance(crash, F + 'EnhancedRuntimeException'));
    assert.ok(rt.isInstance(crash, 'java.lang.RuntimeException'));
    assert.equal(invoke(rt, crash, 'java.lang.Throwable', 'getCause', '()Ljava/lang/Throwable;'), cause);
    const network = make(rt, F + 'network.FMLNetworkException', S, 'channel');
    assert.ok(rt.isInstance(network, 'java.lang.RuntimeException'));
});

test('server command payload and JsonUtils delegate without pretending to run a server', () => {
    const parsed = { tag: 'ok' }, commands = [];
    const client = {
        translate: name => name,
        call(owner, name, args) {
            if (owner !== 'net.minecraft.nbt.JsonToNBT' || name !== 'func_180713_a') return { called: false, name };
            if (args[0] === 'bad') throw new JavaThrowable('net.minecraft.nbt.NBTException', 'syntax');
            return { called: true, value: parsed };
        }
    };
    const rt = createRuntime({ client });
    const manager = { func_71560_a(command) { commands.push(command); return command; } };
    const server = { func_71187_D: () => manager };
    const event = make(rt, E + 'FMLServerStartingEvent', '[Ljava/lang/Object;', [server]);
    const command = { name: 'fixture' };
    event.registerServerCommand(command);
    assert.deepEqual(commands, [command]);
    const readNBT = (data, key) => staticCall(rt, TYPES.JSON, 'readNBT', '(Lcom/google/gson/JsonObject;' + S + ')Lnet/minecraft/nbt/NBTTagCompound;', data, key);
    const json = { has: key => key === 'good' || key === 'bad', get: key => ({ getAsString: () => key }) };
    assert.equal(readNBT(json, 'missing'), null);
    assert.equal(readNBT(json, 'good'), parsed);
    assert.throws(() => readNBT(json, 'bad'), { $throwable: 'com.google.gson.JsonSyntaxException' });
});
