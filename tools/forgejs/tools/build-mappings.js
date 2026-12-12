#!/usr/bin/env node
/* tools/forgejs/tools/build-mappings.js — regenerate data/mcp-1.12.2.json
 *
 * The mapping table is MCP's, not ours. This script fetches MCP stable_39 for
 * 1.12.2 and writes the two name columns into data/mcp-1.12.2.json, which the
 * page and resolve-jar.js both read. Nothing here is needed at runtime; the JSON
 * is committed so the site never has to reach MCP or Forge's maven.
 *
 *   node tools/forgejs/tools/build-mappings.js --csv <dir with methods.csv>
 *   node tools/forgejs/tools/build-mappings.js --download
 *
 * `--download` uses the GitHub mirror of the MCP archive
 * (ModCoderPack/MCPMappingsArchive), because mcpbot.bspk.rs and the Forge maven
 * are both brittle, and because a 378 KB zip over api.github.com is one request.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'data', 'mcp-1.12.2.json');
const ARCHIVE = 'https://api.github.com/repos/ModCoderPack/MCPMappingsArchive/contents/'
  + 'mcp_stable/39-1.12/mcp_stable-39-1.12.zip';

const args = process.argv.slice(2);
const csvDir = args.includes('--csv') ? args[args.indexOf('--csv') + 1] : null;
const download = args.includes('--download');

function get(url, headers) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: Object.assign({ 'user-agent': 'potato-launcher' }, headers) }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(get(res.headers.location, headers));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error('HTTP ' + res.statusCode + ' from ' + url));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
  });
}

/* a zip of a few CSVs: read the central directory, inflate the two entries we want */
function unzip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip');
  const count = buf.readUInt16LE(eocd + 10);
  let at = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) break;
    const method = buf.readUInt16LE(at + 10);
    const compressed = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const localAt = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const localNameLen = buf.readUInt16LE(localAt + 26);
    const localExtraLen = buf.readUInt16LE(localAt + 28);
    const start = localAt + 30 + localNameLen + localExtraLen;
    const raw = buf.subarray(start, start + compressed);
    if (/\.csv$/.test(name)) {
      out.set(name, method === 8 ? zlib.inflateRawSync(raw) : raw);
    }
    at += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function parseCsv(text) {
  const map = new Map();
  text.split(/\r?\n/).slice(1).forEach(line => {
    const [srg, name] = line.split(',');
    if (srg && name && srg !== name) map.set(srg.trim(), name.trim());
  });
  return map;
}

(async () => {
  let files;
  if (csvDir) {
    files = new Map();
    ['methods.csv', 'fields.csv'].forEach(name => {
      const file = path.join(csvDir, name);
      if (fs.existsSync(file)) files.set(name, fs.readFileSync(file));
    });
    if (!files.size) throw new Error('no methods.csv or fields.csv in ' + csvDir);
  } else if (download) {
    const body = await get(ARCHIVE, { accept: 'application/vnd.github.raw' });
    files = unzip(body);
    console.log('fetched ' + body.length + ' bytes, ' + files.size + ' csv entries');
  } else {
    console.error('usage: node tools/forgejs/tools/build-mappings.js --csv <dir> | --download');
    process.exit(2);
  }

  const methods = parseCsv(String(files.get('methods.csv') || ''));
  const fields = parseCsv(String(files.get('fields.csv') || ''));
  if (!methods.size) throw new Error('methods.csv parsed to nothing');

  const json = JSON.stringify({ v: 1, m: Object.fromEntries(methods), f: Object.fromEntries(fields) });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, json);
  console.log('wrote ' + path.relative(process.cwd(), OUT) + ': '
    + methods.size + ' methods, ' + fields.size + ' fields, ' + json.length + ' bytes');
})().catch(e => {
  console.error('failed: ' + e.message);
  process.exit(1);
});
