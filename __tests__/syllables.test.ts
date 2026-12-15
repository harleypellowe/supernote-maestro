import {
  countLine,
  countText,
  countWord,
  guessSyllables,
  offBy,
  usualCount,
} from '../src/syllables';

test('counts the syllables of a line', () => {
  const line = countLine('I walk alone tonight');
  expect(line.words.map(w => w.min)).toEqual([1, 1, 2, 2]);
  expect([line.min, line.max, line.guessed]).toEqual([6, 6, false]);
});

test('keeps the words as they were written', () => {
  expect(countLine('Moon-light, I’m DANCING!').words.map(w => w.word)).toEqual(
    ['Moon', 'light', 'I’m', 'DANCING'],
  );
});

test('gives a range for words said in more than one way', () => {
  expect(countWord('fire')).toMatchObject({min: 1, max: 2, guessed: false});
  expect(countText(countLine('every fire'))).toBe('3–5');
});

test('counts endings the dictionary does not have', () => {
  expect(countWord("rose's")).toMatchObject({min: 2, max: 2, guessed: false});
  expect(countWord("tonight's")).toMatchObject({min: 2, max: 2, guessed: false});
});

test('guesses words that are not in the dictionary', () => {
  expect(countWord('flurbing')).toMatchObject({min: 2, max: 2, guessed: true});
  expect(countLine('the flurbing night').guessed).toBe(true);
  expect(guessSyllables('glorp')).toBe(1);
  expect(guessSyllables('snarkle')).toBe(2);
  expect(guessSyllables('blanted')).toBe(2);
  expect(guessSyllables('blamed')).toBe(1);
  expect(guessSyllables('shmake')).toBe(1);
  expect(guessSyllables('zibberish')).toBe(3);
});

test('finds the count that most lines have', () => {
  const lines = [
    'I walk alone tonight',
    'the city sleeps',
    'I hear the river flow',
    'and you are gone at last',
  ].map(countLine);
  expect(lines.map(countText)).toEqual(['6', '4', '6', '6']);
  expect(usualCount(lines)).toBe(6);
  expect(offBy(lines[1], 6)).toBe(-2);
  expect(offBy(lines[0], 6)).toBe(0);
  expect(offBy(countLine('I walk alone tonight with you'), 6)).toBe(2);
});

test('lets a line said in more than one way fit', () => {
  const lines = ['the fire burns', 'the night is long', 'my heart is cold'];
  expect(usualCount(lines.map(countLine))).toBe(4);
});

test('finds no usual count without a majority', () => {
  const lines = ['one', 'one two', 'one two three'].map(countLine);
  expect(usualCount(lines)).toBeNull();
  // Half is not enough.
  expect(usualCount(['one two', 'one two', 'one', 'one'].map(countLine))).toBeNull();
  expect(usualCount([countLine('alone')])).toBeNull();
});
