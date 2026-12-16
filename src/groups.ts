import type {Point, Rect} from 'sn-plugin-lib';
import {boundsOf, typicalHeight} from './bounds';

// Relative to the height of the writing.
const LETTER_GAP = 0.55;
const LINE_GAP = 0.15;
// Dots, apostrophes and accents are lower than this, and at most this far from their word.
const MARK = 0.45;
const MARK_GAP = 0.5;

export interface Group {
  /** Positions in the list of strokes, in writing order. */
  strokes: number[];
  box: Rect;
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
  let groups: Group[] = [];
  strokes.forEach((stroke, i) => {
    let merged: Group = {strokes: [i], box: boundsOf([stroke])};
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
  return rowsOf(groups).flat();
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
      const {strokes, box} = result.get(word)!;
      result.set(word, {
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
export function rowsOf<T extends {box: Rect}>(items: T[]): T[][] {
  const rows: {items: T[]; top: number; bottom: number}[] = [];
  const byMiddle = [...items].sort((a, b) => middle(a.box) - middle(b.box));
  for (const item of byMiddle) {
    const row = rows[rows.length - 1];
    const {top, bottom} = item.box;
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
