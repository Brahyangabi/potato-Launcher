'use strict';

class JavaAdapter {
  constructor(host) { this.host = host; }
  supportsStatics() { return true; }
  getNewInstance(_container, type, _loader, factory) {
    return factory ? this.host.invoke(factory, null, []) : this.host.construct(type);
  }
  setProxy(field, _target, proxy) { this.host.writeField(field, null, proxy); }
  setInternalProxies() {} // Java static fields are injected by the normal discovery path.
}
class ScalaAdapter {
  constructor(host) { this.host = host; }
  supportsStatics() { return false; }
  singletonType(type, loader) {
    const name = this.host.className(type);
    return name.endsWith('$') ? type : this.host.loadClass(`${name}$`, loader);
  }
  getNewInstance(_container, type, loader) {
    return this.host.readStatic(this.singletonType(type, loader), 'MODULE$');
  }
  setProxy(field, target, proxy, loader) {
    const type = this.singletonType(target, loader);
    const name = `${this.host.fieldName(field)}_$eq`;
    const setter = this.host.methods(type).find(method => method.name === name && method.parameters.length === 1 && this.host.isInstance(method.parameters[0], proxy));
    if (!setter) throw new Error(`No compatible Scala proxy setter ${name}`);
    return this.host.invoke(setter, this.host.readStatic(type, 'MODULE$'), [proxy]);
  }
  setInternalProxies(mod, side, loader) {
    const type = this.host.classOf(mod.getMod());
    if (!this.host.className(type).endsWith('$')) return;
    for (const field of this.host.fields(type)) {
      const annotation = this.host.sidedProxyAnnotation(field);
      if (!annotation) continue;
      const name = side === 'CLIENT' ? annotation.clientSide : annotation.serverSide;
      const proxy = this.host.construct(this.host.loadClass(name, loader));
      if (!this.host.isInstance(this.host.fieldType(field), proxy)) throw new TypeError(`Incompatible Scala proxy ${name}`);
      this.setProxy(field, type, proxy, loader);
    }
  }
}
module.exports = { JavaAdapter, ScalaAdapter };
