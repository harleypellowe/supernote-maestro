import {ALL_NOTES, readSettings, saveSetting} from '../src/settings';

// Real folders, with the behavior of the SDK's RTNFileModule.java.
jest.mock('sn-plugin-lib', () => {
  const fs = require('fs');
  const dir = fs
    .mkdtempSync(require('path').join(require('os').tmpdir(), 'maestro-'))
    .replace(/\\/g, '/');
  return {
    PluginManager: {getPluginDirPath: async () => dir},
    FileUtils: {
      exists: async (path: string) => fs.existsSync(path),
      makeDir: async (path: string) => !!fs.mkdirSync(path, {recursive: true}),
      deleteDir: async (path: string) => {
        fs.rmSync(path, {recursive: true});
        return true;
      },
      listFiles: async (path: string) => {
        const names: string[] = fs.readdirSync(path);
        return names.length
          ? names.map(name => ({path: `${path}/${name}`, type: 0}))
          : null;
      },
    },
  };
});

test('keeps the settings of each note apart', async () => {
  const song = '/storage/emulated/0/Note/Songs/Mein Lied = 100% 歌.note';
  expect((await readSettings(song)).size).toBe(0);
  await saveSetting(song, 'shape:C#6/9/G', '-1,4,3,3,4,4');
  await saveSetting(song, 'shape:G', '3,2,0,0,0,3');
  await saveSetting(song, 'shape:G', '3,2,0,0,3,3');
  await saveSetting('/storage/emulated/0/Note/b.note', 'shape:G', 'other');
  expect([...(await readSettings(song))].sort()).toEqual([
    ['shape:C#6/9/G', '-1,4,3,3,4,4'],
    ['shape:G', '3,2,0,0,3,3'],
  ]);
  await saveSetting(song, 'shape:G', null);
  await saveSetting(song, 'shape:C#6/9/G', null);
  expect((await readSettings(song)).size).toBe(0);
});

test('keeps settings for all notes apart from those of a note', async () => {
  await saveSetting(ALL_NOTES, 'own:Why? *', '8-6:7 AB');
  expect([...(await readSettings(ALL_NOTES))]).toEqual([
    ['own:Why? *', '8-6:7 AB'],
  ]);
  expect((await readSettings('/Note/a.note')).size).toBe(0);
});

test('skips a folder with a name that is not encoded, and reads the rest', async () => {
  const note = '/Note/damaged.note';
  await saveSetting(note, 'capo', '2');
  const dir = await require('sn-plugin-lib').PluginManager.getPluginDirPath();
  require('fs').mkdirSync(`${dir}/notes/Note/damaged.note/settings/key=%E0`);
  expect([...(await readSettings(note))]).toEqual([['capo', '2']]);
});
