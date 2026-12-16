'use strict';
const { JavaThrowable } = require('./java-lang');
const owner = 'net.minecraftforge.common.EnumPlantType';
function createPlantTypes() {
  const values = Object.create(null);
  const add = name => values[name] = Object.freeze({ $javaClass: owner, $enumName: name,
    $ordinal: Object.keys(values).length, name: () => name, toString: () => name });
  'Plains Desert Beach Cave Water Nether Crop'.split(' ').forEach(add);
  return { enums: { [owner]: values }, types: ['net.minecraftforge.common.IPlantable'],
    statics: { [owner]: { getPlantType(name) {
      if (name == null) throw new JavaThrowable('java.lang.NullPointerException');
      return Object.values(values).find(v=>v.$enumName.toLowerCase()===name.toLowerCase()) ?? add(name);
    } } } };
}
module.exports = { createPlantTypes };
