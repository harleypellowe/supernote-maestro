import type {Chord} from './chord';
import type {Key} from './key';
import {ALL_NOTES, canSave, saveSetting, type Settings} from './settings';
import {shapeOnFour, shapesOnFour} from './fourStrings';
import {chordKey, isSame, shapeOf, shapesOf, type Shape} from './shapes';
import {transposeChords} from './transpose';
import {
  GUITAR,
  INSTRUMENTS,
  isSameTuning,
  isValidTuning,
  usualTuning,
  type Instrument,
  type Tuning,
} from './tuning';

const INSTRUMENT = 'instrument';
const TUNING = 'tuning';
const KEY = 'key';
const CAPO = 'capo';
const TEMPO = 'tempo';
const TIME_SIGNATURE = 'time';
const FORM = 'form';
const TITLE = 'title';

/** The highest fret for a capo. Further up, a guitar sounds thin and has little room. */
export const MAX_CAPO = 7;

/** In beats per minute. */
export const MIN_TEMPO = 20;
export const MAX_TEMPO = 300;

/** The most usual ones first. */
export const TIME_SIGNATURES = [
  '4/4',
  '3/4',
  '6/8',
  '2/4',
  '2/2',
  '12/8',
  '9/8',
  '5/4',
  '6/4',
  '7/4',
  '7/8',
];

/** The instrument that the diagrams in this note are for. */
export const instrumentOf = (settings: Settings): Instrument =>
  INSTRUMENTS.find(({id}) => id === settings.get(INSTRUMENT)) ?? GUITAR;

/** The settings with another instrument, which are not saved yet. */
export const withInstrument = (
  settings: Settings,
  instrument: Instrument,
): Settings => withSetting(settings, INSTRUMENT, instrumentValue(instrument));

export const saveInstrument = (
  notePath: string,
  instrument: Instrument,
): Promise<void> =>
  saveSetting(notePath, INSTRUMENT, instrumentValue(instrument));

const instrumentValue = (instrument: Instrument) =>
  instrument === GUITAR ? null : instrument.id;

// Each instrument has its own tuning and capo. Those for the guitar have the name from before
// there were others.
function ofInstrument(name: string, settings: Settings): string {
  const instrument = instrumentOf(settings);
  return instrument === GUITAR ? name : `${name}:${instrument.id}`;
}

/** The tuning of the instrument in this note. */
export function tuningOf(settings: Settings): Tuning {
  const instrument = instrumentOf(settings);
  const tuning = settings
    .get(ofInstrument(TUNING, settings))
    ?.split(',')
    .map(Number);
  return tuning && isValidTuning(tuning, instrument)
    ? tuning
    : usualTuning(instrument);
}

/** The settings with another tuning, which are not saved yet. */
export const withTuning = (settings: Settings, tuning: Tuning): Settings =>
  withSetting(
    settings,
    ofInstrument(TUNING, settings),
    tuningValue(tuning, settings),
  );

export const saveTuning = (
  notePath: string,
  tuning: Tuning,
  settings: Settings,
): Promise<void> =>
  saveSetting(
    notePath,
    ofInstrument(TUNING, settings),
    tuningValue(tuning, settings),
  );

const tuningValue = (tuning: Tuning, settings: Settings) =>
  isSameTuning(tuning, usualTuning(instrumentOf(settings)))
    ? null
    : tuning.join();

/** The beats per minute of the song in this note, or null if the user has not set them. */
export function tempoOf(settings: Settings): number | null {
  const value = settings.get(TEMPO) ?? '';
  return isTempo(value) ? Number(value) : null;
}

export const isTempo = (text: string) =>
  /^\d{1,3}$/.test(text) &&
  Number(text) >= MIN_TEMPO &&
  Number(text) <= MAX_TEMPO;

/** The settings with another tempo, or without one, which are not saved yet. */
export const withTempo = (settings: Settings, tempo: number | null): Settings =>
  withSetting(settings, TEMPO, tempoValue(tempo));

