/* Sync only launcher preferences and the game's native options slot, never arbitrary storage. */
(function () {
    'use strict';
    const profile = ['username', 'customSkin', 'customSlim'];
    const launcher = ['launcherTheme', 'launcherStyle', 'uiScale', 'launchMethod', 'sprintKey'];
    const fixed = [...profile, ...launcher];
    const gameKey = /^_[A-Za-z0-9_. -]{1,75}\.g$/;
    const limit = 131072;
    function safe(key, value) {
        if (!(fixed.includes(key) || gameKey.test(key))) return false;
        if (value === null) return true;
        if (typeof value !== 'string' || value.length > limit || new TextEncoder().encode(value).length > limit) return false;
        if (key === 'customSkin') return /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value);
        if (key === 'username') return value.length <= 24 && !/[\x00-\x1f]/.test(value);
        if (key === 'customSlim') return value === '0' || value === '1';
        return gameKey.test(key) || value.length <= 128;
    }
    function snapshot(storage) {
        const result = new Map();
        const keys = [...fixed];
        for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (key && gameKey.test(key)) keys.push(key);
        }
        for (const key of keys) {
            const value = storage.getItem(key);
            if (value !== null && safe(key, value)) result.set(key, value);
        }
        return result;
    }
    function changes(before, after, storage) {
        return [...new Set([...before.keys(), ...after.keys()])].flatMap(key => {
            const value = after.get(key) ?? null;
            // An unsupported or oversized local value must not erase the cloud copy.
            return (before.get(key) ?? null) === value || (value === null && storage.getItem(key) !== null)
                ? [] : [{ setting: key, value }];
        });
    }
    function fromRows(rows) {
        return new Map(rows.filter(({ setting, value }) => value !== null && safe(setting, value))
            .map(({ setting, value }) => [setting, value]));
    }

    if (typeof module !== 'undefined') module.exports = { safe, snapshot, changes, fromRows };
    if (typeof document === 'undefined') return;
    document.addEventListener('DOMContentLoaded', function () {
        const panel = document.getElementById('account-sync');
        if (!panel) return;
        const status = panel.querySelector('[role=status]');
        const useCloud = panel.querySelector('[data-cloud]');
        const useLocal = panel.querySelector('[data-local]');
        const check = panel.querySelector('[data-check]');
        let active = null;
        const storage = window.localStorage;

        function render(message, conflict = false, busy = false, first = false) {
            status.textContent = message;
            useCloud.hidden = !conflict || first;
            useLocal.hidden = !conflict;
            useLocal.textContent = first ? 'Save this browser’s settings' : 'Keep this browser’s settings';
            check.hidden = busy || conflict;
        }
        function schedule(task) {
            const state = active;
            if (!state || state.busy) return;
            state.busy = true;
            Promise.resolve().then(() => task(state)).catch(() => {
                if (active === state) render('Cloud sync unavailable. Your changes are still saved in this browser.');
            }).finally(() => { state.busy = false; });
        }
        async function save(state, before, local) {
            if (active !== state) return;
            const patch = changes(before, local, storage);
            if (patch.length) {
                const { error } = await state.client.from('launcher_settings').upsert(
                    patch.map(row => ({ ...row, user_id: state.id })), { onConflict: 'user_id,setting' });
                if (error) throw error;
            }
            if (active !== state) return;
            state.baseline = local;
            state.cloud = null;
            render('Cloud sync on. Game options restore on the next launch.');
        }
        async function load(state) {
            render('Checking cloud settings…', false, true);
            const { data, error } = await state.client.from('launcher_settings').select('setting,value').eq('user_id', state.id);
            if (error) throw error;
            if (active !== state) return;
            const cloud = fromRows(data || []);
            const local = snapshot(storage);
            if ((!data || !data.length) && local.size) {
                state.cloud = cloud;
                state.baseline = null;
                render('Save this browser’s profile and settings to start syncing.', true, false, true);
                return;
            }
            if (data && data.length && changes(cloud, local, storage).length) {
                state.cloud = cloud;
                state.baseline = null;
                render('Cloud and browser settings differ. Close any running game before restoring.', true);
                return;
            }
            await save(state, cloud, local);
        }
        window.addEventListener('potato-account-session', event => {
            const { client, user } = event.detail;
            if (!user) {
                active = null;
                panel.hidden = true;
                return;
            }
            if (active && active.id === user.id) return;
            active = { id: user.id, client, baseline: null, cloud: null, busy: false };
            panel.hidden = false;
            // Auth callbacks must return before starting another SDK operation.
            setTimeout(() => schedule(load), 0);
        });
        check.addEventListener('click', () => schedule(async state => {
            if (state.baseline) await save(state, state.baseline, snapshot(storage));
            await load(state);
        }));
        useLocal.addEventListener('click', () => schedule(state => {
            if (state.cloud) return save(state, state.cloud, snapshot(storage));
        }));
        useCloud.addEventListener('click', () => schedule(state => {
            if (!state.cloud || active !== state) return;
            const local = snapshot(storage);
            // Back up only values managed by sync, not the auth session or game files.
            storage.setItem('potato.accountSyncBackup', JSON.stringify([...local]));
            for (const key of local.keys()) if (!state.cloud.has(key)) storage.removeItem(key);
            for (const [key, value] of state.cloud) storage.setItem(key, value);
            window.location.reload();
        }));
        const flush = () => {
            if (active && active.baseline) schedule(state => save(state, state.baseline, snapshot(storage)));
        };
        // Same-tab writes do not fire `storage`; a same-origin game tab does.
        window.addEventListener('storage', event => {
            if (event.key && (fixed.includes(event.key) || gameKey.test(event.key))) flush();
        });
        window.addEventListener('focus', flush);
        setInterval(flush, 3000);
    });
}());
