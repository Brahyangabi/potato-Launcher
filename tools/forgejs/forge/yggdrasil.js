'use strict';

// Legacy development-launch argument exchange. No built-in authentication
// endpoint: a trusted host explicitly supplies the authentication boundary.
class Yggdrasil {
  static async login(args, authenticate) {
    if (!args.has('--username') || !args.has('--password')) return;
    const username = args.get('--username');
    const password = args.get('--password');
    args.delete('--password');
    if (typeof authenticate !== 'function') throw new Error('Development authentication requires a host adapter');

    let result;
    try {
      result = await authenticate({ username, password });
    } catch {
      // Auth errors can contain secrets; don't surface host error details.
      throw new Error('Development authentication failed');
    }
    const { profile, accessToken, userProperties } = result ?? {};
    const uuid = typeof profile?.id === 'string' ? profile.id.replace(/-/g, '') : '';
    if (!/^[\da-f]{32}$/i.test(uuid) || typeof profile.name !== 'string' || !profile.name ||
        typeof accessToken !== 'string' || !accessToken || typeof userProperties !== 'string') {
      throw new Error('Invalid development authentication result');
    }
    args.set('--username', profile.name);
    args.set('--uuid', uuid);
    args.set('--accessToken', accessToken);
    args.set('--userProperties', userProperties);
  }
}

module.exports = { Yggdrasil };
