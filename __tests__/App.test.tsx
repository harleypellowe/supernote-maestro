import React from 'react';
import {Pressable, Text, TextInput} from 'react-native';
import renderer, {act, type ReactTestRenderer} from 'react-test-renderer';
import App from '../App';
import {readHandwritten} from '../src/chord';
import {DiagramView} from '../src/DiagramView';
import {insertDiagrams} from '../src/insert';

let mockTexts: string[] = [];
const mockRead = readHandwritten;
const mockClose = jest.fn();
let mockPath = '/Note/Song.note';
let mockFails = false;
// The folders that exist on the device.
const mockFolders = new Set<string>();
jest.mock('sn-plugin-lib', () => ({
  PluginManager: {
    registerButtonListener: () => ({remove: () => {}}),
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
jest.mock('../src/insert', () => ({insertDiagrams: jest.fn(async () => {})}));
jest.mock('../src/lasso', () => ({
  readSelection: async () => ({
    target: {notePath: mockPath},
    words: mockTexts.map(raw => ({raw, box: {}, ...mockRead(raw)})),
  }),
}));

let app: ReactTestRenderer;
const wait = () => new Promise<void>(resolve => setTimeout(resolve, 150));
async function open(...texts: string[]) {
  mockTexts = texts;
  await act(async () => {
    app = renderer.create(<App />);
  });
  await act(wait);
}
const textOf = (node: renderer.ReactTestInstance) =>
  node
    .findAllByType(Text)
    .map(t => [t.props.children].flat().join(''))
    .join(' ');
const press = (label: string) =>
  act(async () => {
    app.root
      .findAllByType(Pressable)
      .find(button => textOf(button).startsWith(label))!
      .props.onPress();
    await wait();
  });
const type = (text: string) =>
  act(async () => app.root.findByType(TextInput).props.onChangeText(text));
const inserted = () =>
  jest.mocked(insertDiagrams).mock.calls[0][0].map(item => item.name);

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
    jest.mocked(insertDiagrams).mock.calls[0][0].map(item => item.shape),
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

test('corrects a name from the shapes', async () => {
  await open('C');
  await press('C');
  await press('Correct the name');
  await type('Cm');
  await press('Use this chord');
  await press('Insert');
  expect(inserted()).toEqual(['Cm']);
});

test('leaves chords out', async () => {
  await open('C', 'G');
  await press('C');
  await press('Leave it out');
  await press('Insert');
  expect(inserted()).toEqual(['G']);
});

test('keeps the chords if inserting fails', async () => {
  jest.mocked(insertDiagrams).mockRejectedValueOnce(new Error('No room.'));
  await open('C');
  await press('Insert');
  expect(textOf(app.root)).toContain('No room.');
  expect(mockClose).not.toHaveBeenCalled();
});

test('does not offer to insert nothing', async () => {
  await open('hello');
  expect(textOf(app.root)).not.toContain('Insert');
});
