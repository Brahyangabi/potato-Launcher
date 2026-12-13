/* tools/forgejs/forge/immediate.js — the scheduler the client's continuations use.
 *
 * The point of it is that zero-delay resumption does not go through a timer: no 4 ms
 * clamp, no coalescing, and the order of the queue preserved. A fake channel makes both
 * the order and the "one job per message" contract checkable here.
 */
'use strict';

const immediate = require('../tools/forgejs/forge/immediate.js');

let pass = 0;
const failures = [];
function check(name, ok, detail) {
  if (ok) { pass += 1; return; }
  failures.push(name + (detail === undefined ? '' : ' — ' + detail));
}

/** A MessageChannel that delivers on demand, the way a browser delivers macrotasks. */
function fakeChannel() {
  const state = { sent: 0, pending: [] };
  const port1 = { onmessage: null };
  const port2 = { postMessage: () => { state.sent += 1; state.pending.push(1); } };
  function Channel() { this.port1 = port1; this.port2 = port2; }
  state.deliver = function () {
    if (!state.pending.length) return false;
    state.pending.shift();
    if (port1.onmessage) port1.onmessage({ data: 0 });
    return true;
  };
  return { Channel, state };
}

{
  const { Channel, state } = fakeChannel();
  const enqueue = immediate.create({ MessageChannel: Channel, setTimeout: (fn) => setTimeout(fn, 0) });
  const ran = [];
  enqueue(() => ran.push(1));
  enqueue(() => ran.push(2));
  check('nothing runs before the channel delivers', ran.length === 0, JSON.stringify(ran));
  state.deliver();
  check('one message runs one job', ran.join(',') === '1', JSON.stringify(ran));
  state.deliver();
  check('and the order is the queue order', ran.join(',') === '1,2', JSON.stringify(ran));
  check('one message was posted per job', state.sent === 2, String(state.sent));
}

{
  /* a continuation queued from inside a continuation must run after the ones already
   * waiting — the reason the queue exists rather than one postMessage per callback */
  const { Channel, state } = fakeChannel();
  const enqueue = immediate.create({ MessageChannel: Channel, setTimeout: (fn) => setTimeout(fn, 0) });
  const ran = [];
  enqueue(() => { ran.push('a'); enqueue(() => ran.push('c')); });
  enqueue(() => ran.push('b'));
  for (let i = 0; i < 3; i += 1) state.deliver();
  check('a job queued during a job runs after the ones already waiting',
    ran.join('') === 'abc', ran.join(''));
}

{
  /* a throwing job must not take the queue with it: the client's own crash path is a
   * re-throw from a timer, and the next continuation still has to run */
  const { Channel, state } = fakeChannel();
  let reported = null;
  const enqueue = immediate.create({ MessageChannel: Channel, setTimeout: (fn) => { reported = fn; return 0; } });
  const ran = [];
  enqueue(() => { throw new Error('boom'); });
  enqueue(() => ran.push('after'));
  state.deliver();
  check('a throwing job is handed to the client\'s own error path', typeof reported === 'function');
  check('and the next continuation still runs', ran.join('') === '', ran.join(''));
  state.deliver();
  check('the queue carries on after a throw', ran.join('') === 'after', ran.join(''));
}

{
  /* a browser with no MessageChannel gets the timer fallback, not a broken client */
  const ran = [];
  const enqueue = immediate.create({ setTimeout: (fn) => fn(), MessageChannel: undefined });
  enqueue(() => ran.push('timer'));
  check('without MessageChannel the job still runs', ran.join('') === 'timer', ran.join(''));
}

if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('immediate: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('immediate: ' + pass + ' passed, 0 failed');
