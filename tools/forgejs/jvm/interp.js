/* A JVM stack machine, enough to run a mod's own bytecode against this client.
 *
 * Why an interpreter and not a translator: a Forge mod is already compiled, and
 * every call it makes is either the jar's own code or a Minecraft/Forge symbol
 * this client has under another name (see symbols/srg.js). Interpreting the
 * instructions means one implementation of `invokevirtual` covers every mod,
 * instead of a translator per method shape — the same reason Forge does not
 * special-case mods.
 *
 * Java's slots are honoured rather than glossed over: a `double` occupies two
 * locals and two operand-stack slots. Collapsing them to one looks like it works
 * until a method with both doubles and references reads the wrong local, so the
 * second slot is a HOLE here and the stack ops that must count slots respect it.
 *
 * Long values use BigInt, wrapped to signed 64 bits. Legacy jsr/ret subroutines
 * remain unsupported.
 */

const HOLE = Symbol('second slot of a double');

/* opcode -> name, for reporting and for errors that name the instruction */
const NAMES = (() => {
  const n = new Array(256).fill(null);
  const put = (from, to, prefix, names) => {
    names.forEach((name, i) => { n[from + i] = prefix + name; });
  };
  n[0x00] = 'nop'; n[0x01] = 'aconst_null';
  put(0x02, 0x02, 'iconst_', ['m1', '0', '1', '2', '3', '4', '5']);
  n[0x09] = 'lconst_0'; n[0x0a] = 'lconst_1';
  put(0x0b, 0x0b, 'fconst_', ['0', '1', '2']);
  n[0x0e] = 'dconst_0'; n[0x0f] = 'dconst_1';
  n[0x10] = 'bipush'; n[0x11] = 'sipush'; n[0x12] = 'ldc'; n[0x13] = 'ldc_w'; n[0x14] = 'ldc2_w';
  put(0x15, 0x15, '', ['iload', 'lload', 'fload', 'dload', 'aload']);
  for (let i = 0; i < 4; i++) {
    n[0x1a + i] = 'iload_' + i;
    n[0x1e + i] = 'lload_' + i;
    n[0x22 + i] = 'fload_' + i;
    n[0x26 + i] = 'dload_' + i;
    n[0x2a + i] = 'aload_' + i;
  }
  put(0x2e, 0x35, '', ['iaload', 'laload', 'faload', 'daload', 'aaload', 'baload', 'caload', 'saload']);
  put(0x36, 0x36, '', ['istore', 'lstore', 'fstore', 'dstore', 'astore']);
  for (let i = 0; i < 4; i++) {
    n[0x3b + i] = 'istore_' + i;
    n[0x3f + i] = 'lstore_' + i;
    n[0x43 + i] = 'fstore_' + i;
    n[0x47 + i] = 'dstore_' + i;
    n[0x4b + i] = 'astore_' + i;
  }
  put(0x4f, 0x56, '', ['iastore', 'lastore', 'fastore', 'dastore', 'aastore', 'bastore', 'castore', 'sastore']);
  n[0x57] = 'pop'; n[0x58] = 'pop2'; n[0x59] = 'dup'; n[0x5a] = 'dup_x1'; n[0x5b] = 'dup_x2';
  n[0x5c] = 'dup2'; n[0x5d] = 'dup2_x1'; n[0x5e] = 'dup2_x2'; n[0x5f] = 'swap';
  const arith = ['add', 'sub', 'mul', 'div', 'rem'];
  n[0x60] = 'iadd'; n[0x61] = 'ladd'; n[0x62] = 'fadd'; n[0x63] = 'dadd';
  n[0x64] = 'isub'; n[0x65] = 'lsub'; n[0x66] = 'fsub'; n[0x67] = 'dsub';
  n[0x68] = 'imul'; n[0x69] = 'lmul'; n[0x6a] = 'fmul'; n[0x6b] = 'dmul';
  n[0x6c] = 'idiv'; n[0x6d] = 'ldiv'; n[0x6e] = 'fdiv'; n[0x6f] = 'ddiv';
  n[0x70] = 'irem'; n[0x71] = 'lrem'; n[0x72] = 'frem'; n[0x73] = 'drem';
  n[0x74] = 'ineg'; n[0x75] = 'lneg'; n[0x76] = 'fneg'; n[0x77] = 'dneg';
  n[0x78] = 'ishl'; n[0x79] = 'lshl'; n[0x7a] = 'ishr'; n[0x7b] = 'lshr'; n[0x7c] = 'iushr'; n[0x7d] = 'lushr';
  n[0x7e] = 'iand'; n[0x7f] = 'land'; n[0x80] = 'ior'; n[0x81] = 'lor'; n[0x82] = 'ixor'; n[0x83] = 'lxor';
  n[0x84] = 'iinc';
  n[0x85] = 'i2l'; n[0x86] = 'i2f'; n[0x87] = 'i2d';
  n[0x88] = 'l2i'; n[0x89] = 'l2f'; n[0x8a] = 'l2d';
  n[0x8b] = 'f2i'; n[0x8c] = 'f2l'; n[0x8d] = 'f2d';
  n[0x8e] = 'd2i'; n[0x8f] = 'd2l'; n[0x90] = 'd2f';
  n[0x91] = 'i2b'; n[0x92] = 'i2c'; n[0x93] = 'i2s';
  n[0x94] = 'lcmp'; n[0x95] = 'fcmpl'; n[0x96] = 'fcmpg'; n[0x97] = 'dcmpl'; n[0x98] = 'dcmpg';
  n[0x99] = 'ifeq'; n[0x9a] = 'ifne'; n[0x9b] = 'iflt'; n[0x9c] = 'ifge'; n[0x9d] = 'ifgt'; n[0x9e] = 'ifle';
  n[0x9f] = 'if_icmpeq'; n[0xa0] = 'if_icmpne'; n[0xa1] = 'if_icmplt'; n[0xa2] = 'if_icmpge';
  n[0xa3] = 'if_icmpgt'; n[0xa4] = 'if_icmple'; n[0xa5] = 'if_acmpeq'; n[0xa6] = 'if_acmpne';
  n[0xa7] = 'goto'; n[0xa8] = 'jsr'; n[0xa9] = 'ret';
  n[0xaa] = 'tableswitch'; n[0xab] = 'lookupswitch';
  n[0xac] = 'ireturn'; n[0xad] = 'lreturn'; n[0xae] = 'freturn'; n[0xaf] = 'dreturn';
  n[0xb0] = 'areturn'; n[0xb1] = 'return';
  n[0xb2] = 'getstatic'; n[0xb3] = 'putstatic'; n[0xb4] = 'getfield'; n[0xb5] = 'putfield';
  n[0xb6] = 'invokevirtual'; n[0xb7] = 'invokespecial'; n[0xb8] = 'invokestatic';
  n[0xb9] = 'invokeinterface'; n[0xba] = 'invokedynamic';
  n[0xbb] = 'new'; n[0xbc] = 'newarray'; n[0xbd] = 'anewarray'; n[0xbe] = 'arraylength';
  n[0xbf] = 'athrow'; n[0xc0] = 'checkcast'; n[0xc1] = 'instanceof';
  n[0xc2] = 'monitorenter'; n[0xc3] = 'monitorexit';
  n[0xc4] = 'wide'; n[0xc5] = 'multianewarray'; n[0xc6] = 'ifnull'; n[0xc7] = 'ifnonnull';
  n[0xc8] = 'goto_w'; n[0xc9] = 'jsr_w';
  return n;
})();

