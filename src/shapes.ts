import {QUALITIES, type Chord, type Quality} from './chord';

/** The fret for each string, from the low E to the high E. -1 is not played. */
export type Shape = number[];

/** Standard tuning, as MIDI notes. */
export const TUNING = [40, 45, 50, 55, 59, 64];
const STRINGS = TUNING.length;
const MUTED = -1;
const LAST_FRET = 14;
// In a row of frets, a hand reaches this many.
const REACH = 4;
const FINGERS = 4;

// How these are usually played. Other shapes come from MOVABLE, which includes open E and
// A chords, or from a search. The key is the name from `chordKey`.
const OPEN: Record<string, string> = {
  C: 'x32010',
  D: 'xx0232',
  G: '320003',
  Dm: 'xx0231',
  C7: 'x32310',
  D7: 'xx0212',
  G7: '320001',
  B7: 'x21202',
  Dm7: 'xx0211',
  Bm7: 'x20202',
  Cmaj7: 'x32000',
  Dmaj7: 'xx0222',
  Emaj7: '021100',
  Fmaj7: 'xx3210',
  Gmaj7: '320002',
  C6: 'x32210',
  D6: 'xx0202',
  E6: '022120',
  G6: '320000',
  Dm6: 'xx0201',
  Em6: '022020',
  E9: '020102',
  Csus2: 'x30013',
  Dsus2: 'xx0230',
  Fsus2: 'xx3013',
  Gsus2: '300033',
  Csus4: 'x33011',
  Dsus4: 'xx0233',
  Gsus4: '330013',
  D7sus4: 'xx0213',
  Cadd9: 'x32030',
  Eadd9: '022102',
  Fadd9: 'xx3213',
  Gadd9: '320203',
  Aadd9: 'x02420',
  'Em(add9)': '022002',
  Ddim7: 'xx0101',
  Ddim: 'xx0131',
  Edim: 'xx2353',
  Em7b5: 'xx2333',
  Caug: 'x32110',
  Daug: 'xx0332',
  Eaug: '032110',
  Gaug: '321003',
  Aaug: 'x03221',
  G9: '3x0201',
  A9: 'x02423',
  Em9: '020002',
  Am9: 'x02413',
  Gmaj9: '3x0202',
  Amaj9: 'x02424',
  A7b9: 'x02323',
  'C/E': '032010',
  'C/G': '332010',
  'C7/E': '032310',
  'D/A': 'x00232',
  'D/C': 'x30232',
  'D/F#': '200232',
  'D/G': '3x0232',
  'E/B': 'x22100',
  'E/G#': '422100',
  'F/A': 'x03211',
  'F/C': 'x33211',
  'F/G': '3x3211',
  'G/B': 'x20003',
  'G/D': 'xx0003',
  'G/F#': '2x0003',
  'A/C#': 'x42220',
  'A/E': '002220',
  'A/G': '3x2220',
  'Am/C': 'x32210',
  'Am/E': '002210',
  'Am/F#': '2x2210',
  'Am/G': '3x2210',
  'Dm/A': 'x00231',
  'Dm/C': 'x30231',
  'Dm/F': '1x0231',
  'Dm/G': '3x0231',
  'Em/B': 'x22000',
  'Em/D': 'xx0000',
  'Em/G': '322000',
  'Bm/A': 'x04432',
  'Bm/F#': '224432',
};

