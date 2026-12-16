import {QUALITIES, type Chord} from './chord';
import {
  chordKey,
  fingers,
  isSame,
  MUTED,
  parseShape,
  positionOf,
  type Shape,
} from './shapes';
import type {Tuning} from './tuning';

/*
 * Shapes for instruments with four strings to press, such as a ukulele or a mandolin. Unlike on a
 * guitar, players use all of the strings, and any note of the chord can be the lowest.
 */

const LAST_FRET = 12;
// Between the lowest and the highest finger, in frets.
const REACH = 4;
const EASY_REACH = 3;
const FINGERS = 4;
const LAST_WITH_OPEN = 5;
const MAX_CHOICES = 8;
// Costs of a shape, next to 2 for each finger and for each fret up the neck.
const MUTED_STRING = 12;
const STRETCH = 5;
const OTHER_BASS = 3;

interface Table {
  /** The open strings of the instrument that the shapes are for, where C is 0. */
  strings: number[];
  shapes: Record<string, string>;
}

// How common chords are usually played. They also fit other instruments with the same steps between
// the strings: a baritone ukulele has the shapes of a ukulele, and a tenor banjo those of a mandolin.
// The key is the name from `chordKey`.
const TABLES: Table[] = [
  {
    // Ukulele.
    strings: [7, 0, 4, 9],
    shapes: {
      C: '0003',
      'C#': '1114',
      D: '2220',
      'D#': '0331',
      E: '4442',
      F: '2010',
      'F#': '3121',
      G: '0232',
      'G#': '5343',
      A: '2100',
      'A#': '3211',
      B: '4322',
      Cm: '0333',
      'C#m': '1104',
      Dm: '2210',
      'D#m': '3321',
      Em: '0432',
      Fm: '1013',
      'F#m': '2120',
      Gm: '0231',
      'G#m': '4342',
      Am: '2000',
      'A#m': '3111',
      Bm: '4222',
      C7: '0001',
      'C#7': '1112',
      D7: '2223',
      'D#7': '3334',
      E7: '1202',
      F7: '2313',
      'F#7': '3424',
      G7: '0212',
      'G#7': '1323',
      A7: '0100',
      'A#7': '1211',
      B7: '2322',
      Cm7: '3333',
      Dm7: '2213',
      Em7: '0202',
      Fm7: '1313',
      'F#m7': '2424',
      Gm7: '0211',
      Am7: '0000',
      Bm7: '2222',
      Cmaj7: '0002',
      Dmaj7: '2224',
      Emaj7: '1302',
      Fmaj7: '2413',
      Gmaj7: '0222',
      Amaj7: '1100',
      Csus4: '0013',
      Dsus4: '0230',
      Gsus4: '0233',
      Asus4: '2200',
      Csus2: '0233',
      Dsus2: '2200',
      Gsus2: '0230',
    },
  },
  {
    // Mandolin.
    strings: [7, 2, 9, 4],
    shapes: {
      C: '0230',
      D: '2002',
      'D#': '0113',
      E: '1220',
      F: '5301',
      G: '0023',
      'G#': '1134',
      A: '2245',
      'A#': '3011',
      B: '4122',
      Cm: '0133',
      Dm: '2001',
      Em: '0220',
      'F#m': '2442',
      Gm: '0013',
      Am: '2230',
      Bm: '4022',
      C7: '3230',
      D7: '2032',
      E7: '1020',
      G7: '0021',
      A7: '2243',
      B7: '2122',
    },
  },
  {
    // Banjo, without the short string.
    strings: [2, 7, 11, 2],
    shapes: {
      C: '2012',
      D: '0234',
      E: '2102',
      F: '3213',
      G: '0000',
      A: '2222',
      Dm: '0233',
      Em: '2002',
      Am: '2212',
      C7: '2312',
      D7: '0214',
      G7: '0003',
      A7: '2225',
    },
  },
];

/** How to play a chord, or null if there is no playable shape. See `shapesOnFour`. */
export function shapeOnFour(
  chord: Chord,
  tuning: Tuning,
  drone: boolean,
): Shape | null {
  if (drone) {
    const shape = shapeOnFour(chord, tuning.slice(1), false);
    return shape && [droneFret(chord, tuning), ...shape];
  }
  return usualShape(chord, tuning) ?? search(chord, tuning)[0]?.shape ?? null;
}

/**
 * Ways to play a chord: first the usual one, and then from the nut up the neck. With a `drone`,
 * the first string is the short one of a banjo, which sounds open or not at all.
 */
