/* A macrotask that is not a timer.
 *
 * TeaVM resumes a suspended client continuation through `setTimeout`, and this client
 * is a state machine that suspends constantly. Chrome clamps a nested zero-delay timer
 * to about 4 ms and coalesces timers across frames, so a frame made of a dozen
 * continuations can spend far longer waiting between slices than running them — time
 * that no profile can attribute, because nothing is executing.
 *
 * `MessageChannel` is the standard way out: a message is a macrotask (the browser still
 * paints and takes input between them) but it is not a timer, so there is no clamp and
 * no coalescing.
 *
 * The queue is explicit because a channel delivers one message per `postMessage`: the
 * jobs are kept in order here and drained one per message, so a continuation queued
 * during a continuation runs after the ones already waiting, exactly like timers.
 */
'use strict';

/**
 * @param {{MessageChannel?: any, setTimeout?: Function}} [host]
 * @returns {function(Function): any} enqueue, in the shape of `setTimeout(fn, 0)`
 */
function create(host) {
  const scope = host || (typeof globalThis !== 'undefined' ? globalThis : {});
  const Channel = scope.MessageChannel;
  const timer = typeof scope.setTimeout === 'function'
    ? scope.setTimeout.bind(scope)
    : (fn) => { throw new Error('immediate: no MessageChannel and no setTimeout'); };
  if (typeof Channel !== 'function') {
    /* a browser without MessageChannel is a browser that gets the old behaviour, not a
     * broken client */
    return function (fn) { timer(fn, 0); return -1; };
  }
  const channel = new Channel();
  const queue = [];
  channel.port1.onmessage = function () {
    const job = queue.shift();
    if (!job) return;
    try {
      job();
    } catch (error) {
      /* the client's own uncaught-exception path is what turns a throw into a crash
       * report; re-throwing from a timer keeps that without losing the queue */
      timer(function () { throw error; }, 0);
    }
  };
  return function (fn) {
    if (typeof fn !== 'function') return -1;
    queue.push(fn);
    channel.port2.postMessage(0);
    return -1;
  };
}

module.exports = { create };
