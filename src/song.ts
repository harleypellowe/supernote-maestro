import {readHandwritten} from './chord';
import {beatOf, beatStrums, slotsOf, type Bar, type BarChord} from './sequence';

export interface SongItem {
  text: string;
  /** Where it is on the page. */
  left: number;
  right: number;
  /** What handwriting recognition read, if it is not the text. */
  raw?: string;
}

const BAR_LINE = '|';

/** A line of handwriting, with chords or with lyrics. */
export interface SongLine {
  kind: 'chords' | 'lyrics';
  items: SongItem[];
  /** Where the user drew bar lines, among the chords or the lyrics. */
  barLines: number[];
  /** True if it is not sung, but the name of a section, such as "Verse 1". */
  isName?: boolean;
  /** True if it was read from handwriting, so that corrections can be learned. */
  isRead?: boolean;
}

// Two letters or more, with an apostrophe or a dash, and with punctuation after it.
const WORD = /^["“‘'(]*[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]+[^A-Za-zÀ-ÿ\d#]*$/;

/**
 * Tells chords from lyrics by what the words of a line look like. Names such as "A" and
 * "Am" can be both, so the whole line decides.
 */
export function kindOf(words: (string | null)[]): SongLine['kind'] {
  let chords = 0;
  let others = 0;
  // Recognition puts a new line between words that are under each other.
  for (const word of words.flatMap(w => w?.split('\n') ?? [])) {
    const text = word.trim();
    const {chord} = readHandwritten(text);
    if (chord) {
      // A small letter could be the word "a" or "am", so it says nothing.
      chords += /^[a-z]/.test(text) ? 0 : 1;
    } else if (
      // Not a chord that was misread, such as "Cmoj7" or "Grn".
      WORD.test(text) &&
      !/^[A-G][A-Za-zÀ-ÿ]{0,2}$/.test(text)
    ) {
      others++;
    }
  }
  return others > 0 && others >= chords ? 'lyrics' : 'chords';
}

/**
 * Finds out where each word of a text is. `boxes` are the words as far as the gaps in the
 * handwriting show. If there are more or fewer, the places are estimated from the letters.
 */
export function placeItems(
  text: string,
  boxes: {left: number; right: number}[],
): SongItem[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === boxes.length) {
    return words.map((word, i) => ({
      text: word,
      left: boxes[i].left,
      right: boxes[i].right,
    }));
  }
  const left = Math.min(...boxes.map(box => box.left));
  const right = Math.max(...boxes.map(box => box.right));
  const [from, to] = boxes.length ? [left, right] : [0, 1];
  const scale = (to - from) / Math.max(1, words.join(' ').length);
  let offset = 0;
  return words.map(word => {
    const start = offset;
    offset += word.length + 1;
    return {
      text: word,
      left: from + start * scale,
      right: from + (start + word.length) * scale,
    };
  });
}

/** The words and the bar lines of a line, from left to right. */
export const withBarLines = ({items, barLines}: SongLine): SongItem[] =>
  [...items, ...barLines.map(x => ({text: BAR_LINE, left: x, right: x}))].sort(
    (a, b) => a.left - b.left,
  );

/** The text of a line, with a "|" for each bar line. */
export const textOfLine = (line: SongLine) =>
  withBarLines(line)
    .map(item => item.text)
    .join(' ');

/**
 * Makes a line from its text, in which "|" is a bar line, and so is a slash that is not
 * inside a word. `boxes` are the words and the bar lines on the page.
 */
export function lineOf(
  kind: SongLine['kind'],
  text: string,
  boxes: {left: number; right: number}[],
): SongLine {
  const spaced = text
    .replace(/\|/g, ' | ')
    .replace(/(^|\s)[/\\]+/g, '$1 | ')
    .replace(/[/\\]+(?=\s|$)/g, ' | ')
    .replace(/\|(\s*\|)+/g, BAR_LINE);
  const placed = placeItems(spaced, boxes);
  return {
    kind,
    items: placed.filter(item => item.text !== BAR_LINE),
    barLines: placed
      .filter(item => item.text === BAR_LINE)
      .map(item => item.left),
  };
}

/** The same line after the user corrected its text. */
export const correctLine = (line: SongLine, text: string): SongLine =>
  lineOf(line.kind, text, withBarLines(line));

/** The chord names in a line that Maestro does not know. */
export const unknownChords = (line: SongLine): string[] =>
  line.kind === 'chords'
    ? line.items
        .map(item => item.text)
        .filter(text => !readHandwritten(text).chord)
    : [];

interface PlacedBar extends Bar {
  left: number;
}

/**
 * Divides a song into bars: at the bar lines if the user drew some, among the chords or the
 * lyrics under them, and otherwise one for each chord. A word goes to the bar of the chord that is over it or before it.
 */
