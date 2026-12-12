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

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const files = zip.readAll(fs.readFileSync(JAR));

function boot(opts = {}) {
    const runtime = createRuntime({ loadedMods: opts.loadedMods || [] });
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

/* ---------- what is still missing is named, not faked ---------- */
check('a client symbol is reported by name', (() => {
    try {
        runtime.invoke({ owner: 'net.minecraft.client.Minecraft', name: 'getMinecraft', desc: '()Lnet/minecraft/client/Minecraft;', kind: 'invokestatic', args: [] });
        return false;
    } catch (e) {
        return e.unbound === true && /Minecraft\.getMinecraft/.test(e.message);
    }
})());
check('and it shows up in the backlog', runtime.unbound().some(u => /Minecraft\.getMinecraft/.test(u.symbol)),
    JSON.stringify(runtime.unbound()));
check('the JDK is bound, because that is the mod\'s own logic',
    runtime.invoke({ owner: 'java.lang.Math', name: 'max', desc: '(II)I', kind: 'invokestatic', args: [3, 9] }) === 9);

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nbind: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('bind: ' + pass + ' passed, 0 failed  (preInit ran ' + jar.calls.length
    + ' interpreted calls, ' + runtime.unbound().length + ' unbound)');
console.log('BIND OK');
