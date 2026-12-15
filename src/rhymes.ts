import {ALPHABET, LEVELS, PHONEMES, WORDS} from './rhymeData';

/** A sound such as "AY1": a vowel ends in its stress, 1 for the strongest and 0 for none. */
type Sound = string;

interface Entry {
  word: string;
  /** How common the word is: 10 for the most common. */
  level: number;
  pronunciations: Sound[][];
}

interface Dictionary {
  byWord: Map<string, Entry>;
  /** By the sounds from a stressed vowel to the end, without the stress. */
  byEnd: Map<string, Match[]>;
  /** By the vowels from a stressed vowel to the end, without the stress. */
  byVowels: Map<string, Match[]>;
}

interface Match {
  entry: Entry;
  /** True if the stress where the rhyme starts is not the main stress of the word. */
  weak: boolean;
}

export interface WordList {
  syllables: number;
  words: string[];
}

export interface RhymeGroup {
  title: string;
  /** From the fewest syllables to the most. */
  lists: WordList[];
}

export interface Rhymes {
  /** As it was asked for, in lower case. */
  word: string;
  /** If the word is not in the dictionary: the word that ends the same way, used instead. */
  like: string | null;
  /** One for each way to say the word that rhymes differently, as an example rhyme. */
  sounds: string[];
  /** The way to say it that the groups are for. */
  sound: number;
  groups: RhymeGroup[];
}

let dictionary: Dictionary | null = null;

/** True once the dictionary is ready, so that a call to findRhymes is quick. */
export const isLoaded = () => dictionary !== null;

/** Reads the dictionary into memory. Slow the first time. */
export function loadDictionary(): Dictionary {
  if (dictionary) {
    return dictionary;
  }
  const sound = new Map([...ALPHABET].map((char, i) => [char, PHONEMES[i]]));
  const byWord = new Map<string, Entry>();
  const byEnd = new Map<string, Match[]>();
  const byVowels = new Map<string, Match[]>();
  const add = (map: Map<string, Match[]>, key: string, match: Match) => {
    const list = map.get(key);
    const last = list?.[list.length - 1];
    if (!list) {
      map.set(key, [match]);
    } else if (last?.entry !== match.entry) {
      list.push(match);
    } else if (!match.weak) {
      last.weak = false;
    }
  };
  WORDS.forEach((text, part) => {
    let last = '';
    for (const line of text.split('\n')) {
      const space = line.indexOf(' ');
      const word =
        last.slice(0, line.charCodeAt(0) - 48) + line.slice(1, space);
      last = word;
      const entry: Entry = {
        word,
        level: LEVELS[part],
        pronunciations: line
          .slice(space + 1)
          .split(',')
          .map(spoken => [...spoken].map(char => sound.get(char)!)),
      };
      byWord.set(word, entry);
      for (const sounds of entry.pronunciations) {
        for (const start of stressedVowels(sounds)) {
          const end = sounds.slice(start).map(plain);
          const weak = !sounds[start].endsWith('1');
          add(byEnd, end.join(' '), {entry, weak});
          add(byVowels, end.filter(isVowel).join(' '), {entry, weak});
        }
      }
    }
  });
  dictionary = {byWord, byEnd, byVowels};
  return dictionary;
}

