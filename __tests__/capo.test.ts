import {capoOption, difficultyOf, suggestCapos} from '../src/capo';
import {parseChord} from '../src/chord';
import {capoOf, MAX_CAPO, withCapo, withTuning} from '../src/defaults';
import {QUALITIES} from '../src/chord';
import {shapeOf, type Shape} from '../src/shapes';
import {PRESETS, STANDARD} from '../src/tuning';

jest.mock('sn-plugin-lib', () => ({}));

const read = (names: string) => names.split(' ').map(n => parseChord(n)!);
const played = (names: string, settings = new Map<string, string>()) =>
  suggestCapos(read(names), settings).map(
    ({fret, chords}) => `${fret}: ${chords.map(c => c.played).join(' ')}`,
  );

test.each([
  ['Bb F Gm Eb', '3: G D Em C'],
  ['Ab Eb Fm Db', '1: G D Em C'],
  ['B F#m E', '2: A Em D'],
  ['F Bb C F', '3: D G A'],
  ['C Am F G', '5: G Em C D'],
])('finds easy shapes for %s: %s', (names, expected) =>
  expect(played(names)[0]).toBe(expected),
);

test.each(['G D Em C', 'E A B7', 'Em', 'G/B C D'])(
  'suggests no capo for %s, which is easy already',
  names => expect(played(names)).toEqual([]),
);

test('counts each chord of the song, but lists it once', () => {
  const often = capoOption(read('G G G F'), 0, new Map());
  const once = capoOption(read('G F'), 0, new Map());
  expect(often.chords.map(chord => chord.name)).toEqual(['G', 'F']);
  expect(often).toMatchObject({fret: 0, barres: 1, missing: 0});
  expect(often.difficulty).toBeLessThan(once.difficulty);
});

test('finds barres and stretches harder than open chords', () => {
  const of = (name: string) =>
    difficultyOf(shapeOf(parseChord(name)!, STANDARD));
  expect(of('Em')).toBeLessThan(of('C'));
  expect(of('C')).toBeLessThan(of('F'));
  expect(difficultyOf(null)).toBeGreaterThan(of('F'));
});

test('prefers the default shapes of the user', () => {
  const easyF = new Map([['shape:F', '-1,-1,3,2,1,0']]);
  expect(played('F C G')).not.toEqual([]);
  expect(played('F C G', easyF)).toEqual([]);
});

test('makes the named notes sound, in every tuning', () => {
  for (const {tuning} of PRESETS) {
    const settings = withTuning(new Map(), tuning);
    for (const [fret, name] of [
      [1, 'Ab'],
      [3, 'Cm7'],
      [MAX_CAPO, 'F#'],
    ] as [number, string][]) {
      const chord = parseChord(name)!;
      const shape: Shape = capoOption([chord], fret, settings).chords[0].shape!;
      const allowed = (QUALITIES[chord.quality].notes as number[]).map(
        note => (chord.root + note) % 12,
      );
      shape.forEach((f, s) => {
        if (f >= 0) {
          expect(allowed).toContain((tuning[s] + fret + f) % 12);
        }
      });
    }
  }
});

test('saves the capo, and ignores damaged settings', () => {
  for (let fret = 0; fret <= MAX_CAPO; fret++) {
    expect(capoOf(withCapo(new Map(), fret))).toBe(fret);
  }
  expect(withCapo(withCapo(new Map(), 3), 0).size).toBe(0);
  for (const value of ['', '8', '-1', '12', 'x']) {
    expect(capoOf(new Map([['capo', value]]))).toBe(0);
  }
});
