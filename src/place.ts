import type {Point, Rect} from 'sn-plugin-lib';
import {diagramBox, drawDiagram} from './diagram';
import {rowsOf} from './groups';
import type {PageMap} from './pageMap';
import type {Shape} from './shapes';

export interface Item {
  name: string;
  shape: Shape;
  /** Where the name is on the page. */
  box: Rect;
}

// The distance between two strings, in pixels.
const UNIT = 0.28; // Relative to the height of the writing.
const MAX_UNIT = 24;
const NORMAL_UNIT = 14;
const MIN_UNIT = 11;
const SIZES = [1, 0.85, 0.7, 0.55];
// How far a diagram may move to the side to make room for the next one, in string distances.
const MAX_SHIFT = 3;
const CLEARANCE = 9;

export interface Placement {
  strokes: Point[][];
  /** The chords of each line that has no room. */
  noRoom: string[];
}

/**
 * Finds free space for the diagrams. Under the name is where songbooks have them, but if
 * the lyrics are there, they go over it. Diagrams in one line get the same size and height.
 */
export function placeDiagrams(
  items: Item[],
  writingHeight: number,
  pageSize: {width: number; height: number},
  page: PageMap,
): Placement {
  const normal = Math.max(
    NORMAL_UNIT,
    Math.min(MAX_UNIT, writingHeight * UNIT),
  );
  const result: Placement = {strokes: [], noRoom: []};
  for (const row of rowsOf(items)) {
    const strokes = placeRow(row, normal, pageSize.width, page);
    if (strokes) {
      strokes.forEach(stroke => page.addLine(stroke));
      result.strokes.push(...strokes);
    } else {
      result.noRoom.push(...row.map(item => item.name));
    }
  }
  return result;
}

function placeRow(
  row: Item[],
  normal: number,
  pageWidth: number,
  page: PageMap,
): Point[][] | null {
  const rowTop = Math.min(...row.map(item => item.box.top));
  const rowBottom = Math.max(...row.map(item => item.box.bottom));
  for (const size of SIZES) {
    const unit = Math.max(MIN_UNIT, normal * size);
    // More than the clearance, or the name itself would be in the way.
    const gap = Math.max(CLEARANCE + 5, unit * 0.8);
    const boxes = row.map(item => diagramBox(item.shape, unit));
    const lefts = spread(row, boxes, unit, pageWidth);
    if (lefts) {
      const tops = [
        rowBottom + gap - boxes[0].top,
        rowTop - gap - Math.max(...boxes.map(box => box.bottom)),
      ];
      for (const top of tops) {
        const free = boxes.every((box, i) =>
          page.isFree(
            {
              left: lefts[i] + box.left,
              top: top + box.top,
              right: lefts[i] + box.right,
              bottom: top + box.bottom,
            },
            CLEARANCE,
          ),
        );
        if (free) {
          return row.flatMap((item, i) =>
            drawDiagram(item.shape, unit).map(stroke =>
              stroke.map(p => ({x: p.x + lefts[i], y: p.y + top})),
            ),
          );
        }
      }
    }
    if (unit === MIN_UNIT) {
      break;
    }
  }
  return null;
}

/** Centers each diagram on its name, and then moves those apart that would touch. */
function spread(
  row: Item[],
  boxes: Rect[],
  unit: number,
  pageWidth: number,
): number[] | null {
  const ideal = row.map(
    ({box, shape}) =>
      // The last part is half of the grid.
      (box.left + box.right) / 2 - ((shape.length - 1) / 2) * unit,
  );
  const lefts = [...ideal];
  // The part between the diagrams that has to stay empty.
  const apart = Math.max(CLEARANCE, unit * 0.8);
  for (let i = 0; i < row.length; i++) {
    const start = i ? lefts[i - 1] + boxes[i - 1].right + apart : CLEARANCE;
    lefts[i] = Math.max(lefts[i], start - boxes[i].left);
  }
  for (let i = row.length - 1; i >= 0; i--) {
    const end =
      i < row.length - 1
        ? lefts[i + 1] + boxes[i + 1].left - apart
        : pageWidth - CLEARANCE;
    lefts[i] = Math.min(lefts[i], end - boxes[i].right);
  }
  const fits =
    lefts[0] + boxes[0].left >= CLEARANCE - 0.01 &&
    lefts.every((left, i) => Math.abs(left - ideal[i]) <= MAX_SHIFT * unit);
  return fits ? lefts : null;
}
