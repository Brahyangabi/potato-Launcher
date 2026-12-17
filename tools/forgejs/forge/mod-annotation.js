'use strict';
const MOD = 'net.minecraftforge.fml.common.Mod';
const defaults = Object.freeze({ name:'',version:'',dependencies:'',useMetadata:false,clientSideOnly:false,serverSideOnly:false,
  acceptedMinecraftVersions:'',acceptableRemoteVersions:'',acceptableSaveVersions:'',certificateFingerprint:'',
  modLanguage:'java',modLanguageAdapter:'',canBeDeactivated:false,guiFactory:'',updateJSON:'' });
function modAnnotation(values, owner) {
  if (typeof values?.modid !== 'string' || !values.modid) throw new Error('Missing mod ID for ' + owner);
  return Object.freeze({ ...defaults,...values });
}
module.exports = { MOD, modAnnotation };
