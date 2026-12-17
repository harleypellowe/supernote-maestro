import type {Chord} from './chord';

export interface Key {
  /** In semitones: C is 0, B is 11. */
  tonic: number;
  minor: boolean;
}

type Family = 'major' | 'minor' | 'dim' | 'open';

/** The triad of a chord. "Open" chords have no third, so they fit major and minor. */
export function familyOf({quality}: Chord): Family {
  if (quality.startsWith('dim') || quality === 'm7b5') {
    return 'dim';
  }
  if (quality.startsWith('m') && !quality.startsWith('maj')) {
    return 'minor';
  }
  return quality === '5' || quality.includes('sus') ? 'open' : 'major';
}

/** True for chords such as G7, which want to move on. */
export const isDominant = ({quality}: Chord) =>
  /^(7|9|11|13)(?!sus)/.test(quality);

// How well a chord fits a key, by its distance from the tonic in semitones. Chords of the
// key get about 1, and those that songs often borrow get something in between.
const FIT = {
  major: {
    major: [1, 0.1, 0.4, 0.3, 0.4, 1, 0, 1, 0.3, 0.35, 0.6, 0.1],
    minor: [0.2, 0, 1, 0, 0.9, 0.5, 0.1, 0.4, 0, 1, 0, 0.1],
    dim: [0.1, 0.2, 0.3, 0.2, 0.1, 0.1, 0.3, 0.1, 0.2, 0.1, 0.1, 0.9],
  },
  minor: {
    major: [0.2, 0.4, 0.2, 1, 0, 0.6, 0.1, 1, 1, 0.1, 1, 0.1],
    minor: [1, 0, 0.4, 0.1, 0, 1, 0, 0.9, 0, 0.1, 0.2, 0],
    dim: [0.1, 0.1, 0.9, 0.1, 0.2, 0.1, 0.3, 0.1, 0.1, 0.2, 0.1, 0.8],
  },
};

function fit(chord: Chord, key: Key): number {
  const steps = stepsFrom(key, chord);
  const table = FIT[key.minor ? 'minor' : 'major'];
  const family = familyOf(chord);
  if (family === 'open') {
    return Math.max(table.major[steps], table.minor[steps]);
  }
  const value = table[family][steps];
  if (isDominant(chord)) {
    // It leads to the tonic from the fifth. Elsewhere it is bluesy, or leads to another chord.
    return steps === 7 ? value + 0.2 : value * 0.85;
  }
  // The major seventh of these chords is not in the key.
  const isOutside =
    chord.quality.startsWith('maj') &&
    (steps === 7 || (key.minor && steps === 10));
  return isOutside ? value * 0.6 : value;
}

/** Semitones from the tonic up to the root of the chord. */
export const stepsFrom = (key: Key, {root}: Chord) =>
  (root - key.tonic + 12) % 12;

const isHome = (chord: Chord, key: Key) => {
  const family = familyOf(chord);
  return (
    chord.root === key.tonic &&
    (family === 'open' || family === (key.minor ? 'minor' : 'major'))
  );
};

function score(chords: Chord[], key: Key): number {
  let sum = 0;
  for (const chord of chords) {
    sum += fit(chord, key) + (isHome(chord, key) ? 0.15 : 0);
  }
  // Songs tend to start, and even more to end, on the tonic. Often they get there from the
  // major chord on the fifth.
  const starts = isHome(chords[0], key) ? 0.1 : 0;
  const ends = isHome(chords[chords.length - 1], key) ? 0.15 : 0;
  const resolves = chords.some(
    (chord, i) =>
      i > 0 &&
      isHome(chord, key) &&
      stepsFrom(key, chords[i - 1]) === 7 &&
      familyOf(chords[i - 1]) === 'major',
  )
    ? 0.1
    : 0;
  return sum / chords.length + starts + ends + resolves;
}

const ALL_KEYS: Key[] = [false, true].flatMap(minor =>
  Array.from({length: 12}, (_, tonic) => ({tonic, minor})),
);
const MAX_GUESSES = 3;
// How much worse than the best guess another one can be.
const MARGIN = 0.25;

