/** A chord as semitones: C is 0, B is 11. */
export interface Chord {
  /** The name as it is shown, such as "F#m7b5" or "G/B". */
  name: string;
  root: number;
  quality: Quality;
  /** The lowest note, if it is not the root. */
  bass: number | null;
}

interface QualityInfo {
  /** Semitones above the root. */
  notes: number[];
  /** Notes that players commonly leave out. */
  optional?: number[];
  /** Other ways to write it, after `simplify`. */
  aliases?: string[];
}

const define = <K extends string>(qualities: Record<K, QualityInfo>) =>
  qualities;

// The key is how Maestro writes the quality.
export const QUALITIES = define({
  '': {notes: [0, 4, 7], aliases: ['maj']},
  m: {notes: [0, 3, 7]},
  '5': {notes: [0, 7]},
  '6': {notes: [0, 4, 7, 9], optional: [7], aliases: ['maj6']},
  m6: {notes: [0, 3, 7, 9], optional: [7]},
  '6/9': {notes: [0, 2, 4, 7, 9], optional: [7], aliases: ['69']},
  '7': {notes: [0, 4, 7, 10], optional: [7], aliases: ['dom7']},
  m7: {notes: [0, 3, 7, 10], optional: [7]},
  maj7: {notes: [0, 4, 7, 11], optional: [7], aliases: ['7maj']},
  'm(maj7)': {notes: [0, 3, 7, 11], optional: [7], aliases: ['mmaj7']},
  '9': {notes: [0, 2, 4, 7, 10], optional: [7]},
  m9: {notes: [0, 2, 3, 7, 10], optional: [7]},
  maj9: {notes: [0, 2, 4, 7, 11], optional: [7]},
  '11': {notes: [0, 2, 4, 5, 7, 10], optional: [2, 4, 7]},
  m11: {notes: [0, 2, 3, 5, 7, 10], optional: [2, 7]},
  '13': {notes: [0, 2, 4, 5, 7, 9, 10], optional: [2, 5, 7]},
  add9: {notes: [0, 2, 4, 7], optional: [7], aliases: ['add2']},
  'm(add9)': {notes: [0, 2, 3, 7], optional: [7], aliases: ['madd9', 'madd2']},
  sus2: {notes: [0, 2, 7]},
  sus4: {notes: [0, 5, 7], aliases: ['sus', '4']},
  '7sus4': {notes: [0, 5, 7, 10], optional: [7], aliases: ['7sus']},
  '9sus4': {notes: [0, 2, 5, 7, 10], optional: [7], aliases: ['9sus']},
  dim: {notes: [0, 3, 6], aliases: ['mb5']},
  dim7: {notes: [0, 3, 6, 9]},
  m7b5: {notes: [0, 3, 6, 10], aliases: ['ø', 'ø7']},
  aug: {notes: [0, 4, 8], aliases: ['#5', '+']},
  '7#5': {notes: [0, 4, 8, 10], aliases: ['aug7', '7aug', '+7', '7+']},
  '7b5': {notes: [0, 4, 6, 10]},
  '7b9': {notes: [0, 1, 4, 7, 10], optional: [7]},
  '7#9': {notes: [0, 3, 4, 7, 10], optional: [7]},
});
export type Quality = keyof typeof QUALITIES;

const byName = new Map<string, Quality>();
for (const [quality, info] of Object.entries<QualityInfo>(QUALITIES)) {
  for (const name of [quality, ...(info.aliases ?? [])]) {
    byName.set(name.replace(/[()]/g, ''), quality as Quality);
  }
}

