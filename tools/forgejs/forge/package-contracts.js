'use strict';

// Forge's package-info.java files declare these defaults for the exact
// package, not its subpackages. They are metadata, not JVM null checks.
const packages = Object.freeze([
  'client.model.animation', 'client.model.b3d', 'client.model.obj',
  'client.model', 'client.model.pipeline', 'client.resource', 'server.command',
  'server.permission.context', 'server.permission', 'server.terminalconsole',
  'server.terminalconsole.util',
].map(name => 'net.minecraftforge.' + name));
const defaults = Object.freeze({ parametersAreNonnullByDefault: true, methodsReturnNonnullByDefault: true });
const known = new Set(packages);

function getPackageContract(name) {
  return known.has(name) ? defaults : null;
}

// An opt-in validator for hosted adapters. The caller supplies the declared
// JVM descriptor and explicit nullable overrides (such as @Nullable). It does
// not add checks to interpreted or compiled Java calls.
function checkHostedCall({ owner, name, desc, nullableParameters = [], nullableReturn = false }, args, invoke) {
  const dotted = owner.replaceAll('/', '.');
  if (!getPackageContract(dotted.slice(0, dotted.lastIndexOf('.')))) return invoke(...args);
  const signature = /^\(((?:\[*(?:[BCDFIJSZ]|L[^;()]+;))*)\)(V|\[*(?:[BCDFIJSZ]|L[^;()]+;))$/.exec(desc);
  if (!signature) throw new TypeError(`Invalid JVM method descriptor: ${desc}`);
  const parameters = signature[1].match(/\[*(?:[BCDFIJSZ]|L[^;()]+;)/g) ?? [];
  if (args.length !== parameters.length) throw new TypeError(`Wrong argument count for ${dotted}.${name}${desc}`);
  const reference = type => type.startsWith('L') || type.startsWith('[');
  const acceptsNull = new Set(nullableParameters);
  for (const [index, type] of parameters.entries()) {
    if (reference(type) && args[index] == null && !acceptsNull.has(index)) {
      throw new TypeError(`Null argument ${index} for ${dotted}.${name}${desc}`);
    }
  }
  const result = invoke(...args);
  if (reference(signature[2]) && result == null && !nullableReturn) {
    throw new TypeError(`Null result from ${dotted}.${name}${desc}`);
  }
  return result;
}

module.exports = { packages, getPackageContract, checkHostedCall };
