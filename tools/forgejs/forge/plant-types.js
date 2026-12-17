'use strict';
const { JavaThrowable } = require('./java-lang');
const owner = 'net.minecraftforge.common.EnumPlantType';
const PLANTABLE = 'net.minecraftforge.common.IPlantable';
const parameters = '(Lnet/minecraft/world/IBlockAccess;Lnet/minecraft/util/math/BlockPos;)';
class HostedPlantable {
  constructor({ getPlantType, getPlant }) {
    if (typeof getPlantType !== 'function' || typeof getPlant !== 'function') throw new TypeError('Plant type and state callbacks are required');
    Object.assign(this, { $javaClass: PLANTABLE, getPlantType, getPlant });
  }
}
function queryPlant(call, plant, world, pos) {
  if (plant == null) throw new JavaThrowable('java.lang.NullPointerException');
  return {
    type: call(plant, PLANTABLE, 'getPlantType', parameters + 'Lnet/minecraftforge/common/EnumPlantType;', [world,pos]),
    state: call(plant, PLANTABLE, 'getPlant', parameters + 'Lnet/minecraft/block/state/IBlockState;', [world,pos]),
  };
}
function createPlantTypes() {
  const values = Object.create(null);
  const add = name => values[name] = Object.freeze({ $javaClass: owner, $enumName: name,
    $ordinal: Object.keys(values).length, name: () => name, toString: () => name });
  'Plains Desert Beach Cave Water Nether Crop'.split(' ').forEach(add);
  return { enums: { [owner]: values }, types: [PLANTABLE],
    statics: { [owner]: { getPlantType(name) {
      if (name == null) throw new JavaThrowable('java.lang.NullPointerException');
      return Object.values(values).find(v=>v.$enumName.toLowerCase()===name.toLowerCase()) ?? add(name);
    } } } };
}
module.exports = { createPlantTypes, PLANTABLE, HostedPlantable, queryPlant };