const NATURALS: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Reads a chord name, or returns null if it is not one that Maestro knows. */
export function parseChord(text: string): Chord | null {
  const clean = text
    .replace(/\s/g, '')
    .replace(/[♭]/g, 'b')
    .replace(/[♯＃]/g, '#');
  const match = /^([A-G])([#b]?)(.*)$/.exec(clean);
  if (!match) {
    return null;
  }
  const [, letter, accidental, rest] = match;
  const slash = /^(.*)\/([A-G])([#b]?)$/.exec(rest);
  const quality = byName.get(simplify(slash ? slash[1] : rest));
  if (quality === undefined) {
    return null;
  }
  const root = note(letter, accidental);
  const bass = slash ? note(slash[2], slash[3]) : root;
  return {
    name:
      letter + accidental + quality + (slash ? `/${slash[2]}${slash[3]}` : ''),
    root,
    quality,
    bass: bass === root ? null : bass,
  };
}

const note = (letter: string, accidental: string) =>
  (NATURALS[letter] + (accidental === '#' ? 1 : accidental === 'b' ? 11 : 0)) %
  12;

/** Writes the many styles of chord names in one way. */
function simplify(quality: string): string {
  return (
    quality
      .replace(/[(),]/g, '')
      .replace(/[Δ△∆]7?/g, 'maj7')
      // A capital M is major. Everything else is the same in any case.
      .replace(/^(m|min|mi|-)?M(?![a-zA-Z])/, '$1maj')
      .replace(/^([Mm]inor|[Mm]in|MIN|mi|-)/, 'm')
      .toLowerCase()
      .replace(/[°º]/g, 'dim')
      .replace(/(major|maj|ma(?![jd]))/, 'maj')
      .replace(/^6\/9$/, '69')
  );
}

export interface Reading {
  chord: Chord | null;
  /** True if the name had to be guessed. */
  unsure: boolean;
  /** True if it is what the user gave for the same reading before. */
  learned?: boolean;
}

// What the user corrected readings to, by the reading. Loaded by misreads.ts.
const learned = new Map<string, string>();

/** A reading as the corrections remember it. */
export const misreadKey = (raw: string) =>
  raw.replace(/\s/g, '').replace(/[.,;:'"`*_]+$/, '');

/** Puts corrections that were saved in place of the ones in memory. */
export function setLearned(entries: Iterable<[string, string]>) {
  learned.clear();
  for (const [key, name] of entries) {
    learned.set(key, name);
  }
}

/** Remembers which chord a reading is, for the next time. */
export const addLearned = (raw: string, name: string) =>
  learned.set(misreadKey(raw), name);

/** The chord that the user gave for this reading before, if any. */
export const learnedName = (raw: string) =>
  learned.get(misreadKey(raw)) ?? null;

/**
 * Whether the chord that the user gives for a reading can be remembered. Not for a chord name
 * that was read as it is, and not for what looks like a word, which can be lyrics.
 */
export function canLearn(raw: string): boolean {
  const key = misreadKey(raw);
  return (
    key !== '' &&
    key.length <= 8 &&
    !/^[A-Za-zÀ-ÿ'’-]{3,}$/.test(key) &&
    parseChord(key.replace(/^([A-G][#b♯♭]?)M(?=$|\/)/, '$1m')) === null
  );
}

// What handwriting recognition tends to make of a first letter.
const LOOKALIKES: [RegExp, string][] = [
  [/^(13|8|ß|β)/, 'B'],
  [/^[(<¢]/, 'C'],
  [/^[0O]/i, 'D'],
  [/^[€£Σ]/, 'E'],
  [/^[69]/, 'G'],
  [/^4/, 'A'],
];

/** Reads a chord name that came from handwriting recognition. */
export function readHandwritten(raw: string): Reading {
  const text = raw.replace(/\s/g, '').replace(/[.,;:'"`*_]+$/, '');
  // Without a number, a capital M is almost always an m: major chords have no letter.
  const plain = text.replace(/^([A-G][#b♯♭]?)M(?=$|\/)/, '$1m');
  const exact = parseChord(plain);
  if (exact) {
    // AM7 and Am7 look the same in handwriting, but are different chords.
    return {chord: exact, unsure: /^[A-G][#b♯♭]?M/.test(plain)};
  }
  const name = learned.get(text);
  const known = name ? parseChord(name) : null;
  if (known) {
    return {chord: known, unsure: true, learned: true};
  }
  const guesses = [plain];
  for (const [pattern, letter] of LOOKALIKES) {
    if (pattern.test(plain)) {
      guesses.push(plain.replace(pattern, letter));
    }
  }
  guesses.push(plain.charAt(0).toUpperCase() + plain.slice(1));
  for (const guess of guesses) {
    for (const variant of [
      guess,
      guess.replace(/^([A-G])(H|井|\+\+|tt|ft)/, '$1#'),
      guess.replace(/[|\\lI1]([A-G][#b]?)$/, '/$1'),
    ]) {
      const chord = parseChord(variant);
      if (chord) {
        return {chord, unsure: true};
      }
    }
  }
  return {chord: null, unsure: true};
}
