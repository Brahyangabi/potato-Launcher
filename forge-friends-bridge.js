/* Same-origin ForgeJS windows use the launcher's account without receiving its token. */
(function () {
    'use strict';
    let account = null;
    window.addEventListener('potato-account-session', event => {
        const { client, user } = event.detail;
        if (account && user && account.id === user.id) return;
        account = user ? { client, id: user.id } : null;
    });
    const CHUNK_BYTES = 6 * 1024 * 1024;
    const MAX_BYTES = 20 * 1024 * 1024;
    function uploadLargeCheckpoint(active, path, file, progress) {
        // Supabase recommends the direct storage endpoint for resumable uploads.
        const base = window.PotatoAccountConfig?.supabaseUrl;
        const project = typeof base === 'string' && /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(base);
        if (!project || !window.tus?.Upload) return Promise.reject(new Error('Resumable uploads are unavailable'));
        const origin = `https://${project[1]}.storage.supabase.co`;
        return new Promise((resolve, reject) => {
            const upload = new window.tus.Upload(file, {
                endpoint: origin + '/storage/v1/upload/resumable',
                chunkSize: CHUNK_BYTES,
                retryDelays: [0, 1000, 3000, 5000, 10000],
                storeFingerprintForResuming: false,
                metadata: { bucketName: 'forgejs-crisps', objectName: path, contentType: 'application/octet-stream' },
                async onBeforeRequest(request) {
                    // Do not attach the opener's token to a different origin, even
                    // if an upload URL returned by Storage is unexpected.
                    if (active !== account || new URL(request.getURL(), origin).origin !== origin) throw new Error('Upload no longer authorized');
                    const { data, error } = await active.client.auth.getSession();
                    if (error || active !== account || !data?.session?.access_token || data.session.user?.id !== active.id) throw new Error('Upload no longer authorized');
                    request.setHeader('Authorization', 'Bearer ' + data.session.access_token);
                },
                onProgress: progress,
                onError: reject,
                onSuccess: resolve
            });
            upload.start();
        });
    }
    window.PotatoForgeFriends = Object.freeze({
        open() {
            const active = account;
            if (!active) return null;
            const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
            const relay = async (action, crisp, lease, endpoint, code) => {
                if (active !== account) return { guest: true };
                if (!uuid(crisp) || (lease != null && !uuid(lease))) return { failed: true };
                const { data, error } = await active.client.rpc('launcher_forgejs_crisp_relay', {
                    action, crisp, lease: lease || null, relay_endpoint: endpoint || null, code: code || null
                });
                if (active !== account) return { guest: true };
                if (error?.code === 'PGRST202') return { setup: true };
                return error ? { failed: true } : data;
            };
            return Object.freeze({
                async realms(action, target, title, options) {
                    if (active !== account) return { guest: true };
                    if (!['list', 'create', 'edit', 'play', 'stop', 'delete'].includes(action) || (target != null && !uuid(target))) return { failed: true, code: 'INVALID_REALM_REQUEST' };
                    const { data, error } = await active.client.rpc('launcher_render_realms', {
                        action, target: target || null, title: title || null, options: options || null
                    });
                    if (active !== account) return { guest: true };
                    if (error?.code === 'PGRST202') return { setup: true };
                    if (!error) return data;
                    const code = typeof error.code === 'string' && /^[A-Z0-9]{5,10}$/.test(error.code) ? error.code : 'NETWORK';
                    return { failed: true, code };
                },
                async read(heartbeat, endpoint, code) {
                    if (active !== account) return { guest: true };
                    let { data, error } = await active.client.rpc('launcher_forgejs_social', {
                        action: heartbeat ? 'heartbeat' : 'list', server_endpoint: endpoint || null, relay_code: code || null
                    });
                    if (error?.code === 'PGRST202' && active === account) {
                        ({ data, error } = await active.client.rpc('launcher_forgejs_friends', {
                            heartbeat: heartbeat === true, server_endpoint: code ? null : endpoint
                        }));
                    }
                    if (active !== account) return { guest: true };
                    return error ? { unavailable: true } : data;
                },
                async crispRelay(action, crisp, lease, endpoint, code) {
                    if (!['status', 'acquire', 'publish', 'renew', 'unpublish', 'release'].includes(action)) return { failed: true };
                    return relay(action, crisp, lease, endpoint, code);
                },
                async crispDownload(crisp) {
                    const status = await relay('status', crisp);
                    if (!status?.checkpoint || !status.checkpoint.startsWith(crisp + '/') || active !== account) return null;
                    const { data, error } = await active.client.storage.from('forgejs-crisps').download(status.checkpoint);
                    return active === account && !error ? data : null;
                },
                async crispUpload(crisp, lease, file, progress) {
                    if (active !== account || !uuid(crisp) || !uuid(lease) ||
                        !file || file.size < 16 || file.size > MAX_BYTES || typeof file.slice !== 'function') return { failed: true };
                    const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
                    if (String.fromCharCode(...header) !== 'EAGPKG$$' || active !== account) return { failed: true };
                    const path = `${crisp}/${lease}.epk`;
                    const bucket = active.client.storage.from('forgejs-crisps');
                    try {
                        if (file.size > CHUNK_BYTES) await uploadLargeCheckpoint(active, path, file, progress);
                        else {
                            const { error } = await bucket.upload(path, file, { contentType: 'application/octet-stream', upsert: false });
                            if (error) return { failed: true };
                        }
                    } catch (error) { return { failed: true }; }
                    if (active !== account) return { guest: true };
                    const result = await relay('commit', crisp, lease);
                    if (result?.ok && active === account) {
                        if (result.previous && result.previous !== path) await bucket.remove([result.previous]).catch(() => {});
                        await relay('release', crisp, lease).catch(() => {});
                    }
                    return result;
                },
                async crisps(action, value) {
                    if (active !== account) return { guest: true };
                    if (!['list', 'create', 'add', 'remove'].includes(action)) return { failed: true };
                    const { data, error } = await active.client.rpc('launcher_forgejs_crisps', {
                        action, crisp_name: action === 'create' ? value : null,
                        friend_handle: action === 'add' || action === 'remove' ? value : null
                    });
                    if (active !== account) return { guest: true };
                    if (error?.code === 'PGRST202') return { setup: true };
                    return error ? { failed: true } : data;
                },
                async invite(action, target, endpoint, code) {
                    if (active !== account) return null;
                    const { data, error } = await active.client.rpc('launcher_forgejs_social', {
                        action, target_name: action === 'send' ? target : null,
                        invite_id: action === 'send' ? null : target,
                        server_endpoint: endpoint || null, relay_code: code || null
                    });
                    if (active !== account || error) return null;
                    return data;
                }
            });
        }
    });
}());
