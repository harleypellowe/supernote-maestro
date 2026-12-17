import {isChordLine} from './forms';
import {splitWords} from './rhymes';
import {countLine, type LineCount} from './syllables';

/** A line of the selection, shared by all tools for lyrics. */
export interface LyricLine {
  /** As it was read or typed, or null if it could not be read. */
  text: string | null;
  count: LineCount | null;
  /** True for a line that is not lyrics, such as chord names or "Chorus". */
  leftOut: boolean;
  /** Which line of the selection it is, if it is in the note. */
  source?: number;
}

/** The text of a line to edit. One that could not be read has a question mark. */
export const textToEdit = ({text}: LyricLine) => text ?? '?';

// How a line starts that the user keeps words in, to use them later.
const KEPT = 'Words: ';

export const hasKeptWords = (text: string | null) =>
  text !== null && text.startsWith(KEPT);

/** Whether a line is there for another reason than to be sung. */
export const isNotSung = (text: string | null) =>
  // An empty line is only a gap between two verses.
  text === '' || (text !== null && (isChordLine(text) || hasKeptWords(text)));

export const lineOf = (
  text: string | null,
  isLeftOut = isNotSung(text),
): LyricLine => ({
  text,
  count: text === null ? null : countLine(text),
  leftOut: isLeftOut,
});

/** The line with another text. */
export function correctLine(line: LyricLine, text: string): LyricLine {
  const next = {...lineOf(text), source: line.source};
  // What the user chose stays, unless the line turned into chords or into lyrics.
  return next.leftOut === isNotSung(line.text)
    ? {...next, leftOut: line.leftOut}
    : next;
}

/**
 * The lines that the user typed. Those that were there before stay as they were, and one that
 * changed between them is taken for a correction.
 */
export function typedLines(texts: string[], old: LyricLine[]): LyricLine[] {
  const used = new Set<number>();
  const from = texts.map(text => {
    const index = old.findIndex(
      (line, i) => !used.has(i) && textToEdit(line) === text,
    );
    used.add(index);
    return index;
  });
  return texts.map((text, i) => {
    if (from[i] >= 0) {
      return old[from[i]];
    }
    // The line after the one that comes before it, unless that is still there.
    const index = i === 0 ? 0 : from[i - 1] + 1;
    const isNew =
      (i > 0 && from[i - 1] < 0) || index >= old.length || used.has(index);
    if (isNew) {
      return lineOf(text);
    }
    used.add(index);
    from[i] = index;
    return correctLine(old[index], text);
  });
}

/** A word of the selection that a rhyme can replace. */
export interface WrittenWord {
  word: string;
  /** Which line it is in, and which of the parts between the spaces of that line. */
  line: number;
  position: number;
  /** The parts of the line. */
  parts: string[];
  /** What is written right before and after the word, such as a comma. */
  before: string;
  after: string;
}

/** All words of a line, with their places. */
export function writtenWords(
  lines: Pick<LyricLine, 'text'>[],
  line: number,
): WrittenWord[] {
  const parts = lines[line].text?.split(/\s+/).filter(Boolean) ?? [];
  return parts.flatMap((part, position) => {
    let from = 0;
    return splitWords(part).map(word => {
      const start = part.indexOf(word, from);
      from = start + word.length;
      return {
        word,
        line,
        position,
        parts,
        before: part.slice(0, start),
        after: part.slice(from),
      };
    });
  });
}

/** The words of each line that is not left out. */
export const wordsByLine = (lines: LyricLine[]): string[][] =>
  lines
    .filter(line => !line.leftOut && line.text !== null)
    .map(line => splitWords(line.text!))
    .filter(words => words.length > 0);

/** The lyrics with more words at the end, in a line of their own, to use them later. */
export function keepWords(lines: LyricLine[], words: string[]): LyricLine[] {
  const last = lines[lines.length - 1];
  if (last && hasKeptWords(last.text)) {
    const old = last.text!.slice(KEPT.length).split(', ').filter(Boolean);
    const all = [...new Set([...old, ...words])];
    return [...lines.slice(0, -1), lineOf(KEPT + all.join(', '))];
  }
  const gap = lines.length > 0 ? [lineOf('')] : [];
  return [...lines, ...gap, lineOf(KEPT + words.join(', '))];
}

/** The words that the user keeps at the end of the lyrics. */
export const keptWords = (lines: LyricLine[]): string[] =>
  lines.flatMap(({text}) =>
    hasKeptWords(text) ? splitWords(text!.slice(KEPT.length)) : [],
  );

/** Whether a word is still where it was, after the lines may have changed. */
export const isStillThere = (lines: LyricLine[], old: WrittenWord) =>
  old.line < lines.length &&
  writtenWords(lines, old.line).some(
    ({word, position, before}) =>
      word === old.word && position === old.position && before === old.before,
  );

/** The new word as it goes in place of the old one, with a capital if that has one. */
export const inPlaceOf = ({word, before, after}: WrittenWord, next: string) =>
  before +
  (/^[A-Z][a-z'’]/.test(word) ? next[0].toUpperCase() + next.slice(1) : next) +
  after;

/** The lines with another word in place of a written one. */
export function replaceInLines(
  lines: LyricLine[],
  old: WrittenWord,
  next: string,
): LyricLine[] {
  const text = old.parts
    .map((part, i) => (i === old.position ? inPlaceOf(old, next) : part))
    .join(' ');
  return lines.map((line, i) =>
    i === old.line ? correctLine(line, text) : line,
  );
}