const x = null;
// Frets relative to the root, which is on the low E or the A string.
const MOVABLE: Partial<Record<Quality, (number | null)[][]>> = {
  '': [
    [0, 2, 2, 1, 0, 0],
    [x, 0, 2, 2, 2, 0],
  ],
  m: [
    [0, 2, 2, 0, 0, 0],
    [x, 0, 2, 2, 1, 0],
  ],
  '5': [
    [0, 2, 2, x, x, x],
    [x, 0, 2, 2, x, x],
  ],
  '6': [
    [0, x, -1, 1, 0, x],
    [x, 0, 2, 2, 2, 2],
  ],
  m6: [
    [0, x, -1, 0, 0, x],
    [x, 0, 2, 2, 1, 2],
    [x, 0, -2, -1, -2, x],
  ],
  '6/9': [
    [0, -1, -1, -1, 0, 0],
    [x, 0, -1, -1, 0, 0],
  ],
  '7': [
    [0, 2, 0, 1, 0, 0],
    [x, 0, 2, 0, 2, 0],
  ],
  m7: [
    [0, 2, 0, 0, 0, 0],
    [x, 0, 2, 0, 1, 0],
  ],
  maj7: [
    [0, x, 1, 1, 0, x],
    [x, 0, 2, 1, 2, 0],
  ],
  'm(maj7)': [
    [0, 2, 1, 0, 0, 0],
    [x, 0, 2, 1, 1, 0],
  ],
  '9': [
    [0, x, 0, 1, 0, 2],
    [x, 0, -1, 0, 0, 0],
  ],
  m9: [
    [0, x, 0, 0, 0, 2],
    [x, 0, -2, 0, 0, x],
  ],
  maj9: [
    [0, x, 1, 1, 0, 2],
    [x, 0, -1, 1, 0, x],
  ],
  '11': [[x, 0, 0, 0, 0, 0]],
  m11: [[0, x, 0, 0, -2, x]],
  '13': [[0, x, 0, 1, 2, x]],
  'm(add9)': [[x, 0, 2, 4, 1, 0]],
  sus2: [[x, 0, 2, 2, 0, 0]],
  sus4: [
    [0, 2, 2, 2, 0, 0],
    [x, 0, 2, 2, 3, 0],
  ],
  '7sus4': [
    [0, 2, 0, 2, 0, 0],
    [x, 0, 2, 0, 3, 0],
  ],
  '9sus4': [[x, 0, 0, 0, 0, 0]],
  dim: [[x, 0, 1, 2, 1, x]],
  dim7: [
    [0, x, -1, 0, -1, x],
    [x, 0, 1, -1, 1, x],
  ],
  m7b5: [
    [0, x, 0, 0, -1, x],
    [x, 0, 1, 0, 1, x],
  ],
  aug: [[x, 0, -1, -2, -2, x]],
  '7#5': [[0, x, 0, 1, 1, x]],
  '7b5': [
    [0, x, 0, 1, -1, x],
    [x, 0, 1, 0, 2, x],
  ],
  '7b9': [
    [0, x, 0, 1, 0, 1],
    [x, 0, -1, 0, -1, x],
  ],
  '7#9': [
    [0, x, 0, 1, 3, 3],
    [x, 0, -1, 0, 1, x],
  ],
};

// Only offered as a choice.
const MORE_OPEN: Record<string, string> = {
  G: '320033',
  E7: '022130',
  A7: 'x02223',
  Em7: '022030',
  Cadd9: 'x32033',
  Fmaj7: '1x2210',
};

// Only offered as a choice. Frets relative to the root, which is on the lowest string.
const MORE_MOVABLE: typeof MOVABLE = {
  '': [
    [x, x, 0, -1, -2, -2],
    [x, x, 0, 2, 3, 2],
    [x, 0, -1, -3, -2, -3],
  ],
  m: [
    [x, x, 0, -2, -2, -2],
    [x, x, 0, 2, 3, 1],
  ],
  '7': [
    [x, x, 0, 2, 1, 2],
    [x, 0, -1, 0, -2, x],
  ],
  m7: [
    [x, x, 0, 2, 1, 1],
    [0, x, 0, 0, 0, x],
  ],
  maj7: [[x, x, 0, 2, 2, 2]],
  sus2: [[x, x, 0, 2, 3, 0]],
  sus4: [[x, x, 0, 2, 3, 3]],
};

