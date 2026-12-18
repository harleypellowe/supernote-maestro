import React from 'react';
import {
  NativeModules,
  Pressable,
  ScrollView,
  Text,
  TextInput,
} from 'react-native';
import renderer, {act, type ReactTestRenderer} from 'react-test-renderer';
import App from '../App';
import {readHandwritten} from '../src/chord';
import {DiagramView} from '../src/DiagramView';
import {replaceWord, writeChords, writeTempo, writeWords} from '../src/insert';
import {planChart, planSheet, writeChart} from '../src/insertChart';
import {findSectionNames, readPageLines, readSelection} from '../src/lasso';
import {isLoaded} from '../src/rhymes';
import {nameLine} from '../src/sections';
import {kindOf, lineOf, type SongLine} from '../src/song';

let mockTexts: string[] = [];
// A line under the chords that was read as lyrics.
let mockLyrics: string[] = [];
const mockRead = readHandwritten;
const mockKindOf = kindOf;
const mockClose = jest.fn();
let mockPath = '/Note/Song.note';
let mockFails = false;
// The button that was pressed: 300 in the lasso toolbar, 303 in that of the note, null for none.
let mockButton: number | null = 300;
// More lines of lyrics, or of chords that are only used as text. Null for one that could not be read.
let mockLines: (string | null)[] = [];
// The names of sections that a first look at the page finds, and what it reads after that.
let mockNames: string[] | Error = [];
let mockPage: SongLine[] = [];
// The lines of the selection, instead of those from the texts above.
let mockSongLines: SongLine[] | null = null;
// The folders that exist on the device.
const mockFolders = new Set<string>();
// What Perform listens to, to stop when the plugin goes away.
let mockLife: ((msg: {state: number}) => void) | null = null;
jest.mock('sn-plugin-lib', () => ({
  PluginManager: {
    registerPluginLifeListener: (listener: {
      onMsg: (msg: {state: number}) => void;
    }) => {
      mockLife = msg => listener.onMsg(msg);
      return {remove: () => (mockLife = null)};
    },
    // Like the SDK, which passes on a press that came before the listener.
    registerButtonListener: (listener: {
      onButtonPress: (event: {id: number}) => void;
    }) => {
      if (mockButton !== null) {
        listener.onButtonPress({id: mockButton});
      }
      return {remove: () => {}};
    },
    closePluginView: () => mockClose(),
    getPluginDirPath: async () => '/plugin/',
  },
  // Like the SDK's RTNFileModule.java.
  FileUtils: {
    exists: async (path: string) =>
      [...mockFolders].some(f => f === path || f.startsWith(`${path}/`)),
    makeDir: async (path: string) => !mockFails && !!mockFolders.add(path),
    deleteDir: async (path: string) => mockFolders.delete(path),
    listFiles: async (path: string) => {
      const found = [...mockFolders].filter(f => f.startsWith(`${path}/`));
      return found.length ? found.map(f => ({path: f, type: 0})) : null;
    },
  },
}));
jest.mock('../src/permissions', () => ({ensurePermission: async () => {}}));
let mockWriteFails = false;
jest.mock('../src/insert', () => ({
  writeChords: jest.fn(async () => {}),
  writeTempo: jest.fn(async () => {}),
  replaceWord: jest.fn(async () => {}),
  writeWords: jest.fn(async () => {
    if (mockWriteFails) {
      throw new Error('There is no room for the words.');
    }
  }),
}));
// Whether the page has room for a chart.
let mockHasRoom = true;
jest.mock('../src/insertChart', () => ({
  planChart: jest.fn(async (_chart, _diagrams, where) => ({
    isNew: where === 'new' || !mockHasRoom,
    pages: mockHasRoom ? [[]] : [[], []],
  })),
  // Draws it, so that it throws the same errors.
  planSheet: jest.fn(async (draw, where) => {
    const rows = draw(1728, 36);
    return {
      isNew: where === 'new' || !mockHasRoom,
      pages: [rows.flatMap((row: {strokes: unknown[]}) => row.strokes)],
    };
  }),
  writeChart: jest.fn(async () => {}),
}));
jest.mock('../src/lasso', () => ({
  openNotePath: async () => mockPath,
  readSelection: jest.fn(async () => {
    const wordsOf = (texts: string[]) =>
      texts.map(raw => ({
        raw,
        box: {},
        strokes: [`strokes of ${raw}`],
        ...mockRead(raw),
      }));
    const words = wordsOf(mockTexts);
    const texts = [
      ...[mockTexts, mockLyrics].filter(t => t.length).map(t => t.join(' ')),
      ...mockLines,
    ];
    if (texts.length === 0) {
      return null;
    }
    return {
      target: {notePath: mockPath},
      words,
      allWords: [...words, ...wordsOf(mockLyrics)],
      strokes: [`strokes of ${texts.join(' / ')}`],
      lines: texts.map(text => ({
        text,
        isChords:
          mockKindOf(text?.split(' ') ?? []) === 'chords' &&
          !!text?.split(' ').some(word => mockRead(word).chord),
      })),
      songLines:
        mockSongLines ??
        [['chords', mockTexts] as const, ['lyrics', mockLyrics] as const].map(
          ([kind, items]) => ({
            kind,
            items: items.map((text, i) => ({
              text,
              left: i * 100,
              right: i * 100 + 50,
            })),
            barLines: [],
          }),
        ),
    };
  }),
  findSectionNames: jest.fn(async () => {
    if (mockNames instanceof Error) {
      throw mockNames;
    }
    return mockNames;
  }),
  readPageLines: jest.fn(async () => mockPage),
  findWord: async (line: {text: string}, {position}: {position: number}) => [
    `word ${position} of ${line.text}`,
  ],
}));

let app: ReactTestRenderer;
const wait = () => new Promise<void>(resolve => setTimeout(resolve, 150));
async function open(...texts: string[]) {
  mockTexts = texts;
  await act(async () => {
    app = renderer.create(<App />);
  });
  await act(wait);
  // Each tab starts its work a moment after it opens.
  await act(wait);
  if (texts.length > 0) {
    await go('Chords');
    await act(wait);
  }
}
// Not in a tab that is hidden.
const isVisible = (node: renderer.ReactTestInstance | null): boolean =>
  !node ||
  ([node.props.style].flat().every(style => style?.display !== 'none') &&
    isVisible(node.parent));
const textOf = (node: renderer.ReactTestInstance) =>
  node
    .findAllByType(Text)
    .filter(isVisible)
    .map(t => [t.props.children].flat().join(''))
    .join(' ');
const press = (label: string) =>
  act(async () => {
    app.root
      .findAllByType(Pressable)
      .find(
        button =>
          isVisible(button) &&
          // The “?” in the corner is Support, not a chord that was not read.
          button.props.accessibilityLabel !== 'Support' &&
          // “A” is not “Add a bar”.
          (button.props.accessibilityRole === 'tab' || label.length === 1
            ? textOf(button).split(' ')[0] === label
            : textOf(button).startsWith(label)),
      )!
      .props.onPress();
    await wait();
  });
const LYRIC_TOOLS = [
  'My text',
  'Forms',
  'Rhyming Dictionary',
  'Thesaurus',
  'Themes',
];
/** Whether the tool with this name is on the screen. */
const isOpen = (title: string) => textOf(app.root).includes(`← Back ${title}`);
const openTab = () =>
  textOf(
    app.root
      .findAllByType(Pressable)
      .find(
        b =>
          b.props.accessibilityRole === 'tab' &&
          b.props.accessibilityState.selected,
      )!,
  );
/** Opens a tool with its tile. */
const go = async (title: string) => {
  const tab = LYRIC_TOOLS.includes(title) ? 'Text' : 'Music';
  if (openTab() !== tab) {
    await press(tab);
  }
  if (labels().includes('← Back')) {
    // The open tab goes to its tiles.
    await press(tab);
  }
  await press(title);
};
const openSetting = async (label: string) => {
  await go('Song settings');
  await press(label);
};
/** What Song settings says about one of them. */
const setting = async (label: string) => {
  await go('Song settings');
  return labels()
    .find(text => text.startsWith(label))!
    .slice(label.length + 1);
};
const visibleInput = () => app.root.findAllByType(TextInput).find(isVisible)!;
const type = (text: string) =>
  act(async () => visibleInput().props.onChangeText(text));
const inserted = () =>
  jest.mocked(writeChords).mock.calls[0][0].map(item => item.name);

const pick = (shape: string) =>
  act(async () =>
    app.root
      .findAllByType(Pressable)
      .find(
        button =>
          button.findAllByType(DiagramView)[0]?.props.shape.join() === shape,
      )!
      .props.onPress(),
  );
const shapes = () =>
  app.root.findAllByType(DiagramView).map(view => view.props.shape.join());
const isTicked = () =>
  app.root
    .findAllByType(Pressable)
    .find(button => button.props.accessibilityRole === 'checkbox')!.props
    .accessibilityState.checked;
const reopen = async (...texts: string[]) => {
  await act(() => app.unmount());
  await open(...texts);
};
const USUAL = '3,2,0,0,0,3';
const EASY = '3,2,0,0,3,3';
const BARRE = '3,5,5,4,3,3';

beforeEach(() => {
  jest.clearAllMocks();
  mockFolders.clear();
  mockPath = '/Note/Song.note';
  mockFails = false;
  mockButton = 300;
  mockWriteFails = false;
  mockLyrics = [];
  mockLines = [];
  mockTexts = [];
  mockHasRoom = true;
  mockNames = [];
  mockPage = [];
  mockSongLines = null;
});
afterEach(() => act(() => app.unmount()));

test('inserts what was read, and closes', async () => {
  await open('C', 'Am7', 'hello');
  expect(textOf(app.root)).toContain('Not a chord: “hello”');
  await press('Insert');
  expect(inserted()).toEqual(['C', 'Am7']);
  expect(mockClose).toHaveBeenCalled();
});

test('asks about a guess, and lets the user correct it', async () => {
  await open('67', 'C');
  expect(textOf(app.root)).toContain('Is this right?');
  await press('G7');
  await type('nonsense');
  await press('Use this chord');
  expect(textOf(app.root)).toContain('does not know this chord');
  await type('gm7');
  await press('Use this chord');
  await press('Insert');
  expect(inserted()).toEqual(['Gm7', 'C']);
});

test('lets the user choose another shape for one chord', async () => {
  await open('G', 'G');
  await press('G');
  expect(textOf(app.root)).toContain('Tap the shape to use for G.');
  await pick(EASY);
  await press('Use this shape');
  expect(mockFolders.size).toBe(0);
  await press('Insert');
  expect(
    jest.mocked(writeChords).mock.calls[0][0].map(item => item.shape),
  ).toEqual([
    [3, 2, 0, 0, 3, 3],
    [3, 2, 0, 0, 0, 3],
  ]);
});

test('remembers a default shape for the note', async () => {
  await open('G', 'C', 'G');
  await press('G');
  expect(isTicked()).toBe(false);
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  // The other G follows.
  expect(shapes()).toEqual([EASY, '-1,3,2,0,1,0', EASY]);

  await reopen('G');
  expect(shapes()).toEqual([EASY]);

  mockPath = '/Note/Other.note';
  await reopen('G');
  expect(shapes()).toEqual([USUAL]);
});

test('uses the default for a corrected name', async () => {
  await open('G');
  await press('G');
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  await reopen('hello');
  await press('?');
  await type('G');
  await press('Use this chord');
  expect(shapes()).toEqual([EASY]);
});

test('allows another shape than the default, and keeps the default', async () => {
  await open('G', 'G');
  await press('G');
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  await press('G');
  expect(isTicked()).toBe(true);
  await pick(BARRE);
  expect(isTicked()).toBe(false);
  await press('Use this shape');
  expect(shapes()).toEqual([BARRE, EASY]);
  await reopen('G');
  expect(shapes()).toEqual([EASY]);
});

test('replaces and removes a default', async () => {
  await open('G', 'G');
  for (const shape of [EASY, BARRE]) {
    await press('G');
    // Ticking first works, too.
    if (isTicked()) {
      await pick(USUAL);
    }
    await press('Default for G');
    await pick(shape);
    await press('Use this shape');
    expect(shapes()).toEqual([shape, shape]);
    expect(mockFolders.size).toBe(1);
  }
  await press('G');
  await press('Default for G');
  await press('Use this shape');
  expect(shapes()).toEqual([BARRE, USUAL]);
  expect(mockFolders.size).toBe(0);
});

test('says so if the default cannot be saved, and still uses the shape', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFails = true;
  await open('G', 'G');
  await press('G');
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  expect(textOf(app.root)).toContain('could not be changed');
  expect(shapes()).toEqual([EASY, USUAL]);
});

const tuning = () => setting('Tuning');

test('remembers the tuning of the note', async () => {
  await open('D', 'hello');
  expect(await tuning()).toBe('Standard');
  expect(shapes()).toEqual(['-1,-1,0,2,3,2']);
  await openSetting('Tuning');
  await press('Drop D');
  await press('Use this tuning');
  expect(await tuning()).toBe('Drop D');
  expect(shapes()).toEqual(['0,0,0,2,3,2']);

  await reopen('D');
  expect(await tuning()).toBe('Drop D');
  expect(shapes()).toEqual(['0,0,0,2,3,2']);
  await go('Chords');
  await press('Insert');
  expect(
    jest.mocked(writeChords).mock.calls[0][0].map(item => item.shape),
  ).toEqual([[0, 0, 0, 2, 3, 2]]);

  mockPath = '/Note/Other.note';
  await reopen('D');
  expect(await tuning()).toBe('Standard');

  mockPath = '/Note/Song.note';
  await reopen('D');
  await openSetting('Tuning');
  await press('Standard');
  await press('Use this tuning');
  expect(shapes()).toEqual(['-1,-1,0,2,3,2']);
  expect(mockFolders.size).toBe(0);
});

