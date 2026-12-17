'use strict';
const { ImmutableListView, ImmutableSetView, ImmutableJavaMap } = require('./jdk');
const { DefaultArtifactVersion, VersionParser } = require('./versioning');
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.fml.common.', OWNER = P + 'DummyModContainer', CONTAINER = P + 'ModContainer';
const DISABLEABLE = CONTAINER + '$Disableable';
const values = Object.fromEntries(['YES','RESTART','NEVER','DEPENDENCIES'].map((name,i) =>
  [name,Object.freeze({ $javaClass:DISABLEABLE, $enumName:name, $ordinal:i })]));
let nextId = 0;
const list = new ImmutableListView([]), set = new ImmutableSetView([]), map = new ImmutableJavaMap([]);
class DummyModContainer {
  constructor(metadata, label, range) { Object.assign(this,{ metadata,label,range,classVersion:0,identity:++nextId }); }
  getMetadata() { return this.metadata; }
  read(key) {
    const md = this.getMetadata();
    if (md == null) throw new JavaThrowable('java.lang.NullPointerException');
    return md[key] ?? null;
  }
  getModId() { return this.read('modId'); }
  getName() { return this.read('name'); }
  getVersion() { return this.read('version'); }
  getDisplayVersion() { return this.read('version'); }
  getProcessedVersion() { return this.processed ??= new DefaultArtifactVersion(this.getModId(),this.getVersion()); }
  acceptableMinecraftVersionRange() { return this.range; }
  getSortingRules() { return ''; }
  getDependencies() { return list; }
  getDependants() { return list; }
  getRequirements() { return set; }
  getOwnedPackages() { return list; }
  getCustomModProperties() { return map; }
  canBeDisabled() { return values.NEVER; }
  shouldLoadInEnvironment() { return true; }
  isImmutable() { return false; }
  matches() { return false; }
  registerBus() { return false; }
  setEnabledState() {}
  bindMetadata() {}
  setClassVersion(version) { this.classVersion = version | 0; }
  getClassVersion() { return this.classVersion; }
  toString() { return this.metadata != null ? this.getModId() : `Dummy Container (${this.label}) @${this.identity}`; }
}
Object.defineProperty(DummyModContainer.prototype,'$javaClass',{ value:OWNER });
for (const name of ['getMod','getSource','getSigningCertificate','getCustomResourcePackClass','getSharedModDescriptor','getGuiClassName','getUpdateUrl']) {
  Object.defineProperty(DummyModContainer.prototype,name,{ value:() => null });
}
function createDummyModContainer(version) {
  const range = VersionParser.parseRange('[' + version + ']');
  const make = (metadata = null,label = null) => new DummyModContainer(metadata,label,range);
  return { constructors:{ [OWNER]:{ '()V':() => make(), '(Ljava/lang/String;)V':([label]) => make(null,label),
    '(Lnet/minecraftforge/fml/common/ModMetadata;)V':([metadata]) => make(metadata) } },
  parents:{ [OWNER]:[CONTAINER] }, enums:{ [DISABLEABLE]:values }, fields:{ [CONTAINER]:{ EMPTY_PROPERTIES:map } } };
}
module.exports = { createDummyModContainer };
