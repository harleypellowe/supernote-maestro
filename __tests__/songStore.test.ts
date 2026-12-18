import {outline, sectionsOf, shiftPart} from '../src/arrangement';
import {songStore} from '../src/songStore';

const mockFolders = new Set<string>();
jest.mock('sn-plugin-lib', () => ({
  PluginManager: {getPluginDirPath: async () => '/plugin'},
  FileUtils: {
    exists: async () => mockFolders.size > 0,
    makeDir: async (path: string) => !!mockFolders.add(path),
    deleteDir: async (path: string) => mockFolders.delete(path),
    listFiles: async (path: string) =>
      [...mockFolders]
        .filter(f => f.startsWith(`${path}/`))
        .map(f => ({path: f, type: 0})),
  },
}));

const NOTE = '/Note/a.note';

test('keeps songs of any length, with any name', async () => {
  const songs = [
    {id: 'a', name: "It's ~ (a) 'song'! / Ü", parts: []},
    {id: 'b', name: 'Long', parts: Array(60).fill('mb1x2y3z')},
  ];
  for (const song of songs) {
    await songStore.save(NOTE, song);
  }
  expect(await songStore.load(NOTE)).toEqual({items: songs, unreadable: 0});
  for (const path of mockFolders) {
    expect(path).toContain('/notes/Note/a.note/songs/');
    expect(path.split('/').pop()!.length).toBeLessThanOrEqual(255);
  }
});

test('counts songs from a later version of Maestro', async () => {
  mockFolders.clear();
  mockFolders.add(`/plugin/notes${NOTE}/songs/a-1-0-1=2~New~x`);
  expect(await songStore.load(NOTE)).toEqual({items: [], unreadable: 1});
});

test('moves parts, and shows those that are missing', () => {
  expect(shiftPart(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
  expect(shiftPart(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
  const verse = {id: 'a', name: 'Verse', timeSignature: '4/4', bars: []};
  expect(outline({id: 's', name: '', parts: ['a', 'x']}, [verse])).toBe(
    'Verse → Missing section',
  );
  expect(() =>
    sectionsOf(
      {id: 's', name: '', parts: ['a', 'x']},
      [verse],
      new Map(),
      'name',
    ),
  ).toThrow('Section 2 of the song is missing');
});
