import type {Point, Rect} from 'sn-plugin-lib';

export function boundsOf(strokes: Point[][]): Rect {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const {x, y} of strokes.flat()) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return {left, top, right, bottom};
}

/** Estimates how tall the writing is. Dashes are lower and slashes are taller. */
export function typicalHeight(strokes: Point[][]): number {
  const heights = strokes
    .map(stroke => {
      const {top, bottom} = boundsOf([stroke]);
      return bottom - top;
    })
    .sort((a, b) => a - b);
  return heights[Math.floor((heights.length - 1) * 0.8)];
}