const MAX_CHOICES = 8;
// Enough choices. Below this, a search finds more.
const ENOUGH_CHOICES = 6;
const LAST_WITH_OPEN = 5;

const SHARPS = 'C C# D D# E F F# G G# A A# B'.split(' ');

/** How to play a chord, or null if there is no playable shape. */
export function shapeOf(chord: Chord): Shape | null {
  const open = OPEN[chordKey(chord)];
  return open
    ? parseShape(open)
    : lowest(movable(chord, MOVABLE)) ?? search(chord).easiest;
}

/** Ways to play a chord: first the usual one, and then from the nut up the neck. */
export function shapesOf(chord: Chord): Shape[] {
  const usual = shapeOf(chord);
  if (!usual) {
    return [];
  }
  const more = MORE_OPEN[chordKey(chord)];
  const choices = [
    usual,
    ...(more ? [parseShape(more)] : []),
    ...movable(chord, MOVABLE),
    ...movable(chord, MORE_MOVABLE),
  ].filter(
    (shape, i, all) =>
      all.findIndex(other => isSame(shape, other)) === i &&
      // Fewer strings only help if they save a barre.
      !all.some(other => !barreOf(other) && isPartOf(shape, other)),
  );
  if (choices.length < ENOUGH_CHOICES) {
    // Only in places on the neck that have no shape yet, so that the choices differ.
    const taken = new Set(choices.map(positionOf));
    for (const [position, shape] of search(chord).byPosition) {
      if (
        choices.length < ENOUGH_CHOICES &&
        !taken.has(position) &&
        !choices.some(other => isPartOf(shape, other))
      ) {
        choices.push(shape);
      }
    }
  }
  const others = choices
    .slice(1, MAX_CHOICES)
    .sort((a, b) => positionOf(a) - positionOf(b));
  return [usual, ...others];
}

export const isSame = (a: Shape, b: Shape) => a.every((f, s) => f === b[s]);

/** Whether `a` is `b` with fewer strings. */
const isPartOf = (a: Shape, b: Shape) =>
  !isSame(a, b) && a.every((fret, s) => fret === MUTED || fret === b[s]);

/** The lowest fret that is pressed, or 0 if all strings are open. */
const positionOf = (shape: Shape) => {
  const pressed = shape.filter(fret => fret > 0);
  return pressed.length ? Math.min(...pressed) : 0;
};

/** The same for all ways to write a chord, such as Db and C#. */
export const chordKey = ({root, quality, bass}: Chord) =>
  SHARPS[root] + quality + (bass === null ? '' : `/${SHARPS[bass]}`);

const parseShape = (text: string): Shape =>
  Array.from(text, c => (c === 'x' ? MUTED : Number(c)));

function movable({root, quality, bass}: Chord, forms: typeof MOVABLE): Shape[] {
  if (bass !== null) {
    return [];
  }
  return (forms[quality] ?? []).flatMap(form => {
    const string = form.findIndex(fret => fret !== null);
    let fret = (root - (TUNING[string] % 12) + 12) % 12;
    if (form.some(offset => offset !== null && fret + offset < 0)) {
      fret += 12;
    }
    const shape = form.map(offset => (offset === null ? MUTED : fret + offset));
    return Math.max(...shape) <= LAST_FRET && fingers(shape) <= FINGERS
      ? [shape]
      : [];
  });
}

const lowest = (shapes: Shape[]): Shape | null =>
  shapes.reduce<Shape | null>(
    (best, shape) =>
      !best || Math.max(...shape) < Math.max(...best) ? shape : best,
    null,
  );

interface Found {
  easiest: Shape | null;
  /** The easiest for each position on the neck, from the nut up. */
  byPosition: [number, Shape][];
}

