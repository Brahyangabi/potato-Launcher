/* ============================================================
   GAME-SETTINGS.JS — the client's own options, edited from here
   ------------------------------------------------------------
   Read out of the shipped bundles and the storage a real client leaves behind,
   not guessed:

     - Each build keeps its options in localStorage under "<namespace>.g", and
       the value is base64(gzip(options.txt)) — a text file of `key:value` lines,
       the same one Minecraft writes to disk. `resourcePacks:["a","b"]` in that
       file is how packs.js already writes which packs are on, so the blob and
       how to edit it are both settled.
     - The namespace is not the version number and not guessable: it comes from
       launcher-profile's table, and EaglerPacks.nsFor() is the resolver that
       already deals with the fallbacks.
     - The client reads this file when it boots and writes it back when its
       options screen closes. So a write here is read on the *next* launch, and
       a client that is already running will overwrite it on exit. This module
       says that rather than pretending otherwise.

   What is edited is the file the client wrote, line by line: unknown lines,
   their order and their absence are preserved, because a settings file that
   has been rebuilt from a template is a settings file that lost something (a
   key this module does not know, a `version:` line, a per-build extra).

   FOV is the client's own slider value (0..1), gamma is brightness (0..1),
   ao is smooth lighting — the keys are Minecraft's, so what the in-game options
   screen shows is what these fields show.
   ============================================================ */

