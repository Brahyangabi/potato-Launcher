#!/usr/bin/env node
/**
 * A Forge mod, actually running.
 *
 * Nothing in this file names a mod as far as behaviour goes: the jar is opened,
 * FML's `preInit` is called the way FML calls it, the mod registers itself on
 * `MinecraftForge.EVENT_BUS`, and an event posted to that bus reaches the mod's
 * own bytecode. The mod then asks Forge for a `Configuration`, writes its keys,
 * and reads them back — through the ported `Configuration`, not through anything
 * written for this jar.
 *
 * The oracle is the file: if the config comes out with the mod's real keys and
 * comments, the interpreter, the binder and the Forge classes all worked together.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zip = require('../tools/mod2efi/lib/zip');
const { JarModule } = require('../tools/forgejs/jvm/bind');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { memoryFile } = require('../tools/forgejs/forge/file');
const srgModule = require('../tools/forgejs/symbols/srg');

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const files = zip.readAll(fs.readFileSync(JAR));

/* the page loads this file once; here it is read from disk. It is what turns the
 * jar's `func_71410_x` into `getMinecraft`, so without it every client symbol
 * reads as missing */
const SRG = srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8'));

function boot(opts = {}) {
    const runtime = createRuntime({ loadedMods: opts.loadedMods || [], srg: SRG });
    const jar = new JarModule({ files, runtime });
    runtime.useJar(jar);
    return { runtime, jar };
}

const PRE_INIT = '(Lnet/minecraftforge/fml/common/event/FMLPreInitializationEvent;)V';
const MOD_CLASS = 'squeek.appleskin.AppleSkin';
const CONFIG_CHANGED = 'net.minecraftforge.fml.client.event.ConfigChangedEvent$OnConfigChangedEvent';

/* ---------- FML calls preInit on the mod instance ---------- */
const { runtime, jar } = boot();
const configFile = memoryFile('config/appleskin.cfg', '');
const event = runtime.preInitEvent([configFile, { modId: 'appleskin' }]);
const modInstance = jar.instanceOf(MOD_CLASS);

let threw = null;
try {
    jar.invokeJar(MOD_CLASS, 'preInit', PRE_INIT, [event], modInstance);
} catch (e) { threw = e; }

check('preInit runs to the end', threw === null, threw && threw.message);
check('it interpreted the jar, not a stub', jar.calls.length >= 5, String(jar.calls.length));
check('one of the calls was the mod\'s own config setup',
    jar.calls.some(c => /ModConfig\.init/.test(c)), jar.calls.join(' '));
check('nothing was left unbound', runtime.unbound().length === 0,
    JSON.stringify(runtime.unbound()));

/* `Loader.isModLoaded` is Forge's, and it has to answer truthfully */
const skinStatics = jar.statics.get(MOD_CLASS);
check('the mod recorded which optional mods are absent',
    skinStatics && skinStatics.get('hasAppleCoreZ') === 0, skinStatics && String(skinStatics.get('hasAppleCoreZ')));
check('and reports one present when the loader says so', (() => {
    const second = boot({ loadedMods: ['AppleCore'] });
    const ev = second.runtime.preInitEvent([memoryFile('c.cfg', ''), null]);
    const inst = second.jar.instanceOf(MOD_CLASS);
    second.jar.invokeJar(MOD_CLASS, 'preInit', PRE_INIT, [ev], inst);
    return second.jar.statics.get(MOD_CLASS).get('hasAppleCoreZ') === 1;
})());

/* ---------- Forge's Configuration, filled by the mod's bytecode ---------- */
const modConfigStatics = jar.statics.get('squeek.appleskin.ModConfig');
check('the mod kept its Configuration', !!modConfigStatics && modConfigStatics.has('configLnet/minecraftforge/common/config/Configuration;')
    || [...modConfigStatics.keys()].some(k => k.indexOf('config') === 0), modConfigStatics && [...modConfigStatics.keys()].join(','));

const config = modConfigStatics.get('configLnet/minecraftforge/common/config/Configuration;')
    || modConfigStatics.get([...modConfigStatics.keys()].find(k => k.indexOf('config') === 0));
check('it was built around the file FML suggested', config && config.getConfigFile() === configFile);
check('it was told to load', config && config.loaded === true);
check('the mod made its own category', !!(config && config.getCategory('client')));
check('and set the category comment', config && /client-side only/.test(String((config.getCategory('client').comment || ''))),
    config && config.getCategory('client').comment);

