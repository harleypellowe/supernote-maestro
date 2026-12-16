/* eslint-disable no-bitwise */
import {QUALITIES, type Chord, type Quality} from './chord';
import {isSameTuning, STANDARD, type Tuning} from './tuning';

/** The fret for each string, from left to right in a diagram. -1 is not played. */
export type Shape = number[];

const STRINGS = STANDARD.length;
export const MUTED = -1;
const LAST_FRET = 14;
// In a row of frets, a hand reaches this many.
const REACH = 4;
const FINGERS = 4;

// How these are usually played in standard tuning. Other shapes come from MOVABLE, which includes open E and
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

/** How to play a chord on a guitar, or null if there is no playable shape. */
export const shapeOf = (chord: Chord, tuning: Tuning): Shape | null =>
  usualShape(...simplest(chord, tuning));

function usualShape(chord: Chord, tuning: Tuning): Shape | null {
  if (!isSameTuning(tuning, STANDARD)) {
    // The shapes below would miss what the tuning is for, such as a low open D.
    return search(chord, tuning).easiest;
  }
  const open = OPEN[chordKey(chord)];
  return open
    ? parseShape(open)
    : lowest(movable(chord, MOVABLE)) ?? search(chord, tuning).easiest;
}

/** Ways to play a chord on a guitar: first the usual one, and then from the nut up the neck. */
export function shapesOf(anyChord: Chord, anyTuning: Tuning): Shape[] {
  const [chord, tuning] = simplest(anyChord, anyTuning);
  const usual = usualShape(chord, tuning);
  if (!usual) {
    return [];
  }
  const open = [OPEN[chordKey(chord)], MORE_OPEN[chordKey(chord)]];
  const known = [
    ...open.filter(Boolean).map(parseShape),
    ...movable(chord, MOVABLE),
    ...movable(chord, MORE_MOVABLE),
  ];
  const choices = [
    usual,
    ...(isSameTuning(tuning, STANDARD)
      ? known
      : known.filter(shape => avoidsChanges(shape, tuning))),
  ].filter(
    (shape, i, all) =>
      all.findIndex(other => isSame(shape, other)) === i &&
      // Fewer strings only help if they save a barre.
      !all.some(other => !barreOf(other) && isPartOf(shape, other)),
  );
  if (choices.length < ENOUGH_CHOICES) {
    // Only in places on the neck that have no shape yet, so that the choices differ.
    const taken = new Set(choices.map(positionOf));
    for (const [position, shape] of search(chord, tuning).byPosition) {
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

/**
 * If all strings are tuned up or down by the same amount, the shapes are those of another
 * chord in standard tuning: a G on a guitar that is a half step down is played like a G#.
 */
function simplest(chord: Chord, tuning: Tuning): [Chord, Tuning] {
  const change = tuning[0] - STANDARD[0];
  if (!tuning.every((note, s) => note - STANDARD[s] === change)) {
    return [chord, tuning];
  }
  const move = (note: number) => (note - change + 12) % 12;
  return [
    {
      ...chord,
      root: move(chord.root),
      bass: chord.bass === null ? null : move(chord.bass),
    },
    STANDARD,
  ];
}

/** Whether a shape for standard tuning only uses strings that are tuned that way. */
const avoidsChanges = (shape: Shape, tuning: Tuning) =>
  shape.every((fret, s) => fret === MUTED || tuning[s] === STANDARD[s]);

export const isSame = (a: Shape, b: Shape) => a.every((f, s) => f === b[s]);

/** Whether `a` is `b` with fewer strings. */
const isPartOf = (a: Shape, b: Shape) =>
  !isSame(a, b) && a.every((fret, s) => fret === MUTED || fret === b[s]);

/** The lowest fret that is pressed, or 0 if all strings are open. */
export const positionOf = (shape: Shape) => {
  const pressed = shape.filter(fret => fret > 0);
  return pressed.length ? Math.min(...pressed) : 0;
};

/** The same for all ways to write a chord, such as Db and C#. */
export const chordKey = ({root, quality, bass}: Chord) =>
  SHARPS[root] + quality + (bass === null ? '' : `/${SHARPS[bass]}`);

export const parseShape = (text: string): Shape =>
  Array.from(text, c => (c === 'x' ? MUTED : Number(c)));

function movable({root, quality, bass}: Chord, forms: typeof MOVABLE): Shape[] {
  if (bass !== null) {
    return [];
  }
  return (forms[quality] ?? []).flatMap(form => {
    const string = form.findIndex(fret => fret !== null);
    let fret = (root - (STANDARD[string] % 12) + 12) % 12;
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
function search(chord: Chord, tuning: Tuning): Found {
  const {notes, optional = []} = QUALITIES[chord.quality] as {
    notes: number[];
    optional?: number[];
  };
  const bass = chord.bass ?? chord.root;
  // Sets of notes as bits, because this runs many thousand times.
  const bitsOf = (semitones: number[]) =>
    semitones.reduce(
      (bits, n) => bits | (1 << (chord.root + n) % 12),
      1 << bass,
    );
  const needed = bitsOf(notes.filter(n => !optional.includes(n)));
  const allowed = bitsOf(notes);

  // In standard tuning, the search is only for rare chords, which often need few strings.
  // In others, it finds all chords, and the common ones sound best with many.
  const isStandard = isSameTuning(tuning, STANDARD);
  let best: Shape | null = null;
  let bestCost = Infinity;
  const byPosition = new Map<number, {shape: Shape; cost: number}>();
  const consider = (shape: Shape) => {
    const played = shape.filter(fret => fret !== MUTED).length;
    const used = fingers(shape);
    if (played < 3 || used > FINGERS) {
      return;
    }
    const first = shape.findIndex(fret => fret !== MUTED);
    const gaps = shape.slice(first).filter(fret => fret === MUTED).length;
    const highest = Math.max(0, ...shape);
    const cost =
      highest * 2 +
      used * 2 +
      gaps * 3 +
      (STRINGS - played) * (isStandard ? 1 : 4) +
      // It is easier to let the barre cover all strings.
      (!isStandard && shape.includes(0) && barreOf(shape) ? 1 : 0);
    if (cost < bestCost) {
      best = [...shape];
      bestCost = cost;
    }
    const position = positionOf(shape);
    if (
      played > 3 &&
      gaps < 2 &&
      // Open strings sound odd next to notes far up the neck.
      (!shape.includes(0) || highest <= LAST_WITH_OPEN) &&
      cost < (byPosition.get(position)?.cost ?? Infinity)
    ) {
      byPosition.set(position, {shape: [...shape], cost});
    }
  };
  for (let low = 1; low + REACH - 1 <= LAST_FRET; low++) {
    const high = low + REACH - 1;
    const choices = tuning.map(open =>
      [0, ...Array.from({length: REACH}, (_, i) => low + i)]
        .map(fret => ({fret, note: (open + fret) % 12}))
        .filter(({note}) => allowed & (1 << note)),
    );
    const shape: Shape = [];
    const extend = (found: number, hasHigh: boolean) => {
      const string = shape.length;
      if (string === STRINGS) {
        // Without the highest fret, the round before found the same shape.
        if ((found & needed) === needed && (hasHigh || low === 1)) {
          consider(shape);
        }
        return;
      }
      shape.push(MUTED);
      extend(found, hasHigh);
      for (const {fret, note} of choices[string]) {
        // The lowest string that is played has to be the bass.
        if (found || note === bass) {
          shape[string] = fret;
          extend(found | (1 << note), hasHigh || fret === high);
        }
      }
      shape.pop();
    };
    extend(0, false);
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
  /** The first and last string, where 0 is the one on the left. */
  from: number;
  to: number;
}

/** The strings that one finger has to hold down together, if any. */
export function barreOf(shape: Shape): Barre | null {
  if (shape.length < STRINGS) {
    return barreOnFour(shape);
  }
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

/** With four strings, there are enough fingers for all, but a barre is easier. */
function barreOnFour(shape: Shape): Barre | null {
  // This leaves out the short string of a banjo, which is never pressed.
  const pressed = shape.filter(fret => fret > 0);
  const fret = Math.min(...pressed);
  const from = shape.indexOf(fret);
  const to = shape.lastIndexOf(fret);
  const count = pressed.filter(f => f === fret).length;
  // Two strings with another one between them get a finger each.
  return pressed.length === 4 && count > 1 && (count > 2 || to - from === 1)
    ? {fret, from, to}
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
