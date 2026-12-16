'use strict';
const { JavaThrowable } = require('./java-lang');
const EXIT_TRAPPED = 'net.minecraftforge.fml.relauncher.FMLSecurityManager$ExitTrappedException';
const security = message => new JavaThrowable('java.lang.SecurityException', message);

class FMLSecurityManager {
  // `context` is supplied by a trusted host only. The interpreter never grants
  // exit based on a class name declared by an untrusted JAR.
  checkPermission(permission, context) {
    const name = typeof permission === 'string' ? permission : permission?.getName?.();
    if (name === 'setSecurityManager') throw security('Cannot replace the FML security manager');
    if (!name?.startsWith('exitVM')) return;
    const { callingClass, callingParent } = context ?? {};
    if ((typeof callingClass === 'string' && callingClass.startsWith('net.minecraftforge.fml.')) ||
      callingClass === 'net.minecraft.server.dedicated.ServerHangWatchdog' ||
      callingClass === 'net.minecraft.server.dedicated.ServerHangWatchdog$1' ||
      (callingClass === 'net.minecraft.client.Minecraft' && callingParent === 'net.minecraft.client.Minecraft') ||
      (callingClass === 'net.minecraft.server.dedicated.DedicatedServer' && callingParent === 'net.minecraft.server.MinecraftServer')) return;
    throw new JavaThrowable(EXIT_TRAPPED, 'Attempted to exit the hosted game');
  }
}
module.exports = { FMLSecurityManager, EXIT_TRAPPED };