/** Tries every way to play the chord with one hand. */
function search(chord: Chord): Found {
  const {notes, optional = []} = QUALITIES[chord.quality] as {
    notes: number[];
    optional?: number[];
  };
  const pitch = (semitones: number) => (chord.root + semitones) % 12;
  const bass = chord.bass ?? chord.root;
  const needed = new Set(
    notes.filter(n => !optional.includes(n)).map(n => pitch(n)),
  );
  needed.add(bass);
  const allowed = new Set([...notes.map(n => pitch(n)), bass]);

  let best: Shape | null = null;
  let bestCost = Infinity;
  const byPosition = new Map<number, {shape: Shape; cost: number}>();
  const consider = (shape: Shape) => {
    const played = TUNING.map((open, s) =>
      shape[s] === MUTED ? null : (open + shape[s]) % 12,
    ).filter((n): n is number => n !== null);
    if (
      played.length < 3 ||
      ![...needed].every(n => played.includes(n)) ||
      fingers(shape) > FINGERS
    ) {
      return;
    }
    const first = shape.findIndex(fret => fret !== MUTED);
    const gaps = shape.slice(first).filter(fret => fret === MUTED).length;
    const pressed = shape.filter(fret => fret > 0);
    const cost =
      Math.max(0, ...pressed) * 2 +
      fingers(shape) * 2 +
      gaps * 3 +
      (STRINGS - played.length);
    if (cost < bestCost) {
      best = shape;
      bestCost = cost;
    }
    const position = positionOf(shape);
    if (
      played.length > 3 &&
      gaps < 2 &&
      // Open strings sound odd next to notes far up the neck.
      (!shape.includes(0) || Math.max(...shape) <= LAST_WITH_OPEN) &&
      cost < (byPosition.get(position)?.cost ?? Infinity)
    ) {
      byPosition.set(position, {shape, cost});
    }
  };
  for (let low = 1; low + REACH - 1 <= LAST_FRET; low++) {
    const choices = TUNING.map(open => [
      MUTED,
      ...[0, ...Array.from({length: REACH}, (_, i) => low + i)].filter(fret =>
        allowed.has((open + fret) % 12),
      ),
    ]);
    const extend = (shape: Shape) => {
      if (shape.length === STRINGS) {
        consider(shape);
      } else {
        const string = shape.length;
        const isLowest = shape.every(fret => fret === MUTED);
        for (const fret of choices[string]) {
          // The lowest string that is played has to be the bass.
          if (
            fret === MUTED ||
            !isLowest ||
            (TUNING[string] + fret) % 12 === bass
          ) {
            extend([...shape, fret]);
          }
        }
      }
    };
    extend([]);
  }
  return {
    easiest: best,
    byPosition: [...byPosition]
      .sort(([a], [b]) => a - b)
      .map(([position, {shape}]) => [position, shape]),
  };
}

export interface Barre {
  fret: number;
  /** The first and last string, where 0 is the low E. */
  from: number;
  to: number;
}

/** The strings that one finger has to hold down together, if any. */
export function barreOf(shape: Shape): Barre | null {
  if (shape.filter(fret => fret > 0).length <= FINGERS) {
    return null;
  }
  const fret = Math.min(...shape.filter(f => f > 0));
  const from = shape.indexOf(fret);
  const to = shape.lastIndexOf(fret);
  if (from < to) {
    // It must not cover an open string.
    return shape.slice(from, to + 1).includes(0) ? null : {fret, from, to};
  }
  // Or the last finger lies flat on the highest strings.
  const top = shape[STRINGS - 1];
  let start = STRINGS - 1;
  while (start > 0 && shape[start - 1] === top) {
    start--;
  }
  return top > 0 && start < STRINGS - 1
    ? {fret: top, from: start, to: STRINGS - 1}
    : null;
}

export function fingers(shape: Shape): number {
  const barre = barreOf(shape);
  return shape.filter(
    (fret, s) =>
      fret > 0 &&
      !(barre && fret === barre.fret && s > barre.from && s <= barre.to),
  ).length;
}
