import {learnedName, readHandwritten, setLearned} from '../src/chord';
import {
  learnFromLine,
  learnMisread,
  loadMisreads,
  suggestChords,
} from '../src/misreads';
import {allSaved} from '../src/store';
import {lineOf} from '../src/song';
import {inTurn} from '../src/savedForms';

const mockFolders = new Set<string>();
jest.mock('sn-plugin-lib', () => ({
  PluginManager: {getPluginDirPath: async () => '/plugin/'},
  FileUtils: {
    exists: async (path: string) =>
      [...mockFolders].some(f => f === path || f.startsWith(`${path}/`)),
    makeDir: async (path: string) => !!mockFolders.add(path),
    deleteDir: async (path: string) => mockFolders.delete(path),
    listFiles: async (path: string) => {
      const found = [...mockFolders].filter(f => f.startsWith(`${path}/`));
      return found.length ? found.map(f => ({path: f, type: 0})) : null;
    },
  },
}));

const saved = async () => {
  await inTurn(async () => {});
  await allSaved();
};

beforeEach(() => {
  mockFolders.clear();
  setLearned([]);
});

test('reads a misread name as the chord that the user gave for it', async () => {
  expect(readHandwritten('n').chord).toBeNull();
  learnMisread('n', 'A');
  expect(readHandwritten(' n ')).toEqual({
    chord: expect.objectContaining({name: 'A'}),
    unsure: true,
    learned: true,
  });
  // A name that was read as it is stays as it is.
  learnMisread('D', 'A');
  expect(readHandwritten('D').chord?.name).toBe('D');

  // It is saved for all notes, and read again.
  await saved();
  setLearned([]);
  expect(learnedName('n')).toBeNull();
  await loadMisreads();
  expect(learnedName('n')).toBe('A');
});

test('does not learn words, which can be lyrics', () => {
  for (const word of ['the', 'love', 'Bad', "don't"]) {
    learnMisread(word, 'C');
    expect(learnedName(word)).toBeNull();
  }
  learnMisread('n7', 'A7');
  expect(learnedName('n7')).toBe('A7');
});

test('a new correction takes the place of the old one', () => {
  learnMisread('n', 'A');
  learnMisread('n', 'Am');
  expect(readHandwritten('n').chord?.name).toBe('Am');
});

test('learns from a line that was read, if it has as many names', () => {
  const read = {
    ...lineOf('chords', 'n C', [
      {left: 0, right: 10},
      {left: 50, right: 60},
    ]),
    isRead: true,
  };
  learnFromLine(read, 'A | C');
  expect(learnedName('n')).toBe('A');
  learnFromLine(read, 'D');
  expect(learnedName('n')).toBe('A');
  learnFromLine({...read, isRead: false}, 'E C');
  expect(learnedName('n')).toBe('A');
});

test('suggests what came after the chord before, then the song, then the key', () => {
  const song = ['A', 'C', 'A', 'C', 'G', 'C', null];
  expect(suggestChords(song, 'C').slice(0, 3)).toEqual(['A', 'G', 'C']);
  expect(suggestChords(song, 'G')[0]).toBe('C');
  expect(suggestChords(['C', 'G', 'C'], 'G', 4)).toEqual(['C', 'G', 'Am', 'F']);
  expect(suggestChords([], null)).toContain('C');
});
