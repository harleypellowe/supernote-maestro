import type {Point} from 'sn-plugin-lib';
import {boundsOf} from '../src/bounds';
import {parseChord} from '../src/chord';
import {drawDiagram, diagramBox, layoutOf} from '../src/diagram';
import {groupWords, joinMarks, rowsOf} from '../src/groups';
import {PageMap} from '../src/pageMap';
import {placeDiagrams, type Item} from '../src/place';
import {shapeOf} from '../src/shapes';
import {STANDARD} from '../src/tuning';
import {findBarLines} from '../src/barLines';
import {SONG_PAGE} from './handwriting';
import {overlaps, write} from './writing';

jest.mock('sn-plugin-lib', () => ({}));

const pageSize = {width: 1920, height: 2560};
const shape = (name: string) => shapeOf(parseChord(name)!, STANDARD)!;

describe('finding the chord names', () => {
  test('splits a line into words, whatever the order of writing', () => {
    const names = ['C', 'G/B', 'Am7', 'F#m'];
    const words = names.map((name, i) => write(name, 200 + i * 400, 500));
    const shuffled = [...words[2], ...words[0], ...words[3], ...words[1]];
    const groups = groupWords(shuffled);
    expect(groups.map(g => g.strokes.length)).toEqual(
      words.map(word => word.length),
    );
    expect(groups.map(g => Math.round(g.box.left))).toEqual([
      200, 600, 1000, 1400,
    ]);
  });

  test('keeps lines apart that nearly touch, with a gap or a small overlap', () => {
    for (const gap of [-10, 0, 5, 10, 25]) {
      const y = 570 + gap;
      const strokes = [
        ...write('Coffo', 200, 500),
        ...write('Bomo', 200, y),
        ...write('ooo', 550, y),
        ...write('fAi', 200, y + 70 + gap),
      ];
      const rows = rowsOf(groupWords(strokes, 70));
      expect(rows.map(row => row.length)).toEqual([1, 2, 1]);
    }
  });

  test('finds the lines of a real page, where tails reach the next line', () => {
    const {isBarLine, height} = findBarLines(SONG_PAGE);
    expect(isBarLine).not.toContain(true);
    const rows = rowsOf(joinMarks(groupWords(SONG_PAGE, height), height));
    // Chorus, four times chords and lyrics, V1 with its line, and Outro with its line.
    expect(rows.map(row => row.length)).toEqual([
      1, 2, 4, 2, 4, 2, 4, 2, 4, 1, 3, 1, 1,
    ]);
    expect(rows.flat().flatMap(group => group.strokes)).toHaveLength(
      SONG_PAGE.length,
    );
  });

  test('keeps lines apart', () => {
    const strokes = [
      ...write('C', 200, 500),
      ...write('G', 600, 510),
      ...write('Am', 180, 640),
      ...write('F', 600, 630),
    ];
    const rows = rowsOf(groupWords(strokes));
    expect(rows.map(row => row.length)).toEqual([2, 2]);
  });
});

describe('placing the diagrams', () => {
  const HEIGHT = 70;
  function place(
    names: [string, number, number][],
    others: Point[][] = [],
    size = pageSize,
  ) {
    const page = new PageMap(size);
    others.forEach(line => page.addLine(line));
    const items = names.map(([name, left, top]): Item => {
      const strokes = write(name, left, top, HEIGHT);
      strokes.forEach(line => page.addLine(line));
      return {name, shape: shape(name), box: boundsOf(strokes)};
    });
    const placement = placeDiagrams(items, HEIGHT, size, page);
    return {...placement, items, box: boundsOf(placement.strokes)};
  }
  const line = (y: number): Point[] => [
    {x: 100, y},
    {x: 1800, y},
  ];

  test('puts them under the name', () => {
    const {box, items, noRoom} = place([['C', 500, 500]]);
    expect(noRoom).toEqual([]);
    expect(box.top).toBeGreaterThan(items[0].box.bottom);
    expect(box.top).toBeLessThan(items[0].box.bottom + 40);
    expect((box.left + box.right) / 2).toBeCloseTo(521, 0);
  });

  test('puts them over the name if lyrics are under it', () => {
    const {box, items} = place([['C', 500, 500]], [line(620)]);
    expect(box.bottom).toBeLessThan(items[0].box.top);
  });

  test('makes them smaller if that helps', () => {
    const large = place([['C', 500, 500]], [line(400)]).box;
    const small = place([['C', 500, 500]], [line(400), line(700)]).box;
    expect(small.bottom).toBeLessThan(700);
    expect(small.right - small.left).toBeLessThan(large.right - large.left);
  });

  test('says which chords have no room, and draws nothing there', () => {
    const {strokes, noRoom} = place(
      [
        ['C', 500, 500],
        ['G', 900, 500],
      ],
      [line(450), line(620)],
    );
    expect(strokes).toEqual([]);
    expect(noRoom).toEqual(['C', 'G']);
  });

  test('moves neighbors apart', () => {
    const {strokes, noRoom} = place([
      ['C', 500, 500],
      ['G', 590, 500],
      ['C#m', 680, 500],
    ]);
    expect(noRoom).toEqual([]);
    expect(strokes.length).toBeGreaterThan(0);
  });

  test('stays on the page', () => {
    for (const left of [10, 1870]) {
      const {box, noRoom} = place([['C', left, 500]]);
      expect(noRoom).toEqual([]);
      expect(box.left).toBeGreaterThan(0);
      expect(box.right).toBeLessThan(pageSize.width);
    }
    const low = place([['C', 500, 2450]]);
    expect(low.box.bottom).toBeLessThan(2450);
  });

  test('never covers anything, on a full page', () => {
    const names: [string, number, number][] = [];
    const lyrics: Point[][] = [];
    for (let row = 0; row < 6; row++) {
      ['C', 'G/B', 'Am', 'F#m'].forEach((name, i) =>
        names.push([name, 150 + i * 420, 200 + row * 380]),
      );
      lyrics.push(line(200 + row * 380 + 260));
    }
    const {strokes, items, noRoom} = place(names, lyrics);
    expect(noRoom).toEqual([]);
    for (const box of strokes.map(stroke => boundsOf([stroke]))) {
      for (const item of items) {
        expect(overlaps(box, item.box)).toBe(false);
      }
      for (const lyric of lyrics) {
        expect(box.top > lyric[0].y || box.bottom < lyric[0].y).toBe(true);
      }
    }
  });
});

describe('diagrams', () => {
  test('start at the nut, or else at the lowest fret', () => {
    expect(layoutOf(shape('C'))).toEqual({firstFret: 1, rows: 4});
    expect(layoutOf(shape('B'))).toEqual({firstFret: 1, rows: 4});
    expect(layoutOf(shape('C#m'))).toEqual({firstFret: 4, rows: 4});
  });

  test('stay in the space that is reserved for them', () => {
    for (const name of ['C', 'F', 'D', 'C#m', 'Eb', 'C13', 'Dm(add9)']) {
      const strokes = drawDiagram(shape(name), 20);
      const drawn = boundsOf(strokes);
      const box = diagramBox(shape(name), 20);
      expect(drawn.left).toBeGreaterThanOrEqual(box.left - 0.01);
      expect(drawn.top).toBeGreaterThanOrEqual(box.top - 0.01);
      expect(drawn.right).toBeLessThanOrEqual(box.right + 0.01);
      expect(drawn.bottom).toBeLessThanOrEqual(box.bottom + 0.01);
      expect(strokes.length).toBeLessThanOrEqual(16);
    }
  });
});