const nameOf = op => NAMES[op] || ('opcode 0x' + op.toString(16));

/* which opcodes this interpreter executes; anything else throws a named error
 * instead of quietly doing the wrong thing */
const long = value => BigInt.asIntN(64, typeof value === 'bigint' ? value : BigInt(Math.trunc(value ?? 0)));
const floatToLong = value => Number.isNaN(value) ? 0n : value >= 2 ** 63 ? (1n << 63n) - 1n :
  value <= -(2 ** 63) ? -(1n << 63n) : long(value);
const LONG_BINARY = {
  0x61: (a, b) => a + b, 0x65: (a, b) => a - b, 0x69: (a, b) => a * b,
  0x6d: (a, b) => a / b, 0x71: (a, b) => a % b,
  0x79: (a, b) => a << (b & 63n), 0x7b: (a, b) => a >> (b & 63n),
  0x7d: (a, b) => BigInt.asUintN(64, a) >> (b & 63n),
  0x7f: (a, b) => a & b, 0x81: (a, b) => a | b, 0x83: (a, b) => a ^ b
};

const IMPLEMENTED = new Set();
const impl = names => names.forEach(n => {
  const index = NAMES.indexOf(n);
  if (index >= 0) IMPLEMENTED.add(index);
});
impl(['nop', 'aconst_null', 'monitorenter', 'monitorexit',
  'iconst_m1', 'iconst_0', 'iconst_1', 'iconst_2', 'iconst_3', 'iconst_4', 'iconst_5',
  'lconst_0', 'lconst_1',
  'fconst_0', 'fconst_1', 'fconst_2', 'dconst_0', 'dconst_1',
  'bipush', 'sipush', 'ldc', 'ldc_w', 'ldc2_w',
  'lload_0', 'lload_1', 'lload_2', 'lload_3', 'lstore', 'lstore_0', 'lstore_1', 'lstore_2', 'lstore_3',
  'ladd', 'lsub', 'lmul', 'ldiv', 'lrem', 'lneg', 'lshl', 'lshr', 'lushr', 'land', 'lor', 'lxor',
  'i2l', 'l2i', 'l2f', 'l2d', 'f2l', 'd2l', 'lcmp', 'lreturn', 'laload', 'lastore',
  'iload', 'fload', 'aload', 'lload', 'dload',
  'iload_0', 'iload_1', 'iload_2', 'iload_3', 'fload_0', 'fload_1', 'fload_2', 'fload_3',
  'aload_0', 'aload_1', 'aload_2', 'aload_3', 'dload_0', 'dload_1', 'dload_2', 'dload_3',
  'istore', 'fstore', 'astore', 'dstore',
  'istore_0', 'istore_1', 'istore_2', 'istore_3', 'fstore_0', 'fstore_1', 'fstore_2', 'fstore_3',
  'astore_0', 'astore_1', 'astore_2', 'astore_3', 'dstore_0', 'dstore_1', 'dstore_2', 'dstore_3',
  'pop', 'pop2', 'dup', 'dup_x1', 'dup_x2', 'dup2', 'dup2_x1', 'dup2_x2', 'swap',
  'iadd', 'isub', 'imul', 'idiv', 'irem', 'ineg', 'fadd', 'fsub', 'fmul', 'fdiv', 'frem', 'fneg',
  'dadd', 'dsub', 'dmul', 'ddiv', 'drem', 'dneg',
  'ishl', 'ishr', 'iushr', 'iand', 'ior', 'ixor', 'iinc',
  'i2f', 'i2d', 'f2i', 'f2d', 'd2i', 'd2f', 'i2b', 'i2c', 'i2s',
  'fcmpl', 'fcmpg', 'dcmpl', 'dcmpg',
  'ifeq', 'ifne', 'iflt', 'ifge', 'ifgt', 'ifle',
  'if_icmpeq', 'if_icmpne', 'if_icmplt', 'if_icmpge', 'if_icmpgt', 'if_icmple',
  'if_acmpeq', 'if_acmpne', 'ifnull', 'ifnonnull', 'goto',
  'tableswitch', 'lookupswitch',
  'ireturn', 'freturn', 'dreturn', 'areturn', 'return',
  'getstatic', 'putstatic', 'getfield', 'putfield',
  'invokestatic', 'invokevirtual', 'invokespecial', 'invokeinterface',
  'new', 'newarray', 'anewarray', 'arraylength',
  'iaload', 'faload', 'aaload', 'baload', 'caload', 'saload', 'daload',
  'iastore', 'fastore', 'aastore', 'bastore', 'castore', 'sastore', 'dastore',
  'checkcast', 'instanceof', 'athrow',
  'invokedynamic']);