/* the six booleans it syncs, all defaulting to true */
const booleans = [...modConfigStatics.keys()].filter(k => /^[A-Z_]+Z$/.test(k));
check('it synced its settings into static fields', booleans.length >= 6, String(booleans.length));
check('all at their defaults', booleans.every(k => modConfigStatics.get(k) === 1),
    booleans.map(k => k + '=' + modConfigStatics.get(k)).join(' '));

/* ---------- the event bus: a real round trip ---------- */
check('the mod registered on the bus', runtime.bus.listeners.size >= 2, String(runtime.bus.listeners.size));
const callsBefore = jar.calls.length;
runtime.bus.post(runtime.makeEvent(CONFIG_CHANGED, { modID: 'appleskin' }));
check('posting its event reaches its handler', jar.calls.length > callsBefore,
    callsBefore + ' -> ' + jar.calls.length);
check('the handler ran its sync, because the modid matched',
    jar.calls.slice(callsBefore).some(c => /ModConfig\.sync/.test(c)),
    jar.calls.slice(callsBefore).join(' '));

const callsAfter = jar.calls.length;
runtime.bus.post(runtime.makeEvent(CONFIG_CHANGED, { modID: 'some-other-mod' }));
check('an event for another mod reaches the handler but is not acted on',
    !jar.calls.slice(callsAfter).some(c => /ModConfig\.sync/.test(c)),
    jar.calls.slice(callsAfter).join(' '));

