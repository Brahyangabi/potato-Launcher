'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../forge-friends-bridge.js'), 'utf8');
const crisp = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const lease = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const me = 'account';
const origin = 'https://example.storage.supabase.co';
const events = [], calls = [];
const MiB = 1024 * 1024;
let session, outcome, requestOrigin = origin;
const window = {
    addEventListener(name, cb) { session = cb; },
    PotatoAccountConfig: { supabaseUrl: 'https://example.supabase.co' },
    tus: { Upload: class {
        constructor(file, options) { this.options = options; calls.push(['tus', file.size, options]); }
        start() {
            const o = this.options;
            Promise.resolve().then(() => o.onBeforeRequest({ getURL: () => requestOrigin, setHeader: (k, v) => events.push([k, v]) }))
                .then(() => { if (outcome === 'fail') throw new Error('network'); o.onProgress(6 * MiB, 20 * MiB); o.onSuccess(); })
                .catch(o.onError);
        }
    } }
};
const client = {
    rpc: async (_, args) => { calls.push([args.action]); return { data: { ok: true, previous: 'older' } }; },
    auth: { getSession: async () => ({ data: { session: { access_token: 'test-token', user: { id: me } } } }) },
    storage: { from: () => ({
        upload: async (_, file) => { calls.push(['standard', file.size]); return {}; },
        remove: async paths => { calls.push(['cleanup', paths[0]]); }
    }) }
};
const file = size => ({ size, slice: () => new Blob(['EAGPKG$$']) });
async function checkResumedOffset() {
    const trace = [];
    let offset = 0, drop = true;
    class XHR {
        constructor() { this.upload = {}; this.headers = {}; this.responseHeaders = {}; }
        open(method) { this.method = method; }
        setRequestHeader(k, v) { this.headers[k.toLowerCase()] = v; }
        getResponseHeader(k) { return this.responseHeaders[k.toLowerCase()] ?? null; }
        send(body) {
            setTimeout(() => {
                trace.push([this.method, offset]);
                if (this.method === 'POST') {
                    this.status = 201;
                    this.responseHeaders.location = origin + '/storage/v1/upload/resumable/a';
                } else if (this.method === 'HEAD') {
                    this.status = 200;
                    this.responseHeaders['upload-offset'] = String(offset);
                    this.responseHeaders['upload-length'] = String(7 * MiB);
                } else if (this.method === 'PATCH') {
                    assert.equal(+this.headers['upload-offset'], offset);
                    if (offset && drop) {
                        drop = false;
                        this.status = 0;
                        this.onerror(new Error('offline'));
                        return;
                    }
                    offset += body.size;
                    this.status = 204;
                    this.responseHeaders['upload-offset'] = String(offset);
                }
                this.onload();
            }, 0);
        }
    }
    const ctx = { XMLHttpRequest: XHR, Blob, setTimeout, clearTimeout, location: { href: 'https://launcher.example/' }, navigator: { onLine: true }, URL };
    ctx.window = ctx;
    ctx.self = ctx;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../vendor/tus/tus-4.3.1.min.js'), 'utf8'), ctx);
    await new Promise((resolve, reject) => {
        new ctx.tus.Upload(new Blob([new Uint8Array(7 * MiB)]), {
            endpoint: origin + '/storage/v1/upload/resumable', chunkSize: 6 * MiB, retryDelays: [0],
            storeFingerprintForResuming: false, onError: reject, onSuccess: resolve
        }).start();
    });
    assert.deepEqual(trace, [['POST', 0], ['PATCH', 0], ['PATCH', 6 * MiB], ['HEAD', 6 * MiB], ['PATCH', 6 * MiB]]);
    assert.equal(offset, 7 * MiB);
}
(async () => {
    vm.runInNewContext(source, { window, Uint8Array, URL });
    session({ detail: { user: { id: me }, client } });
    const channel = window.PotatoForgeFriends.open();
    assert.equal((await channel.crispUpload(crisp, lease, file(6 * MiB))).ok, true);
    assert.deepEqual(calls.splice(0), [['standard', 6 * MiB], ['commit'], ['cleanup', 'older'], ['release']]);
    assert.equal((await channel.crispUpload(crisp, lease, file(20 * MiB), (a, b) => events.push([a, b]))).ok, true);
    const [kind, bytes, options] = calls.shift();
    assert.equal(kind, 'tus');
    assert.equal(bytes, 20 * MiB);
    assert.equal(options.endpoint, origin + '/storage/v1/upload/resumable');
    assert.equal(options.chunkSize, 6 * MiB);
    assert.ok(options.retryDelays.length > 1);
    assert.equal(options.metadata.objectName, `${crisp}/${lease}.epk`);
    assert.deepEqual(events.splice(0), [['Authorization', 'Bearer test-token'], [6 * MiB, 20 * MiB]]);
    assert.deepEqual(calls.splice(0), [['commit'], ['cleanup', 'older'], ['release']]);
    assert.equal((await channel.crispUpload(crisp, lease, file(20 * MiB + 1))).failed, true);
    assert.deepEqual(calls, []);
    outcome = 'fail';
    assert.equal((await channel.crispUpload(crisp, lease, file(7 * MiB))).failed, true);
    assert.deepEqual(calls.splice(0).map(call => call[0]), ['tus']);
    events.length = 0;
    requestOrigin = 'https://unauthorized.example';
    assert.equal((await channel.crispUpload(crisp, lease, file(7 * MiB))).failed, true);
    assert.deepEqual(events, [], 'authorization stays on the direct Storage origin');
    await checkResumedOffset();
    console.log('CRISPS UPLOAD OK');
})().catch(error => { console.error(error); process.exitCode = 1; });
