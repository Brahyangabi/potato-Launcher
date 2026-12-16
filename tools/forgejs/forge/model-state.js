'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableListView } = require('./jdk');
const C = 'net.minecraftforge.common.model.', P = 'net.minecraftforge.client.model.', A = C + 'animation.';
const STATE = C + 'IModelState', PART = C + 'IModelPart', TR = C + 'TRSRTransformation';
const JOINT = A + 'IJoint', JC = A + 'IJointClip', CLIP = A + 'IClip';
const VM = 'javax.vecmath.', MATRIX = VM + 'Matrix4f', VEC = VM + 'Vector3f', QUAT = VM + 'Quat4f';
const BAKED = 'net.minecraft.client.renderer.block.model.IBakedModel';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const OPT = 'Ljava/util/Optional;', MAP = 'Ljava/util/Map;', IMM_MAP = 'Lcom/google/common/collect/ImmutableMap;';
const IMM_LIST = 'Lcom/google/common/collect/ImmutableList;', OBJ = 'Ljava/lang/Object;';
const names = Array.from({ length: 16 }, (_, i) => 'm' + (i >> 2) + (i & 3));
const identity = names.map((_, i) => +(i % 5 === 0));
const multiply = (a, b) => names.map((_, i) => {
  const row = i & 12, column = i & 3;
  return Math.fround(a[row] * b[column] + a[row + 1] * b[column + 4] + a[row + 2] * b[column + 8] + a[row + 3] * b[column + 12]);
});
function inverse(values) {
  const rows = Array.from({ length: 4 }, (_, i) => [...values.slice(4 * i, 4 * i + 4), ...identity.slice(4 * i, 4 * i + 4)]);
  for (let j = 0; j < 4; j++) {
    let k = j;
    for (let i = j + 1; i < 4; i++) if (Math.abs(rows[i][j]) > Math.abs(rows[k][j])) k = i;
    if (!rows[k][j]) throw new JavaThrowable('javax.vecmath.SingularMatrixException', 'Matrix is singular');
    [rows[j], rows[k]] = [rows[k], rows[j]];
    const divisor = rows[j][j];
    rows[j] = rows[j].map(x => x / divisor);
    for (let i = 0; i < 4; i++) if (i !== j) {
      const factor = rows[i][j]; rows[i] = rows[i].map((x, k) => x - factor * rows[j][k]);
    }
  }
  return rows.flatMap(row => row.slice(4).map(Math.fround));
}
function createModelState({ call, field, items, optional }) {
  const constructors = {}, parents = { [JOINT]: [PART] }, statics = {}, enums = {};
  function bind(type, cls, sigs, ancestry) {
    Object.defineProperty(cls.prototype, '$javaClass', { value: type });
    constructors[type] = Object.fromEntries(sigs.map(sig => [sig, args => new cls(...args)]));
    parents[type] = ancestry;
  }
  const eq = (a, b) => a === b || a != null && b != null && !!call(a, 'java.lang.Object', 'equals', '(' + OBJ + ')Z', [b]);
  const hash = v => v == null ? 0 : call(v, 'java.lang.Object', 'hashCode', '()I');
  const mix = (...v) => v.reduce((a, b) => (Math.imul(31, a) + hash(b)) | 0, 1);
  const some = optional, none = () => some(null);
  const present = o => call(o, 'java.util.Optional', 'isPresent', '()Z');
  const get = o => call(o, 'java.util.Optional', 'get', '()' + OBJ);
  const apply = (state, part) => call(state, STATE, 'apply', '(' + OPT + ')' + OPT, [part]);
  const lookup = (map, key) => call(map, 'java.util.Map', 'get', '(' + OBJ + ')' + OBJ, [key]);
  const readMatrix = m => names.map(name => field(MATRIX, m, name));
  class Matrix4f {
    constructor(...args) {
      this.setValues(!args.length ? names.map(() => 0) : args.length === 16 ? args :
        Array.isArray(args[0]?.data ?? args[0]) || ArrayBuffer.isView(args[0]?.data ?? args[0]) ? (args[0].data ?? args[0]) : readMatrix(args[0]));
    }
    setValues(values) { for (let i = 0; i < names.length; i++) this[names[i]] = Math.fround(values[i]); }
    setIdentity() { this.setValues(identity); }
    setZero() { this.setValues(names.map(() => 0)); }
    getElement(row, column) { return this[element(row, column)]; }
    setElement(row, column, value) { this[element(row, column)] = Math.fround(value); }
    mul(a, b) {
      if (typeof a === 'number') this.setValues(readMatrix(b ?? this).map(n => n * a));
      else this.setValues(multiply(readMatrix(b === undefined ? this : a), readMatrix(b ?? a)));
    }
    invert(source = this) { this.setValues(inverse(readMatrix(source))); }
    clone() { return new Matrix4f(this); }
  }
  function element(row, column) {
    if (row < 0 || row > 3 || column < 0 || column > 3) throw new JavaThrowable('java.lang.ArrayIndexOutOfBoundsException');
    return names[4 * row + column];
  }
  bind(MATRIX, Matrix4f, ['()V', '(' + ref(MATRIX) + ')V', '([F)V', '(' + 'F'.repeat(16) + ')V'], ['java.lang.Cloneable', 'java.io.Serializable']);
  const boxMatrix = values => new Matrix4f(values);
  const tuple = (owner, values) => Object.assign({ $javaClass: owner }, Object.fromEntries(values.map((v, i) => ['xyzw'[i], v])));
  const readTuple = (owner, obj, fallback) => obj == null ? fallback : fallback.map((_, i) => field(owner, obj, 'xyzw'[i]));
  const translation = v => { const a = identity.slice(); [a[3], a[7], a[11]] = v; return a; };
  const rotation = ([x, y, z, w]) => [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 0,
    2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 0, 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y), 0, 0, 0, 0, 1];
  class Transformation {
    constructor(matrix, ...rest) {
      if (rest.length) {
        const t = readTuple(VEC, matrix, [0, 0, 0]), l = readTuple(QUAT, rest[0], [0, 0, 0, 1]);
        const s = readTuple(VEC, rest[1], [1, 1, 1]), r = readTuple(QUAT, rest[2], [0, 0, 0, 1]);
        const scale = identity.slice(); [scale[0], scale[5], scale[10]] = s;
        this.components = [t, l, s, r];
        this.matrix = [translation(t), rotation(l), scale, rotation(r)].reduce(multiply);
      } else this.matrix = matrix == null ? identity : Array.isArray(matrix) ? matrix : readMatrix(matrix);
    }
    getMatrix() { return boxMatrix(this.matrix); }
    getTranslation() { const a = this.matrix; return tuple(VEC, [a[3]/a[15], a[7]/a[15], a[11]/a[15]]); }
    getScale() { return this.component(2, VEC); }
    getLeftRot() { return this.component(1, QUAT); }
    getRightRot() { return this.component(3, QUAT); }
    component(i, owner) {
      if (this.components) return tuple(owner, this.components[i]);
      if (this.isIdentity()) return tuple(owner, i === 2 ? [1, 1, 1] : [0, 0, 0, 1]);
      throw new JavaThrowable('java.lang.UnsupportedOperationException', 'Matrix decomposition is not available');
    }
    isIdentity() { return this.matrix.every((x, i) => x === identity[i]); }
    apply(part) { return present(part) ? none() : some(this); }
    compose(other) { return this.isIdentity() ? other : other.isIdentity() ? this : new Transformation(multiply(this.matrix, other.matrix)); }
    inverse() { return this.isIdentity() ? this : new Transformation(inverse(this.matrix)); }
    rotate(facing, vertex) { return vertex === undefined ? rotateFacing(this.matrix, facing) : vertex; }
    transformNormal(v) {
      const m = this.matrix.slice();
      [m[3], m[7], m[11], m[12], m[13], m[14], m[15]] = [0, 0, 0, 0, 0, 0, 1];
      const inv = inverse(m), normal = readTuple(VEC, v, [0, 0, 0]);
      const result = normal.map((_, i) => normal.reduce((sum, x, j) => sum + x * inv[j * 4 + i], 0));
      const length = Math.hypot(...result);
      for (let i = 0; i < 3; i++) v['xyz'[i]] = Math.fround(result[i] / length);
    }
    transformPosition(v) {
      const source = readTuple(VM + 'Vector4f', v, [0, 0, 0, 1]);
      for (let i = 0; i < 4; i++) v['xyzw'[i]] = Math.fround(source.reduce((sum, x, j) => sum + x * this.matrix[i * 4 + j], 0));
    }
    equals(other) { return other instanceof Transformation && this.matrix.every((x, i) => x === other.matrix[i]); }
    hashCode() { return this.matrix.reduce((h, x) => (Math.imul(31, h) + new Int32Array(Float32Array.of(x || 0).buffer)[0]) | 0, 1); }
    toString() { return this.matrix.join(', '); }
  }
  const unit = new Transformation(null);
  const FACE = 'net.minecraft.util.EnumFacing';
  function rotateFacing(matrix, facing) {
    const direction = call(facing, FACE, 'func_176730_m', '()Lnet/minecraft/util/math/Vec3i;');
    const v = ['func_177958_n', 'func_177956_o', 'func_177952_p'].map(name => call(direction, 'net.minecraft.util.math.Vec3i', name, '()I'));
    return call(undefined, FACE, 'func_176737_a', '(FFF)' + ref(FACE), [0, 4, 8].map(row => v.reduce((sum, x, j) => sum + x * matrix[row+j], 0)));
  }
  bind(TR, Transformation, ['(' + ref(MATRIX) + ')V', '(' + ref(VEC) + ref(QUAT) + ref(VEC) + ref(QUAT) + ')V'], [STATE, C + 'ITransformation']);
  statics[TR] = { identity: () => unit,
    rotate: (matrix, face) => rotateFacing(readMatrix(matrix), face),
    mul: (...args) => new Transformation(...args).getMatrix(),
    blockCenterToCorner: x => shift(x, 0.5), blockCornerToCenter: x => shift(x, -0.5) };
  function shift(transform, n) {
    return transform.isIdentity() ? transform : new Transformation(multiply(multiply(translation([n,n,n]), transform.matrix), translation([-n,-n,-n])));
  }
  class Hidden { constructor(path) { this.path = path; } getPath() { return this.path; } }
  bind(C + 'HiddenModelPart', Hidden, ['(' + IMM_LIST + ')V'], [PART]);
  enums[C + 'Models'] = {};
  statics[C + 'Models'] = { getHiddenModelPart: path => new Hidden(path),
    getParts(part) {
      const iterator = new ImmutableListView(part instanceof Hidden ? [...items(part.path)] : []).iterator();
      return Object.assign(iterator, { $javaClass: 'com.google.common.collect.UnmodifiableIterator',
        remove() { throw new JavaThrowable('java.lang.UnsupportedOperationException'); } });
    }
  };
  const compose = (a, b) => present(a) && present(b) ? some(call(get(a), TR, 'compose', '(' + ref(TR) + ')' + ref(TR), [get(b)])) : present(a) ? a : b;
  class Composition {
    constructor(first, second) { Object.assign(this, { first, second }); }
    apply(part) { return compose(apply(this.first, part), apply(this.second, part)); }
    equals(o) { return o instanceof Composition && eq(this.first, o.first) && eq(this.second, o.second); }
    hashCode() { return mix(this.first, this.second); }
  }
  bind(P + 'ModelStateComposition', Composition, ['(' + ref(STATE).repeat(2) + ')V'], [STATE]);
  class Simple {
    constructor(map, fallback = none()) { Object.assign(this, { map, fallback }); }
    apply(part) { return present(part) ? some(lookup(this.map, get(part))) : this.fallback; }
  }
  bind(P + 'SimpleModelState', Simple, ['(' + IMM_MAP + ')V', '(' + IMM_MAP + OPT + ')V'], [STATE]);
  class Wrapper {
    constructor(obj) { this.obj = obj; }
    equals(o) { return o instanceof Wrapper && eq(this.obj, o.obj); }
    hashCode() { return hash(this.obj); }
  }
  bind(P + 'MapModelState$Wrapper', Wrapper, ['(' + OBJ + ')V'], [PART]);
  const entries = map => [...items(call(map, 'java.util.Map', 'entrySet', '()Ljava/util/Set;'))].map(entry =>
    ['getKey','getValue'].map(name => call(entry, 'java.util.Map$Entry', name, '()' + OBJ)));
  class Mapped {
    constructor(map, def = unit) { this.map = entries(map); this.def = def; }
    find(key) { return this.map.find(([candidate]) => eq(candidate, key))?.[1]; }
    apply(part) { const state = present(part) ? this.find(get(part)) : null; return state == null ? apply(this.def, part) : apply(state, none()); }
    getState(obj) { return this.find(new Wrapper(obj)) ?? this.def; }
  }
  bind(P + 'MapModelState', Mapped, ['(' + MAP + ')V', '(' + MAP + ref(STATE) + ')V', '(' + MAP + ref(TR) + ')V'], [STATE]);
  statics[P + 'MapModelState'] = { wrap: obj => new Wrapper(obj) };
  class MultiPart {
    constructor(model, index, part) { Object.assign(this, { model, index, part }); }
  }
  const MULTI = P + 'MultiModelState';
  Object.defineProperty(MultiPart.prototype, '$javaClass', { get() { return MULTI + (this.part === undefined ? '$MultiModelPart' : '$PartPart'); } });
  parents[MULTI + '$MultiModelPart'] = parents[MULTI + '$PartPart'] = [PART];
  class Multi {
    constructor(pairs) { this.states = [...items(pairs)].map(pair => ['getLeft', 'getRight'].map(name => call(pair, 'org.apache.commons.lang3.tuple.Pair', name, '()' + OBJ))); }
    apply(input) {
      if (!present(input)) return none();
      const part = get(input);
      if (!(part instanceof MultiPart)) return none();
      const entry = this.states[part.index];
      if (!entry || !eq(entry[0], part.model)) return none();
      if (part.part !== undefined) return apply(entry[1], part.part);
      const value = apply(entry[1], none());
      return present(value) ? value : some(unit);
    }
  }
  bind(MULTI, Multi, ['(' + IMM_LIST + ')V'], [STATE]);
  parents[MULTI + '$PartState'] = [STATE];
  statics[MULTI] = { getPartState(state, model, index) {
    if (!present(apply(state, some(new MultiPart(model, index))))) return state;
    return { $javaClass: MULTI + '$PartState', apply: part => compose(apply(state, part), apply(state, some(new MultiPart(model, index, part)))) };
  } };
  class BakedWrapper { constructor(originalModel) { this.originalModel = originalModel; } }
  for (const [name, srgs, sigs] of [
    ['getQuads', ['func_188616_a'], ['(Lnet/minecraft/block/state/IBlockState;' + ref(FACE) + 'J)Ljava/util/List;']],
    ['isAmbientOcclusion', ['func_177555_b','isAmbientOcclusion'], ['()Z','(Lnet/minecraft/block/state/IBlockState;)Z']],
    ['isGui3d', ['func_177556_c'], ['()Z']], ['isBuiltInRenderer', ['func_188618_c'], ['()Z']],
    ['getParticleTexture', ['func_177554_e'], ['()Lnet/minecraft/client/renderer/texture/TextureAtlasSprite;']],
    ['getItemCameraTransforms', ['func_177552_f'], ['()Lnet/minecraft/client/renderer/block/model/ItemCameraTransforms;']],
    ['getOverrides', ['func_188617_f'], ['()Lnet/minecraft/client/renderer/block/model/ItemOverrideList;']],
    ['handlePerspective', ['handlePerspective'], ['(Lnet/minecraft/client/renderer/block/model/ItemCameraTransforms$TransformType;)Lorg/apache/commons/lang3/tuple/Pair;']]
  ]) {
    const forward = function (...args) { const i = sigs.length === 2 && args.length ? 1 : 0; return call(this.originalModel, BAKED, srgs[i], sigs[i], args); };
    BakedWrapper.prototype[name] = forward;
    for (const srg of srgs) BakedWrapper.prototype[srg] = forward;
  }
  bind(P + 'BakedModelWrapper', BakedWrapper, ['(' + ref(BAKED) + ')V'], [BAKED]);
  const J = A + 'JointClips', ID = J + '$IdentityJointClip';
  enums[ID] = { INSTANCE: Object.freeze({ $javaClass: ID, $enumName: 'INSTANCE', $ordinal: 0, apply: () => unit }) };
  parents[ID] = [JC, 'java.lang.Enum'];
  class NodeClip {
    constructor(child, clip) { Object.assign(this, { child, clip }); }
    apply(time) {
      const local = call(this.clip, CLIP, 'apply', '(' + ref(JOINT) + ')' + ref(JC), [this.child]);
      return call(local, JC, 'apply', '(F)' + ref(TR), [time]);
    }
  }
  bind(J + '$NodeJointClip', NodeClip, ['(' + ref(JOINT) + ref(CLIP) + ')V'], [JC]);
  return { constructors, parents, statics, enums, types: ['com.google.common.collect.UnmodifiableIterator', STATE, PART, C + 'ITransformation', JC, CLIP, J] };
}
module.exports = { createModelState };
