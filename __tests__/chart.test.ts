import {boundsOf} from '../src/bounds';
import {drawChart, drawSections, type Diagrams} from '../src/chart';
import {TIME_SIGNATURES} from '../src/defaults';
import {canDraw} from '../src/lettering';
import {emptyBar, slotsOf} from '../src/sequence';
import {testChart} from './testChart';

jest.mock('sn-plugin-lib', () => ({}));

const WIDTH = 1728;
const SIZE = 36;
const count = (diagrams: Diagrams) =>
  drawChart(testChart(), diagrams, WIDTH, SIZE).flatMap(row => row.strokes)
    .length;

test('every time signature has whole slots', () => {
  expect(TIME_SIGNATURES.map(slotsOf)).toEqual([
    8, 6, 6, 4, 8, 12, 9, 10, 12, 14, 7,
  ]);
});

test.each<Diagrams>(['all', 'first', 'none'])(
  'draws all bars inside the width, with diagrams: %s',
  diagrams => {
    const rows = drawChart(testChart(), diagrams, WIDTH, SIZE);
    expect(rows.reduce((sum, row) => sum + row.bars, 0)).toBe(16);
    for (const {strokes, height} of rows) {
      const box = boundsOf(strokes);
      expect(box.left).toBeGreaterThanOrEqual(-SIZE / 2);
      expect(box.right).toBeLessThanOrEqual(WIDTH + 1);
      expect(box.top).toBeGreaterThanOrEqual(-1);
      expect(box.bottom).toBeLessThanOrEqual(height + 1);
    }
  },
);

test('draws fewer strokes with fewer diagrams', () => {
  expect(count('first')).toBeLessThan(count('all'));
  expect(count('none')).toBeLessThan(count('first'));
});

test('a chord has a strum under its diagram', () => {
  const chart = testChart();
  const without = {
    ...chart,
    bars: chart.bars.map(bar => ({
      ...bar,
      strums: bar.strums.map((strum, slot) => (slot === 0 ? null : strum)),
    })),
  };
  const size = (c: typeof chart) =>
    drawChart(c, 'all', WIDTH, SIZE).flatMap(row => row.strokes).length;
  expect(size(chart) - size(without)).toBe(16);
});

test('draws the parts of a song, each with its title', () => {
  const chart = testChart();
  const song = [
    {title: 'Verse', chart},
    {title: 'Chorus', chart},
    {title: 'Verse'},
    {title: 'Bridge', chart: {...chart, timeSignature: '3/4', bars: []}},
  ];
  const parts = drawSections(song, 'first', WIDTH, SIZE);
  const strokes = parts.map(rows => rows.flatMap(row => row.strokes).length);
  // The same bars, but the diagrams and the time signature are there already.
  expect(strokes[1]).toBeLessThan(strokes[0]);
  expect(parts[2]).toHaveLength(1);
  expect(parts[2][0].strokes.length).toBeLessThan(20);
  expect(parts[3]).toHaveLength(1);
  for (const row of parts.flat()) {
    const box = boundsOf(row.strokes);
    expect(box.right).toBeLessThanOrEqual(WIDTH + 1);
    expect(box.bottom).toBeLessThanOrEqual(row.height + 1);
  }
  const [[long]] = drawSections([{title: 'W'.repeat(60)}], 'all', WIDTH, SIZE);
  expect(boundsOf(long.strokes).right).toBeLessThanOrEqual(WIDTH + 1);
});

test('an empty bar is fine', () => {
  const rows = drawChart(
    {timeSignature: '6/8', bars: [{...emptyBar('6/8'), chords: []}]},
    'all',
    WIDTH,
    SIZE,
  );
  expect(rows).toHaveLength(1);
  // The time signature takes two, one of them with a curve only, and a line on each side.
  expect(rows[0].strokes.length).toBeGreaterThanOrEqual(4);
});

test('the test chart has only letters that Maestro can write', () => {
  for (const {chords, strums, words} of testChart().bars) {
    expect(words.every(canDraw)).toBe(true);
    expect(chords.every(chord => chord.shape)).toBe(true);
    expect(strums).toHaveLength(8);
  }
});