const labels = () =>
  app.root.findAllByType(Pressable).filter(isVisible).map(textOf);
const labelsFrom = (prefix: string) =>
  app.root
    .findAllByType(Pressable)
    .filter(isVisible)
    .map(b => b.props.accessibilityLabel as string | undefined)
    .filter((name): name is string => !!name?.startsWith(prefix));
/** The shapes to choose from for a chord in a bar, as their names. */
const shapeButtons = () => labelsFrom('Shape ');
const selectedShape = () =>
  app.root
    .findAllByType(Pressable)
    .filter(isVisible)
    .find(
      b =>
        b.props.accessibilityLabel?.startsWith('Shape ') &&
        b.props.accessibilityState?.selected,
    )?.props.accessibilityLabel;
/** Whether the screen of a bar is open. */
const isOpenBar = () => labelsFrom('Strum 1:').length > 0;
/** The shapes of the chords of the open bar, named as on the chord screen. */
const barDiagrams = () =>
  app.root
    .findAllByType(Pressable)
    .filter(
      b =>
        isVisible(b) &&
        / at eighth note \d+$/.test(b.props.accessibilityLabel ?? ''),
    )
    .map(b => {
      const view = b.findAll(
        n =>
          typeof n.props.shape !== 'undefined' && Array.isArray(n.props.shape),
      )[0];
      return `Shape ${(view.props.shape as number[]).join(' ')}`;
    });

test('remembers the instrument of the note, with its own shapes', async () => {
  await open('C');
  expect(await setting('Instrument')).toBe('Guitar');
  await openSetting('Instrument');
  await press('Ukulele');
  await press('Cancel');
  expect(shapes()).toEqual(['-1,3,2,0,1,0']);
  await openSetting('Instrument');
  await press('Ukulele');
  await press('Use this instrument');
  expect(shapes()).toEqual(['0,0,0,3']);

  await go('Chords');
  await press('C');
  await pick('5,4,3,3');
  await press('Default for C');
  await press('Use this shape');
  await openSetting('Tuning');
  expect(textOf(app.root)).toContain('Ukulele: how is it tuned');
  await press('D tuning');
  await press('Use this tuning');

  await reopen('C');
  expect(await setting('Instrument')).toBe('Ukulele');
  expect(await tuning()).toBe('D tuning');
  await openSetting('Tuning');
  await press('Standard');
  await press('Use this tuning');
  expect(shapes()).toEqual(['5,4,3,3']);
  await go('Chords');
  await press('Insert');
  expect(
    jest.mocked(writeChords).mock.calls[0][0].map(item => item.shape),
  ).toEqual([[5, 4, 3, 3]]);

  await reopen('C');
  await openSetting('Instrument');
  await press('Guitar');
  await press('Use this instrument');
  expect(await tuning()).toBe('Standard');
  expect(shapes()).toEqual(['-1,3,2,0,1,0']);
});

test('remembers the tempo of the note', async () => {
  await open('C');
  await openSetting('Tempo');
  for (const wrong of ['', '5', '999']) {
    await type(wrong);
    await press('Use this tempo');
    expect(textOf(app.root)).toContain('whole number from 20 to 300');
  }
  await type('96');
  await press('+');
  await press('Use this tempo');
  expect(await setting('Tempo')).toBe('97 BPM');

  await reopen('C');
  await openSetting('Tempo');
  await press('Remove the tempo');
  expect(await setting('Tempo')).toBe('Not set');
  expect(mockFolders.size).toBe(0);
});

test('remembers the time signature of the note, for any instrument', async () => {
  await open('C');
  await openSetting('Time signature');
  await press('6/8');
  await press('Cancel');
  expect(await setting('Time signature')).toBe('Not set');
  await openSetting('Time signature');
  await press('6/8');
  await press('Use this time signature');
  expect(await setting('Time signature')).toBe('6/8');
  await openSetting('Instrument');
  await press('Ukulele');
  await press('Use this instrument');
  expect(await setting('Time signature')).toBe('6/8');

  mockPath = '/Note/Other.note';
  await reopen('C');
  expect(await setting('Time signature')).toBe('Not set');
  mockPath = '/Note/Song.note';
  await reopen('C');
  await openSetting('Time signature');
  await press('Remove the time signature');
  expect(await setting('Time signature')).toBe('Not set');
});

test('says so if the time signature cannot be saved, and still shows it', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFails = true;
  await open('C');
  await openSetting('Time signature');
  await press('3/4');
  await press('Use this time signature');
  expect(textOf(app.root)).toContain('time signature could not be saved');
  expect(await setting('Time signature')).toBe('3/4');
});

test('writes the tempo over the first chord, and remembers it', async () => {
  await open('hello', 'C', 'G');
  await openSetting('Tempo');
  await type('5');
  await press('Write it into the note');
  expect(textOf(app.root)).toContain('whole number from 20 to 300');
  expect(writeTempo).not.toHaveBeenCalled();

  await type('96');
  jest.mocked(writeTempo).mockRejectedValueOnce(new Error('No room.'));
  await press('Write it into the note');
  expect(textOf(app.root)).toContain('No room.');
  expect(mockClose).not.toHaveBeenCalled();
  expect(mockFolders.size).toBe(0);

  await press('Write it into the note');
  const [tempo, time, chords] = jest.mocked(writeTempo).mock.calls[1];
  expect(tempo).toBe(96);
  expect(time).toBeNull();
  expect(chords.map(chord => chord.name)).toEqual(['C', 'G']);
  expect(writeChords).not.toHaveBeenCalled();
  expect(mockClose).toHaveBeenCalled();

  await reopen('C');
  expect(await setting('Tempo')).toBe('96 BPM');
});

test('writes the time signature with the tempo', async () => {
  await open('C');
  await openSetting('Time signature');
  await press('6/8');
  await press('Use this time signature');
  await openSetting('Tempo');
  expect(textOf(app.root)).toContain('6/8 and the tempo');
  await press('Write it into the note');
  expect(jest.mocked(writeTempo).mock.calls[0].slice(0, 2)).toEqual([
    120,
    '6/8',
  ]);
});

test('does not write the tempo while transposing or without a chord', async () => {
  await open('G');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  await openSetting('Tempo');
  expect(labels()).not.toContain('Write it into the note');
  await reopen('hello');
  await openSetting('Tempo');
  expect(labels()).not.toContain('Write it into the note');
});

test('says so if the tempo cannot be saved, and still shows it', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFails = true;
  await open('C');
  await openSetting('Tempo');
  await press('Use this tempo');
  expect(textOf(app.root)).toContain('The tempo could not be saved');
  expect(await setting('Tempo')).toBe('120 BPM');
});

test('lets the user tune single strings, within limits', async () => {
  const tune = (name: string) =>
    act(async () =>
      app.root
        .findAllByType(Pressable)
        .find(button => button.props.accessibilityLabel === name)!
        .props.onPress(),
    );
  await open('C');
  await openSetting('Tuning');
  for (let i = 0; i < 4; i++) {
    await tune('String 6 down');
  }
  await tune('String 1 up');
  await press('Use this tuning');
  expect(await tuning()).toBe('C A D G B F');
  await openSetting('Tuning');
  for (let i = 0; i < 9; i++) {
    await tune('String 6 down');
  }
  await press('Use this tuning');
  expect(await tuning()).toBe('A A D G B F');
});

test('does not change the tuning without a confirmation', async () => {
  await open('D');
  await openSetting('Tuning');
  await press('Drop D');
  await press('Cancel');
  expect(await tuning()).toBe('Standard');
  expect(mockFolders.size).toBe(0);
});

test('keeps the default shapes of each tuning apart', async () => {
  await open('G');
  await press('G');
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  await openSetting('Tuning');
  await press('Open G');
  await press('Use this tuning');
  expect(shapes()).toEqual(['-1,0,0,0,0,0']);
  await go('Chords');
  await press('G');
  expect(isTicked()).toBe(false);
  await pick('5,0,0,0,0,0');
  await press('Default for G');
  await press('Use this shape');

  await reopen('G');
  expect(shapes()).toEqual(['5,0,0,0,0,0']);
  await openSetting('Tuning');
  await press('Standard');
  await press('Use this tuning');
  expect(shapes()).toEqual([EASY]);
});

test('says so if the tuning cannot be saved, and still uses it', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFails = true;
  await open('D');
  await openSetting('Tuning');
  await press('Drop D');
  await press('Use this tuning');
  expect(textOf(app.root)).toContain('could not be saved');
  expect(shapes()).toEqual(['0,0,0,2,3,2']);
});

const transpose = async (name: string, times: number) => {
  await press('Transpose');
  for (let i = 0; i < times; i++) {
    await act(async () =>
      app.root
        .findAllByType(Pressable)
        .find(button => button.props.accessibilityLabel === name)!
        .props.onPress(),
    );
  }
};
const written = () => jest.mocked(writeChords).mock.calls[0][0];

test('replaces the names with transposed ones', async () => {
  await open('G', 'hello', 'C');
  await transpose('One semitone up', 2);
  expect(textOf(app.root)).toContain('2 semitones up');
  expect(textOf(app.root)).toContain('G → A');
  await press('Use these chords');
  expect(textOf(app.root)).toContain('C → D');
  expect(textOf(app.root)).toContain('undo does not bring');
  expect(textOf(app.root)).toContain('not read stay as they are');
  expect(shapes()).toEqual(['-1,0,2,2,2,0', '-1,-1,0,2,3,2']);
  expect(writeChords).not.toHaveBeenCalled();
  await press('Replace names');
  expect(written()).toEqual([
    {name: 'A', box: {}, shape: null, old: ['strokes of G']},
    {name: 'D', box: {}, shape: null, old: ['strokes of C']},
  ]);
  expect(mockClose).toHaveBeenCalled();
});

test('adds diagrams for the transposed chords', async () => {
  await open('G', 'C');
  await transpose('One semitone down', 2);
  await press('Use these chords');
  await press('G → F');
  await press('Ignore');
  await press('Replace names and add diagrams');
  expect(written()).toEqual([
    {
      name: 'Bb',
      box: {},
      shape: [-1, 1, 3, 3, 3, 1],
      old: ['strokes of C'],
    },
  ]);
});

test('does not replace names without transposing', async () => {
  await open('G');
  await transpose('One semitone up', 3);
  await press('Cancel');
  expect(textOf(app.root)).not.toContain('Replace');
  // A whole octave.
  await transpose('One semitone up', 12);
  expect(textOf(app.root)).toContain('Not transposed');
  await press('Use these chords');
  await press('Insert');
  expect(written()).toMatchObject([{name: 'G', old: null}]);
});

test('corrects the original name of a transposed chord', async () => {
  await open('67');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  await press('G7 → A7');
  expect(textOf(app.root)).toContain('before transposing');
  expect(app.root.findByType(TextInput).props.value).toBe('G7');
  await type('C7');
  await press('Use this chord');
  expect(textOf(app.root)).toContain('C7 → D7');
  await press('Replace names');
  expect(inserted()).toEqual(['D7']);
});

test('starts without transposing each time', async () => {
  await open('G');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  await reopen('A');
  expect(textOf(app.root)).not.toContain('→');
});

test('saves the default shape for the transposed chord', async () => {
  await open('F');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  await press('F → G');
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  await reopen('F', 'G');
  expect(shapes()).toEqual(['1,3,3,2,1,1', EASY]);
});

const key = () => setting('Key signature');
const pickKey = (name: string) =>
  act(async () =>
    app.root
      .findAllByType(Pressable)
      .filter(button => button.props.accessibilityLabel === name)
      .pop()!
      .props.onPress(),
  );

test('finds the key, and shows what each chord does in it', async () => {
  await open('G', 'D7', 'Em', 'C');
  expect(await key()).toBe('Not set. Your chords suggest G major');
  await openSetting('Key signature');
  expect(textOf(app.root)).toContain('The chords suggest G major');
  expect(textOf(app.root)).toContain('D7 V7 Em vi C IV');
  expect(textOf(app.root)).not.toContain('Let Bard find');
  await pickKey('E minor');
  expect(textOf(app.root)).toContain('G III D7 VII7 Em i C VI');
  await press('Cancel');
  expect(await key()).toBe('Not set. Your chords suggest G major');
  expect(mockFolders.size).toBe(0);
});

test('remembers the key that the user chose, until they remove it', async () => {
  await open('G', 'D', 'Em', 'C');
  await openSetting('Key signature');
  await pickKey('D major');
  await press('Use this key');
  expect(await key()).toContain('D major,');

  mockPath = '/Note/Other.note';
  await reopen('G', 'D', 'Em', 'C');
  expect(await key()).toBe('Not set. Your chords suggest G major');

  mockPath = '/Note/Song.note';
  await reopen('G', 'D', 'Em', 'C');
  expect(await key()).toContain('D major,');
  await openSetting('Key signature');
  expect(textOf(app.root)).toContain(
    'You chose D major. The chords suggest G major',
  );
  await press('Let Bard find the key');
  expect(await key()).toBe('Not set. Your chords suggest G major');
  expect(mockFolders.size).toBe(0);
});

test('moves the key with the names, but only once they are replaced', async () => {
  await open('G', 'D', 'Em', 'C');
  await openSetting('Key signature');
  await pickKey('E minor');
  await press('Use this key');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  expect(await key()).toContain('F# minor,');

  await reopen('G', 'D', 'Em', 'C');
  expect(await key()).toContain('E minor,');
  // A key that is chosen after transposing is saved for the names in the note.
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  await openSetting('Key signature');
  await pickKey('A major');
  await press('Use this key');
  expect(await key()).toContain('A major,');
  await reopen('G', 'D', 'Em', 'C');
  expect(await key()).toContain('G major,');

  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  await press('Replace names');
  await reopen('A', 'E', 'F#m', 'D');
  expect(await key()).toContain('A major,');
});

