import {FileUtils, PluginManager} from 'sn-plugin-lib';

/** In place of the path of a note, for settings that all notes share. */
export const ALL_NOTES = null;

/**
 * Settings that belong to one note, or to all, as names and values.
 *
 * The SDK can create, list and delete folders, but not write text. So each setting is an
 * empty folder called "name=value", in the plugin's own folder, which needs no permission.
 * The path of the note is repeated there, because every part of it is a valid folder name:
 * notes/storage/emulated/0/Note/Song.note/settings/shape%3AG=3%2C2%2C0%2C0%2C3%2C3
 */
export type Settings = Map<string, string>;

export async function readSettings(
  notePath: string | typeof ALL_NOTES,
): Promise<Settings> {
  const entries = await readEntries(await folderOf(notePath));
  return new Map(entries.map(({name, value}) => [name, value]));
}

// The most characters that the name of a folder can have.
const MAX_NAME = 255;

/** Whether a setting is short enough. Letters with accents and other alphabets take more room. */
export const canSave = (name: string, value: string) =>
  `${encode(name)}=${encode(value)}`.length <= MAX_NAME;

/** Saves a setting, or removes it if the value is null. */
export async function saveSetting(
  notePath: string | typeof ALL_NOTES,
  name: string,
  value: string | null,
): Promise<void> {
  if (value !== null && !canSave(name, value)) {
    throw new Error('The setting is too long.');
  }
  const folder = await folderOf(notePath);
  const old = (await readEntries(folder)).filter(entry => entry.name === name);
  // The new one first, so that a failure does not lose the setting.
  if (value !== null && !old.some(entry => entry.value === value)) {
    const path = `${folder}/${encode(name)}=${encode(value)}`;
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

// Android does not allow an asterisk in the name of a folder either.
const encode = (text: string) => encodeURIComponent(text).replace(/\*/g, '%2A');

/** What is kept for a note, each in its own folder. */
export type Kind = 'settings' | 'sequences' | 'songs' | 'drafts';

/** Where things are kept for a note, or for all notes. */
export async function folderOf(
  notePath: string | typeof ALL_NOTES,
  kind: Kind = 'settings',
): Promise<string> {
  const dir = await PluginManager.getPluginDirPath();
  if (!dir) {
    throw new Error('The plugin folder is not available.');
  }
  const base = dir.replace(/\/+$/, '');
  return notePath === ALL_NOTES
    ? `${base}/shared/${kind}`
    : `${base}/notes/${notePath.replace(/^\/+/, '')}/${kind}`;
}

/** The paths of everything in a folder, which does not have to exist. */
export async function listFolder(folder: string): Promise<string[]> {
  if (!(await FileUtils.exists(folder))) {
    return [];
  }
  // The type definitions say strings, but the SDK returns objects, or null if it is empty.
  const files = (await FileUtils.listFiles(folder)) as unknown as
    | {path: string}[]
    | null;
  return (files ?? []).map(({path}) => path);
}

async function readEntries(folder: string) {
  return (await listFolder(folder)).flatMap(path => {
    const match = /([^/=]+)=([^/=]*)$/.exec(path);
    if (!match) {
      return [];
    }
    try {
      return [
        {
          path,
          name: decodeURIComponent(match[1]),
          value: decodeURIComponent(match[2]),
        },
      ];
    } catch {
      // A folder that Maestro did not make, such as "%E0". The other settings still count.
      return [];
    }
  });
}
