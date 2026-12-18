import {withCapo} from '../src/defaults';
import {sheetOf} from '../src/exportSong';
import {
  beatAt,
  diagramChords,
  hasChords,
  lineSeconds,
  nextBarAt,
  nextStep,
  patternOf,
  scheduleOf,
  withPattern,
} from '../src/performance';
import {beatStrums, type Bar, type Sequence} from '../src/sequence';

jest.mock('sn-plugin-lib', () => ({}));

const bar = (chords: [number, string][], words: string[] = []): Bar => ({
  chords: chords.map(([slot, name]) => ({slot, name})),
  strums: beatStrums('4/4'),
  words,
});

test.each([
  ['4/4', [2, 0, 0, 0]],
  ['3/4', [2, 0, 0]],
  ['2/2', [2, 0]],
  ['6/8', [2, 0, 0, 1, 0, 0]],
  ['12/8', [2, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]],
  ['7/8', [2, 0, 0, 0, 0, 0, 0]],
])('clicks %s as %j', (timeSignature, pattern) => {
  expect(patternOf(timeSignature)).toEqual(pattern);
});

test.each([
  [1, 16],
  [2, 32 / 3],
  [3, 8],
  [4, 6.4],
  [5, 16 / 3],
])('scrolls 4 bars of 4/4 at 120 BPM on level %i in %f s', (level, seconds) => {
  expect(lineSeconds(4, '4/4', 120, level)).toBeCloseTo(seconds);
});

test('counts the eighth notes of 6/8', () => {
  // Two bars of six eighths at 120 eighths a minute.
  expect(lineSeconds(2, '6/8', 120, 3)).toBeCloseTo(6);
});

test('jumps two lines at once if one would come too soon', () => {
  expect(nextStep([8, 8, 8], 0)).toEqual({count: 1, seconds: 8});
  expect(nextStep([1.5, 1, 8], 0)).toEqual({count: 2, seconds: 2.5});
  // Not past the end.
  expect(nextStep([8, 1.5], 1)).toEqual({count: 1, seconds: 1.5});
});

describe('the beat on the screen', () => {
  // 120 BPM: a beat every 500 ms, from 1000.
  const four = scheduleOf(120, 1000, patternOf('4/4'));

  test('waits for the first beat, then counts in bars', () => {
    expect(beatAt(four, 900)).toEqual({beat: -1, beats: 4, nextAtMs: 1000});
    expect(beatAt(four, 1000)).toEqual({beat: 0, beats: 4, nextAtMs: 1500});
    expect(beatAt(four, 2700)).toEqual({beat: 3, beats: 4, nextAtMs: 3000});
    expect(beatAt(four, 3000).beat).toBe(0);
  });

  test('changes the bar at the next beat 1', () => {
    // During beat 2 of the first bar, which ends at 3000.
    const at = nextBarAt(four, 1600);
    expect(at).toBe(3000);
    const changed = withPattern(four, at, patternOf('3/4'));
    expect(beatAt(changed, 2700)).toEqual({beat: 3, beats: 4, nextAtMs: 3000});
    expect(beatAt(changed, 3000)).toEqual({beat: 0, beats: 3, nextAtMs: 3500});
    expect(beatAt(changed, 4500).beat).toBe(0);
  });
});

describe('the song', () => {
  const VERSE: Sequence = {
    id: 'v',
    name: 'Verse',
    timeSignature: '4/4',
    bars: [bar([[0, 'A']], ['one']), bar([[0, 'D']], ['two']), bar([[0, 'A']])],
  };
  const WORDS: Sequence = {
    id: 'w',
    name: 'Spoken',
    timeSignature: '4/4',
    bars: [bar([], ['only', 'words'])],
  };

  test('has diagrams of the shapes behind the capo, each once', () => {
    const settings = withCapo(new Map(), 2);
    const chords = diagramChords([VERSE, VERSE], settings);
    expect(chords.map(({name}) => name)).toEqual(['G', 'C']);
    expect(chords[0].shape).toEqual([3, 2, 0, 0, 0, 3]);
  });

  test('has chords only if a section has one', () => {
    expect(hasChords([WORDS])).toBe(false);
    expect(hasChords([WORDS, VERSE])).toBe(true);
  });

  test('says how many bars each line has, with repeats in full', () => {
    const song = {id: 's', name: 'Song', parts: ['v', 'w', 'v']};
    const sheet = sheetOf(song, [VERSE, WORDS], new Map());
    expect(sheet.sections.map(s => s.name)).toEqual([
      'Verse',
      'Spoken',
      'Verse',
    ]);
    expect(sheet.sections[0].lines.map(line => line.barCount)).toEqual([3]);
    expect(sheet.sections[1].lines.map(line => line.barCount)).toEqual([1]);
  });
});
