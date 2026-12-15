import {parseChord} from './chord';
import {compareRhyme, type RhymeKind} from './rhymes';
import type {Target} from './syllables';

/** A pattern for the lines of a verse, such as a limerick. */
export interface Form {
  /** Saved with each note that uses the form, so it must not change. */
  id: string;
  name: string;
  /** One or two sentences about it, or null for a form of the user. */
  about: string | null;
  /** The syllables of each line. The lines after the last one start again at the first. */
  lines: Target[];
  /** A letter for each line, where the same letter means a rhyme. */
  rhyme: string | null;
  /** The usual stress, for forms that depend on it. */
  rhythm: string | null;
}

export interface FormGroup {
  title: string;
  forms: Form[];
}

const OWN = 'own:';
export const isOwn = (form: Form) => form.id.startsWith(OWN);

const feet = (foot: string, count: number) => Array(count).fill(foot).join(' ');
const iambs = (count: number) => feet('da DUM', count);

const built = (
  id: string,
  name: string,
  pattern: string,
  rhyme: string | null,
  rhythm: string | null,
  about: string,
): Form => ({id, name, about, lines: readPattern(pattern)!, rhyme, rhythm});

/** The forms that come with Maestro. */
export const formGroups = (): FormGroup[] => [
  {
    title: 'Songs and hymns',
    forms: [
      built(
        'common',
        'Common meter',
        '8-6-8-6',
        'ABAB',
        `${iambs(4)}, then ${iambs(3)}`,
        'The pattern of many hymns, such as “Amazing Grace”. Long and short lines take turns.',
      ),
      built(
        'ballad',
        'Ballad stanza',
        '7:10-5:7-7:10-5:7',
        'ABCB',
        `${iambs(4)}, then ${iambs(3)}`,
        'For songs that tell a story. Like common meter, but looser, and only the short lines need to rhyme.',
      ),
      built(
        'long',
        'Long meter',
        '8-8-8-8',
        'ABAB',
        iambs(4),
        'Four lines of the same length, for a calm and even verse.',
      ),
      built(
        'short',
        'Short meter',
        '6-6-8-6',
        'ABAB',
        `${iambs(3)}, with a fourth da DUM in the third line`,
        'Three short lines, with a longer one before the last.',
      ),
    ],
  },
  {
    title: 'Lines of one length',
    forms: [
      built(
        'pentameter',
        'Iambic pentameter',
        '10:11',
        null,
        iambs(5),
        'Five steps of a weak and a strong syllable, as in much of Shakespeare. A line may end with one more weak syllable.',
      ),
      built(
        'tetrameter',
        'Iambic tetrameter',
        '8:9',
        null,
        iambs(4),
        'Four steps of a weak and a strong syllable, which suits many songs. A line may end with one more weak syllable.',
      ),
      built(
        'trimeter',
        'Iambic trimeter',
        '6:7',
        null,
        iambs(3),
        'Three steps of a weak and a strong syllable, for short, light lines. A line may end with one more weak syllable.',
      ),
    ],
  },
  {
    title: 'Poems',
    forms: [
      built(
        'haiku',
        'Haiku',
        '5-7-5',
        null,
        null,
        'A short Japanese form, often about nature and a single moment. Japanese counts sounds that are shorter than English syllables, so many English haiku are shorter than this.',
      ),
      built(
        'tanka',
        'Tanka',
        '5-7-5-7-7',
        null,
        null,
        'An older Japanese form, like a haiku with two more lines, which often turn to a feeling.',
      ),
      built(
        'limerick',
        'Limerick',
        '7:10-7:10-5:7-5:7-7:10',
        'AABBA',
        `${feet(
          'da da DUM',
          3,
        )}, or two of them in the short lines. The first da is often left out`,
        'A funny poem of five lines. The rhythm matters more than the exact number of syllables.',
      ),
      built(
        'sonnet',
        'Shakespearean sonnet',
        Array(14).fill('10:11').join('-'),
        'ABABCDCDEFEFGG',
        iambs(5),
        'Three groups of four lines, and two lines at the end that rhyme and often bring a surprise.',
      ),
    ],
  },
];

const MAX_LINES = 20;
const MAX_SYLLABLES = 30;

/** Reads a pattern such as "8-6-8-6" or "7:9-6", or returns null if it is not one. */
export function readPattern(text: string): Target[] | null {
  const lines = text
    .replace(/\s/g, '')
    .split(/[-–—]/)
    .map(part => {
      const match = /^(\d{1,2})(?::(\d{1,2}))?$/.exec(part);
      const min = Number(match?.[1]);
      const max = Number(match?.[2] ?? match?.[1]);
      return match && min >= 1 && min <= max && max <= MAX_SYLLABLES
        ? {min, max}
        : null;
    });
  return lines.length <= MAX_LINES && lines.every(line => line !== null)
    ? (lines as Target[])
    : null;
}

const patternOf = (lines: Target[]) =>
  lines
    .map(({min, max}) => (min === max ? `${min}` : `${min}:${max}`))
    .join('-');