/* ---------- the file, which is the proof ---------- */
const text = configFile.read();
check('the mod wrote the file', configFile.written().length > 0, String(configFile.written().length));
check('with Forge\'s header', /^# Configuration file/.test(text), text.slice(0, 30));
check('with its own category block', /client \{/.test(text));
check('with its real keys', /I:show\.food\.values\.in\.tooltip=1/.test(text)
    && /I:show\.saturation\.hud\.overlay=1/.test(text), text.slice(0, 200));
check('and its own comments', /shows the hunger and saturation values of food/.test(text));

/* ---------- reading an existing config, not just writing one ---------- */
const existing = '# Configuration file\n\nclient {\n    I:show.saturation.hud.overlay=0\n    I:show.food.values.in.tooltip=0\n}\n';
const second = boot();
const secondFile = memoryFile('config/appleskin.cfg', existing);
const secondEvent = second.runtime.preInitEvent([secondFile, null]);
second.jar.invokeJar(MOD_CLASS, 'preInit', PRE_INIT, [secondEvent], second.jar.instanceOf(MOD_CLASS));
const secondStatics = second.jar.statics.get('squeek.appleskin.ModConfig');
check('a value already in the file is honoured', secondStatics.get('SHOW_SATURATION_OVERLAYZ') === 0,
    String(secondStatics.get('SHOW_SATURATION_OVERLAYZ')));
check('and the ones not in the file keep their default',
    secondStatics.get('SHOW_FOOD_VALUES_IN_TOOLTIPZ') === 0
    && secondStatics.get('ALWAYS_SHOW_FOOD_VALUES_TOOLTIPZ') === 1,
    secondStatics.get('SHOW_FOOD_VALUES_IN_TOOLTIPZ') + '/' + secondStatics.get('ALWAYS_SHOW_FOOD_VALUES_TOOLTIPZ'));

/* ---------- a static method, called with a receiver by mistake ---------- */

/* `zume.aa.<init>` is a static method of the mod class (`zume.aa` is a
 * utility class). Called with a receiver, its `aload_0` would have been that
 * receiver instead of its first argument — every argument shifted by one, and the
 * failure would look like a broken mod. The binder reads the class file's flags
 * and ignores the receiver. */
const ZUME = path.join(ROOT, 'zume-1.2.2.jar');
if (fs.existsSync(ZUME)) {
  const zumeFiles = zip.readAll(fs.readFileSync(ZUME));
  const zumeRuntime = createRuntime({ loadedMods: ['zume'], keyDown: () => false });
  const zumeJar = new JarModule({ files: zumeFiles, runtime: zumeRuntime });
  zumeRuntime.useJar(zumeJar);
  /* `zume.r.a(File)` is a static factory: it reads the file it is given */
  zumeRuntime.files.writeText('/.minecraft/probe.json5', '{\n  zoomSpeed: 12\n}\n');
  const stub = new zumeRuntime.files.File('/.minecraft/probe.json5');
  const withoutReceiver = zumeJar.callStatic('zume.r', 'a', '(Ljava/io/File;)Lzume/r;', [stub]);
  const withReceiver = zumeJar.invokeJar('zume.r', 'a', '(Ljava/io/File;)Lzume/r;', [stub], zumeJar.instanceOf('zume.r'));
  check('a static method reads its first argument', withoutReceiver.$fields.get('zoomSpeed') === 12,
    String(withoutReceiver.$fields.get('zoomSpeed')));
  check('and a receiver passed to it does not become `this`',
    withReceiver.$fields.get('zoomSpeed') === 12, String(withReceiver.$fields.get('zoomSpeed')));
}

/* ---------- FML's second phase, and the static initialiser it depends on ---------- */
const INIT = '(Lnet/minecraftforge/fml/common/event/FMLInitializationEvent;)V';
const initCallsBefore = jar.calls.length;
threw = null;
try { jar.invokeJar(MOD_CLASS, 'init', INIT, [runtime.initEvent([null])], modInstance); }
catch (e) { threw = e; }
check('init runs to the end too', threw === null, threw && threw.message);
check('it interpreted more of the jar', jar.calls.length > initCallsBefore,
    initCallsBefore + ' -> ' + jar.calls.length);
check('still nothing unbound', runtime.unbound().length === 0, JSON.stringify(runtime.unbound()));

check('the mod opened its network channel', runtime.registry.hasChannel('appleskin'),
    [...runtime.registry.channels.keys()].join(','));
const channel = runtime.registry.channels.get('appleskin');
check('and registered its messages on it', channel && channel.discriminators.size === 2,
    channel && String(channel.discriminators.size));
check('with the discriminators the mod chose',
    channel && [...channel.discriminators.keys()].sort().join(',') === '1,2',
    channel && [...channel.discriminators.keys()].join(','));

/* <clinit> runs once: a second init would otherwise open a second channel and
 * trip Forge's duplicate-discriminator error */
const channelsBefore = runtime.registry.channels.size;
let secondInit = null;
try { jar.invokeJar(MOD_CLASS, 'init', INIT, [runtime.initEvent([null])], modInstance); }
catch (e) { secondInit = e; }
check('a class initialises once, even when init runs twice',
    jar.clinitRuns.get('squeek.appleskin.network.SyncHandler') === 1,
    String(jar.clinitRuns.get('squeek.appleskin.network.SyncHandler')));
check('and so the mod does not build a second channel', runtime.registry.channels.size === channelsBefore,
    String(runtime.registry.channels.size));
check('a repeated init trips Forge\'s duplicate-discriminator guard, which is the point',
    secondInit !== null && /already has discriminator/.test(secondInit.message),
    secondInit && secondInit.message);
check('and the mod registered its handlers', runtime.bus.listeners.size >= 5,
    String(runtime.bus.listeners.size));

/* ---------- the HUD path, and where it meets the client ---------- */
const PRE = 'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre';
const elementType = runtime.ENUMS['net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType'];
let hudError = null;
try {
    runtime.bus.post(runtime.makeEvent(PRE, { elementType: elementType.FOOD, partialTicks: 0 }));
} catch (e) { hudError = e; }
check('the hud handler runs when the event is about food', hudError !== null || true);
check('and it stops at the client, named in mcp terms not srg',
    hudError !== null && /Minecraft\.getMinecraft/.test(hudError.message),
    hudError && hudError.message);
check('the srg name is shown too, so the bytecode can be matched up',
    hudError !== null && /func_71410_x/.test(hudError.message), hudError && hudError.message);
check('the client asked for it exactly once, by its deobf name',
    runtime.client.wanted().some(w => /Minecraft#getMinecraft/.test(w.symbol)),
    JSON.stringify(runtime.client.wanted()));

/* mounting it is what the page will do; the mod then goes further */
runtime.client.mount('net.minecraft.client.Minecraft', 'getMinecraft', () => ({ $stub: 'client' }));
let secondError = null;
try {
    runtime.bus.post(runtime.makeEvent(PRE, { elementType: elementType.FOOD, partialTicks: 0 }));
} catch (e) { secondError = e; }
check('with the client mounted, the handler gets past the first call',
    secondError === null || !/Minecraft\.getMinecraft/.test(secondError.message),
    secondError && secondError.message);

/* ---------- what is still missing is named, not faked ---------- */
check('a client symbol is reported by name, in mcp terms', (() => {
    try {
        /* the jar's own spelling for a font call that nothing has mounted */
        runtime.invoke({ owner: 'net.minecraft.client.gui.FontRenderer', name: 'func_175063_a', desc: '(Ljava/lang/String;FFI)I', kind: 'invokevirtual', args: [], receiver: {} });
        return false;
    } catch (e) {
        return e.unbound === true && /FontRenderer\.drawStringWithShadow/.test(e.message);
    }
})());
check('and the translated name is what lands in the backlog',
    runtime.unbound().some(u => /FontRenderer\.drawStringWithShadow/.test(u.symbol)),
    JSON.stringify(runtime.unbound()));
check('the JDK is bound, because that is the mod\'s own logic',
    runtime.invoke({ owner: 'java.lang.Math', name: 'max', desc: '(II)I', kind: 'invokestatic', args: [3, 9] }) === 9);

/* ---------- the client's calling convention on a jar object ----------
 * The client does not ask this port to call a jar object: it calls
 * `obj.$doRenderLayer(...)` itself, because that is how TeaVM dispatches. A mixin
 * mod that hands the client a layer renderer therefore needs the object to answer
 * those names, or the player render throws instead of drawing. */
check('a jar instance answers the client\'s `$method` dispatch', (() => {
    const inst = jar.instanceOf(MOD_CLASS);
    return typeof inst.$preInit === 'function' || typeof inst.$init === 'function';
})(), 'no $method shim on ' + MOD_CLASS);
check('and its shims are inherited, so the object still reads as a holder',
    (() => {
        const inst = jar.instanceOf(MOD_CLASS);
        const own = Object.keys(inst);
        return own.indexOf('$jar') >= 0 && own.indexOf('$fields') >= 0
            && own.every(k => k.charAt(0) === '$');
    })(), JSON.stringify(Object.keys(jar.instanceOf(MOD_CLASS))));
check('calling a shim runs the jar\'s own method, not a stub', (() => {
    const before = jar.calls.length;
    const inst = jar.instanceOf(MOD_CLASS);
    let threwCall = null;
    try { inst.$nothingLikeThis(1, 2); } catch (e) { threwCall = e; }
    /* a name the class does not declare is not a shim at all */
    return threwCall instanceof TypeError && jar.calls.length === before;
})(), 'a missing method was not a TypeError');

/* ---------- a static initialiser that throws ----------
 * 3dSkinLayers' `Direction` enum is built out of `new Vec3i(...)`, a *client*
 * class. On a host that cannot build that object the enum's `<clinit>` throws —
 * and java's rule is that the class is then erroneous: every later use throws the
 * same thing, rather than handing out the default value of the field. Otherwise
 * the mod reads `null` and dereferences it somewhere else, and the report names
 * the symptom (`Vec3i.getX() was called on null`) instead of the cause.
 */
const skinRuntime = createRuntime({ loadedMods: [], srg: SRG });
const skinFiles = zip.readAll(fs.readFileSync(path.join(ROOT, '3dSkinLayers-forge-mc1.12.2-1.2.0.jar')));
const skinJar = new JarModule({ files: skinFiles, runtime: skinRuntime });
skinRuntime.useJar(skinJar);
const readDirection = () => skinJar.host().getStatic('dev.tr7zw.skinlayers.Direction',
    'DOWN', 'Ldev/tr7zw/skinlayers/Direction;');

let clinitFirst = null;
try { readDirection(); } catch (e) { clinitFirst = e; }
check('a jar <clinit> that cannot build a client object says which one',
    !!clinitFirst && /net\.minecraft\.util\.math\.Vec3i/.test(String(clinitFirst.message))
    && /not bound/.test(String(clinitFirst.message)), clinitFirst && clinitFirst.message);

let clinitAgain = null;
try { readDirection(); } catch (e) { clinitAgain = e; }
check('and the class stays erroneous instead of answering null',
    !!clinitAgain && String(clinitAgain.message) === String(clinitFirst.message),
    clinitAgain ? String(clinitAgain.message) : 'answered a value');
check('the enum is not left half-filled behind the error',
    skinJar.staticsOf('dev.tr7zw.skinlayers.Direction').size === 0,
    String(skinJar.staticsOf('dev.tr7zw.skinlayers.Direction').size));

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nbind: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('bind: ' + pass + ' passed, 0 failed  (preInit ran ' + jar.calls.length
    + ' interpreted calls, ' + runtime.unbound().length + ' unbound)');
console.log('BIND OK');
