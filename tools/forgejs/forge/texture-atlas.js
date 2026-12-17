'use strict';
const { inflate } = require('../vendor/pako-2.1.0.min.js');

const signature = [137, 80, 78, 71, 13, 10, 26, 10];
function u32(bytes, at) { return ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0; }
function name(bytes, at) { return String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]); }
function header(bytes) {
  if (!bytes || bytes.length < 33 || !signature.every((byte, index) => bytes[index] === byte) || name(bytes, 12) !== 'IHDR') throw new Error('not a PNG image');
  const width = u32(bytes, 16), height = u32(bytes, 20), depth = bytes[24], color = bytes[25];
  if (!width || !height || width > 16384 || height > 16384 || width * height > 64 * 1024 * 1024) throw new Error('unsupported PNG dimensions');
  if (bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) throw new Error('unsupported PNG compression or interlace');
  const valid = color === 0 ? [1, 2, 4, 8, 16] : color === 2 ? [8, 16] : color === 3 ? [1, 2, 4, 8] : color === 4 ? [8, 16] : color === 6 ? [8, 16] : [];
  if (!valid.includes(depth)) throw new Error('unsupported PNG color depth');
  return { width, height, depth, color, interlace: bytes[28] };
}
function pngSize(bytes) { const h = header(bytes); return { width: h.width, height: h.height }; }
function paeth(a, b, c) { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; }
function sample(bytes, bit, depth) { if (depth === 8) return bytes[bit]; if (depth === 16) return bytes[bit * 2]; return (bytes[bit * depth >> 3] >> (8 - depth - ((bit * depth) & 7))) & ((1 << depth) - 1); }
function decodePng(bytes) {
  const h = header(bytes), parts = [], palette = [];
  let transparent = null;
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = u32(bytes, at), type = name(bytes, at + 4);
    if (at + 12 + size > bytes.length) throw new Error('truncated PNG chunk');
    const data = bytes.subarray(at + 8, at + 8 + size);
    if (type === 'IDAT') parts.push(data);
    if (type === 'PLTE') for (let i = 0; i + 2 < data.length; i += 3) palette.push([data[i], data[i + 1], data[i + 2], 255]);
    if (type === 'tRNS') {
      if (h.color === 3) for (let i = 0; i < data.length && i < palette.length; i++) palette[i][3] = data[i];
      else if (h.color === 0 || h.color === 2) {
        transparent = [];
        for (let i = 0; i + 1 < data.length; i += 2) transparent.push((data[i] << 8) | data[i + 1]);
      }
    }
    at += size + 12;
    if (type === 'IEND') break;
  }
  if (!parts.length) throw new Error('PNG has no image data');
  const packed = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0; for (const part of parts) { packed.set(part, offset); offset += part.length; }
  const raw = inflate(packed), pixels = new Int32Array(h.width * h.height);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[h.color], bits = channels * h.depth, bpp = Math.max(1, Math.ceil(bits / 8));
  const passes = h.interlace ? [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]] : [[0,0,1,1]];
  let cursor = 0;
  for (const [x0, y0, dx, dy] of passes) {
    const width = Math.max(0, Math.ceil((h.width - x0) / dx)), height = Math.max(0, Math.ceil((h.height - y0) / dy));
    if (!width || !height) continue;
    const rowSize = Math.ceil(width * bits / 8); let prev = new Uint8Array(rowSize);
    for (let y = 0; y < height; y++) {
      if (cursor + rowSize + 1 > raw.length) throw new Error('truncated PNG pixels');
      const filter = raw[cursor++], row = raw.slice(cursor, cursor + rowSize); cursor += rowSize;
      if (filter > 4) throw new Error('unsupported PNG scanline filter');
      for (let i = 0; i < rowSize; i++) {
        const left = i >= bpp ? row[i - bpp] : 0, up = prev[i], corner = i >= bpp ? prev[i - bpp] : 0;
        const add = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? paeth(left, up, corner) : 0;
        row[i] = (row[i] + add) & 255;
      }
      for (let x = 0; x < width; x++) {
        const get = i => sample(row, x * channels + i, h.depth);
        let r = 0, g = 0, b = 0, a = 255;
        if (h.color === 3) { const entry = palette[get(0)]; if (!entry) throw new Error('PNG palette index missing'); [r,g,b,a] = entry; }
        else if (h.color === 0 || h.color === 4) {
          r = g = b = get(0); if (h.depth < 8) r = g = b = Math.round(r * 255 / ((1 << h.depth) - 1));
          if (h.color === 4) a = get(1);
          if (transparent && transparent[0] === (h.depth === 16 ? (row[x * 2] << 8 | row[x * 2 + 1]) : get(0))) a = 0;
        } else {
          r = get(0); g = get(1); b = get(2); if (h.color === 6) a = get(3);
          if (transparent && transparent.every((value, i) => value === (h.depth === 16 ? (row[x * channels * 2 + i * 2] << 8 | row[x * channels * 2 + i * 2 + 1]) : get(i)))) a = 0;
        }
        pixels[(y0 + y * dy) * h.width + x0 + x * dx] = ((a << 24) | (r << 16) | (g << 8) | b) | 0;
      }
      prev = row;
    }
  }
  return { width: h.width, height: h.height, pixels };
}
function spriteSize(size, animated) {
  if (!animated && size.width !== size.height) throw new Error('broken aspect ratio and not an animation');
  if (animated && size.height % size.width !== 0) throw new Error('animation height is not a multiple of width');
  return { width: size.width, height: animated ? size.width : size.height };
}
function spriteFrames(image) {
  const width = image.width, height = Math.floor(image.height / width);
  const frames = [];
  for (let frame = 0; frame < height; frame++) frames.push(image.pixels.slice(frame * width * width, (frame + 1) * width * width));
  return frames;
}
module.exports = { pngSize, decodePng, spriteSize, spriteFrames };
