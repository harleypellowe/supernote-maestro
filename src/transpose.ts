import {parseChord, type Chord} from './chord';

// Each note is a fifth above the one before. The sharps follow after B, and the flats come
// before F.
const FIFTHS = 'FCGDAEB';
const G_FLAT = -6;
const A_SHARP = 10;

/** Where a note is in the row of fifths. C is 0, G is 1, F is -1, F# is 6, Bb is -2. */
export const positionOf = (note: string) =>
  FIFTHS.indexOf(note[0]) -
  1 +
  (note[1] === '#' ? 7 : note[1] === 'b' ? -7 : 0);

/** Writes rare notes in the usual way, such as E# as F and Cb as B. */
export function noteAt(position: number): string {
  let p = position;
  while (p > A_SHARP) {
    p -= 12;
  }
  while (p < G_FLAT) {
    p += 12;
  }
  return FIFTHS[(p + 8) % 7] + (p > 5 ? '#' : p < -1 ? 'b' : '');
}

const NAME = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/;

/** How many sharps (or, if negative, flats) the key has that this chord suggests. */
function signatureOf({name, quality}: Chord): number {
  const position = positionOf(NAME.exec(name)![1]);
  if (quality.startsWith('dim') || quality === 'm7b5') {
    return position - 5;
  }
  return quality.startsWith('m') && !quality.startsWith('maj')
    ? position - 3
    : position;
}

/**
 * Moves all chords by the same interval. Whether they get sharps or flats depends on all
 * of them together, so that a song does not mix both without a reason.
 */
export function transposeChords(
  chords: (Chord | null)[],
  semitones: number,
): (Chord | null)[] {
  if (semitones === 0) {
    return chords;
  }
  const signatures = chords.flatMap(chord => (chord ? signatureOf(chord) : []));
  const cost = (shift: number) =>
    signatures.reduce((sum, s) => sum + Math.abs(s + shift), 0);
  // A semitone is seven fifths up, or five down.
  const up = (((semitones * 7) % 12) + 12) % 12;
  const shift = cost(up) <= cost(up - 12) ? up : up - 12;
  const move = (note: string) => noteAt(positionOf(note) + shift);
  return chords.map(chord => {
    if (!chord) {
      return null;
    }
    const [, root, quality, bass] = NAME.exec(chord.name)!;
    return parseChord(move(root) + quality + (bass ? `/${move(bass)}` : ''));
  });
}
