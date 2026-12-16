import {TIME_SIGNATURES} from '../src/defaults';
import {
  beatStrums,
  emptyBar,
  fitBar,
  lostIn,
  moveBar,
  moveWords,
  newId,
  newName,
  setChord,
  slotName,
  slotsOf,
  type Bar,
} from '../src/sequence';
import {
  barsOf,
  correctLine,
  kindOf,
  lineOf,
  placeItems,
  textOfLine,
  type SongLine,
} from '../src/song';

jest.mock('sn-plugin-lib', () => ({}));

const sung = (...words: string[]): Bar[] =>
  words.map(text => ({
    ...emptyBar('4/4'),
    words: text.split(' ').filter(Boolean),
  }));
const textOf = (bars: Bar[]) => bars.map(bar => bar.words.join(' '));

describe('moving words', () => {
  const bars = sung('Amazing grace how sweet', 'the sound', 'that saved', 'a');
  const at = (bar: number, word: number) => ({bar, word});

  test.each([
    // Everything after it in the bar moves along.
    [at(0, 1), at(0, 1), 1, 'Amazing|grace how sweet the sound|that saved|a'],
    // To the end of an earlier bar, with everything before it.
    [at(1, 1), at(1, 1), 0, 'Amazing grace how sweet the sound||that saved|a'],
    [at(2, 0), at(2, 0), 1, 'Amazing grace how sweet|the sound that|saved|a'],
    // Over a bar in between.
    [at(0, 3), at(0, 3), 2, 'Amazing grace how||sweet the sound that saved|a'],
    [at(3, 0), at(3, 0), 1, 'Amazing grace how sweet|the sound that saved a||'],
    // From both sides.
    [at(0, 3), at(2, 0), 1, 'Amazing grace how|sweet the sound that|saved|a'],
    // Selected from the end to the start.
    [at(2, 0), at(0, 3), 1, 'Amazing grace how|sweet the sound that|saved|a'],
    // Already there.
    [at(1, 0), at(1, 1), 1, 'Amazing grace how sweet|the sound|that saved|a'],
  ])('%j to %j goes to bar %i', (a, b, target, expected) => {
    expect(textOf(moveWords(bars, a, b, target)).join('|')).toBe(expected);
  });

  test('never changes the order of the words', () => {
    const places = bars.flatMap(({words}, bar) =>
      words.map((_, word) => ({bar, word})),
    );
    const all = textOf(bars).join(' ');
    for (const a of places) {
      for (const b of places) {
        for (let target = 0; target < bars.length; target++) {
          const moved = moveWords(bars, a, b, target);
          expect(moved.flatMap(bar => bar.words).join(' ')).toBe(all);
        }
      }
    }
  });
});

test('moves a bar with everything in it', () => {
  const bars = sung('a', 'b', 'c', 'd');
  expect(textOf(moveBar(bars, 0, 4))).toEqual(['b', 'c', 'd', 'a']);
  expect(textOf(moveBar(bars, 3, 0))).toEqual(['d', 'a', 'b', 'c']);
  expect(textOf(moveBar(bars, 1, 2))).toEqual(['a', 'b', 'c', 'd']);
});

test('every time signature has whole slots, and starts with a beat', () => {
  for (const time of TIME_SIGNATURES) {
    expect(Number.isInteger(slotsOf(time))).toBe(true);
    expect(beatStrums(time)).toHaveLength(slotsOf(time));
    expect(beatStrums(time)[0]).toBe('down');
  }
  const names = (time: string) =>
    beatStrums(time)
      .map((_, i) => slotName(i, time) || '.')
      .join(' ');
  expect(names('4/4')).toBe('1 & 2 & 3 & 4 &');
  expect(names('6/8')).toBe('1 . . 2 . .');
  expect(names('7/8')).toBe('1 2 3 4 5 6 7');
  expect(names('2/2')).toBe('1 . . . 2 . . .');
});

test('counts what a shorter bar loses', () => {
  let bar: Bar = {...emptyBar('4/4'), strums: beatStrums('4/4'), words: ['a']};
  bar = setChord(setChord(setChord(bar, 6, 'G'), 0, 'C'), 6, 'G7');
  expect(bar.chords).toEqual([
    {slot: 0, name: 'C'},
    {slot: 6, name: 'G7'},
  ]);
  expect(lostIn([bar], '3/4')).toEqual({chords: 1, strums: 1});
  expect(fitBar(bar, '3/4')).toEqual({
    chords: [{slot: 0, name: 'C'}],
    strums: beatStrums('3/4'),
    words: ['a'],
  });
  expect(lostIn([bar], '5/4')).toEqual({chords: 0, strums: 0});
  expect(setChord(bar, 6, null).chords).toHaveLength(1);
});

test('finds free names and growing IDs', () => {
  const one = {
    id: 'zzzzzzzzz',
    name: 'Sequence 1',
    timeSignature: '4/4',
    bars: [],
  };
  expect(newName([one, {...one, name: 'Verse'}])).toBe('Sequence 2');
  expect(parseInt(newId([one]), 36)).toBeGreaterThan(parseInt(one.id, 36));
});

