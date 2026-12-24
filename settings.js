/* ============================================================
   SETTINGS.JS — page logic for the launcher settings screen
   ------------------------------------------------------------
   Tabs (left rail), settings search, launch-mode select,
   the hardware line in the rail footer, and the reset action.
   Theme / style / scale / WISP storage all live in script.js.
   ============================================================ */

const SETTINGS_TABS = {
    launcher:   { title: 'Launcher settings', sub: 'Everything that changes how the launcher behaves.' },
    appearance: { title: 'Appearance',        sub: 'Colors and the overall style of the launcher.' },
    network:    { title: 'Network',           sub: 'WISP proxy settings used when a client joins a real server.' },
    ingame:     { title: 'In-game',           sub: 'How the game behaves once it is running.' },
    about:      { title: 'About',             sub: 'Build info and links.' }
};

const LAUNCH_MODE_DESC = {
    'regular':     'Opens the game URL in a new tab. Works with all versions.',
    'about-blank': 'Opens about:blank, then writes the game into a full-screen page.',
    'data-uri':    'Base64-encodes a fetch snippet and copies it to the clipboard.',
    'blob':        'Fetches the game HTML and opens it as a blob: URL in a new tab.',
    'popup':       'Opens a 1280×720 borderless popup. Allow popups in your browser first.'
};

/* ---------- tabs ---------- */
function openSettingsTab(name) {
    const tab = SETTINGS_TABS[name] ? name : 'launcher';

    document.querySelectorAll('.snav-item').forEach(btn => {
        const on = btn.dataset.tab === tab;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-current', on ? 'page' : 'false');
    });

    document.querySelectorAll('.spanel').forEach(panel => {
        panel.classList.toggle('is-active', panel.dataset.panel === tab);
    });

    const meta = SETTINGS_TABS[tab];
    const title = document.getElementById('settings-title');
    const sub = document.getElementById('settings-sub');
    if (title) title.textContent = meta.title;
    if (sub) sub.textContent = meta.sub;

    const search = document.getElementById('settings-search');
    if (search && search.value) { search.value = ''; filterSettings(''); }

    const main = document.querySelector('#view-settings .settings-main');
    if (main) main.scrollTop = 0;
    if (typeof refreshStorageRow === 'function') refreshStorageRow();
    if (tab === 'ingame' && typeof GameSettings !== 'undefined') {
        GameSettings.mount().then(state => {
            const status = document.getElementById('ingame-status');
            if (!status || !state) return;
            const saved = state.clients.filter(c => c.present).length;
            status.textContent = saved ? saved + ' client(s) with saved options' : '';
        }).catch(() => {});
    }

    if (history.replaceState) history.replaceState(null, '', '#/settings/' + tab);
}

function activeSettingsPanel() {
    return document.querySelector('#view-settings .spanel.is-active')
        || document.querySelector('#view-settings .spanel');
}

/* ---------- search ---------- */
function filterSettings(query) {
    const panel = activeSettingsPanel();
    if (!panel) return;
    const term = String(query || '').trim().toLowerCase();
    let any = false;

    panel.querySelectorAll('.sgroup').forEach(group => {
        const label = (group.querySelector('.sgroup-label')?.textContent || '').toLowerCase();
        const rows = Array.from(group.querySelectorAll('.srow'));

        if (!rows.length) {
            // card groups (theme swatches, style cards) — match on the whole block
            const hit = !term || label.includes(term) || group.textContent.toLowerCase().includes(term);
            group.classList.toggle('is-hidden', !hit);
            if (hit) any = true;
            return;
        }

        let groupHit = false;
        rows.forEach(row => {
            const hit = !term || label.includes(term) || row.textContent.toLowerCase().includes(term);
            row.classList.toggle('is-hidden', !hit);
            if (hit) groupHit = true;
        });
        group.classList.toggle('is-hidden', !groupHit);
        if (groupHit) any = true;
    });

    document.getElementById('settings-empty')?.classList.toggle('is-visible', !any);
}

/* ---------- launch mode ---------- */
function syncLaunchDesc(mode) {
    const row = document.getElementById('launch-mode-row');
    const desc = row?.querySelector('.srow-desc');
    if (desc) desc.textContent = LAUNCH_MODE_DESC[mode] || LAUNCH_MODE_DESC.regular;
}

function onLaunchModeChange(select) {
    if (!select) return;
    selectLaunchMode(select.value);
    syncLaunchDesc(select.value);
}

function initLaunchModeSelect() {
    const select = document.getElementById('launch-mode-select');
    if (!select) return;

    if (typeof isRunningOnCloudflare === 'function' && isRunningOnCloudflare()) {
        select.querySelectorAll('option').forEach(opt => {
            if (opt.value === 'regular' || opt.value === 'popup') {
                opt.disabled = true;
                opt.textContent += ' (unavailable here)';
            }
        });
    }

    let mode = getCookie('launchMethod') || 'regular';
    const opt = select.querySelector('option[value="' + mode + '"]');
    if (!opt || opt.disabled) mode = 'blob';
    select.value = mode;
    syncLaunchDesc(mode);
}

/* ---------- storage ---------- */
/* A build is ~115 MB and the quota is real, so say where the room went before
   a failed import has to explain it. */
