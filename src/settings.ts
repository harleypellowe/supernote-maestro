import {FileUtils, PluginManager} from 'sn-plugin-lib';

/**
 * Settings that belong to one note, as names and values.
 *
 * The SDK can create, list and delete folders, but not write text. So each setting is an
 * empty folder called "name=value", in the plugin's own folder, which needs no permission.
 * The path of the note is repeated there, because every part of it is a valid folder name:
 * notes/storage/emulated/0/Note/Song.note/settings/shape%3AG=3%2C2%2C0%2C0%2C3%2C3
 */
export type Settings = Map<string, string>;

export async function readSettings(notePath: string): Promise<Settings> {
  const entries = await readEntries(await folderOf(notePath));
  return new Map(entries.map(({name, value}) => [name, value]));
}

/** Saves a setting, or removes it if the value is null. */
export async function saveSetting(
  notePath: string,
  name: string,
  value: string | null,
): Promise<void> {
  const folder = await folderOf(notePath);
  const old = (await readEntries(folder)).filter(entry => entry.name === name);
  // The new one first, so that a failure does not lose the setting.
  if (value !== null && !old.some(entry => entry.value === value)) {
    const path = `${folder}/${encodeURIComponent(name)}=${encodeURIComponent(
      value,
    )}`;
    if (!(await FileUtils.makeDir(path))) {
      throw new Error('Saving the setting failed.');
    }
  }
  for (const entry of old) {
    if (entry.value !== value && !(await FileUtils.deleteDir(entry.path))) {
      throw new Error('Removing the old setting failed.');
    }
  }
}

async function folderOf(notePath: string): Promise<string> {
  const dir = await PluginManager.getPluginDirPath();
  if (!dir) {
    throw new Error('The plugin folder is not available.');
  }
  return `${dir.replace(/\/+$/, '')}/notes/${notePath.replace(
    /^\/+/,
    '',
  )}/settings`;
}

async function readEntries(folder: string) {
  if (!(await FileUtils.exists(folder))) {
    return [];
  }
  // The type definitions say strings, but the SDK returns objects, or null if it is empty.
  const files = (await FileUtils.listFiles(folder)) as unknown as
    | {path: string}[]
    | null;
  return (files ?? []).flatMap(({path}) => {
    const match = /([^/=]+)=([^/=]*)$/.exec(path);
    return match
      ? [
          {
            path,
            name: decodeURIComponent(match[1]),
            value: decodeURIComponent(match[2]),
          },
        ]
      : [];
  });
}
