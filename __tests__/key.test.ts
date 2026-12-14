import {parseChord, QUALITIES, type Chord} from '../src/chord';
import {chosenKey, withKey} from '../src/defaults';
import {
  guessKeys,
  isRoughGuess,
  isSameKey,
  keyName,
  moveKey,
  numeral,
  type Key,
} from '../src/key';
import {transposeChords} from '../src/transpose';

jest.mock('sn-plugin-lib', () => ({}));

const read = (names: string) =>
  names.split(' ').map(name => parseChord(name)!) as Chord[];
const guess = (names: string) => {
  const chords = read(names);
  return guessKeys(chords).map(key => keyName(key, chords));
};

const SONGS: [string, string][] = [
  ['G D Em C', 'G major'],
  ['C Am F G', 'C major'],
  ['C Am F G C', 'C major'],
  ['Am F C G', 'A minor'],
  ['Am Dm E7 Am', 'A minor'],
  ['Am G F E', 'A minor'],
  ['Em C G D Em', 'E minor'],
  ['Dm7 G7 Cmaj7', 'C major'],
  ['Bm7b5 E7 Am7', 'A minor'],
  ['A7 D7 A7 E7 D7 A7', 'A major'],
  ['D A Bm F#m G D G A', 'D major'],
  ['Bm F# A E G D Em F#', 'B minor'],
  ['G B C Cm G', 'G major'],
  ['E A B7 E', 'E major'],
  ['Eb Ab Bb7 Eb', 'Eb major'],
  ['Dsus4 D G/B A7sus4 D', 'D major'],
  ['E5 G5 A5 E5', 'E minor'],
  ['G', 'G major'],
  ['Em', 'E minor'],
];

describe('finding the key', () => {
  test.each(SONGS)('of %s: %s', (names, expected) =>
    expect(guess(names)[0]).toBe(expected),
  );

  test('does not depend on the pitch', () => {
    for (const [names] of SONGS) {
      const chords = read(names);
      const [key] = guessKeys(chords);
      for (let n = 1; n < 12; n++) {
        const moved = transposeChords(chords, n) as Chord[];
        expect(guessKeys(moved)[0]).toEqual(moveKey(key, n));
      }
    }
  });

  test('also names the relative key', () => {
    expect(guess('Em C G D')).toContain('G major');
    expect(guess('G D Em C')).toContain('E minor');
  });

  test('has no guess without chords, and at most three', () => {
    expect(guessKeys([])).toEqual([]);
    for (const quality of Object.keys(QUALITIES)) {
      const {length} = guess(`C${quality}`);
      expect(length).toBeGreaterThan(0);
      expect(length).toBeLessThanOrEqual(3);
    }
  });

  test('knows when there is little to go by', () => {
    expect(isRoughGuess(read('G C G7 C'))).toBe(true);
    expect(isRoughGuess(read('G C D'))).toBe(false);
  });
});

test.each([
  ['F# B C#', 'F# major'],
  ['Gb Cb Db', 'Gb major'],
  ['C# F# G#', 'C# major'],
  ['Ebm Abm Bb', 'Eb minor'],
  ['D#m G#m A#', 'D# minor'],
])('writes the key like the chords %s: %s', (names, expected) =>
  expect(guess(names)[0]).toBe(expected),
);

test.each([
  ['C Dm7 G7 Am F Bdim', 'C', 'I ii7 V7 vi IV vii°'],
  ['Bb Fm Ab F# D7 Cmaj7', 'C', 'bVII iv bVI #IV II7 Imaj7'],
  ['Am Bm7b5 C Dm E7 F G G#dim7', 'Am', 'i iiø7 III iv V7 VI VII #vii°7'],
  ['G/B Gsus4 G5 Gaug Gm(maj7) G6/9', 'G', 'I Isus4 I5 I+ i(maj7) I6/9'],
])('the roles of %s in %s: %s', (names, home, expected) => {
  const {root, quality} = parseChord(home)!;
  const key = {tonic: root, minor: quality === 'm'};
  expect(
    read(names)
      .map(chord => numeral(chord, key))
      .join(' '),
  ).toBe(expected);
});

test('saves every key, and ignores damaged settings', () => {
  for (const minor of [false, true]) {
    for (let tonic = 0; tonic < 12; tonic++) {
      const key: Key = {tonic, minor};
      const saved = chosenKey(withKey(new Map(), key))!;
      expect(isSameKey(saved, key)).toBe(true);
      expect(withKey(withKey(new Map(), key), null).size).toBe(0);
    }
  }
  for (const value of ['', '12', '-1', 'm', '4x']) {
    expect(chosenKey(new Map([['key', value]]))).toBeNull();
  }
});
