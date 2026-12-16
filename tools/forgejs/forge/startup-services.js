'use strict';

class AbortedException extends Error {
  constructor() { super('Startup aborted'); this.name = 'AbortedException'; }
}
class StartupQuery {
  constructor(host) { this.host = host; this.pending = null; this.aborted = false; }
  confirm(text) { return this.execute(text, true); }
  async notify(text) { await this.execute(text, false); }
  reset() {
    if (this.pending) this.pending.reject(new AbortedException());
    this.pending = null;
    this.aborted = false;
  }
  abort() {
    const error = new AbortedException();
    this.aborted = true;
    this.pending?.reject(error);
    this.pending = null;
    this.host.server?.()?.initiateShutdown();
    throw error;
  }
  async check() {
    const pending = this.pending;
    if (pending && !pending.dispatched) {
      pending.dispatched = true;
      try { await this.host.queryUser(pending); }
      catch (error) { pending.reject(error); if (this.pending === pending) this.pending = null; throw error; }
    }
    return !this.aborted;
  }
  configuredAnswer(text, confirmation) {
    const answer = confirmation ? this.host.property?.('fml.queryResult') : null;
    if (answer == null) return undefined;
    this.host.info?.(`Using fml.queryResult ${answer} to answer the following query:\n${text}`);
    if (/^(confirm|cancel)$/i.test(answer)) return /^confirm$/i.test(answer);
    this.host.warn?.(`Invalid value for fml.queryResult: ${answer}, expected confirm or cancel`);
    return undefined;
  }
  executeSync(text, confirmation) {
    if (this.aborted) throw new AbortedException();
    const answer = this.configuredAnswer(text, confirmation);
    if (answer !== undefined) return answer;
    if (this.pending) throw new Error('A startup query is already pending');
    if (!this.host.queryUserSync) {
      if (confirmation) throw new Error('This runtime cannot display startup confirmations; set fml.queryResult explicitly');
      this.host.info?.(text);
      return;
    }
    const result = this.host.queryUserSync(text, confirmation);
    if (confirmation && typeof result !== 'boolean') throw new Error('Startup confirmation did not return an answer');
    return confirmation ? result : undefined;
  }
  async execute(text, confirmation) {
    if (this.aborted) throw new AbortedException();
    const answer = this.configuredAnswer(text, confirmation);
    if (answer !== undefined) return answer;
    if (this.pending) throw new Error('A startup query is already pending');
    const synchronous = this.host.side() === 'SERVER' || this.host.effectiveSide() === 'CLIENT';
    let result = confirmation ? false : null, finish, reject;
    const completion = new Promise((resolve, fail) => { finish = resolve; reject = fail; });
    const pending = {
      getText: () => text, getResult: () => result, isSynchronous: () => synchronous,
      setResult(value) { if (!confirmation) throw new Error('Notification has no result'); result = Boolean(value); },
      finish: () => finish(result), reject, dispatched: false,
    };
    this.pending = pending;
    try {
      if (synchronous) this.check().catch(reject);
      return await completion;
    } finally { if (this.pending === pending) this.pending = null; }
  }
}

