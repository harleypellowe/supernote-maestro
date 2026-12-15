import type {Point} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {drawName} from './lettering';
import type {PageMap} from './pageMap';

// All relative to the height of the writing. Where the first line can go: below the selection,
// as far down as a few lines, and else to its right.
const BELOW = [1.6, 2.2, 2.8, 3.4, 4, 5, 6, 7, 8];
const BESIDE = 2;
const LINE_HEIGHT = 1.7;
// Kept free around the words, and from the edge of the page.
const AROUND = 0.4;
const EDGE = 1;
const CLEARANCE = 6;

/**
 * Writes the words as a list, "light, bright, fight", in lines that fit on the page. It goes
 * under the selection, or next to it. Returns null if there is no room for it anywhere.
 */
export function placeWords(
  words: string[],
  selection: Point[][],
  height: number,
  pageSize: {width: number; height: number},
  page: PageMap,
): Point[][] | null {
  const box = boundsOf(selection);
  const places = [
    ...BELOW.map(down => ({x: box.left, y: box.bottom + down * height})),
    {x: box.right + BESIDE * height, y: box.top + height},
  ];
  for (const {x, y} of places) {
    const lines = wrap(words, pageSize.width - EDGE * height - x, height);
    if (!lines) {
      continue;
    }
    const strokes = lines.flatMap((line, i) =>
      line.map(stroke =>
        stroke.map(p => ({x: p.x + x, y: p.y + y + i * LINE_HEIGHT * height})),
      ),
    );
    const {left, top, right, bottom} = boundsOf(strokes);
    const free = page.isFree(
      {
        left: left - AROUND * height,
        top: top - AROUND * height,
        right: right + AROUND * height,
        bottom: Math.min(pageSize.height, bottom + AROUND * height),
      },
      CLEARANCE,
    );
    if (free) {
      return strokes;
    }
  }
  return null;
}

/** The strokes of each line, from x 0 and standing on y 0, or null if a word is too wide. */
function wrap(
  words: string[],
  width: number,
  height: number,
): Point[][][] | null {
  const lines: Point[][][] = [];
  let current: string[] = [];
  const draw = (list: string[], isLast: boolean) =>
    drawName(list.join(', ') + (isLast ? '' : ','), height);
  const widthOf = (strokes: Point[][]) => boundsOf(strokes).right;
  for (const [i, word] of words.entries()) {
    const isLast = i === words.length - 1;
    const longer = [...current, word];
    if (current.length === 0 || widthOf(draw(longer, isLast)) <= width) {
      current = longer;
    } else {
      lines.push(draw(current, false));
      current = [word];
    }
    if (widthOf(draw(current, isLast)) > width) {
      return null;
    }
  }
  if (current.length > 0) {
    lines.push(draw(current, true));
  }
  return lines;
}
