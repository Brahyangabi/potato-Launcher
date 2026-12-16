'use strict';
const { EventPriority } = require('../eventbus');
const loaderContext = require('../loader-context');
const ANNOTATION = 'net.minecraftforge.fml.common.Mod$EventBusSubscriber';

function injectAutomaticSubscribers(jar, mods, { side, ownerOf, eventType, bus, warn = () => {} }) {
  const bySource = new Map(), installed = new Map();
  for (const mod of mods) {
    if (mod.source == null) continue;
    if (!bySource.has(mod.source)) bySource.set(mod.source, []);
    bySource.get(mod.source).push(mod);
  }
  for (const path of jar.classes.entries()) {
    const candidates = bySource.get(ownerOf(path));
    if (!candidates) continue;
    const name = path.slice(0, -6).replaceAll('/', '.');
    const annotations = jar.classes.inspectAnnotations(path);
    const restricted = annotations.find(entry => entry.type === 'net.minecraftforge.fml.relauncher.SideOnly');
    if (restricted && restricted.values.value?.name !== side) continue;
    const annotation = annotations.find(entry => entry.type === ANNOTATION);
    if (!annotation) continue;
    const { value, modid } = annotation.values ?? {};
    if (value != null && !value.some(entry => entry.name === side)) continue;
    const mod = modid ? candidates.find(entry => entry.id === modid) : candidates.length === 1 ? candidates[0] :
      candidates.find(entry => name === entry.mainClass || name.startsWith(entry.mainClass + '$'));
    if (!mod) { warn(`Could not determine owner of event subscriber ${name}`); continue; }
    const cls = jar.classes.get(name);
    if (!cls) continue;
    const target = Object.create(null);
    for (const handler of cls.handlers) {
      const method = cls.methods.get(handler.name + handler.desc);
      if (!(method?.access & 0x0008) || !(method.access & 0x0001) || !/^\(L[^;]+;\)V$/.test(handler.desc)) continue;
      const type = eventType(handler.eventType);
      if (!type) { warn(`No event class for ${cls.name}.${handler.name}: ${handler.eventType}`); continue; }
      const fn = event => {
        if (handler.genericEventType && event.getGenericType?.()?.$class !== handler.genericEventType) return;
        return jar.invokeJar(cls.name, handler.name, handler.desc, [event]);
      };
      fn.$subscribeEvent = { eventType: type, priority: EventPriority[handler.priority] ?? EventPriority.NORMAL, receiveCanceled: handler.receiveCanceled };
      target[handler.name + handler.desc] = fn;
    }
    if (!Object.keys(target).length) continue;
    const previous = loaderContext.set(mod);
    try { bus.register(target); }
    finally { loaderContext.set(previous); }
    if (!installed.has(mod.id)) installed.set(mod.id, []);
    installed.get(mod.id).push(target);
  }
  return installed;
}
module.exports = { injectAutomaticSubscribers };
