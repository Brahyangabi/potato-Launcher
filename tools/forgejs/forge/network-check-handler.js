'use strict';
const { NetworkModHolder } = require('./runtime-network');
const { FMLNetworkHandler } = require('./fml-network-handler');
const { JavaMap } = require('./jdk');
const { set: setActiveMod } = require('../loader-context');
const ANNOTATION = 'net.minecraftforge.fml.common.network.NetworkCheckHandler';
const MOD_ANNOTATION = 'net.minecraftforge.fml.common.Mod';
const SIGNATURE = '(Ljava/util/Map;Lnet/minecraftforge/fml/relauncher/Side;)Z';

function findHandler(classes, className, warn) {
  const seen = new Set();
  for (const model of classes.chain(className)) for (const method of model.methods.values()) {
    const signature = method.name + method.desc;
    if (seen.has(signature)) continue;
    if (method.access & 1) seen.add(signature);
    if (!method.annotations?.some(annotation => annotation.type === ANNOTATION)) continue;
    if (method.desc !== SIGNATURE || !(method.access & 1)) {
      warn?.(`Ignoring invalid @NetworkCheckHandler ${model.name}.${method.name}${method.desc}`);
      continue;
    }
    return { owner: model.name, method };
  }
  return null;
}
class NetworkCheckRegistry {
  constructor(sides, logger) { this.sides = sides; this.log = logger; this.network = new FMLNetworkHandler(); this.byId = new Map(); }
  register(jar, container, instance) {
    const type = instance?.$jar;
    const mod = jar?.classes.get(type);
    if (!type || !mod) return false;
    const annotation = mod.annotations?.find(entry => entry.type === MOD_ANNOTATION)?.values;
    const holder = new NetworkModHolder({ modId: container.getModId(), version: container.getVersion(),
      acceptableVersionRange: annotation?.acceptableRemoteVersions, instance });
    const match = findHandler(jar.classes, type, message => this.log?.warn?.(message));
    if (match) holder.checkHandler = (versions, remoteSide) => {
      const previous = setActiveMod(container);
      try {
        // Checkers get a private Java map. A handler must not be able to alter
        // the advertised mod list received by subsequent mods or the handshake.
        const result = jar.invokeJar(match.owner, match.method.name, SIGNATURE,
          [new JavaMap([...versions]), this.sides[remoteSide]], match.method.access & 8 ? undefined : instance);
        return result === true || result === 1;
      } catch (error) {
        this.log?.warn?.(`@NetworkCheckHandler ${type}.${match.method.name} failed`, error);
        throw error;
      } finally { setActiveMod(previous); }
    };
    const old = this.byId.get(holder.modId);
    if (old) this.network.checks.delete(old);
    this.byId.set(holder.modId, container);
    this.network.registerCompatibilityCheck(container, (versions, side) => holder.checkCompatible(versions, side));
    return !!match;
  }
  checkModList(versions, side) { return this.network.checkModList(versions, side); }
}
module.exports = { NetworkCheckRegistry };
