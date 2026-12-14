(function () {
    'use strict';
    document.addEventListener('DOMContentLoaded', () => {
        const wrap = document.getElementById('friends-wrap');
        if (!wrap) return;
        const toggle = wrap.querySelector('#friends-btn');
        const panel = wrap.querySelector('#friends-panel');
        const status = wrap.querySelector('[role=status]');
        const content = wrap.querySelector('.friends-content');
        const form = wrap.querySelector('form');
        const input = form.querySelector('input');
        const label = form.querySelector('label');
        const submit = form.querySelector('button');
        const own = wrap.querySelector('.friends-own');
        const refresh = wrap.querySelector('[data-refresh]');
        let session = null;
        let result = null;
        let busy = false;
        let thumbnail;
        let avatars = {};
        let avatarQueue = Promise.resolve();
        const validAvatar = value => typeof value === 'string' && value.length <= 2048
            && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);

        function updateAvatars(current) {
            avatarQueue = avatarQueue.then(async () => {
                if (!current || current !== session) return;
                const { data, error } = await current.client.rpc('launcher_friend_avatars_sync', {
                    upload: thumbnail !== undefined,
                    thumbnail: thumbnail ?? null
                });
                if (error || current !== session || !data || typeof data !== 'object') return;
                avatars = data;
                // Do not replace focused action buttons just to update an image.
                for (const image of panel.querySelectorAll('[data-avatar]')) {
                    const src = avatars[image.dataset.avatar];
                    image.src = validAvatar(src) ? src : 'resources/pfp-placeholder.png?v=3';
                }
            }).catch(() => { /* Avatars are optional and must not break Friends. */ });
        }
        window.addEventListener('potato-skin-avatar', event => {
            if (event.detail !== null && !validAvatar(event.detail)) return;
            thumbnail = event.detail;
            updateAvatars(session);
        });
        const valid = /^[a-z0-9_]{3,24}$/;

        const tabs = Array.from(content.querySelectorAll('[role=tab]'));
        const setup = panel.querySelector('.friends-setup');
        const addView = panel.querySelector('#friends-view-add');
        const count = panel.querySelector('.friends-count');

        function selectTab(name, focus = false) {
            for (const tab of tabs) {
                const selected = tab.dataset.tab === name;
                tab.setAttribute('aria-selected', String(selected));
                tab.tabIndex = selected ? 0 : -1;
                document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
                if (selected && focus) tab.focus();
            }
        }
        tabs.forEach((tab, index) => {
            tab.addEventListener('click', () => selectTab(tab.dataset.tab));
            tab.addEventListener('keydown', event => {
                const next = { ArrowRight: (index + 1) % tabs.length,
                    ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                selectTab(tabs[next].dataset.tab, true);
            });
        });

        function draw() {
            form.hidden = !result;
            const destination = result?.handle ? addView : setup;
            if (form.parentElement !== destination) destination.append(form);
            const incoming = result?.entries.filter(entry => entry.state === 'incoming').length || 0;
            count.textContent = String(incoming);
            count.hidden = !incoming;
            refresh.hidden = !session;
            content.hidden = !result || !result.handle;
            own.textContent = result?.handle ? 'Your Friends name: ' + result.handle : '';
            if (!result) {
                content.querySelectorAll('ul').forEach(list => list.replaceChildren());
                return;
            }
            label.textContent = result.handle ? 'Enter a player’s Friends name' : 'Choose your Friends name';
            submit.textContent = result.handle ? 'Send request' : 'Claim name';
            for (const state of ['friend', 'incoming', 'sent']) {
                const list = content.querySelector('[data-list=' + state + ']');
                list.replaceChildren();
                for (const entry of result.entries) {
                    if (entry.state !== state || typeof entry.handle !== 'string' || !valid.test(entry.handle)) continue;
                    const row = document.createElement('li');
                    const name = document.createElement('span');
                    name.textContent = entry.handle;
                    const avatar = document.createElement('img');
                    avatar.className = 'friends-avatar';
                    avatar.alt = '';
                    avatar.width = avatar.height = 24;
                    if (state === 'friend') avatar.dataset.avatar = entry.handle;
                    const src = state === 'friend' && avatars[entry.handle];
                    avatar.src = validAvatar(src) ? src : 'resources/pfp-placeholder.png?v=3';
                    row.append(avatar, name);
                    const actions = state === 'incoming' ? [['Accept', 'accept'], ['Decline', 'remove']]
                        : [[state === 'friend' ? 'Remove' : 'Cancel', 'remove']];
                    const controls = document.createElement('span');
                    controls.className = 'account-links friends-actions';
                    for (const [text, action] of actions) {
                        const button = document.createElement('button');
                        button.type = 'button';
                        button.textContent = text;
                        button.setAttribute('aria-label', text + ' ' + entry.handle);
                        button.addEventListener('click', () => request(action, entry.handle));
                        controls.append(button);
                    }
                    row.append(controls);
                    list.append(row);
                }
                if (!list.children.length) {
                    const empty = document.createElement('li');
                    empty.textContent = { friend: 'No friends yet.', incoming: 'No incoming requests.', sent: 'No sent requests.' }[state];
                    list.append(empty);
                }
            }
        }

        async function request(action, name = null) {
            const current = session;
            if (!current || busy) return;
            busy = true;
            panel.setAttribute('aria-busy', 'true');
            status.textContent = 'Loading Friends…';
            try {
                const { data, error } = await current.client.rpc('launcher_friends', { action, name });
                if (session !== current) return;
                if (error) throw error;
                if (!data || !Array.isArray(data.entries)) throw new Error('Invalid response');
                result = data;
                if (action === 'claim' || action === 'send') input.value = '';
                draw();
                if (result.handle) updateAvatars(current);
                status.textContent = { claim: 'Friends name claimed.', send: 'Friend request sent.', accept: 'Friend request accepted.', remove: 'List updated.' }[action] || '';
            } catch (error) {
                if (session !== current) return;
                status.textContent = error.code === 'PGRST202' ? 'Friends is not set up on this site yet.'
                    : error.code === 'P0001' ? error.message : 'Couldn’t load or update Friends. Try Refresh.';
            } finally {
                if (session === current) {
                    busy = false;
                    panel.removeAttribute('aria-busy');
                }
            }
        }

        function setOpen(open, focus = false) {
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
            if (open) {
                window.dispatchEvent(new CustomEvent('potato-topbar-popup', { detail: 'friends' }));
                selectTab('list');
                panel.focus();
                if (session) request('list');
            } else if (focus) toggle.focus();
        }
        window.addEventListener('potato-topbar-popup', event => {
            if (event.detail !== 'friends' && !panel.hidden) setOpen(false);
        });
        toggle.addEventListener('click', () => setOpen(panel.hidden));
        refresh.addEventListener('click', () => request('list'));
        document.addEventListener('click', event => {
            if (!panel.hidden && !wrap.contains(event.target)) setOpen(false);
        }, true);
        panel.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setOpen(false, true);
            }
        });
        form.addEventListener('submit', event => {
            event.preventDefault();
            const name = input.value.trim().toLowerCase();
            if (!valid.test(name)) {
                status.textContent = 'Use 3–24 letters, numbers, or underscores.';
                return;
            }
            if (result) request(result.handle ? 'send' : 'claim', name);
        });
        window.addEventListener('potato-account-session', event => {
            const { client, user } = event.detail;
            if (session && user && session.id === user.id) return;
            session = user ? { client, id: user.id } : null;
            busy = false;
            result = null;
            avatars = {};
            updateAvatars(session);
            selectTab('list');
            input.value = '';
            panel.removeAttribute('aria-busy');
            status.textContent = session ? '' : 'Sign in with Google from your profile menu to use Friends.';
            draw();
            if (session && !panel.hidden) setTimeout(() => request('list'), 0);
        });
        draw();
    });
}());
