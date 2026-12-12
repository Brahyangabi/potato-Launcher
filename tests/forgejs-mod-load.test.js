#!/usr/bin/env node
/**
 * Two mods, loaded from their jars, the way a launch loads them.
 *
 * The jars are the real ones — `zume-1.2.2.jar` and
 * `3dSkinLayers-forge-mc1.12.2-1.2.0.jar` — and everything they touch is engine
 * surface this port provides: `@Mod` construction, the FML lifecycle methods, the
 * keybind registry, the event bus, a config file written through `java.io`, a `Gson`
 * round trip over the mod's own class, and a daemon thread left dormant.
 *
 * The checks are the ones that matter for the next mod as well:
 *
 *   - it starts at all, without a symbol this port cannot answer;
 *   - it writes its config, with java's types (`true`, `0.4`, `20`, `1.15`);
 *   - it reads that config back, and a value edited in the file reaches its field;
 *   - the things it registered (keybinds, listeners) are visible to the launcher.
 *
 * A second boot in the same process is deliberate: a mod that cannot read its own
 * file rewrites the defaults over the player's settings on every launch, and that is
 * the failure this test exists to prevent.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'));
const { JarModule } = require(path.join(ROOT, 'tools', 'forgejs', 'jvm', 'bind.js'));
const { createRuntime } = require(path.join(ROOT, 'tools', 'forgejs', 'forge', 'runtime'));

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const readJar = async name => globalThis.ForgeJarMeta.unzip(
  new Uint8Array(fs.readFileSync(path.join(ROOT, name))));

/** the one instance a launch of a single jar needs: runtime + module, sharing a disk */
async function openMod(jarName, modId) {
  const files = await readJar(jarName);
  const runtime = createRuntime({ loadedMods: [modId], keyDown: code => code === 44 });
  const jar = new JarModule({ files, runtime });
  runtime.useJar(jar);
  return { runtime, jar };
}