test('keeps the key if replacing the names fails', async () => {
  await open('G', 'C', 'D');
  await openSetting('Key signature');
  await press('Use this key');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  jest.mocked(writeChords).mockRejectedValueOnce(new Error('No room.'));
  await press('Replace names');
  expect(textOf(app.root)).toContain('No room.');
  expect(await key()).toContain('A major,');
  await reopen('G', 'C', 'D');
  expect(await key()).toContain('G major,');
});

test('says so if the key cannot be saved, and still uses it', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFails = true;
  await open('G', 'C');
  await openSetting('Key signature');
  expect(textOf(app.root)).toContain('rough guess');
  await pickKey('C minor');
  await press('Use this key');
  expect(textOf(app.root)).toContain('could not be saved');
  expect(await key()).toContain('C minor,');
});

test('finds the key only from the chords that are used', async () => {
  await open('C', 'hello');
  expect(await key()).toBe('Not set. Your chords suggest C major');
  await go('Chords');
  await press('C');
  await press('Ignore');
  expect(await key()).toBe('Not set');
});

test('suggests what comes next, and writes it after the last chord', async () => {
  await open('G', 'D', 'C', 'hello');
  await press('What comes next?');
  expect(textOf(app.root)).toContain('What could come after C?');
  expect(textOf(app.root)).toContain('G major, which is a guess');
  await press('B7');
  expect(textOf(app.root)).toContain('B7 after C');
  expect(shapes()).toEqual(['-1,2,1,2,0,2']);
  expect(writeChords).not.toHaveBeenCalled();
  await press('Add B7');
  expect(written()).toMatchObject([
    {name: 'B7', shape: null, old: null, after: {strokes: ['strokes of C']}},
  ]);
  expect(mockClose).toHaveBeenCalled();
});

test('uses the chosen key and the default shape for ideas', async () => {
  await open('C', 'G');
  await press('G');
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  await openSetting('Key signature');
  await pickKey('F major');
  await press('Use this key');
  await go('Chords');
  await press('What comes next?');
  expect(textOf(app.root)).toContain('These ideas are for F major.');
  await press('← Back');
  await press('G');
  await press('Ignore');
  await press('What comes next?');
  expect(textOf(app.root)).toContain('after C?');
  await press('G7');
  await press('Cancel');
  await press('Gm');
  await press('Add it with a diagram');
  expect(written()).toMatchObject([
    {name: 'Gm', shape: [3, 5, 5, 3, 3, 3], old: null},
  ]);
});

test('replaces a chord with another one', async () => {
  await open('G', 'C');
  await press('C');
  await press('Other chords instead');
  await press('Cadd9');
  // It goes into the list, and not yet into the note.
  await press('Use Cadd9');
  expect(textOf(app.root)).toContain('C → Cadd9');
  expect(textOf(app.root)).toContain('undo does not bring it back');
  expect(writeChords).not.toHaveBeenCalled();
  expect(labels()).not.toContain('Insert');
  expect(labels()).not.toContain('What comes next?');
  // The G stays as it is.
  await press('Replace names');
  expect(written()).toEqual([
    {name: 'Cadd9', box: {}, shape: null, old: ['strokes of C']},
  ]);
});

test('keeps other chords through changes, and goes back to the old one', async () => {
  await open('G', 'C');
  await press('C');
  await press('Other chords instead');
  await press('Cadd9');
  await press('Use Cadd9');
  // Again, the ideas are for the chord in the note.
  await press('C → Cadd9');
  await press('Other chords instead');
  expect(textOf(app.root)).toContain('instead of C?');
  await press('← Back');
  await transpose('One semitone up', 2);
  expect(textOf(app.root)).toContain('C → Dadd9');
  await press('Use these chords');
  await press('Replace names and add diagrams');
  expect(written()).toMatchObject([
    {name: 'A', old: ['strokes of G']},
    {name: 'Dadd9', old: ['strokes of C']},
  ]);

  await reopen('G', 'C');
  await press('C');
  await press('Other chords instead');
  await press('Cadd9');
  await press('Use Cadd9');
  await press('C → Cadd9');
  await press('Go back to C');
  expect(textOf(app.root)).not.toContain('→');
  expect(shapes()).toEqual([USUAL, '-1,3,2,0,1,0']);
  expect(labels()).toContain('Insert');
});

test('keeps the idea if there is no room for it', async () => {
  jest.mocked(writeChords).mockRejectedValueOnce(new Error('No room.'));
  await open('C');
  await press('What comes next?');
  await press('F');
  await press('Add it with a diagram');
  expect(textOf(app.root)).toContain('No room.');
  expect(mockClose).not.toHaveBeenCalled();
  await press('Add F');
  expect(inserted()).toEqual(['F']);
  expect(mockClose).toHaveBeenCalled();
});

test('has no ideas while the chords are transposed, or without chords', async () => {
  await open('G', 'C');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  expect(textOf(app.root)).not.toContain('What comes next?');
  await press('G → A');
  expect(textOf(app.root)).not.toContain('Other chords instead');
  await reopen('hello');
  expect(textOf(app.root)).not.toContain('What comes next?');
});

const fret = (name: string) =>
  act(async () =>
    app.root
      .findAllByType(Pressable)
      .find(button => button.props.accessibilityLabel === name)!
      .props.onPress(),
  );

/** The best one for these chords is on fret 1. */
const useFret3 = async () => {
  await openSetting('Capo');
  await act(wait);
  expect(textOf(app.root)).toContain('Capo: fret 1');
  await fret('One fret up');
  await fret('One fret up');
  await press('Use this capo');
};

test('finds a capo, and draws the shapes to play with it', async () => {
  await open('Bb', 'F', 'Gm', 'Eb');
  await openSetting('Capo');
  await act(wait);
  expect(textOf(app.root)).toContain('Capo: fret 3 G D Em C No barre chords');
  expect(textOf(app.root)).toContain('Bb → G');
  await press('Use this capo');
  expect(await key()).toBe('Not set. Your chords suggest Bb major');
  await go('Chords');
  expect(textOf(app.root)).toContain('Bb Play G');
  expect(shapes()[0]).toBe(USUAL);

  // It is remembered, and the names stay.
  await reopen('Bb');
  expect(shapes()).toEqual([USUAL]);
  await press('Insert');
  expect(written()).toMatchObject([
    {name: 'Bb', shape: [3, 2, 0, 0, 0, 3], old: null},
  ]);

  mockPath = '/Note/Other.note';
  await reopen('Bb');
  expect(textOf(app.root)).not.toContain('Play G');
});

test('lets the user choose any fret up to 7, or no capo', async () => {
  await open('G', 'C', 'D');
  await openSetting('Capo');
  await act(wait);
  expect(textOf(app.root)).toContain('No capo makes these chords much easier');
  await fret('One fret down');
  expect(textOf(app.root)).toContain('Use no capo');
  for (let i = 0; i < 9; i++) {
    await fret('One fret up');
  }
  expect(textOf(app.root)).toContain('G → C');
  await press('Use this capo');
  expect(textOf(app.root)).toContain('Capo Fret 7');
  await openSetting('Capo');
  await act(wait);
  for (let i = 0; i < 7; i++) {
    await fret('One fret down');
  }
  await press('Use no capo');
  expect(shapes()[0]).toBe(USUAL);
  expect(mockFolders.size).toBe(0);
});

test('shares default shapes between a chord and the one it is played as', async () => {
  await open('G');
  await press('G');
  await pick(EASY);
  await press('Default for G');
  await press('Use this shape');
  await reopen('Bb', 'Bb');
  await useFret3();
  expect(shapes()).toEqual([EASY, EASY]);
  await go('Chords');
  await press('Bb');
  expect(textOf(app.root)).toContain('play G for Bb');
  expect(isTicked()).toBe(true);
  await pick(BARRE);
  await press('Default for G');
  await press('Use this shape');
  expect(shapes()).toEqual([BARRE, BARRE]);
  await reopen('G');
  // The capo is still there, so a G is played as an E.
  expect(textOf(app.root)).toContain('Play E');
});

test('keeps the capo for transposed chords and for ideas', async () => {
  await open('Bb', 'F');
  await useFret3();
  await go('Chords');
  await press('What comes next?');
  await press('Eb');
  expect(textOf(app.root)).toContain('Play C');
  await press('Add it with a diagram');
  expect(written()).toMatchObject([{name: 'Eb', shape: [-1, 3, 2, 0, 1, 0]}]);
  await reopen('Bb', 'F');
  await go('Chords');
  await transpose('One semitone up', 2);
  await press('Use these chords');
  expect(textOf(app.root)).toContain('Bb → C Play A');
});

test('says so if the capo cannot be saved, and still uses it', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFails = true;
  await open('Bb');
  await useFret3();
  expect(textOf(app.root)).toContain('capo could not be saved');
  expect(shapes()).toEqual([USUAL]);
});

test('corrects a name from the shapes', async () => {
  await open('C');
  await press('C');
  await press('Correct the name');
  await type('Cm');
  await press('Use this chord');
  await press('Insert');
  expect(inserted()).toEqual(['Cm']);
});

test('suggests chords for a misread name, and remembers the correction', async () => {
  await open('n', 'C');
  await press('?');
  expect(textOf(app.root)).toContain('Read as “n”');
  expect(textOf(app.root)).toContain('Is it one of these?');
  expect(labels()).toEqual(expect.arrayContaining(['C', 'F', 'G']));
  await type('A');
  await press('Use this chord');
  expect(textOf(app.root)).toContain('A');
  act(() => app.unmount());

  // The next time, and also in another note.
  mockPath = '/Note/Other.note';
  await open('n', 'C');
  expect(textOf(app.root)).toContain('Is this right?');
  await press('A');
  expect(textOf(app.root)).toContain('because you corrected it before');
  await press('F');
  await press('Insert');
  expect(inserted()).toEqual(['F', 'C']);
  act(() => app.unmount());
  await open('n');
  expect(textOf(app.root)).toContain('F');
});

test('ignores words that are not chords, and hides them', async () => {
  await open('C', 'G');
  const isCard = (name: string) =>
    labels().some(label => label === name || label.startsWith(`${name} `));
  expect(isCard('C')).toBe(true);
  await press('C');
  await press('Ignore');
  expect(isCard('C')).toBe(false);
  expect(isCard('G')).toBe(true);
  await press('Insert');
  expect(inserted()).toEqual(['G']);
});

test('keeps the chords if inserting fails', async () => {
  jest.mocked(writeChords).mockRejectedValueOnce(new Error('No room.'));
  await open('C');
  await press('Insert');
  expect(textOf(app.root)).toContain('No room.');
  expect(mockClose).not.toHaveBeenCalled();
});

test('does not offer to insert nothing', async () => {
  await open('hello');
  expect(textOf(app.root)).not.toContain('Insert');
});

const hasTabs = () =>
  app.root
    .findAllByType(Pressable)
    .some(b => b.props.accessibilityRole === 'tab');

