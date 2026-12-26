/* The jars the user adds from the launcher itself.
 *
 * A jar is bytes, and the launcher is a web page: there is no folder to copy into.
 * IndexedDB is the one store here that can hold megabytes without the 5 MB string
 * cap localStorage has, and it keeps the bytes, not a path — a launch inlines them
 * into the patched page, so the client never needs a second request.
 *
 * The API is deliberately small and promise-based, and the same file loads in the
 * page (as `ForgeJarStore`) and in Node (as a module) so the store is testable.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.ForgeJarStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    var DB_NAME = 'potato-forgejs';
    var DB_VERSION = 1;
    var STORE = 'jars';

    var factory = null;          /* the IndexedDB implementation in use */
    var dbPromise = null;

    function indexedDb() {
        if (factory) return factory;
        var candidate = typeof indexedDB !== 'undefined' ? indexedDB
            : (typeof globalThis !== 'undefined' ? globalThis.indexedDB : null);
        if (!candidate) throw new Error('this browser has no IndexedDB, so jars cannot be kept');
        factory = candidate;
        return factory;
    }

    /** Point the store at another IndexedDB (a test's fake, or an older one). */
    function useIndexedDB(impl) {
        factory = impl || null;
        dbPromise = null;
    }

    function open() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise(function (resolve, reject) {
            var request;
            try {
                request = indexedDb().open(DB_NAME, DB_VERSION);
            } catch (error) {
                reject(error);
                return;
            }
            request.onupgradeneeded = function () {
                var db = request.result;
                if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'name' });
            };
            request.onsuccess = function () { resolve(request.result); };
            request.onerror = function () { reject(request.error || new Error('the jar store did not open')); };
            request.onblocked = function () { reject(new Error('another tab is holding the jar store open')); };
        });
        return dbPromise;
    }

    function run(mode, act) {
        return open().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE, mode);
                var store = tx.objectStore(STORE);
                var request = act(store);
                var result;
                if (request) request.onsuccess = function () { result = request.result; };
                tx.oncomplete = function () { resolve(result); };
                tx.onerror = function () { reject(tx.error || new Error('the jar store refused the change')); };
                tx.onabort = function () { reject(tx.error || new Error('the jar store aborted the change')); };
            });
        });
    }

    /**
     * One record per jar, keyed by file name: adding the same jar twice replaces it.
     *
     * `info` is what the reader found inside it (`mods`, `note`, `mainClass`), kept
     * beside the bytes so the panel can name a jar without inflating it again.
     */
    function put(name, bytes, info) {
        var typed = bytes instanceof Uint8Array ? bytes
            : bytes instanceof ArrayBuffer ? new Uint8Array(bytes)
                : new Uint8Array(bytes && bytes.buffer ? bytes.buffer : []);
        if (!typed.length) return Promise.reject(new Error('that jar is empty'));
        /* a copy, because IndexedDB keeps what it is given and a view can be reused */
        var copy = typed.slice();
        const extra = info || {};
        return run('readwrite', function (store) {
            return store.put({
                name: String(name),
                size: copy.length,
                addedAt: Date.now(),
                bytes: copy.buffer,
                mods: Array.isArray(extra.mods) ? extra.mods : [],
                note: extra.note || null
            });
        }).then(function () { return { name: String(name), size: copy.length }; });
    }

    function all() {
        return run('readonly', function (store) { return store.getAll(); }).then(function (rows) {
            return (rows || []).map(function (row) {
                return {
                    name: row.name,
                    size: row.size || (row.bytes && row.bytes.byteLength) || 0,
                    addedAt: row.addedAt || 0,
                    mods: Array.isArray(row.mods) ? row.mods : [],
                    note: row.note || null,
                    bytes: row.bytes
                };
            }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
        });
    }

    function get(name) {
        return run('readonly', function (store) { return store.get(String(name)); }).then(function (row) {
            return row ? {
                name: row.name, size: row.size || 0, addedAt: row.addedAt || 0,
                mods: Array.isArray(row.mods) ? row.mods : [], note: row.note || null, bytes: row.bytes
            } : null;
        });
    }

    /* A jar too large to inline into the patched page is staged instead: stored in
     * Cache Storage under its SHA-256 digest, and read by the game window from
     * there. Cache Storage is per origin, so any document of this site can read it
     * with no network request, and the page does not carry megabytes of base64.
     * The name is the digest, so the same bytes are stored once and a renamed file
     * changes nothing. The game page reads the same cache name (forge.js
     * STAGED_JAR_CACHE): change both together. */
    var STAGE_CACHE = 'launcher-jars';
    var STAGE_DIR = 'forgejs-jars/';

    function cacheStore() {
        if (typeof caches === 'undefined' || !caches) return null;
        return caches;
    }

    function hexOf(buffer) {
        var view = new Uint8Array(buffer), out = '';
        for (var i = 0; i < view.length; i++) out += (view[i] < 16 ? '0' : '') + view[i].toString(16);
        return out;
    }

    /** Stage bytes; resolves to the absolute URL the game window fetches them from. */
    function stage(bytes, baseHref) {
        var store = cacheStore();
        if (!store) return Promise.reject(new Error('this page cannot keep a jar this large (it needs a secure page: https or localhost)'));
        var view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        return crypto.subtle.digest('SHA-256', view).then(function (digest) {
            var url = new URL(STAGE_DIR + hexOf(digest) + '.jar', baseHref).href;
            return store.open(STAGE_CACHE).then(function (cache) {
                return cache.match(url).then(function (hit) {
                    if (hit) return url;
                    var reply = new Response(new Blob([view]), { headers: { 'Content-Type': 'application/java-archive' } });
                    return cache.put(url, reply).then(function () { return url; });
                });
            });
        });
    }

    /** Drop every staged jar not in `keep` (the URLs this launch staged). A jar that
     * left the store is no longer offered, so its copy is only space. */
    function pruneStaged(keep) {
        var store = cacheStore();
        if (!store) return Promise.resolve(0);
        var kept = {};
        (keep || []).forEach(function (url) { kept[url] = true; });
        return store.open(STAGE_CACHE).then(function (cache) {
            return cache.keys().then(function (requests) {
                var gone = requests.filter(function (request) { return !kept[request.url]; });
                return Promise.all(gone.map(function (request) { return cache.delete(request); }))
                    .then(function (flags) { return flags.filter(Boolean).length; });
            });
        });
    }

    function remove(name) {
        return run('readwrite', function (store) { return store.delete(String(name)); }).then(function () { return true; });
    }

    function clear() {
        return run('readwrite', function (store) { return store.clear(); }).then(function () { return true; });
    }

    return {
        DB_NAME: DB_NAME,
        STORE: STORE,
        open: open,
        put: put,
        all: all,
        get: get,
        remove: remove,
        clear: clear,
        stage: stage,
        pruneStaged: pruneStaged,
        useIndexedDB: useIndexedDB,
        /* the page passes its own bytes around as base64 data URLs: that is what
         * survives being carried into a blob page, where a relative URL cannot */
        toBase64: function (bytes) {
            var view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
            var out = '';
            var chunk = 0x8000;
            for (var i = 0; i < view.length; i += chunk) {
                out += String.fromCharCode.apply(null, view.subarray(i, i + chunk));
            }
            return btoa(out);
        }
    };
});
