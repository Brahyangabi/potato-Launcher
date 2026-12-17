'use strict';
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.client.resource.', TYPE = P + 'IResourceType', VANILLA = P + 'VanillaResourceType';
const LOADER = P + 'ISelectiveResourceReloadListener', STATE = P + 'SelectiveReloadStateHandler';
const OWNER = 'net.minecraft.client.resources.IResourceManagerReloadListener';
const RESOURCE = 'Lnet/minecraft/client/resources/IResourceManager;', PRED = 'Ljava/util/function/Predicate;';
function createSelectiveReload({ call, enabled }) {
  const predicate = test => ({ $javaClass: 'java.util.function.Predicate', test });
  const all = predicate(() => true);
  let active = null;
  const state = {
    $javaClass: STATE, $enumName: 'INSTANCE', $ordinal: 0,
    beginReload(requirements) {
      if (active != null) throw new JavaThrowable('java.lang.IllegalStateException', 'Recursive resource reloading detected');
      active = requirements;
    },
    get: () => enabled() && active != null ? active : all,
    endReload: () => { active = null; }
  };
  const values = Object.fromEntries(['MODELS', 'TEXTURES', 'SOUNDS', 'LANGUAGES', 'SHADERS'].map((name, i) =>
    [name, Object.freeze({ $javaClass: VANILLA, $enumName: name, $ordinal: i, name: () => name, toString: () => name })]));
  return { parents: { [LOADER]: [OWNER], [VANILLA]: [TYPE, 'java.lang.Enum'] }, types: [TYPE],
    enums: { [STATE]: { INSTANCE: state }, [VANILLA]: values },
    statics: { [P + 'ReloadRequirements']: { all: () => all, include(values) {
      const allowed = new Set(values.data ?? values); return predicate(value => allowed.has(value));
    } } },
    defaults(owner, name, desc, receiver, [manager], instanceOf) {
      if (receiver != null && (name === 'onResourceManagerReload' || name === 'func_110549_a') && desc === '(' + RESOURCE + ')V' &&
        (owner === LOADER || owner === OWNER && instanceOf(receiver, LOADER)) &&
        (typeof receiver[name] !== 'function' || name === 'onResourceManagerReload' && receiver[name].length !== 1)) {
        return () => call(receiver, LOADER, 'onResourceManagerReload', '(' + RESOURCE + PRED + ')V', [manager, state.get()]);
      }
      return null;
    }
  };
}
module.exports = { createSelectiveReload, TYPE };
