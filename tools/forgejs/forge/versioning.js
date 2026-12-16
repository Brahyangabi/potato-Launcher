'use strict';

// Forge 1.12.x's Maven-derived version ordering, ranges and dependency syntax.
const { JavaThrowable } = require('./java-lang');
const { JavaList, JavaSet } = require('./jdk');
const PREFIX = 'net.minecraftforge.fml.common.versioning.';
const INVALID = PREFIX + 'InvalidVersionSpecificationException';
const LOADER_ERROR = 'net.minecraftforge.fml.common.LoaderException';
const fail = (type, message, cause) => { const error = new JavaThrowable(type, message); error.$cause = cause || null; throw error; };
const comparison = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const hash = text => { let n = 0; for (let i = 0; i < text.length; i++) n = (Math.imul(n, 31) + text.charCodeAt(i)) | 0; return n; };
const qualifiers = ['alpha', 'beta', 'milestone', 'rc', 'snapshot', '', 'sp'];
const rank = value => qualifiers.includes(value) ? String(qualifiers.indexOf(value)) : qualifiers.length + '-' + value;
const aliases = new Map([['ga', ''], ['final', ''], ['cr', 'rc']]);
const shorthand = new Map([['a', 'alpha'], ['b', 'beta'], ['m', 'milestone']]);
const qualifier = (value, beforeDigit = false) => {
  if (beforeDigit) value = shorthand.get(value) ?? value;
  return aliases.get(value) ?? value;
};
const item = (digit, text) => digit ? BigInt(text) : qualifier(text);
const isZero = value => value === 0n || value === '' || Array.isArray(value) && value.length === 0;
function normalize(list) { while (list.length && isZero(list[list.length - 1])) list.pop(); }
function compare(a, b) {
  if (a == null) return b == null ? 0 : -compare(b, null);
  if (typeof a === 'bigint') return b == null ? comparison(a, 0n) : typeof b === 'bigint' ? comparison(a, b) : 1;
  if (typeof a === 'string') return b == null ? comparison(rank(a), rank('')) : typeof b === 'string' ? comparison(rank(a), rank(b)) : -1;
  if (b == null) return a.length ? compare(a[0], null) : 0;
  if (typeof b === 'bigint') return -1;
  if (typeof b === 'string') return 1;
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const result = compare(a[i], b[i]); if (result) return result; }
  return 0;
}
const canonical = node => Array.isArray(node) ? '(' + node.map(canonical).join(',') + ')' : String(node);
class ComparableVersion {
  constructor(version) { this.parseVersion(version); }
  parseVersion(version) {
    if (version == null) fail('java.lang.NullPointerException');
    this.value = String(version);
    const text = this.value.toLowerCase(), root = [], stack = [root];
    let list = root, digit = false, start = 0;
    const isDigit = char => char >= '0' && char <= '9';
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '.' || char === '-') {
        list.push(i === start ? 0n : item(digit, text.slice(start, i)));
        start = i + 1;
        if (char === '-' && digit) {
          normalize(list);
          if (isDigit(text[i + 1])) { const next = []; list.push(next); stack.push(next); list = next; }
        }
      } else if (isDigit(char)) {
        if (!digit && i > start) { list.push(qualifier(text.slice(start, i), true)); start = i; }
        digit = true;
      } else {
        if (digit && i > start) { list.push(item(true, text.slice(start, i))); start = i; }
        digit = false;
      }
    }
    if (start < text.length) list.push(item(digit, text.slice(start)));
    while (stack.length) normalize(stack.pop());
    this.items = root;
    this.canonical = canonical(root);
  }
  compareTo(other) { return compare(this.items, other.items); }
  equals(other) { return other instanceof ComparableVersion && this.canonical === other.canonical; }
  toString() { return this.value; }
  hashCode() { return hash(this.canonical); }
}
class DefaultArtifactVersion {
  constructor(label, version) {
    this.label = arguments.length === 1 ? null : label;
    this.unbounded = typeof version === 'boolean';
    this.comparableVersion = null;
    this.range = null;
    if (!this.unbounded) {
      if (version instanceof VersionRange || (arguments.length === 2 && version == null)) this.range = version;
      else {
        this.comparableVersion = new ComparableVersion(arguments.length === 1 ? label : version);
        this.range = new VersionRange(this, new JavaList());
      }
    }
  }
  getLabel() { return this.label; }
  getVersionString() { return this.comparableVersion?.toString() ?? 'unknown'; }
  getRange() { return this.range; }
  getRangeString() { return this.range?.toString() ?? 'any'; }
  compareTo(other) { return this.unbounded ? 0 : this.comparableVersion.compareTo(other.comparableVersion); }
  containsVersion(other) {
    if (other.getLabel() != null && other.getLabel() !== this.label) return false;
    return this.unbounded || !!this.range?.containsVersion(other);
  }
  equals(other) { return other instanceof DefaultArtifactVersion && other.containsVersion(this); }
  toString() { return this.label == null ? this.getVersionString() : this.label + (this.unbounded ? '' : '@' + this.range); }
}
const boundEq = (a, b) => a === b || a != null && b != null && a.compareTo(b) === 0;
class Restriction {
  constructor(lower, lowerInclusive, upper, upperInclusive) { Object.assign(this, { lower, lowerInclusive, upper, upperInclusive }); }
  getLowerBound() { return this.lower; }
  getUpperBound() { return this.upper; }
  isLowerBoundInclusive() { return this.lowerInclusive; }
  isUpperBoundInclusive() { return this.upperInclusive; }
  containsVersion(version) {
    const l = this.lower?.compareTo(version) ?? -1, u = this.upper?.compareTo(version) ?? 1;
    return (l < 0 || l === 0 && this.lowerInclusive) && (u > 0 || u === 0 && this.upperInclusive);
  }
  equals(other) {
    return other instanceof Restriction && boundEq(this.lower, other.lower) && boundEq(this.upper, other.upper) &&
      this.lowerInclusive === other.lowerInclusive && this.upperInclusive === other.upperInclusive;
  }
  hashCode() { return hash(this.toString()); }
  toString() { return (this.lowerInclusive ? '[' : '(') + (this.lower ?? '') + ',' + (this.upper ?? '') + (this.upperInclusive ? ']' : ')'); }
  toStringFriendly() { return this.lower && boundEq(this.lower, this.upper) ? this.lower.getVersionString() : this.toString(); }
}
Restriction.EVERYTHING = Object.freeze(new Restriction(null, false, null, false));
function interval(spec) {
  const li = spec[0] === '[', ui = spec.endsWith(']');
  const body = spec.slice(1, -1).trim(), comma = body.indexOf(',');
  if (comma < 0) {
    if (!li || !ui) fail(INVALID, 'Single version must be surrounded by []: ' + spec);
    const value = new DefaultArtifactVersion(body);
    return new Restriction(value, true, value, true);
  }
  const a = body.slice(0, comma).trim(), b = body.slice(comma + 1).trim();
  if (a === b) fail(INVALID, 'Range cannot have identical boundaries: ' + spec);
  const lower = a ? new DefaultArtifactVersion(a) : null, upper = b ? new DefaultArtifactVersion(b) : null;
  if (upper && lower && upper.compareTo(lower) < 0) fail(INVALID, 'Range defies version ordering: ' + spec);
  return new Restriction(lower, li, upper, ui);
}
function intersection(a, b) {
  const lowerCmp = a.lower && b.lower ? a.lower.compareTo(b.lower) : a.lower ? 1 : b.lower ? -1 : 0;
  const upperCmp = a.upper && b.upper ? a.upper.compareTo(b.upper) : a.upper ? -1 : b.upper ? 1 : 0;
  const lower = lowerCmp < 0 ? b.lower : a.lower;
  const upper = upperCmp > 0 ? b.upper : a.upper;
  const li = lowerCmp === 0 ? a.lowerInclusive && b.lowerInclusive : lowerCmp < 0 ? b.lowerInclusive : a.lowerInclusive;
  const ui = upperCmp === 0 ? a.upperInclusive && b.upperInclusive : upperCmp > 0 ? b.upperInclusive : a.upperInclusive;
  const order = lower && upper ? lower.compareTo(upper) : -1;
  return order < 0 || order === 0 && li && ui ? new Restriction(lower, li, upper, ui) : null;
}
const items = list => Array.isArray(list) ? list : list?.items ?? [];
class VersionRange {
  constructor(recommended, restrictions) { Object.assign(this, { recommended, restrictions }); }
  getRecommendedVersion() { return this.recommended; }
  getRestrictions() { return this.restrictions; }
  cloneOf() { return new VersionRange(this.recommended, this.restrictions == null ? null : new JavaList(items(this.restrictions))); }
  static newRange(version, restrictions) { return new VersionRange(version, restrictions); }
  static createFromVersion(version, existing) { return new VersionRange(existing ?? new DefaultArtifactVersion(version), new JavaList()); }
  static createFromVersionSpec(spec) {
    if (spec == null) return null;
    const entries = [];
    let tail = String(spec), recommended = null, upper = null;
    while (tail.startsWith('[') || tail.startsWith('(')) {
      const end = tail.search(/[\])]/);
      if (end < 0) fail(INVALID, 'Unbounded range: ' + spec);
      const r = interval(tail.slice(0, end + 1));
      if (upper && (!r.lower || r.lower.compareTo(upper) < 0)) fail(INVALID, 'Ranges overlap: ' + spec);
      entries.push(r);
      upper = r.upper;
      tail = tail.slice(end + 1).trim().replace(/^,\s*/, '');
    }
    if (tail) {
      if (entries.length) fail(INVALID, 'Only fully-qualified sets allowed in multiple set scenario: ' + spec);
      recommended = new DefaultArtifactVersion(tail);
      entries.push(Restriction.EVERYTHING);
    }
    return new VersionRange(recommended, new JavaList(entries));
  }
  restrict(other) {
    const ranges = [];
    for (const a of items(this.restrictions)) for (const b of items(other.restrictions)) {
      const overlap = intersection(a, b);
      if (overlap) ranges.push(overlap);
    }
    const choice = ranges.length ? [this.recommended, other.recommended].find(v => v && ranges.some(r => r.containsVersion(v))) : this.recommended ?? other.recommended;
    return new VersionRange(choice ?? null, new JavaList(ranges));
  }
  containsVersion(version) { return items(this.restrictions).some(r => r.containsVersion(version)); }
  matchVersion(versions) {
    let best = null;
    for (const candidate of items(versions)) if (this.containsVersion(candidate) && (!best || candidate.compareTo(best) > 0)) best = candidate;
    return best;
  }
  hasRestrictions() { return !this.recommended && items(this.restrictions).length > 0; }
  isUnboundedAbove() { const a = items(this.restrictions); return a.length === 1 && !a[0].upper && !a[0].upperInclusive; }
  getLowerBoundString() { const a = items(this.restrictions); if (a.length !== 1) return ''; if (!a[0].lower) fail('java.lang.NullPointerException'); return a[0].lower.getVersionString(); }
  toString() { return this.recommended?.getVersionString() ?? items(this.restrictions).join(','); }
  toStringFriendly() { return this.recommended?.getVersionString() ?? items(this.restrictions).map(x => x.toStringFriendly()).join(', '); }
  equals(other) {
    if (!(other instanceof VersionRange)) return false;
    const a = items(this.restrictions), b = items(other.restrictions);
    return boundEq(this.recommended, other.recommended) && a.length === b.length && a.every((r, i) => r.equals(b[i]));
  }
  hashCode() { return hash(this.toString()); }
}
class VersionParser {
  static parseRange(range) {
    try { return VersionRange.createFromVersionSpec(range); }
    catch (e) { if (e.$throwable !== INVALID) throw e; fail(LOADER_ERROR, 'Unable to parse a version range specification successfully ' + range, e); }
  }
  static satisfies(target, source) { return target.containsVersion(source); }
  static parseVersionReference(reference) {
    if (reference == null || reference === '') fail('java.lang.RuntimeException', 'Empty reference ' + reference);
    const parts = split(reference, '@');
    if (!parts.length || parts.length > 2) fail('java.lang.RuntimeException', 'Invalid version reference: ' + reference);
    return new DefaultArtifactVersion(parts[0], parts.length === 1 ? true : this.parseRange(parts[1]));
  }
}
function split(value, separator) { return String(value).split(separator).map(x => x.trim()).filter(Boolean); }
class DependencyInfo {
  constructor() { this.requirements = new JavaSet(); this.dependencies = new JavaList(); this.dependants = new JavaList(); }
}
class DependencyParser {
  constructor(modId, side) { Object.assign(this, { modId, side }); }
  parseDependencies(input) {
    const info = new DependencyInfo();
    for (const rule of input == null ? [] : split(input, ';')) {
      const invalid = (cause, why) => fail(PREFIX + 'DependencyParser$DependencyParserException',
        `Unable to parse dependency for mod '${this.modId}' with dependency string '${rule}'. ${why}`, cause);
      const parts = split(rule, ':');
      if (parts.length !== 2) invalid(null, 'Dependency string needs 2 parts.');
      const [keywords, target] = parts;
      let side, order, required = false;
      const all = target === '*';
      if (target.startsWith('*') && !all) invalid(null, 'Wildcard dependencies must be exactly *.');
      for (const name of split(keywords, '-')) {
        if (name === 'client' || name === 'server') {
          if (side) invalid(null, 'Up to one side (client or server) can be specified.');
          side = name.toUpperCase();
        } else if (name === 'before' || name === 'after') {
          if (order) invalid(null, 'Only one ordering instruction may be specified.');
          order = name;
        } else if (name === 'required') {
          if (required || all) invalid(null, 'Invalid required dependency.');
          required = true;
        } else invalid(null, `Invalid dependency instruction '${name}'.`);
      }
      let artifact;
      try { artifact = VersionParser.parseVersionReference(target); }
      catch (e) { invalid(e, 'Could not parse version string.'); }
      if (!required && !order) invalid(null, 'Missing required, before, or after instruction.');
      const physical = typeof this.side?.name === 'function' ? this.side.name() : this.side?.name ?? this.side;
      if (!side || side === physical) {
        if (required) info.requirements.add(artifact);
        if (order === 'before') info.dependants.add(artifact);
        if (order === 'after') info.dependencies.add(artifact);
      }
    }
    return info;
  }
}
const classes = { ComparableVersion, DefaultArtifactVersion, Restriction, VersionRange, VersionParser, DependencyParser, 'DependencyParser$DependencyInfo': DependencyInfo };
for (const [name, type] of Object.entries(classes)) Object.defineProperty(type.prototype, '$javaClass', { value: PREFIX + name });
module.exports = { PREFIX, classes, ComparableVersion, DefaultArtifactVersion, Restriction, VersionRange, VersionParser, DependencyParser };
