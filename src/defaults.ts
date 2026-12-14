import type {Chord} from './chord';
import {saveSetting, type Settings} from './settings';
import {chordKey, shapeOf, type Shape} from './shapes';

const nameOf = (chord: Chord) => `shape:${chordKey(chord)}`;

/** The shape that the user prefers for this chord in this note, if any. */
export function defaultShape(chord: Chord, settings: Settings): Shape | null {
  const frets = settings.get(nameOf(chord))?.split(',').map(Number);
  const isValid =
    frets?.length === 6 &&
    frets.every(fret => Number.isInteger(fret) && fret >= -1 && fret <= 24);
  return isValid ? frets : null;
}

/** The shape to start with: the user's, or else the usual one. */
export const startShape = (chord: Chord, settings: Settings): Shape | null =>
  defaultShape(chord, settings) ?? shapeOf(chord);

/** Saves the preferred shape, or removes it. Returns the changed settings. */
export async function saveDefaultShape(
  notePath: string,
  chord: Chord,
  shape: Shape | null,
  settings: Settings,
): Promise<Settings> {
  const value = shape && shape.join();
  await saveSetting(notePath, nameOf(chord), value);
  const changed = new Map(settings);
  if (value === null) {
    changed.delete(nameOf(chord));
  } else {
    changed.set(nameOf(chord), value);
  }
  return changed;
}
