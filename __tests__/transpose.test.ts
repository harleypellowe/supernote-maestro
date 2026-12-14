import type {Point} from 'sn-plugin-lib';
import {boundsOf} from '../src/bounds';
import {parseChord, QUALITIES} from '../src/chord';
import {groupWords} from '../src/groups';
import {drawName} from '../src/lettering';
import {PageMap} from '../src/pageMap';
import {placeNames} from '../src/rename';
import {transposeChords} from '../src/transpose';
import {write} from './writing';

jest.mock('sn-plugin-lib', () => ({}));

const ROOTS = 'C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B Cb E#'.split(' ');

describe('transposing', () => {
  const transpose = (names: string, semitones: number) =>
    transposeChords(names.split(' ').map(parseChord), semitones)
      .map(chord => chord?.name ?? '?')
      .join(' ');

  test.each([
    ['C Am F G', 2, 'D Bm G A'],
    ['C Am F G', -1, 'B G#m E F#'],
    ['C Am F G', 1, 'Db Bbm Gb Ab'],
    ['C Am F G', 3, 'Eb Cm Ab Bb'],
    ['G D Em C', 2, 'A E F#m D'],
    ['D A Bm G', -4, 'Bb F Gm Eb'],
    ['Eb Ab Bb7', -1, 'D G A7'],
    ['E B7 A', 1, 'F C7 Bb'],
    ['Am7 D7 Gmaj7', 5, 'Dm7 G7 Cmaj7'],
    ['Em', 2, 'F#m'],
    ['C', 8, 'Ab'],
    ['G/B C6/9 F#m7b5', 2, 'A/C# D6/9 G#m7b5'],
    ['Dsus4 Cadd9 Bdim', -2, 'Csus4 Bbadd9 Adim'],
    ['C hello G', 2, 'D ? A'],
    ['C Db', 0, 'C Db'],
  ])('moves %s by %i to %s', (names, semitones, expected) =>
    expect(transpose(names, semitones)).toBe(expected),
  );

  test('moves every chord by the right interval, and keeps the rest', () => {
    for (const root of ROOTS) {
      for (const quality of Object.keys(QUALITIES)) {
        for (const bass of ['', '/G', '/Bb']) {
          const chord = parseChord(root + quality + bass)!;
          for (let n = -11; n <= 11; n++) {
            const moved = transposeChords([chord], n)[0]!;
            const by = (note: number) => (note + n + 12) % 12;
            expect([chord.name, n, moved]).toEqual([
              chord.name,
              n,
              {
                name: moved.name,
                root: by(chord.root),
                quality,
                bass: chord.bass === null ? null : by(chord.bass),
              },
            ]);
          }
        }
      }
    }
  });
});

test('can write every chord name', () => {
  for (const root of ROOTS) {
    for (const quality of Object.keys(QUALITIES)) {
      const strokes = drawName(`${root}${quality}/F#`, 70);
      const {left, top, bottom} = boundsOf(strokes);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(-80);
      expect(bottom).toBeLessThanOrEqual(22);
      // Maestro has to be able to read it as one word later.
      expect(groupWords(strokes)).toHaveLength(1);
    }
  }
});

describe('writing new names over the old ones', () => {
  const HEIGHT = 70;
  function place(
    names: [from: string, to: string, left: number][],
    others: Point[][] = [],
  ) {
    const page = new PageMap({width: 1920, height: 2560});
    others.forEach(line => page.addLine(line));
    const renames = names.map(([from, to, left]) => ({
      name: to,
      old: write(from, left, 500, HEIGHT),
    }));
    const {names: placed, noRoom} = placeNames(renames, HEIGHT, page);
    return {
      noRoom,
      strokes: placed,
      old: renames.map(({old}) => boundsOf(old)),
      boxes: placed.map(boundsOf),
    };
  }
  const wall = (x: number): Point[] => [
    {x, y: 400},
    {x, y: 700},
  ];

  test.each([
    ['C', 'D'],
    ['Am', 'F#m'],
    ['F', 'Bb'],
    ['F#m', 'G'],
    ['G/B', 'A/C#'],
    ['Dm7', 'Em7'],
  ])('puts %s → %s in the same place, at the same size', (from, to) => {
    const {boxes, old, strokes} = place([[from, to, 300]]);
    expect(Math.abs(boxes[0].left - old[0].left)).toBeLessThan(2);
    // The first letter, which no slash or "j" makes taller.
    const letter = boundsOf([strokes[0][0]]);
    expect(Math.abs(letter.top - 500)).toBeLessThan(2);
    expect(Math.abs(letter.bottom - 570)).toBeLessThan(2);
  });

  test('makes a longer name smaller if something is next to it', () => {
    const free = place([['C', 'Db', 300]]);
    const tight = place([['C', 'Db', 300]], [wall(375)]);
    expect(free.boxes[0].right).toBeGreaterThan(375);
    expect(tight.noRoom).toEqual([]);
    expect(tight.boxes[0].right).toBeLessThan(370);
    expect(Math.abs(tight.boxes[0].bottom - 570)).toBeLessThan(2);
  });

  test('says so if a name does not fit at all', () => {
    const {noRoom} = place([['C', 'Ebm7', 300]], [wall(350)]);
    expect(noRoom).toEqual(['Ebm7']);
  });

  test('keeps names that are close to each other apart', () => {
    const {boxes, strokes, noRoom} = place([
      ['C', 'Db', 300],
      ['F', 'Gb', 400],
      ['G', 'Ab', 500],
    ]);
    expect(noRoom).toEqual([]);
    expect(boxes[0].right).toBeLessThan(boxes[1].left);
    expect(boxes[1].right).toBeLessThan(boxes[2].left);
    expect(groupWords(strokes.flat())).toHaveLength(3);
  });
});
