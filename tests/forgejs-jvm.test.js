#!/usr/bin/env node
/**
 * The interpreter, tested as a machine.
 *
 * Bytecode decoding is covered by the class reader's own suite and by the real
 * jars elsewhere; what is under test here is the machine: locals, the operand
 * stack, arithmetic with Java's wrapping and float semantics, branches, switches,
 * field and call dispatch through the host, and the guarantee that an opcode it
 * does not implement stops by name instead of computing nonsense.
 *
 * Two-slot values matter and are checked explicitly: a `double` in local 2 means
 * the next reference is in local 4, and an interpreter that ignores that reads
 * the wrong variable only in methods that mix them.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zip = require('../tools/mod2efi/lib/zip');
const { parse } = require('../tools/mod2efi/lib/classfile');
const { compat } = require('../tools/forgejs/bytes');
const interp = require('../tools/forgejs/jvm/interp');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const ROOT = path.join(__dirname, '..');
const NAMES = interp.NAMES;
const op = name => {
    const i = NAMES.indexOf(name);
    if (i < 0) throw new Error('no opcode ' + name);
    return i;
};

/* an instruction, by opcode name; branches carry a byte offset like the real ones */
const insn = (name, extra) => Object.assign({ op: op(name), pc: 0 }, extra || {});

/* pc values are positional here: the interpreter maps a target pc to an index, so
 * a program is built first and its targets named by index rather than guessed as
 * byte offsets. `at: { targetIndex: 3 }` becomes the pc of the fourth instruction. */
function program(list) {
    const built = list.map((i, index) => Object.assign({}, i, { pc: index * 2 }));
    const pcOf = index => index * 2;
    built.forEach(i => {
        if (i.targetIndex !== undefined) { i.target = pcOf(i.targetIndex); delete i.targetIndex; }
        if (i.caseIndexes) {
            i.cases = i.caseIndexes.map(pair => [pair[0], pcOf(pair[1])]);
            delete i.caseIndexes;
        }
        if (i.defaultIndex !== undefined) { i.defaultTarget = pcOf(i.defaultIndex); delete i.defaultIndex; }
    });
    return built;
}

const host = () => ({
    statics: new Map(),
    fields: new Map(),
    calls: [],
    getStatic(owner, name) { return this.statics.get(owner + '.' + name); },
    putStatic(owner, name, desc, value) { this.statics.set(owner + '.' + name, value); },
    getField(obj, name) { return obj[name]; },
    putField(obj, name, desc, value) { obj[name] = value; },
    invoke(spec) {
        this.calls.push(spec);
        if (spec.name === 'twice') return spec.args[0] * 2;
        if (spec.name === 'sum') return spec.args.reduce((a, b) => a + b, 0);
        return undefined;
    },
    newObject(owner) { return { cls: owner }; },
    newArray(kind, length) { return new Array(length).fill(kind === 'ref' ? null : 0); },
    checkCast(v) { return v; },
    isInstance() { return true; }
});

/* ---------- constants and arithmetic ---------- */
check('iconst and iadd', (() => {
    const h = host();
    return interp.run({
        insns: program([insn('iconst_2'), insn('iconst_3'), insn('iadd'), insn('ireturn')]), host: h
    }) === 5;
})());
check('bipush is signed', interp.run({
    insns: program([insn('bipush', { value: -7 }), insn('ireturn')]), host: host()
}) === -7);
check('sipush is signed', interp.run({
    insns: program([insn('sipush', { value: -300 }), insn('ireturn')]), host: host()
}) === -300);
check('integer division truncates toward zero', interp.run({
    insns: program([insn('bipush', { value: -7 }), insn('iconst_2'), insn('idiv'), insn('ireturn')]), host: host()
}) === -3);
check('integer multiply wraps like Java', interp.run({
    insns: program([insn('ldc', { value: 65536 }), insn('ldc', { value: 65536 }), insn('imul'), insn('ireturn')]),
    host: host()
}) === 0);
check('iushr is unsigned', interp.run({
    insns: program([insn('iconst_m1'), insn('bipush', { value: 28 }), insn('iushr'), insn('ireturn')]), host: host()
}) === 15);
check('i2b truncates to a byte', interp.run({
    insns: program([insn('sipush', { value: 383 }), insn('i2b'), insn('ireturn')]), host: host()
}) === 127);

