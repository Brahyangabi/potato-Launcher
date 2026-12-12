/* The ForgeJS jar panel: adding a mod to the patched instance from the launcher
 * itself — a button, a file picker and a list of what is there.
 *
 * The list has two sources and says which one each jar came from: the jars in the
 * repository (listed by the deploy in tools/forgejs/jars.json) and the jars added
 * here, which live in this browser's IndexedDB because a web page has no folder to
 * copy into. Nothing here claims a jar works — every row shows what the jar reader
 * found, and a jar with no mcmod.info says so instead of disappearing.
 *
 * Loaded after script.js: it calls the launcher's own jar-list reader, which that
 * file owns, and it is written to run in a page or stand alone in a test.
 */
(function (root) {
    /* the launcher's own jar list, and the reader that names a jar: both live in
     * this page already, so they are looked up when called, not here */
    function deps() {
        return {
            repoRows: typeof repoJarRows === 'function' ? repoJarRows : null,
            toast: typeof showToast === 'function' ? showToast : function () {}
        };
    }

    function el(id) { return typeof document !== 'undefined' ? document.getElementById(id) : null; }

    function setNote(text, bad) {
        const node = el('instance-jar-note');
        if (!node) return;
        node.textContent = text || '';
        node.hidden = !text;
        node.classList.toggle('is-bad', !!bad);
    }

    function formatSize(bytes) {
        if (!bytes) return '';
        return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB'
            : Math.max(1, Math.round(bytes / 1024)) + ' KB';
    }

    /** What the panel shows: repo jars first (the ones a launch always has), then this browser's. */
    async function rows() {
        const out = [];
        const repo = deps().repoRows ? await deps().repoRows() : { rows: [], note: null };
        repo.rows.forEach(row => out.push({
            name: row.name,
            source: 'repo',
            size: row.size,
            mods: [],
            mixin: !!row.mixin,
            note: row.forge ? row.note : (row.note || 'not a Forge 1.12.2 mod')
        }));
        let stored = [];
        try {
            if (typeof ForgeJarStore !== 'undefined' && ForgeJarStore) stored = await ForgeJarStore.all();
        } catch (e) {
            setNote('The jars added in this browser could not be read: '
                + (e && e.message ? e.message : e), true);
        }
        stored.forEach(row => {
            if (out.some(r => r.name === row.name)) return;   /* the repo copy is the one launched */
            out.push({
                name: row.name,
                source: 'user',
                size: row.size,
                mods: row.mods || [],
                mixin: (row.mods || []).some(m => m && m.mixin),
                note: row.note || null
            });
        });
        return { rows: out, repoNote: repo.note };
    }

    async function refresh() {
        const list = el('instance-jar-list');
        if (!list) return;
        const data = await rows();
        const count = el('instance-mods-count');
        if (count) count.textContent = String(data.rows.length);
        list.textContent = '';
        data.rows.forEach(row => {
            const item = document.createElement('li');
            item.className = 'instance-jar is-' + row.source;
            const name = document.createElement('span');
            name.className = 'instance-jar-name';
            name.textContent = row.name;
            name.title = row.name;
            const meta = document.createElement('span');
            meta.className = 'instance-jar-meta';
            const mods = (row.mods || []).map(m => m && (m.version ? m.name + ' ' + m.version : m.name)).filter(Boolean);
            const bits = [];
            if (mods.length) bits.push(mods.join(', '));
            else if (row.note) bits.push(row.note);
            else if (row.source === 'repo') bits.push('in the repository');
            /* A Mixin mod rewrites the game's classes at load time. This port runs
             * the Forge events a jar asks for; it does not weave bytecode, and a row
             * that said nothing would read as "this mod is broken". */
            if (row.mixin) bits.push('Mixin mod - event code runs, bytecode injection does not');
            if (row.size) bits.push(formatSize(row.size));
            meta.textContent = bits.join(' · ');
            item.appendChild(name);
            item.appendChild(meta);
            if (row.source === 'user') {
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'instance-jar-remove';
                remove.textContent = 'Remove';
                remove.title = 'Remove ' + row.name + ' from this browser';
                remove.addEventListener('click', () => ForgeJsJars.remove(row.name));
                item.appendChild(remove);
            }
            list.appendChild(item);
        });
        if (data.repoNote) setNote(data.repoNote, false);
    }

    async function addFiles(files) {
        const list = [...(files || [])];
        if (!list.length) return [];
        if (typeof ForgeJarStore === 'undefined' || !ForgeJarStore) {
            setNote('The jar store did not load, so jars cannot be added here.', true);
            return [];
        }
        const added = [];
        for (const file of list) {
            if (!/\.jar$/i.test(file.name || '')) {
                setNote(file.name + ' is not a jar, so it was not added.', true);
                continue;
            }
            try {
                const bytes = new Uint8Array(await file.arrayBuffer());
                let read = { mods: [], note: null };
                if (typeof ForgeJarMeta !== 'undefined') {
                    try { read = await ForgeJarMeta.readBytes(bytes, file.name); }
                    catch (e) { read = { mods: [], note: 'could not be read: ' + (e && e.message ? e.message : e) }; }
                }
                const mods = (read.mods || []).map(m => ({ id: m.id, name: m.name, version: m.version }));
                await ForgeJarStore.put(file.name, bytes, { mods: mods, note: read.note || null });
                added.push({ name: file.name, mods: mods, note: read.note || null });
            } catch (e) {
                setNote(file.name + ' could not be stored: ' + (e && e.message ? e.message : e), true);
            }
        }
        await refresh();
        if (!added.length) return [];
        const named = added.map(j => j.name + (j.mods.length
            ? ' (' + j.mods.map(m => m.name).join(', ') + ')'
            : ' (no mcmod.info)'));
        setNote(added.length + ' jar' + (added.length === 1 ? '' : 's') + ' added: ' + named.join('; ')
            + '. Launch the ForgeJS instance to load ' + (added.length === 1 ? 'it' : 'them') + '.', false);
        return added;
    }

    async function remove(name) {
        try {
            if (typeof ForgeJarStore !== 'undefined' && ForgeJarStore) await ForgeJarStore.remove(name);
            setNote(name + ' removed from this browser.', false);
        } catch (e) {
            setNote('Could not remove ' + name + ': ' + (e && e.message ? e.message : e), true);
        }
        await refresh();
    }

    function pick() {
        const input = el('instance-jar-input');
        if (input) input.click();
    }

    function picked(input) {
        const files = input && input.files ? [...input.files] : [];
        if (input) input.value = '';        /* so picking the same file again still fires */
        return addFiles(files);
    }

    /** Show the panel for an instance that can take jars, hide it for one that cannot. */
    function show(on) {
        const panel = el('instance-mods');
        if (!panel) return Promise.resolve();
        panel.hidden = !on;
        return on ? refresh() : Promise.resolve();
    }

    root.ForgeJsJars = { refresh, addFiles, remove, pick, picked, show, rows };
})(typeof window !== 'undefined' ? window : globalThis);