/** Words that rhyme with the given one, perfectly first, then less closely. */
export function findRhymes(asked: string, sound = 0): Rhymes {
  const {byWord, byEnd, byVowels} = loadDictionary();
  const word = cleanWord(asked);
  const found = lookUp(word) ?? endingLike(word, byWord);
  if (!found) {
    return {word, like: null, sounds: [], sound: 0, groups: []};
  }
  // Each way to say the word that rhymes differently.
  const ends = new Map<string, Sound[][]>();
  for (const sounds of found.pronunciations) {
    const key = rhymingPart(sounds).map(plain).join(' ');
    ends.set(key, [...(ends.get(key) ?? []), sounds]);
  }
  const isListed = (entry: Entry) =>
    entry.word !== word &&
    entry.word !== found.word &&
    !entry.word.endsWith("'s") &&
    // Letters, such as "a" said as "ay".
    entry.word.length > 1;
  const perfect = (key: string, isOther = isListed): Found[] =>
    (byEnd.get(key) ?? []).flatMap(({entry, weak}) =>
      isOther(entry)
        ? {
            entry,
            closeness: weak ? WEAK : 0,
            syllables: syllablesOf(entry, key),
          }
        : [],
    );

  // Each way to say it, with a word that rhymes with it that way. Ways without rhymes are left
  // out, unless no way has any.
  const ways = [...ends].flatMap(([key, said]) => {
    const [example] = [
      ...perfect(key),
      ...perfect(lastStressed(said[0]).map(plain).join(' ')),
    ].sort((a, b) => a.syllables - b.syllables || byCommon(a, b));
    return example ? [{said, example: `like ${example.entry.word}`}] : [];
  });
  if (ways.length === 0) {
    ways.push({said: [...ends.values()][0], example: ''});
  }
  const chosen = Math.min(Math.max(0, sound), ways.length - 1);
  const {said} = ways[chosen];
  // Words that sound the same, such as "right" for "write", are not rhymes.
  const same = new Set(said.map(sounds => sounds.map(plain).join(' ')));
  const isOther = (entry: Entry) =>
    isListed(entry) &&
    !entry.pronunciations.some(sounds => same.has(sounds.map(plain).join(' ')));

  const end = rhymingPart(said[0]).map(plain);
  const near: Found[] = [];
  const vowelKey = end.filter(isVowel).join(' ');
  for (const {entry} of byVowels.get(vowelKey) ?? []) {
    if (!isOther(entry)) {
      continue;
    }
    let best: Found | null = null;
    for (const sounds of entry.pronunciations) {
      for (const start of stressedVowels(sounds)) {
        const other = sounds.slice(start).map(plain);
        if (other.filter(isVowel).join(' ') !== vowelKey) {
          continue;
        }
        const closeness =
          closenessOf(end, other) + (sounds[start].endsWith('1') ? 0 : WEAK);
        if (closeness >= 1 && (!best || closeness < best.closeness)) {
          best = {entry, closeness, syllables: syllableCount(sounds)};
        }
      }
    }
    if (best) {
      near.push(best);
    }
  }

  const rhymes = perfect(end.join(' '), isOther);
  // For a word like "yesterday", which rhymes with "away" at its end.
  const lastEnd = lastStressed(said[0]).map(plain).join(' ');
  const endRhymes =
    lastEnd === end.join(' ')
      ? []
      : perfect(lastEnd, isOther).filter(
          r => !rhymes.some(other => other.entry === r.entry),
        );
  const listed = new Set([...rhymes, ...endRhymes].map(r => r.entry));
  const nearOnly = near.filter(r => !listed.has(r.entry));
  const groups: RhymeGroup[] = [
    {title: 'Perfect rhymes', lists: listsOf(rhymes)},
    {title: 'Rhymes with the end of the word', lists: listsOf(endRhymes)},
    {
      title: 'Near rhymes',
      lists: listsOf(nearOnly.filter(r => r.closeness < ASSONANCE)),
    },
    {
      title: 'The same vowels',
      lists: listsOf(nearOnly.filter(r => r.closeness >= ASSONANCE)),
    },
  ].filter(group => group.lists.length > 0);

  return {
    word,
    like: found.word === word ? null : found.word,
    sounds: ways.length > 1 ? ways.map(way => way.example) : [],
    sound: chosen,
    groups,
  };
}

/** A word from the dictionary, or one that is said like a word in it. */
function lookUp(word: string): Entry | null {
  const {byWord} = loadDictionary();
  const entry = byWord.get(word);
  if (entry) {
    return entry;
  }
  if (word === "i'm") {
    return {word, level: LEVELS[0], pronunciations: [['AY1', 'M']]};
  }
  if (word.endsWith("in'")) {
    // As in "runnin'", for "running".
    const full = byWord.get(word.slice(0, -1) + 'g');
    return (
      (full && {
        ...full,
        word,
        pronunciations: full.pronunciations.map(sounds =>
          sounds.map((s, i) =>
            i === sounds.length - 1 && s === 'NG' ? 'N' : s,
          ),
        ),
      }) ??
      null
    );
  }
  return (word.endsWith("'s") && byWord.get(word.slice(0, -2) + 's')) || null;
}

/**
 * How two words rhyme: "same" for one word twice, "sound" for words that sound the same, such as
 * "right" and "write", or "none". Null if one of them is not in the dictionary.
 */
export type RhymeKind = 'perfect' | 'near' | 'same' | 'sound' | 'none';