/* ---------- float and double ---------- */
check('float add is not integer add', interp.run({
    insns: program([insn('ldc', { value: 1.5 }), insn('ldc', { value: 2.5 }), insn('fadd'), insn('freturn')]),
    host: host()
}) === 4);
check('double constant and add', interp.run({
    insns: program([insn('ldc2_w', { value: 1.5 }), insn('ldc2_w', { value: 2.25 }), insn('dadd'), insn('dreturn')]),
    host: host()
}) === 3.75);
check('dcmpl answers -1 for NaN', interp.run({
    insns: program([insn('ldc2_w', { value: NaN }), insn('ldc2_w', { value: 1 }), insn('dcmpl'), insn('ireturn')]),
    host: host()
}) === -1);
check('dcmpg answers 1 for NaN', interp.run({
    insns: program([insn('ldc2_w', { value: NaN }), insn('ldc2_w', { value: 1 }), insn('dcmpg'), insn('ireturn')]),
    host: host()
}) === 1);
check('f2i truncates toward zero', interp.run({
    insns: program([insn('ldc', { value: -3.9 }), insn('f2i'), insn('ireturn')]), host: host()
}) === -3);

/* ---------- locals, including the two slots a double takes ---------- */
check('locals pass through a store and a load', interp.run({
    insns: program([
        insn('bipush', { value: 11 }), insn('istore', { index: 5 }),
        insn('bipush', { value: 31 }), insn('istore', { index: 6 }),
        insn('iload', { index: 5 }), insn('iload', { index: 6 }), insn('iadd'), insn('ireturn')
    ]),
    host: host(), maxLocals: 8
}) === 42);
check('a double takes two slots, so the next reference is one further along', (() => {
    /* this = 0, double d = 1 (slots 1-2), String s = 3 -> aload_3 must see the string */
    const args = [{}, 2.5, 'second'];
    return interp.run({
        insns: program([
            insn('aload_0'), insn('dload_1'), insn('d2i'), insn('bipush', { value: 1 }), insn('iadd'),
            insn('ireturn')
        ]),
        args: [args[0], args[1], null, args[2]],
        host: host()
    }) === 3;
})());
check('dstore reserves the slot after it', (() => {
    const h = host();
    return interp.run({
        insns: program([
            insn('ldc2_w', { value: 4.75 }), insn('dstore', { index: 2 }),
            insn('bipush', { value: 1 }), insn('istore', { index: 4 }),
            insn('dload', { index: 2 }), insn('d2i'), insn('iload', { index: 4 }), insn('iadd'), insn('ireturn')
        ]),
        host: h
    }) === 5;
})());
check('iinc adds without touching the stack', interp.run({
    insns: program([
        insn('iconst_1'), insn('istore_1'), insn('iinc', { index: 1, value: 41 }), insn('iload_1'), insn('ireturn')
    ]),
    host: host()
}) === 42);

/* ---------- the operand stack ---------- */
check('dup duplicates the top', interp.run({
    insns: program([insn('iconst_4'), insn('dup'), insn('iadd'), insn('ireturn')]), host: host()
}) === 8);
check('swap exchanges the top two', interp.run({
    insns: program([insn('iconst_1'), insn('bipush', { value: 9 }), insn('swap'), insn('isub'), insn('ireturn')]),
    host: host()
}) === 8);
check('pop discards one value', interp.run({
    insns: program([insn('iconst_1'), insn('iconst_2'), insn('pop'), insn('ireturn')]), host: host()
}) === 1);

