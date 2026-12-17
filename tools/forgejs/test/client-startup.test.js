'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../page/epilogue.js'), 'utf8');
const hook = source.slice(source.indexOf('  C.fireTextureStitch = function'), source.indexOf('  /**\n   * Wrap a *virtual*'));

(async () => {
  const trace = [], slots = [];
  const thread = { status: 0, push: value => slots.push(value), pop: () => slots.pop() };
  const javaThread = {};
  const game = { $mcResourceManager: {}, $defaultResourcePacks: [] };
  const symbols = {
    jl_Thread_currentThread: () => javaThread,
    nmc_Minecraft_startGame() {
      symbols.nmc_Minecraft_refreshResources(game);
      if (thread.status === 0) trace.push('renderer ready');
    },
    nmcrt_TextureMap_loadTextureAtlas() { trace.push('atlas load'); },
    nmc_Minecraft_refreshResources() {
      if (thread.status === 0) {
        trace.push('atlas begins');
        slots.push('native frame');
        thread.status = 1;
      } else {
        assert.equal(slots.pop(), 'native frame');
        thread.status = 0;
        trace.push('atlas ends');
      }
    }
  };
  let timeoutRelease;
  const C = { lookup: name => symbols[name], onTextureStitch(phase) { trace.push('stitch ' + phase); }, wrap(name, wrap) { symbols[name] = wrap(symbols[name]); } };
  vm.runInNewContext(hook, { C, window: { __forgejsNativeStartupGate: true },
    $rt_nativeThread: () => thread, $rt_resuming: () => thread.status === 2,
    $rt_suspending: () => thread.status === 1,
    $rt_suspend(install) {
      thread.status = 1;
      install(() => { thread.status = 2; symbols.nmc_Minecraft_startGame(game); });
    },
    setTimeout(callback) { timeoutRelease = callback; } });
  symbols.nmc_Minecraft_startGame(game);
  trace.length = 0;
  thread.status = 0;
  symbols.nmcrt_TextureMap_loadTextureAtlas({});
  assert.deepEqual(trace, ['atlas load', 'stitch Post']);
  const plainTrace = [], plainSymbols = { nmcrt_TextureMap_loadTextureAtlas() { plainTrace.push('atlas load'); } };
  const plainBridge = { lookup: name => plainSymbols[name], onTextureStitch(phase) { plainTrace.push('stitch ' + phase); },
    wrap(name, wrap) { plainSymbols[name] = wrap(plainSymbols[name]); } };
  vm.runInNewContext(hook, { C: plainBridge, window: {}, $rt_suspending: () => false });
  plainSymbols.nmcrt_TextureMap_loadTextureAtlas({});
  assert.deepEqual(plainTrace, ['atlas load', 'stitch Post']);
  trace.length = 0;
  assert.equal(await C.startup.beforeResources, true);
  assert.equal(C.startup.clientThread, javaThread);
  assert.deepEqual(trace, []);
  trace.push('preInit');
  C.startup.release();
  timeoutRelease(); // idempotent once the loader releases the gate
  assert.deepEqual(slots, ['native frame', 0]);
  thread.status = 2;
  symbols.nmc_Minecraft_startGame(game);
  assert.equal(await C.startup.finished, true);
  trace.push('init');
  assert.deepEqual(trace, ['preInit', 'atlas begins', 'atlas ends', 'renderer ready', 'init']);
  assert.deepEqual(slots, []);
  console.log('client startup: pre-init gate and two-stage native continuation passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
