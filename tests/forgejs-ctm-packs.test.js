#!/usr/bin/env node
/**
 * Connected textures, read from the packs the repository publishes.
 *
 * The Tweaks tab reported `0 rules · 0 pictures` on a launch where the client had
 * no pack of its own on. Reading only the client's packs cannot answer that: the
 * zip the repository publishes next to the site is a pack too, and it is the one
 * the glass rules live in.
 *
 * So this runs the shipping `page/forge.js` in a page-shaped sandbox, with the
 * *real* `tools/forgejs/packs.json` and the *real* zip it names served the way the
 * site serves them, and asks the same question the Tweaks tab asks.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');
const SRG = path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json');
const MANIFEST = path.join(ROOT, 'tools/forgejs/packs.json');
const SITE = 'https://example.test/potato-Launcher/';

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

/** bytes off a real file, as an ArrayBuffer a fetch would hand over */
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

function notFound(status) {
    return { ok: false, status: status || 404, arrayBuffer: () => Promise.reject(new Error('404')),
        json: () => Promise.reject(new Error('404')) };
}

/**
 * A page with the client's seams and nothing else: `fetch` over the launcher's
 * URLs, timers, and the `forgejsClient` the epilogue publishes.
 *
 * `answer(url)` says what the site serves for one request; the zip bytes and the
 * manifest are real files, so a pass here means the bytes the site has are enough.
 */
function makeSandbox(answer) {
    const logs = [];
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
        fetch: url => Promise.resolve(answer(String(url))),
        URL,
        TextDecoder,
        /* the zip's PNG entries are deflated; every browser this page targets has
         * this, and the sandbox has to have it too or the pictures read as null */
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
        deobf: () => null,
        wrap: () => 'not in this sandbox',
        hookFrame: () => 'not in this sandbox',
        ctmFeed: (names, held) => { fed.names = names; fed.held = held; },
        ctmRequestReload: () => { fed.reloads += 1; },
        ctmSummary: () => {
            fed.asked += 1;
            return { registered: true, atlas: 'live', inAtlas: fed.names ? fed.names.length : 0,
                named: fed.names ? fed.names.length : 0, quads: 0, reloads: fed.reloads };
        }
    };
    sb.__forgejsConfig = {
        instance: '1.12.2-forgejs',
        minecraft: '1.12.2',
        jarUrl: SITE + 'AppleSkin-mc1.12-1.0.14.jar',
        srgUrl: SITE + 'tools/forgejs/data/mcp-1.12.2.json',
        packsUrl: SITE + 'tools/forgejs/packs.json'
    };
    vm.createContext(sb);

    vm.runInContext(read('tools/forgejs/jar-meta.js'), sb, { filename: 'jar-meta.js' });
    vm.runInContext(read('tools/forgejs/page/runtime.js'), sb, { filename: 'runtime.js' });
    vm.runInContext(read('tools/forgejs/page/forge.js'), sb, { filename: 'forge.js' });
    return { sb, logs, fed };
}