describe('rhymes', () => {
  const rhymesFor = async (text: string) => {
    mockLines = [text];
    await act(async () => {
      app = renderer.create(<App />);
    });
    await act(wait);
    await go('Rhyming Dictionary');
    // Loading the dictionary takes a moment.
    await act(
      () =>
        new Promise<void>(resolve =>
          setTimeout(resolve, isLoaded() ? 400 : 1500),
        ),
    );
    // The lookup starts once the tab is there.
    await act(wait);
  };

  test('shows rhymes for the last word', async () => {
    await rhymesFor('I walk alone tonight');
    const text = textOf(app.root);
    expect(text).toContain('Rhymes for “tonight”');
    expect(text).toContain('Perfect');
    expect(text).toContain('light');
  });

  test('switches to another word of the selection', async () => {
    await rhymesFor('in my heart');
    await press('heart');
    await press('my');
    await act(wait);
    expect(textOf(app.root)).toContain('Rhymes for “my”');
  });

  test('lets the user type a word', async () => {
    await rhymesFor('');
    expect(textOf(app.root)).toContain('could not read a word');
    await type('fire');
    await press('Find rhymes');
    await act(wait);
    const text = textOf(app.root);
    expect(text).toContain('Rhymes for “fire”');
    expect(text).toContain('How do you say “fire”?');
  });

  // All text in order, also text inside text, as in the lists of rhymes.
  const screenText = () => {
    const parts: string[] = [];
    const walk = (node: unknown) => {
      const element = node as {type?: string; children?: unknown} | null;
      if (typeof node === 'string') {
        parts.push(node);
      } else if (Array.isArray(node)) {
        node.forEach(walk);
      } else if (element?.children) {
        walk(element.children);
        if (element.type !== 'Text') {
          parts.push(' ');
        }
      }
    };
    walk(app.toJSON());
    return parts.join('');
  };

  // A word in a list of rhymes, which is text to tap.
  const tapWord = (word: string) =>
    act(async () => {
      app.root
        .findAll(
          node =>
            node.type === Text &&
            node.props.onPress &&
            node.props.children === word,
        )[0]
        .props.onPress();
    });

  test('adds the chosen rhymes to the note', async () => {
    await rhymesFor('night');
    expect(screenText()).not.toContain('Chosen');
    await tapWord('light');
    await tapWord('bright');
    await tapWord('fight');
    await tapWord('bright');
    expect(screenText()).toContain('Chosen: light, fight');
    await press('Add to the note');
    expect(jest.mocked(writeWords)).toHaveBeenCalledWith(
      ['light', 'fight'],
      ['strokes of night'],
      {notePath: mockPath},
    );
    expect(mockClose).toHaveBeenCalled();
  });

  test('keeps the chosen rhymes if adding fails', async () => {
    mockWriteFails = true;
    await rhymesFor('night');
    await tapWord('light');
    await press('Add to the note');
    const text = screenText();
    expect(text).toContain('There is no room for the words.');
    expect(text).toContain('Chosen: light');
    expect(mockClose).not.toHaveBeenCalled();
    await press('Clear');
    expect(screenText()).not.toContain('Chosen');
  });

  const buttons = () => app.root.findAllByType(Pressable).map(textOf);

  test('replaces the word with a single rhyme, and keeps its comma', async () => {
    await rhymesFor('call my mother, now');
    await press('mother');
    await act(wait);
    await tapWord('brother');
    expect(buttons()).toContain('Add to the note');
    await press('Replace “mother”');
    expect(jest.mocked(replaceWord)).toHaveBeenCalledWith(
      'brother,',
      {text: 'mother,', strokes: ['word 2 of call my mother, now']},
      {notePath: mockPath},
    );
    expect(jest.mocked(writeWords)).not.toHaveBeenCalled();
    expect(mockClose).toHaveBeenCalled();
  });

  test('replaces only with a single rhyme, and only a word of the selection', async () => {
    await rhymesFor('all night');
    const canReplace = () => buttons().some(b => b.startsWith('Replace'));
    await tapWord('light');
    expect(canReplace()).toBe(true);
    await tapWord('bright');
    expect(canReplace()).toBe(false);
    await tapWord('bright');
    expect(canReplace()).toBe(true);
    await type('kite');
    await press('Find rhymes');
    await act(wait);
    expect(canReplace()).toBe(false);
  });

  test('says which one it replaces if a word is there twice', async () => {
    await rhymesFor('night after night');
    await tapWord('light');
    expect(screenText()).toContain('2 times. Only the last one is replaced.');
    await press('Replace');
    expect(jest.mocked(replaceWord).mock.calls[0][1].strokes).toEqual([
      'word 2 of night after night',
    ]);
  });

  test('keeps the chosen rhyme if replacing fails', async () => {
    jest
      .mocked(replaceWord)
      .mockRejectedValueOnce(new Error('There is no room there.'));
    await rhymesFor('night');
    await tapWord('light');
    await press('Replace');
    expect(screenText()).toContain('There is no room there.');
    expect(screenText()).toContain('Chosen: light');
    expect(mockClose).not.toHaveBeenCalled();
  });

  const option = (name: string) =>
    app.root
      .findAllByType(Pressable)
      .find(button => button.props.accessibilityLabel === name);
  const choose = (name: string) =>
    act(async () => option(name)!.props.onPress());
  const isChosen = (name: string) =>
    option(name)!.props.accessibilityState.checked;
  // The rhymes on the screen.
  const listed = () =>
    app.root
      .findAll(node => node.type === Text && node.props.onPress)
      .map(node => node.props.children);

  test('shows only the kind and the number of syllables that are chosen', async () => {
    await rhymesFor('night');
    expect(isChosen('Rhyme: Perfect')).toBe(true);
    expect(isChosen('Syllables: 1')).toBe(true);
    expect(listed()).toContain('light');
    expect(listed()).not.toContain('tonight');
    await choose('Syllables: 2');
    expect(listed()).toContain('tonight');
    expect(listed()).not.toContain('light');
    await choose('Syllables: 1');
    await choose('Rhyme: Same vowels');
    expect(isChosen('Rhyme: Perfect')).toBe(false);
    expect(listed()).not.toContain('light');
    await press('Show all');
    expect(listed()).toContain('drive');
    // Only for a word that is stressed before its end.
    expect(option('Rhyme: End of word')).toBeUndefined();
  });

  test('keeps the choice for the next word, or takes the closest', async () => {
    await rhymesFor('yesterday night');
    await choose('Syllables: 2');
    await press('yesterday');
    await act(wait);
    // It has no perfect rhymes.
    expect(isChosen('Rhyme: End of word')).toBe(true);
    expect(isChosen('Syllables: 2')).toBe(true);
    expect(listed()).toContain('away');
    await press('night');
    await act(wait);
    expect(isChosen('Rhyme: Perfect')).toBe(true);
    expect(listed()).toContain('tonight');
  });

  test('keeps chosen rhymes when the list changes', async () => {
    await rhymesFor('night');
    await tapWord('light');
    await choose('Syllables: 2');
    await tapWord('tonight');
    expect(screenText()).toContain('Chosen: light, tonight');
  });

  test('says where there are rhymes if a choice has none', async () => {
    await rhymesFor('mother');
    expect(isChosen('Syllables: 2')).toBe(true);
    await choose('Syllables: 1');
    expect(screenText()).toContain(
      'no rhymes of this kind with 1 syllable. There are some with 2',
    );
  });

  test('says why words are missing, and shows them on request', async () => {
    // Different words with two letters, such as "ab" and "ba".
    const letters = [...'abcdefg'];
    const words = letters.flatMap(x => letters.map(y => x + y)).slice(0, 42);
    await rhymesFor(`zero ${words.join(' ')}`);
    expect(screenText()).toContain('only the last 40 different words');
    expect(screenText()).toContain('3 more are not shown.');
    expect(buttons()).not.toContain('zero');
    await press('Show all words');
    expect(buttons()).toContain('zero');
    expect(screenText()).toContain('all the words of your selection');
  });

  test('does not explain anything if all words are there', async () => {
    await rhymesFor('all night');
    expect(screenText()).not.toContain('To save space');
    expect(screenText()).not.toContain('left out');
  });

  test('shows the credits', async () => {
    await rhymesFor('night');
    await press('i');
    expect(textOf(app.root)).toContain('Harley Pellowe');
    expect(textOf(app.root)).not.toContain('Rhymes for “night”');
    expect(textOf(app.root)).toContain('CMU Pronouncing Dictionary');
    expect(textOf(app.root)).toContain('Carnegie Mellon University');
    await press('← Back');
    expect(textOf(app.root)).toContain('Rhymes for “night”');
  });

  test('shows where to report bugs, and closes again with the same button', async () => {
    await rhymesFor('night');
    const support = () =>
      act(async () => {
        app.root
          .findAllByType(Pressable)
          .find(b => b.props.accessibilityLabel === 'Support')!
          .props.onPress();
        await wait();
      });
    await support();
    expect(textOf(app.root)).toContain(
      'github.com/harleypellowe/supernote-bard/issues',
    );
    expect(textOf(app.root)).not.toContain('Rhymes for “night”');
    // From Support straight to the credits, and back to the tool.
    await press('i');
    expect(textOf(app.root)).toContain('Harley Pellowe');
    expect(textOf(app.root)).not.toContain('supernote-bard/issues');
    await support();
    await support();
    expect(textOf(app.root)).toContain('Rhymes for “night”');
  });
});

describe('syllables', () => {
  const countFor = async (...lines: (string | null)[]) => {
    mockLines = lines;
    await act(async () => {
      app = renderer.create(<App />);
    });
    await act(wait);
    await go('Forms');
    // Loading the dictionary takes a moment, but only the first time.
    const ms = isLoaded() ? 400 : 1500;
    await act(() => new Promise<void>(resolve => setTimeout(resolve, ms)));
  };
  const lineButton = (n: number) =>
    app.root
      .findAllByType(Pressable)
      .find(b => b.props.accessibilityLabel === `Correct line ${n}`)!;

  test('counts each line and marks the ones that differ', async () => {
    await countFor(
      'I walk alone tonight',
      'the city sleeps',
      'I hear the river flow',
    );
    const text = textOf(app.root);
    expect(text).toContain('Most lines have 6 syllables.');
    expect(textOf(lineButton(1))).toContain('I walk alone (2) tonight (2)');
    expect(textOf(lineButton(1))).not.toContain('than most');
    expect(textOf(lineButton(2))).toMatch(/^4 .*2 syllables fewer than most/);
  });

  test('marks guesses and words said in more than one way', async () => {
    await countFor('the flurbing fire');
    const text = textOf(app.root);
    expect(text).toContain('flurbing (2?)');
    expect(text).toContain('fire (1–2)');
    expect(text).toContain('A question mark means');
    expect(text).toContain('Lasso several lines to compare them');
  });

  test('lets the user correct a line', async () => {
    await countFor('I walk alone tonight', null, 'I hear the river flow');
    expect(textOf(lineButton(2))).toContain('could not read this line');
    await act(async () => lineButton(2).props.onPress());
    await type('the city sleeps at night');
    await press('Save');
    expect(textOf(lineButton(2))).toMatch(/^6 the city \(2\) sleeps at night/);
    expect(textOf(app.root)).toContain('Most lines have 6 syllables.');
  });

  const pressNamed = (name: string) =>
    act(async () => {
      app.root
        .findAllByType(Pressable)
        .find(b => b.props.accessibilityLabel?.startsWith(name))!
        .props.onPress();
      await wait();
    });
  const fill = (index: number, text: string) =>
    act(async () =>
      app.root.findAllByType(TextInput)[index].props.onChangeText(text),
    );
  const HYMN = [
    'Amazing grace how sweet the sound',
    'that saved a wretch like me today',
    'I once was lost but now am found',
    'was blind but now I see',
  ];

  test('compares lines with a form, and remembers it for the note', async () => {
    await countFor(...HYMN);
    expect(textOf(app.root)).toContain('Form: none');
    await press('Form');
    await pressNamed('Common meter');
    expect(textOf(app.root)).toContain('Amazing Grace');
    expect(textOf(app.root)).toContain('8-6-8-6, rhyming ABAB');
    expect(textOf(lineButton(1))).toContain('da DUM da DUM da DUM da DUM');
    expect(textOf(lineButton(1))).not.toContain('target');
    expect(textOf(lineButton(2))).toContain('2 over (target 6)');
    expect(textOf(app.root)).not.toContain('than most');

    await act(() => app.unmount());
    await countFor(...HYMN);
    expect(textOf(app.root)).toContain('Form: Common meter');

    await act(() => app.unmount());
    mockPath = '/Note/Other.note';
    await countFor(...HYMN);
    expect(textOf(app.root)).toContain('Form: none');
    mockPath = '/Note/Song.note';

    await act(() => app.unmount());
    await countFor(...HYMN);
    await press('Form');
    await press('No form');
    expect(textOf(app.root)).toContain('Form: none');
    expect([...mockFolders].some(f => f.includes('/form='))).toBe(false);
  });

  test('leaves out chord names, and other lines on request', async () => {
    await countFor('C G Am', 'Chorus', 'the city sleeps', 'alone at night');
    expect(textOf(lineButton(1))).toContain('C G Am (left out)');
    await press('Form');
    await pressNamed('Haiku');
    expect(textOf(lineButton(3))).toContain('3 under (target 7)');
    await pressNamed('Leave out line 2');
    expect(textOf(lineButton(3))).toContain('1 under (target 5)');
    expect(textOf(app.root)).toContain('Your selection is lines 1–2 of 3.');
    // No stress for a form that does not depend on it.
    expect(textOf(app.root)).not.toContain('DUM');
    await pressNamed('Put back line 1');
    expect(textOf(lineButton(3))).toContain('3 under (target 7)');
    await press('Form');
    await press('No form');
  });

  test('starts at another line of the form', async () => {
    await countFor('the city sleeps');
    await press('Form');
    await pressNamed('Limerick');
    expect(textOf(lineButton(1))).toContain('3 under (target 7–10)');
    await press('Starts at line 1');
    await pressNamed('Start at line 3');
    expect(textOf(lineButton(1))).toContain('1 under (target 5–7)');
    expect(textOf(app.root)).toContain('Your selection is line 3 of 5.');
    await press('Form');
    await press('No form');
  });

  test('checks the rhymes, and finds one to add to the note', async () => {
    await countFor(
      'I walk alone at night',
      'the river runs to me',
      'I have so far to go today',
      'and you are all I see',
    );
    await press('Form');
    await pressNamed('Common meter');
    expect(textOf(lineButton(1))).toMatch(/^A 6/);
    expect(textOf(lineButton(1))).not.toContain('rhyme');
    expect(textOf(lineButton(3))).toContain('does not rhyme with “night”');
    expect(textOf(lineButton(4))).toMatch(/^B 6/);
    expect(textOf(lineButton(4))).not.toContain('rhyme');

    await pressNamed('Find rhymes for line 3');
    await act(wait);
    expect(textOf(app.root)).toContain('Rhymes for “night”');
    expect(isOpen('Rhyming Dictionary')).toBe(true);
    await go('Forms');
    expect(textOf(app.root)).toContain('Form: Common meter');

    await pressNamed('Find rhymes for line 3');
    await act(wait);
    await act(async () =>
      app.root
        .findAll(
          node =>
            node.type === Text &&
            node.props.onPress &&
            node.props.children === 'light',
        )[0]
        .props.onPress(),
    );
    // The word at the end of line 3, not the one that it should rhyme with.
    expect(app.root.findAllByType(Pressable).map(textOf)).toContain(
      'Replace “today”',
    );
    await press('Add to the note');
    expect(jest.mocked(writeWords)).toHaveBeenLastCalledWith(
      ['light'],
      [expect.stringMatching(/^strokes of I walk alone at night/)],
      {notePath: '/Note/Song.note'},
    );
    mockFolders.clear();
  });

  test('makes a form for all notes, and deletes it', async () => {
    await countFor('the city sleeps');
    await press('Form');
    await press('Make your own');
    await fill(0, 'My song');
    await fill(1, '4-x');
    await press('Save');
    expect(textOf(app.root)).toContain('Type the syllables of each line');
    await fill(1, '6-5:7');
    await fill(2, 'aa');
    await press('Save');
    expect(textOf(app.root)).toContain('Form: My song');
    expect(textOf(app.root)).toContain('6, 5–7, rhyming AA');
    expect(textOf(lineButton(1))).toContain('2 under (target 6)');

    await act(() => app.unmount());
    mockPath = '/Note/Other.note';
    await countFor('the city sleeps');
    await press('Form');
    expect(textOf(app.root)).toContain('My song');
    await pressNamed('Delete My song');
    await press('Delete');
    expect(textOf(app.root)).not.toContain('My song');

    await act(() => app.unmount());
    mockPath = '/Note/Song.note';
    await countFor('the city sleeps');
    expect(textOf(app.root)).toContain('Form: none');
    mockFolders.clear();
  });

  test('uses a form that could not be saved, and says so', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await countFor('the city sleeps');
    mockFails = true;
    await press('Form');
    await pressNamed('Haiku');
    mockFails = false;
    expect(textOf(app.root)).toContain('could not be saved for this note');
    expect(textOf(lineButton(1))).toContain('1 under (target 5)');
  });
});

