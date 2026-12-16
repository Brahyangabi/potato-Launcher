'use strict';

const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
function header(size, signature) {
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
  const u16 = (offset, value) => view.setUint16(offset, value, true);
  const u32 = (offset, value) => view.setUint32(offset, value, true);
  u32(0, signature);
  return { bytes, u16, u32 };
}
function concat(parts, length) {
  const result = new Uint8Array(length);
  let position = 0;
  for (const part of parts) { result.set(part, position); position += part.length; }
  return result;
}
function segment(name) {
  if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[/\\:\0]/.test(name)) throw new Error('Invalid backup entry name');
  return name;
}
function zipStored(entries, date) {
  if (entries.length > 65535) throw new RangeError('ZIP64 backup is not supported');
  const locals = [], central = [];
  let offset = 0, centralLength = 0;
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >>> 1);
  const day = ((Math.max(1980, Math.min(2107, date.getFullYear())) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  for (const { path, data, directory } of entries) {
    const name = encoder.encode(path), length = data.length, crc = crc32(data);
    if (name.length > 65535 || offset + length + 30 + name.length > 0xffffffff) throw new RangeError('ZIP64 backup is not supported');
    const local = header(30, 0x04034b50);
    local.u16(4, 20); local.u16(6, 0x0800); local.u16(10, time); local.u16(12, day);
    local.u32(14, crc); local.u32(18, length); local.u32(22, length); local.u16(26, name.length);
    const entry = header(46, 0x02014b50);
    entry.u16(4, 20); entry.u16(6, 20); entry.u16(8, 0x0800); entry.u16(12, time); entry.u16(14, day);
    entry.u32(16, crc); entry.u32(20, length); entry.u32(24, length); entry.u16(28, name.length);
    entry.u32(38, directory ? 16 : 0); entry.u32(42, offset);
    locals.push(local.bytes, name, data); central.push(entry.bytes, name);
    offset += 30 + name.length + length; centralLength += 46 + name.length;
  }
  const end = header(22, 0x06054b50);
  end.u16(8, entries.length); end.u16(10, entries.length); end.u32(12, centralLength); end.u32(16, offset);
  if (offset + centralLength + 22 > 0xffffffff) throw new RangeError('ZIP64 backup is not supported');
  return concat([...locals, ...central, end.bytes], offset + centralLength + 22);
}
// Restore only the uncompressed ZIP dialect emitted by this backup utility.
// Validate the entire directory and every payload before writing into a save.
function readWorldBackup(bytes, limit = 128 * 1024 * 1024) {
  const fail = () => { throw new Error('Invalid Forge world backup ZIP'); };
  if (bytes.length < 22 || bytes.length > limit + 16 * 1024 * 1024) fail();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = i => v.getUint16(i, true), u32 = i => v.getUint32(i, true);
  const end = bytes.length - 22, start = u32(end + 16), count = u16(end + 10);
  if (u32(end) !== 0x06054b50 || u32(end + 4) || u16(end + 8) !== count || u16(end + 20) ||
      start > end || start + u32(end + 12) !== end) fail();
  const result = new Map(), seen = new Set(), decoder = new TextDecoder('utf-8', { fatal: true });
  let at = start, local = 0, total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || u32(at) !== 0x02014b50 || u16(at + 8) !== 0x800 || u16(at + 10) ||
        u16(at + 30) || u16(at + 32) || u16(at + 34) || u32(at + 42) !== local) fail();
    const n = u16(at + 28), crc = u32(at + 16), size = u32(at + 24), dataAt = local + 30 + n;
    if (at + 46 + n > end || dataAt + size > start || u32(at + 20) !== size ||
        u32(local) !== 0x04034b50 || u16(local + 6) !== 0x800 || u16(local + 8) || u16(local + 28) ||
        u32(local + 14) !== crc || u32(local + 18) !== size || u32(local + 22) !== size || u16(local + 26) !== n) fail();
    const name = bytes.subarray(at + 46, at + 46 + n);
    if (name.some((b, j) => b !== bytes[local + 30 + j])) fail();
    const path = decoder.decode(name), isDir = path.endsWith('/'), clean = isDir ? path.slice(0, -1) : path;
    clean.split('/').forEach(part => { segment(part); if (/[\x00-\x1f]/.test(part)) fail(); });
    const folded = clean.toLowerCase();
    if (seen.has(folded) || (isDir && size)) fail();
    seen.add(folded);
    total += size;
    const data = bytes.subarray(dataAt, dataAt + size);
    if (total > limit || crc32(data) !== crc) fail();
    if (!isDir) result.set(clean, data);
    at += 46 + n;
    local = dataAt + size;
  }
  if (at !== end || local !== start || !result.get('level.dat')?.length) fail();
  const files = new Set([...result.keys()].map(path => path.toLowerCase()));
  for (const path of seen) {
    for (let slash = path.indexOf('/'); slash !== -1; slash = path.indexOf('/', slash + 1)) {
      if (files.has(path.slice(0, slash))) fail();
    }
  }
  return result;
}
class ZipperUtil {
  constructor(host) { this.host = host; }
  async zip(directory, output, date = this.host.now()) {
    const entries = [], queue = [{ directory, prefix: '' }];
    while (queue.length) {
      const current = queue.pop();
      for (const item of await this.host.list(current.directory)) {
        if (item.symlink) continue;
        const name = segment(item.name), path = current.prefix + name;
        const file = this.host.join(current.directory, name);
        if (item.directory) {
          entries.push({ path: path + '/', data: new Uint8Array(), directory: true });
          queue.push({ directory: file, prefix: path + '/' });
        } else entries.push({ path, data: Uint8Array.from(await this.host.read(file)) });
      }
    }
    await this.host.write(output, zipStored(entries, date));
    return output;
  }
  async backupWorld(directory = this.host.worldFolder()) {
    segment(directory);
    const root = this.host.savesDirectory(), date = this.host.now(), pad = n => String(n).padStart(2, '0');
    const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    const output = this.host.join(root, `${directory}-${stamp}.zip`);
    try { await this.zip(this.host.join(root, directory), output, date); }
    catch (error) { this.host.warn?.('World backup failed.', error); throw error; }
    this.host.info?.(`World backup created at ${output}.`);
    return output;
  }
}
module.exports = { ZipperUtil, readWorldBackup };