export function barsOf(lines: SongLine[], timeSignature: string): Bar[] {
  const bars: PlacedBar[] = [];
  const add = (left: number, chords: BarChord[]) => {
    const bar: PlacedBar = {
      left,
      chords,
      strums: beatStrums(timeSignature),
      words: [],
    };
    bars.push(bar);
    return bar;
  };
  // The bars of the last line of chords, until its lyrics have come.
  let row: PlacedBar[] = [];
  // Where words go that come before the first chord of that line.
  let before: PlacedBar | undefined;
  lines.forEach((line, index) => {
    if (line.kind === 'chords') {
      const next = lines[index + 1];
      const sung = next?.kind === 'lyrics' ? next : undefined;
      before = bars[bars.length - 1];
      const first = bars.length;
      for (const {left, names} of partsOf(line, sung, slotsOf(timeSignature))) {
        add(left, placeChords(names, timeSignature));
      }
      row = bars.slice(first);
    } else if (row.length === 0) {
      // Lyrics without chords of their own, such as a second verse.
      for (const {left, words} of sungParts(line)) {
        add(left, []).words = words;
      }
    } else {
      for (const item of line.items) {
        const middle = middleOf(item);
        const over = row.filter(bar => bar.left <= middle).pop();
        (over ?? before ?? row[0]).words.push(item.text);
      }
      row = [];
    }
  });
  return bars.map(({chords, strums, words}) => ({chords, strums, words}));
}

const middleOf = ({left, right}: {left: number; right: number}) =>
  (left + right) / 2;

/** Divides things on a line at the bar lines. */
function divide<T extends {left: number; right: number}>(
  things: T[],
  barLines: number[],
) {
  const edges = [-Infinity, ...[...barLines].sort((a, b) => a - b), Infinity];
  return edges.slice(0, -1).map((left, i) => ({
    left,
    things: things.filter(
      thing => middleOf(thing) >= left && middleOf(thing) < edges[i + 1],
    ),
  }));
}

/** The words of each bar in a line of lyrics without chords. */
const sungParts = ({items, barLines}: SongLine) =>
  divide(items, barLines)
    .filter(part => part.things.length > 0)
    .map(({left, things}) => ({left, words: things.map(item => item.text)}));

/**
 * The chords of each bar in a line, and where the bar starts. `sung` are the lyrics under
 * them, where the user may have drawn the bar lines instead.
 */
function partsOf(line: SongLine, sung: SongLine | undefined, slots: number) {
  const barLines =
    sung && sung.barLines.length > line.barLines.length
      ? sung.barLines
      : line.barLines;
  const chords = line.items.flatMap(({text, left, right}) => {
    const {chord} = readHandwritten(text);
    return chord ? [{name: chord.name, left, right}] : [];
  });
  if (barLines.length === 0 || chords.length === 0) {
    return chords.map(({name, left}) => ({left, names: [name]}));
  }
  const words = divide(sung?.items ?? [], barLines);
  const parts = divide(chords, barLines).map(({left, things}, i) => ({
    left,
    names: things.map(chord => chord.name),
    isSung: words[i].things.length > 0,
  }));
  // A bar line at the start or the end of the line does not begin another bar. Words before
  // the first bar line are a pickup, which belongs to the bar before.
  while (
    parts[0].names.length === 0 &&
    (parts[0].left === -Infinity || !parts[0].isSung)
  ) {
    parts.shift();
  }
  while (
    parts[parts.length - 1].names.length === 0 &&
    !parts[parts.length - 1].isSung
  ) {
    parts.pop();
  }
  // More chords than fit into one bar, if a bar line was not read.
  return parts.flatMap(({left, names}) =>
    Array.from(
      {length: Math.max(1, Math.ceil(names.length / slots))},
      (_, i) => ({
        left,
        names: names.slice(i * slots, (i + 1) * slots),
      }),
    ),
  );
}

/** Spreads the chords over the beats of a bar, or over all slots if there are too many. */
function placeChords(names: string[], timeSignature: string): BarChord[] {
  const slots = slotsOf(timeSignature);
  const beat = beatOf(timeSignature);
  const unit = names.length <= slots / beat ? beat : 1;
  const count = slots / unit;
  return names.map((name, i) => ({
    slot: Math.floor((i * count) / names.length) * unit,
    name,
  }));
}

/** A word of a line of lyrics, with the chords that were written over it. */
export interface Column {
  word: string;
  chords: string[];
}

/**
 * Puts each chord, and each bar line, over the word under its middle, as it was written. Those
 * before the first word go over that one.
 */
export function chordsOverWords(chords: SongLine, lyrics: SongLine): Column[] {
  const words = withBarLines(lyrics);
  const columns: Column[] = words.map(({text}) => ({word: text, chords: []}));
  if (columns.length === 0) {
    return [];
  }
  for (const item of withBarLines(chords)) {
    const middle = middleOf(item);
    const index = words.reduce(
      (found, word, i) => (word.left <= middle ? i : found),
      0,
    );
    columns[index].chords.push(item.text);
  }
  return columns;
}

/** Whether a chord name is one that Maestro does not know, but not a bar line. */
export const isUnknownChord = (text: string) =>
  text !== BAR_LINE && !readHandwritten(text).chord;