/** The keys that the chords, in the order of the song, may be in. The likeliest is first. */
export function guessKeys(chords: Chord[]): Key[] {
  if (chords.length === 0) {
    return [];
  }
  const scored = ALL_KEYS.map(key => ({key, score: score(chords, key)})).sort(
    (a, b) => b.score - a.score,
  );
  return scored
    .filter(guess => guess.score >= scored[0].score - MARGIN)
    .slice(0, MAX_GUESSES)
    .map(guess => guess.key);
}

/** True if there is too little to go by, so that even the best guess is a rough one. */
export const isRoughGuess = (chords: Chord[]) =>
  new Set(chords.map(chord => `${chord.root} ${familyOf(chord)}`)).size < 3;

export const isSameKey = (a: Key, b: Key) =>
  a.tonic === b.tonic && a.minor === b.minor;

export const moveKey = ({tonic, minor}: Key, semitones: number): Key => ({
  tonic: (((tonic + semitones) % 12) + 12) % 12,
  minor,
});

const MAJOR_TONICS = 'C Db D Eb E F Gb G Ab A Bb B'.split(' ');
const MINOR_TONICS = 'C C# D Eb E F F# G G# A Bb B'.split(' ');
// The keys that are also common with sharps.
const MAJOR_SHARPS: Record<string, string> = {Db: 'C#', Gb: 'F#'};
const MINOR_SHARPS: Record<string, string> = {Eb: 'D#', Bb: 'A#'};

/** The tonic, such as "F#". If both are common, it is written like the chords. */
export function tonicName({tonic, minor}: Key, chords: Chord[]): string {
  const name = (minor ? MINOR_TONICS : MAJOR_TONICS)[tonic];
  const uses = (accidental: string) =>
    chords.some(chord => chord.name[1] === accidental);
  const sharp = (minor ? MINOR_SHARPS : MAJOR_SHARPS)[name];
  return sharp && uses('#') && !uses('b') ? sharp : name;
}

export const keyName = (key: Key, chords: Chord[]) =>
  `${tonicName(key, chords)} ${key.minor ? 'minor' : 'major'}`;

/** The sharps or flats at the start of a staff in this key, such as "2 sharps". */
export function signatureOf(key: Key, chords: Chord[]): string {
  const major = key.minor ? key.tonic + 3 : key.tonic;
  // Every fifth up from C major adds a sharp.
  const sharps = (major * 7) % 12;
  if (sharps === 0) {
    return 'no sharps or flats';
  }
  const isSharp = sharps < 6 || tonicName(key, chords).includes('#');
  const count = isSharp ? sharps : 12 - sharps;
  return `${count} ${isSharp ? 'sharp' : 'flat'}${count === 1 ? '' : 's'}`;
}

const DEGREES = {
  major: 'I bII II bIII III IV #IV V bVI VI bVII VII'.split(' '),
  // Without a flat, these are the notes of the natural minor scale.
  minor: 'I bII II III #III IV #IV V VI #VI VII #VII'.split(' '),
};

/** The role of a chord in a key, such as "V7" or "ii". It leaves out the bass note. */
export function numeral(chord: Chord, key: Key): string {
  const degree = DEGREES[key.minor ? 'minor' : 'major'][stepsFrom(key, chord)];
  const family = familyOf(chord);
  const isSmall = family === 'minor' || family === 'dim';
  // Not toLowerCase() for the whole text, because of the flat sign.
  const roman = isSmall
    ? degree.replace(/[IV]+/, r => r.toLowerCase())
    : degree;
  return roman + suffixOf(chord, family);
}

function suffixOf({quality}: Chord, family: Family): string {
  if (quality === 'm7b5') {
    return 'ø7';
  }
  if (family === 'dim') {
    return quality.replace('dim', '°');
  }
  if (family === 'minor') {
    return quality.slice(1);
  }
  return quality === 'aug' ? '+' : quality;
}
