#!/usr/bin/env node
/**
 * `java.nio` — the buffer a mod builds geometry in, and the one GL writes into.
 *
 * 3dSkinLayers is the reason this exists: it allocates a direct buffer, reads a
 * skin texture back into it, and walks the pixels by absolute index. Every check
 * below is one of the operations that walk depends on, driven through the
 * runtime's own dispatch — `invoke` with the srg-free java names a jar uses — so
 * what is proven is the path a jar's bytecode takes, not just a class in isolation.
 *
 * The failure this file exists to prevent is silent, not loud: a `putInt` that
 * ignored the byte order, or a `flip` that did not move the limit, produces a
 * buffer full of plausible numbers and geometry that is wrong in a way nobody can
 * see until the model renders inside out.
 */
'use strict';

const { createRuntime } = require('../tools/forgejs/forge/runtime');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const runtime = createRuntime({ loadedMods: [] });
const callStatic = (owner, name, desc, args) =>
    runtime.invoke({ kind: 'invokestatic', owner, name, desc, args: args || [] });
const callOn = (receiver, name, desc, args) =>
    runtime.invoke({ kind: 'invokevirtual', owner: 'java.nio.ByteBuffer', name, desc, args: args || [], receiver });

const BYTE_BUFFER = 'Ljava/nio/ByteBuffer;';

/* ---------- allocation ---------- */
const buf = callStatic('java.nio.ByteBuffer', 'allocateDirect', '(I)' + BYTE_BUFFER, [16]);
check('allocateDirect answers a buffer of the size asked for', buf && buf.capacity() === 16,
    String(buf && buf.capacity()));
check('and it says it is direct', callOn(buf, 'isDirect', '()Z') === true);
check('a buffer starts empty: position 0, limit = capacity',
    callOn(buf, 'position', '()I') === 0 && callOn(buf, 'limit', '()I') === 16
    && callOn(buf, 'remaining', '()I') === 16,
    [callOn(buf, 'position', '()I'), callOn(buf, 'limit', '()I'), callOn(buf, 'remaining', '()I')].join('/'));
const heap = callStatic('java.nio.ByteBuffer', 'allocate', '(I)' + BYTE_BUFFER, [4]);
check('allocate is the same buffer, not a direct one', heap && heapq(heap) === false, String(heap && heapq(heap)));
function heapq(b) { return runtime.invoke({ kind: 'invokevirtual', owner: 'java.nio.ByteBuffer', name: 'isDirect', desc: '()Z', args: [], receiver: b }); }

/* ---------- absolute access: the walk 3dSkinLayers makes ---------- */
/* a pixel is four bytes, read as one int — the client's own format, and the reason
 * `getInt(int)` takes a *byte* index and not a pixel index */
const image = callStatic('java.nio.ByteBuffer', 'allocateDirect', '(I)' + BYTE_BUFFER, [2 * 2 * 4]);
callOn(image, 'putInt', '(II)' + BYTE_BUFFER, [0, 0x7f00ffff]);
check('putInt writes big-endian, as java does by default',
    Array.from(image.bytes.slice(0, 4)).join(',') === '127,0,255,255',
    Array.from(image.bytes.slice(0, 4)).join(','));
check('getInt reads back what putInt wrote',
    callOn(image, 'getInt', '(I)I', [0]) === 0x7f00ffff,
    String(callOn(image, 'getInt', '(I)I', [0])));
check('a signed int comes back signed',
    (callOn(image, 'putInt', '(II)' + BYTE_BUFFER, [4, -1]), callOn(image, 'getInt', '(I)I', [4])) === -1);
check('get(int) answers one byte where the index says',
    callOn(image, 'get', '(I)B', [1]) === 0 && callOn(image, 'get', '(I)B', [3]) === -1,
    String(callOn(image, 'get', '(I)B', [3])));
check('and an absolute read does not move the position', callOn(image, 'position', '()I') === 0,
    String(callOn(image, 'position', '()I')));
check('an index past the capacity is an IndexOutOfBounds, not a silent zero', (() => {
    try { callOn(image, 'getInt', '(I)I', [14]); return false; } catch (e) {
        return /IndexOutOfBounds/.test(String(e.$throwable || e.message));
    }
})(), 'threw nothing');

/* ---------- the state java's Buffer keeps ---------- */
const writer = callStatic('java.nio.ByteBuffer', 'allocateDirect', '(I)' + BYTE_BUFFER, [8]);
callOn(writer, 'put', '(B)' + BYTE_BUFFER, [1]);
callOn(writer, 'put', '(BB)' + BYTE_BUFFER, [2]);
check('a relative put advances the position', callOn(writer, 'position', '()I') === 2,
    String(callOn(writer, 'position', '()I')));
