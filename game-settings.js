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
    { key: 'fov', label: 'Field of view', kind: 'range', min: 0, max: 1, step: 0.01,
      help: "The client's own FOV slider, 0 to 1 — 0 is the narrowest, 1 the widest." },
    { key: 'gamma', label: 'Brightness', kind: 'range', min: 0, max: 1, step: 0.01,
      help: 'Gamma. 0.5 is the default; higher is brighter in the dark.' },
    { key: 'ao', label: 'Smooth lighting', kind: 'toggle', help: 'Ambient occlusion: the soft shading where blocks meet.' },
    { key: 'renderDistance', label: 'Render distance', kind: 'range', min: 2, max: 16, step: 1, help: 'Chunks.' },
    { key: 'guiScale', label: 'GUI scale', kind: 'range', min: 0, max: 3, step: 1, help: '0 is automatic.' },
    { key: 'particles', label: 'Particles', kind: 'choice', options: [[0, 'All'], [1, 'Decreased'], [2, 'Minimal']] },
    { key: 'fancyGraphics', label: 'Fancy graphics', kind: 'toggle' },
    { key: 'mipmapLevels', label: 'Mipmap levels', kind: 'range', min: 0, max: 4, step: 1 },
    { key: 'maxFps', label: 'Max framerate', kind: 'choice',
      options: [[30, '30'], [60, '60'], [120, '120'], [144, '144'], [240, '240'], [0, 'Unlimited']] },
    { key: 'viewBobbing', label: 'View bobbing', kind: 'toggle' },
    { key: 'clouds', label: 'Clouds', kind: 'toggle' },
    { key: 'mouseSensitivity', label: 'Sensitivity', kind: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'saturation', label: 'Saturation', kind: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'chatOpacity', label: 'Chat opacity', kind: 'range', min: 0, max: 1, step: 0.01 }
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

  /* One client's saved options. `text` is the options.txt it wrote; `present`
     is false when the client has never run on this origin, which is not an
     error — it is why the tab says "not saved yet" instead of inventing values. */
  async function readNamespace(ns) {
    const key = ns + '.g';
    let raw = null;
    try { raw = localStorage.getItem(key); } catch (e) { raw = null; }
    if (!raw) return { ns, key, present: false, text: '', options: parse('') };
    try {
      const text = new TextDecoder().decode(await gunzip(base64ToBytes(raw)));
      return { ns, key, present: true, text, options: parse(text) };
    } catch (e) {
      return { ns, key, present: false, error: 'the saved options could not be read (' + (e && e.message ? e.message : e) + ')', text: '', options: parse('') };
    }
  }

  async function writeNamespace(ns, options) {
    const text = options.toString();
    const raw = bytesToBase64(await gzip(new TextEncoder().encode(text)));
    localStorage.setItem(ns + '.g', raw);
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
        await writeNamespace(ns, patched);
        written.push({ ns, changed });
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
        ? client.ns + ' — ' + state.clients.filter(c => c.present).length + ' client(s) with saved options'
        : client.ns + ' — not saved yet; the values below are this launcher’s defaults';
      host.appendChild(head);

      FIELDS.forEach(field => {
        const row = document.createElement('label');
        row.className = 'gs-row';
        const title = document.createElement('span');
        title.className = 'gs-label';
        title.textContent = field.label;
        const saved = client.options.get(field.key);
        const value = saved === null ? '' : saved;
        let input;
        if (field.kind === 'toggle') {
          input = document.createElement('input');
          input.type = 'checkbox';
          input.checked = /^(true|1)$/i.test(value);
        } else if (field.kind === 'choice') {
          input = document.createElement('select');
          field.options.forEach(([number, text]) => {
            const option = document.createElement('option');
            option.value = String(number);
            option.textContent = text;
            if (saved !== null && Number(saved) === number) option.selected = true;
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
        input.className = 'gs-input';
        const note = document.createElement('span');
        note.className = 'gs-state' + (saved === null ? ' is-absent' : '');
        note.textContent = saved === null ? 'not saved' : saved;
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
    // internals kept for tests
    _gzip: gzip, _gunzip: gunzip, _bytesToBase64: bytesToBase64, _base64ToBytes: base64ToBytes
  };
})();

try { window.GameSettings = GameSettings; } catch (e) {}
try { if (typeof module !== 'undefined' && module.exports) module.exports = GameSettings; } catch (e) {}