describe('lyrics', () => {
  const openLyrics = async (...lines: (string | null)[]) => {
    mockLines = lines;
    await act(async () => {
      app = renderer.create(<App />);
    });
    await act(wait);
  };
  const openRhymes = async (...lines: (string | null)[]) => {
    await openLyrics(...lines);
    await go('Rhyming Dictionary');
    const ms = isLoaded() ? 400 : 1500;
    await act(() => new Promise<void>(resolve => setTimeout(resolve, ms)));
  };
  const named = (name: string) =>
    app.root
      .findAllByType(Pressable)
      .find(b => b.props.accessibilityLabel === name)!;
  const tap = (word: string) =>
    act(async () =>
      app.root
        .findAll(
          node =>
            node.type === Text &&
            node.props.onPress &&
            node.props.children === word,
        )[0]
        .props.onPress(),
    );
  beforeEach(() => {
    mockWriteFails = false;
  });

  test.each([
    ['Text', ['the city sleeps']],
    ['Text', [null]],
    ['Text', ['the city sleeps', 'tonight']],
    ['Music', ['C G']],
    ['Music', ['C G', 'the city sleeps']],
  ])('shows the tiles of %s for %j', async (tab, lines) => {
    await openLyrics(...lines);
    expect(openTab()).toBe(tab);
    expect(labels()).not.toContain('← Back');
  });

  test('keeps each tool as it was', async () => {
    await openRhymes('I walk at night', 'C G', 'the day');
    expect(textOf(app.root)).toContain('Rhymes for “day”');
    await press('night');
    await act(wait);
    await tap('light');
    await go('Forms');
    await press('Form');
    await go('Chords');
    await act(wait);
    // Back on the other tab, the last tool is still open.
    await press('Text');
    expect(textOf(app.root)).toContain('Choose a form');
    expect(textOf(app.root)).not.toContain('Rhymes for');
    // The open tab goes back to its tiles.
    await press('Text');
    expect(labels()).toEqual([
      '?',
      'i',
      '×',
      'Text',
      'Music',
      'My text',
      'Forms',
      'Rhyming Dictionary',
      'Thesaurus',
      'Themes',
    ]);
    await go('Rhyming Dictionary');
    expect(textOf(app.root)).toContain('Rhymes for “night”');
    expect(textOf(app.root)).toContain('light');
  });

  test('uses corrected lines for the rhymes', async () => {
    await openLyrics('I walk at nite', 'Chorus');
    await go('Forms');
    await act(wait);
    await act(wait);
    await act(async () => named('Leave out line 2').props.onPress());
    await act(async () => named('Correct line 1').props.onPress());
    await type('I walk at dawn');
    await press('Save');
    await go('Rhyming Dictionary');
    await act(wait);
    const text = textOf(app.root);
    expect(text).toContain('Rhymes for “dawn”');
    expect(text).not.toContain('nite');
    expect(text).not.toContain('chorus');
  });

  test('hides the tabs while writing, and shows them if it fails', async () => {
    await openRhymes('night');
    await tap('light');
    let fail = () => {};
    jest.mocked(writeWords).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error('There is no room.'));
        }),
    );
    await press('Add to the note');
    expect(hasTabs()).toBe(false);
    await act(async () => fail());
    expect(hasTabs()).toBe(true);
    expect(textOf(app.root)).toContain('There is no room.');
  });

  test('a write that ends late does not close a new screen', async () => {
    await openRhymes('night');
    await tap('light');
    let finish = () => {};
    jest
      .mocked(writeWords)
      .mockImplementationOnce(
        () => new Promise<void>(resolve => (finish = resolve)),
      );
    await press('Add to the note');
    await act(() => app.unmount());
    mockClose.mockClear();
    await act(async () => finish());
    expect(mockClose).not.toHaveBeenCalled();
  });

  test('shows the lines that were read, and replaces a word in the right one', async () => {
    await openLyrics('I walk at nite', null, 'the day');
    await go('My text');
    await act(wait);
    await act(wait);
    expect(visibleInput().props.value).toBe('I walk at nite\n?\nthe day');
    // A new first line does not move the others in the note.
    const text = 'oh oh\nI walk at night\n?\nthe day';
    await type(text);
    await act(async () =>
      visibleInput().props.onSelectionChange({
        nativeEvent: {selection: {start: text.length, end: text.length}},
      }),
    );
    await press('Find rhymes');
    await act(wait);
    expect(textOf(app.root)).toContain('Rhymes for “day”');
    await tap('way');
    await press('Replace “day”');
    expect(jest.mocked(replaceWord).mock.calls[0].slice(0, 2)).toEqual([
      'way',
      {text: 'day', strokes: ['word 1 of the day']},
    ]);
    // Nothing of the selection is kept as typed lyrics.
    expect(mockFolders.size).toBe(0);
  });

  test('stays on the tab when reading again', async () => {
    await openLyrics('night');
    await go('My text');
    await press('Read again');
    await act(wait);
    expect(isOpen('My text')).toBe(true);
  });
});

describe('one tool for everything', () => {
  const tabs = () =>
    app.root
      .findAllByType(Pressable)
      .filter(b => b.props.accessibilityRole === 'tab')
      .map(textOf);
  const ALL = ['Text', 'Music'];

  // 301 and 302 are from earlier versions.
  test.each([300, 301, 302, 303])(
    'button %d shows both tabs for a selection',
    async button => {
      mockButton = button;
      await open('C', 'G');
      expect(tabs()).toEqual(ALL);
      expect(isOpen('Chords')).toBe(true);
      expect(readSelection).toHaveBeenCalledTimes(1);
      // Only a lasso button can expect a selection.
      expect(readSelection).toHaveBeenCalledWith(button !== 303);
    },
  );

  test.each([300, 303])(
    'button %d shows the same tabs without a selection',
    async button => {
      mockButton = button;
      await open();
      expect(tabs()).toEqual(ALL);
      expect(openTab()).toBe('Text');
      await go('My text');
      await act(wait);
      expect(textOf(app.root)).toContain('Type your lyrics');
    },
  );

  test('opens if no button press arrives', async () => {
    mockButton = null;
    mockTexts = ['C'];
    await act(async () => {
      app = renderer.create(<App />);
    });
    expect(textOf(app.root)).toBe('Bard ? i ×');
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 1100)));
    await act(wait);
    await go('Chords');
    await act(wait);
    expect(textOf(app.root)).toContain('Insert');
  });

  test('keeps lyrics, chords and sequences through changes of the tab', async () => {
    mockLyrics = ['alone', 'tonight'];
    await open('C', 'G');
    await press('Transpose');
    await press('+');
    await press('Use these chords');
    await go('Forms');
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 1500)));
    expect(textOf(app.root)).toContain('C G (left out)');
    expect(textOf(app.root)).toContain('alone (2) tonight (2)');
    await go('Sections');
    await act(wait);
    await press('New from the selection');
    await press('Make the bars');
    // Reading the lines again does not touch the other tabs.
    await go('My text');
    await press('Read again');
    await act(wait);
    await go('Chords');
    expect(textOf(app.root)).toContain('C → Db');
    await go('Sections');
    expect(textOf(app.root)).toContain('Section 1');
    expect(readSelection).toHaveBeenCalledTimes(2);
  });

  test('saves a sequence before it closes from another tab', async () => {
    await open('C');
    await go('Sections');
    await act(wait);
    await press('New empty section');
    await go('Chords');
    await press('×');
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect([...mockFolders].some(f => f.includes('/sequences/'))).toBe(true);
  });

  test('says so if reading fails, and tries again', async () => {
    jest
      .mocked(readSelection)
      .mockRejectedValueOnce(new Error('Reading the selection failed'));
    mockTexts = ['C'];
    await act(async () => {
      app = renderer.create(<App />);
    });
    await act(wait);
    expect(textOf(app.root)).toContain('Reading the selection failed');
    expect(hasTabs()).toBe(false);
    await press('Try again');
    await act(wait);
    await go('Chords');
    await act(wait);
    expect(textOf(app.root)).toContain('Insert');
  });
});

