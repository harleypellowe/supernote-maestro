import type {Point} from 'sn-plugin-lib';
import {boundsOf} from '../src/bounds';
import {drawName} from '../src/lettering';
import {PageMap} from '../src/pageMap';
import {placeWords} from '../src/placeWords';
import {overlaps} from './writing';

jest.mock('sn-plugin-lib', () => ({}));

const pageSize = {width: 1920, height: 2560};
const HEIGHT = 70;
const at = (text: string, x: number, y: number): Point[][] =>
  drawName(text, HEIGHT).map(stroke =>
    stroke.map(p => ({x: p.x + x, y: p.y + y})),
  );
const pageWith = (...strokes: Point[][][]) => {
  const page = new PageMap(pageSize);
  strokes.flat().forEach(stroke => page.addLine(stroke));
  return page;
};
const lineCount = (strokes: Point[][]) =>
  new Set(strokes.map(s => Math.round(boundsOf([s]).bottom / 100))).size;

test('writes the words under the selection, from its left edge', () => {
  const selection = at('i walk alone tonight', 200, 500);
  const placed = placeWords(
    ['light', 'bright', 'fight'],
    selection,
    HEIGHT,
    pageSize,
    pageWith(selection),
  )!;
  const box = boundsOf(placed);
  expect(box.top).toBeGreaterThan(boundsOf(selection).bottom);
  expect(Math.abs(box.left - boundsOf(selection).left)).toBeLessThan(10);
  expect(placed.length).toBe(drawName('light, bright, fight', HEIGHT).length);
});

test('goes further down if the next line is written on', () => {
  const selection = at('tonight', 200, 500);
  const next = at('the city lights', 200, 640);
  const placed = placeWords(
    ['light', 'bright'],
    selection,
    HEIGHT,
    pageSize,
    pageWith(selection, next),
  )!;
  expect(overlaps(boundsOf(placed), boundsOf(next))).toBe(false);
  expect(boundsOf(placed).top).toBeGreaterThan(boundsOf(next).bottom);
});

test('wraps a long list to fit on the page', () => {
  const selection = at('night', 1200, 500);
  const words = ['light', 'bright', 'fight', 'flight', 'might', 'right'];
  const placed = placeWords(
    words,
    selection,
    HEIGHT,
    pageSize,
    pageWith(selection),
  )!;
  expect(boundsOf(placed).right).toBeLessThanOrEqual(pageSize.width);
  expect(lineCount(placed)).toBeGreaterThan(1);
});

test('finds no room on a full page', () => {
  const selection = at('night', 200, 500);
  const page = new PageMap(pageSize);
  page.addRect({
    left: 0,
    top: 0,
    right: pageSize.width,
    bottom: pageSize.height,
  });
  expect(placeWords(['light'], selection, HEIGHT, pageSize, page)).toBeNull();
});
