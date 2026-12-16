/**
 * The open strings as MIDI notes, from left to right in a diagram. That is from low to high, except
 * for the first string of a ukulele or a banjo.
 */
export type Tuning = number[];

export interface Preset {
  name: string;
  tuning: Tuning;
}

export interface Instrument {
  /** For the settings, so it must not change. */
  id: string;
  name: string;
  /** Common tunings. The first one is the usual one. */
  presets: Preset[];
  /** True if the first string is short and only played open, as on a banjo. */
  drone?: boolean;
  /** How far a string can be from the usual tuning, in semitones, if not `MAX_CHANGE`. */
  maxChange?: number;
}

/** The usual tuning of a guitar, from the low E to the high E. */
export const STANDARD: Tuning = [40, 45, 50, 55, 59, 64];

/** For the guitar. */
export const PRESETS: Preset[] = [
  {name: 'Standard', tuning: STANDARD},
  {name: 'Drop D', tuning: [38, 45, 50, 55, 59, 64]},
  {name: 'Double drop D', tuning: [38, 45, 50, 55, 59, 62]},
  {name: 'DADGAD', tuning: [38, 45, 50, 55, 57, 62]},
  {name: 'Open D', tuning: [38, 45, 50, 54, 57, 62]},
  {name: 'Open E', tuning: [40, 47, 52, 56, 59, 64]},
  {name: 'Open G', tuning: [38, 43, 50, 55, 59, 62]},
  {name: 'Open A', tuning: [40, 45, 52, 57, 61, 64]},
  {name: 'Open C', tuning: [36, 43, 48, 55, 60, 64]},
  {name: 'Half step down', tuning: STANDARD.map(note => note - 1)},
  {name: 'Whole step down', tuning: STANDARD.map(note => note - 2)},
];

export const GUITAR: Instrument = {
  id: 'guitar',
  name: 'Guitar',
  presets: PRESETS,
};

export const INSTRUMENTS: Instrument[] = [
  GUITAR,
  {
    id: 'ukulele',
    name: 'Ukulele',
    // The low G is an octave down.
    maxChange: 12,
    presets: [
      {name: 'Standard', tuning: [67, 60, 64, 69]},
      {name: 'Low G', tuning: [55, 60, 64, 69]},
      {name: 'D tuning', tuning: [69, 62, 66, 71]},
      {name: 'Half step down', tuning: [66, 59, 63, 68]},
    ],
  },
  {
    id: 'baritone',
    name: 'Baritone ukulele',
    presets: [
      {name: 'Standard', tuning: [50, 55, 59, 64]},
      {name: 'C tuning', tuning: [55, 60, 64, 69]},
    ],
  },
  {
    id: 'banjo',
    name: 'Banjo (5 strings)',
    drone: true,
    presets: [
      {name: 'Open G', tuning: [67, 50, 55, 59, 62]},
      {name: 'C tuning', tuning: [67, 48, 55, 59, 62]},
      {name: 'Double C', tuning: [67, 48, 55, 60, 62]},
      {name: 'Sawmill', tuning: [67, 50, 55, 60, 62]},
      {name: 'Open D', tuning: [66, 50, 54, 57, 62]},
    ],
  },
  {
    id: 'tenor',
    name: 'Tenor banjo (4 strings)',
    presets: [
      {name: 'Standard', tuning: [48, 55, 62, 69]},
      {name: 'Irish', tuning: [43, 50, 57, 64]},
      {name: 'Chicago', tuning: [50, 55, 59, 64]},
    ],
  },
  {
    id: 'mandolin',
    name: 'Mandolin',
    presets: [
      {name: 'Standard', tuning: [55, 62, 69, 76]},
      {name: 'Cross A', tuning: [57, 64, 69, 76]},
      {name: 'GDAD', tuning: [55, 62, 69, 74]},
      {name: 'Open G', tuning: [55, 62, 67, 71]},
    ],
  },
];

export const usualTuning = ({presets}: Instrument): Tuning => presets[0].tuning;

/** How far a string can be from the usual tuning, in semitones. */
export const MAX_CHANGE = 7;

const NOTES = 'C C# D Eb E F F# G Ab A Bb B'.split(' ');

export const isSameTuning = (a: Tuning, b: Tuning) =>
  a.length === b.length && a.every((note, s) => note === b[s]);

export function isValidTuning(tuning: Tuning, instrument = GUITAR): boolean {
  const usual = usualTuning(instrument);
  const {maxChange = MAX_CHANGE} = instrument;
  return (
    tuning.length === usual.length &&
    tuning.every(
      (note, s) =>
        Number.isInteger(note) && Math.abs(note - usual[s]) <= maxChange,
    )
  );
}

export const noteName = (note: number) => NOTES[note % 12];

/** The name that players use, or else the notes, such as "D A D G B E". */
export const tuningName = (tuning: Tuning, instrument = GUITAR) =>
  instrument.presets.find(preset => isSameTuning(preset.tuning, tuning))
    ?.name ?? tuning.map(noteName).join(' ');
