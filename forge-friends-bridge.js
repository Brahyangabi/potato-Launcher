/* Same-origin ForgeJS windows use the launcher's account without receiving its token. */
(function () {
    'use strict';
    let account = null;
    window.addEventListener('potato-account-session', event => {
        const { client, user } = event.detail;
        if (account && user && account.id === user.id) return;
        account = user ? { client, id: user.id } : null;
    });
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
                async crispUpload(crisp, lease, file) {
                    if (active !== account || !uuid(crisp) || !uuid(lease) ||
                        !file || file.size < 16 || file.size > 6291456 || typeof file.slice !== 'function') return { failed: true };
                    const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
                    if (String.fromCharCode(...header) !== 'EAGPKG$$' || active !== account) return { failed: true };
                    const path = `${crisp}/${lease}.epk`;
                    const bucket = active.client.storage.from('forgejs-crisps');
                    const { error } = await bucket.upload(path, file, { contentType: 'application/octet-stream', upsert: false });
                    if (active !== account) return { guest: true };
                    if (error) return { failed: true };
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