// Forge delegates to String.format. This hosted adapter covers common log
// conversions, including indexed/relative arguments and percent/newline escapes.
function logFormat(format, values) {
  let next = 0, previous = -1;
  return String(format).replace(/%(?:(\d+)\$)?([-+ 0<]*)(\d+)?(?:\.(\d+))?([%nsSbBdDoxXfFeEgGhH])/g,
    (_match, index, flags, width, precision, type) => {
      if (type === '%') return '%';
      if (type === 'n') return '\n';
      const argument = index ? Number(index) - 1 : flags.includes('<') ? previous : next++;
      if (argument < 0 || argument >= values.length) throw new RangeError('Missing log format argument');
      previous = argument;
      const raw = values[argument], code = type.toLowerCase(), digits = precision == null ? 6 : Number(precision);
      let value;
      if (code === 's') value = String(raw).slice(0, precision == null ? undefined : digits);
      else if (code === 'b') value = String(raw == null ? false : typeof raw === 'boolean' ? raw : true);
      else if (code === 'h') {
        const hash = raw == null ? null : typeof raw.hashCode === 'function' ? raw.hashCode() : [...String(raw)].reduce((h, c) => (31 * h + c.charCodeAt(0)) | 0, 0);
        value = hash == null ? 'null' : (hash >>> 0).toString(16);
      } else if (raw == null) value = 'null';
      else {
        if (typeof raw !== 'number' && typeof raw !== 'bigint') throw new TypeError(`Invalid %${type} log argument`);
        const number = Number(raw);
        if (code === 'd') value = String(typeof raw === 'bigint' ? raw : Math.trunc(number));
        else if (code === 'o' || code === 'x') value = (typeof raw === 'bigint' ? BigInt.asUintN(64, raw) : number >>> 0).toString(code === 'o' ? 8 : 16);
        else if (code === 'f') value = number.toFixed(digits);
        else if (code === 'e') value = number.toExponential(digits).replace(/e([+-])(\d)$/, (_, sign, exponent) => `e${sign}0${exponent}`);
        else value = number.toPrecision(Math.max(1, digits));
        if (number >= 0 && /[+ ]/.test(flags)) value = (flags.includes('+') ? '+' : ' ') + value;
      }
      if (type !== code) value = value.toUpperCase();
      if (flags.includes('-')) return value.padEnd(Number(width) || 0);
      if (flags.includes('0') && /^[+ -]/.test(value)) return value[0] + value.slice(1).padStart((Number(width) || 1) - 1, '0');
      return value.padStart(Number(width) || 0, flags.includes('0') ? '0' : ' ');
    });
}
const levels = new Set(['OFF','FATAL','ERROR','WARN','INFO','DEBUG','TRACE','ALL']);
class FMLRelaunchLog {
  constructor(getLogger) { this.logger = getLogger; }
  getLogger() { return this.logger('FML'); }
  log(...args) {
    const target = levels.has(args[0]) && !levels.has(args[1]) ? 'FML' : args.shift();
    const level = args.shift();
    if (!levels.has(level)) throw new TypeError('Unknown log level: ' + level);
    const error = args[0] instanceof Error ? args.shift() : undefined;
    const format = args.shift();
    this.logger(target).log(level, logFormat(format, args), error);
  }
  severe(...args) { this.log('ERROR', ...args); }
  warning(...args) { this.log('WARN', ...args); }
  info(...args) { this.log('INFO', ...args); }
  fine(...args) { this.log('DEBUG', ...args); }
  finer(...args) { this.log('TRACE', ...args); }
}
class TracingPrintStream {
  constructor(logger, original, getStack) { Object.assign(this, { logger, original, getStack }); }
  println(value) {
    const stack = this.getStack();
    let frame = stack[0];
    if (frame?.className.startsWith('kotlin.io.')) frame = stack[2] ?? frame;
    else if (frame?.className.startsWith('java.lang.Throwable')) frame = stack[4] ?? frame;
    const prefix = frame ? `[${frame.className}:${frame.methodName}:${frame.lineNumber}]: ` : '';
    this.logger.info(prefix + String(value));
  }
  write(...args) { return this.original.write(...args); }
  flush() { return this.original.flush(); }
  close() { return this.original.close(); }
}

// A byte pin authenticates the exact archive against trusted launch config.
// It is intentionally separate from Java code-signer certificates.
async function verifyJarSha256(bytes, expected, { required = false, subtle = globalThis.crypto?.subtle, name = 'JAR' } = {}) {
  if (expected == null) {
    if (required) throw new Error(`Missing SHA-256 pin for ${name}`);
    return { status: 'unpinned' };
  }
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/i.test(expected)) throw new Error(`Invalid SHA-256 pin for ${name}`);
  if (!subtle) throw new Error(`SHA-256 verification unavailable for ${name}`);
  const digest = await subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== expected.toLowerCase()) throw new Error(`SHA-256 mismatch for ${name}`);
  return { status: 'verified', sha256: actual };
}

class CertificateHelper {
  constructor(subtle = globalThis.crypto?.subtle) { this.subtle = subtle; }
  async getFingerprint(certificate) {
    if (certificate == null) return 'NO VALID CERTIFICATE FOUND';
    try {
      const der = typeof certificate.getEncoded === 'function' ? certificate.getEncoded() : certificate;
      const digest = await this.subtle.digest('SHA-1', der instanceof ArrayBuffer || ArrayBuffer.isView(der) ? der : Uint8Array.from(der));
      return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    } catch { return 'CERTIFICATE FINGERPRINT EXCEPTION'; }
  }
  async getFingerprints(certificates) { return Object.freeze(await Promise.all(Array.from(certificates ?? [], c => this.getFingerprint(c)))); }
}

class WrongMinecraftVersionException extends Error {
  constructor(mod, current) { super(`Wrong Minecraft version for ${mod.getModId()}`); this.name = 'WrongMinecraftVersionException'; Object.assign(this, { mod, current }); }
  printStackTrace(stream) {
    const { mod } = this;
    for (const line of ['Wrong Minecraft Versions!', `Mod: ${mod.getModId()}`, `Location: ${mod.getSource()}`,
      `Expected: ${mod.acceptableMinecraftVersionRange()}`, `Current: ${this.current}`, '']) stream.println(line);
  }
  createGui(host) { return host?.createWrongMinecraftScreen?.(this) ?? new (require('./gui/startup-screens').GuiWrongMinecraft)(this, host); }
}
class DuplicateModsFoundException extends Error {
  constructor(dupes) { super('Duplicate Mods'); this.name = 'DuplicateModsFoundException'; this.dupes = dupes; }
  printStackTrace(stream, absolutePath = String) {
    stream.println('Duplicate Mods:');
    for (const [mod, files] of this.dupes) for (const file of files) stream.println(`\t${mod.getModId()} : ${absolutePath(file)}`);
    stream.println('');
  }
  createGui(host) { return host?.createDuplicateModsScreen?.(this) ?? new (require('./gui/startup-screens').GuiDupesFound)(this, host); }
}
module.exports = { verifyJarSha256, StartupQuery, AbortedException, FMLRelaunchLog, TracingPrintStream, CertificateHelper, DuplicateModsFoundException, WrongMinecraftVersionException };
