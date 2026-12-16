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
}

export const lineOf = (
  text: string | null,
  // An empty line is only a gap between two verses.
  isLeftOut = text === '' || (text !== null && isChordLine(text)),
): LyricLine => ({
  text,
  count: text === null ? null : countLine(text),
  leftOut: isLeftOut,
});

/** The line with another text. */
export function correctLine(line: LyricLine, text: string): LyricLine {
  const next = lineOf(text);
  const wasChords = line.text !== null && isChordLine(line.text);
  // What the user chose stays, unless the line turned into chords or into lyrics.
  return next.leftOut === wasChords ? {...next, leftOut: line.leftOut} : next;
}

/** The lines that the user typed. Those that were there before stay as they were. */
export function typedLines(texts: string[], old: LyricLine[]): LyricLine[] {
  const left = [...old];
  return texts.map(text => {
    const index = left.findIndex(line => line.text === text);
    return index < 0 ? lineOf(text) : left.splice(index, 1)[0];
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
export function writtenWords(lines: LyricLine[], line: number): WrittenWord[] {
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
