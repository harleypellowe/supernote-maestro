import {PluginManager} from 'sn-plugin-lib';

export const FILE_READ = 'plugin.permission.FILE:READ';
export const FILE_WRITE = 'plugin.permission.FILE:WRITE';

/** Asks for a permission unless it is already granted. Throws if it is refused. */
export async function ensurePermission(
  permission: string,
  reason: string,
): Promise<void> {
  if ((await PluginManager.hasPermission(permission)) === 1) {
    return;
  }
  // 1 = allowed this time, 2 = always allowed.
  const answer = await PluginManager.requestPermission(permission, reason);
  if (answer !== 1 && answer !== 2) {
    throw new Error(`Permission was not granted. ${reason}`);
  }
}
