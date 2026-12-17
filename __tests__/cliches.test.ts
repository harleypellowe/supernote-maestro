import {checkLyrics} from '../src/cliches';

const marked = (text: string, kind: string) =>
  checkLyrics(text)
    .pieces.filter(({mark}) => mark === kind)
    .map(piece => piece.text)
    .join('')
    .trim();

test('keeps the whole text, with the place of each piece', () => {
  const text = '  My  Heart of gold,\n\nC G Am\nit’s late…\n';
  const {pieces} = checkLyrics(text);
  expect(pieces.map(piece => piece.text).join('')).toBe(text);
  for (const {text: part, start} of pieces) {
    expect(text.slice(start, start + part.length)).toBe(part);
  }
});

test('finds phrases in other forms, with capitals and punctuation', () => {
  expect(marked('You were Breakin’ my heart, again', 'cliche')).toBe(
    'Breakin’ my heart',
  );
  expect(marked('I can’t live without you', 'cliche')).toBe(
    'can’t live without you',
  );
  expect(checkLyrics('hand in hand, side by side').cliches).toBe(2);
});

test('finds only whole words, inside one line', () => {
  expect(checkLyrics('the sand in handfuls').cliches).toBe(0);
  expect(checkLyrics('head over\nheels').cliches).toBe(0);
});

test('finds words that are common in songs, but not twice in a cliché', () => {
  const check = checkLyrics('baby, a heart of gold');
  expect([check.cliches, check.common]).toEqual([1, 1]);
  expect(marked('baby, a heart of gold', 'common')).toBe('baby');
});

test('counts a word once for each different line', () => {
  const lines = ['the window is open', 'a window, a window', 'window of mine'];
  const chorus = [...lines, 'a window, a window', 'the window is open'];
  expect(checkLyrics(chorus.join('\n')).repeated).toEqual([]);
  const text = [...chorus, 'close the window'].join('\n');
  expect(checkLyrics(text).repeated).toEqual([{word: 'window', lines: 4}]);
});

test('leaves out chords and kept words', () => {
  const {cliches, common} = checkLyrics('C G Am\nWords: baby, love');
  expect([cliches, common]).toEqual([0, 0]);
});
