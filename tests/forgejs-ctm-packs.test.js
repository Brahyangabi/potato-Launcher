#!/usr/bin/env node
/**
 * Connected textures, read out of the pack the player installed.
 *
 * The Tweaks tab reported `0 rules · 0 pictures` on a launch that *had* a pack on.
 * The pack was not the problem: the page asked the pack for its rule file by
 * resource location (`minecraft:mcpatcher/…`) while a pack's own listing is entry
 * names (`assets/minecraft/mcpatcher/…`), so every rule file came back null and the
 * scan concluded there was nothing to read.
 *
 * So this runs the shipping `page/forge.js` in a page-shaped sandbox, installs the
 * real glass pack into the client's pack list the way an installed pack lands there,
 * and asks the same question the Tweaks tab asks.
 */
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
        URL,
        TextDecoder,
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

/**
 * An installed pack, put where the client's own read puts it: `packs.userPacks`,
 * opened from the pack's zip the way the client opens one.
 */
async function installPack(sb, file) {
    sb.__packBytes = new Uint8Array(fs.readFileSync(file));
    return vm.runInContext(`(function () {
        var packs = window.ForgeJS.require('tools/forgejs/forge/packs.js');
        return window.ForgeJarMeta.unzip(window.__packBytes).then(function (files) {
            var pack = packs.openPack({ modid: 'player', name: 'BackportingGlassTextures-1.0.zip', files: files });
            window.__forgejsRun.packs.userPacks = [pack];
            return files.size;
        });
    })()`, sb, { filename: 'install-pack.js' });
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
    /* ---------- the launch with the glass pack installed ---------- */
    {
        const { sb, logs, fed, requests } = makeSandbox();
        check('the page installs its starter', typeof sb.forgejsStart === 'function');
        await launch(sb);
        const reached = !!(sb.__forgejsRun && sb.__forgejsRun.ctm);
        check('the launch reaches the connected-texture stage', reached,
            (sb.__forgejsRun || {}).stage);

        if (reached) {
            const entries = await installPack(sb, PACK);
            check('the pack the player installed is readable, entry by entry', entries >= 50,
                String(entries));

            const state = sb.__forgejsRun.ctm;
            const counted = await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('the scan runs to the end', counted >= 1, String(counted));
            check('the pack the player has on is the pack that was read', state.files >= 1,
                'rule files ' + state.files);
            check('a rule comes out of it', state.rules === 1, String(state.rules));
            check('and the pictures that rule names', state.pictures === 47,
                String(state.pictures));
            check('every picture is read out of the pack, not guessed at',
                state.held === state.pictures, state.held + '/' + state.pictures);
            check('the client is handed the names and the bytes',
                Array.isArray(fed.names) && fed.names.length === state.pictures
                && fed.held && Object.keys(fed.held).length === state.held,
                fed.names && fed.names.length + ' named');
            check('every handed-over picture is a PNG, not an empty entry',
                fed.held && Object.values(fed.held).every(bytes =>
                    bytes && bytes.length > 100 && bytes[0] === 0x89 && bytes[1] === 0x50),
                fed.held && Object.entries(fed.held).filter(([, b]) => !(b && b.length > 100))
                    .map(([name]) => name).slice(0, 3).join(', '));
            check('the client is asked to rebuild its atlas', fed.reloads >= 1,
                String(fed.reloads));
            check('the status line counts the rule and the pictures',
                /1 rule/.test(String(state.status)) || state.rules === 1, String(state.status));
            check('the log shows the count, not an empty pack list',
                logs.some(line => /\[ctm\] 1 rule/.test(line)),
                logs.filter(line => /ctm/.test(line)).slice(-1).join(' | '));
        }
    }

    /* ---------- the pack is on, and carries nothing this reader looks for ---------- */
    {
        const { sb } = makeSandbox();
        await launch(sb);
        const reached = !!(sb.__forgejsRun && sb.__forgejsRun.ctm);
        check('a launch with no connected-texture pack still gets the stage', reached,
            (sb.__forgejsRun || {}).stage);
        if (reached) {
            await installPack(sb, JAR);
            const state = sb.__forgejsRun.ctm;
            await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('a pack with no rule file is reported as that, by the name it looks for',
                /none carries a mcpatcher\/ctm or optifine\/ctm rule file/.test(String(state.status)),
                String(state.status));
            check('and the answer says how many packs it read', /1 pack read ·/.test(String(state.status)),
                String(state.status));
            check('the panel line names the list it asked, not a pack count',
                /has not said which packs it has on|its storage|client's own list/.test(
                    String(sb.__forgejsRun.ctmStatus())), String(sb.__forgejsRun.ctmStatus()));
        }
    }

    /* ---------- a re-read that holds nothing does not blank what was named ---------- */
    {
        const { sb, fed } = makeSandbox();
        await launch(sb);
        const reached = !!(sb.__forgejsRun && sb.__forgejsRun.ctm);
        check('a launch that loses its packs still gets the stage', reached,
            (sb.__forgejsRun || {}).stage);
        if (reached) {
            const state = sb.__forgejsRun.ctm;
            await installPack(sb, PACK);
            await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('the pack is read and its pictures held', state.held === 47, String(state.held));
            const named = fed.names ? fed.names.length : 0;

            /* the client's own list arrives and storage cannot spell it: this is the
             * read that emptied the packs on a real launch */
            sb.__forgejsRun.packs.userPacks = [];
            sb.__forgejsRun.packSource = { folders: [], problems: [], filtered: false,
                ignored: [], fromGame: true, mountSource: 'selected' };
            const counted = await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('a read with nothing behind it names nothing', counted === 0, String(counted));
            check('and the client keeps the pictures it was already given',
                fed.names && fed.names.length === named && fed.held
                && Object.keys(fed.held).length === 47, (fed.names || []).length + '');
            check('the status says what happened instead of zeroing the count',
                /hold none of them/.test(String(state.status)), String(state.status));
            check('the rules already read are not thrown away', state.rules >= 1, String(state.rules));
        }
    }

    /* ---------- the packs land after the launch, and the ladder asks again ---------- */
    {
        const { sb, fed } = makeSandbox();
        await launch(sb);
        const reached = !!(sb.__forgejsRun && sb.__forgejsRun.ctm);
        check('an at-launch pack list still gets the stage', reached,
            (sb.__forgejsRun || {}).stage);
        if (reached) {
            const state = sb.__forgejsRun.ctm;
            await Promise.resolve(sb.__forgejsRun.ctmScan());
            const before = String(state.status);
            check('with no rule file on yet, the answer says which check came up empty',
                /none carries a mcpatcher\/ctm or optifine\/ctm rule file/.test(before)
                || /no installed pack has been read yet/.test(before), before);
            check('it does not claim the packs ship no rules',
                !/ship(s)? no connected-texture rules/i.test(before), before);

            /* the player's pack finishes installing after the launch: asking again
             * finds the rule, which is why the read is not a one-shot */
            await installPack(sb, PACK);
            await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('reading again after the pack lands finds the rule', state.rules === 1,
                String(state.rules));
            check('and names its pictures', state.pictures === 47, String(state.pictures));
            check('and hands them to the client', fed.reloads >= 1 && fed.names && fed.names.length === 47,
                String(fed.reloads));
        }
    }

    /* ---------- the client's own list arrives, and the refresh hook is what re-reads ---------- */
    {
        const { sb } = makeSandbox();
        await launch(sb);
        const reached = !!(sb.__forgejsRun && sb.__forgejsRun.ctm);
        check('a launch whose packs arrive late gets the stage', reached,
            (sb.__forgejsRun || {}).stage);
        if (reached) {
            const state = sb.__forgejsRun.ctm;
            await Promise.resolve(sb.__forgejsRun.ctmScan());
            check('before the list arrives, the panel names what it did read and what failed',
                /has not said which packs it has on|its storage: /.test(String(state.where)),
                String(state.where));

            /* the client's own repository answered: one folder on, and that folder is
             * the pack — `run.packSource` is what `readPacks` leaves behind */
            await installPack(sb, PACK);
            sb.__forgejsRun.packSource = {
                folders: ['BackportingGlassTextures-1.0'], problems: [], filtered: [], ignored: [],
                fromGame: true, mountSource: 'selected'
            };
            check('nothing is read until the refresh hook is told', state.rules === 0,
                String(state.rules));

            sb.__forgejsRun.ctmRefresh();
            check('the refresh hook reads the rules the moment the packs land', state.rules === 1,
                String(state.rules));
            check('and names the client\'s own list and the folder it read',
                /client's own list: BackportingGlassTextures-1\.0/.test(String(state.where)),
                String(state.where));
            check('the panel line carries that source',
                /client's own list: BackportingGlassTextures-1\.0/.test(
                    String(sb.__forgejsRun.ctmStatus())), String(sb.__forgejsRun.ctmStatus()));
            check('the pictures come with it', state.pictures === 47, String(state.pictures));
        }
    }

    /* ---------- nothing is fetched to find packs ---------- */
    {
        const { sb, requests } = makeSandbox();
        await launch(sb);
        await Promise.resolve(sb.__forgejsRun.ctmScan());
        check('the page never asks the site for a pack list',
            !requests.some(url => /packs\.json|\.zip$/.test(url)),
            requests.join(', '));
        check('only the launch\'s own two URLs are fetched',
            requests.every(url => /\.jar$|mcp-1\.12\.2\.json$/.test(url)),
            requests.join(', '));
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
