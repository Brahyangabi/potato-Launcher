#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const [jar = 'jei_1.12.2-4.24.0.1043.jar', mainClass = 'mezz.jei.JustEnoughItems', modId = 'jei'] = process.argv.slice(2);
if (path.basename(jar) !== jar || !jar.endsWith('.jar') || !fs.statSync(path.join(root, jar)).isFile()) {
  throw new Error('Supply a JAR filename in the repository root');
}
const placeholder = 'https://forgejs-preview.invalid/';
const context = { console, URL, location: { href: placeholder },
  catalogById: id => ({ id, base: '1.12.2', patch: 'forgejs' }),
  document: { addEventListener() {}, getElementById() { return null; } } };
vm.createContext(context);
vm.runInContext(read('script.js'), context);
const sources = Object.fromEntries(['runtime', 'boot', 'forge', 'epilogue'].map(name =>
  [name, read('tools/forgejs/page/' + name + '.js')]));
sources.jarMeta = read('tools/forgejs/jar-meta.js');
const zip = require('../../mod2efi/lib/zip');
const files = zip.readAll(fs.readFileSync(path.join(root, jar)));
let metadata = {};
try {
  const data = JSON.parse(Buffer.from(files.get('mcmod.info')).toString('utf8'));
  metadata = (Array.isArray(data) ? data : data.modList || []).find(mod => mod.modid === modId) || {};
} catch { /* JARs without usable metadata still boot. */ }
const logoName = typeof metadata.logoFile === 'string' ? metadata.logoFile.replace(/^\/+/, '') : '';
const logoBytes = files.get(logoName);
if (logoBytes && logoBytes.length <= 65536 && /\.(png|jpe?g)$/i.test(logoName)) {
  metadata.logo = 'data:image/' + (/\.png$/i.test(logoName) ? 'png' : 'jpeg') + ';base64,' + Buffer.from(logoBytes).toString('base64');
}
sources.mods = { list: [Object.assign({ name: modId }, metadata, { id: modId, jar, mainClass })] };
sources.startupGate = true;
let page = context.injectForgeJsIntoHtml(read('game/1.12.2/index.html'), '1.12.2-forgejs', sources);
if (!page.includes('window.__forgejsNativeStartupGate=true;')) throw new Error('Native startup marker was not injected');
page = page.replace(/window\.__forgejsConfig = (\{.*?\});/, (_, raw) =>
  `window.__forgejsConfig = JSON.parse(${JSON.stringify(raw)}, (_, value) => typeof value === 'string' && value.startsWith(${JSON.stringify(placeholder)}) ? new URL(value.slice(${placeholder.length}), location.href).href : value);`);
const output = path.join(root, 'out/forgejs-jar-preview');
fs.mkdirSync(path.join(output, 'tools'), { recursive: true });
for (const file of [jar, 'resources', 'game-fullscreen.js', 'tools/forgejs']) {
  const dest = path.join(output, file);
  if (!fs.existsSync(dest)) fs.symlinkSync(path.join(root, file), dest);
}
fs.writeFileSync(path.join(output, 'index.html'), page);
console.log('Wrote out/forgejs-jar-preview/index.html');
