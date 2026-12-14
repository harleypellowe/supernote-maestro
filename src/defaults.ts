import type {Chord} from './chord';
import {saveSetting, type Settings} from './settings';
import {chordKey, shapeOf, type Shape} from './shapes';
import {isSameTuning, isValidTuning, STANDARD, type Tuning} from './tuning';

const TUNING = 'tuning';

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

// Each tuning has its own shapes. Those for standard tuning have the name from before
// there were others.
function nameOf(chord: Chord, settings: Settings): string {
  const tuning = tuningValue(tuningOf(settings));
  return `shape:${chordKey(chord)}${tuning === null ? '' : `@${tuning}`}`;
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
  defaultShape(chord, settings) ?? shapeOf(chord, tuningOf(settings));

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
