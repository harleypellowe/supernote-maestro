import {splitWords, syllableCounts} from './rhymes';

export interface WordCount {
  /** As it was written. */
  word: string;
  /** The fewest and the most syllables, for words said in more than one way, such as "fire". */
  min: number;
  max: number;
  /** True if the word is not in the dictionary, so the count is a guess from its spelling. */
  guessed: boolean;
}

export interface LineCount {
  words: WordCount[];
  min: number;
  max: number;
  guessed: boolean;
}

/** The syllables in a line of lyrics. */
export function countLine(text: string): LineCount {
  const words = splitWords(text).map(countWord);
  return {
    words,
    min: words.reduce((sum, w) => sum + w.min, 0),
    max: words.reduce((sum, w) => sum + w.max, 0),
    guessed: words.some(w => w.guessed),
  };
}

export function countWord(word: string): WordCount {
  const lower = word.toLowerCase().replace(/’/g, "'");
  const known = (counts: number[], extra = 0): WordCount => ({
    word,
    min: Math.min(...counts) + extra,
    max: Math.max(...counts) + extra,
    guessed: false,
  });
  const counts = syllableCounts(lower);
  if (counts) {
    return known(counts);
  }
  // A word that ends in "'s", "'ll" and the like that the dictionary does not have.
  const short = /^(.+?)('s|s'|'ll|'d|'re|'ve)$/.exec(lower);
  if (short) {
    const [, base, ending] = short;
    const baseCounts =
      syllableCounts(base) ?? (ending === "s'" ? syllableCounts(base + 's') : null);
    if (baseCounts) {
      // As in "rose's", where the "s" is said as a syllable of its own.
      const isExtra = ending === "'s" && /(s|z|x|ch|sh|ge|ce)$/.test(base);
      return known(baseCounts, isExtra ? 1 : 0);
    }
  }
  const guess = guessSyllables(lower);
  return {word, min: guess, max: guess, guessed: true};
}

/** Estimates the syllables of a word from its spelling. */
export function guessSyllables(word: string): number {
  let letters = word.replace(/[^a-z]/g, '');
  if (letters.length <= 3) {
    return 1;
  }
  letters = letters
    // A silent "e", as in "made" and "makes", but not in "table" or "wanted".
    .replace(/(?:[^laeiouy]es|[^laeiouytd]ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '');
  return Math.max(1, (letters.match(/[aeiouy]{1,2}/g) ?? []).length);
}

/**
 * The number of syllables that more than half of the lines have, or null if there is none. A
 * line that can be said in more than one way counts for each.
 */
export function usualCount(lines: LineCount[]): number | null {
  const counted = lines.filter(line => line.words.length > 0);
  if (counted.length < 2) {
    return null;
  }
  let best: number | null = null;
  let bestFits = 0;
  const lowest = Math.min(...counted.map(line => line.min));
  const highest = Math.max(...counted.map(line => line.max));
  for (let count = lowest; count <= highest; count++) {
    const fits = counted.filter(
      line => line.min <= count && count <= line.max,
    ).length;
    if (fits > bestFits) {
      best = count;
      bestFits = fits;
    }
  }
  return bestFits * 2 > counted.length ? best : null;
}

/** How many syllables more than the usual count a line has, or fewer if negative. */
export function offBy(line: LineCount, usual: number): number {
  if (line.max < usual) {
    return line.max - usual;
  }
  return line.min > usual ? line.min - usual : 0;
}

/** As in "7" or "7–8". */
export const countText = ({min, max}: {min: number; max: number}) =>
  min === max ? String(min) : `${min}–${max}`;
