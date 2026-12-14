#!/usr/bin/env node
// Run the shipping page against a stub of the native mounted-resource bridge.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');
const SRG = path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json');
const PACK = path.join(ROOT, 'BackportingGlassTextures-1.0.zip');
const SITE = 'https://example.test/potato-Launcher/';

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

function served(file) {
    const bytes = fs.readFileSync(file);
    return {
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(
            bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
        json: () => Promise.resolve(JSON.parse(bytes.toString('utf8')))
    };
}

/**
 * A page with the client's seams and nothing else. `requests` records every URL the
 * page asks for: the client's packs come off the client, so the only fetches a
 * connected-texture scan may make are the jar and the mapping table the launch
 * already needed.
 */
function makeSandbox() {
    const logs = [];
    const requests = [];
    const fed = { names: null, held: null, reloads: 0, asked: 0 };
    const sb = {
        console: {
            log: (...a) => logs.push(a.join(' ')),
            warn: (...a) => logs.push(a.join(' ')),
            error: (...a) => logs.push('ERROR ' + a.join(' '))
        },
        setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms || 0, 5)),
        clearTimeout,
        setInterval: (fn, ms) => setInterval(fn, Math.min(ms || 0, 25)),
        clearInterval,
        fetch: url => {
            requests.push(String(url));
            if (/\.jar$/.test(String(url))) return Promise.resolve(served(JAR));
            if (/mcp-1\.12\.2\.json$/.test(String(url))) return Promise.resolve(served(SRG));
            return Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.reject(new Error('404')),
                json: () => Promise.reject(new Error('404')) });
        },
        indexedDB: { open() { throw new Error('must never open IndexedDB'); } },
        URL,
        TextDecoder,
        Map,
        /* the zip's PNG entries are deflated; the browser has this, and a sandbox
         * without it reads every picture as null */
        DecompressionStream,
        Blob,
        Response,
        location: { href: SITE + 'index.html' }
    };
    sb.window = sb;
    sb.self = sb;
    sb.globalThis = sb;
    sb.forgejsClient = {
        lookup: () => null,
        onTitleScreen: () => true,
        ctmMountedPacks: () => sb.__mounted || null,
        ctmReadMountedPack: async item => item.files,
        skyReadMountedPack: async (item, pictures) => {
            const files = new Map([...item.files].filter(([name]) => name.endsWith('.properties') && name.includes('/sky/')));
            for (const name of pictures(files)) if (item.files.has(name)) files.set(name, item.files.get(name));
            return files;
        },
        deobf: () => null,
        wrap: () => 'not in this sandbox',
        hookFrame: () => 'not in this sandbox',
        ctmFeed: (names, held) => { fed.names = names; fed.held = held; },
        ctmRequestReload: () => { fed.reloads += 1; },
        ctmSummary: () => {
            fed.asked += 1;
            return { registered: true, atlas: 'live', inAtlas: fed.names ? fed.names.length : 0,
                named: fed.names ? fed.names.length : 0, quads: 0, reloads: fed.reloads,
                ready: true, inGame: true };
        }
    };
    sb.__forgejsConfig = {
        instance: '1.12.2-forgejs',
        minecraft: '1.12.2',
        jarUrl: SITE + 'AppleSkin-mc1.12-1.0.14.jar',
        srgUrl: SITE + 'tools/forgejs/data/mcp-1.12.2.json'
    };
    vm.createContext(sb);

    vm.runInContext(read('tools/forgejs/jar-meta.js'), sb, { filename: 'jar-meta.js' });
    vm.runInContext(read('tools/forgejs/page/runtime.js'), sb, { filename: 'runtime.js' });
    vm.runInContext(read('tools/forgejs/page/forge.js'), sb, { filename: 'forge.js' });
    return { sb, logs, fed, requests };
}

/** the launch: one mod jar, the mapping table, and whatever packs the client has on */
async function launch(sb) {
    const started = sb.forgejsStart();
    const reached = await waitFor(() => sb.__forgejsRun && sb.__forgejsRun.ctm, 8000);
    return { started, reached };
}

async function glassFiles(sb) {
    sb.__packBytes = new Uint8Array(fs.readFileSync(PACK));
    return vm.runInContext('window.ForgeJarMeta.unzip(window.__packBytes)', sb);
}

function waitFor(predicate, ms) {
    const deadline = Date.now() + (ms || 8000);
    return new Promise(resolve => {
        const tick = () => {
            if (predicate()) return resolve(true);
            if (Date.now() > deadline) return resolve(false);
            setTimeout(tick, 10);
        };
        tick();
    });
}

(async () => {
    const { sb, fed, requests, logs } = makeSandbox();
    const files = await glassFiles(sb);
    const skyRoot = 'assets/minecraft/optifine/sky/world0/';
    files.set(skyRoot + 'sky0.properties', Buffer.from('source=./custom.png'));
    files.set(skyRoot + 'custom.png', Buffer.from([137, 80, 78, 71]));
    await launch(sb);
    const run = sb.__forgejsRun;
    check('launch reaches CTM before a mount snapshot is available', !!run.ctm);
    sb.__decoy = files;
    vm.runInContext(`window.__forgejsRun.packs.userPacks = [window.ForgeJS.require('tools/forgejs/forge/packs.js')
        .openPack({ name: 'Unrelated stale pack', files: window.__decoy })]`, sb);
    run.ctmScan();
    check('unmounted bytes cannot supply CTM rules', run.ctm.rules === 0);
    check('unmounted bytes cannot supply a sky', run.sky.plan(0).layers.length === 0);

    sb.__mounted = [{ name: 'Mounted Glass and Sky', files }];
    check('native mount snapshot populates CTM and Custom Sky', await waitFor(() => run.ctm.rules === 1 && run.packSource?.state === 'finished'));
    check('the exact loaded pack supplies every CTM PNG', run.ctm.pictures === 47 && run.ctm.held === 47, run.ctm.held);
    check('real pack bytes are passed to the existing CTM pixel path', fed.reloads >= 1 && Object.values(fed.held || {}).length === 47 &&
        Object.values(fed.held).every(bytes => bytes[0] === 137 && bytes[1] === 80));
    check('the report names the actual mounted pack', run.ctmStatus().includes('running resource manager: Mounted Glass and Sky'));
    check('the mounted sky uses source= relative to its own properties',
        run.sky.plan(0).layers[0]?.source === 'minecraft:optifine/sky/world0/custom.png');
    const oldCache = run.skyTextures;

    sb.__mounted = [];
    check('an empty snapshot drops the previous rules, pixels and sky, not the decoy', await waitFor(() =>
        run.ctm.rules === 0 && fed.names?.length === 0 && run.packSource?.folders.length === 0 && run.packSource.state === 'finished'));
    check('an empty snapshot retires the old sky cache', run.skyTextures !== oldCache && run.sky.plan(0).layers.length === 0);
    check('no storage scans or resource-pack URL requests', requests.length === 2 && !logs.some(line => line.includes('must never open IndexedDB')), requests.join(', '));
    if (failures.length) {
        console.error(failures.join('\n'));
        process.exit(1);
    }
    console.log(`CTM AND SKY MOUNTED PACKS OK — ${pass} passed`);
    process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