/** The pattern for people, as in "8-6-8-6, rhyming ABAB". */
export function patternText({lines, rhyme}: Form): string {
  const isRange = lines.some(line => line.min !== line.max);
  const same = lines.every(
    line => line.min === lines[0].min && line.max === lines[0].max,
  );
  const numbers = lines.map(({min, max}) =>
    min === max ? `${min}` : `${min}–${max}`,
  );
  const pattern =
    lines.length === 1
      ? `${numbers[0]} in every line`
      : same && lines.length > 5
      ? `${lines.length} lines of ${numbers[0]}`
      : numbers.join(isRange ? ', ' : '-');
  return rhyme ? `${pattern}, rhyming ${rhyme}` : pattern;
}

// Names become part of a folder name, which can have 255 bytes.
const MAX_SAVED = 240;

/** Makes a form of the user from what was typed, or throws with what to fix. */
export function makeForm(
  name: string,
  pattern: string,
  rhyme: string,
  others: Form[],
): Form {
  const cleanName = name.replace(/\s+/g, ' ').trim();
  if (!cleanName) {
    throw new Error('Give the form a name.');
  }
  // Without regard to case, because folder names may not differ by that alone.
  if (others.some(f => f.name.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error(
      `There is already a form called “${cleanName}”. Choose another name.`,
    );
  }
  const lines = readPattern(pattern);
  if (!lines) {
    throw new Error(
      `Type the syllables of each line with dashes between them, such as 8-6-8-6, or 7:9-6 for a line of 7 to 9. A line can have 1 to ${MAX_SYLLABLES} syllables, and a form up to ${MAX_LINES} lines.`,
    );
  }
  const letters = rhyme.replace(/\s/g, '').toUpperCase();
  if (letters && !/^[A-Z]+$/.test(letters)) {
    throw new Error('Type the rhymes as letters only, such as ABAB.');
  }
  if (letters && letters.length !== lines.length) {
    throw new Error(
      `The rhymes need one letter for each line, so ${lines.length} in all, but there are ${letters.length}.`,
    );
  }
  const form: Form = {
    id: OWN + cleanName,
    name: cleanName,
    about: null,
    lines,
    rhyme: letters || null,
    rhythm: null,
  };
  if (
    encodeURIComponent(form.id + valueOf(form)).replace(/\*/g, '%2A').length >
    MAX_SAVED
  ) {
    throw new Error('This is too long to save. Choose a shorter name.');
  }
  return form;
}

/** How a form of the user is saved. Its id is the name of the setting. */
export const valueOf = ({lines, rhyme}: Form) =>
  `${patternOf(lines)} ${rhyme ?? ''}`.trim();

/** The forms of the user among the settings for all notes, by name. */
export function ownForms(settings: ReadonlyMap<string, string>): Form[] {
  return [...settings]
    .flatMap(([id, value]): Form[] => {
      const [pattern, rhyme = null] = value.split(' ');
      const lines = readPattern(pattern);
      return id.startsWith(OWN) && lines
        ? [
            {
              id,
              name: id.slice(OWN.length),
              about: null,
              lines,
              rhyme,
              rhythm: null,
            },
          ]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The target of each line, or null for those left out, which do not use up a line of the form.
 * The first line counts as line `start` of the form, from 0.
 */
export function targetsFor(
  form: Form,
  leftOut: boolean[],
  start: number,
): (Target | null)[] {
  let at = start;
  return leftOut.map(out =>
    out ? null : form.lines[at++ % form.lines.length],
  );
}

export interface LineRhyme {
  /** As in the rhyme scheme. */
  letter: string;
  /** How it rhymes with an earlier line that has the same letter, if there is one. */
  match: {
    /** Null if one of the words is not in the dictionary. */
    kind: RhymeKind | null;
    /** The last word of the earlier line. */
    word: string;
  } | null;
}

// From the best. A word that is not known may rhyme, so that is better than one that does not.
const BEST: (RhymeKind | null)[] = [
  'perfect',
  'near',
  'same',
  'sound',
  null,
  'none',
];

/**
 * How the ends of the lines rhyme, with null for lines that are left out, or for all if the form
 * has no rhymes. Each line is compared with the earlier ones in the same verse, and the best rhyme
 * counts. The last word is null for a line that could not be read, which keeps its place.
 */
export function rhymesOf(
  form: Form,
  lines: {lastWord: string | null; leftOut: boolean}[],
  start: number,
): (LineRhyme | null)[] {
  const {rhyme} = form;
  if (!rhyme) {
    return lines.map(() => null);
  }
  let at = start;
  // The last words of the verse so far, by letter.
  let ends = new Map<string, string[]>();
  return lines.map(({lastWord, leftOut}) => {
    if (leftOut) {
      return null;
    }
    const place = at++ % rhyme.length;
    if (place === 0) {
      ends = new Map();
    }
    const letter = rhyme[place];
    const earlier = ends.get(letter) ?? [];
    if (lastWord === null) {
      return {letter, match: null};
    }
    ends.set(letter, [...earlier, lastWord]);
    const [match = null] = earlier
      .map(word => ({word, kind: compareRhyme(lastWord, word)}))
      .sort((a, b) => BEST.indexOf(a.kind) - BEST.indexOf(b.kind));
    return {letter, match};
  });
}

/** True for a line of chord names, as written above lyrics. */
export function isChordLine(text: string): boolean {
  const names = text.split(/[\s|]+/).filter(Boolean);
  return names.length > 0 && names.every(name => parseChord(name) !== null);
}