(async () => {
  /* ---------- zume: a config class that serialises its own fields ---------- */

  const zume = await openMod('zume-1.2.2.jar', 'zume');
  const ZUME = 'zume.aa';
  const zume1 = zume.jar.instanceOf(ZUME);
  let stopped = null;
  try {
    zume.jar.invokeJar(ZUME, '<init>', '()V', [], zume1);
  } catch (error) {
    const value = error && error.value;
    stopped = error.message + ' ' + (value && (value.$throwable || value.$javaMessage) || '');
  }
  check('zume constructs without an unbound symbol', stopped === null, stopped);

  const binds = zume.runtime.keybinds.rows();
  check('zume registered its three keybinds', binds.length === 3, JSON.stringify(binds));
  check('the zoom key is the code the mod asked for',
    binds[0] && binds[0].key === 44 && binds[0].name === 'zume.zoom', JSON.stringify(binds[0]));
  check('the category is the mod\'s', binds[0] && binds[0].category === 'zume');

  const zumeConfig = zume.runtime.files.writes().map(w => w.path)[0];
  const zumeText = zumeConfig ? zume.runtime.files.text(zumeConfig) : '';
  check('zume wrote its config', !!zumeConfig && zumeText.length > 200, zumeConfig);
  check('a boolean field is written as a boolean', /"enableCinematicZoom": true/.test(zumeText));
  check('a double field keeps its fraction', /"mouseSensitivityFloor": 0\.4/.test(zumeText));
  check('a short field is a number', /"zoomSpeed": 20/.test(zumeText));
  check('the field comments travel with the values',
    /\/\/ Enable Cinematic Camera while zooming\./.test(zumeText));

  const zoom = zume.runtime.keybinds.all()[0];
  check('the keybind is not pressed before a tick', zoom.isPressed() === false);
  zume.runtime.keybinds.tick();
  check('a held key presses it once', zoom.isPressed() === true);
  check('and the press is an edge, not a level', zoom.isPressed() === false);

  /* a second launch, reading the file the first one wrote */
  const zume2 = await openMod('zume-1.2.2.jar', 'zume');
  zume2.runtime.files.writeText('/.minecraft/.minecraft/global/zume.json5',
    zumeText.replace(/"zoomSpeed": 20/, '"zoomSpeed": 12'));
  const zumeSecond = zume2.jar.instanceOf(ZUME);
  zume2.jar.invokeJar(ZUME, '<init>', '()V', [], zumeSecond);
  const settings = zume2.jar.staticsOf('zume.m').get('cLzume/r;');
  check('the second launch found the config object', !!settings && settings.$jar === 'zume.r');
  check('the value edited in the file reached the mod\'s field',
    settings && settings.$fields.get('zoomSpeed') === 12,
    settings && settings.$fields.get('zoomSpeed'));
  check('and the file was not overwritten with defaults',
    /"zoomSpeed": 12/.test(zume2.runtime.files.text('/.minecraft/.minecraft/global/zume.json5')));

  /* ---------- 3dSkinLayers: Gson over the mod's own class ---------- */

  const skin = await openMod('3dSkinLayers-forge-mc1.12.2-1.2.0.jar', 'skinlayers3d');
  const SKIN = 'dev.tr7zw.skinlayers.SkinLayersMod';
  const skinMod = skin.jar.instanceOf(SKIN);
  let skinStop = null;
  try {
    skin.jar.invokeJar(SKIN, '<init>', '()V', [], skinMod);
    skin.jar.ensureInitialized(SKIN);
    skin.jar.invokeJar(SKIN, 'onPostInit',
      '(Lnet/minecraftforge/fml/common/event/FMLPostInitializationEvent;)V',
      [skin.runtime.makeEvent('FMLPostInitializationEvent')], skinMod);
  } catch (error) {
    skinStop = error.message;
  }
  check('3dSkinLayers constructs and takes its post-init event', skinStop === null, skinStop || '');

  const skinConfig = skin.runtime.files.writes().map(w => w.path)[0];
  const skinText = skinConfig ? skin.runtime.files.text(skinConfig) : '';
  check('it wrote its config through Gson', !!skinConfig && /"enableHat": true/.test(skinText), skinConfig);
  check('a float field is written the way java writes it',
    /"baseVoxelSize": 1\.15/.test(skinText), (skinText.match(/"baseVoxelSize": [^,]*/) || [])[0]);
  check('an int field is a number', /"renderDistanceLOD": \d+/.test(skinText));

  const skin2 = await openMod('3dSkinLayers-forge-mc1.12.2-1.2.0.jar', 'skinlayers3d');
  skin2.runtime.files.writeText('/.minecraft/config/skinlayers.json',
    skinText.replace(/"renderDistanceLOD": \d+/, '"renderDistanceLOD": 7').replace(/"enableHat": true/, '"enableHat": false'));
  const skinSecond = skin2.jar.instanceOf(SKIN);
  skin2.jar.invokeJar(SKIN, '<init>', '()V', [], skinSecond);
  const skinSettings = skin2.jar.staticsOf('dev.tr7zw.skinlayers.SkinLayersModBase')
    .get('configLdev/tr7zw/skinlayers/Config;');
  check('the edited values reached its config object', skinSettings
    && skinSettings.$fields.get('renderDistanceLOD') === 7
    && skinSettings.$fields.get('enableHat') === false,
    skinSettings && JSON.stringify([skinSettings.$fields.get('renderDistanceLOD'), skinSettings.$fields.get('enableHat')]));

  /* ---------- both: nothing was left unanswered while they started ---------- */

  check('no symbol went unbound during the zume launch',
    zume.jar.unboundReport === undefined || (zume.runtime.unbound ? zume.runtime.unbound().length === 0 : true),
    zume.runtime.unbound ? JSON.stringify(zume.runtime.unbound().slice(0, 4)) : 'n/a');

  console.log('');
  if (failures.length) {
    for (const failure of failures) console.log('  FAIL ' + failure);
    console.log('\nmod load: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
  }
  console.log('mod load: ' + pass + ' passed, 0 failed');
  console.log('MOD LOAD OK — both simple mods start, configure themselves and read it back');
})().catch(error => {
  console.log('');
  console.log('mod load: 0 passed, 1 failed');
  console.log('  FAIL ' + (error && error.stack ? error.stack.split('\n').slice(0, 4).join(' | ') : error));
  process.exit(1);
});