export function shapesOnFour(
  chord: Chord,
  tuning: Tuning,
  drone: boolean,
): Shape[] {
  if (drone) {
    const fret = droneFret(chord, tuning);
    return shapesOnFour(chord, tuning.slice(1), false).map(shape => [
      fret,
      ...shape,
    ]);
  }
  const found = search(chord, tuning);
  const usual = usualShape(chord, tuning) ?? found[0]?.shape;
  if (!usual) {
    return [];
  }
  // The easiest for each position on the neck, with and without open strings, so that the choices
  // differ.
  const keyOf = (shape: Shape) => `${positionOf(shape)} ${shape.includes(0)}`;
  const byPosition = new Map([[keyOf(usual), usual]]);
  for (const {shape} of found) {
    const position = keyOf(shape);
    if (
      !byPosition.has(position) &&
      !shape.includes(MUTED) &&
      // Open strings sound odd next to notes far up the neck.
      (!shape.includes(0) || Math.max(...shape) <= LAST_WITH_OPEN)
    ) {
      byPosition.set(position, shape);
    }
  }
  const others = [...byPosition.values()]
    .filter(shape => !isSame(shape, usual))
    .sort((a, b) => positionOf(a) - positionOf(b));
  return [usual, ...others].slice(0, MAX_CHOICES);
}

const droneFret = (chord: Chord, tuning: Tuning) =>
  notesOf(chord).includes(tuning[0] % 12) ? 0 : MUTED;

const notesOf = ({root, quality, bass}: Chord): number[] => [
  ...QUALITIES[quality].notes.map(note => (root + note) % 12),
  ...(bass === null ? [] : [bass]),
];

/** From the tables, for any tuning with the same steps between the strings. */
function usualShape(chord: Chord, tuning: Tuning): Shape | null {
  for (const {strings, shapes} of TABLES) {
    const change = (tuning[0] - strings[0] + 12) % 12;
    if (tuning.every((note, s) => (note - strings[s] + 12) % 12 === change)) {
      const move = (note: number) => (note - change + 12) % 12;
      const {root, bass} = chord;
      const moved = {
        ...chord,
        root: move(root),
        bass: bass === null ? null : move(bass),
      };
      const text = shapes[chordKey(moved)];
      return text ? parseShape(text) : null;
    }
  }
  return null;
}

/** Every way to play the chord with one hand, with the easiest first. */
function search(chord: Chord, tuning: Tuning): {shape: Shape; cost: number}[] {
  const {notes, optional = []} = QUALITIES[chord.quality] as {
    notes: number[];
    optional?: number[];
  };
  const allowed = notesOf(chord);
  const needed = notes
    .filter(note => !optional.includes(note))
    .map(note => (chord.root + note) % 12);
  if (chord.bass !== null && !needed.includes(chord.bass)) {
    needed.push(chord.bass);
  }
  const choices = tuning.map(open => [
    MUTED,
    ...Array.from({length: LAST_FRET + 1}, (_, fret) => fret).filter(fret =>
      allowed.includes((open + fret) % 12),
    ),
  ]);
  const found: {shape: Shape; cost: number}[] = [];
  // Someone else often plays the root, so it is the one to leave out if not all notes can be played.
  const rootless: typeof found = [];
  const consider = (shape: Shape) => {
    const sounding = shape.flatMap((fret, s) =>
      fret === MUTED ? [] : [tuning[s] + fret],
    );
    const missing = needed.filter(
      note => !sounding.some(pitch => pitch % 12 === note),
    );
    const used = fingers(shape);
    if (used > FINGERS || missing.some(note => note !== chord.root)) {
      return;
    }
    const pressed = shape.filter(fret => fret > 0);
    const reach = Math.max(...pressed) - Math.min(...pressed);
    const lowest = Math.min(...sounding) % 12;
    const cost =
      Math.max(0, ...shape) * 2 +
      used * 2 +
      (reach > EASY_REACH ? STRETCH : 0) +
      (shape.length - sounding.length) * MUTED_STRING +
      (chord.bass !== null && lowest !== chord.bass ? OTHER_BASS : 0);
    (missing.length > 0 ? rootless : found).push({shape, cost});
  };
  const extend = (
    shape: Shape,
    isMuted: boolean,
    low: number,
    high: number,
  ) => {
    if (shape.length === tuning.length) {
      consider(shape);
      return;
    }
    for (const fret of choices[shape.length]) {
      const next = [...shape, fret];
      if (fret === MUTED) {
        if (!isMuted) {
          extend(next, true, low, high);
        }
      } else if (fret === 0) {
        extend(next, isMuted, low, high);
      } else if (Math.max(high, fret) - Math.min(low, fret) <= REACH) {
        extend(next, isMuted, Math.min(low, fret), Math.max(high, fret));
      }
    }
  };
  extend([], false, Infinity, 0);
  return (found.length > 0 ? found : rootless).sort((a, b) => a.cost - b.cost);
}