/** How closely two words rhyme, for the ways to say them that rhyme best. */
export function compareRhyme(a: string, b: string): RhymeKind | null {
  const [left, right] = [cleanWord(a), cleanWord(b)];
  if (left !== '' && left === right) {
    return 'same';
  }
  const [first, second] = [lookUp(left), lookUp(right)];
  if (!first || !second) {
    return null;
  }
  let best: RhymeKind = 'none';
  for (const one of first.pronunciations) {
    for (const other of second.pronunciations) {
      if (one.map(plain).join(' ') === other.map(plain).join(' ')) {
        return 'sound';
      }
      const closeness = Math.min(
        ...stressedVowels(one).flatMap(i =>
          stressedVowels(other).map(j =>
            endCloseness(one.slice(i), other.slice(j)),
          ),
        ),
      );
      if (closeness === 0) {
        best = 'perfect';
      } else if (
        best === 'none' &&
        (closeness < ASSONANCE || endsLike(one, other) || endsLike(other, one))
      ) {
        best = 'near';
      }
    }
  }
  return best;
}

/** As closenessOf, but ASSONANCE also for ends with other vowels. */
function endCloseness(a: Sound[], b: Sound[]): number {
  const [left, right] = [a.map(plain), b.map(plain)];
  const vowels = (sounds: Sound[]) => sounds.filter(isVowel).join(' ');
  return vowels(left) === vowels(right) ? closenessOf(left, right) : ASSONANCE;
}

/**
 * True for "melody" and "me": the first word ends in two weak syllables, and a singer makes the
 * last one strong, so that it rhymes with the strong end of the second.
 */
function endsLike(long: Sound[], short: Sound[]): boolean {
  const lastVowel = (sounds: Sound[]) =>
    sounds.reduce((last, sound, i) => (isVowel(sound) ? i : last), 0);
  const vowels = long.filter(isVowel);
  const end = (sounds: Sound[]) =>
    sounds.slice(lastVowel(sounds)).map(plain).join(' ');
  return (
    vowels.length > 2 &&
    vowels.slice(-2).every(vowel => vowel.endsWith('0')) &&
    /[12]$/.test(short[lastVowel(short)]) &&
    end(long) === end(short)
  );
}

/** The words in handwriting as it was read, as they were written, without punctuation. */
export const splitWords = (text: string): string[] =>
  text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*['’]?/g) ?? [];

/** The words in handwriting as it was read, in lower case, without punctuation. */
export function wordsIn(text: string): string[] {
  return splitWords(text).map(cleanWord);
}

/** The number of syllables in a word, or null if it is not in the dictionary. */
export function syllablesIn(asked: string): number | null {
  return stressesOf(asked)?.[0].length ?? null;
}

/**
 * The stress of each syllable for each way to say a word, the most usual first: "01" for
 * "alone". Null if the word is not in the dictionary.
 */
export function stressesOf(asked: string): string[] | null {
  const entry = lookUp(cleanWord(asked));
  return (
    (entry && [
      ...new Set(
        entry.pronunciations.map(sounds =>
          sounds
            .filter(isVowel)
            // Second stress is strong, too.
            .map(sound => (/[12]$/.test(sound) ? '1' : '0'))
            .join(''),
        ),
      ),
    ]) ??
    null
  );
}

interface Found {
  entry: Entry;
  /** 0 for a perfect rhyme, up to ASSONANCE. */
  closeness: number;
  syllables: number;
}

const ASSONANCE = 3;
// Added to the closeness of a rhyme that starts away from the main stress, as in "me" and
// "company", so that it comes after the others of its kind.
const WEAK = 0.5;
/** Without the stress. An unstressed "ih" is said like "uh", so it becomes that. */
const plain = (sound: Sound) =>
  sound === 'IH0' ? 'AH' : sound.replace(/\d$/, '');
const VOWELS = new Set(
  'AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW'.split(' '),
);
/** With or without its stress. */
const isVowel = (sound: Sound) => VOWELS.has(plain(sound));
const syllableCount = (sounds: Sound[]) => sounds.filter(isVowel).length;
const cleanWord = (word: string) =>
  word
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^[^a-z']+|[^a-z']+$/g, '');

/** Where rhyming can start: each vowel with stress, or the first if none has it. */
function stressedVowels(sounds: Sound[]): number[] {
  const stressed = sounds.flatMap((s, i) => (/[12]$/.test(s) ? [i] : []));
  if (stressed.length > 0) {
    return stressed;
  }
  const first = sounds.findIndex(isVowel);
  return first >= 0 ? [first] : [];
}