export const saveTempo = (
  notePath: string,
  tempo: number | null,
): Promise<void> => saveSetting(notePath, TEMPO, tempoValue(tempo));

const tempoValue = (tempo: number | null) =>
  tempo === null ? null : String(tempo);

/** The title of the song in this note, or null if the user has not set it. */
export const titleOf = (settings: Settings): string | null =>
  settings.get(TITLE) || null;

/** The settings with another title, or without one, which are not saved yet. */
export const withTitle = (settings: Settings, title: string | null): Settings =>
  withSetting(settings, TITLE, title);

/** Whether the title is short enough to be saved. */
export const canSaveTitle = (title: string) => canSave(TITLE, title);

export const saveTitle = (
  notePath: string,
  title: string | null,
): Promise<void> => saveSetting(notePath, TITLE, title);

/** The time signature of the song in this note, or null if the user has not set it. */
export function timeSignatureOf(settings: Settings): string | null {
  const value = settings.get(TIME_SIGNATURE) ?? '';
  return TIME_SIGNATURES.includes(value) ? value : null;
}

/** The settings with another time signature, or without one, which are not saved yet. */
export const withTimeSignature = (
  settings: Settings,
  timeSignature: string | null,
): Settings => withSetting(settings, TIME_SIGNATURE, timeSignature);

export const saveTimeSignature = (
  notePath: string,
  timeSignature: string | null,
): Promise<void> => saveSetting(notePath, TIME_SIGNATURE, timeSignature);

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
  const value = settings.get(ofInstrument(CAPO, settings)) ?? '';
  return /^\d$/.test(value) && Number(value) <= MAX_CAPO ? Number(value) : 0;
}

/** The settings with another capo, which are not saved yet. */
export const withCapo = (settings: Settings, fret: number): Settings =>
  withSetting(settings, ofInstrument(CAPO, settings), capoValue(fret));

export const saveCapo = (
  notePath: string,
  fret: number,
  settings: Settings,
): Promise<void> =>
  saveSetting(notePath, ofInstrument(CAPO, settings), capoValue(fret));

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

// Each instrument and tuning has its own shapes. They are saved for the chord that is played, so that a
// shape for G also counts for the Bb that sounds with a capo on fret 3. Those for a guitar in
// standard tuning have the name from before there were others.
function nameOf(chord: Chord, settings: Settings): string {
  const instrument = instrumentOf(settings);
  const tuning = tuningValue(tuningOf(settings), settings);
  return `shape:${chordKey(playedChord(chord, settings))}${
    instrument === GUITAR ? '' : `@${instrument.id}`
  }${tuning === null ? '' : `@${tuning}`}`;
}

/** The shape that the user prefers for this chord in this note, instrument and tuning, if any. */
export function defaultShape(chord: Chord, settings: Settings): Shape | null {
  const frets = settings.get(nameOf(chord, settings))?.split(',').map(Number);
  const isValid =
    frets?.length === tuningOf(settings).length &&
    frets.every(fret => Number.isInteger(fret) && fret >= -1 && fret <= 24);
  return isValid ? frets : null;
}

/** The shape to start with: the user's, or else the usual one. */
export const startShape = (chord: Chord, settings: Settings): Shape | null =>
  defaultShape(chord, settings) ?? usualShape(chord, settings);

function usualShape(chord: Chord, settings: Settings): Shape | null {
  const instrument = instrumentOf(settings);
  const played = playedChord(chord, settings);
  const tuning = tuningOf(settings);
  return instrument === GUITAR
    ? shapeOf(played, tuning)
    : shapeOnFour(played, tuning, !!instrument.drone);
}

/**
 * The shape for a chord in a bar: the one chosen for it there, if it still fits the instrument,
 * tuning and capo, or else the one of the note.
 */
