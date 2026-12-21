#!/usr/bin/env node
/* Decode the shipped 1.12.2 client payload exactly the way the page does.
 *
 * This mirrors RUNJS_PATCHED in script.js: the decoder script from
 * game/1.12.2/index.html runs eaglerDecode("eagler-js-0", len) over the
 * text/plain payload tag, and the bytes come back through
 * TextDecoder("utf-8", { ignoreBOM: true }) — the same text the
 * __forgejsSplice pipeline then patches.
 *
 * Usage: node tools/agent/extract-payload.js [outfile]
 *   outfile defaults to /tmp/forge-api-client.js (regenerable, ~61 MB —
 *   deliberately outside the repo; never commit it).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'game/1.12.2/index.html'), 'utf8');

const payloadTag = '<script type="text/plain" id="eagler-js-0">';
const p0 = html.indexOf(payloadTag);
const p1 = html.indexOf('</script>', p0);
if (p0 < 0 || p1 < 0) throw new Error('eagler-js-0 payload tag not found');
const payloadText = html.slice(p0 + payloadTag.length, p1);

const lenMatch = html.match(/eaglerRunJS\("eagler-js-0",(\d+)\)/);
if (!lenMatch) throw new Error('eaglerRunJS length not found');
const len = Number(lenMatch[1]);

const decoder = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).filter(t => t.includes('function eaglerDecode'));
if (!decoder.length) throw new Error('decoder script not found');

const document = { getElementById: () => ({ textContent: payloadText, remove() {} }) };
const fn = new Function('document', 'TextDecoder',
  decoder.join('\n') + '\nreturn eaglerDecode("eagler-js-0", ' + len + ');');
const bytes = fn(document, TextDecoder);

const out = process.argv[2] || '/tmp/forge-api-client.js';
fs.writeFileSync(out, new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes));
console.log('payload bytes:', bytes.length, '->', out);