callOn(writer, 'flip', '()' + BYTE_BUFFER);
check('flip puts the limit at the position and the position at 0',
    callOn(writer, 'limit', '()I') === 2 && callOn(writer, 'position', '()I') === 0);
check('a relative get walks forward and answers what was written',
    callOn(writer, 'get', '()B') === 1 && callOn(writer, 'get', '()B') === 2
    && callOn(writer, 'remaining', '()I') === 0);
callOn(writer, 'rewind', '()' + BYTE_BUFFER);
check('rewind goes back to the front and keeps the limit', callOn(writer, 'position', '()I') === 0
    && callOn(writer, 'limit', '()I') === 2);
callOn(writer, 'clear', '()' + BYTE_BUFFER);
check('clear forgets the mark and restores the capacity', callOn(writer, 'limit', '()I') === 8
    && callOn(writer, 'position', '()I') === 0);
check('a position past the limit is refused', (() => {
    try { callOn(writer, 'position', '(I)' + BYTE_BUFFER, [9]); return false; } catch (e) { return true; }
})());

/* ---------- byte order ---------- */
const ordered = callStatic('java.nio.ByteBuffer', 'allocate', '(I)' + BYTE_BUFFER, [4]);
const little = runtime.getStatic('java.nio.ByteOrder', 'LITTLE_ENDIAN');
check('ByteOrder.LITTLE_ENDIAN is a value, and stays the same one',
    little && runtime.getStatic('java.nio.ByteOrder', 'LITTLE_ENDIAN') === little);
check('a buffer is big-endian until it is told otherwise',
    callOn(ordered, 'order', '()Ljava/nio/ByteOrder;') !== little);
callOn(ordered, 'order', '(Ljava/nio/ByteOrder;)Ljava/nio/ByteBuffer;', [little]);
callOn(ordered, 'putInt', '(II)' + BYTE_BUFFER, [0, 0x01020304]);
check('and then the bytes are the other way round',
    Array.from(ordered.bytes.slice(0, 4)).join(',') === '4,3,2,1',
    Array.from(ordered.bytes.slice(0, 4)).join(','));
const native = callStatic('java.nio.ByteOrder', 'nativeOrder', '()Ljava/nio/ByteOrder;');
check('nativeOrder answers with one of the two orders, as the engine is',
    native === runtime.getStatic('java.nio.ByteOrder', 'BIG_ENDIAN')
    || native === little, String(native));

/* ---------- views: the byte buffer and the float buffer are one memory ---------- */
const shared = callStatic('java.nio.ByteBuffer', 'allocateDirect', '(I)' + BYTE_BUFFER, [16]);
const floats = callOn(shared, 'asFloatBuffer', '()Ljava/nio/FloatBuffer;');
runtime.invoke({ kind: 'invokevirtual', owner: 'java.nio.FloatBuffer', name: 'put', desc: '(IF)Ljava/nio/FloatBuffer;',
    args: [0, 1.5], receiver: floats });
check('asFloatBuffer writes into the buffer it came from',
    callOn(shared, 'getFloat', '(I)F', [0]) === 1.5, String(callOn(shared, 'getFloat', '(I)F', [0])));
callOn(shared, 'putInt', '(II)' + BYTE_BUFFER, [0, 0x40000000]);
check('and the other direction holds too: the int is the same four bytes',
    runtime.invoke({ kind: 'invokevirtual', owner: 'java.nio.FloatBuffer', name: 'get', desc: '(I)F',
        args: [0], receiver: floats }) === 2, String(floats.get(0)));

/* `array()` is the storage, as a java byte array: a GL read writes through it */
const arr = callOn(shared, 'array', '()[B');
check('array() is a view of the same bytes, not a copy',
    arr && arr.length === 16 && arr.buffer === shared.bytes.buffer,
    String(arr && arr.length));
check('hasArray answers for it: a browser has no native memory, only arrays',
    callOn(shared, 'hasArray', '()Z') === true);

/* ---------- a read-only view really refuses to write ---------- */
const readOnly = callOn(shared, 'asReadOnlyBuffer', '()Ljava/nio/ByteBuffer;');
check('a read-only buffer says so', callOn(readOnly, 'isReadOnly', '()Z') === true);
check('and a put through it is refused, not quietly dropped', (() => {
    try { callOn(readOnly, 'putInt', '(II)' + BYTE_BUFFER, [0, 1]); return false; } catch (e) {
        return /ReadOnly/.test(String(e.$throwable || e.message));
    }
})(), 'threw nothing');

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nnio: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('nio: ' + pass + ' passed, 0 failed');
console.log('NIO OK — the buffer a jar builds geometry in keeps java\'s contract');
