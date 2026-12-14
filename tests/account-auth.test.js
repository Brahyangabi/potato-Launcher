'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../account-auth.js'), 'utf8');

function fixture(config, href = 'https://example.github.io/potato-Launcher/?code=old#old') {
    let ready, change, click;
    const calls = [];
    const label = { textContent: 'Sign in with Google' };
    const status = { textContent: '' };
    const button = {
        disabled: true,
        querySelector: () => label,
        addEventListener: (event, callback) => { if (event === 'click') click = callback; }
    };
    const context = {
        URL, URLSearchParams, CustomEvent: class {},
        document: {
            getElementById: id => id === 'account-google' ? button : status,
            addEventListener: (event, callback) => { if (event === 'DOMContentLoaded') ready = callback; }
        },
        window: {
            dispatchEvent() {}, location: { href }, PotatoAccountConfig: config,
            supabase: { createClient(url, key, options) {
                calls.push(['client', url, key, options.auth.flowType]);
                return { auth: {
                    onAuthStateChange: callback => { change = callback; },
                    signInWithOAuth: async ({ provider, options }) => { calls.push(['login', provider, options.redirectTo]); return {}; },
                    signOut: async ({ scope }) => { calls.push(['logout', scope]); return {}; }
                } };
            } }
        }
    };
    vm.runInNewContext(script, context);
    ready();
    return { calls, label, status, button, click: () => click(), change: (...args) => change(...args) };
}

(async function () {
    const config = { supabaseUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_test' };
    for (const bad of [{}, { ...config, publishableKey: 'sb_secret_test' }, { ...config, supabaseUrl: 'https://not-supabase.example' }]) {
        const guest = fixture(bad);
        assert.equal(guest.button.disabled, true);
        assert.equal(guest.calls.length, 0);
        assert.match(guest.status.textContent, /isn’t set up/);
    }
    const app = fixture(config);
    assert.deepEqual(app.calls[0], ['client', config.supabaseUrl, config.publishableKey, 'pkce']);
    app.change('INITIAL_SESSION', null);
    assert.equal(app.button.disabled, false);
    await app.click();
    assert.deepEqual(app.calls[1], ['login', 'google', 'https://example.github.io/potato-Launcher/']);
    app.change('SIGNED_IN', { user: { id: 'test-user' } });
    assert.equal(app.label.textContent, 'Sign out');
    await app.click();
    assert.deepEqual(app.calls[2], ['logout', 'local']);
    assert.equal(app.label.textContent, 'Sign in with Google');
    const rejected = fixture(config, 'https://example.github.io/potato-Launcher/?error=access_denied');
    rejected.change('INITIAL_SESSION', null);
    assert.match(rejected.status.textContent, /didn’t complete/);
    console.log('ACCOUNT AUTH OK');
})().catch(error => { console.error(error); process.exitCode = 1; });
