import {songLinesOf} from '../src/draft';
import {signatureOf} from '../src/key';
import {
  correctLine,
  isStillThere,
  keepWords,
  keptWords,
  lineOf,
  replaceInLines,
  writtenWords,
} from '../src/lines';
import {stressesOf} from '../src/rhymes';
import {THEMES} from '../src/themes';
import {baseForms, findSynonyms} from '../src/thesaurus';

jest.mock('sn-plugin-lib', () => ({}));

const wordsFor = (word: string, title: string) =>
  findSynonyms(word).senses.flatMap(sense =>
    sense.groups.filter(g => g.title === title).flatMap(g => g.words),
  );

test('finds words with the same, a similar and the opposite meaning', () => {
  expect(wordsFor('cry', 'Same')).toContain('weep');
  expect(wordsFor('cry', 'Opposite')).toContain('laugh');
  expect(wordsFor('walk', 'More exact')).toEqual(
    expect.arrayContaining(['stroll', 'march']),
  );
  expect(wordsFor('sad', 'Similar')).toContain('melancholy');
  expect(wordsFor('happy', 'Opposite')).toContain('unhappy');
  expect(wordsFor('love', 'Same')).not.toContain('love');
});

test('finds the meanings of other forms of a word', () => {
  expect(findSynonyms('Cried,').found).toEqual(['cry']);
  expect(findSynonyms('running').found).toContain('run');
  expect(findSynonyms("runnin'").found).toContain('run');
  expect(findSynonyms('went').found).toEqual(['go']);
  expect(baseForms('loved')).toContain('love');
  expect(baseForms('kisses')).toContain('kiss');
  expect(baseForms('kiss')).toEqual([]);
  expect(findSynonyms('flurbing')).toEqual({
    word: 'flurbing',
    found: [],
    senses: [],
  });
});

test('has only words in the themes that the rhyming dictionary knows', () => {
  const unknown = THEMES.flatMap(({words}) => words).filter(
    word => !stressesOf(word),
  );
  expect([...new Set(unknown)]).toEqual([]);
  expect(THEMES.filter(({words}) => words.length < 30)).toEqual([]);
  expect(new Set(THEMES.map(({name}) => name)).size).toBe(THEMES.length);
});

test('keeps words in a line of their own, which is not sung', () => {
  const once = keepWords([lineOf('the city sleeps')], ['ember', 'ghost']);
  expect(once.map(line => line.text)).toEqual([
    'the city sleeps',
    '',
    'Words: ember, ghost',
  ]);
  expect(once[2].leftOut).toBe(true);
  const twice = keepWords(once, ['ghost', 'rain']);
  expect(twice[2].text).toBe('Words: ember, ghost, rain');
  expect(twice).toHaveLength(3);
  expect(keptWords(twice)).toEqual(['ember', 'ghost', 'rain']);
  expect(keepWords([], ['rain']).map(line => line.text)).toEqual([
    'Words: rain',
  ]);
  // Not in a sequence either.
  expect(
    songLinesOf({id: '1', chords: [], lyrics: twice.map(l => l.text!)}),
  ).toHaveLength(1);
  // It can become a line to sing.
  expect(correctLine(twice[2], 'ember and ghost').leftOut).toBe(false);
});

test('replaces one word of a line, with its capital and its comma', () => {
  const lines = [lineOf('Night, oh night')];
  const [first, , last] = writtenWords(lines, 0);
  const next = replaceInLines(lines, first, 'light');
  expect(next[0].text).toBe('Light, oh night');
  expect(isStillThere(next, first)).toBe(false);
  expect(isStillThere(next, last)).toBe(true);
  expect(replaceInLines(lines, last, 'light')[0].text).toBe('Night, oh light');
});

test.each([
  [0, false, 'no sharps or flats'],
  [2, false, '2 sharps'],
  [5, false, '1 flat'],
  [1, false, '5 flats'],
  [9, true, 'no sharps or flats'],
  [1, true, '4 sharps'],
  [3, true, '6 flats'],
])('says the key signature of %d, minor: %s', (tonic, minor, text) => {
  expect(signatureOf({tonic, minor}, [])).toBe(text);
});
