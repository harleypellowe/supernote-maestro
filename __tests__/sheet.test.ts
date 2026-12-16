import {boundsOf} from '../src/bounds';
import {parseChord} from '../src/chord';
import {linesOf, parseChords, songLinesOf} from '../src/draft';
import {drawChords, drawLyrics} from '../src/sheet';
import {shapeOf} from '../src/shapes';
import {textOfLine} from '../src/song';
import {STANDARD} from '../src/tuning';

jest.mock('sn-plugin-lib', () => ({}));

const WIDTH = 1728;
const SIZE = 36;
const chords = (names: string) =>
  names
    .split(' ')
    .map(name => ({name, shape: shapeOf(parseChord(name)!, STANDARD)}));

test('draws chords inside the width, with or without diagrams', () => {
  const lines = [chords('C G Am F C G Am F C G Am F C G Am F'), chords('C')];
  const draw = (diagrams: 'all' | 'first' | 'none') =>
    drawChords(lines, diagrams, WIDTH, SIZE);
  const count = (rows: ReturnType<typeof draw>) =>
    rows.flatMap(row => row.strokes).length;
  const all = draw('all');
  // The long line takes two rows or more.
  expect(all.length).toBeGreaterThan(2);
  for (const row of all) {
    const box = boundsOf(row.strokes);
    expect(box.left).toBeGreaterThanOrEqual(-1);
    expect(box.right).toBeLessThanOrEqual(WIDTH + 1);
    expect(box.top).toBeGreaterThanOrEqual(-1);
    expect(box.bottom).toBeLessThanOrEqual(row.height + 1);
  }
  expect(count(draw('first'))).toBeLessThan(count(all));
  expect(count(draw('none'))).toBeLessThan(count(draw('first')));
});

test('draws lyrics, with long lines over several rows and a gap between verses', () => {
  const rows = drawLyrics(
    ['the city sleeps '.repeat(12).trim(), '', 'x'.repeat(200)],
    WIDTH,
    SIZE,
  );
  expect(rows.length).toBeGreaterThan(2);
  for (const {strokes, height} of rows) {
    expect(boundsOf(strokes).right).toBeLessThanOrEqual(WIDTH + 1);
    expect(boundsOf(strokes).bottom).toBeLessThanOrEqual(height + 1);
  }
  expect(rows.filter(row => row.before)).toEqual([rows[rows.length - 1]]);
  expect(() => drawLyrics(['a 歌'], WIDTH, SIZE)).toThrow('“歌”');
});

test('reads typed lines', () => {
  expect(linesOf('\n a  b \n\n\nc\n\n')).toEqual(['a b', '', 'c']);
  expect(linesOf(' \n\n')).toEqual([]);
  const {lines, unknown} = parseChords('c - g/b, | F#m\n\nhello Bb');
  expect(lines.map(line => line.map(({name}) => name))).toEqual([
    ['C', 'G/B', 'F#m'],
    ['Bb'],
  ]);
  expect(unknown).toEqual(['hello']);
});

test('puts typed chords over typed lyrics', () => {
  const lines = songLinesOf({
    id: '1',
    chords: ['C G'],
    lyrics: ['one two', '', 'three'],
  });
  expect(lines.map(line => [line.kind, textOfLine(line)])).toEqual([
    ['chords', 'C G'],
    ['lyrics', 'one two'],
    ['lyrics', 'three'],
  ]);
});
