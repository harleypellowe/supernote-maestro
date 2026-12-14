import type {Chord} from './chord';
import {MAX_CAPO, playedChords, startShape, withCapo} from './defaults';
import type {Settings} from './settings';
import {barreOf, chordKey, fingers, type Shape} from './shapes';

export interface CapoOption {
  /** 0 is without a capo. */
  fret: number;
  /** Each chord once: its name, and the name and shape to play for it. */
  chords: {name: string; played: string; shape: Shape | null}[];
  /** How many of them need a barre. */
  barres: number;
  /** How many of them have no shape. */
  missing: number;
  /** The average for all chords of the song. Easy open chords are at about 1.5. */
  difficulty: number;
}

const BARRE = 3;
const FINGER = 0.5;
const STRETCH = 1;
const HIGH = 1;
const NO_SHAPE = 8;
// Songs sound fuller without a capo, or with a low one.
const EACH_FRET = 0.1;
// How much easier the chords have to get, so that a capo is worth it.
const WORTH_IT = 0.4;
const MAX_SUGGESTIONS = 3;

/** How hard a shape is for the hand. */
export function difficultyOf(shape: Shape | null): number {
  if (!shape) {
    return NO_SHAPE;
  }
  const pressed = shape.filter(fret => fret > 0);
  if (pressed.length === 0) {
    return 0;
  }
  const lowest = Math.min(...pressed);
  return (
    fingers(shape) * FINGER +
    (barreOf(shape) ? BARRE : 0) +
    (Math.max(...pressed) - lowest > 2 ? STRETCH : 0) +
    (lowest > 4 ? HIGH : 0)
  );
}

/** What the chords of the song are like to play with a capo on this fret. */
export function capoOption(
  song: Chord[],
  fret: number,
  settings: Settings,
): CapoOption {
  const changed = withCapo(settings, fret);
  const played = playedChords(song, changed);
  // Finding a shape can be slow, so do it only once for each chord.
  const different = new Map<string, CapoOption['chords'][number]>();
  song.forEach((chord, i) => {
    const id = chordKey(chord);
    if (!different.has(id)) {
      different.set(id, {
        name: chord.name,
        played: played[i]!.name,
        shape: startShape(chord, changed),
      });
    }
  });
  const chords = [...different.values()];
  const total = song.reduce(
    (sum, chord) => sum + difficultyOf(different.get(chordKey(chord))!.shape),
    0,
  );
  return {
    fret,
    chords,
    barres: chords.filter(({shape}) => shape && barreOf(shape)).length,
    missing: chords.filter(({shape}) => !shape).length,
    difficulty: song.length ? total / song.length : 0,
  };
}

const rank = ({difficulty, fret}: CapoOption) => difficulty + fret * EACH_FRET;

/** The frets that make the song clearly easier than without a capo, with the best first. */
export function suggestCapos(song: Chord[], settings: Settings): CapoOption[] {
  const without = capoOption(song, 0, settings);
  return Array.from({length: MAX_CAPO}, (_, i) =>
    capoOption(song, i + 1, settings),
  )
    .filter(option => rank(option) <= rank(without) - WORTH_IT)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_SUGGESTIONS);
}
