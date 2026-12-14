/* Launcher identity is separate from the local Minecraft name and skin. */
(function () {
    'use strict';

    function configOf(value) {
        if (!value || typeof value.supabaseUrl !== 'string' || typeof value.publishableKey !== 'string') return null;
        const key = value.publishableKey.trim();
        if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return null;
        try {
            const url = new URL(value.supabaseUrl.trim());
            if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)
                || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) return null;
            return { url: url.origin, key };
        } catch (_) { return null; }
    }

    document.addEventListener('DOMContentLoaded', function () {
        const button = document.getElementById('account-google');
        const status = document.getElementById('account-auth-status');
        if (!button || !status) return;
        const config = configOf(window.PotatoAccountConfig);
        if (!config || !window.supabase || typeof window.supabase.createClient !== 'function') {
            status.textContent = config ? 'Account service could not load. Local play is still available.'
                : 'Google sign-in isn’t set up on this site yet.';
            return;
        }

        let client;
        try {
            client = window.supabase.createClient(config.url, config.key, {
                auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
            });
        } catch (_) {
            status.textContent = 'Account service could not start. Local play is still available.';
            return;
        }
        let user = null;
        let busy = false;
        const callback = new URL(window.location.href);
        const callbackError = callback.searchParams.has('error') || new URLSearchParams(callback.hash.slice(1)).has('error');
        callback.search = '';
        callback.hash = '';

        function render(message) {
            const label = user ? 'Sign out' : 'Sign in with Google';
            button.disabled = busy;
            button.querySelector('span').textContent = busy ? 'Please wait…' : label;
            status.textContent = message || (user ? 'Signed in to your launcher account.' : 'Playing as a guest.');
        }

        client.auth.onAuthStateChange(function (event, session) {
            user = session && session.user || null;
            window.dispatchEvent(new CustomEvent('potato-account-session', { detail: { client, user } }));
            render(event === 'INITIAL_SESSION' && callbackError && !user
                ? 'Google sign-in didn’t complete. You can try again or keep playing as a guest.' : '');
        });

        button.addEventListener('click', async function () {
            if (busy) return;
            const signingOut = !!user;
            busy = true;
            render();
            try {
                const result = signingOut
                    ? await client.auth.signOut({ scope: 'local' })
                    : await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callback.href } });
                if (result.error) throw result.error;
                if (signingOut) user = null;
                busy = false;
                render();
            } catch (_) {
                busy = false;
                render(signingOut ? 'Couldn’t sign out. Try again.' : 'Couldn’t start Google sign-in. Try again.');
            }
        });
    });
}());