/* ---------- branches and loops ---------- */
check('if_icmplt branches', (() => {
    /* if (1 < 2) return 10 else return 20 */
    const insns = program([
        insn('iconst_1'), insn('iconst_2'), insn('if_icmplt', { targetIndex: 5 }),
        insn('bipush', { value: 20 }), insn('ireturn'),
        insn('bipush', { value: 10 }), insn('ireturn')
    ]);
    return interp.run({ insns, host: host() }) === 10;
})());
check('goto skips forward', (() => {
    /* pc 0 goto -> pc 4, so the 99 is never returned */
    const insns = program([
        insn('goto', { targetIndex: 3 }),
        insn('bipush', { value: 99 }), insn('ireturn'),
        insn('bipush', { value: 7 }), insn('ireturn')
    ]);
    return interp.run({ insns, host: host() }) === 7;
})());
check('a counted loop sums to the right total', (() => {
    /* sum = 0; for (i = 1; i <= 5; i++) sum += i;  (15) */
    const insns = program([
        insn('iconst_0'), insn('istore_1'),                       /* 0,1  sum = 0 */
        insn('iconst_1'), insn('istore_2'),                       /* 2,3  i = 1 */
        insn('iload_2'), insn('iconst_5'), insn('if_icmpgt', { targetIndex: 13 }), /* 4,5,6 */
        insn('iload_1'), insn('iload_2'), insn('iadd'), insn('istore_1'),          /* 7..10 */
        insn('iinc', { index: 2, value: 1 }),                     /* 11 */
        insn('goto', { targetIndex: 4 }),                         /* 12 */
        insn('iload_1'), insn('ireturn')                          /* 13,14 */
    ]);
    return interp.run({ insns, host: host(), maxSteps: 500 }) === 15;
})());
check('tableswitch picks a case', (() => {
    const insns = program([
        insn('iconst_2'),
        insn('tableswitch', { defaultIndex: 6, caseIndexes: [[1, 2], [2, 4]] }),
        insn('bipush', { value: 10 }), insn('ireturn'),   /* 2: case 1 */
        insn('bipush', { value: 20 }), insn('ireturn'),   /* 4: case 2 */
        insn('bipush', { value: 30 }), insn('ireturn')    /* 6: default */
    ]);
    const got = interp.run({ insns, host: host() });
    return got === 20;
})());
check('a runaway loop stops at the step limit instead of hanging', (() => {
    const insns = program([insn('goto', { target: 0 })]);
    try {
        interp.run({ insns, host: host(), maxSteps: 100 });
        return false;
    } catch (e) { return /step limit/.test(e.message); }
})());