export function barShape(
  chord: Chord,
  shape: Shape | undefined,
  settings: Settings,
): Shape | null {
  if (
    shape &&
    shapeChoices(chord, settings).some(
      choice => choice.length === shape.length && isSame(choice, shape),
    )
  ) {
    return shape;
  }
  return startShape(chord, settings);
}

/** All shapes to choose from. */
export function shapeChoices(chord: Chord, settings: Settings): Shape[] {
  const instrument = instrumentOf(settings);
  const played = playedChord(chord, settings);
  const tuning = tuningOf(settings);
  return instrument === GUITAR
    ? shapesOf(played, tuning)
    : shapesOnFour(played, tuning, !!instrument.drone);
}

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

// Perform. The scroll speed and the diagrams are for one song of the note; the sound and the
// beat on the screen are for all notes, because they depend on where the user plays.
const SCROLL = 'scroll';
const DIAGRAMS = 'diagrams';
const SOUND = 'sound';
const BEAT = 'beat';
const ofSong = (name: string, songId: string) => `${name}:${songId}`;

/** The scroll level of a song, from 0 (none) to 5. */
export function scrollLevelOf(settings: Settings, songId: string): number {
  const level = Number(settings.get(ofSong(SCROLL, songId)));
  return Number.isInteger(level) && level >= 1 && level <= 5 ? level : 0;
}

export const withScrollLevel = (
  settings: Settings,
  songId: string,
  level: number,
): Settings =>
  withSetting(
    settings,
    ofSong(SCROLL, songId),
    level > 0 ? String(level) : null,
  );

export const saveScrollLevel = (
  notePath: string,
  songId: string,
  level: number,
): Promise<void> =>
  saveSetting(
    notePath,
    ofSong(SCROLL, songId),
    level > 0 ? String(level) : null,
  );

/** Where Perform shows the diagrams: not at all, above the sheet, or under each chord in it. */
export type DiagramPlace = 'off' | 'top' | 'chords';

// "on" and "off" are from when the diagrams could only be shown above the sheet.
const PLACE_VALUES: Record<DiagramPlace, string> = {
  off: 'off',
  top: 'on',
  chords: 'chords',
};

/** Where the user chose to show the diagrams of a song, or null if they did not choose. */
export function diagramsOf(
  settings: Settings,
  songId: string,
): DiagramPlace | null {
  const value = settings.get(ofSong(DIAGRAMS, songId));
  const place = (Object.keys(PLACE_VALUES) as DiagramPlace[]).find(
    key => PLACE_VALUES[key] === value,
  );
  return place ?? null;
}

export const withDiagrams = (
  settings: Settings,
  songId: string,
  place: DiagramPlace,
): Settings =>
  withSetting(settings, ofSong(DIAGRAMS, songId), PLACE_VALUES[place]);

export const saveDiagrams = (
  notePath: string,
  songId: string,
  place: DiagramPlace,
): Promise<void> =>
  saveSetting(notePath, ofSong(DIAGRAMS, songId), PLACE_VALUES[place]);

/** Forgets what Perform kept for a song that is deleted. */
export const forgetSong = async (
  notePath: string,
  songId: string,
): Promise<void> => {
  await saveSetting(notePath, ofSong(SCROLL, songId), null);
  await saveSetting(notePath, ofSong(DIAGRAMS, songId), null);
};

/** Whether the metronome clicks. Of the settings for all notes. */
export const isSoundOn = (shared: Settings): boolean =>
  shared.get(SOUND) !== 'off';

export const saveSound = (isOn: boolean): Promise<void> =>
  saveSetting(ALL_NOTES, SOUND, isOn ? null : 'off');

/** Whether the metronome shows the beat on the screen. Of the settings for all notes. */
export const isBeatShown = (shared: Settings): boolean =>
  shared.get(BEAT) !== 'hidden';

export const saveBeat = (isShown: boolean): Promise<void> =>
  saveSetting(ALL_NOTES, BEAT, isShown ? null : 'hidden');
