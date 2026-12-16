import type {Point, Rect} from 'sn-plugin-lib';
import {barreOf, type Shape} from './shapes';

const ROWS = 4;
// The rest is relative to the distance between two strings.
const FRET = 1.2;
const DOT = 0.36;
const BARRE = 0.22;
const MARK = 0.27;
const MARK_HEIGHT = -0.65;
const NUT = 0.2;
const LABEL_GAP = 0.6;
const LABEL_HEIGHT = 1;
// Pixels between the lines that fill a dot. Less than the width of any pen.
const FILL = 2;
const POINT_DISTANCE = 4;

// Single-line characters for the fret number, 6 wide and 10 high.
const GLYPHS: Record<string, string> = {
  '0': '3,0 1,1 0,4 0,6 1,9 3,10 5,9 6,6 6,4 5,1 3,0',
  '1': '1,2 3,0 3,10',
  '2': '0,2 1,0 4,0 6,2 5,5 0,10 6,10',
  '3': '0,1 2,0 5,0 6,2 5,4 3,5 5,6 6,8 5,10 2,10 0,9',
  '4': '4,10 4,0 0,7 6,7',
  '5': '6,0 1,0 0,5 3,4 6,5 6,8 4,10 1,10 0,9',
  '6': '5,0 2,2 0,6 1,9 3,10 5,9 6,7 5,5 3,5 0,7',
  '7': '0,0 6,0 2,10',
  '8': '3,5 1,4 0,2 1,0 5,0 6,2 5,4 1,6 0,8 1,10 5,10 6,8 5,6 3,5',
  '9': '6,3 3,5 1,5 0,3 1,1 3,0 5,1 6,4 4,8 1,10',
  f: '4,0 2,1 2,4 0,4 4,4 2,4 2,10',
  r: '0,4 0,10 0,6 2,4 4,4',
};

export interface Layout {
  /** The number of the first fret that is shown. 1 is at the nut. */
  firstFret: number;
  rows: number;
}

export function layoutOf(shape: Shape): Layout {
  const pressed = shape.filter(fret => fret > 0);
  const last = Math.max(0, ...pressed);
  const firstFret = last <= ROWS ? 1 : Math.min(...pressed);
  return {firstFret, rows: Math.max(ROWS, last - firstFret + 1)};
}

/** The space that a diagram takes, with the top left corner of its grid at 0, 0. */
export function diagramBox(shape: Shape, unit: number): Rect {
  const {firstFret, rows} = layoutOf(shape);
  const digits = String(firstFret).length;
  return {
    left: -DOT * unit,
    // The same for all, so that diagrams next to each other line up.
    top: (MARK_HEIGHT - MARK) * unit,
    right:
      (shape.length -
        1 +
        (firstFret > 1 ? LABEL_GAP + labelWidth(digits) : DOT)) *
      unit,
    bottom: rows * FRET * unit,
  };
}

const labelWidth = (digits: number) => (digits * 8 + 10) * (LABEL_HEIGHT / 10);

/**
 * Draws a chord diagram as pen strokes. `unit` is the distance between two strings in
 * pixels, and the top left corner of the grid is at 0, 0.
 */
export function drawDiagram(shape: Shape, unit: number): Point[][] {
  const {firstFret, rows} = layoutOf(shape);
  const width = (shape.length - 1) * unit;
  const height = rows * FRET * unit;
  const strokes: Point[][] = [];

  // One stroke for the strings and one for the frets, because each one takes time to add.
  // Between two lines, the pen follows the edge of the grid.
  strokes.push(
    Array.from({length: shape.length}, (_, s) => {
      const line = [
        {x: s * unit, y: 0},
        {x: s * unit, y: height},
      ];
      return s % 2 ? line.reverse() : line;
    }).flat(),
    Array.from({length: rows + 1}, (_, row) => {
      const line = [
        {x: 0, y: row * FRET * unit},
        {x: width, y: row * FRET * unit},
      ];
      return row % 2 ? line.reverse() : line;
    }).flat(),
  );
  if (firstFret === 1) {
    strokes.push(bar(0, width, -NUT * unit, 0));
  } else {
    strokes.push(...label(firstFret, width + LABEL_GAP * unit, unit));
  }

  const yOf = (fret: number) => (fret - firstFret + 0.5) * FRET * unit;
  const barre = barreOf(shape);
  if (barre) {
    const y = yOf(barre.fret);
    strokes.push(
      bar(
        barre.from * unit,
        barre.to * unit,
        y - BARRE * unit,
        y + BARRE * unit,
      ),
    );
  }
  shape.forEach((fret, s) => {
    const x = s * unit;
    const mark = {x, y: MARK_HEIGHT * unit};
    if (fret > 0) {
      strokes.push(dot({x, y: yOf(fret)}, DOT * unit));
    } else if (fret === 0) {
      strokes.push(circle(mark, MARK * unit));
    } else {
      strokes.push(cross(mark, MARK * unit));
    }
  });
  return strokes.map(densify);
}

function bar(left: number, right: number, top: number, bottom: number) {
  const lines = Math.max(2, Math.ceil((bottom - top) / FILL) + 1);
  return Array.from({length: lines}, (_, i) => {
    const y = top + ((bottom - top) * i) / (lines - 1);
    const line = [
      {x: left, y},
      {x: right, y},
    ];
    return i % 2 ? line.reverse() : line;
  }).flat();
}

function circle(center: Point, radius: number, turns = 1): Point[] {
  const steps = 20 * turns;
  return Array.from({length: steps + 1}, (_, i) => {
    const angle = (2 * Math.PI * i) / 20;
    return {
      x: center.x + radius * Math.sin(angle),
      y: center.y - radius * Math.cos(angle),
    };
  });
}

/** A filled circle: a spiral from the middle, and then once around. */
function dot(center: Point, radius: number): Point[] {
  const turns = Math.ceil(radius / FILL);
  const steps = 20 * turns;
  const spiral = Array.from({length: steps}, (_, i) => {
    const angle = (2 * Math.PI * i) / 20;
    const r = (radius * i) / steps;
    return {
      x: center.x + r * Math.sin(angle),
      y: center.y - r * Math.cos(angle),
    };
  });
  return [...spiral, ...circle(center, radius)];
}

/** Both lines in one stroke, which goes back through the middle. */
const cross = ({x, y}: Point, size: number): Point[] => [
  {x: x - size, y: y - size},
  {x: x + size, y: y + size},
  {x, y},
  {x: x + size, y: y - size},
  {x: x - size, y: y + size},
];

/** The fret number, such as "5fr", next to the first fret. */
function label(fret: number, left: number, unit: number): Point[][] {
  const scale = (LABEL_HEIGHT * unit) / 10;
  const top = (FRET / 2) * unit - 5 * scale;
  let x = left;
  return Array.from(`${fret}fr`, character => {
    const stroke = GLYPHS[character].split(' ').map(pair => {
      const [px, py] = pair.split(',').map(Number);
      return {x: x + px * scale, y: top + py * scale};
    });
    x += (character === 'f' ? 6 : 8) * scale;
    return stroke;
  });
}

/** Adds points along straight lines, as a real pen also leaves many. */
export function densify(points: Point[]): Point[] {
  const dense = [points[0]];
  points.slice(1).forEach((end, i) => {
    const start = points[i];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const steps = Math.max(1, Math.ceil(length / POINT_DISTANCE));
    for (let step = 1; step <= steps; step++) {
      dense.push({
        x: start.x + ((end.x - start.x) * step) / steps,
        y: start.y + ((end.y - start.y) * step) / steps,
      });
    }
  });
  return dense;
}