const GameSettings = (function () {
  'use strict';

  const $ = id => document.getElementById(id);

  /* Which namespace a build writes to. packs.js has the resolver, with the
     fallbacks for a build nobody wrote a literal for; this module does not
     keep a second copy of that table. */
  function namespaceFor(versionId) {
    try {
      if (typeof EaglerPacks !== 'undefined' && EaglerPacks.nsFor) return EaglerPacks.nsFor(versionId);
    } catch (e) { /* fall through */ }
    return '_eaglercraftX';
  }

  /* Every build that has already saved options on this origin, in the order
     they were last seen — that is "all clients" for the Apply button. */
  function savedNamespaces() {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const ns = /^(_[A-Za-z0-9_.\-]+)\.g$/.exec(localStorage.key(i) || '');
        if (ns && out.indexOf(ns[1]) < 0) out.push(ns[1]);
      }
    } catch (e) { /* storage blocked: nothing saved, nothing to list */ }
    return out;
  }

  /* ---------- the fields ----------
     key is the line in options.txt. kind decides the control and the validation;
     `minecraft` is the name the client's own options screen uses, because that
     is what the user is comparing against. */
  const FIELDS = [
    { key: 'fov', label: 'Field of view', kind: 'range', min: 0, max: 1, step: 0.01, fallback: 0.5,
      help: "The client's own FOV slider, 0 to 1 — 0 is the narrowest, 1 the widest." },
    { key: 'gamma', label: 'Brightness', kind: 'range', min: 0, max: 1, step: 0.01, fallback: 0.5,
      help: 'Gamma. 0.5 is the default; higher is brighter in the dark.' },
    { key: 'ao', label: 'Smooth lighting', kind: 'toggle', fallback: 'true', help: 'Ambient occlusion: the soft shading where blocks meet.' },
    { key: 'renderDistance', label: 'Render distance', kind: 'range', min: 2, max: 16, step: 1, fallback: 8, help: 'Chunks.' },
    { key: 'guiScale', label: 'GUI scale', kind: 'range', min: 0, max: 3, step: 1, fallback: 0, help: '0 is automatic.' },
    { key: 'particles', label: 'Particles', kind: 'choice', fallback: 0, options: [[0, 'All'], [1, 'Decreased'], [2, 'Minimal']] },
    { key: 'fancyGraphics', label: 'Fancy graphics', kind: 'toggle', fallback: 'false' },
    { key: 'mipmapLevels', label: 'Mipmap levels', kind: 'range', min: 0, max: 4, step: 1, fallback: 4 },
    { key: 'maxFps', label: 'Max framerate', kind: 'choice', fallback: 120,
      options: [[30, '30'], [60, '60'], [120, '120'], [144, '144'], [240, '240'], [0, 'Unlimited']] },
    { key: 'viewBobbing', label: 'View bobbing', kind: 'toggle', fallback: 'true' },
    { key: 'clouds', label: 'Clouds', kind: 'toggle', fallback: 'true' },
    { key: 'mouseSensitivity', label: 'Sensitivity', kind: 'range', min: 0, max: 1, step: 0.01, fallback: 0.5 },
    { key: 'saturation', label: 'Saturation', kind: 'range', min: 0, max: 1, step: 0.01, fallback: 1 },
    { key: 'chatOpacity', label: 'Chat opacity', kind: 'range', min: 0, max: 1, step: 0.01, fallback: 1 }
  ];

  const FIELD_BY_KEY = FIELDS.reduce((map, field) => { map[field.key] = field; return map; }, {});

  /* ---------- options.txt, as lines ----------
     A settings file is order, unknown keys and all. Editing it means replacing
     the line for a key that exists and appending one for a key that does not —
     never re-serialising the whole thing from an object. */
  function parse(text) {
    const lines = String(text == null ? '' : text).split('\n');
    return {
      lines,
      get(key) {
        const prefix = key + ':';
        for (const line of lines) if (line.startsWith(prefix)) return line.slice(prefix.length);
        return null;
      },
      has(key) { return this.get(key) !== null; },
      set(key, value) {
        const prefix = key + ':';
        const written = formatFieldValue(key, value);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].startsWith(prefix)) { lines[i] = prefix + written; return this; }
        }
        /* a file that ends without a newline gets one; an empty file gets one line */
        if (lines.length && lines[lines.length - 1] === '') lines.splice(lines.length - 1, 0, prefix + written);
        else lines.push(prefix + written);
        return this;
      },
      toString() { return lines.join('\n'); }
    };
  }

  /* A value written into options.txt is the value the client would have written:
     booleans as true/false, numbers with their own precision, nothing else. */
  function formatFieldValue(key, value) {
    const field = FIELD_BY_KEY[key];
    const text = String(value == null ? '' : value).trim();
    if (!field) return text;
    if (field.kind === 'toggle') return /^(true|1|yes|on)$/i.test(text) ? 'true' : 'false';
    const number = Number(text);
    if (!isFinite(number)) throw new Error(field.label + ' is not a number: "' + text + '"');
    if (field.min !== undefined && number < field.min) return String(field.min);
    if (field.max !== undefined && number > field.max) return String(field.max);
    return String(number);
  }

  /* ---------- the blob ---------- */

  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToBytes(text) {
    const binary = atob(String(text));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function gunzip(bytes) {
    if (typeof DecompressionStream !== 'function') throw new Error('this browser cannot decompress gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function gzip(bytes) {
    if (typeof CompressionStream !== 'function') throw new Error('this browser cannot compress gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function inflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /* ---------- what is in that blob ----------
     Not every build writes the same container. The ones this launcher was built against write
     base64(gzip(options.txt)) — that is what packs.js reads and writes — but a browser with several
     clients in it has blobs that are not: a 1.12 line fork and the 1.21 build were both reported as
     "the saved options could not be read", which is the honest answer and a useless one. So the
     container is sniffed instead of assumed, and the format is remembered: a client whose options
     are plain text gets plain text back, because writing gzip into a client that does not inflate
     would hand it a settings file it cannot read.
     ------------------------------------------------------------------ */

  const looksLikeOptions = text => /(^|\n)[A-Za-z][\w.\-]*:/.test(String(text));

  function asText(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) { return null; }
  }

  /** @returns {Promise<{text: string, format: 'gzip'|'deflate'|'text'}>} */
  async function decodeOptions(raw) {
    const value = String(raw == null ? '' : raw);

    /* a value that is a settings file already (some builds store the text itself) */
    if (/\n/.test(value) && looksLikeOptions(value)) return { text: value, format: 'text' };

    let bytes;
    try { bytes = base64ToBytes(value); } catch (e) {
      throw new Error('not base64 and not a settings file (' + value.slice(0, 24) + '…)');
    }

    if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      try { return { text: asText(await gunzip(bytes)) || '', format: 'gzip' }; } catch (e) {
        throw new Error('gzip that will not inflate (' + (e && e.message ? e.message : e) + ')');
      }
    }

    const plain = asText(bytes);
    if (plain !== null && looksLikeOptions(plain)) return { text: plain, format: 'text' };

    /* raw deflate has no magic number, so it is tried, not detected */
    if (typeof DecompressionStream === 'function') {
      try {
        const inflated = asText(await inflateRaw(bytes));
        if (inflated !== null && looksLikeOptions(inflated)) return { text: inflated, format: 'deflate' };
      } catch (e) { /* not raw deflate either */ }
    }

    const head = Array.from(bytes.slice(0, 8)).map(b => b.toString(16).padStart(2, '0')).join(' ');
    throw new Error('not gzip, not deflate and not text — ' + bytes.length + ' bytes starting ' + head);
  }

  async function encodeOptions(text, format) {
    const bytes = new TextEncoder().encode(text);
    if (format === 'text') return bytesToBase64(bytes);
    if (format === 'deflate') {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return bytesToBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
    }
    return bytesToBase64(await gzip(bytes));
  }

  /* One client's saved options. `text` is the options.txt it wrote; `present`
     is false when the client has never run on this origin, which is not an
     error — it is why the tab says "not saved yet" instead of inventing values. */
  async function readNamespace(ns) {
    const key = ns + '.g';
    let raw = null;
    try { raw = localStorage.getItem(key); } catch (e) { raw = null; }
    if (!raw) return { ns, key, present: false, format: 'gzip', text: '', options: parse('') };
    try {
      const decoded = await decodeOptions(raw);
      return { ns, key, present: true, format: decoded.format, text: decoded.text, options: parse(decoded.text) };
    } catch (e) {
      return {
        ns, key, present: false, format: 'gzip', text: '', options: parse(''),
        error: 'the saved options could not be read (' + (e && e.message ? e.message : e) + ')'
      };
    }
  }

  async function writeNamespace(ns, options, format) {
    const text = options.toString();
    localStorage.setItem(ns + '.g', await encodeOptions(text, format || 'gzip'));
    return text;
  }

  /* ---------- what the tab calls ---------- */

  /** The clients this launcher can edit: the selected build first, then every build with saved options. */
  async function read(versionId) {
    const first = namespaceFor(versionId);
    const all = [first].concat(savedNamespaces().filter(ns => ns !== first));
    const clients = [];
    for (const ns of all) clients.push(await readNamespace(ns));
    return { selected: first, clients };
  }

  /**
   * Apply `patch` ({key: value}) to one client's options, or to every client
   * that has saved options. A client whose options cannot be read is skipped
   * with a reason rather than overwritten: its file is the only copy of
   * whatever went wrong with it.
   */
  async function apply(patch, opts) {
    const options = opts || {};
    const target = options.versionId;
    const every = options.all === true;
    const namespaces = every ? savedNamespaces() : [namespaceFor(target)];
    const written = [];
    const skipped = [];

    for (const ns of namespaces) {
      const client = await readNamespace(ns);
      if (client.error) {
        /* the only copy of whatever went wrong with it is that blob. Reading past it would mean
           replacing a client's settings with a file this module made up. */
        skipped.push({ ns, reason: client.error });
        continue;
      }
      if (!client.present && every) { skipped.push({ ns, reason: 'no saved options' }); continue; }
      /* a client that has never run is allowed when it is the one asked for: writing the file with
         just these keys is what the client reads, and it fills the rest from its defaults */
      const patched = client.options;
      let changed = 0;
      for (const key of Object.keys(patch)) {
        const before = patched.get(key);
        patched.set(key, patch[key]);
        if (patched.get(key) !== before) changed++;
      }
      if (!changed && client.present) { skipped.push({ ns, reason: 'already set' }); continue; }
      try {
        /* written back in the container it was read from: a client that stores plain text does not
           inflate gzip, and would find itself without any options at all */
        await writeNamespace(ns, patched, client.format);
        written.push({ ns, changed, format: client.format });
      } catch (e) {
        skipped.push({ ns, reason: 'could not save (' + (e && e.message ? e.message : e) + ')' });
      }
    }
    return { written, skipped };
  }

  /* ---------- the panel ----------
     Small on purpose: one row per field, the value the client itself saved, and
     one button that writes the whole set. The rows say "not saved" for a client
     that never wrote options, because a slider sitting at a default it guessed
     is a lie about that client. */
  function mount() {
    const host = $('ingame-fields');
    if (!host) return Promise.resolve(null);
    const versionId = (typeof _selectedVersion === 'string' && _selectedVersion) ? _selectedVersion : '';
    return read(versionId).then(state => {
      const client = state.clients[0];
      host.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'gs-head';
      head.textContent = client.present
        ? client.ns + ' — ' + state.clients.filter(c => c.present).length + ' client(s) with saved options' +
          (client.format && client.format !== 'gzip' ? ', this one stores ' + client.format : '')
        : client.ns + ' — not saved yet; the values below are this launcher’s defaults';
      host.appendChild(head);

      FIELDS.forEach(field => {
        const row = document.createElement('label');
        row.className = 'gs-row';
        const title = document.createElement('span');
        title.className = 'gs-label';
        title.textContent = field.label;
        const saved = client.options.get(field.key);
        /* a client that never wrote this key still gets a control, starting where the client itself
           would: a slider at one end of its range is a claim about that client too */
        const value = saved !== null ? saved : (field.fallback !== undefined ? String(field.fallback) : '');
        let input;
        if (field.kind === 'toggle') {
          input = document.createElement('input');
          input.type = 'checkbox';
          input.checked = /^(true|1)$/i.test(value);
        } else if (field.kind === 'choice') {
          /* the settings page's own dropdown, so it is a launcher control and not the browser's */
          input = document.createElement('select');
          input.className = 'gs-input gs-select set-select';
          field.options.forEach(([number, text]) => {
            const option = document.createElement('option');
            option.value = String(number);
            option.textContent = text;
            if (value !== '' && Number(value) === number) option.selected = true;
            input.appendChild(option);
          });
        } else {
          input = document.createElement('input');
          input.type = 'range';
          input.min = field.min;
          input.max = field.max;
          input.step = field.step;
          if (value !== '') input.value = value;
        }
        input.dataset.key = field.key;
        if (!input.className) input.className = 'gs-input';
        const note = document.createElement('span');
        note.className = 'gs-state' + (saved === null ? ' is-absent' : '');
        note.textContent = saved === null ? 'not saved' : saved;

        /* a slider that fills to its own value in the theme's colour, and a number beside it that
           turns when the value stops being the one the client saved */
        const paint = () => {
          const now = input.type === 'checkbox' ? String(input.checked)
            : String(input.value);
          if (field.kind === 'range') {
            const min = Number(field.min);
            const max = Number(field.max);
            const at = Number(input.value);
            const pct = max > min ? ((at - min) / (max - min)) * 100 : 0;
            input.style.setProperty('--gs-fill', Math.max(0, Math.min(100, pct)).toFixed(2) + '%');
          }
          if (saved !== null) {
            note.textContent = now;
            note.classList.toggle('is-dirty', now !== saved);
          } else {
            note.textContent = 'not saved';
          }
        };
        paint();
        input.addEventListener('input', paint);
        input.addEventListener('change', paint);
        row.appendChild(title);
        row.appendChild(input);
        row.appendChild(note);
        if (field.help) row.title = field.help;
        host.appendChild(row);
      });
      return state;
    });
  }

  function collect() {
    const patch = {};
    document.querySelectorAll('#ingame-fields .gs-input').forEach(input => {
      patch[input.dataset.key] = input.type === 'checkbox' ? String(input.checked) : input.value;
    });
    return patch;
  }

  return {
    FIELDS, FIELD_BY_KEY,
    parse, formatFieldValue,
    namespaceFor, savedNamespaces, readNamespace, writeNamespace,
    read, apply, mount, collect,
    decodeOptions, encodeOptions,
    // internals kept for tests
    _gzip: gzip, _gunzip: gunzip, _bytesToBase64: bytesToBase64, _base64ToBytes: base64ToBytes
  };
})();

try { window.GameSettings = GameSettings; } catch (e) {}
try { if (typeof module !== 'undefined' && module.exports) module.exports = GameSettings; } catch (e) {}
