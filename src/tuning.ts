/** The open strings as MIDI notes, from the low E to the high E. */
export type Tuning = number[];

export const STANDARD: Tuning = [40, 45, 50, 55, 59, 64];

export const PRESETS: {name: string; tuning: Tuning}[] = [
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

/** How far a string can be from standard tuning, in semitones. */
export const MAX_CHANGE = 7;

const NOTES = 'C C# D Eb E F F# G Ab A Bb B'.split(' ');

export const isSameTuning = (a: Tuning, b: Tuning) =>
  a.every((note, s) => note === b[s]);

export const isValidTuning = (tuning: Tuning) =>
  tuning.length === STANDARD.length &&
  tuning.every(
    (note, s) =>
      Number.isInteger(note) && Math.abs(note - STANDARD[s]) <= MAX_CHANGE,
  );

export const noteName = (note: number) => NOTES[note % 12];

/** The name that players use, or else the notes, such as "D A D G B E". */
export const tuningName = (tuning: Tuning) =>
  PRESETS.find(preset => isSameTuning(preset.tuning, tuning))?.name ??
  tuning.map(noteName).join(' ');
