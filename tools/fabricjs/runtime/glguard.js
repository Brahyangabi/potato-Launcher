/* The client uploads more than it allocated, and the browser drops the whole upload.
 *
 * Reported from a real browser running a built client on plain http: the game loads, music plays,
 * the screen is black, and the console repeats
 *
 *     WebGL: INVALID_VALUE: bufferSubData: buffer overflow
 *
 * until the browser gives up ("too many errors, no more errors will be reported to this context") —
 * so the one error that would say what actually went wrong is never shown. The client is still
 * interactive: buttons work, they just are not drawn. That is a vertex upload that never landed.
 *
 * `bufferSubData` past the end of the buffer is not an exception; it is a GL error and the call does
 * nothing. When the client rewrites a buffer it allocated too small, the fix is the call it meant to
 * make: give the buffer the size the data needs (bufferData) instead of failing quietly. That keeps
 * the contents it is uploading and stops the spam, so the next real error is visible.
 *
 * Everything here is bookkeeping around the context, and the bookkeeping never throws: a client that
 * is running is not the place to discover that a WeakMap was unavailable.
 */

function install(win) {
  if (!win) return { overflows: 0, recovered: 0, reported: 0, first: [], buffers: 0, installed: false };
  if (win.__fabricjsGL) return win.__fabricjsGL;

  const stats = { overflows: 0, recovered: 0, reported: 0, first: [], buffers: 0, installed: false };

  /* one size per (context, target): every WebGL program has one ARRAY_BUFFER and one
     ELEMENT_ARRAY_BUFFER, and a client rebinding a different buffer object still reports the size
     it last gave that target, which is the number the overflow is measured against */
  const sizes = new WeakMap();
  const infoFor = context => {
    let map = sizes.get(context);
    if (!map) { map = new Map(); sizes.set(context, map); }
    return map;
  };

  const bytesOf = (view, srcOffset, length) => {
    if (!view || typeof view.byteLength !== 'number') return 0;
    const element = view.BYTES_PER_ELEMENT || 1;
    if (length !== undefined && length !== null) return Number(length) * element;
    if (srcOffset) return Math.max(0, view.byteLength - Number(srcOffset) * element);
    return view.byteLength;
  };

  /* Both interfaces, because WebGL 2 does not inherit these from WebGL 1: the WebGL 2 spec puts every
   * base method on `WebGL2RenderingContext.prototype` again, so a context from `getContext('webgl2')`
   * never touches the WebGL 1 prototype. The first version of this guard wrapped only WebGL 1, was
   * installed, logged that it was active, and counted nothing while the browser reported 253
   * overflows — the client was using WebGL 2 and the guard was watching the other interface. */
  const wrap = Ctor => {
    const proto = Ctor && Ctor.prototype;
    if (!proto) return false;
    const originalData = proto.bufferData;
    const originalSubData = proto.bufferSubData;
    if (typeof originalData !== 'function' || typeof originalSubData !== 'function') return false;
    if (originalSubData.__fabricjsGuarded) return false;
    proto.bufferData = dataWrapper(originalData);
    proto.bufferSubData = subDataWrapper(originalSubData, originalData);
    proto.bufferSubData.__fabricjsGuarded = true;
    return true;
  };

  const dataWrapper = originalData => function (target, sizeOrData, usage) {
    try {
      const size = typeof sizeOrData === 'number'
        ? sizeOrData
        : (sizeOrData && typeof sizeOrData.byteLength === 'number' ? sizeOrData.byteLength : 0);
      infoFor(this).set(target, { size, usage: usage === undefined ? null : usage });
      stats.buffers++;
    } catch (e) { /* a client is running; bookkeeping does not get to stop it */ }
    return originalData.apply(this, arguments);
  };

  const subDataWrapper = (originalSubData, originalData) => function (target, offset, data, srcOffset, length) {
    let info = null;
    try { info = infoFor(this).get(target) || null; } catch (e) { info = null; }

    const at = Number(offset) || 0;
    const bytes = bytesOf(data, srcOffset, length);
    if (info && at + bytes > info.size) {
      stats.overflows++;
      if (stats.first.length < 5) stats.first.push({ target: String(target), offset: at, bytes, buffer: info.size });
      /* three lines, then silence: the browser silences WebGL errors after a burst, and the error
         that matters is the one after this one */
      if (stats.reported < 3) {
        stats.reported++;
        try {
          win.console.warn('[fabricjs] WebGL upload past the end of its buffer: ' + bytes + ' bytes at '
            + at + ' into ' + info.size + ' — giving the buffer the size the data needs'
            + (stats.reported === 3 ? ' (further messages suppressed)' : ''));
        } catch (e) { /* no console, no problem */ }
      }
      try {
        const usage = info.usage === null ? undefined : info.usage;
        if (at === 0) {
          /* the whole buffer, rewritten bigger: the call the client meant to make */
          originalData.call(this, target, data, usage);
          infoFor(this).set(target, { size: bytes, usage: info.usage });
        } else {
          const need = at + bytes;
          originalData.call(this, target, need, usage);
          infoFor(this).set(target, { size: need, usage: info.usage });
          originalSubData.apply(this, arguments);
        }
        stats.recovered++;
        return undefined;
      } catch (e) { /* fall through, and let the browser complain in its own words */ }
    }
    return originalSubData.apply(this, arguments);
  };

  const wrapped = [win.WebGLRenderingContext, win.WebGL2RenderingContext].filter(wrap).length;
  if (!wrapped) return stats;
  stats.installed = true;
  stats.interfaces = wrapped;
  win.__fabricjsGL = stats;
  /* one line, once: a guard nobody can see is a guard nobody can tell apart from no guard at all */
  try {
    if (win.console && win.console.info) {
      win.console.info('[fabricjs] WebGL guard active — an upload past the end of its buffer is given '
        + 'the size it needs instead of being dropped');
    }
  } catch (e) { /* no console, no line */ }
  return stats;
}

/* The same function as text, for a page that has to run it inside another document: a client gets
 * its own window, and this has to be in that window before the client's script is. */
const SOURCE = '(' + install.toString() + ')(window);';

module.exports = { install, SOURCE };
