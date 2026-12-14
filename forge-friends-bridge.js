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
                async read(heartbeat, endpoint) {
                    if (active !== account) return { guest: true };
                    const { data, error } = await active.client.rpc('launcher_forgejs_friends', {
                        heartbeat: heartbeat === true, server_endpoint: typeof endpoint === 'string' ? endpoint : null
                    });
                    if (active !== account) return { guest: true };
                    return error ? { unavailable: true } : data;
                }
            });
        }
    });
}());