describe('without a selection', () => {
  jest.setTimeout(15000);

  const long = () =>
    act(
      () =>
        new Promise<void>(resolve =>
          // Loading the dictionary takes a moment, but only the first time.
          setTimeout(resolve, isLoaded() ? 300 : 1500),
        ),
    );
  const openBlank = async (tab?: string) => {
    mockButton = 303;
    mockTexts = [];
    await open();
    if (tab) {
      await go(tab);
      await act(wait);
    }
  };
  const typeChords = async (text: string) => {
    await openBlank('Chords');
    await type(text);
    await press('Use these chords');
  };
  const typeLyrics = async (text: string) => {
    await openBlank('My text');
    await type(text);
  };
  /** Goes from the box to the form of the lyrics. */
  const analyze = async () => {
    await press('Analyze form');
    await long();
  };
  /** Puts the cursor into a word. */
  const tapInBox = (word: string) =>
    act(async () => {
      const box = visibleInput().props;
      const start = box.value.indexOf(word) + 1;
      box.onSelectionChange({nativeEvent: {selection: {start, end: start}}});
    });
  const reopenBlank = async (title?: string) => {
    await act(() => app.unmount());
    await openBlank(title);
  };
  const tapWord = (word: string) =>
    act(async () =>
      app.root
        .findAll(
          node =>
            node.type === Text &&
            node.props.onPress &&
            node.props.children === word,
        )[0]
        .props.onPress(),
    );

  test('takes typed chords, and keeps them with the note', async () => {
    await typeChords('C G, am | foo');
    expect(textOf(app.root)).toContain('does not know “foo”');
    await type('C G, am |\n\nF');
    await press('Use these chords');
    expect(shapes()).toHaveLength(4);
    expect(labels()).not.toContain('Replace names');

    await reopenBlank();
    expect(openTab()).toBe('Music');
    await go('Chords');
    await act(wait);
    expect(shapes()).toHaveLength(4);
    await press('Edit all chords');
    expect(visibleInput().props.value).toBe('C G Am\nF');

    mockPath = '/Note/Other.note';
    await reopenBlank();
    expect(openTab()).toBe('Text');
  });

  test('transposes, replaces, adds and removes typed chords', async () => {
    await typeChords('C G\nAm F');
    await press('Transpose');
    await press('+');
    await press('+');
    await press('Use these chords');
    await press('Edit all chords');
    expect(visibleInput().props.value).toBe('D A\nBm G');
    await press('Cancel');
    // The note does not change.
    expect(labels()).not.toContain('Replace names');

    await press('A');
    await press('Other chords instead');
    await press('A7');
    await press('Use A7');
    await press('Bm');
    await press('Remove it');
    await press('What comes next?');
    await press('D');
    await press('Add D');
    expect(textOf(app.root)).toContain('So far: D A7 G D');
    await press('← Back');
    await press('Edit all chords');
    expect(visibleInput().props.value).toBe('D A7\nG D');
    expect(writeChords).not.toHaveBeenCalled();
  });

  test('keeps the key and the chords in step when transposing', async () => {
    await typeChords('C G Am F');
    await openSetting('Key signature');
    await press('Use this key');
    expect(await setting('Key signature')).toContain('C major,');
    await go('Chords');
    await press('Transpose');
    await press('+');
    await press('+');
    await press('Use these chords');
    expect(await setting('Key signature')).toContain('D major,');
    await reopenBlank();
    expect(await setting('Key signature')).toContain('D major,');
  });

  test('writes typed chords into free space, and closes', async () => {
    await typeChords('C G');
    await press('Insert into the note');
    await press('Insert on this page');
    await act(wait);
    expect(planSheet).toHaveBeenCalledTimes(1);
    expect(writeChart).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  test('takes typed lyrics, counts them and writes them', async () => {
    await typeLyrics('I walk alone tonight\n\n\nthe city sleeps\n');
    expect(labels()).not.toContain('Read again');
    expect(labels()).not.toContain('Save');
    await analyze();
    expect(isOpen('Forms')).toBe(true);
    expect(textOf(app.root)).toContain('I walk alone (2) tonight (2)');
    await press('← Back');
    const text = 'I walk alone tonight\n\nthe city sleeps';
    expect(visibleInput().props.value).toBe(text);
    // Going to the tiles and back does not lose what is being typed.
    await type(`${text} now`);
    await go('My text');
    expect(visibleInput().props.value).toBe(`${text} now`);

    await reopenBlank('My text');
    expect(visibleInput().props.value).toBe(`${text} now`);
    await press('Insert into the note');
    mockHasRoom = false;
    await press('Insert on this page');
    expect(textOf(app.root)).toContain(
      'The lyrics can go on a new page after this one',
    );
    await press('Add a new page');
    await act(wait);
    expect(writeChart).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  test('saves the lyrics while the user types, and when Bard closes', async () => {
    await openBlank('My text');
    await type('the city');
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 1200)));
    expect([...mockFolders].some(f => f.includes('/drafts/'))).toBe(true);
    await type('the city sleeps');
    await press('×');
    expect(mockClose).toHaveBeenCalledTimes(1);
    await reopenBlank('My text');
    expect(visibleInput().props.value).toBe('the city sleeps');
  });

  test('saves or cancels the changes of the Forms tool', async () => {
    await typeLyrics('the city sleeps\nalone at night');
    await analyze();
    const correct = async (text: string) => {
      await pressNamed('Correct line 1');
      await type(text);
      await press('Save');
    };
    await correct('the river sleeps');
    expect(textOf(app.root)).toContain('river');
    await press('Cancel');
    expect(isOpen('My text')).toBe(true);
    expect(visibleInput().props.value).toBe('the city sleeps\nalone at night');

    await analyze();
    await correct('the river sleeps');
    // Looking up a word, and even the other tab, is still part of it.
    await press('night');
    await press('Find rhymes');
    await long();
    await tapWord('light');
    await press('Replace “night”');
    expect(isOpen('Forms')).toBe(true);
    expect(textOf(app.root)).toContain('The line is now “alone at light”');
    await press('Music');
    await press('Text');
    await press('Cancel');
    expect(visibleInput().props.value).toBe('the city sleeps\nalone at night');

    await analyze();
    await correct('the river sleeps');
    await press('Save');
    expect(isOpen('My text')).toBe(true);
    const text = 'the river sleeps\nalone at night';
    expect(visibleInput().props.value).toBe(text);
    await reopenBlank('My text');
    expect(visibleInput().props.value).toBe(text);
  });

  test('marks clichés, and replaces a word of one', async () => {
    const tapMarked = (word: string) =>
      act(async () => {
        app.root
          .findAllByType(Text)
          .find(t => isVisible(t) && t.props.onPress && textOf(t) === word)!
          .props.onPress();
      });
    await openBlank('My text');
    await press('Find clichés');
    expect(textOf(app.root)).toContain('no lyrics to check yet');
    await press('Edit lyrics');
    await type('head over heels\nalone at night');
    await press('Find clichés');
    expect(textOf(app.root)).toContain('clichés (1)');
    expect(textOf(app.root)).toContain('common in songs (1)');
    await tapMarked('night');
    expect(textOf(app.root)).toContain('Chosen: “night”');
    await press('Find rhymes');
    await long();
    await tapWord('light');
    await press('Replace “night”');
    expect(isOpen('My text')).toBe(true);
    expect(textOf(app.root)).not.toContain('Chosen');
    await press('Edit lyrics');
    expect(visibleInput().props.value).toBe('head over heels\nalone at light');
    await press('Find clichés');
    await press('← Back');
    expect(visibleInput().props.value).toBe('head over heels\nalone at light');
  });

  test('has a form before there are lyrics, and does not lose them later', async () => {
    await openBlank('Forms');
    expect(textOf(app.root)).toContain('no lyrics to count yet');
    await press('Write lyrics');
    await type('the city sleeps');
    await analyze();
    expect(textOf(app.root)).toContain('the city (2) sleeps');
    await press('Cancel');
    expect(labels()).toContain('My text');
    await go('My text');
    expect(visibleInput().props.value).toBe('the city sleeps');
  });

  test('finds rhymes for any word, and adds them to the page', async () => {
    await openBlank('Rhyming Dictionary');
    expect(textOf(app.root)).toContain('Once you have typed lyrics');
    expect(textOf(app.root)).not.toContain('could not read');
    await type('night');
    await press('Find rhymes');
    await long();
    await tapWord('light');
    expect(labels()).not.toContain('Replace “night”');
    mockHasRoom = false;
    await press('Add to the note');
    await act(wait);
    expect(textOf(app.root)).toContain('no free space');
    mockHasRoom = true;
    await press('Add to the note');
    await act(wait);
    expect(writeChart).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  test('replaces a word of the typed lyrics with a rhyme', async () => {
    await openBlank('Rhyming Dictionary');
    await go('My text');
    await type('I walk at night,\nthe day');
    await go('Rhyming Dictionary');
    await long();
    await act(wait);
    // The lyrics came after the tool was opened.
    expect(textOf(app.root)).toContain('Rhymes for “day”');
    await press('night');
    await act(wait);
    await tapWord('light');
    await press('Replace “night”');
    expect(textOf(app.root)).toContain('The line is now “I walk at light,”');
    expect(replaceWord).not.toHaveBeenCalled();
    expect(mockClose).not.toHaveBeenCalled();
    await go('My text');
    expect(visibleInput().props.value).toBe('I walk at light,\nthe day');
  });

  const inputNamed = (name: string) =>
    app.root
      .findAllByType(TextInput)
      .find(node => isVisible(node) && node.props.accessibilityLabel === name)!;
  const pressNamed = (name: string) =>
    act(async () => {
      app.root
        .findAllByType(Pressable)
        .find(b => isVisible(b) && b.props.accessibilityLabel === name)!
        .props.onPress();
      await wait();
    });

  test('goes from a word of the lyrics to its rhymes, and back with a new word', async () => {
    await typeLyrics('Night after night,\nthe day');
    // The first one, although the same word comes again.
    await tapInBox('Night');
    await press('Find rhymes');
    await long();
    expect(isOpen('Rhyming Dictionary')).toBe(true);
    expect(textOf(app.root)).toContain('Rhymes for “night”');
    // Looking up another word does not change which one is replaced.
    await act(async () => inputNamed('Any word').props.onChangeText('kite'));
    await press('Find rhymes');
    await long();
    expect(textOf(app.root)).toContain('Rhymes for “kite”');
    await tapWord('light');
    await press('Replace “Night”');
    expect(isOpen('My text')).toBe(true);
    expect(textOf(app.root)).toContain('The line is now “Light after night,”');
    expect(visibleInput().props.value).toBe('Light after night,\nthe day');
  });

  test('looks up a word of the lyrics in the thesaurus, and keeps another one', async () => {
    await typeLyrics('do not cry');
    await tapInBox('cry');
    await press('Thesaurus');
    await long();
    expect(isOpen('Thesaurus')).toBe(true);
    expect(textOf(app.root)).toContain('Other words for “cry”');
    await tapWord('weep');
    expect(labels()).toContain('Replace “cry”');
    await press('Add to the end of my text');
    expect(textOf(app.root)).toContain('At the end of your lyrics now: weep');
    await press('Show my text');
    expect(visibleInput().props.value).toBe('do not cry\n\nWords: weep');
    // It does not count as a line to sing.
    await analyze();
    expect(textOf(app.root)).toContain('Words weep');
    expect(textOf(app.root)).toContain('Type several lines to compare');
  });

  test('opens a dictionary without a word, too', async () => {
    await openBlank('My text');
    await press('Thesaurus');
    await long();
    expect(isOpen('Thesaurus')).toBe(true);
    expect(textOf(app.root)).toContain('Once you have typed lyrics');
  });

  test('goes back to the screen the user came from', async () => {
    await typeLyrics('do not cry');
    await analyze();
    await press('cry');
    await press('Thesaurus');
    await long();
    expect(textOf(app.root)).toContain('Words from your lyrics');
    await press('← Back');
    expect(isOpen('Forms')).toBe(true);
    // The word is still selected.
    await press('Find rhymes');
    await long();
    await tapWord('high');
    await press('Add to the end of my text');
    await press('Show my text');
    // The form was on the way, so there is no loop.
    expect(isOpen('Forms')).toBe(true);
    await press('← Back');
    expect(isOpen('My text')).toBe(true);
    await press('← Back');
    expect(labels()).not.toContain('← Back');
    // Screens inside a tool come first.
    await go('Song settings');
    await press('Tempo');
    await press('← Back');
    expect(isOpen('Song settings')).toBe(true);
    expect(textOf(app.root)).toContain('Tempo Not set');
    await press('← Back');
    expect(labels()).toContain('Chords');
    expect(labels()).not.toContain('← Back');
  });

  test('keeps a corrected line when going back or closing, but not after Cancel', async () => {
    await typeLyrics('the city sleeps');
    await analyze();
    const correct = async (text: string) => {
      await pressNamed('Correct line 1');
      await type(text);
    };
    await correct('the city wakes');
    await press('Cancel');
    expect(textOf(app.root)).toContain('sleeps');
    await correct('the river wakes');
    await press('← Back');
    expect(textOf(app.root)).toContain('wakes');
    await correct('the river sings');
    await press('×');
    expect(mockClose).toHaveBeenCalledTimes(1);
    await reopenBlank('My text');
    expect(visibleInput().props.value).toBe('the river sings');
  });

  test('keeps typed chords when closing, or says why not', async () => {
    await openBlank('Chords');
    await type('C H9');
    await press('×');
    expect(mockClose).not.toHaveBeenCalled();
    expect(textOf(app.root)).toContain('does not know “H9”');
    await type('C G\nAm');
    await press('×');
    expect(mockClose).toHaveBeenCalledTimes(1);
    await reopenBlank('Chords');
    await press('Edit all chords');
    expect(visibleInput().props.value).toBe('C G\nAm');
    await type('C H9');
    await press('×');
    expect(mockClose).toHaveBeenCalledTimes(1);
    // The second time, the user knows.
    await press('×');
    expect(mockClose).toHaveBeenCalledTimes(2);
  });

  test('shows a bar if there is more than fits on the screen', async () => {
    await openBlank('Themes');
    const thumb = () =>
      app.root
        .findAll(
          node =>
            node.props.testID === 'scroll-thumb' &&
            typeof node.type === 'string' &&
            isVisible(node),
        )
        .map(node => node.props.style[1]);
    const view = app.root.findAllByType(ScrollView).find(isVisible)!;
    const sizes = (height: number, content: number, y: number) =>
      act(async () => {
        view.props.onLayout({nativeEvent: {layout: {height}}});
        view.props.onContentSizeChange(800, content);
        view.props.onScroll({nativeEvent: {contentOffset: {y}}});
      });
    await sizes(1000, 900, 0);
    expect(thumb()).toEqual([]);
    await sizes(1000, 2000, 0);
    expect(thumb()).toEqual([{top: 0, height: 500}]);
    await sizes(1000, 2000, 1000);
    expect(thumb()).toEqual([{top: 500, height: 500}]);
  });

  test('collects words from themes, and adds them to the lyrics', async () => {
    await openBlank('Themes');
    await press('Lost love');
    await press('ghost');
    await press('ache');
    await press('echo');
    await press('ache');
    await press('Next theme');
    await press('anchor');
    await press('All themes');
    expect(textOf(app.root)).toContain('2 chosen');
    await press('Use these');
    await long();
    expect(textOf(app.root)).toContain('now: ghost, echo, anchor');
    expect(textOf(app.root)).not.toContain('chosen');
    await reopenBlank('My text');
    expect(visibleInput().props.value).toBe('Words: ghost, echo, anchor');
    // They are there to look up, too.
    await go('Rhyming Dictionary');
    await act(wait);
    expect(labels()).toContain('ghost');
  });

  test('has the typed chords as buttons for a bar', async () => {
    await typeChords('C G Am F');
    await go('Sections');
    await act(wait);
    await press('New empty section');
    await pressNamed('Bar 1');
    await press('Edit');
    await pressNamed('Chord 1: none');
    expect(labels()).toEqual(expect.arrayContaining(['C', 'G', 'Am', 'F']));
    await press('Am');
    await press('Save');
    expect(textOf(app.root)).toContain('1 Am');
    // Also those that come later.
    await go('Chords');
    await press('Edit all chords');
    await type('C G Am F\nDm7');
    await press('Use these chords');
    await go('Sections');
    await pressNamed('Chord 2: none');
    await press('Dm7');
    await press('Save');
    await press('← Back');
    expect(textOf(app.root)).toContain('Am Dm7');
  });

  test('has settings for the whole song, which all tools use', async () => {
    await openBlank('Song settings');
    await press('Title');
    await type('Night Train');
    await press('Use this title');
    expect(textOf(app.root)).toContain('Bard: Night Train');
    await press('Time signature');
    await press('6/8');
    await press('Use this time signature');
    await press('Key signature');
    expect(textOf(app.root)).toContain('C major has no sharps or flats');
    await pressNamed('D major');
    await press('Use this key');
    expect(textOf(app.root)).toContain('D major, 2 sharps');
    await press('Capo');
    await act(wait);
    await press('+');
    await press('Use this capo');
    await press('Tempo');
    await type('90');
    await press('Use this tempo');
    await go('Sections');
    await act(wait);
    await press('New empty section');
    expect(textOf(app.root)).toContain('Section 1, 6/8');
    await go('Songs');
    await act(wait);
    await press('New song');
    expect(textOf(app.root)).toContain('Night Train, 0 sections');
    await pressNamed('Add Section 1');
    await press('Insert into the note');
    await press('Insert on this page');
    expect(
      jest.mocked(planChart).mock.calls[0][0].map(section => section.title),
    ).toEqual(['Night Train', 'Section 1']);

    await reopenBlank('Song settings');
    const text = textOf(app.root);
    expect(text).toContain('Bard: Night Train');
    expect(text).toContain('Tempo 90 BPM');
    expect(text).toContain('Capo Fret 1');
    await press('Title');
    await press('Remove the title');
    expect(textOf(app.root)).not.toContain('Night Train');
  });

  test('changes the diagrams of the chords with the settings', async () => {
    await typeChords('C');
    await go('Song settings');
    expect(textOf(app.root)).toContain('Your chords suggest C major');
    await press('Instrument');
    await press('Ukulele');
    await press('Use this instrument');
    await go('Chords');
    expect(shapes()).toEqual(['0,0,0,3']);
    // The settings have only one place.
    expect(labels().slice(-4)).toEqual([
      'Insert into the note',
      'Edit all chords',
      'Transpose',
      'What comes next?',
    ]);
  });

  test('makes a sequence from typed chords and lyrics', async () => {
    await typeChords('C G');
    await go('Sections');
    await act(wait);
    expect(labels()).toContain('New from what you typed');
    await go('My text');
    await type('one two');
    await go('Sections');
    await press('New from what you typed');
    await press('Make the bars');
    const text = textOf(app.root);
    expect(text).toMatch(/1 C one.* 2 G two/);
  });

  test('says so if typed chords cannot be saved', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockFails = true;
    await typeChords('C G');
    expect(textOf(app.root)).toContain('What you typed could not be saved');
    expect(shapes()).toHaveLength(2);
    mockFails = false;
    await press('G');
    await press('Remove it');
    expect(textOf(app.root)).not.toContain('could not be saved');
  });
});

describe('sequences', () => {
  // The bars on the screen: names of the chords, and words.
  const bars = () =>
    app.root
      .findAllByType(Pressable)
      .filter(
        b => isVisible(b) && /^Bar \d+$/.test(b.props.accessibilityLabel ?? ''),
      )
      .map(textOf);
  const pressNamed = (name: string) =>
    act(async () => {
      app.root
        .findAllByType(Pressable)
        .find(b => isVisible(b) && b.props.accessibilityLabel === name)!
        .props.onPress();
      await wait();
    });
  const pressWord = (word: string) =>
    act(async () => {
      app.root
        .findAllByType(Pressable)
        .filter(b => isVisible(b) && !b.props.accessibilityLabel)
        .find(b => textOf(b) === word)!
        .props.onPress();
    });
  /** The list, which opens a moment after the tab. */
  const openSequences = async () => {
    await go('Sections');
    await act(wait);
  };
  const makeBars = async () => {
    mockLyrics = ['one', 'two', 'three'];
    await open('C', 'Am', 'F');
    await openSequences();
    await press('New from the selection');
    await press('Make the bars');
  };

  describe('from the sections in the handwriting', () => {
    const name = (text: string) => nameLine(text, {left: 0, right: 100});
    const SONG = [
      lineOf('lyrics', 'My song', []),
      name('Verse 1'),
      lineOf('chords', 'C G', []),
      lineOf('lyrics', 'one two', []),
      name('Chorus'),
      lineOf('chords', 'F', []),
      name('Verse 2'),
      lineOf('lyrics', 'three four', []),
      // Only says that it is played again.
      name('Chorus'),
    ];
    const CREATE = 'Create sections from my handwriting';

    test('offers them without a selection, and makes a sequence of each', async () => {
      mockButton = 303;
      mockNames = ['Verse 1', 'Chorus', 'Verse 2'];
      mockPage = SONG;
      await open();
      expect(findSectionNames).not.toHaveBeenCalled();
      await openSequences();
      expect(textOf(app.root)).toContain(
        'On this page: Verse 1, Chorus and Verse 2.',
      );
      expect(readPageLines).not.toHaveBeenCalled();
      await press(CREATE);
      await act(wait);
      await press('Create ');
      const text = textOf(app.root);
      expect(text).toContain('Verse 1 2 bars in 4/4: one two');
      expect(text).toContain('Chorus 1 bar in 4/4');
      expect(text).toContain('Verse 2 1 bar in 4/4: three four');
      expect(text).not.toContain('My song');
      expect(labels()).not.toContain(CREATE);

      // They are saved, and stay as they are.
      await act(async () => app.unmount());
      await open();
      await openSequences();
      expect(textOf(app.root)).toContain('already has sections');
      await press(CREATE);
      await act(wait);
      await press('Create ');
      expect(textOf(app.root)).toContain('Verse 1 (2) 2 bars');
    });

    test('uses the lines of the selection, which can be changed', async () => {
      mockLyrics = ['one'];
      mockSongLines = SONG;
      await open('C');
      await openSequences();
      expect(textOf(app.root)).toContain('In the selection: Verse 1, Chorus');
      expect(findSectionNames).not.toHaveBeenCalled();
      await press(CREATE);
      await press('Verse 2');
      await type('Bridge');
      await press('Use this line');
      // The title becomes a section, too.
      await pressNamed('Line 1 has lyrics. Change it');
      await press('Create ');
      const text = textOf(app.root);
      expect(text).toContain('Bridge 1 bar');
      expect(text).toContain('My song 1 bar');
    });

    test('divides a line and joins two', async () => {
      mockLyrics = ['one'];
      mockSongLines = [
        name('Verse 1'),
        lineOf('lyrics', 'one two C G', []),
        name('Chorus'),
        lineOf('lyrics', 'three', []),
        lineOf('lyrics', 'four', []),
      ];
      await open('C');
      await openSequences();
      await press(CREATE);
      await press('one two C G');
      expect(labels()).toContain('Join with the next line');
      await type('one two\nC G');
      await press('Use these lines');
      expect(textOf(app.root)).toContain('Lyrics one two Chords C G');
      await press('three');
      await press('Join with the next line');
      expect(textOf(app.root)).toContain('three four');
      await press('three four');
      expect(labels()).not.toContain('Join with the next line');
      await press('Cancel');
      await press('Create ');
      expect(textOf(app.root)).toContain('Chorus 1 bar in 4/4: three four');
    });

    test('suggests chords for names it cannot read, and learns them', async () => {
      mockLyrics = ['one'];
      mockSongLines = [
        {...lineOf('chords', 'n C', []), isRead: true},
        lineOf('lyrics', 'one two', []),
      ];
      await open('C');
      await openSequences();
      await press('New from the selection');
      expect(textOf(app.root)).toContain('does not know the chord in black');
      await pressNamed('G for “n” in line 1');
      expect(textOf(app.root)).not.toContain('does not know');
      expect(textOf(app.root)).toContain('G one C two');
      await press('Make the bars');
      expect(bars()).toEqual(['1 G one', '2 C two']);
      act(() => app.unmount());

      await open('n');
      expect(textOf(app.root)).toContain('G');
      expect(textOf(app.root)).toContain('Is this right?');
    });

    test('leaves the names out of a single sequence', async () => {
      mockLyrics = ['one'];
      mockSongLines = SONG.slice(1, 4);
      await open('C');
      await openSequences();
      await press('New from the selection');
      expect(textOf(app.root)).toContain('Names are left out');
      await press('Make the bars');
      expect(bars()).toEqual(['1 C one', '2 G two']);
    });

    test('says nothing without sections, or if looking fails', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockButton = 303;
      for (const names of [[], new Error('busy')]) {
        mockNames = names;
        await open();
        await openSequences();
        expect(labels()).toEqual(expect.arrayContaining(['New empty section']));
        expect(labels()).not.toContain(CREATE);
        expect(textOf(app.root)).not.toContain('Looking for');
        await act(async () => app.unmount());
      }
      await open();
    });
  });

  test('makes bars from the selection, and finds them again', async () => {
    await makeBars();
    expect(bars()).toEqual(['1 C one', '2 Am two', '3 F three']);
    await press('← Back');
    expect(textOf(app.root)).toContain('3 bars in 4/4: one two three');
    act(() => app.unmount());

    // From the toolbar, without a selection.
    mockButton = 303;
    mockLyrics = [];
    await open();
    await openSequences();
    await press('Section 1');
    expect(bars()).toEqual(['1 C one', '2 Am two', '3 F three']);
    mockPath = '/Note/Other.note';
    await act(async () => app.unmount());
    await open();
    await openSequences();
    expect(textOf(app.root)).toContain('no sections yet');
    await press('×');
    expect(mockClose).toHaveBeenCalled();
  });

  test('saves the lyrics of an open bar before it closes', async () => {
    await makeBars();
    await pressNamed('Bar 1');
    await press('Edit');
    await type('sing');
    await press('×');
    expect(mockClose).toHaveBeenCalledTimes(1);
    await act(async () => app.unmount());
    await open();
    await openSequences();
    await press('Section 1');
    expect(bars()[0]).toBe('1 C sing');
  });

  test('cuts, pastes, copies, deletes and undoes', async () => {
    await makeBars();
    await pressNamed('Bar 3');
    await press('Cut');
    expect(bars()[2]).toContain('Cut');
    await pressNamed('Bar 1');
    await press('Paste before');
    expect(bars()).toEqual(['1 F three', '2 C one', '3 Am two']);
    await press('Copy');
    await pressNamed('Bar 3');
    await press('Paste after');
    expect(bars()[3]).toBe('4 F three');
    await press('Delete');
    await pressNamed('Bar 1');
    await press('Delete');
    expect(bars()).toEqual(['1 C one', '2 Am two']);
    await press('Undo');
    await press('Undo');
    await press('Undo');
    await press('Undo');
    expect(bars()).toEqual(['1 C one', '2 Am two', '3 F three']);
    expect(labels()).not.toContain('Undo');
  });

  test('moves words to another bar', async () => {
    await makeBars();
    await pressWord('one');
    await pressWord('two');
    expect(textOf(app.root)).toContain('“one” to “two” is selected');
    await pressNamed('Move here, to bar 3');
    expect(bars()).toEqual(['1 C', '2 Am', '3 F one two three']);
    await pressWord('one');
    await pressNamed('Bar 2');
    expect(bars()).toEqual(['1 C', '2 Am one', '3 F two three']);
  });

  test('edits a bar, and undoes that at once', async () => {
    await makeBars();
    await pressNamed('Bar 1');
    await press('Edit');
    await pressNamed('Strum 2: none');
    await pressNamed('Strum 2: down');
    expect(
      app.root.findAll(n => n.props.accessibilityLabel === 'Strum 2: up')
        .length,
    ).toBeGreaterThan(0);
    await type('uno uno');
    await pressNamed('Chord 5: none');
    await type('nonsense');
    await press('Save');
    expect(textOf(app.root)).toContain('does not know this chord');
    await type('g7');
    await press('Save');
    // What was typed before is still there.
    await press('← Back');
    expect(bars()[0]).toBe('1 C G7 uno uno');
    await press('Undo');
    expect(bars()[0]).toBe('1 C one');
  });

  test('saves a chord without a change, and gives each chord in a bar its own shape', async () => {
    await makeBars();
    await pressNamed('Bar 1');
    await press('Edit');
    // Save without a change goes back, as Cancel does.
    await pressNamed('Chord 1: C');
    await press('Save');
    expect(isOpenBar()).toBe(true);
    expect(textOf(app.root)).toContain('Bar 1');
    // Another shape for C in this bar.
    await pressNamed('Chord 1: C');
    const choices = shapeButtons();
    expect(choices.length).toBeGreaterThan(1);
    expect(selectedShape()).toBe(choices[0]);
    await pressNamed(choices[1]!);
    expect(selectedShape()).toBe(choices[1]);
    await press('Save');
    // C again later in the bar, with the shape of the note.
    await pressNamed('Chord 5: none');
    await press('C');
    expect(selectedShape()).toBe(choices[0]);
    await press('Save');
    expect(barDiagrams()).toEqual([choices[1], choices[0]]);
    await press('Done');
    act(() => app.unmount());

    // Kept with the section.
    await open();
    await openSequences();
    await press('Section 1');
    await pressNamed('Bar 1');
    await press('Edit');
    expect(barDiagrams()).toEqual([choices[1], choices[0]]);
  });

  test('asks before another time signature removes something', async () => {
    await makeBars();
    await press('Time signature');
    await press('2/4');
    expect(textOf(app.root)).toContain('This removes 6 strums');
    await press('Change to 2/4');
    expect(textOf(app.root)).toContain('Section 1, 2/4');
  });

  test('duplicates only the music, and deletes', async () => {
    await makeBars();
    await press('← Back');
    await press('Duplicate');
    await press('Only the music');
    expect(bars()).toEqual(['1 C', '2 Am', '3 F']);
    await press('← Back');
    await pressNamed('Delete Section 1');
    await press('Delete it');
    expect(textOf(app.root)).not.toContain('Section 1');
    expect(textOf(app.root)).toContain('Section 2');
  });

  test('corrects lines, and says which chords it does not know', async () => {
    mockLyrics = ['one'];
    await open('C', 'Xyz');
    await openSequences();
    await press('New from the selection');
    expect(textOf(app.root)).toContain('does not know the chord in black');
    await pressNamed('Correct the chords of line 1');
    await type('C Dm');
    await press('Use this line');
    await press('Make the bars');
    expect(bars()).toEqual(['1 C one', '2 Dm']);
  });

  test('says so if saving fails, and keeps the sequence open', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockFails = true;
    await makeBars();
    expect(textOf(app.root)).toContain('could not be saved');
    expect(bars()).toHaveLength(3);
    mockFails = false;
    await pressNamed('Bar 1');
    await press('Delete');
    expect(textOf(app.root)).not.toContain('could not be saved');
    await press('← Back');
    await press('×');
    expect(mockClose).toHaveBeenCalled();
  });

  test('inserts a sequence into the note, and closes', async () => {
    await makeBars();
    await press('Insert into the note');
    await press('Every time');
    await press('Insert on this page');
    await act(wait);
    const [sections, diagrams, where, path] =
      jest.mocked(planChart).mock.calls[0];
    expect(sections[0].chart!.bars.map(bar => bar.chords[0].shape)).toEqual(
      ['C', 'Am', 'F'].map(() => expect.any(Array)),
    );
    expect([diagrams, where, path]).toEqual(['all', 'this', mockPath]);
    expect(writeChart).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(textOf(app.root)).toContain('3 bars in 4/4');
  });

  test('asks before adding pages', async () => {
    mockHasRoom = false;
    await makeBars();
    await press('Insert into the note');
    await press('Insert on this page');
    expect(textOf(app.root)).toContain('can go on 2 new pages');
    expect(writeChart).not.toHaveBeenCalled();
    await press('Cancel');
    await press('Insert on this page');
    await press('Add 2 new pages');
    await act(wait);
    expect(writeChart).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalled();
  });

  test('shows why inserting failed, and keeps the changes that can be undone', async () => {
    jest
      .mocked(writeChart)
      .mockRejectedValueOnce(new Error('Another page is open now.'));
    await makeBars();
    await pressNamed('Bar 1');
    await press('Delete');
    await press('Insert into the note');
    await press('Insert on a new page');
    await act(wait);
    expect(textOf(app.root)).toContain('Another page is open now.');
    expect(mockClose).not.toHaveBeenCalled();
    // First to the options, and then to the bars.
    await press('← Back');
    expect(labels()).toContain('Insert on this page');
    await press('← Back');
    await press('Undo');
    expect(bars()).toHaveLength(3);
  });

  test('hides the tabs while writing', async () => {
    let finish = () => {};
    jest.mocked(writeChart).mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );
    const showsTabs = () =>
      app.root.findAll(n => n.props.accessibilityRole === 'tab').length > 0;
    await makeBars();
    await press('Insert into the note');
    expect(showsTabs()).toBe(true);
    await press('Insert on this page');
    await act(wait);
    expect(textOf(app.root)).toContain('Writing the chart');
    expect(showsTabs()).toBe(false);
    await act(async () => {
      finish();
      await wait();
    });
    expect(mockClose).toHaveBeenCalled();
    expect(showsTabs()).toBe(true);
  });

  describe('songs', () => {
    const openSongs = async () => {
      await go('Songs');
      await act(wait);
    };
    const parts = () =>
      app.root
        .findAllByType(Pressable)
        .filter(b => isVisible(b))
        .map(b => b.props.accessibilityLabel)
        .filter(name => /^Section \d+:/.test(name ?? ''))
        .map(name => name.replace('Section ', ''));
    /** Section 1 with three bars, and Section 2 without lyrics. */
    const makeTwo = async () => {
      await makeBars();
      await press('← Back');
      await press('Duplicate');
      await press('Only the music');
      await openSongs();
    };

    test('offers the Sections tool while there are no songs', async () => {
      await open('C');
      await openSongs();
      expect(textOf(app.root)).toContain('no songs yet');
      await press('Sections');
      expect(isOpen('Sections')).toBe(true);
    });

    test('puts sequences in order, and finds the song again', async () => {
      await makeTwo();
      expect(textOf(app.root)).toContain('no songs yet');
      await press('New song');
      await pressNamed('Add Section 1');
      await pressNamed('Add Section 2');
      await pressNamed('Add Section 1');
      expect(parts()).toEqual(['1: Section 1', '2: Section 2', '3: Section 1']);
      expect(textOf(app.root)).toContain('Song 1, 3 sections, 9 bars');
      await pressNamed('Section 2: Section 2');
      await press('Move up');
      const moved = ['1: Section 2', '2: Section 1', '3: Section 1'];
      expect(parts()).toEqual(moved);
      expect(labels()).not.toContain('Move up');
      // After the selected part.
      await pressNamed('Add Section 2');
      expect(parts()[1]).toBe('2: Section 2');
      await press('Remove');
      expect(parts()).toEqual(moved);
      await press('Undo');
      await press('Undo');
      expect(parts()).toEqual(moved);
      await press('← Back');
      act(() => app.unmount());

      // From the toolbar, without a selection.
      mockButton = 303;
      mockLyrics = [];
      await open();
      await openSongs();
      expect(textOf(app.root)).toContain('Section 2 → Section 1 → Section 1');
    });

    test('keeps versions of a song apart, and deletes one', async () => {
      await makeTwo();
      await press('New song');
      await pressNamed('Add Section 1');
      await press('Rename');
      await type('Ballad');
      await press('Use this name');
      await press('← Back');
      await pressNamed('Duplicate Ballad');
      await pressNamed('Add Section 2');
      await press('← Back');
      expect(textOf(app.root)).toContain('1 section, 3 bars');
      expect(textOf(app.root)).toContain('Section 1 → Section 2');
      await pressNamed('Delete Ballad');
      await press('Delete it');
      expect(textOf(app.root)).not.toContain('Ballad');
      expect(textOf(app.root)).toContain('Song 1');
    });

    test('follows changes to the sequences, and stays open', async () => {
      await makeTwo();
      await press('New song');
      await pressNamed('Add Section 1');
      await pressNamed('Add Section 2');
      await go('Sections');
      await press('← Back');
      await press('Section 1');
      await pressNamed('Bar 1');
      await press('Delete');
      await openSongs();
      expect(textOf(app.root)).toContain('Song 1, 2 sections, 5 bars');
      await go('Sections');
      await press('← Back');
      await pressNamed('Delete Section 2');
      expect(textOf(app.root)).toContain('also taken out of Song 1');
      await press('Delete it');
      await openSongs();
      expect(parts()).toEqual(['1: Section 1']);
    });

    test('inserts a song, with repeated parts by name or in full', async () => {
      await makeTwo();
      await press('New song');
      expect(labels()).not.toContain('Insert into the note');
      await pressNamed('Add Section 1');
      await press('Insert into the note');
      expect(textOf(app.root)).not.toContain('Repeated sections');
      await press('Cancel');
      await pressNamed('Add Section 2');
      await pressNamed('Add Section 1');
      mockHasRoom = false;
      await press('Insert into the note');
      await press('Insert on a new page');
      const sectionsIn = (call: number) =>
        jest
          .mocked(planChart)
          .mock.calls[call][0].map(({title, chart}) => [
            title,
            chart?.bars.length,
          ]);
      expect(sectionsIn(0)).toEqual([
        ['Section 1', 3],
        ['Section 2', 3],
        ['Section 1', undefined],
      ]);
      // More than one page, so it asks first.
      expect(textOf(app.root)).toContain('The chart needs 2 new pages');
      await press('Cancel');
      await press('In full');
      await press('Insert on a new page');
      expect(sectionsIn(1)[2]).toEqual(['Section 1', 3]);
      await press('Add 2 new pages');
      await act(wait);
      expect(writeChart).toHaveBeenCalledTimes(1);
      expect(mockClose).toHaveBeenCalledTimes(1);
    });

    test('keeps a change that could not be saved', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      await makeTwo();
      await press('New song');
      mockFails = true;
      await pressNamed('Add Section 1');
      expect(textOf(app.root)).toContain('could not be saved');
      await go('Sections');
      await openSongs();
      expect(parts()).toEqual(['1: Section 1']);
      mockFails = false;
      await pressNamed('Add Section 2');
      expect(textOf(app.root)).not.toContain('could not be saved');
    });
  });

  describe('performance', () => {
    const sound = {
      start: jest.fn(async () => Date.now() + 175),
      setPattern: jest.fn(async () => null),
      stop: jest.fn(async () => {}),
      keepAwake: jest.fn(async () => true),
    };
    beforeEach(() => {
      NativeModules.BardSound = sound;
      Object.values(sound).forEach(fn => fn.mockClear());
    });
    afterEach(() => {
      delete NativeModules.BardSound;
    });

    /** A note with one song of Section 1. */
    const makeSong = async () => {
      await makeBars();
      await go('Songs');
      await act(wait);
      await press('New song');
      await pressNamed('Add Section 1');
      await press('← Back');
    };
    const setTempo = async () => {
      await openSetting('Tempo');
      await type('120');
      await press('Use this tempo');
      await openSetting('Time signature');
      await press('4/4');
      await press('Use this time signature');
    };
    /** The option chosen in a row of the controls. */
    const checked = (row: string) =>
      app.root
        .findAllByType(Pressable)
        .find(
          b =>
            b.props.accessibilityLabel?.startsWith(`${row}: `) &&
            b.props.accessibilityState?.checked,
        )?.props.accessibilityLabel;
    const diagramCount = () =>
      app.root.findAll(
        n => n.type === DiagramView && n.props.shape !== undefined,
      ).length;
    const hasBeat = () =>
      app.root.findAll(n =>
        /^Beat( \d+)?$/.test(n.props.accessibilityLabel ?? ''),
      ).length > 0;
    const isMarked = () =>
      app.root.findAll(
        n => n.props.accessibilityLabel === 'The line being played',
      ).length > 0;
    const openPerformance = async () => {
      await go('Perform');
      await act(wait);
      await act(wait);
    };

    test('asks for a song first, and opens Songs', async () => {
      await open('C');
      await openPerformance();
      expect(textOf(app.root)).toContain('Make a song');
      await press('Songs');
      expect(isOpen('Songs')).toBe(true);
    });

    test('asks for the tempo and time signature, and opens Song settings', async () => {
      await makeSong();
      await openPerformance();
      // The only song opens at once.
      expect(textOf(app.root)).toContain('Section 1 C   Am  F one two three');
      expect(textOf(app.root)).toContain('Set the tempo and time signature');
      expect(labels()).not.toContain('Start');
      await press('Song settings');
      expect(isOpen('Song settings')).toBe(true);
    });

    test('clicks in time, and stops when the tool is left or Bard goes away', async () => {
      await makeSong();
      await setTempo();
      await openPerformance();
      expect(textOf(app.root)).toContain('120 BPM · 4/4');
      await press('Start');
      expect(sound.start).toHaveBeenCalledWith(120, [2, 0, 0, 0]);
      expect(sound.keepAwake).toHaveBeenCalledWith(true);
      expect(labels()).toContain('Stop');
      await press('← Back');
      expect(sound.stop).toHaveBeenCalled();
      expect(sound.keepAwake).toHaveBeenLastCalledWith(false);

      await openPerformance();
      sound.stop.mockClear();
      await press('Start');
      await act(async () => mockLife!({state: 3}));
      await act(wait);
      expect(sound.stop).toHaveBeenCalled();
      expect(labels()).toContain('Start');
    });

    test('remembers the scroll speed, and starts only with Start', async () => {
      await makeSong();
      await setTempo();
      await openPerformance();
      await pressNamed('Speed: 1 times the tempo');
      // Choosing a speed starts nothing.
      expect(sound.keepAwake).not.toHaveBeenCalled();
      expect(labels()).toContain('Start');
      expect(isMarked()).toBe(false);
      await press('← Back');
      act(() => app.unmount());

      mockButton = 303;
      mockLyrics = [];
      await open();
      await openPerformance();
      expect(checked('Speed')).toBe('Speed: 1 times the tempo');
      expect(sound.start).not.toHaveBeenCalled();
      // One Start for both.
      await press('Start');
      expect(sound.start).toHaveBeenCalledWith(120, [2, 0, 0, 0]);
      expect(sound.keepAwake).toHaveBeenCalledWith(true);
      expect(isMarked()).toBe(true);
      await press('Stop');
      expect(sound.stop).toHaveBeenCalled();
      expect(isMarked()).toBe(false);
      expect(sound.keepAwake).toHaveBeenLastCalledWith(false);
    });

    test('shows the tempo once, the beat only while it runs, and the diagrams above the sheet', async () => {
      await makeSong();
      await setTempo();
      await openPerformance();
      const text = textOf(app.root);
      expect(text.split('120 BPM')).toHaveLength(2);
      expect(hasBeat()).toBe(false);
      await press('Start');
      expect(hasBeat()).toBe(true);
      await press('Stop');
      expect(hasBeat()).toBe(false);
      // The diagrams are part of the controls, so they stay when the sheet scrolls.
      expect(checked('Diagrams')).toBe('Diagrams: At the top');
      const atTop = diagramCount();
      await pressNamed('Diagrams: Off');
      expect(checked('Diagrams')).toBe('Diagrams: Off');
      // Other tools stay open behind Perform, with diagrams of their own.
      const others = diagramCount();
      expect(atTop - others).toBe(3);
      // One under each chord name in the sheet.
      await pressNamed('Diagrams: Under each chord');
      expect(diagramCount() - others).toBe(3);
      expect(textOf(app.root)).not.toContain('C   Am  F');
      expect(textOf(app.root)).toContain('one');
    });

    test('hides the settings while the song plays', async () => {
      await makeSong();
      await setTempo();
      await openPerformance();
      const settingRows = ['Speed', 'Sound', 'Beat', 'Diagrams'];
      expect(settingRows.map(checked).every(Boolean)).toBe(true);
      await press('Start');
      expect(settingRows.map(checked).some(Boolean)).toBe(false);
      expect(hasBeat()).toBe(true);
      await press('Stop');
      expect(settingRows.map(checked).every(Boolean)).toBe(true);
    });

    test('opens a song from Songs', async () => {
      await makeSong();
      await press('New song');
      await pressNamed('Add Section 1');
      await press('Rename');
      await type('Second');
      await press('Use this name');
      // From the song.
      await press('Perform');
      await act(wait);
      await act(wait);
      expect(isOpen('Perform')).toBe(true);
      expect(textOf(app.root)).toContain('Second');
      expect(textOf(app.root)).not.toContain('Which song');
      // From the list.
      await go('Songs');
      await act(wait);
      await press('← Back');
      await pressNamed('Perform Song 1');
      await act(wait);
      await act(wait);
      expect(isOpen('Perform')).toBe(true);
      expect(textOf(app.root)).toContain('Song 1');
      expect(textOf(app.root)).not.toContain('Second');
    });

    test('remembers the sound for all notes, and plays only the beat without it', async () => {
      await makeSong();
      await setTempo();
      await openPerformance();
      await pressNamed('Sound: Off');
      await press('Start');
      expect(sound.start).not.toHaveBeenCalled();
      expect(labels()).toContain('Stop');
      await press('Stop');
      act(() => app.unmount());

      mockPath = '/Note/Other.note';
      await makeSong();
      await setTempo();
      await openPerformance();
      await press('Start');
      expect(sound.start).not.toHaveBeenCalled();
    });
  });

  test('keeps both tabs, and leaves lyrics out of the chords', async () => {
    await makeBars();
    await go('Chords');
    expect(shapes()).toHaveLength(3);
    await press('Read them as chords');
    expect(textOf(app.root)).toContain('Not a chord: “one”');
    await go('Sections');
    expect(bars()).toHaveLength(3);
    await press('← Back');
    expect(textOf(app.root)).toContain('3 bars in 4/4');
  });
});