function refreshStorageRow() {
    const desc = document.getElementById('storage-desc');
    if (!desc) return Promise.resolve();

    if (typeof CustomBuilds === 'undefined' || typeof CustomBuilds.estimate !== 'function') {
        desc.textContent = 'Custom builds live in this browser only — each one is about 115 MB, and nothing is uploaded or backed up.';
        return Promise.resolve();
    }

    return CustomBuilds.estimate().then(room => {
        if (!room || !room.quota) {
            desc.textContent = 'Custom builds live in this browser only — each one is about 115 MB. Clearing site data deletes them.';
            return;
        }
        desc.textContent = 'Custom builds live in this browser only: ' + CustomBuilds.formatSize(room.usage)
            + ' used of ' + CustomBuilds.formatSize(room.quota) + ', ' + CustomBuilds.formatSize(room.free)
            + ' free. Clearing site data deletes them.';
    }).catch(() => {});
}

/* ---------- reset ---------- */
function resetLauncherSettings() {
    if (!window.confirm('Reset theme, style, UI scale, launch mode, network and in-game settings to their defaults?')) return;
    ['uiScale', 'launcherTheme', 'launcherStyle', 'launchMethod', 'wispEnabled', 'wispUrl', 'sprintToggle', 'sprintKey', 'godrays'].forEach(key => {
        try { localStorage.removeItem(key); } catch (e) {}
    });
    showToast('Launcher settings reset.');
    setTimeout(() => location.reload(), 400);
}

/* ---------- rail footer ---------- */
function fillRailFooter() {
    const ua = navigator.userAgent || '';
    const platform = /Windows/.test(ua) ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
        : /Android/.test(ua) ? 'Android'
        : /Linux/.test(ua) ? 'Linux'
        : 'Browser';

    const set = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };

    set('snav-platform', platform);
    set('snav-cpu', navigator.hardwareConcurrency ? navigator.hardwareConcurrency + ' threads' : 'CPU —');
    set('snav-ram', navigator.deviceMemory ? navigator.deviceMemory + ' GB RAM' : 'RAM —');
}

/* ---------- in-game: the client's own options ---------- */
async function applyIngameSettings() {
    const status = document.getElementById('ingame-status');
    const button = document.getElementById('ingame-apply');
    if (typeof GameSettings === 'undefined') {
        if (status) status.textContent = 'game-settings.js did not load.';
        return;
    }
    const every = !!(document.getElementById('ingame-all') || {}).checked;
    const patch = GameSettings.collect();
    if (button) button.disabled = true;
    if (status) status.textContent = 'Writing…';
    try {
        const result = await GameSettings.apply(patch, {
            all: every,
            versionId: (typeof _selectedVersion === 'string' ? _selectedVersion : '')
        });
        /* the container is worth naming when it is not the usual one: a client that stores plain
           text is the answer to "why did this one fail before", and it is one word on screen */
        const names = result.written.map(entry => entry.ns.replace(/^_/, '') +
            (entry.format && entry.format !== 'gzip' ? ' (' + entry.format + ')' : '')).join(', ');
        /* a value this one client could not take is named with it, not dropped on the floor */
        const refused = result.written.reduce((all, entry) =>
            all.concat((entry.refused || []).map(r => entry.ns.replace(/^_/, '') + ' ' + r.key + ': ' + r.reason)), []);
        const why = result.skipped.map(entry => entry.ns.replace(/^_/, '') + ' (' + entry.reason + ')')
            .concat(refused).join(', ');
        if (status) {
            status.textContent = result.written.length
                ? 'Saved to ' + names + (why ? ' — not ' + why : '') +
                  '. Takes effect when that client next starts — and if it is open now, its own copy is' +
                  ' put back before it starts, so this survives it being closed.'
                : 'Nothing written' + (why ? ': ' + why : '.');
        }
        GameSettings.mount();
    } catch (e) {
        if (status) status.textContent = 'Could not write the options: ' + (e && e.message ? e.message : e);
    } finally {
        if (button) button.disabled = false;
    }
}

/* ---------- godrays ----------
 * The running game polls this key every ~30 frames (tools/forgejs/page/epilogue.js),
 * so a flip here lands mid-game — no relaunch, no in-game menu. */
function initGodraysSettings() {
    const box = document.getElementById('godrays-toggle');
    if (!box) return;
    try { box.checked = localStorage.getItem('godrays') === '1'; } catch (e) {}
    box.addEventListener('change', () => {
        try {
            if (box.checked) localStorage.setItem('godrays', '1');
            else localStorage.removeItem('godrays');
        } catch (e) {}
        if (typeof showToast === 'function') {
            showToast(box.checked
                ? 'Godrays on — watch the sun pour light around whatever stands in the way.'
                : 'Godrays off');
        }
    });
}

/* ---------- boot ---------- */
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.snav-item').forEach(btn => {
        btn.addEventListener('click', () => openSettingsTab(btn.dataset.tab));
    });

    const search = document.getElementById('settings-search');
    if (search) {
        search.addEventListener('input', () => filterSettings(search.value));
        search.addEventListener('keydown', ev => {
            if (ev.key === 'Escape') { search.value = ''; filterSettings(''); search.blur(); }
        });
    }

    // shell.js picks the tab from #/settings/<tab>; this is the fallback for
    // the bare #appearance style links and for when the shell is not loaded
    const fromHash = (location.hash || '').replace(/^#\/?settings\/?/, '').replace('#', '');
    openSettingsTab(SETTINGS_TABS[fromHash] ? fromHash : 'launcher');

    initLaunchModeSelect();
    initGodraysSettings();
    refreshStorageRow();
    fillRailFooter();

    const applyButton = document.getElementById('ingame-apply');
    if (applyButton) applyButton.addEventListener('click', applyIngameSettings);
});
