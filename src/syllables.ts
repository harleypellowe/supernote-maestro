import {splitWords, stressesOf} from './rhymes';

/** The fewest and the most syllables that a line should have. */
export interface Target {
  min: number;
  max: number;
}

export interface WordCount {
  /** As it was written. */
  word: string;
  /** The fewest and the most syllables, for words said in more than one way, such as "fire". */
  min: number;
  max: number;
  /** True if the word is not in the dictionary, so the count is a guess from its spelling. */
  guessed: boolean;
  /**
   * The ways to say it, the most usual first, with a character for each syllable: 1 for strong,
   * 0 for weak, or ? if the word is not in the dictionary.
   */
  stresses: string[];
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
  const known = (stresses: string[], extra = ''): WordCount => {
    const ways = stresses.map(stress =>
      // The dictionary gives almost every short word a stress, also "my" and "of".
      stress.length === 1 && isSmall(lower) ? '0' : stress + extra,
    );
    const counts = ways.map(way => way.length);
    return {
      word,
      min: Math.min(...counts),
      max: Math.max(...counts),
      guessed: false,
      stresses: [...new Set(ways)],
    };
  };
  // Also without the "g", as in "runnin'".
  const stresses =
    EXTRA_WORDS.get(lower) ??
    stressesOf(lower) ??
    (lower.endsWith("in'") ? stressesOf(lower.slice(0, -1) + 'g') : null);
  if (stresses) {
    return known(stresses);
  }
  // A word that ends in "'s", "'ll" and the like that the dictionary does not have.
  const short = /^(.+?)('s|s'|'m|'ll|'d|'re|'ve)$/.exec(lower);
  if (short) {
    const [, base, ending] = short;
    const baseStresses =
      stressesOf(base) ?? (ending === "s'" ? stressesOf(base + 's') : null);
    if (baseStresses) {
      // As in "rose's", where the "s" is said as a syllable of its own.
      const isExtra = ending === "'s" && /(s|z|x|ch|sh|ge|ce)$/.test(base);
      return known(baseStresses, isExtra ? '0' : '');
    }
  }
  const guess = guessSyllables(lower);
  return {
    word,
    min: guess,
    max: guess,
    guessed: true,
    stresses: ['?'.repeat(guess)],
  };
}

// Words of lyrics that the dictionary does not have.
const EXTRA_WORDS = new Map([
  ['cuz', ['0']],
  ['til', ['0']],
  ['na', ['1']],
  ["o'er", ['0']],
  ["e'er", ['1']],
  ["ne'er", ['1']],
  ["ev'ry", ['10']],
]);

// Words of one syllable that are usually weak in a line of verse.
const SMALL_WORDS = new Set(
  (
    'a an the and but or nor as if than that so this these those ' +
    'there when where how who whose which while till ' +
    'at by for from in of off on to up with ' +
    'i me my you your he him his she her it its we us our they them their thee thou thy ' +
    'am is are was were be been has have had do does did ' +
    'can could may might must shall should will would'
  ).split(' '),
);
const isSmall = (word: string) =>
  SMALL_WORDS.has(word.replace(/'(m|s|ll|d|re|ve)$/, ''));

/**
 * The stress of each syllable in a line, as in "da DUM da DUM", with "?" for words that are not
 * in the dictionary. Where a word can be said in more than one way, it takes the way that makes
 * the line fit the target, or else the most usual one.
 */
export function stressOf({words}: LineCount, target: Target): string {
  const chosen = words.map(word => word.stresses[0]);
  const missBy = () => {
    const total = chosen.join('').length;
    return Math.max(target.min - total, total - target.max, 0);
  };
  words.forEach((word, i) => {
    for (const way of word.stresses) {
      const [before, missed] = [chosen[i], missBy()];
      chosen[i] = way;
      if (missBy() >= missed) {
        chosen[i] = before;
      }
    }
  });
  return [...chosen.join('')]
    .map(stress => ({'0': 'da', '1': 'DUM'}[stress] ?? '?'))
    .join(' ');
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

/** How many syllables a line is over the target, or under it if negative. */
export function offBy(line: LineCount, target: Target): number {
  if (line.max < target.min) {
    return line.max - target.min;
  }
  return line.min > target.max ? line.min - target.max : 0;
}

/** As in "7" or "7–8". */
export const countText = ({min, max}: Target) =>
  min === max ? String(min) : `${min}–${max}`;
