'use strict';
const PROXY = 'net.minecraftforge.fml.common.SidedProxy';
const wrongSide = (annotations, side) => annotations?.some(entry => entry.type === 'net.minecraftforge.fml.relauncher.SideOnly' && entry.values.value?.name !== side);

// Plan by JAR ownership before definitions are requested, so foreign-side
// classes never need to pass through SideTransformer to be filtered out.
function planSidedProxies(classes, mods, ownerOf, side, warn = () => {}) {
  const bySource = new Map(), targets = new Map();
  for (const mod of mods) {
    if (mod.source == null) continue;
    if (!bySource.has(mod.source)) bySource.set(mod.source, []);
    bySource.get(mod.source).push(mod);
  }
  for (const path of classes.entries()) {
    const candidates = bySource.get(ownerOf(path));
    if (!candidates) continue;
    const metadata = classes.inspectClass(path);
    if (!metadata || wrongSide(metadata.annotations, side)) continue;
    const name = metadata.name.replaceAll('/', '.');
    for (const field of metadata.fields) {
      if (wrongSide(field.annotations, side)) continue;
      const annotation = field.annotations.find(entry => entry.type === PROXY);
      if (!annotation) continue;
      const explicit = annotation.values?.modId;
      const owner = explicit ? candidates.find(mod => mod.id === explicit) : candidates.length === 1 ? candidates[0] :
        candidates.find(mod => name === mod.mainClass || name.startsWith(mod.mainClass + '$'));
      if (!owner) { warn(`Could not determine owner of sided proxy ${name}.${field.name}`); continue; }
      if (!targets.has(owner.mainClass)) targets.set(owner.mainClass, new Set());
      targets.get(owner.mainClass).add(name + '\0' + field.name + '\0' + field.desc);
    }
  }
  return targets;
}
function injectSidedProxyPlan(jar, fields, side) {
  const byClass = new Map();
  for (const entry of fields ?? []) {
    const [name, field, descriptor] = entry.split('\0');
    if (!byClass.has(name)) byClass.set(name, new Set());
    byClass.get(name).add(field + descriptor);
  }
  for (const [name, fields] of byClass) jar.injectSidedProxies(name, side, fields);
}
module.exports = { planSidedProxies, injectSidedProxyPlan };
