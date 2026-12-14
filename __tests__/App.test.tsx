import React from 'react';
import {Pressable, Text, TextInput} from 'react-native';
import renderer, {act, type ReactTestRenderer} from 'react-test-renderer';
import App from '../App';
import {readHandwritten} from '../src/chord';
import {insertDiagrams} from '../src/insert';

let mockTexts: string[] = [];
const mockRead = readHandwritten;
const mockClose = jest.fn();
jest.mock('sn-plugin-lib', () => ({
  PluginManager: {
    registerButtonListener: () => ({remove: () => {}}),
    closePluginView: () => mockClose(),
  },
}));
jest.mock('../src/permissions', () => ({ensurePermission: async () => {}}));
jest.mock('../src/insert', () => ({insertDiagrams: jest.fn(async () => {})}));
jest.mock('../src/lasso', () => ({
  readSelection: async () => ({
    target: {},
    details: '',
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

beforeEach(() => jest.clearAllMocks());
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
