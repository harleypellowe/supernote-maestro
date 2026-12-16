import type {Point} from 'sn-plugin-lib';
import {boundsOf, typicalHeight} from './bounds';

// Relative to the height of the letters. A line that touches a letter could be a part of it,
// such as the stem of an F or an l in a word, so it has to be longer.
const LONG = 2.2;
const LONG_IF_CLOSE = 3;
const CLOSE = 0.35;
// A line that is longer than this says nothing about the height of the letters.
const TALL = 1.3;

const heightOf = (stroke: Point[]) => {
  const {top, bottom} = boundsOf([stroke]);
  return bottom - top;
};

/** True for a straight line from top to bottom, up to this wide for its height. */
export function isUpright(stroke: Point[], width: number): boolean {
  const {left, top, right, bottom} = boundsOf([stroke]);
  return right - left <= (bottom - top) * width;
}

/** True if the pen went from one end to the other without a detour. */
function isStraight(stroke: Point[]): boolean {
  const [a, b] = [stroke[0], stroke[stroke.length - 1]];
  const {left, top, right, bottom} = boundsOf([stroke]);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return (
    length > 0.85 * Math.hypot(right - left, bottom - top) &&
    stroke.every(p => distanceTo(a, b, p) < 0.12 * length)
  );
}

/** True for a line that could be a bar line, upright or slanted. */
export const isLine = (stroke: Point[]): boolean =>
  heightOf(stroke) > 0 &&
  (isUpright(stroke, 1 / 8) ||
    (isUpright(stroke, 1 / 2) && isStraight(stroke)));

/** How far a point is from the line between a and b. */
function distanceTo(a: Point, b: Point, p: Point): number {
  const [x, y] = [b.x - a.x, b.y - a.y];
  const along = ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1);
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y);
}

/**
 * How high the letters are. A line of chords can have as many bar lines as letters, so the
 * strokes that could be bar lines do not count, unless there is nothing else.
 */
function letterHeight(strokes: Point[][]): number {
  const isDash = (stroke: Point[]) => {
    const {left, right} = boundsOf([stroke]);
    return heightOf(stroke) < (right - left) / 3;
  };
  const letters = strokes.filter(stroke => !isLine(stroke) && !isDash(stroke));
  if (letters.length > 0) {
    return typicalHeight(letters);
  }
  // Letters such as F and H, which have only lines. Their stems are shorter than bar lines.
  const lines = strokes.filter(isLine).map(heightOf);
  return lines.length > 0 ? Math.min(...lines) : typicalHeight(strokes);
}

/**
 * Finds the bar lines that are clear from their length alone, and the height of the writing
 * without them. Shorter ones need handwriting recognition.
 */
export function findBarLines(strokes: Point[][]): {
  isBarLine: boolean[];
  height: number;
} {
  const letters = letterHeight(strokes);
  const isClose = (line: Point[]) =>
    strokes.some(
      other =>
        other !== line &&
        other.some(
          p => distanceTo(line[0], line[line.length - 1], p) < CLOSE * letters,
        ),
    );
  const isTall: boolean[] = [];
  const isBarLine = strokes.map((stroke, i) => {
    const height = heightOf(stroke);
    isTall[i] = false;
    if (height <= TALL * letters || !isLine(stroke)) {
      return false;
    }
    const close = isClose(stroke);
    isTall[i] = !close;
    return height > (close ? LONG_IF_CLOSE : LONG) * letters;
  });
  const rest = strokes.filter((_, i) => !isBarLine[i] && !isTall[i]);
  return {isBarLine, height: typicalHeight(rest.length > 0 ? rest : strokes)};
}

/**
 * Divides a word at lines that are higher than its letters, because a bar line can be close
 * to a chord. Returns the positions of the strokes between them, or null without such lines.
 */
export function splitAtLines(
  strokes: Point[][],
  height: number,
): {parts: number[][]; lines: number[]} | null {
  const isBetween = strokes.map(
    stroke => heightOf(stroke) > 1.2 * height && isLine(stroke),
  );
  const middle = (stroke: Point[]) => {
    const {left, right} = boundsOf([stroke]);
    return (left + right) / 2;
  };
  const lines = strokes
    .filter((_, i) => isBetween[i])
    .map(middle)
    .sort((a, b) => a - b);
  if (lines.length === 0) {
    return null;
  }
  const parts = [...lines, Infinity].map((): number[] => []);
  strokes.forEach((stroke, i) => {
    if (!isBetween[i]) {
      parts[lines.filter(x => x < middle(stroke)).length].push(i);
    }
  });
  return {parts: parts.filter(part => part.length > 0), lines};
}