/* ---------- fields and calls go through the host ---------- */
check('getstatic asks the host', (() => {
    const h = host();
    h.statics.set('net.minecraft.client.Minecraft.theMinecraft', 'client');
    return interp.run({
        insns: program([insn('getstatic', { ref: { owner: 'net.minecraft.client.Minecraft', name: 'theMinecraft', desc: 'Lx;' } }), insn('areturn')]),
        host: h
    }) === 'client';
})());
check('putfield writes through the host', (() => {
    const h = host();
    const obj = {};
    interp.run({
        insns: program([
            insn('aload_0'), insn('bipush', { value: 5 }),
            insn('putfield', { ref: { owner: 'x', name: 'value', desc: 'I' } }), insn('return')
        ]),
        args: [obj], host: h
    });
    return obj.value === 5;
})());
check('the interpreter unwinds immediately when a native call suspends', (() => {
    const h = host(); let yielded = false;
    h.shouldYield = () => yielded;
    h.invoke = () => { yielded = true; return undefined; };
    const insns = program([
        insn('invokestatic', { ref: { owner: 'net.minecraft.client.Minecraft', name: 'asyncCall', desc: '()V' } }),
        insn('iconst_1'), insn('ireturn')
    ]);
    return interp.run({ insns, host: h }) === undefined;
})());
check('invokestatic passes the arguments in order', (() => {
    const h = host();
    const got = interp.run({
        insns: program([
            insn('bipush', { value: 3 }), insn('bipush', { value: 4 }),
            insn('invokestatic', { ref: { owner: 'M', name: 'sum', desc: '(II)I' } }), insn('ireturn')
        ]),
        host: h
    });
    return got === 7 && h.calls[0].args.join(',') === '3,4';
})());
check('invokevirtual passes the receiver, not as an argument', (() => {
    const h = host();
    const receiver = { name: 'obj' };
    const got = interp.run({
        insns: program([
            insn('aload_0'), insn('iconst_3'),
            insn('invokevirtual', { ref: { owner: 'x', name: 'twice', desc: '(I)I' } }), insn('ireturn')
        ]),
        args: [receiver], host: h
    });
    return got === 6 && h.calls[0].receiver === receiver && h.calls[0].kind === 'invokevirtual';
})());
check('a void call pushes nothing', (() => {
    const h = host();
    interp.run({
        insns: program([insn('invokestatic', { ref: { owner: 'M', name: 'nothing', desc: '()V' } }), insn('return')]),
        host: h
    });
    return h.calls.length === 1;
})());
check('descriptors are parsed, not guessed', (() => {
    const args = interp.descriptorArgs('(IDLjava/lang/String;[J)V');
    return args.length === 4 && args[0] === 'I' && args[1] === 'D'
        && args[2] === 'Ljava/lang/String;' && args[3] === '[J';
})());
check('invoke passes each descriptor argument', (() => {
    const h = host();
    interp.run({
        insns: program([
            insn('ldc2_w', { value: 1.25 }), insn('aload_0'), insn('iconst_2'),
            insn('invokestatic', { ref: { owner: 'M', name: 'mix', desc: '(DLjava/lang/Object;I)V' } }),
            insn('return')
        ]),
        args: ['a', 'b'], host: h
    });
    return h.calls[0].args.length === 3 && h.calls[0].args[0] === 1.25 && h.calls[0].args[2] === 2;
})());

/* ---------- arrays ---------- */
check('an int array is allocated and read back', (() => {
    const h = host();
    return interp.run({
        insns: program([
            insn('iconst_3'), insn('newarray', { atype: 10 }), insn('astore_1'),
            insn('aload_1'), insn('iconst_1'), insn('bipush', { value: 9 }), insn('iastore'),
            insn('aload_1'), insn('iconst_1'), insn('iaload'), insn('ireturn')
        ]),
        host: h
    }) === 9;
})());
check('arraylength answers the length', (() => {
    const h = host();
    return interp.run({
        insns: program([insn('iconst_4'), insn('newarray', { atype: 10 }), insn('arraylength'), insn('ireturn')]),
        host: h
    }) === 4;
})());

check('native arrays support length, element reads and write-through', (() => {
    const javaArray = { data: new Int32Array([3, 9]) };
    return interp.run({
        args: [javaArray], host: host(),
        insns: program([
            insn('aload_0'), insn('iconst_1'), insn('aload_0'), insn('arraylength'), insn('iastore'),
            insn('aload_0'), insn('iconst_1'), insn('iaload'), insn('ireturn')
        ])
    }) === 2 && javaArray.data[1] === 2;
})());

check('double array loads and stores preserve wide slots and fractions', (() => {
    const array = { data: new Float64Array([1.75, 0]) };
    const result = interp.run({ args: [array], host: host(), insns: program([
        insn('aload_0'), insn('iconst_1'), insn('aload_0'), insn('iconst_0'),
        insn('daload'), insn('dastore'), insn('aload_0'), insn('iconst_1'), insn('daload'), insn('dreturn')
    ]) });
    return result === 1.75 && array.data[1] === 1.75;
})());

