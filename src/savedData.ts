import {FileUtils, PluginManager} from 'sn-plugin-lib';
import {listFolder, type Kind} from './settings';
import {inTurn} from './store';

/**
 * What Maestro saved, and deleting it. Maestro's own folder may also hold the plugin itself,
 * so only what Maestro makes there is ever deleted: notes/, shared/ and template.png.
 */

const KINDS: readonly Kind[] = ['settings', 'sequences', 'songs', 'drafts'];

export interface SavedNote {
  /** The path of the note, as getCurrentFilePath gives it. */
  notePath: string;
  /** False if the note was deleted, renamed or moved. */
  exists: boolean;
}

export interface SavedData {
  notes: SavedNote[];
  /** Whether there is anything for all notes, such as corrected chords or own forms. */
  hasShared: boolean;
}

async function baseOf(): Promise<string> {
  const dir = await PluginManager.getPluginDirPath();
  if (!dir) {
    throw new Error('The plugin folder is not available.');
  }
  return dir.replace(/\/+$/, '');
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** The notes that Maestro saved something for. */
export function findSavedData(): Promise<SavedData> {
  return inTurn(async () => {
    const base = await baseOf();
    const notes: SavedNote[] = [];
    // The folders of the notes repeat their paths: notes/storage/emulated/0/Note/a.note/songs
    const visit = async (folder: string): Promise<void> => {
      const children = await listFolder(folder);
      const names = children.map(nameOf);
      // Maestro only opens notes. Their folders can have names such as "songs", too.
      const isNote =
        /\.note$/i.test(folder) &&
        names.some(name => KINDS.some(kind => kind === name));
      if (isNote) {
        const notePath = `/${folder.slice(`${base}/notes/`.length)}`;
        notes.push({notePath, exists: await FileUtils.exists(notePath)});
      }
      for (const child of children) {
        // Not into the saved things, which can be many and are never notes.
        if (!(isNote && KINDS.some(kind => kind === nameOf(child)))) {
          await visit(child);
        }
      }
    };
    await visit(`${base}/notes`);
    notes.sort((a, b) => a.notePath.localeCompare(b.notePath));
    const hasShared = (await listFolder(`${base}/shared`)).length > 0;
    return {notes, hasShared};
  });
}

/**
 * Deletes what is saved for these notes, and the folders that only repeated their paths, so
 * that the names of the notes do not stay behind either.
 */
export function deleteNotes(notePaths: string[]): Promise<void> {
  return inTurn(async () => {
    const base = await baseOf();
    const root = `${base}/notes`;
    for (const notePath of notePaths) {
      const relative = notePath.replace(/^\/+/, '');
      if (!relative || relative.split('/').includes('..')) {
        throw new Error(`${notePath} is not the path of a note.`);
      }
      const folder = `${root}/${relative}`;
      if (!(await FileUtils.deleteDir(folder))) {
        throw new Error('Some of the saved data could not be deleted.');
      }
      // Up to notes/, as long as the folder is empty now.
      for (
        let parent = folder.slice(0, folder.lastIndexOf('/'));
        parent.length > root.length;
        parent = parent.slice(0, parent.lastIndexOf('/'))
      ) {
        if ((await listFolder(parent)).length > 0) {
          break;
        }
        await FileUtils.deleteDir(parent);
      }
    }
  });
}

/** Deletes everything that Maestro saved, for all notes. */
export function deleteAll(): Promise<void> {
  return inTurn(async () => {
    const base = await baseOf();
    for (const folder of [`${base}/notes`, `${base}/shared`]) {
      if (!(await FileUtils.deleteDir(folder))) {
        throw new Error('Some of the saved data could not be deleted.');
      }
    }
    await FileUtils.deleteFile(`${base}/template.png`);
  });
}
