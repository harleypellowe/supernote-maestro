import {
  formGroups,
  isChordLine,
  makeForm,
  ownForms,
  patternText,
  readPattern,
  rhymesOf,
  targetsFor,
  valueOf,
} from '../src/forms';
import {countLine, countText, offBy, stressOf} from '../src/syllables';

jest.mock('sn-plugin-lib', () => ({}));

const forms = formGroups().flatMap(group => group.forms);
const form = (id: string) => forms.find(f => f.id === id)!;

test('has a rhyme letter for each line of the built-in forms', () => {
  expect(new Set(forms.map(f => f.id)).size).toBe(forms.length);
  for (const {lines, rhyme} of forms) {
    expect(rhyme?.length ?? lines.length).toBe(lines.length);
  }
});

test('reads patterns', () => {
  expect(readPattern(' 8 - 6–7:9')).toEqual([
    {min: 8, max: 8},
    {min: 6, max: 6},
    {min: 7, max: 9},
  ]);
  for (const bad of [
    '',
    '8-',
    '0-5',
    '9:7',
    '8,6',
    '31',
    '1-'.repeat(20) + 1,
  ]) {
    expect(readPattern(bad)).toBeNull();
  }
});

test('describes patterns', () => {
  expect(patternText(form('common'))).toBe('8-6-8-6, rhyming ABAB');
  expect(patternText(form('pentameter'))).toBe('10–11 in every line');
  expect(patternText(form('sonnet'))).toContain('14 lines of 10–11');
});

test('makes forms that can be saved and read again', () => {
  const made = makeForm('  My  song ', '8-6:7', 'a b', forms);
  expect(made).toMatchObject({name: 'My song', rhyme: 'AB'});
  expect(ownForms(new Map([[made.id, valueOf(made)]]))).toEqual([made]);
  const plain = makeForm('Plain', '8', '', forms);
  expect(ownForms(new Map([[plain.id, valueOf(plain)]]))).toEqual([plain]);
  expect(ownForms(new Map([['own:Broken', 'x']]))).toEqual([]);
});

test('says what to fix in a form', () => {
  const make = (name: string, pattern: string, rhyme: string) => () =>
    makeForm(name, pattern, rhyme, forms);
  expect(make(' ', '8', '')).toThrow('a name');
  expect(make('HAIKU', '8', '')).toThrow('already a form');
  expect(make('a', '8-', '')).toThrow('Type the syllables');
  expect(make('a', '8-6', 'A1')).toThrow('letters only');
  expect(make('a', '8-6', 'ABA')).toThrow('so 2 in all, but there are 3');
  expect(make('a'.repeat(300), '8', '')).toThrow('too long');
});

test('repeats the form, and skips lines that are left out', () => {
  const mins = (leftOut: boolean[], start: number) =>
    targetsFor(form('haiku'), leftOut, start).map(t => t?.min ?? null);
  expect(mins([false, true, false, false, false], 0)).toEqual([
    5,
    null,
    7,
    5,
    5,
  ]);
  expect(mins([false, false], 1)).toEqual([7, 5]);
});

test('tells chord names from lyrics', () => {
  expect(isChordLine('C  G/B | Am7 F#m')).toBe(true);
  expect(isChordLine('A')).toBe(true);
  for (const lyrics of ['', '|', 'A day', 'Be mine', 'Am I', 'Go', 'Chorus']) {
    expect(isChordLine(lyrics)).toBe(false);
  }
});

// Verse that is known to have the form.
const VERSES: [string, string[]][] = [
  [
    'common',
    [
      'Amazing grace how sweet the sound',
      'That saved a wretch like me',
      'I once was lost but now am found',
      'Was blind but now I see',
    ],
  ],
  [
    'ballad',
    [
      'It is an ancient mariner',
      'And he stoppeth one of three',
      'By thy long grey beard and glittering eye',
      'Now wherefore stopp’st thou me',
    ],
  ],
  [
    'long',
    [
      'When I survey the wondrous cross',
      'On which the prince of glory died',
      'My richest gain I count but loss',
      'And pour contempt on all my pride',
    ],
  ],
  [
    'short',
    [
      'Blest be the tie that binds',
      'Our hearts in Christian love',
      'The fellowship of kindred minds',
      'Is like to that above',
    ],
  ],
  [
    'pentameter',
    [
      'Shall I compare thee to a summer’s day',
      'To be or not to be that is the question',
      'But soft what light through yonder window breaks',
      'If music be the food of love play on',
    ],
  ],
  [
    'tetrameter',
    [
      'Whose woods these are I think I know',
      'His house is in the village though',
      'She walks in beauty like the night',
      'Of cloudless climes and starry skies',
    ],
  ],
  [
    'limerick',
    [
      'There was an old man with a beard',
      'Who said it is just as I feared',
      'Two owls and a hen',
      'Four larks and a wren',
      'Have all built their nests in my beard',
    ],
  ],
];
test.each(VERSES)('known verse fits: %s', (id, lines) => {
  const targets = targetsFor(
    form(id),
    lines.map(() => false),
    0,
  );
  const result = lines.map((line, i) => {
    const count = countLine(line);
    return `${offBy(count, targets[i]!)} ${countText(
      count,
    )} ${line}: ${stressOf(count, targets[i]!)}`;
  });
  if (process.env.SHOW) {
    console.log(result.join('\n'));
  }
  expect(result.filter(r => !r.startsWith('0 '))).toEqual([]);
});

describe('rhyme schemes', () => {
  // As in "A", or "B none night" for a line compared with an earlier one.
  const scheme = (id: string, words: (string | null)[], start = 0) =>
    rhymesOf(
      form(id),
      words.map(word => ({
        lastWord: word === '-' ? null : word,
        leftOut: word === null,
      })),
      start,
    ).map(
      r =>
        r &&
        [r.letter, ...(r.match ? [r.match.kind, r.match.word] : [])].join(' '),
    );

  test('compares lines with the same letter', () => {
    expect(scheme('common', ['sound', 'me', 'found', 'day'])).toEqual([
      'A',
      'B',
      'A perfect sound',
      'B none me',
    ]);
    expect(scheme('haiku', ['a', 'b'])).toEqual([null, null]);
  });

  test('starts again with each verse, and skips lines left out', () => {
    expect(
      scheme('common', ['sound', null, 'me', 'found', 'see', 'night', 'day']),
    ).toEqual(['A', null, 'B', 'A perfect sound', 'B perfect me', 'A', 'B']);
  });

  test('starts in the middle of a form', () => {
    expect(scheme('sonnet', ['day', 'sea', 'night'], 2)).toEqual([
      'A',
      'B',
      'C',
    ]);
  });

  test('takes the best rhyme of the earlier lines', () => {
    expect(
      scheme('limerick', ['beard', 'cat', 'hen', 'wren', 'feared']),
    ).toEqual(['A', 'A none beard', 'B', 'B perfect hen', 'A perfect beard']);
  });

  test('does not call an unknown or unread word wrong', () => {
    expect(scheme('common', ['flurbight', '-', 'night', 'day'])).toEqual([
      'A',
      'B',
      'A  flurbight',
      'B',
    ]);
  });

  test('accepts the rhymes of known verse', () => {
    const ends = VERSES.filter(([id]) => ['long', 'limerick'].includes(id));
    for (const [id, lines] of ends) {
      const words = lines.map(line => line.split(' ').pop()!);
      expect(scheme(id, words).filter(r => r!.includes('none'))).toEqual([]);
    }
  });
});
