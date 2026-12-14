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