/** The sounds from the last strongly stressed vowel to the end. */
function rhymingPart(sounds: Sound[]): Sound[] {
  for (const stress of ['1', '2']) {
    for (let at = sounds.length - 1; at >= 0; at--) {
      if (sounds[at].endsWith(stress)) {
        return sounds.slice(at);
      }
    }
  }
  const first = sounds.findIndex(isVowel);
  return sounds.slice(Math.max(0, first));
}

/** The number of syllables in the way to say the word that ends in the given sounds. */
function syllablesOf(entry: Entry, end: string): number {
  const sounds =
    entry.pronunciations.find(p => p.map(plain).join(' ').endsWith(end)) ??
    entry.pronunciations[0];
  return syllableCount(sounds);
}

/** The sounds from the last vowel with any stress to the end. */
function lastStressed(sounds: Sound[]): Sound[] {
  const starts = stressedVowels(sounds);
  return sounds.slice(starts[starts.length - 1] ?? 0);
}

// Sounds that are alike, so that words that end in them almost rhyme.
const FAMILIES = [
  ['P', 'T', 'K', 'B', 'D', 'G'],
  ['F', 'TH', 'S', 'SH', 'CH', 'V', 'DH', 'Z', 'ZH', 'JH', 'HH'],
  ['M', 'N', 'NG'],
  ['L', 'R'],
  ['W', 'Y'],
];
const familyOf = new Map(
  FAMILIES.flatMap((family, i) => family.map(sound => [sound, i])),
);
const isAlike = (a: Sound, b: Sound) => familyOf.get(a) === familyOf.get(b);

/**
 * How closely two ends rhyme that have the same vowels: 0 if they are the same, 1 if the
 * consonants are alike, 2 if one has a consonant more, or ASSONANCE.
 */
function closenessOf(a: Sound[], b: Sound[]): number {
  const [left, right] = [consonantsAfterVowels(a), consonantsAfterVowels(b)];
  let worst = 0;
  left.forEach((cluster, i) => {
    worst = Math.max(worst, clusterCloseness(cluster, right[i] ?? []));
  });
  return worst;
}

function consonantsAfterVowels(sounds: Sound[]): Sound[][] {
  const clusters: Sound[][] = [];
  for (const sound of sounds) {
    if (isVowel(sound)) {
      clusters.push([]);
    } else if (clusters.length > 0) {
      clusters[clusters.length - 1].push(sound);
    }
  }
  return clusters;
}

function clusterCloseness(a: Sound[], b: Sound[]): number {
  if (a.join() === b.join()) {
    return 0;
  }
  const alike = (x: Sound[], y: Sound[]) =>
    x.length === y.length && x.every((sound, i) => isAlike(sound, y[i]));
  if (alike(a, b)) {
    return 1;
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  if (longer.length === shorter.length + 1) {
    for (let i = 0; i < longer.length; i++) {
      if (alike(shorter, [...longer.slice(0, i), ...longer.slice(i + 1)])) {
        return 2;
      }
    }
  }
  return ASSONANCE;
}

const byCommon = (a: Found, b: Found) =>
  a.closeness - b.closeness ||
  a.entry.level - b.entry.level ||
  a.entry.word.localeCompare(b.entry.word);

function listsOf(found: Found[]): WordList[] {
  const bySyllables = new Map<number, Found[]>();
  for (const item of found) {
    bySyllables.set(item.syllables, [
      ...(bySyllables.get(item.syllables) ?? []),
      item,
    ]);
  }
  return [...bySyllables.entries()]
    .sort(([a], [b]) => a - b)
    .map(([syllables, items]) => ({
      syllables,
      words: items.sort(byCommon).map(item => item.entry.word),
    }));
}

/** For a word that is not in the dictionary, a common one with the longest same ending. */
function endingLike(word: string, byWord: Map<string, Entry>): Entry | null {
  let best: Entry | null = null;
  let bestLength = 2;
  for (const entry of byWord.values()) {
    let length = 0;
    const other = entry.word;
    while (
      length < Math.min(word.length, other.length) &&
      word[word.length - 1 - length] === other[other.length - 1 - length]
    ) {
      length++;
    }
    if (
      length > bestLength ||
      (length === bestLength && best && entry.level < best.level)
    ) {
      best = entry;
      bestLength = length;
    }
  }
  return best;
}
