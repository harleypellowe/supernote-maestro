import type {Point, Rect} from 'sn-plugin-lib';
import {boundsOf, typicalHeight} from './bounds';

// Relative to the height of the writing.
const LETTER_GAP = 0.55;
const LINE_GAP = 0.15;
// Dots, apostrophes and accents are lower than this, and at most this far from their word.
const MARK = 0.45;
const MARK_GAP = 0.5;
// A group that is higher than this may have words of two lines in it. Each of them is at least as
// high as a low letter, and the lower one starts at most this part of its height too early.
const TWO_LINES = 1.4;
const LOW_LETTER = 0.45;
const OVERLAP = 0.2;

export interface Group {
  /** Positions in the list of strokes, in writing order. */
  strokes: number[];
  box: Rect;
  /** Where the letters end, without the tails of a g or a y, which can reach the next line. */
  bodyBottom: number;
}

/** The end of most letters, but at least one letter high. */
function bodyBottomOf(boxes: Rect[], height: number): number {
  const bottoms = boxes.map(box => box.bottom).sort((a, b) => a - b);
  const top = Math.min(...boxes.map(box => box.top));
  return Math.min(
    bottoms[bottoms.length - 1],
    Math.max(bottoms[Math.floor((bottoms.length - 1) / 2)], top + height),
  );
}

/**
 * Splits handwriting into words, from left to right and from top to bottom. `height` is the
 * height of the writing.
 */
export function groupWords(
  strokes: Point[][],
  height = typicalHeight(strokes),
): Group[] {
  if (strokes.length === 0) {
    return [];
  }
  let groups: Omit<Group, 'bodyBottom'>[] = [];
  strokes.forEach((stroke, i) => {
    let merged: (typeof groups)[0] = {strokes: [i], box: boundsOf([stroke])};
    // A stroke can join several groups into one, which may then touch others.
    for (;;) {
      const near = groups.filter(group =>
        isNear(group.box, merged.box, height * LETTER_GAP, height * LINE_GAP),
      );
      if (near.length === 0) {
        break;
      }
      groups = groups.filter(group => !near.includes(group));
      merged = {
        strokes: [...near.flatMap(group => group.strokes), ...merged.strokes],
        box: near.reduce((box, group) => union(box, group.box), merged.box),
      };
    }
    groups.push(merged);
  });
  groups.forEach(group => group.strokes.sort((a, b) => a - b));
  return rowsOf(
    groups.flatMap((group): Group[] => {
      const boxes = group.strokes.map(i => boundsOf([strokes[i]]));
      const parts = splitLines(boxes, height);
      if (!parts) {
        return [{...group, bodyBottom: bodyBottomOf(boxes, height)}];
      }
      // Without the other line, there can be gaps between the words of each.
      return parts.flatMap(part => {
        const own = part.map(i => group.strokes[i]);
        return groupWords(
          own.map(i => strokes[i]),
          height,
        ).map(word => ({...word, strokes: word.strokes.map(i => own[i])}));
      });
    }),
  ).flat();
}

/**
 * Divides a group with words of two lines that are close together, such as a heading and the
 * line under it. Returns the positions of the strokes of each, or null if it is only one line.
 */
function splitLines(boxes: Rect[], height: number): number[][] | null {
  const heightOf = (part: Rect[]) =>
    Math.max(...part.map(box => box.bottom)) -
    Math.min(...part.map(box => box.top));
  if (heightOf(boxes) < height * TWO_LINES) {
    return null;
  }
  const order = boxes
    .map((_, i) => i)
    .sort((a, b) => middle(boxes[a]) - middle(boxes[b]));
  const sorted = order.map(i => boxes[i]);
  let cut = 0;
  let widest = 0;
  for (let at = 1; at < sorted.length; at++) {
    const [above, below] = [sorted.slice(0, at), sorted.slice(at)];
    const lower = Math.min(heightOf(above), heightOf(below));
    const overlap =
      bodyBottomOf(above, height) - Math.min(...below.map(box => box.top));
    const gap = middle(sorted[at]) - middle(sorted[at - 1]);
    if (
      lower >= height * LOW_LETTER &&
      overlap <= lower * OVERLAP &&
      gap > widest
    ) {
      widest = gap;
      cut = at;
    }
  }
  return cut > 0
    ? [order.slice(0, cut), order.slice(cut)].map(part =>
        part.sort((a, b) => a - b),
      )
    : null;
}

/**
 * Adds small marks, such as the dot of an i, to the word they belong to. Otherwise they
 * count as words, or even as lines. `height` is the height of the writing.
 */
export function joinMarks(groups: Group[], height: number): Group[] {
  const isMark = ({box}: Group) =>
    Math.max(box.bottom - box.top, box.right - box.left) < height * MARK;
  const words = groups.filter(group => !isMark(group));
  const result = new Map(words.map(word => [word, word]));
  const alone: Group[] = [];
  for (const mark of groups.filter(isMark)) {
    // Most marks are over their letter, so a word above is only the second choice.
    const distance = ({box}: Group) =>
      box.top > mark.box.bottom
        ? box.top - mark.box.bottom
        : 2 * Math.max(0, mark.box.top - box.bottom);
    const [word] = words
      .filter(({box}) =>
        isNear(box, mark.box, height * LETTER_GAP, height * MARK_GAP),
      )
      .sort((a, b) => distance(a) - distance(b));
    if (word) {
      const {strokes, box, bodyBottom} = result.get(word)!;
      result.set(word, {
        bodyBottom,
        strokes: [...strokes, ...mark.strokes].sort((a, b) => a - b),
        box: union(box, mark.box),
      });
    } else {
      alone.push(mark);
    }
  }
  return [...result.values(), ...alone];
}

/** Puts items into lines, from top to bottom. Each line goes from left to right. */
export function rowsOf<T extends {box: Rect; bodyBottom?: number}>(
  items: T[],
): T[][] {
  const rows: {items: T[]; top: number; bottom: number}[] = [];
  const byMiddle = [...items].sort((a, b) => middle(a.box) - middle(b.box));
  for (const item of byMiddle) {
    const row = rows[rows.length - 1];
    const {top} = item.box;
    const bottom = item.bodyBottom ?? item.box.bottom;
    // In the same line, the middle of one is at the height of the other.
    if (
      row &&
      (middle(item.box) < row.bottom || (row.top + row.bottom) / 2 > top)
    ) {
      row.items.push(item);
      row.top = Math.min(row.top, top);
      row.bottom = Math.max(row.bottom, bottom);
    } else {
      rows.push({items: [item], top, bottom});
    }
  }
  return rows.map(row => row.items.sort((a, b) => a.box.left - b.box.left));
}

const middle = (box: Rect) => (box.top + box.bottom) / 2;

const isNear = (a: Rect, b: Rect, x: number, y: number) =>
  a.left - x < b.right &&
  b.left - x < a.right &&
  a.top - y < b.bottom &&
  b.top - y < a.bottom;

const union = (a: Rect, b: Rect): Rect => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});
