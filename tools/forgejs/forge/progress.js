'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableListView } = require('./jdk');

const OWNER = 'net.minecraftforge.fml.common.ProgressManager';
const BAR = 'L' + OWNER.replace(/\./g, '/') + '$ProgressBar;';

function createProgressManager(now, debug) {
  const bars = new Set();
  function push(title, total, timed) {
    let step = 0, message = '', each = !!timed;
    const started = now();
    let last = started;
    const bar = {
      getTitle: () => title, getSteps: () => total, getStep: () => step, getMessage: () => message,
      timeEachStep() { each = true; },
      step(next, extra) {
        if (step >= total) throw new JavaThrowable('java.lang.IllegalStateException', 'too much steps for ProgressBar ' + title);
        const at = now();
        if (each && step) debug('Bar Step: ' + title + ' - ' + message + ' took ' + ((at - last) / 1000).toFixed(3) + 's');
        last = at;
        step++;
        message = next?.$class ? next.$class.split(/[.$]/).pop() + Array.from(extra?.data || extra || []).join(' ') : next;
      }
    };
    bars.add(bar);
    return bar;
  }
  return {
    push,
    pop(bar) {
      if (!bar) throw new JavaThrowable('java.lang.NullPointerException');
      if (bar.getSteps() !== bar.getStep()) throw new JavaThrowable('java.lang.IllegalStateException', "can't pop unfinished ProgressBar " + bar.getTitle());
      bars.delete(bar);
    },
    barIterator: () => new ImmutableListView([...bars]).iterator()
  };
}

module.exports = { OWNER, BAR, createProgressManager };
