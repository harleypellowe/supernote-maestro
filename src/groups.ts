import type {Point, Rect} from 'sn-plugin-lib';
import {boundsOf, typicalHeight} from './bounds';

// Relative to the height of the writing.
const LETTER_GAP = 0.55;
const LINE_GAP = 0.15;

export interface Group {
  /** Positions in the list of strokes, in writing order. */
  strokes: number[];
  box: Rect;
}

/** Splits handwriting into words, from left to right and from top to bottom. */
export function groupWords(strokes: Point[][]): Group[] {
  if (strokes.length === 0) {
    return [];
  }
  const height = typicalHeight(strokes);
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
