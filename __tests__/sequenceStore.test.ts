import {FileUtils} from 'sn-plugin-lib';
import {beatStrums, emptyBar, type Sequence} from '../src/sequence';
import {decode, encode, sequenceStore} from '../src/sequenceStore';
import {readSettings, saveSetting} from '../src/settings';
import {allSaved} from '../src/store';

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
      makeDir: jest.fn(async (path: string) => {
        const name = path.split('/').pop()!;
        if (Buffer.byteLength(name) > 255 || /[:*?"<>|\\]/.test(name)) {
          return false;
        }
        fs.mkdirSync(path, {recursive: true});
        return true;
      }),
      deleteDir: jest.fn(async (path: string) => {
        fs.rmSync(path, {recursive: true});
        return true;
      }),
      listFiles: async (path: string) => {
        const names: string[] = fs.readdirSync(path);
        return names.length
          ? names.map(name => ({path: `${path}/${name}`, type: 0}))
          : null;
      },
    },
  };
});

const NOTE = '/Note/b.note';
const song = (id: string, name: string, count = 2): Sequence => ({
  id,
  name,
  timeSignature: '6/8',
  bars: Array.from({length: count}, (_, i) => ({
    chords: [
      {slot: 0, name: 'F#m7'},
      {slot: 3, name: 'G/B'},
    ],
    strums: beatStrums('6/8').map((s, slot) => (slot === 5 ? 'up' : s)),
    words: i % 2 ? [] : ["don't", '100%~!', '(ça)', '歌*', 'a=b/c', "'"],
  })),
});
const load = async () => (await sequenceStore.load(NOTE)).items;

afterEach(async () => {
  for (const {id} of await load()) {
    await sequenceStore.remove(NOTE, id);
  }
  jest.restoreAllMocks();
});

test('keeps everything, whatever the words are', async () => {
  const long = song('b', "Chorus ~!'(", 64);
  const empty = {...song('c', 'Empty'), bars: [emptyBar('6/8')]};
  const none = {...song('d', 'None'), bars: []};
  for (const sequence of [none, long, empty, song('a', 'Verse')]) {
    await sequenceStore.save(NOTE, sequence);
  }
  expect(await load()).toEqual([song('a', 'Verse'), long, empty, none]);
  expect((await sequenceStore.load('/Note/c.note')).items).toEqual([]);
  // The settings are somewhere else.
  await saveSetting(NOTE, 'tempo', '96');
  expect([...(await readSettings(NOTE))]).toEqual([['tempo', '96']]);
});

test('saves only the last of several changes', async () => {
  const make = jest.mocked(FileUtils.makeDir);
  make.mockClear();
  sequenceStore.save(NOTE, song('a', 'One'));
  sequenceStore.save(NOTE, song('a', 'Two'));
  sequenceStore.save(NOTE, song('a', 'Three'));
  await allSaved();
  expect((await load()).map(s => s.name)).toEqual(['Three']);
  const versions = make.mock.calls.map(([path]) => /a-(\d+)-/.exec(path)![1]);
  expect(new Set(versions).size).toBe(1);
});

test('keeps the old version if saving stops in the middle', async () => {
  const old = song('a', 'Old', 20);
  await sequenceStore.save(NOTE, old);
  jest
    .mocked(FileUtils.makeDir)
    .mockImplementationOnce(
      jest.mocked(FileUtils.makeDir).getMockImplementation()!,
    )
    .mockResolvedValueOnce(false);
  await expect(sequenceStore.save(NOTE, song('a', 'New', 20))).rejects.toThrow(
    'Saving the section failed',
  );
  expect(await load()).toEqual([old]);
  // The next change goes through.
  await sequenceStore.save(NOTE, song('a', 'Newer', 20));
  expect((await load()).map(s => s.name)).toEqual(['Newer']);
});

test('a deleted sequence stays away, also one that is still being saved', async () => {
  await sequenceStore.save(NOTE, song('a', 'One'));
  const saving = sequenceStore.save(NOTE, song('a', 'Two'));
  await sequenceStore.remove(NOTE, 'a');
  await saving;
  expect(await load()).toEqual([]);
});

test('counts sequences from a later version of Bard', async () => {
  await FileUtils.makeDir(`${await dirOf()}/x-1-0-1=9~new~format`);
  await sequenceStore.save(NOTE, song('a', 'One'));
  const {items, unreadable} = await sequenceStore.load(NOTE);
  expect([items.length, unreadable]).toEqual([1, 1]);
});

const dirOf = async () => {
  const {PluginManager} = require('sn-plugin-lib');
  return `${await PluginManager.getPluginDirPath()}/notes${NOTE}/sequences`;
};

test('keeps the shape of a chord in a bar, and reads it as before without one', async () => {
  const withShapes: Sequence = {
    id: 'shapes',
    name: 'Shapes',
    timeSignature: '4/4',
    bars: [
      {
        chords: [
          {slot: 0, name: 'C', shape: [8, 10, 10, 9, 8, 8]},
          {slot: 4, name: 'C'},
        ],
        strums: beatStrums('4/4'),
        words: [],
      },
    ],
  };
  const text = encode(withShapes);
  expect(decode('shapes', text)).toEqual(withShapes);
  // As earlier versions of Bard wrote it, and a shape that is not one.
  const old = text.replace(/\(8,10,10,9,8,8/, '');
  expect(decode('shapes', old)!.bars[0].chords[0]).toEqual({
    slot: 0,
    name: 'C',
  });
  const wrong = text.replace('8,10,10,9,8,8', 'x,y');
  expect(decode('shapes', wrong)!.bars[0].chords[0]).toEqual({
    slot: 0,
    name: 'C',
  });
});