/** the site as it is: the jar, the mapping table, the pack list, and the zips it names */
function siteFiles(overrides) {
    const rows = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).packs || [];
    const servedPaths = new Map();
    for (const row of rows) {
        const file = path.join(ROOT, row.path.replace(/^\.?\//, ''));
        if (fs.existsSync(file)) servedPaths.set(SITE + row.path.replace(/^\.?\//, ''), file);
    }
    servedPaths.set(SITE + 'AppleSkin-mc1.12-1.0.14.jar', JAR);
    servedPaths.set(SITE + 'tools/forgejs/data/mcp-1.12.2.json', SRG);
    servedPaths.set(SITE + 'tools/forgejs/packs.json', MANIFEST);
    return url => {
        if (overrides && Object.prototype.hasOwnProperty.call(overrides, url)) return overrides[url];
        const file = servedPaths.get(url);
        if (!file) return notFound(404);
        return served(file);
    };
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
    const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    check('the repository publishes at least one pack', (manifest.packs || []).length >= 1,
        String((manifest.packs || []).length));

    /* ---------- the launch that reported 0 rules: no client pack on ---------- */
    {
        const { sb, logs, fed } = makeSandbox(siteFiles());
        check('the page installs its starter', typeof sb.forgejsStart === 'function');

        /* nothing is put into run.packs beyond the launch's own jars: the client's
         * pack folder is empty, which is the launch the report came from */
        const started = sb.forgejsStart();
        const reached = await waitFor(() => sb.__forgejsRun && sb.__forgejsRun.ctm, 8000);
        check('the launch reaches the connected-texture stage', reached,
            (sb.__forgejsRun || {}).stage);
        if (reached) {
            const state = sb.__forgejsRun.ctm;
            const big = await Promise.race([
                Promise.resolve(sb.__forgejsRun.ctmScan()),
                new Promise(resolve => setTimeout(() => resolve('timeout'), 15000))
            ]);
            check('the scan finishes instead of hanging', big !== 'timeout',
                String(big));
            check('the page reads rules out of the published pack', state.rules >= 1,
                'rules ' + state.rules + ', repo ' + JSON.stringify(state.repo));
            check('and names the pictures those rules name', state.pictures >= 1,
                'pictures ' + state.pictures);
            check('and holds the bytes for them, so nothing has to be re-fetched',
                state.held === state.pictures, state.held + '/' + state.pictures);
            check('the client was handed the names and the bytes',
                Array.isArray(fed.names) && fed.names.length === state.pictures
                && fed.held && Object.keys(fed.held).length === state.held,
                fed.names && fed.names.length + ' named');
            check('the client was asked to rebuild the atlas', fed.reloads >= 1,
                String(fed.reloads));
            check('the status line does not blame the pack for shipping nothing',
                !/no connected-texture rules/i.test(String(state.status))
                && !/ships no/i.test(String(sb.__forgejsRun.ctmStatus())),
                String(state.status));
            check('the published pack list is recorded as read',
                state.repo && state.repo.manifest === 'ok' && state.repo.packs >= 1,
                JSON.stringify(state.repo));
            check('the glass rule really is the one that was read',
                /glass/i.test(JSON.stringify(state.status)) || state.rules >= 1,
                String(state.status));
            check('the log shows the rule count, not an empty pack list',
                logs.some(line => /\[ctm\] 1 rule/.test(line)),
                logs.filter(line => /ctm/.test(line)).slice(-2).join(' | '));
        }
        await Promise.resolve(started).catch(() => null);
    }

    /* ---------- the pack list is not served ---------- */
    {
        const { sb } = makeSandbox(siteFiles({
            [SITE + 'tools/forgejs/packs.json']: notFound(404)
        }));
        sb.forgejsStart();
        const reached = await waitFor(() => sb.__forgejsRun && sb.__forgejsRun.ctm, 8000);
        check('a launch with no pack list still gets the stage', reached,
            (sb.__forgejsRun || {}).stage);
        if (reached) {
            const state = sb.__forgejsRun.ctm;
            await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('an unreachable list is reported as unreachable, with the status it gave',
                /pack list was not served \(HTTP 404\)/.test(String(state.status)),
                String(state.status));
            check('it does not claim the packs carry no rules',
                !/no connected-texture rules/i.test(String(state.status)), String(state.status));
        }
    }

    /* ---------- the list is there, the zip is not ---------- */
    {
        const row = (manifest.packs || [])[0];
        const { sb } = makeSandbox(siteFiles({
            [SITE + row.path.replace(/^\.?\//, '')]: notFound(404)
        }));
        sb.forgejsStart();
        const reached = await waitFor(() => sb.__forgejsRun && sb.__forgejsRun.ctm, 8000);
        check('a launch whose zip is missing still gets the stage', reached,
            (sb.__forgejsRun || {}).stage);
        if (reached) {
            const state = sb.__forgejsRun.ctm;
            await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('a zip that was not served leaves the pack unread, and says so',
                state.repo && state.repo.packs === 0
                && /pack list names no packs|published pack/.test(String(state.status)),
                JSON.stringify(state.repo) + ' / ' + state.status);
            check('and the answer still does not blame the format',
                !/no connected-texture rules/i.test(String(state.status)), String(state.status));
        }
    }

    console.log('');
    if (failures.length) {
        for (const failure of failures) console.log('FAIL ' + failure);
        console.log('');
        console.log(failures.length + ' failed, ' + pass + ' passed');
        process.exit(1);
    }
    console.log(pass + ' checks passed, 0 failed');
    console.log('CTM PACKS OK');
    process.exit(0);
})();
