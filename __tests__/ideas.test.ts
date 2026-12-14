import {parseChord, QUALITIES, type Chord} from '../src/chord';
import {nextChords, substitutes, type IdeaGroup} from '../src/ideas';
import type {Key} from '../src/key';
import {chordKey, shapeOf} from '../src/shapes';
import {STANDARD} from '../src/tuning';
import {drawName} from '../src/lettering';

jest.mock('sn-plugin-lib', () => ({}));

const keyOf = (name: string): Key => {
  const {root, quality} = parseChord(name)!;
  return {tonic: root, minor: quality === 'm'};
};
const ideas = (
  find: typeof nextChords,
  name: string,
  key: string,
  song = name,
) =>
  find(
    parseChord(name)!,
    keyOf(key),
    song.split(' ').map(n => parseChord(n)!) as Chord[],
  );
const names = (groups: IdeaGroup[]) =>
  groups.map(group => group.ideas.map(idea => idea.chord.name).join(' '));

test.each([
  ['C', 'G', ['G D Am Em Bm F#dim', 'A7 B7 G7 E7', 'Cm F Eb Bb']],
  ['Am', 'Am', ['F Dm G C E Em Bdim', 'A7 G7 C7 D7', 'D Bb A']],
])('suggests what comes after %s in %s', (name, key, expected) =>
  expect(names(ideas(nextChords, name, key))).toEqual(expected),
);

test.each([
  ['D7', 'G', 'G'],
  ['B7', 'G', 'Em'],
  ['Fm', 'C', 'C'],
  ['E7', 'Am', 'Am'],
  ['Dsus4', 'G', 'D'],
])('after %s in %s, suggests %s first', (name, key, expected) =>
  expect(ideas(nextChords, name, key)[0].ideas[0].chord.name).toBe(expected),
);

test('explains the ideas', () => {
  const [inKey, leading] = ideas(nextChords, 'C', 'G');
  expect(inKey.ideas[0]).toMatchObject({role: 'I', why: 'home'});
  expect(leading.ideas[1]).toMatchObject({role: 'III7', why: 'leads to Em'});
});

test.each([
  ['G', 'G', ['Gmaj7 Gadd9 G6 Gsus2 Gsus4', 'Bm Em Gm']],
  ['Am7', 'G', ['Am Am(add9) Asus2 Asus4', 'C F#dim A']],
  ['E', 'Am', ['E7 Esus4', 'Em Bb7']],
])('suggests chords instead of %s in %s', (name, key, expected) =>
  expect(names(ideas(substitutes, name, key))).toEqual(expected),
);

test('writes the ideas like the chords of the song', () => {
  expect(names(ideas(nextChords, 'F#', 'F#', 'F# C#'))[0]).toContain('D#m');
  expect(names(ideas(nextChords, 'Gb', 'Gb', 'Gb Db'))[0]).toContain('Ebm');
});

test('never repeats an idea or the chord itself, and can write and play each one', () => {
  for (const minor of [false, true]) {
    for (const tonic of [0, 6, 11]) {
      for (let root = 0; root < 12; root++) {
        for (const quality of Object.keys(QUALITIES)) {
          const rootName = 'C C# D Eb E F F# G Ab A Bb B'.split(' ')[root];
          const chord = parseChord(rootName + quality)!;
          for (const find of [nextChords, substitutes]) {
            const groups = find(chord, {tonic, minor}, [chord]);
            const found = groups.flatMap(group => group.ideas);
            const keys = found.map(idea => chordKey(idea.chord));
            expect(found.length).toBeGreaterThan(0);
            expect(new Set(keys).size).toBe(keys.length);
            expect(keys).not.toContain(chordKey(chord));
            for (const idea of found) {
              expect(shapeOf(idea.chord, STANDARD)).not.toBeNull();
              expect(() => drawName(idea.chord.name, 70)).not.toThrow();
            }
          }
        }
      }
    }
  }
});
