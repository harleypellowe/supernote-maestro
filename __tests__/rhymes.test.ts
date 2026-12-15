import {findRhymes, syllablesIn, wordsIn} from '../src/rhymes';

const group = (word: string, title: string, sound = 0) =>
  findRhymes(word, sound).groups.find(g => g.title === title);
const wordsOf = (word: string, title: string, sound = 0) =>
  group(word, title, sound)?.lists.flatMap(list => list.words) ?? [];

test('finds perfect rhymes, common ones first', () => {
  const rhymes = findRhymes('night');
  expect(rhymes.groups[0].title).toBe('Perfect rhymes');
  const [one, two] = rhymes.groups[0].lists;
  expect(one.syllables).toBe(1);
  expect(one.words.slice(0, 12)).toEqual(
    expect.arrayContaining(['light', 'right', 'fight']),
  );
  expect(two.syllables).toBe(2);
  expect(two.words).toEqual(expect.arrayContaining(['tonight', 'delight']));
  expect(one.words).not.toContain('night');
});

test('leaves out words that sound the same', () => {
  expect(wordsOf('right', 'Perfect rhymes')).not.toContain('write');
  expect(wordsOf('right', 'Perfect rhymes')).toContain('light');
});

test('finds near rhymes with alike consonants', () => {
  expect(wordsOf('time', 'Near rhymes')).toEqual(
    expect.arrayContaining(['line', 'mine', 'mind']),
  );
  expect(wordsOf('time', 'Perfect rhymes')).toContain('rhyme');
  expect(wordsOf('time', 'Near rhymes')).not.toContain('rhyme');
});

test('puts rhymes on a weaker stress after the strong ones', () => {
  const words = wordsOf('me', 'Perfect rhymes');
  expect(words.indexOf('agree')).toBeLessThan(words.indexOf('artsy'));
});

test('rhymes the end of a word with an earlier stress', () => {
  expect(wordsOf('yesterday', 'Rhymes with the end of the word')).toEqual(
    expect.arrayContaining(['day', 'away']),
  );
});

test('offers each way to say a word that rhymes differently', () => {
  const rhymes = findRhymes('live');
  expect(rhymes.sounds).toHaveLength(2);
  const give = rhymes.sounds.findIndex(s => s === 'like give');
  expect(give).toBeGreaterThanOrEqual(0);
  expect(wordsOf('live', 'Perfect rhymes', give)).toContain('give');
  expect(wordsOf('live', 'Perfect rhymes', 1 - give)).toContain('drive');
  expect(findRhymes('night').sounds).toEqual([]);
});

test('uses a word that ends the same way for an unknown word', () => {
  const rhymes = findRhymes('flurbight');
  expect(rhymes.like).not.toBeNull();
  expect(rhymes.like!.endsWith('ight')).toBe(true);
  expect(wordsOf('flurbight', 'Perfect rhymes')).toContain('light');
});

test('finds nothing for a word without letters in common', () => {
  expect(findRhymes('').groups).toEqual([]);
});

test('reads words from recognized text', () => {
  expect(wordsIn('Under the Moon-light,\nI’m DANCING!')).toEqual([
    'under',
    'the',
    'moon',
    'light',
    "i'm",
    'dancing',
  ]);
  expect(findRhymes('Dancing!').word).toBe('dancing');
});

test('counts syllables', () => {
  expect(syllablesIn('yesterday')).toBe(3);
  expect(syllablesIn('night')).toBe(1);
  expect(syllablesIn('flurbight')).toBeNull();
});