/* What a thrown java object *is*, for the message a report prints. The value is the
 * mod's own object, so its type and text are right there — and `zume`'s refusal
 * ("Mixins did not load! Zume requires Mixins…") is the whole explanation of why a
 * constructor stopped, which `java exception` alone would have hidden. */
function describeThrown(value) {
  if (!value || typeof value !== 'object') return '';
  const type = String(value.$throwable || value.$javaClass || value.$class || '');
  const text = value.$javaMessage || value.$message || null;
  if (!type && !text) return '';
  let message = type || 'java object';
  if (text) message += ': ' + String(text).split('\n')[0].slice(0, 200);
  return ': ' + message;
}

class JsException extends Error {
  constructor(value) {
    super('java exception' + describeThrown(value));
    this.value = value;
    this.$thrown = describeThrown(value);
  }
}

/**
 * Runs one method's decoded instructions.
 *
 * @param {object} spec
 * @param {Array} spec.insns        `method.insns` from the class reader
 * @param {number} [spec.maxLocals]
 * @param {Array} [spec.args]       `this` first for an instance method
 * @param {object} spec.host        the client bindings (see below)
 * @param {number} [spec.maxSteps]  a runaway guard, because mods do have loops
 *
 * host: {
 *   getStatic(owner, name, desc), putStatic(owner, name, desc, value),
 *   getField(obj, name, desc), putField(obj, name, desc, value),
 *   invoke({ owner, name, desc, args, kind, receiver }),
 *   construct(owner, desc, args), newArray(kind, length), newObject(owner),
 *   checkCast(value, className), isInstance(value, className)
 * }
 */
