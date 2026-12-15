import type {Point, Rect} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {drawName, reachOf} from './lettering';
import type {PageMap} from './pageMap';

// Height and width to try, relative to the old name and to normal letters. A longer name
// gets narrower first and then smaller, until it fits in front of what comes next.
const SIZES: [number, number][] = [
  [1, 1],
  [1, 0.85],
  [0.85, 0.85],
  [0.75, 0.8],
  [0.65, 0.8],
  [0.55, 0.8],
];
const CLEARANCE = 6;
// Relative to the height of the writing. More than the gaps that split words, or the next
// use of Maestro would read two names as one.
const NAME_GAP = 0.6;
const LINE_GAP = 0.2;
// Kept free after a word that is longer than the one it replaces.
const WORD_GAP = 0.35;
// If the first letter seems lower than this, compared to the name, it was not found.
const MIN_CAPITAL = 0.5;

export interface Rename {
  /** The new name. */
  name: string;
  /** The handwriting that it replaces. */
  old: Point[][];
}

export interface Renamed {
  /** The strokes of each new name, in the order of the renames. */
  names: Point[][][];
  noRoom: string[];
}

/**
 * Writes each new name where the old one is: from the same left edge, on the same line and
 * as high as its first letter. `page` is the page without the old names.
 */
export function placeNames(
  renames: Rename[],
  writingHeight: number,
  page: PageMap,
): Renamed {
  const result: Renamed = {names: [], noRoom: []};
  // Of the new name if it has its place already, or else of the old one.
  const boxes = renames.map(({old}) => boundsOf(old));
  renames.forEach(({name, old}, i) => {
    const own = boxes[i];
    const others = boxes
      .filter((_, other) => other !== i)
      .map(box =>
        grow(box, writingHeight * NAME_GAP, writingHeight * LINE_GAP),
      );
    const isFree = (p: Point) =>
      // The place of the old name belongs to the new one.
      isInside(p, own) ||
      (page.isFree({left: p.x, top: p.y, right: p.x, bottom: p.y}, CLEARANCE) &&
        !others.some(box => isInside(p, box)));
    const {top, bottom} = firstLetter(old);
    for (const [size, stretch] of SIZES) {
      const strokes = drawName(name, (bottom - top) * size, stretch).map(
        stroke => stroke.map(p => ({x: p.x + own.left, y: p.y + bottom})),
      );
      if (strokes.flat().every(isFree)) {
        result.names.push(strokes);
        boxes[i] = boundsOf(strokes);
        return;
      }
    }
    result.noRoom.push(name);
  });
  return result;
}

/**
 * Writes a word where another one is: from the same left edge, on the same line and as high.
 * `page` is the page without the old word. Returns null if there is no room.
 */
export function placeWord(
  word: string,
  old: {text: string; strokes: Point[][]},
  page: PageMap,
): Point[][] | null {
  const own = boundsOf(old.strokes);
  const reach = reachOf(old.text);
  const height = (own.bottom - own.top) / (reach.bottom - reach.top);
  const baseline = own.bottom - reach.bottom * height;
  const isFree = (p: Point) =>
    isInside(p, own) ||
    page.isFree(
      {
        left: p.x,
        top: p.y,
        right: p.x > own.right ? p.x + WORD_GAP * height : p.x,
        bottom: p.y,
      },
      CLEARANCE,
    );
  for (const [size, stretch] of SIZES) {
    const strokes = drawName(word, height * size, stretch).map(stroke =>
      stroke.map(p => ({x: p.x + own.left, y: p.y + baseline})),
    );
    if (strokes.flat().every(isFree)) {
      return strokes;
    }
  }
  return null;
}

// Where to write the next name on the same line, as the distance from the last one, and
// where to start a line below. Both are relative to the height of the writing.
const NEXT_GAPS = [1.5, 1, 0.8, 2, 2.5, 3, 3.5, 4];
const NEXT_LINES = [2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];

/**
 * Writes a name after another one, as high as its first letter. If the line is full, it
 * goes to the start of the next one. Returns null if there is no room there, either.
 */
export function placeNext(
  name: string,
  last: Point[][],
  lineStart: number,
  page: PageMap,
): Point[][] | null {
  const {top, bottom} = firstLetter(last);
  const {right} = boundsOf(last);
  const height = bottom - top;
  const drawn = drawName(name, height);
  const places = [
    ...NEXT_GAPS.map(gap => ({x: right + gap * height, y: bottom})),
    ...NEXT_LINES.map(down => ({x: lineStart, y: bottom + down * height})),
  ];
  for (const {x, y} of places) {
    const strokes = drawn.map(stroke =>
      stroke.map(p => ({x: p.x + x, y: p.y + y})),
    );
    const box = grow(boundsOf(strokes), height * NAME_GAP, height * LINE_GAP);
    // Writing can start right at the left edge of the page.
    if (page.isFree({...box, left: Math.max(0, box.left)}, CLEARANCE)) {
      return strokes;
    }
  }
  return null;
}

/** The box of the first letter, which is a capital in every chord name. */
function firstLetter(strokes: Point[][]): Rect {
  const all = boundsOf(strokes);
  const byLeft = [...strokes].sort(
    (a, b) => boundsOf([a]).left - boundsOf([b]).left,
  );
  const letter = [byLeft[0]];
  for (const stroke of byLeft.slice(1)) {
    // The strokes of one letter are mostly above each other.
    const [a, b] = [boundsOf(letter), boundsOf([stroke])];
    const shared = Math.min(a.right, b.right) - b.left;
    if (shared >= Math.min(a.right - a.left, b.right - b.left) / 2) {
      letter.push(stroke);
    }
  }
  const box = boundsOf(letter);
  return box.bottom - box.top >= (all.bottom - all.top) * MIN_CAPITAL
    ? box
    : all;
}

const grow = (box: Rect, x: number, y: number): Rect => ({
  left: box.left - x,
  top: box.top - y,
  right: box.right + x,
  bottom: box.bottom + y,
});

const isInside = ({x, y}: Point, box: Rect) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
