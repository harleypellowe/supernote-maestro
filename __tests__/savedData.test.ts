import {deleteAll, deleteNotes, findSavedData} from '../src/savedData';
import {ALL_NOTES, saveSetting} from '../src/settings';
import {songStore} from '../src/songStore';

// Real folders, with the behavior of the SDK's RTNFileModule.java.
const mockFs = require('fs');
// The notes that exist. Their paths are as on the device.
const mockNotes = new Set<string>();
const mockDir: string = mockFs
  .mkdtempSync(require('path').join(require('os').tmpdir(), 'maestro-'))
  .replace(/\\/g, '/');
jest.mock('sn-plugin-lib', () => ({
  PluginManager: {getPluginDirPath: async () => `${mockDir}/plugin/`},
  FileUtils: {
    exists: async (path: string) =>
      mockNotes.has(path) || mockFs.existsSync(path),
    makeDir: async (path: string) =>
      !!mockFs.mkdirSync(path, {recursive: true}),
    deleteDir: async (path: string) => {
      mockFs.rmSync(path, {recursive: true, force: true});
      return true;
    },
    deleteFile: async (path: string) => {
      mockFs.rmSync(path, {force: true});
      return true;
    },
    listFiles: async (path: string) => {
      const names: string[] = mockFs.readdirSync(path);
      return names.length
        ? names.map(name => ({path: `${path}/${name}`, type: 0}))
        : null;
    },
  },
}));

const plugin = `${mockDir}/plugin`;
// Notes that exist, in a folder called "songs", and one that was deleted.
const kept = '/storage/emulated/0/Note/songs/Kept.note';
const other = '/storage/emulated/0/Note/Other.note';
const gone = '/storage/emulated/0/Note/Private/Gone.note';

beforeEach(async () => {
  mockFs.rmSync(mockDir, {recursive: true, force: true});
  mockNotes.clear();
  mockNotes.add(kept).add(other);
  // The plugin itself, which must stay.
  mockFs.mkdirSync(plugin, {recursive: true});
  mockFs.writeFileSync(`${plugin}/index.bundle`, '');
  mockFs.writeFileSync(`${plugin}/template.png`, '');
  await saveSetting(kept, 'capo', '2');
  await songStore.save(kept, {id: 'a', name: 'Song', parts: []});
  await saveSetting(other, 'capo', '1');
  await saveSetting(gone, 'title', 'Secret');
  await saveSetting(ALL_NOTES, 'misread:n', 'A');
});

test('finds the notes with saved data, and which of them still exist', async () => {
  expect(await findSavedData()).toEqual({
    notes: [
      {notePath: other, exists: true},
      {notePath: gone, exists: false},
      {notePath: kept, exists: true},
    ],
    hasShared: true,
  });
});

test('deletes the data of a note, and the folders with its name', async () => {
  await deleteNotes([gone]);
  expect((await findSavedData()).notes.map(note => note.notePath)).toEqual([
    other,
    kept,
  ]);
  const saved = `${plugin}/notes/storage/emulated/0/Note`;
  expect(mockFs.existsSync(`${saved}/Private`)).toBe(false);
  expect(mockFs.existsSync(`${saved}/songs/Kept.note/songs`)).toBe(true);
});

test('deletes everything that Maestro saved, but not the plugin', async () => {
  await deleteAll();
  expect(await findSavedData()).toEqual({notes: [], hasShared: false});
  expect(mockFs.readdirSync(plugin)).toEqual(['index.bundle']);
});

test('deletes nothing outside its folder', async () => {
  await expect(deleteNotes(['/../../index.bundle'])).rejects.toThrow(
    'is not the path of a note',
  );
  await expect(deleteNotes(['/'])).rejects.toThrow();
  expect(mockFs.existsSync(`${plugin}/index.bundle`)).toBe(true);
  expect((await findSavedData()).notes).toHaveLength(3);
});
