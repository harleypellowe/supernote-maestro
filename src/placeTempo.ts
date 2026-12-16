import type {Point, Rect} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {drawName} from './lettering';
import type {PageMap} from './pageMap';

// All relative to the height of the writing. How far over the chord name the tempo stands: close
// to it, or as far up as a diagram between the two needs.
const ABOVE = [0.6, 1, 1.4, 1.8, 2.2, 2.6, 3, 3.4, 3.8, 4.2];
// Kept free around it, and from the edge of the page.
const AROUND = 0.2;
const EDGE = 0.5;
const CLEARANCE = 6;

/** Writes the tempo over a chord name. Returns null if there is no room for it. */
export function placeTempo(
  text: string,
  box: Rect,
  height: number,
  pageSize: {width: number; height: number},
  page: PageMap,
): Point[][] | null {
  const strokes = drawName(text, height);
  const size = boundsOf(strokes);
  const x = Math.min(
    box.left - size.left,
    pageSize.width - EDGE * height - size.right,
  );
  const around = AROUND * height;
  for (const up of ABOVE) {
    const y = box.top - up * height;
    const free = page.isFree(
      {
        left: Math.max(0, x + size.left - around),
        top: y + size.top - around,
        right: x + size.right + around,
        bottom: y + size.bottom + around,
      },
      CLEARANCE,
    );
    if (free) {
      return strokes.map(stroke => stroke.map(p => ({x: p.x + x, y: p.y + y})));
    }
  }
  return null;
}
