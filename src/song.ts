import {readHandwritten} from './chord';
import {beatOf, beatStrums, slotsOf, type Bar, type BarChord} from './sequence';

export interface SongItem {
  text: string;
  /** Where it is on the page. */
  left: number;
  right: number;
}

/** A line of handwriting, with chords or with lyrics. */
export interface SongLine {
  kind: 'chords' | 'lyrics';
  items: SongItem[];
  /** Where the user drew bar lines among the chords. */
  barLines: number[];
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
  for (const word of words) {
    const text = word?.trim() ?? '';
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

export const textOfLine = (line: SongLine) =>
  line.items.map(item => item.text).join(' ');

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
 * Divides a song into bars: at the bar lines if the user drew some, and otherwise one for
 * each chord. A word goes to the bar of the chord that is over it or before it.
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
  for (const line of lines) {
    if (line.kind === 'chords') {
      before = bars[bars.length - 1];
      const first = bars.length;
      for (const {left, names} of partsOf(line, slotsOf(timeSignature))) {
        add(left, placeChords(names, timeSignature));
      }
      row = bars.slice(first);
    } else if (row.length === 0) {
      // Lyrics without chords of their own, such as a second verse.
      add(0, []).words = line.items.map(item => item.text);
    } else {
      for (const {text, left, right} of line.items) {
        const middle = (left + right) / 2;
        const over = row.filter(bar => bar.left <= middle).pop();
        (over ?? before ?? row[0]).words.push(text);
      }
      row = [];
    }
  }
  return bars.map(({chords, strums, words}) => ({chords, strums, words}));
}

/** The chords of each bar in a line, and where the bar starts. */
function partsOf({items, barLines}: SongLine, slots: number) {
  const chords = items.flatMap(({text, left}) => {
    const {chord} = readHandwritten(text);
    return chord ? [{name: chord.name, left}] : [];
  });
  if (barLines.length === 0 || chords.length === 0) {
    return chords.map(({name, left}) => ({left, names: [name]}));
  }
  const edges = [-Infinity, ...[...barLines].sort((a, b) => a - b), Infinity];
  const parts = edges.slice(0, -1).map((left, i) => ({
    left,
    names: chords
      .filter(chord => chord.left >= left && chord.left < edges[i + 1])
      .map(chord => chord.name),
  }));
  // A bar line at the start or the end of the line does not begin another bar.
  while (parts[0].names.length === 0) {
    parts.shift();
  }
  while (parts[parts.length - 1].names.length === 0) {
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