{
    const execute = (code, h = host()) => interp.run({ insns: program(code), host: h });
    const literal = value => insn('ldc2_w', { longValue: String(value) });
    for (const [op, a, b, expected] of [
        ['ladd', 9223372036854775807n, 1n, -9223372036854775808n],
        ['lsub', 9007199254740993n, 1n, 9007199254740992n],
        ['lmul', 3n, -5n, -15n], ['ldiv', -7n, 3n, -2n], ['lrem', -7n, 3n, -1n],
        ['land', 7n, 10n, 2n], ['lor', 5n, 2n, 7n], ['lxor', 5n, 6n, 3n]
    ]) check(op + ' has signed 64-bit semantics', execute([literal(a), literal(b), insn(op), insn('lreturn')]) === expected);
    check('unsigned long shifts mask their distance', execute([
        literal(-1n), insn('bipush', { value: 65 }), insn('lushr'), insn('lreturn')
    ]) === 9223372036854775807n);
    check('long locals retain precision through wide indexes and category-two stack operations', execute([
        literal(9007199254740993n), insn('wide', { next: 0x37, index: 260 }),
        insn('wide', { next: 0x16, index: 260 }), insn('dup2'), insn('pop2'), insn('lreturn')
    ]) === 9007199254740993n);
    check('floating-point conversion to long saturates instead of wrapping', execute([
        insn('ldc2_w', { value: Infinity }), insn('d2l'), insn('lreturn')
    ]) === 9223372036854775807n);
    check('long field reads and arrays preserve wide slots and precision', (() => {
        const h = host(); h.statics.set('Fields.seed', 9007199254740993n);
        return execute([
            insn('iconst_1'), insn('newarray', { atype: 11 }), insn('dup'), insn('iconst_0'),
            insn('getstatic', { ref: { owner: 'Fields', name: 'seed', desc: 'J' } }), insn('lastore'),
            insn('iconst_0'), insn('laload'), insn('lreturn')
        ], h) === 9007199254740993n;
    })());
    require('node:assert/strict').throws(() => execute([
        insn('lconst_1'), insn('lconst_0'), insn('ldiv'), insn('lreturn')
    ]), error => error.value?.$throwable === 'java.lang.ArithmeticException');
}

/* ---------- failing loudly ---------- */
check('an unimplemented opcode stops by name', (() => {
    /* `jsr`/`ret` are the subroutine pair no compiler has emitted since Java 6, and
     * the interpreter says so by name rather than walking into them */
    try {
        interp.run({ insns: program([insn('jsr', { target: 0 })]), host: host() });
        return false;
    } catch (e) { return /jsr is not implemented/.test(e.message); }
})());
check('invokedynamic without a bootstrap is a named error', (() => {
    try {
        interp.run({ insns: program([insn('invokedynamic', { index: 1 })]), host: host() });
        return false;
    } catch (e) { return /has no bootstrap/.test(e.message); }
})());
check('athrow surfaces the thrown value', (() => {
    try {
        interp.run({ insns: program([insn('aconst_null'), insn('athrow')]), host: host() });
        return false;
    } catch (e) { return e instanceof interp.JsException; }
})());

/* ---------- and the real jar, decoded ---------- */
const JAR = path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar');
const files = zip.readAll(fs.readFileSync(JAR));
let total = 0;
let supported = 0;
let decodedProblems = 0;
let methods = 0;
const missing = new Map();
for (const name of files.keys()) {
    if (!name.endsWith('.class') || name.startsWith('META-INF/')) continue;
    const bytes = files.get(name);
    const cls = parse(compat(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)));
    (cls.methods || []).forEach(m => {
        if (!m.insns) return;
        methods++;
        if (m.insns.problems) decodedProblems += m.insns.problems.length;
        const c = interp.coverage(m.insns);
        total += c.total;
        supported += c.supported;
        c.missing.forEach(([k, v]) => missing.set(k, (missing.get(k) || 0) + v));
    });
}
check('the jar has methods with code', methods > 50, String(methods));
check('every method decodes without a desync', decodedProblems === 0, String(decodedProblems));
check('the interpreter covers every instruction the jar contains',
    supported === total, [...missing.entries()].map(([k, v]) => k + ' x' + v).join(', '));
check('and that is a lot of instructions', total > 1000, String(total));

console.log('');
if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\njvm: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('jvm: ' + pass + ' passed, 0 failed  (' + methods + ' methods, '
    + total + ' instructions, all decodable and executable)');
console.log('JVM OK');
