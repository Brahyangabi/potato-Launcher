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
      /* the keys the file actually has, in the order it has them */
      keys() {
        const out = [];
        for (const line of lines) {
          const at = line.indexOf(':');
          if (at > 0 && /^[A-Za-z][\w.\-]*$/.test(line.slice(0, at))) out.push(line.slice(0, at));
        }
        return out;
      },
      set(key, value) {
        const prefix = key + ':';
        let written = formatFieldValue(key, value);
        /* 0.0 and 0 are the same number: keep the spelling the client used rather than rewriting a
           line that did not actually change, so an untouched file stays byte-for-byte untouched */
        const before = this.get(key);
        if (before !== null && written !== before && before !== '' && written !== '' &&
            Number(before) === Number(written) && isFinite(Number(before))) written = before;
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
  /* keys that are not in FIELDS: everything else the client saved, and its keybinds. The kind is
     inferred from what the client itself wrote, so a value is checked as the type that client
     already uses instead of being silently coerced into something it will not parse. */
  const DYNAMIC_KINDS = Object.create(null);

  function formatFieldValue(key, value) {
    const field = FIELD_BY_KEY[key];
    const text = String(value == null ? '' : value).trim();
    if (!field) {
      /* the shape is taken from the value being written, not from whatever client was read last:
         a bind is a keycode in one client and a name in another, and the value says which it is.
         Whether the *target* client can read that convention is apply()'s business, where the file
         it is about to write into is in hand. */
      const kind = /^key_/.test(key)
        ? (isNamedKey(text) ? 'key-name' : 'key')
        : (DYNAMIC_KINDS[key] || inferKind(text, false));
      if (/[\r\n]/.test(text)) throw new Error(key + ' cannot contain a line break');
      if (kind === 'bool') return /^(true|1|yes|on)$/i.test(text) ? 'true' : 'false';
      if (kind === 'key-name') {
        /* whatever convention this client reads, it will not read something with a space in it */
        if (!isNamedKey(text)) {
          throw new Error(key + ' is a key name such as key.keyboard.space: "' + text + '"');
        }
        return text;
      }
      if (kind === 'int' || kind === 'key') {
        const whole = Number(text);
        if (!isFinite(whole) || Math.round(whole) !== whole) {
          /* for a bind, "is a whole number" was the message that started all this: what it should
             have said is both of the things a bind can legitimately be */
          throw new Error(key + (kind === 'key'
            ? ' is a key name such as key.keyboard.space, or a whole keycode: '
            : ' is a whole number: ') + '"' + text + '"');
        }
        return String(Math.round(whole));
      }
      if (kind === 'float') {
        const number = Number(text);
        if (!isFinite(number)) throw new Error(key + ' is not a number: "' + text + '"');
        return String(number);
      }
      return text;
    }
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

    /* a value that is a settings file already (some builds store the text itself). This is its own
       format and not "text": written back as base64 it would be a settings file the client cannot
       read, so the writer has to know which of the two it is. */
    if (/\n/.test(value) && looksLikeOptions(value)) return { text: value, format: 'raw-text' };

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
    if (plain !== null && looksLikeOptions(plain)) return { text: plain, format: 'base64-text' };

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
    if (format === 'raw-text') return text;
    if (format === 'text' || format === 'base64-text') return bytesToBase64(bytes);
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
      const refused = [];
      for (const key of Object.keys(patch)) {
        const value = patch[key];
        const before = patched.get(key);
        /* A keybind is a number in one client and a name in another (`-100` against
           `key.mouse.left`). Writing one convention into a client that reads the other is a bind
           that client cannot parse, so it is refused for that client and said out loud — while
           every other value in the same Apply still lands. */
        if (before !== null && /^key_/.test(key) && isNamedKey(before) !== isNamedKey(value)) {
          refused.push({
            key,
            reason: isNamedKey(before)
              ? 'this client stores key names, not keycodes'
              : 'this client stores keycodes, not key names'
          });
          continue;
        }
        try {
          patched.set(key, value);
          if (patched.get(key) !== before) changed++;
        } catch (e) {
          /* one value the client cannot take is one value, not the whole Apply */
          refused.push({ key, reason: e && e.message ? e.message : String(e) });
        }
      }
      if (!changed && refused.length) {
        skipped.push({ ns, reason: refused.map(r => r.key + ': ' + r.reason).join('; '), refused });
        continue;
      }
      if (!changed && client.present) {
        /* nothing changed, so nothing is written — but a note from an earlier write that the client
           has since saved over is still worth keeping: it is the change that has to survive */
        const note = pending()[ns];
        if (note && note.patch) remember(ns, note.patch, client.text);
        skipped.push({ ns, reason: 'already set' });
        continue;
      }
      try {
        /* written back in the container it was read from: a client that stores plain text does not
           inflate gzip, and would find itself without any options at all */
        const text = await writeNamespace(ns, patched, client.format);
        /* and written down, so a client that is running right now and saves its own copy on the way
           out does not take this change with it */
        remember(ns, Object.assign({}, patch), text);
        written.push({ ns, changed, format: client.format, kept: true, refused });
      } catch (e) {
        skipped.push({ ns, reason: 'could not save (' + (e && e.message ? e.message : e) + ')' });
      }
    }
    return { written, skipped };
  }

  /* ---------- keybinds ----------
     Keybinds are not a separate file. Minecraft writes them into the same options.txt as
     `key_key.forward:17` lines, so the reader that edits gamma edits what jump is bound to — and
     the ids come out of the client's own file rather than a list here, so a fork with extra binds
     shows its extra binds and an unknown one is still editable.

     The numbers are LWJGL keycodes, not the browser's: this client's KeyboardConstants.java has
     KEY_A = 0x1E (30) and KEY_SPACE = 0x39 (57), while a browser keydown for A reports 65. Writing
     the browser's number would bind a key the game never sees, so the table below is the client's
     own register(KEY_*, GLFW_*, domCode, ...) mapping, and both the name shown and the number
     stored come from it.
     ------------------------------------------------------------------ */

  const DOM_KEY_TO_CLIENT = {
    8: 14, 9: 15, 13: 28, 16: 42, 17: 29, 18: 56, 19: 197, 20: 58, 27: 1, 32: 57, 33: 201,
    34: 209, 35: 207, 36: 199, 37: 203, 38: 200, 39: 205, 40: 208, 45: 210, 46: 211, 48: 11,
    49: 2, 50: 3, 51: 4, 52: 5, 53: 6, 54: 7, 55: 8, 56: 9, 57: 10, 65: 30, 66: 48, 67: 46,
    68: 32, 69: 18, 70: 33, 71: 34, 72: 35, 73: 23, 74: 36, 75: 37, 76: 38, 77: 50, 78: 49,
    79: 24, 80: 25, 81: 16, 82: 19, 83: 31, 84: 20, 85: 22, 86: 47, 87: 17, 88: 45, 89: 21,
    90: 44, 96: 82, 97: 79, 98: 80, 99: 81, 100: 75, 101: 76, 102: 77, 103: 71, 104: 72, 105: 73,
    106: 55, 107: 78, 109: 74, 110: 83, 111: 181, 112: 59, 113: 60, 114: 61, 115: 62, 116: 63,
    117: 64, 118: 65, 119: 66, 120: 67, 121: 68, 122: 87, 123: 88, 144: 69, 145: 70, 186: 39,
    187: 13, 188: 51, 189: 12, 190: 52, 191: 53, 192: 41, 219: 26, 220: 43, 221: 27, 222: 40
  };

  const CLIENT_KEY_NAMES = {
    1: "Escape", 2: "1", 3: "2", 4: "3", 5: "4", 6: "5", 7: "6", 8: "7", 9: "8", 10: "9",
    11: "0", 12: "Minus", 13: "Equals", 14: "Backspace", 15: "Tab", 16: "Q", 17: "W", 18: "E",
    19: "R", 20: "T", 21: "Y", 22: "U", 23: "I", 24: "O", 25: "P", 26: "L. Bracket",
    27: "R. Bracket", 28: "Enter", 29: "L. Control", 30: "A", 31: "S", 32: "D", 33: "F", 34: "G",
    35: "H", 36: "J", 37: "K", 38: "L", 39: "Semicolon", 40: "Quote", 41: "Backtick",
    42: "L. Shift", 43: "Backslash", 44: "Z", 45: "X", 46: "C", 47: "V", 48: "B", 49: "N",
    50: "M", 51: "Comma", 52: "Period", 53: "Slash", 54: "R. Shift", 55: "Multiply",
    56: "L. Alt", 57: "Space", 58: "Caps Lock", 59: "F1", 60: "F2", 61: "F3", 62: "F4", 63: "F5",
    64: "F6", 65: "F7", 66: "F8", 67: "F9", 68: "F10", 69: "Num Lock", 70: "Scroll Lock",
    71: "Keypad 7", 72: "Keypad 8", 73: "Keypad 9", 74: "Subtract", 75: "Keypad 4",
    76: "Keypad 5", 77: "Keypad 6", 78: "Add", 79: "Keypad 1", 80: "Keypad 2", 81: "Keypad 3",
    82: "Keypad 0", 83: "Decimal", 87: "F11", 88: "F12", 141: "Equals", 156: "Enter",
    157: "R. Control", 181: "Divide", 184: "R. Alt", 197: "Pause", 199: "Home", 200: "Up",
    201: "Page Up", 203: "Left", 205: "Right", 207: "End", 208: "Down", 209: "Page Down",
    210: "Insert", 211: "Delete"
  };

  /* Not every client stores a keybind as a number. The 26.2 line stores the name it uses in its own
     settings file — `key.mouse.left`, `key.keyboard.space` — which is the same convention modern
     Minecraft uses. Reading one of those as a number is what produced "key_key.attack is a whole
     number: "key.mouse.left"": the launcher refused to write a value that was perfectly valid for
     that client, and took the whole Apply down with it. */
  const isNamedKey = value => /^key\.[a-z0-9_.]+$/i.test(String(value == null ? '' : value).trim());

  const NAMED_KEY_WORDS = {
    'left.shift': 'Left shift', 'right.shift': 'Right shift',
    'left.control': 'Left ctrl', 'right.control': 'Right ctrl',
    'left.alt': 'Left alt', 'right.alt': 'Right alt',
    'left.super': 'Left super', 'right.super': 'Right super',
    'page.up': 'Page up', 'page.down': 'Page down', 'caps.lock': 'Caps lock',
    'num.lock': 'Num lock', 'scroll.lock': 'Scroll lock', 'print.screen': 'Print screen',
    'backspace': 'Backspace', 'enter': 'Enter', 'space': 'Space', 'escape': 'Escape',
    'tab': 'Tab', 'up': 'Up', 'down': 'Down', 'left': 'Left', 'right': 'Right',
    'insert': 'Insert', 'delete': 'Delete', 'home': 'Home', 'end': 'End', 'pause': 'Pause',
    'apostrophe': "'", 'grave': '`', 'minus': '-', 'equal': '=', 'comma': ',',
    'period': '.', 'slash': '/', 'backslash': '\\', 'semicolon': ';',
    'left.bracket': '[', 'right.bracket': ']'
  };

  function namedKeyLabel(value) {
    const text = String(value).trim();
    const mouse = /^key\.mouse\.(.+)$/i.exec(text);
    if (mouse) {
      const button = mouse[1].toLowerCase();
      return 'Mouse ' + (button === 'left' ? '1' : button === 'right' ? '2' : button === 'middle' ? '3' : button);
    }
    if (/^key\.keyboard\.(.+)$/i.test(text)) {
      const tail = /^key\.keyboard\.(.+)$/i.exec(text)[1].toLowerCase();
      if (NAMED_KEY_WORDS[tail]) return NAMED_KEY_WORDS[tail];
      if (/^f\d{1,2}$/.test(tail)) return tail.toUpperCase();
      if (/^keypad\.(\d)$/.test(tail)) return 'Num ' + /^keypad\.(\d)$/.exec(tail)[1];
      if (/^\d$/.test(tail)) return tail;
      return tail.charAt(0).toUpperCase() + tail.slice(1);
    }
    if (text === 'key.unknown' || text === '') return 'None';
    return text;
  }

  function keyLabel(code) {
    if (isNamedKey(code)) return namedKeyLabel(code);
    const number = Number(code);
    if (!isFinite(number)) return String(code);
    if (number === 0) return 'None';
    if (number < 0) return 'Mouse ' + Math.max(1, number + 101);
    if (CLIENT_KEY_NAMES[number] !== undefined) return CLIENT_KEY_NAMES[number];
    return 'Key ' + number;
  }

  /* a browser keyCode as the number this client stores; null when the client has no such key */
  function clientKeyFor(domCode) {
    const mapped = DOM_KEY_TO_CLIENT[domCode];
    if (mapped === undefined) return null;
    return mapped;
  }

  /* the same press, as the name a modern client stores: `event.code` is the physical key, which is
     what a keybind is — the letter under the finger, not the character it types */
  const CODE_NAMES = {
    Space: 'space', Enter: 'enter', NumpadEnter: 'keypad.enter', Escape: 'escape', Tab: 'tab',
    Backspace: 'backspace', Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end',
    PageUp: 'page.up', PageDown: 'page.down', ArrowUp: 'up', ArrowDown: 'down',
    ArrowLeft: 'left', ArrowRight: 'right', CapsLock: 'caps.lock', NumLock: 'num.lock',
    ScrollLock: 'scroll.lock', PrintScreen: 'print.screen', Pause: 'pause',
    ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control',
    ControlRight: 'right.control', AltLeft: 'left.alt', AltRight: 'right.alt',
    MetaLeft: 'left.super', MetaRight: 'right.super', ContextMenu: 'menu',
    Minus: 'minus', Equal: 'equal', BracketLeft: 'left.bracket', BracketRight: 'right.bracket',
    Backslash: 'backslash', Semicolon: 'semicolon', Quote: 'apostrophe', Comma: 'comma',
    Period: 'period', Slash: 'slash', Backquote: 'grave',
    NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract', NumpadMultiply: 'keypad.multiply',
    NumpadDivide: 'keypad.divide', NumpadDecimal: 'keypad.decimal'
  };

  /* a press as `key.keyboard.…` / `key.mouse.…`; null when the browser did not say which key */
  function clientKeyName(event) {
    const code = String((event && event.code) || '');
    const named = CODE_NAMES[code];
    if (named) return 'key.keyboard.' + named;
    if (/^Key[A-Z]$/.test(code)) return 'key.keyboard.' + code.slice(3).toLowerCase();
    if (/^Digit\d$/.test(code)) return 'key.keyboard.' + code.slice(5);
    if (/^Numpad\d$/.test(code)) return 'key.keyboard.keypad.' + code.slice(6);
    if (/^F\d{1,2}$/.test(code)) return 'key.keyboard.' + code.toLowerCase();
    return null;
  }

  function clientMouseName(button) {
    const number = Number(button);
    if (number === 0) return 'key.mouse.left';
    if (number === 1) return 'key.mouse.right';
    if (number === 2) return 'key.mouse.middle';
    if (number >= 3 && number <= 6) return 'key.mouse.' + (number + 1);
    return null;
  }

  const KEYBIND_LABELS = {
    'key.forward': 'Forward', 'key.back': 'Back', 'key.left': 'Strafe left', 'key.right': 'Strafe right',
    'key.jump': 'Jump', 'key.sneak': 'Sneak', 'key.sprint': 'Sprint', 'key.inventory': 'Inventory',
    'key.drop': 'Drop item', 'key.attack': 'Attack', 'key.use': 'Use item', 'key.pickItem': 'Pick block',
    'key.chat': 'Chat', 'key.playerlist': 'Player list', 'key.command': 'Command',
    'key.screenshot': 'Screenshot', 'key.togglePerspective': 'Perspective',
    'key.smoothCamera': 'Cinematic camera', 'key.fullscreen': 'Fullscreen',
    'key.spectatorOutlines': 'Spectator outlines', 'key.saveToolbarActivator': 'Save toolbar',
    'key.loadToolbarActivator': 'Load toolbar', 'key.advancements': 'Advancements',
    'key.swapHands': 'Swap hands'
  };

  function keybindLabel(id) {
    const bare = String(id).replace(/^key_/, '').replace(/^key\./, '');
    if (KEYBIND_LABELS['key.' + bare]) return KEYBIND_LABELS['key.' + bare];
    const hotbar = /^hotbar\.(\d)$/.exec(bare);
    if (hotbar) return 'Hotbar ' + hotbar[1];
    const words = bare.replace(/[._]/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : String(id);
  }

  /* a row for a control that is not one of FIELDS: same shape, inferred kind */
  function inferKind(saved, isKey) {
    if (isKey) return isNamedKey(saved) ? 'key-name' : 'key';
    const text = String(saved);
    if (/^(true|false)$/i.test(text)) return 'bool';
    if (/^-?\d+$/.test(text)) return 'int';
    if (/^-?\d*\.\d+$/i.test(text)) return 'float';
    return 'text';
  }

  function section(host, title, count, hint) {
    const box = document.createElement('details');
    box.className = 'gs-more';
    const summary = document.createElement('summary');
    summary.className = 'gs-more-sum';
    summary.textContent = title + ' (' + count + ')';
    box.appendChild(summary);
    if (hint) {
      const line = document.createElement('div');
      line.className = 'gs-more-hint';
      line.textContent = hint;
      box.appendChild(line);
    }
    host.appendChild(box);
    return box;
  }

  function dynamicRow(box, key, labelText, saved, isKey) {
    const row = document.createElement('div');
    row.className = 'gs-row';
    const title = document.createElement('span');
    title.className = 'gs-label gs-label-key';
    title.textContent = labelText;
    if (labelText !== key) row.title = key;
    const kind = inferKind(saved, isKey);
    DYNAMIC_KINDS[key] = kind;

    let control;
    if (isKey) {
      control = document.createElement('button');
      control.type = 'button';
      control.className = 'gs-key';
      control.dataset.key = key;
      control.dataset.kind = kind;
      control.dataset.code = String(saved);
      control.textContent = keyLabel(saved);
      bindCapture(control);
    } else if (kind === 'bool') {
      control = document.createElement('input');
      control.type = 'checkbox';
      control.className = 'gs-input';
      control.checked = /^(true|1)$/i.test(String(saved));
    } else if (kind === 'int' || kind === 'float') {
      control = document.createElement('input');
      control.type = 'number';
      control.className = 'gs-input gs-number';
      control.step = kind === 'int' ? '1' : 'any';
      control.value = String(saved);
    } else {
      control = document.createElement('input');
      control.type = 'text';
      control.className = 'gs-input gs-text';
      control.value = String(saved);
    }
    if (!isKey) {
      control.dataset.key = key;
      control.dataset.kind = kind;
    }

    const note = document.createElement('span');
    note.className = 'gs-state';
    note.textContent = isKey ? String(saved) : String(saved);
    row.appendChild(title);
    row.appendChild(control);
    row.appendChild(note);
    box.appendChild(row);
    return control;
  }

  /* click, then the next key or mouse button is the bind. Escape leaves it alone. */
  function bindCapture(button) {
    button.addEventListener('click', () => {
      if (button.classList.contains('is-listening')) return;
      const before = button.dataset.code;
      button.classList.add('is-listening');
      button.textContent = 'press a key…';
      const finish = code => {
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('mousedown', onMouse, true);
        button.classList.remove('is-listening');
        if (code === null) { button.textContent = keyLabel(before); return; }
        button.dataset.code = String(code);
        button.textContent = keyLabel(code);
        button.classList.add('is-set');
        button.closest('.gs-row').querySelector('.gs-state').textContent = String(code);
      };
      const named = button.dataset.kind === 'key-name';
      const onKey = event => {
        event.preventDefault();
        event.stopPropagation();
        if (event.keyCode === 27) { finish(null); return; }              /* Escape leaves it */
        /* written back in the convention this client already uses: a name for a client that stores
           names, the client's own keycode for one that stores numbers */
        const value = named ? clientKeyName(event) : clientKeyFor(event.keyCode);
        if (value === null) return;                                      /* not a key this client has */
        finish(value);
      };
      const onMouse = event => {
        event.preventDefault();
        event.stopPropagation();
        const value = named ? clientMouseName(event.button) : (-100 + event.button);
        if (value === null) return;
        finish(value);
      };
      document.addEventListener('keydown', onKey, true);
      document.addEventListener('mousedown', onMouse, true);
    });
  }

  const containerName = format => format === 'raw-text' ? 'plain text'
    : format === 'base64-text' ? 'text in base64'
    : format === 'deflate' ? 'raw deflate' : String(format || '');

  /* ---------- changes that have to survive a client's own save ----------
     A client that is already running keeps its options in memory and writes them back when it
     saves. A launcher write during that session lands in storage and then the client's save writes
     over it: the change is in the file for a moment and then it is not, which is why "save while
     ingame" used to do nothing. So every write is also written down, with the exact text that was
     written. At the next launch, if the file is no longer that text, something wrote over it and the
     change is put back before the client reads its options. If it is still that text, the change
     survived on its own and the note is dropped.
     ------------------------------------------------------------------ */

  const PENDING_KEY = 'potatoLauncher.pendingOptions';

  function pending() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PENDING_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) { return {}; }
  }

  function pendingWrite(all) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(all)); } catch (e) { /* full */ }
  }

  function remember(ns, patch, text) {
    const all = pending();
    all[ns] = { patch, text };
    pendingWrite(all);
  }

  function forget(ns) {
    const all = pending();
    if (!(ns in all)) return;
    delete all[ns];
    if (Object.keys(all).length) pendingWrite(all);
    else pendingWrite({});
  }

  /** put back anything a client's own save wrote over, before that client reads its options */
  async function resume() {
    const all = pending();
    const restored = [];
    for (const ns of Object.keys(all)) {
      const entry = all[ns] || {};
      const client = await readNamespace(ns);
      /* a blob that cannot be read is never rewritten: the only copy of whatever is in it is that
         blob, and a guess written over it is a client with no options at all */
      if (client.error) continue;
      if (client.text === entry.text || !entry.patch) { forget(ns); continue; }
      const options = client.options;
      for (const key of Object.keys(entry.patch)) options.set(key, entry.patch[key]);
      try {
        const text = await writeNamespace(ns, options, client.format);
        /* the client may write over it again on its way out, so the note stays until a launch
           finds the file untouched */
        remember(ns, entry.patch, text);
        restored.push(ns);
      } catch (e) { /* the note stays too: the next launch tries again */ }
    }
    return restored;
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
          (client.format && client.format !== 'gzip' ? ', this one stores ' + containerName(client.format) : '')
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

      /* ---------- the rest of the file ----------
         The curated list above is the handful of options worth a slider. Everything else the client
         saved is still editable — read out of its own options.txt, typed by what it wrote — because
         "which settings do we have access to" is answered by that file, not by a list in here. */
      const skip = new Set(['version', 'resourcePacks', 'incompatibleResourcePacks']);
      const allKeys = client.options.keys();
      const binds = allKeys.filter(key => /^key_/.test(key));
      const extras = allKeys.filter(key => !/^key_/.test(key) && !skip.has(key) && !FIELD_BY_KEY[key]);

      if (binds.length) {
        const box = section(host, 'Keybinds', binds.length,
          'Click a bind, then press the key or mouse button. Escape leaves it as it was.');
        binds.forEach(key => dynamicRow(box, key, keybindLabel(key), client.options.get(key), true));
      }
      if (extras.length) {
        const box = section(host, 'Everything else this client saved', extras.length,
          'version and resourcePacks are managed by the launcher and are not listed here.');
        extras.forEach(key => dynamicRow(box, key, key, client.options.get(key), false));
      }
      return state;
    });
  }

  function collect() {
    const patch = {};
    document.querySelectorAll('#ingame-fields [data-key]').forEach(control => {
      const key = control.dataset.key;
      /* a keybind is a button holding a keycode, not a field holding a value */
      if (control.dataset.code !== undefined) patch[key] = control.dataset.code;
      else if (control.type === 'checkbox') patch[key] = String(control.checked);
      else patch[key] = control.value;
    });
    return patch;
  }

  return {
    FIELDS, FIELD_BY_KEY, keyLabel, keybindLabel, clientKeyFor, containerName, DYNAMIC_KINDS,
    pending, resume, remember, forget, PENDING_KEY, isNamedKey, clientKeyName, clientMouseName,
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
