import {
  addLearned,
  canLearn,
  learnedName,
  misreadKey,
  parseChord,
  setLearned,
} from './chord';
import {guessKeys} from './key';
import {nextChords} from './ideas';
import {inTurn} from './savedForms';
import {ALL_NOTES, readSettings, saveSetting} from './settings';
import type {SongLine} from './song';

// Corrections are shared settings of all notes, such as "misread:n" for "A".
const PREFIX = 'misread:';
// So that the folder does not grow without end.
const MOST = 300;

/** Reads what the user corrected before, so that readings use it. Says nothing if it fails. */
export async function loadMisreads(): Promise<void> {
  try {
    const settings = await readSettings(ALL_NOTES);
    setLearned(
      [...settings]
        .filter(([name]) => name.startsWith(PREFIX))
        .map(([name, value]) => [name.slice(PREFIX.length), value]),
    );
  } catch (e) {
    console.warn('Reading the corrected chords failed', e);
  }
}

let count = 0;

/** Remembers the chord that a misread name is, on this device, for all notes. */
export function learnMisread(raw: string | null | undefined, name: string) {
  if (!raw || !canLearn(raw) || learnedName(raw) === name || count >= MOST) {
    return;
  }
  count++;
  addLearned(raw, name);
  inTurn(() => saveSetting(ALL_NOTES, PREFIX + misreadKey(raw), name)).catch(
    e => console.warn('Saving a corrected chord failed', e),
  );
}

/**
 * Learns from the new text of a line of chords that was read from handwriting, if it has as many
 * names as before.
 */
export function learnFromLine(old: SongLine, text: string) {
  if (!old.isRead || old.kind !== 'chords' || old.isName) {
    return;
  }
  const names = text.split(/\s+/).filter(word => word && word !== '|');
  if (names.length !== old.items.length) {
    return;
  }
  old.items.forEach((item, i) => {
    const chord = parseChord(names[i]);
    if (chord) {
      learnMisread(item.raw ?? item.text, chord.name);
    }
  });
}

// Without a song to go by.
const COMMON = ['C', 'G', 'D', 'A', 'E', 'F', 'Am', 'Em', 'Dm'];

/**
 * Chords that a name that could not be read may be, the likeliest first: those that came after
 * the chord before it elsewhere in the song, the others of the song, and then those of its key.
 */
export function suggestChords(
  song: (string | null)[],
  before: string | null,
  most = 6,
): string[] {
  const chords = song.flatMap(name => (name && parseChord(name)) || []);
  const score = new Map<string, number>();
  chords.forEach(({name}, i) => {
    const follows = i > 0 && chords[i - 1].name === before;
    score.set(name, (score.get(name) ?? 0) + 1 + (follows ? 100 : 0));
  });
  const inSong = [...score].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const [key] = guessKeys(chords);
  const last = (before && parseChord(before)) ?? chords[chords.length - 1];
  const inKey =
    key && last
      ? nextChords(last, key, chords)[0]?.ideas.map(idea => idea.chord.name) ??
        []
      : COMMON;
  return [...new Set([...inSong, ...inKey])].slice(0, most);
}
