'use strict';
const SIDE_ONLY = 'net.minecraftforge.fml.relauncher.SideOnly';
const SIDE_DESCRIPTOR = 'Lnet/minecraftforge/fml/relauncher/Side;';

function wrongSide(annotations, side) {
  return annotations?.some(entry => {
    if (entry.type !== SIDE_ONLY) return false;
    const value = entry.values?.value;
    // Classfile annotations retain the enum descriptor. Some host metadata
    // records already normalize it to { name }; reject a different enum type.
    return (value?.enum != null && value.enum !== SIDE_DESCRIPTOR) ||
      (value?.name !== 'CLIENT' && value?.name !== 'SERVER') || value.name !== side;
  }) ?? false;
}
module.exports = { SIDE_ONLY, wrongSide };