test.each([
  ['C G Am F', 'chords'],
  ['A', 'chords'],
  ['Am Dm E7', 'chords'],
  ['Cmoj7 Grn', 'chords'],
  ['amazing grace how', 'lyrics'],
  ['A man a plan', 'lyrics'],
  ["I'm in love", 'lyrics'],
  ['Hallelujah', 'lyrics'],
  ['été à Paris', 'lyrics'],
])('“%s” are %s', (text, kind) => {
  expect(kindOf(text.split(' '))).toBe(kind);
});

test('places words by the gaps, or else by their letters', () => {
  const boxes = [
    {left: 0, right: 10},
    {left: 50, right: 90},
  ];
  expect(placeItems('a word', boxes).map(item => item.left)).toEqual([0, 50]);
  expect(placeItems('abc def gh', boxes).map(item => item.left)).toEqual([
    0, 36, 72,
  ]);
  expect(placeItems('', boxes)).toEqual([]);
  expect(placeItems('a', [])).toHaveLength(1);
});

describe('dividing a song into bars', () => {
  const line = (
    kind: SongLine['kind'],
    items: [string, number][],
    barLines: number[] = [],
  ): SongLine => ({
    kind,
    items: items.map(([text, left]) => ({text, left, right: left + 60})),
    barLines,
  });
  const show = (lines: SongLine[], time = '4/4') =>
    barsOf(lines, time).map(
      bar =>
        `${bar.chords
          .map(c => `${c.slot}${c.name}`)
          .join(' ')}: ${bar.words.join(' ')}`,
    );

  test('starts a bar at each chord, with the words under it', () => {
    const lines = [
      line('chords', [
        ['G', 200],
        ['C', 600],
      ]),
      line('lyrics', [
        ['A-', 0],
        ['mazing', 190],
        ['grace', 400],
        ['how', 580],
      ]),
      line('chords', [['D', 300]]),
      line('lyrics', [
        ['that', 0],
        ['saved', 310],
      ]),
      line('lyrics', [['Again', 0]]),
    ];
    expect(show(lines)).toEqual([
      '0G: A- mazing grace',
      // What comes before the first chord of a line belongs to the bar before.
      '0C: how that',
      '0D: saved',
      ': Again',
    ]);
    expect(barsOf(lines, '4/4')[0].strums).toEqual(beatStrums('4/4'));
  });

  test('uses bar lines if there are some', () => {
    const chords: [string, number][] = [
      ['C', 100],
      ['G', 300],
      ['F', 600],
    ];
    const lines = [
      line('chords', chords, [900, 50, 500]),
      line('lyrics', [
        ['one', 0],
        ['two', 520],
      ]),
    ];
    expect(show(lines)).toEqual(['0C 4G: one', '0F: two']);
    expect(show([line('chords', chords, [500])], '3/4')).toEqual([
      '0C 2G: ',
      '0F: ',
    ]);
  });

  test('uses bar lines among the lyrics', () => {
    const boxes = [{left: 0, right: 1000}];
    const sungLine = lineOf('lyrics', "/I'd like to be/ your mother", boxes);
    expect(textOfLine(sungLine)).toBe("| I'd like to be | your mother");
    expect(show([sungLine])).toEqual([": I'd like to be", ': your mother']);

    // They divide the chords over them, also where a bar has no chord.
    const words = line(
      'lyrics',
      [
        ['one', 100],
        ['two', 300],
        ['three', 600],
        ['four', 900],
      ],
      [50, 500, 800],
    );
    const chords = line('chords', [
      ['C', 100],
      ['G', 300],
      // A little before the bar line.
      ['F', 490],
    ]);
    expect(show([chords, words])).toEqual([
      '0C 4G: one two',
      '0F: three',
      ': four',
    ]);
    expect(show([line('chords', [['F', 600]]), words])).toEqual([
      ': one two',
      '0F: three',
      ': four',
    ]);
  });

  test('keeps slashes inside chords and words, and takes typed bar lines', () => {
    const chords = line('chords', [
      ['C', 0],
      ['G/B', 300],
      ['F', 600],
    ]);
    const corrected = correctLine(chords, 'C G/B|F');
    expect(corrected.barLines).toHaveLength(1);
    expect(show([corrected])).toEqual(['0C 4G/B: ', '0F: ']);
    expect(textOfLine(correctLine(corrected, 'C G/B F'))).toBe('C G/B F');
    expect(textOfLine(lineOf('lyrics', 'and/or || so \\', []))).toBe(
      'and/or | so |',
    );
  });

  test('leaves out what is no chord, and makes bars from lyrics alone', () => {
    expect(
      show([
        line('chords', [
          ['C', 0],
          ['Xyz', 100],
        ]),
      ]),
    ).toEqual(['0C: ']);
    expect(
      show([line('lyrics', [['one', 0]]), line('lyrics', [['two', 0]])]),
    ).toEqual([': one', ': two']);
    expect(show([])).toEqual([]);
  });
});
