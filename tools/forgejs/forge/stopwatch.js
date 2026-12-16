'use strict';
const { JavaThrowable } = require('./java-lang');

const units = [
  ['NANOSECONDS', 1, 'ns'], ['MICROSECONDS', 1e3, 'μs'], ['MILLISECONDS', 1e6, 'ms'],
  ['SECONDS', 1e9, 's'], ['MINUTES', 60e9, 'min'], ['HOURS', 3600e9, 'h'], ['DAYS', 86400e9, 'd']
];
const TIME_UNIT = Object.freeze(Object.fromEntries(units.map(([name, nanos, abbreviation], ordinal) => [name,
  Object.freeze({ name, ordinal, $enum: 'TimeUnit', nanos, abbreviation, toString: () => name })])));
const monotonicNanos = () => Math.trunc((typeof performance === 'object' ? performance.now() : Date.now()) * 1e6);

class Stopwatch {
  constructor(read = monotonicNanos) { this.read = read; this.reset(); }
  isRunning() { return this.running; }
  start() {
    if (this.running) throw new JavaThrowable('java.lang.IllegalStateException', 'This stopwatch is already running.');
    this.started = this.read();
    this.running = true;
    return this;
  }
  stop() {
    if (!this.running) throw new JavaThrowable('java.lang.IllegalStateException', 'This stopwatch is already stopped.');
    this.accumulated += this.read() - this.started;
    this.running = false;
    return this;
  }
  reset() { this.accumulated = 0; this.running = false; return this; }
  nanos() { return this.accumulated + (this.running ? this.read() - this.started : 0); }
  elapsed(unit) {
    if (unit == null) throw new JavaThrowable('java.lang.NullPointerException');
    return Math.trunc(this.nanos() / unit.nanos);
  }
  toString() {
    const time = this.nanos();
    const unit = Object.values(TIME_UNIT).reverse().find(candidate => time >= candidate.nanos) || TIME_UNIT.NANOSECONDS;
    return (time / unit.nanos).toPrecision(4) + ' ' + unit.abbreviation;
  }
}

module.exports = { Stopwatch, TIME_UNIT };
