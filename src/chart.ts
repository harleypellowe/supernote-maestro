import type {Point} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {densify, diagramBox, drawDiagram} from './diagram';
import {drawName} from './lettering';
import {parseChord} from './chord';
import {barShape} from './defaults';
import {slotsOf, type Bar, type BarChord, type Sequence} from './sequence';
import type {Settings} from './settings';
import type {Shape} from './shapes';

/** A bar with the shapes to draw. A chord can have a strum in the same slot, under it. */
export interface ChartBar extends Omit<Bar, 'chords'> {
  chords: (Omit<BarChord, 'shape'> & {shape: Shape | null})[];
}

export interface Chart {
  timeSignature: string;
  bars: ChartBar[];
}

/** A part of a song. With only a title, the part was written out before. */
export interface Section {
  title?: string;
  chart?: Chart;
}

/** A sequence with the shapes that the note uses for its chords. */
export const chartOf = (
  {timeSignature, bars}: Sequence,
  settings: Settings,
): Chart => ({
  timeSignature,
  bars: bars.map(bar => ({
    ...bar,
    chords: bar.chords.map(chord => {
      const parsed = parseChord(chord.name);
      return {
        ...chord,
        shape: parsed && barShape(parsed, chord.shape, settings),
      };
    }),
  })),
});

/** Which chords get a diagram under their name. */
export type Diagrams = 'all' | 'first' | 'none';

/** Something to write in a line of its own, with its top left corner at 0, 0. */
export interface Row {
  height: number;
  /** More space over it, unless it is the first on the page. */
  before?: number;
  strokes: Point[][];
}

/** A line of bars. */
export interface ChartRow extends Row {
  bars: number;
  /** What the bars need. More than the width of the chart if a bar is too long for it. */
  needed: number;
}

// All relative to the height of a capital.
const SLOT = 1.1;
const PADDING = 0.5;
const GAP = 0.35;
const CHORD_GAP = 0.6;
const UNIT = 0.5; // The distance between two strings.
const STRUM = 1.1;
const ARROW = 0.25;
const DESCENDER = 0.35;
const TIME = 1.4; // The width of the time signature.
const TITLE = 1.3;
const SECTION_GAP = 1.6; // Between two parts of a song.
const UNDERLINE = 0.45; // How far it is under the title.
// A last line that is shorter than this part of the width is not stretched.
const SHORT = 0.7;

interface Block {
  slot: number;
  name: string;
  shape: Shape | null;
  width: number;
}
interface Measured {
  bar: ChartBar;
  blocks: Block[];
  width: number;
}

/**
 * Draws the chart as lines of bars. A bar is never split, and is as wide as its contents
 * need. `size` is the height of a capital in pixels. `drawn` has the chords that had a
 * diagram already, and gets the ones of this chart.
 */
export function drawChart(
  {timeSignature, bars}: Chart,
  diagrams: Diagrams,
  width: number,
  size: number,
  {drawn = new Set<string>(), showsTime = true} = {},
): ChartRow[] {
  const slots = slotsOf(timeSignature);
  const timeWidth = showsTime ? TIME * size : 0;
  const measured = bars.map((bar): Measured => {
    const blocks = bar.chords.map(({slot, name, shape}): Block => {
      const isShown =
        diagrams === 'all' || (diagrams === 'first' && !drawn.has(name));
      drawn.add(name);
      const shown = isShown ? shape : null;
      const box = shown && diagramBox(shown, UNIT * size);
      return {
        slot,
        name,
        shape: shown,
        width: Math.max(widthOf(name, size), box ? box.right - box.left : 0),
      };
    });
    return {bar, blocks, width: barWidth(bar, blocks, slots, size)};
  });

  const rows: Measured[][] = [];
  let free = 0;
  for (const item of measured) {
    if (rows.length === 0 || item.width > free) {
      free = width - (rows.length === 0 ? timeWidth : 0);
      rows.push([]);
    }
    rows[rows.length - 1].push(item);
    free -= item.width;
  }
  return rows.map((row, i) => {
    const left = i === 0 ? timeWidth : 0;
    const used = row.reduce((sum, item) => sum + item.width, left);
    const isShort = i === rows.length - 1 && used < width * SHORT;
    const extra = isShort ? 0 : Math.max(0, width - used) / row.length;
    return {
      ...drawRow(
        row,
        i === 0 && showsTime ? timeSignature : null,
        extra,
        slots,
        size,
      ),
      needed: used,
    };
  });
}

/**
 * Draws the parts of a song under each other, each with its title. A title is in one row with
 * the first bars under it, so that they stay together. The time signature is only there when
 * it changes. Returns the rows of each part.
 */
