import type {Point} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {move, type Diagrams, type Row} from './chart';
import {diagramBox, drawDiagram} from './diagram';
import {canDraw, drawName} from './lettering';
import type {Shape} from './shapes';

// All relative to the height of a capital, like those of a chart.
const CHORD_GAP = 1.2;
const DIAGRAM_GAP = 0.35;
const UNIT = 0.5;
const DESCENDER = 0.35;
const VERSE_GAP = 1.2;

export interface SheetChord {
  name: string;
  shape: Shape | null;
}

/** Draws lines of chords, with diagrams under the names. Long lines continue on the next. */
export function drawChords(
  lines: SheetChord[][],
  diagrams: Diagrams,
  width: number,
  size: number,
): Row[] {
  const drawn = new Set<string>();
  return lines.flatMap(line => {
    const blocks = line.map(({name, shape}) => {
      // The same chord can have different shapes.
      const key = `${name} ${shape}`;
      const isShown =
        diagrams === 'all' || (diagrams === 'first' && !drawn.has(key));
      drawn.add(key);
      const letters = drawName(name, size);
      const shown = isShown ? shape : null;
      const box = shown && diagramBox(shown, UNIT * size);
      return {
        letters,
        shape: shown,
        box,
        width: Math.max(
          boundsOf(letters).right,
          box ? box.right - box.left : 0,
        ),
      };
    });
    return wrap(blocks, block => block.width, CHORD_GAP * size, width).map(
      (row): Row => {
        let height = (1 + DESCENDER) * size;
        let x = 0;
        const strokes: Point[][] = [];
        for (const block of row) {
          strokes.push(...move(block.letters, x, size));
          if (block.shape && block.box) {
            const {left, top, bottom} = block.box;
            const y = (1 + DIAGRAM_GAP) * size - top;
            const diagram = drawDiagram(block.shape, UNIT * size);
            strokes.push(...move(diagram, x - left, y));
            height = Math.max(height, y + bottom);
          }
          x += block.width + CHORD_GAP * size;
        }
        return {height, strokes};
      },
    );
  });
}

/** Draws lines of text. Long ones continue on the next line, and an empty one is a gap. */
export function drawLyrics(
  lines: string[],
  width: number,
  size: number,
): Row[] {
  const unknown = lines.flatMap(l => l.split(' ')).filter(w => !canDraw(w));
  if (unknown.length > 0) {
    throw new Error(
      `Maestro has no letters to write ${[...new Set(unknown)]
        .map(word => `“${word}”`)
        .join(', ')}. Nothing was added. Please change the lyrics.`,
    );
  }
  const widthOf = (text: string) => boundsOf(drawName(text, size)).right;
  // Between the edges of two words, so a little more than it takes in a line.
  const space = widthOf('o o') - 2 * widthOf('o');
  let before = 0;
  return lines.flatMap(line => {
    if (!line) {
      before = VERSE_GAP * size;
      return [];
    }
    return wrap(line.split(' '), widthOf, space, width).map((words): Row => {
      const text = words.join(' ');
      // Narrower if a single word is too long.
      const letters = drawName(text, size, Math.min(1, width / widthOf(text)));
      const row = {
        height: (1 + DESCENDER) * size,
        strokes: move(letters, 0, size),
        before,
      };
      before = 0;
      return row;
    });
  });
}

/** Divides things over rows that are not wider than this, unless one is too wide itself. */
function wrap<T>(
  things: T[],
  widthOf: (thing: T) => number,
  gap: number,
  width: number,
): T[][] {
  const rows: T[][] = [];
  let used = 0;
  for (const thing of things) {
    const own = widthOf(thing);
    if (rows.length === 0 || used + gap + own > width) {
      rows.push([thing]);
      used = own;
    } else {
      rows[rows.length - 1].push(thing);
      used += gap + own;
    }
  }
  return rows;
}
