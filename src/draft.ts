import {parseChord, type Chord} from './chord';
import {hasKeptWords, writtenWords, type WrittenWord} from './lines';
import {lineOf, type SongLine} from './song';
import {createStore, escape} from './store';

/** What the user typed in Maestro instead of writing it by hand. A note has one. */
export interface Draft {
  id: string;
  /** Lines of chord names, with spaces between them. */
  chords: string[];
  /** Lines of lyrics. An empty one is between two verses. */
  lyrics: string[];
}

export const EMPTY_DRAFT: Draft = {id: '1', chords: [], lyrics: []};

const FORMAT = '1';
// Between the format, the chords and the lyrics, and between two lines.
const [FIELD, LINE] = ['~', "'"];

const encode = ({chords, lyrics}: Draft): string =>
  [FORMAT, ...[chords, lyrics].map(l => l.map(escape).join(LINE))].join(FIELD);

function decode(id: string, text: string): Draft | null {
  try {
    const [format, ...fields] = text.split(FIELD);
    const [chords, lyrics] = fields.map(field =>
      field ? field.split(LINE).map(decodeURIComponent) : [],
    );
    return format === FORMAT ? {id, chords, lyrics} : null;
  } catch (e) {
    console.warn('Reading the typed lines failed', e);
    return null;
  }
}

export const draftStore = createStore<Draft>({
  kind: 'drafts',
  thing: 'what you typed',
  encode,
  decode,
});

/** The lines of a text, with at most one empty line between two verses. */
export const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter((line, i, all) => line !== '' || (i > 0 && all[i - 1] !== ''))
    .filter((line, i, all) => line !== '' || i < all.length - 1);

/** The word of a text with the cursor in it or next to it, with its place in the lines. */
export function wordAt(text: string, cursor: number): WrittenWord | null {
  const start = text.slice(0, cursor).lastIndexOf('\n') + 1;
  const row = text.slice(start).split('\n')[0];
  const lines = linesOf(text.slice(0, start + row.length));
  if (row.trim() === '') {
    return null;
  }
  // Where each part between the spaces starts.
  const starts: number[] = [];
  row.replace(/\S+/g, (part, index: number) => {
    starts.push(index);
    return part;
  });
  const column = cursor - start;
  return (
    writtenWords(
      lines.map(line => ({text: line})),
      lines.length - 1,
    ).find(({word, position, before}) => {
      const from = starts[position] + before.length;
      return from <= column && column <= from + word.length;
    }) ?? null
  );
}

/** Reads lines of chord names. Also returns the names that Maestro does not know. */
export function parseChords(text: string): {
  lines: Chord[][];
  unknown: string[];
} {
  const unknown: string[] = [];
  const lines = linesOf(text).map(line =>
    line
      .split(/[\s,|]+/)
      .filter(name => /[^-–—]/.test(name))
      .flatMap(name => {
        const chord = parseChord(
          name.replace(/(^|\/)[a-g]/g, note => note.toUpperCase()),
        );
        if (!chord) {
          unknown.push(name);
        }
        return chord ?? [];
      }),
  );
  return {lines: lines.filter(line => line.length > 0), unknown};
}

/**
 * The typed lines as a song, to divide into bars: the first line of chords over the first
 * line of lyrics, and so on.
 */
export function songLinesOf({chords, lyrics}: Draft): SongLine[] {
  const sung = lyrics.filter(line => line !== '' && !hasKeptWords(line));
  return Array.from(
    {length: Math.max(chords.length, sung.length)},
    (_, i): SongLine[] => [
      ...(chords[i] ? [lineOf('chords', chords[i], [])] : []),
      ...(sung[i] ? [lineOf('lyrics', sung[i], [])] : []),
    ],
  ).flat();
}
