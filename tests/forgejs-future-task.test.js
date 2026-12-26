#!/usr/bin/env node
/**
 * `java.util.concurrent.FutureTask`, and `FMLCommonHandler.callFuture` that hands
 * it to the game.
 *
 * GeckoLib's `initialize()` (geckolib3/GeckoLib.java) does
 *   FMLCommonHandler.callFuture(new FutureTask<>(() -> { ... }, null));
 * before anything else in its own code runs. Before this, the runtime could not
 * allocate FutureTask, and the port reported "java.util.concurrent.FutureTask.<init>
 * is not bound" in the launch screen. These checks go through the runtime's own
 * allocation and invoke path, the same one a mod's bytecode takes.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const srgModule = require('../tools/forgejs/symbols/srg');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { JavaThrowable } = require('../tools/forgejs/forge/java-lang');

const ROOT = path.join(__dirname, '..');
let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const srg = srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8'));
const known = new Set();
const runtime = createRuntime({ loadedMods: [], srg, hasClass: name => known.has(name) });

const FUTURE = 'java.util.concurrent.FutureTask';
const FUTURE_INIT = '(Ljava/lang/Runnable;Ljava/lang/Object;)V';
const HANDLER = 'net.minecraftforge.fml.common.FMLCommonHandler';

/* allocate and construct a FutureTask the way the bytecode `new` + `<init>` does */
function newFutureTask(task, result) {
  try {
    const holder = runtime.newObject(FUTURE);
    runtime.construct(holder, FUTURE, FUTURE_INIT, [task, result]);
    return holder.$instance;
  } catch (_error) {
    return null;
  }
}
const invoke = (owner, name, desc, args, receiver, kind) => runtime.invoke({
  owner, name, desc, args: args || [], receiver,
  kind: kind || (receiver !== undefined ? 'invokevirtual' : 'invokestatic')
});

/* a lambda as the runtime builds one: an object answering its SAM name */
let ranRunnable = 0;
const runnable = {
  $lambda: 'java.lang.Runnable', $impl: 'lambda$initialize$0()V',
  run: () => { ranRunnable++; }
};

const allocated = newFutureTask(runnable, null);
check('FutureTask allocates instead of reporting "is not bound"', allocated !== null);
check('a constructed FutureTask has not run its body yet', ranRunnable === 0, 'ran ' + ranRunnable);

/* FMLCommonHandler.callFuture: the game runs the task, once */
const handler = invoke('net.minecraftforge.fml.common.FMLCommonHandler', 'instance',
  '()Lnet/minecraftforge/fml/common/FMLCommonHandler;', [], undefined, 'invokestatic');
check('FMLCommonHandler.instance() answers', !!handler && typeof handler.callFuture === 'function',
  handler ? typeof handler.callFuture : 'no handler');

let callFutureError = null;
try {
  invoke(HANDLER, 'callFuture', '(Ljava/util/concurrent/FutureTask;)V', [allocated], handler, 'invokevirtual');
} catch (error) {
  callFutureError = error;
}
check('callFuture accepts the task without throwing',
  callFutureError === null, callFutureError ? String(callFutureError.message || callFutureError) : '');
check('callFuture runs the lambda body once', ranRunnable === 1, 'ran ' + ranRunnable);

/* running again is a no-op, as a completed FutureTask is */
allocated?.run();
check('a second run does not repeat the body', ranRunnable === 1, 'ran ' + ranRunnable);
check('a Runnable task is done after it runs', allocated?.isDone() === true);

/* a Callable answers with its value through get() */
const callable = {
  $lambda: 'java.util.concurrent.Callable', $impl: 'lambda$0()Ljava/lang/Object;',
  call: () => 'skins'
};
const valued = newFutureTask(callable, null);
check('get() returns a Callable\'s value', valued?.get() === 'skins', String(valued?.get()));

/* a Runnable with a result gives back the result, as Java does */
const withResult = newFutureTask(runnable, 'fixed');
check('get() returns the result for a Runnable task', withResult?.get() === 'fixed');

/* a failure in the body is kept, and get() reports it as ExecutionException */
const broken = {
  $lambda: 'java.util.concurrent.Callable', $impl: 'lambda$1()Ljava/lang/Object;',
  call: () => { throw new JavaThrowable('java.lang.IllegalStateException', 'boom'); }
};
const failing = newFutureTask(broken, null);
let wrapped = null;
try { failing?.get(); } catch (error) { wrapped = error; }
check('a failing body is reported by get() as ExecutionException',
  !!wrapped && wrapped.$throwable === 'java.util.concurrent.ExecutionException', wrapped && wrapped.$throwable);
check('the ExecutionException carries the original cause',
  !!wrapped && wrapped.$cause && wrapped.$cause.$throwable === 'java.lang.IllegalStateException');
check('a failure does not escape callFuture', (() => {
  try {
    invoke(HANDLER, 'callFuture', '(Ljava/util/concurrent/FutureTask;)V', [newFutureTask(broken, null)], handler, 'invokevirtual');
    return true;
  } catch (_error) {
    return false;
  }
})());

console.log('future task: ' + pass + ' passed, ' + failures.length + ' failed');
for (const failure of failures) console.log('  FAIL ' + failure);
if (failures.length) process.exit(1);