function run(spec) {
  const insns = spec.insns || [];
  const host = spec.host || {};
  const maxSteps = spec.maxSteps || 2000000;

  const locals = [];
  (spec.args || []).forEach((v, i) => { locals[i] = v; });
  const stack = [];
  let steps = 0;

  /* branch targets are byte-code offsets; map them to indices once */
  const indexAt = new Map();
  insns.forEach((insn, i) => indexAt.set(insn.pc, i));

  const need = name => function () {
    throw new Error('interpreter: ' + name + ' is not implemented yet');
  };

  const push = v => stack.push(v);
  const push2 = v => { stack.push(v); stack.push(HOLE); };
  const pop = () => {
    const v = stack.pop();
    return v === HOLE ? stack.pop() : v;
  };
  const jump = insn => {
    const at = indexAt.get(insn.target);
    if (at === undefined) throw new Error('interpreter: branch to ' + insn.target + ' is not an instruction');
    return at;
  };

  const checkOp = insn => {
    if (!IMPLEMENTED.has(insn.op)) throw new Error('interpreter: ' + nameOf(insn.op) + ' is not implemented yet');
  };

  /* ---------- exceptions ----------
   * A class file's exception table says which ranges of a method are guarded and
   * where their handler starts. A jar guards what it cannot be sure of — the
   * clearest case is `try { Class.forName(...) } catch (ClassNotFoundException e)`,
   * which is how a mod asks whether an optional integration exists. Without this,
   * such a guard reads as an uncaught throw and the mod loses the method.
   *
   * `athrow` throws `JsException` (a java object), and the host throws
   * `JavaThrowable` (see forge/java-lang.js) for the JDK classes it raises; both
   * carry `$throwable`, so matching is by java type and not by JS class. */
  const handlers = spec.handlers || [];

  const thrownType = error => {
    if (error instanceof JsException) {
      const value = error.value;
      if (value && typeof value === 'object') return String(value.$throwable || value.$javaClass || '');
      return '';
    }
    if (error && error.$throwable) return String(error.$throwable);
    return null;                      /* a port bug, not a java exception */
  };

  /* the supertypes a `catch` in a jar actually names */
  const THROWABLE_PARENTS = {
    'net.minecraftforge.fml.common.EnhancedRuntimeException': 'java.lang.RuntimeException',
    'net.minecraftforge.fml.common.LoaderException': 'net.minecraftforge.fml.common.EnhancedRuntimeException',
    'net.minecraftforge.fml.common.LoaderExceptionModCrash': 'net.minecraftforge.fml.common.LoaderException',
    'net.minecraftforge.fml.common.network.FMLNetworkException': 'java.lang.RuntimeException',
    'net.minecraftforge.fml.common.versioning.InvalidVersionSpecificationException': 'java.lang.Exception',
    'net.minecraftforge.fml.common.versioning.DependencyParser$DependencyParserException': 'net.minecraftforge.fml.common.LoaderException',
    'java.lang.ClassNotFoundException': 'java.lang.ReflectiveOperationException',
    'java.lang.NoSuchMethodException': 'java.lang.ReflectiveOperationException',
    'java.lang.NoSuchFieldException': 'java.lang.ReflectiveOperationException',
    'java.lang.IllegalAccessException': 'java.lang.ReflectiveOperationException',
    'java.lang.InstantiationException': 'java.lang.ReflectiveOperationException',
    'java.lang.reflect.InvocationTargetException': 'java.lang.ReflectiveOperationException',
    'java.lang.ReflectiveOperationException': 'java.lang.Exception',
    'java.lang.RuntimeException': 'java.lang.Exception',
    'java.lang.ArithmeticException': 'java.lang.RuntimeException',
    'java.lang.IllegalArgumentException': 'java.lang.RuntimeException',
    'java.lang.IllegalStateException': 'java.lang.RuntimeException',
    'java.lang.NullPointerException': 'java.lang.RuntimeException',
    'java.io.IOException': 'java.lang.Exception',
    'java.io.FileNotFoundException': 'java.io.IOException',
    'java.lang.Exception': 'java.lang.Throwable',
    'java.lang.Error': 'java.lang.Throwable'
  };

  const isCaughtBy = (type, catchType) => {
    const wanted = String(catchType).replace(/\//g, '.');
    let current = String(type).replace(/\//g, '.');
    for (let guard = 0; current && guard < 16; guard++) {
      if (current === wanted) return true;
      if (wanted === 'java.lang.Throwable') return true;
      current = THROWABLE_PARENTS[current] || null;
    }
    return false;
  };

  const handlerAt = (at, error) => {
    if (!handlers.length) return null;
    const type = thrownType(error);
    if (type === null) return null;
    for (const handler of handlers) {
      if (at < handler.startPc || at >= handler.endPc) continue;
      if (!handler.catchType) return handler;              /* a finally-style catch-all */
      if (isCaughtBy(type, handler.catchType)) return handler;
    }
    return null;
  };

  const javaValueOf = error => (error instanceof JsException ? error.value : error);

  let pc = 0;
  while (true) {
    try {
      while (pc < insns.length) {
              if (++steps > maxSteps) throw new Error('interpreter: step limit reached at pc ' + insns[pc].pc);
          const insn = insns[pc];
          const op = insn.op === 0xc4 ? insn.next : insn.op;
          checkOp(op === insn.op ? insn : { op });
          const name = NAMES[op];
          let next = pc + 1;

          /* ---------- constants ---------- */
          if (op === 0x00) { /* nop */ }
          else if (op === 0x01) push(null);
          else if (op >= 0x02 && op <= 0x08) push(op - 0x03);
          else if (op === 0x0b) push(0);
          else if (op === 0x0c) push(1);
          else if (op === 0x0d) push(2);
          else if (op === 0x0e) push2(0);
          else if (op === 0x0f) push2(1);
          else if (op === 0x10 || op === 0x11) push(insn.value | 0);
          else if (op === 0x12 || op === 0x13) push(insn.value?.$class && host.classToken ? host.classToken(insn.value.$class) : insn.value);
          else if (op === 0x14) push2(insn.longValue === undefined ? insn.value : BigInt(insn.longValue));
          else if (op === 0x09) push2(0n);
          else if (op === 0x0a) push2(1n);

          /* ---------- locals ---------- */
          else if (op >= 0x15 && op <= 0x19) {
            const v = locals[insn.index];
            if (op === 0x16) push2(long(v)); else if (op === 0x18) push2(v); else push(v);
          }
          else if (op >= 0x1a && op <= 0x2d) {
            /* iload_n lload_n fload_n dload_n within each group of four */
            const group = Math.floor((op - 0x1a) / 4);
            const slot = (op - 0x1a) % 4;
            if (group === 1) push2(long(locals[slot])); else if (group === 3) push2(locals[slot]); else push(locals[slot]);
          }
          else if (op >= 0x36 && op <= 0x3a) {
            locals[insn.index] = pop();
            if (op === 0x37 || op === 0x39) locals[insn.index + 1] = HOLE;
          }
          else if (op >= 0x3b && op <= 0x4e) {
            const group = Math.floor((op - 0x3b) / 4);
            const slot = (op - 0x3b) % 4;
            locals[slot] = pop();
            if (group === 1 || group === 3) locals[slot + 1] = HOLE;
          }
          else if (op === 0x84) { locals[insn.index] = ((locals[insn.index] | 0) + insn.value) | 0; }

          /* ---------- stack ---------- */
          else if (op === 0x57) pop();
          else if (op === 0x58) stack.length -= 2;
          else if (op >= 0x59 && op <= 0x5e) {
            const width = op >= 0x5c ? 2 : 1;
            const depth = (op - 0x59) % 3;
            stack.splice(stack.length - width - depth, 0, ...stack.slice(-width));
          }
          else if (op === 0x5f) { const a = pop(); const b = pop(); push(a); push(b); }

          /* ---------- arithmetic ---------- */
          else if (LONG_BINARY[op]) {
            const b = long(pop()), a = long(pop());
            if ((op === 0x6d || op === 0x71) && b === 0n) {
              throw new JsException({ $throwable: 'java.lang.ArithmeticException', $javaMessage: '/ by zero' });
            }
            push2(long(LONG_BINARY[op](a, b)));
          }
          else if (op === 0x75) push2(long(-long(pop())));
          else if (op === 0x60) { const b = pop(); const a = pop(); push((a + b) | 0); }
          else if (op === 0x64) { const b = pop(); const a = pop(); push((a - b) | 0); }
          else if (op === 0x68) { const b = pop(); const a = pop(); push(Math.imul(a, b)); }
          else if (op === 0x6c) { const b = pop(); const a = pop(); push(b === 0 ? 0 : (a / b) | 0); }
          else if (op === 0x70) { const b = pop(); const a = pop(); push(b === 0 ? 0 : (a % b) | 0); }
          else if (op === 0x74) push(-pop());
          else if (op === 0x62) { const b = pop(); const a = pop(); push(a + b); }
          else if (op === 0x66) { const b = pop(); const a = pop(); push(a - b); }
          else if (op === 0x6a) { const b = pop(); const a = pop(); push(a * b); }
          else if (op === 0x6e) { const b = pop(); const a = pop(); push(a / b); }
          else if (op === 0x72) { const b = pop(); const a = pop(); push(a % b); }
          else if (op === 0x76) push(-pop());
          else if (op === 0x63) { const b = pop(); const a = pop(); push2(a + b); }
          else if (op === 0x67) { const b = pop(); const a = pop(); push2(a - b); }
          else if (op === 0x6b) { const b = pop(); const a = pop(); push2(a * b); }
          else if (op === 0x6f) { const b = pop(); const a = pop(); push2(a / b); }
          else if (op === 0x73) { const b = pop(); const a = pop(); push2(a % b); }
          else if (op === 0x77) push2(-pop());

          /* ---------- shifts and bitwise ---------- */
          else if (op === 0x78) { const b = pop(); const a = pop(); push(a << (b & 31)); }
          else if (op === 0x7a) { const b = pop(); const a = pop(); push(a >> (b & 31)); }
          else if (op === 0x7c) { const b = pop(); const a = pop(); push(a >>> (b & 31)); }
          else if (op === 0x7e) { const b = pop(); const a = pop(); push(a & b); }
          else if (op === 0x80) { const b = pop(); const a = pop(); push(a | b); }
          else if (op === 0x82) { const b = pop(); const a = pop(); push(a ^ b); }

          /* ---------- conversions ---------- */
          else if (op === 0x85) push2(BigInt(pop() | 0));
          else if (op === 0x88) push(Number(BigInt.asIntN(32, long(pop()))));
          else if (op === 0x89) push(Math.fround(Number(pop())));
          else if (op === 0x8a) push2(Number(pop()));
          else if (op === 0x8c || op === 0x8f) push2(floatToLong(pop()));
          else if (op === 0x86) push(pop());
          else if (op === 0x87) push2(pop() | 0);
          else if (op === 0x8b) push(pop() | 0);
          else if (op === 0x8d) push2(pop());
          else if (op === 0x8e) push(pop() | 0);
          else if (op === 0x90) push(pop());
          else if (op === 0x91) { const v = pop(); push((v << 24) >> 24); }
          else if (op === 0x92) { const v = pop(); push(v & 0xffff); }
          else if (op === 0x93) { const v = pop(); push((v << 16) >> 16); }

          /* ---------- compare ---------- */
          else if (op === 0x94) { const b = long(pop()), a = long(pop()); push(a > b ? 1 : a < b ? -1 : 0); }
          else if (op === 0x95 || op === 0x96) {
            const b = pop(); const a = pop();
            push(a > b ? 1 : (a < b ? -1 : (op === 0x95 && (a !== a || b !== b) ? -1 : (op === 0x96 && (a !== a || b !== b) ? 1 : 0))));
          }
          else if (op === 0x97 || op === 0x98) {
            const b = pop(); const a = pop();
            push(a > b ? 1 : (a < b ? -1 : (op === 0x97 && (a !== a || b !== b) ? -1 : (op === 0x98 && (a !== a || b !== b) ? 1 : 0))));
          }

          /* ---------- branches ---------- */
          else if (op === 0x99) next = pop() === 0 ? jump(insn) : next;
          else if (op === 0x9a) next = pop() !== 0 ? jump(insn) : next;
          else if (op === 0x9b) next = pop() < 0 ? jump(insn) : next;
          else if (op === 0x9c) next = pop() >= 0 ? jump(insn) : next;
          else if (op === 0x9d) next = pop() > 0 ? jump(insn) : next;
          else if (op === 0x9e) next = pop() <= 0 ? jump(insn) : next;
          else if (op === 0x9f) { const b = pop(); const a = pop(); next = a === b ? jump(insn) : next; }
          else if (op === 0xa0) { const b = pop(); const a = pop(); next = a !== b ? jump(insn) : next; }
          else if (op === 0xa1) { const b = pop(); const a = pop(); next = a < b ? jump(insn) : next; }
          else if (op === 0xa2) { const b = pop(); const a = pop(); next = a >= b ? jump(insn) : next; }
          else if (op === 0xa3) { const b = pop(); const a = pop(); next = a > b ? jump(insn) : next; }
          else if (op === 0xa4) { const b = pop(); const a = pop(); next = a <= b ? jump(insn) : next; }
          else if (op === 0xa5) { const b = pop(); const a = pop(); next = a === b ? jump(insn) : next; }
          else if (op === 0xa6) { const b = pop(); const a = pop(); next = a !== b ? jump(insn) : next; }
          else if (op === 0xc6) next = pop() === null ? jump(insn) : next;
          else if (op === 0xc7) next = pop() !== null ? jump(insn) : next;
          else if (op === 0xa7) next = jump(insn);
          else if (op === 0xaa) {
            const key = pop();
            const hit = (insn.cases || []).find(c => c[0] === key);
            next = indexAt.get(hit ? hit[1] : insn.defaultTarget);
          }
          else if (op === 0xab) {
            const key = pop();
            const hit = (insn.cases || []).find(c => c[0] === key);
            next = indexAt.get(hit ? hit[1] : insn.defaultTarget);
          }

          /* ---------- fields ---------- */
          else if (op === 0xb2 || op === 0xb4) {
            const { owner, name, desc } = insn.ref;
            const target = op === 0xb4 ? pop() : undefined;
            if (op === 0xb4 && target == null && !String(owner).replace(/\//g, '.').startsWith('net.minecraft.')) throw new JsException({ $throwable: 'java.lang.NullPointerException' });
            const value = coerce(op === 0xb2 ? host.getStatic(owner, name, desc) : host.getField(target, name, desc, owner), desc);
            if (desc === 'J' || desc === 'D') push2(value); else push(value);
          }
          else if (op === 0xb3) host.putStatic(insn.ref.owner, insn.ref.name, insn.ref.desc, pop());
          else if (op === 0xb5) { const value = pop(); const receiver = pop(); if (receiver == null) throw new JsException({ $throwable: 'java.lang.NullPointerException' }); host.putField(receiver, insn.ref.name, insn.ref.desc, value, insn.ref.owner); }

          /* ---------- calls ---------- */
          else if (op >= 0xb6 && op <= 0xb9) {
            /* arguments are converted to the types the descriptor declares, the way
             * the JVM's typed stack would: `Character.isJavaIdentifierStart(int)`
             * given a `char` must see the code, not the one-character string */
            const types = descriptorArgs(insn.ref.desc);
            const args = types.map(() => pop()).reverse().map((v, at) => coerce(v, types[at]));
            const receiver = op === 0xb8 ? undefined : pop();
            const value = host.invoke({
              kind: name,
              owner: insn.ref.owner,
              name: insn.ref.name,
              desc: insn.ref.desc,
              pc: insn.pc,
              args,
              receiver
            });
            /* A native client call can suspend TeaVM. Unlike a compiled caller,
             * this interpreter has no continuation frame to resume, so unwind the
             * interpreted stack immediately; the enclosing compiled frame observes
             * the normal TeaVM suspending flag and owns the continuation. */
            if (typeof host.shouldYield === 'function' && host.shouldYield()) return undefined;
            const ret = insn.ref.desc.slice(insn.ref.desc.indexOf(')') + 1);
            /* A JS boolean is not a Java `int`: `Loader.isModLoaded` answers true/false,
             * and `ifne` on that value would branch for `false` too. So the return is
             * converted by its descriptor before it reaches the stack. */
            if (ret === 'V') { /* nothing */ }
            else if (ret === 'D' || ret === 'J') push2(coerce(value, ret));
            else push(coerce(value, ret));
          }

          /* ---------- objects ---------- */
          else if (op === 0xbb) push(host.newObject(insn.className));
          else if (op === 0xbc) push(host.newArray(arrayKind(insn.atype), pop()));
          else if (op === 0xbd) push(host.newArray('ref', pop(), insn.className));
          else if (op === 0xbe) push(arrayStorage(pop()).length);
          else if (op === 0x2e || op === 0x30 || op === 0x31 || op === 0x32 || op === 0x33 || op === 0x34 || op === 0x35) {
            const index = pop(); const array = arrayStorage(pop());
            let v = array[index];
            if (op === 0x34) v = (v << 24) >> 24;
            if (op === 0x35) v = (v << 16) >> 16;
            if (op === 0x31) push2(v); else push(v);
          }
          else if (op === 0x2f) { const index = pop(); const array = arrayStorage(pop()); push2(long(array[index])); }
          else if (op === 0x4f || op === 0x50 || op === 0x51 || op === 0x52 || op === 0x53 || op === 0x54 || op === 0x55 || op === 0x56) {
            const value = pop();
            const index = pop(); const array = arrayStorage(pop());
            array[index] = op === 0x50 ? long(value) : op === 0x54 ? ((value << 24) >> 24) : (op === 0x55 ? (value & 0xffff) : (op === 0x56 ? ((value << 16) >> 16) : value));
          }
          else if (op === 0xc0) push(host.checkCast ? host.checkCast(pop(), insn.className) : stack.pop());
          else if (op === 0xc1) push(host.isInstance ? (host.isInstance(pop(), insn.className) ? 1 : 0) : 0);
          /* `synchronized` blocks. There is one thread inside this port, so a monitor
           * is held by definition: entering pops the object and leaving does nothing.
           * A mod's config writer guards itself this way and must not stop on it. */
          else if (op === 0xc2 || op === 0xc3) pop();

          /* `athrow`: the object on the stack may be a new-object holder, and the
           * thing a `catch` matches is the instance inside it */
          else if (op === 0xbf) {
            const thrown = pop();
            const value = host.unwrap ? host.unwrap(thrown) : thrown;
            throw new JsException(value === undefined ? thrown : value);
          }

          /* ---------- returns ---------- */
          else if (op === 0xac) return pop();
          else if (op === 0xad || op === 0xaf) return pop();
          else if (op === 0xae) return pop();
          else if (op === 0xb0) return pop();
          else if (op === 0xb1) return undefined;

          /* `invokedynamic`: a lambda. The call site's descriptor says what is captured,
     * its name is the interface method the object has to answer, and the bootstrap
     * names the method body. The host builds the object; this only pops what the
     * call site captured and pushes it. */
    else if (op === 0xba) {
      if (!insn.indy) throw new Error('interpreter: invokedynamic at pc ' + insn.pc + ' has no bootstrap');
      if (typeof host.lambda !== 'function') throw new Error('interpreter: invokedynamic needs a lambda seam');
      const captures = [];
      const count = descriptorArgs(insn.indy.desc).length;
      for (let c = 0; c < count; c++) captures.unshift(pop());
      push(host.lambda(insn.indy, captures));
    }
    else need(name);

              pc = next;
      }
      return undefined;
    } catch (error) {
      /* a caught java exception enters the handler with a cleared stack and the
       * exception itself as the only value, which is the JVM's rule */
      const handler = handlerAt(insns[pc] ? insns[pc].pc : -1, error);
      if (!handler) throw error;
      stack.length = 0;
      push(javaValueOf(error));
      pc = indexAt.get(handler.handlerPc);
      if (pc === undefined) throw new Error('interpreter: exception handler at ' + handler.handlerPc + ' is not an instruction');
    }
  }
}

/* TeaVM wraps native arrays, but JVM operations must read and write the same
 * backing storage rather than copying references out of the client. */
function arrayStorage(array) {
  return array?.data ?? array;
}

/** Convert a JS value into the type a Java descriptor promises. */
function coerce(value, type) {
  const t = String(type || '');
  if (value === undefined || value === null) return value;
  if (t === 'Z') return value ? 1 : 0;
  if (t === 'Ljava/lang/String;' && value && value.$characters && value.$characters.data) {
    const data = value.$characters.data; let text = '';
    for (let i = 0; i < data.length; i += 4096) text += String.fromCharCode(...data.slice(i, i + 4096));
    return text;
  }
  /* a `char` is a numeric type in Java, so it is a code unit here. A JS string
   * method answering one character has to become its code, or `charAt(0)` would
   * read as 0 and a mod's own escaping logic would take the wrong branch. */
  if (t === 'C') {
    if (typeof value === 'string') return value.length ? value.charCodeAt(0) : 0;
    return typeof value === 'boolean' ? (value ? 1 : 0) : (value | 0);
  }
  if (t === 'I' || t === 'S' || t === 'B') {
    return typeof value === 'boolean' ? (value ? 1 : 0) : (value | 0);
  }
  if (t === 'J') return long(value);
  if (t === 'F' || t === 'D') return typeof value === 'number' ? value : Number(value);
  return value;
}

/** `(IDLjava/lang/String;)V` -> ['I', 'D', 'Ljava/lang/String;'] */
function descriptorArgs(desc) {
  const text = String(desc || '');
  const close = text.indexOf(')');
  if (closed(text, close)) return [];
  const out = [];
  let at = 1;
  while (at < close) {
    let end = at;
    while (end < close && text[end] === '[') end++;
    if (text[end] === 'L') {
      const semi = text.indexOf(';', end);
      out.push(text.slice(at, semi + 1));
      at = semi + 1;
    } else {
      out.push(text.slice(at, end + 1));
      at = end + 1;
    }
  }
  return out;
}

function closed(text, index) { return index <= 0; }

const ARRAY_KINDS = ['boolean', 'char', 'float', 'double', 'byte', 'short', 'int', 'long'];
const arrayKind = atype => ARRAY_KINDS[(atype | 0) - 4] || 'int';

/** How much of a method's bytecode this interpreter can execute. */
function coverage(insns) {
  const total = (insns || []).length;
  let supported = 0;
  const missing = new Map();
  (insns || []).forEach(insn => {
    if (IMPLEMENTED.has(insn.op === 0xc4 ? insn.next : insn.op)) supported++;
    else {
      const n = nameOf(insn.op);
      missing.set(n, (missing.get(n) || 0) + 1);
    }
  });
  return {
    total,
    supported,
    missing: [...missing.entries()].sort((a, b) => b[1] - a[1])
  };
}

module.exports = { run, coverage, descriptorArgs, coerce, IMPLEMENTED, NAMES, nameOf, JsException, HOLE };
