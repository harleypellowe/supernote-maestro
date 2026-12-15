import type {Chord} from './chord';
import type {Key} from './key';
import {saveSetting, type Settings} from './settings';
import {chordKey, shapeOf, shapesOf, type Shape} from './shapes';
import {transposeChords} from './transpose';
import {isSameTuning, isValidTuning, STANDARD, type Tuning} from './tuning';

const TUNING = 'tuning';
const KEY = 'key';
const CAPO = 'capo';
const FORM = 'form';

/** The highest fret for a capo. Further up, a guitar sounds thin and has little room. */
export const MAX_CAPO = 7;

/** The tuning of the guitar in this note. */
export function tuningOf(settings: Settings): Tuning {
  const tuning = settings.get(TUNING)?.split(',').map(Number);
  return tuning && isValidTuning(tuning) ? tuning : STANDARD;
}

/** The settings with another tuning, which are not saved yet. */
export const withTuning = (settings: Settings, tuning: Tuning): Settings =>
  withSetting(settings, TUNING, tuningValue(tuning));

export const saveTuning = (notePath: string, tuning: Tuning): Promise<void> =>
  saveSetting(notePath, TUNING, tuningValue(tuning));

const tuningValue = (tuning: Tuning) =>
  isSameTuning(tuning, STANDARD) ? null : tuning.join();

/** The key that the user chose for this note, if any. It is for the chords as written. */
export function chosenKey(settings: Settings): Key | null {
  const match = /^(\d|1[01])(m?)$/.exec(settings.get(KEY) ?? '');
  return match && {tonic: Number(match[1]), minor: match[2] === 'm'};
}

/** The settings with another key, or without one, which are not saved yet. */
export const withKey = (settings: Settings, key: Key | null): Settings =>
  withSetting(settings, KEY, keyValue(key));

export const saveKey = (notePath: string, key: Key | null): Promise<void> =>
  saveSetting(notePath, KEY, keyValue(key));

const keyValue = (key: Key | null) =>
  key && `${key.tonic}${key.minor ? 'm' : ''}`;

/** The fret of the capo in this note, or 0 without one. */
export function capoOf(settings: Settings): number {
  const value = settings.get(CAPO) ?? '';
  return /^\d$/.test(value) && Number(value) <= MAX_CAPO ? Number(value) : 0;
}

/** The settings with another capo, which are not saved yet. */
export const withCapo = (settings: Settings, fret: number): Settings =>
  withSetting(settings, CAPO, capoValue(fret));

export const saveCapo = (notePath: string, fret: number): Promise<void> =>
  saveSetting(notePath, CAPO, capoValue(fret));

const capoValue = (fret: number) => (fret === 0 ? null : String(fret));

/** The id of the form for the lyrics in this note, if any. */
export const formIdOf = (settings: Settings): string | null =>
  settings.get(FORM) ?? null;

export const saveFormId = (notePath: string, id: string | null) =>
  saveSetting(notePath, FORM, id);

/** The chords whose shapes the hand plays behind the capo, so that these ones sound. */
export const playedChords = (
  chords: (Chord | null)[],
  settings: Settings,
): (Chord | null)[] => transposeChords(chords, -capoOf(settings));

const playedChord = (chord: Chord, settings: Settings): Chord =>
  playedChords([chord], settings)[0]!;

// Each tuning has its own shapes. They are saved for the chord that is played, so that a
// shape for G also counts for the Bb that sounds with a capo on fret 3. Those for standard
// tuning have the name from before there were others.
function nameOf(chord: Chord, settings: Settings): string {
  const tuning = tuningValue(tuningOf(settings));
  return `shape:${chordKey(playedChord(chord, settings))}${
    tuning === null ? '' : `@${tuning}`
  }`;
}

/** The shape that the user prefers for this chord in this note and tuning, if any. */
export function defaultShape(chord: Chord, settings: Settings): Shape | null {
  const frets = settings.get(nameOf(chord, settings))?.split(',').map(Number);
  const isValid =
    frets?.length === 6 &&
    frets.every(fret => Number.isInteger(fret) && fret >= -1 && fret <= 24);
  return isValid ? frets : null;
}

/** The shape to start with: the user's, or else the usual one. */
export const startShape = (chord: Chord, settings: Settings): Shape | null =>
  defaultShape(chord, settings) ??
  shapeOf(playedChord(chord, settings), tuningOf(settings));

/** All shapes to choose from. */
export const shapeChoices = (chord: Chord, settings: Settings): Shape[] =>
  shapesOf(playedChord(chord, settings), tuningOf(settings));

/** Saves the preferred shape, or removes it. Returns the changed settings. */
export async function saveDefaultShape(
  notePath: string,
  chord: Chord,
  shape: Shape | null,
  settings: Settings,
): Promise<Settings> {
  const name = nameOf(chord, settings);
  const value = shape && shape.join();
  await saveSetting(notePath, name, value);
  return withSetting(settings, name, value);
}

function withSetting(
  settings: Settings,
  name: string,
  value: string | null,
): Settings {
  const changed = new Map(settings);
  if (value === null) {
    changed.delete(name);
  } else {
    changed.set(name, value);
  }
  return changed;
}