export function drawSections(
  sections: Section[],
  diagrams: Diagrams,
  width: number,
  size: number,
): ChartRow[][] {
  const drawn = new Set<string>();
  let time = '';
  return sections.map(({title, chart}) => {
    let rows: ChartRow[] = [];
    if (chart && chart.bars.length > 0) {
      const showsTime = chart.timeSignature !== time;
      time = chart.timeSignature;
      rows = drawChart(chart, diagrams, width, size, {drawn, showsTime});
    }
    if (!title) {
      return rows;
    }
    const heading = drawTitle(title, width, size);
    heading.before = SECTION_GAP * size;
    const [first, ...others] = rows;
    return first
      ? [
          {
            ...first,
            before: heading.before,
            height: heading.height + GAP * size + first.height,
            strokes: [
              ...heading.strokes,
              ...move(first.strokes, 0, heading.height + GAP * size),
            ],
          },
          ...others,
        ]
      : [heading];
  });
}

/** An underlined title, which is narrower if it would not fit otherwise. */
function drawTitle(title: string, width: number, size: number): ChartRow {
  const height = TITLE * size;
  const stretch = Math.min(1, width / widthOf(title, height));
  const letters = drawName(title, height, stretch);
  const y = height + UNDERLINE * size;
  const underline = densify([
    {x: 0, y},
    {x: boundsOf(letters).right, y},
  ]);
  return {
    bars: 0,
    height: y,
    needed: 0,
    strokes: [...move(letters, 0, height), underline],
  };
}

function barWidth(bar: ChartBar, blocks: Block[], slots: number, size: number) {
  // Wide enough that no chord reaches into the next one, or out of the bar.
  const slotWidth = Math.max(
    SLOT * size,
    ...blocks.map(({slot, width}, i) => {
      const next = blocks[i + 1]?.slot ?? slots;
      return (width + CHORD_GAP * size) / (next - slot);
    }),
  );
  const words = widthOf(bar.words.join(' '), size);
  return Math.max(slotWidth * slots, words) + 2 * PADDING * size;
}

function drawRow(
  row: Measured[],
  timeSignature: string | null,
  extra: number,
  slots: number,
  size: number,
): Omit<ChartRow, 'needed'> {
  const boxes = row
    .flatMap(({blocks}) => blocks)
    .flatMap(({shape}) => (shape ? [diagramBox(shape, UNIT * size)] : []));
  const diagramTop = (1 + GAP) * size;
  // How far the marks of a diagram are over its grid, which is the same for all.
  const above = boxes.length ? -boxes[0].top : 0;
  const strumTop = boxes.length
    ? diagramTop + above + Math.max(...boxes.map(b => b.bottom)) + GAP * size
    : diagramTop;
  const strumBottom = strumTop + STRUM * size;
  const lyrics = strumBottom + (GAP + 1) * size;
  const height = lyrics + DESCENDER * size;
  const strokes: Point[][] = [];

  let x = 0;
  if (timeSignature) {
    const middle = strumTop + (STRUM / 2) * size;
    timeSignature.split('/').forEach((number, i) => {
      const y = middle + (i === 0 ? -0.1 : 1.1) * size;
      strokes.push(...move(drawName(number, size), 0, y));
    });
    x = TIME * size;
  }
  const line = (at: number) =>
    strokes.push(
      densify([
        {x: at, y: 0},
        {x: at, y: height},
      ]),
    );
  line(x);
  for (const {bar, blocks, width} of row) {
    const left = x + PADDING * size;
    const slotWidth = (width + extra - 2 * PADDING * size) / slots;
    for (const {slot, name, shape} of blocks) {
      const at = left + slot * slotWidth;
      strokes.push(...move(drawName(name, size), at, size));
      if (shape) {
        const {left: edge} = diagramBox(shape, UNIT * size);
        const diagram = drawDiagram(shape, UNIT * size);
        strokes.push(...move(diagram, at - edge, diagramTop + above));
      }
    }
    bar.strums.forEach((strum, slot) => {
      if (strum) {
        const at = left + slot * slotWidth + ARROW * size;
        strokes.push(arrow(at, strumTop, strumBottom, strum, size));
      }
    });
    const words = bar.words.join(' ');
    strokes.push(...move(drawName(words, size), left, lyrics));
    x += width + extra;
    line(x);
  }
  return {bars: row.length, height, strokes};
}

/** In one stroke, because each one takes time to add. */
function arrow(
  x: number,
  top: number,
  bottom: number,
  strum: 'down' | 'up',
  size: number,
): Point[] {
  const [from, to] = strum === 'down' ? [top, bottom] : [bottom, top];
  const wing = to + (strum === 'down' ? -1 : 1) * ARROW * 1.4 * size;
  return densify([
    {x, y: from},
    {x, y: to},
    {x: x - ARROW * size, y: wing},
    {x, y: to},
    {x: x + ARROW * size, y: wing},
  ]);
}

function widthOf(text: string, size: number): number {
  return text ? boundsOf(drawName(text, size)).right : 0;
}

export const move = (strokes: Point[][], x: number, y: number): Point[][] =>
  strokes.map(stroke => stroke.map(p => ({x: p.x + x, y: p.y + y})));
