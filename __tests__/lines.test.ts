import {wordAt} from '../src/draft';
import {lineOf, typedLines} from '../src/lines';

jest.mock('sn-plugin-lib', () => ({}));

const old = ['one day', 'two nights', 'three'].map((text, source) => ({
  ...lineOf(text),
  source,
}));
const sources = (...texts: string[]) =>
  typedLines(texts, old).map(line => line.source);

test('finds the lines again after editing', () => {
  expect(sources('one day', 'two nights', 'three')).toEqual([0, 1, 2]);
  expect(sources('one way', 'two nights', 'three')).toEqual([0, 1, 2]);
  expect(sources('one day', 'two lights', 'three')).toEqual([0, 1, 2]);
  expect(sources('one way', 'two lights', 'four')).toEqual([0, 1, 2]);
  expect(sources('one day', 'three')).toEqual([0, 2]);
  expect(sources('three', 'one day')).toEqual([2, 0]);
  expect(sources('one day', 'new', 'two nights', 'three')).toEqual([
    0,
    undefined,
    1,
    2,
  ]);
  expect(sources('new', 'one day', 'two nights', 'three', 'last')).toEqual([
    undefined,
    0,
    1,
    2,
    undefined,
  ]);
});

test('keeps what was left out, also for a corrected line', () => {
  const lines = [{...lineOf('Chorus'), leftOut: true}, lineOf('the city')];
  expect(
    typedLines(['Chorus 2', 'the city'], lines).map(line => line.leftOut),
  ).toEqual([true, false]);
});

test('finds the word with the cursor', () => {
  const text = '\n  Oh,  rock-n-roll \n\n\nthe “day”\n';
  const at = (part: string, offset = 0) => {
    const found = wordAt(text, text.indexOf(part) + offset);
    return found && [found.word, found.line, found.position];
  };
  expect(at('Oh')).toEqual(['Oh', 0, 0]);
  expect(at('Oh', 2)).toEqual(['Oh', 0, 0]);
  expect(at('the', 1)).toEqual(['the', 2, 0]);
  expect(at('day', 3)).toEqual(['day', 2, 1]);
  expect(wordAt(text, 0)).toBeNull();
  expect(wordAt(text, text.length)).toBeNull();
  expect(wordAt('', 0)).toBeNull();
});
