import {parseChord, QUALITIES, type Chord, type Quality} from './chord';
import {familyOf, isDominant, numeral, stepsFrom, tonicName} from './key';
import type {Key} from './key';
import {chordKey} from './shapes';
import {noteAt, positionOf} from './transpose';

export interface Idea {
  chord: Chord;
  /** What it is in the key, such as "V7". */
  role: string;
  /** What it does, in a few words. */
  why: string;
}

export interface IdeaGroup {
  title: string;
  ideas: Idea[];
}

/** A chord by its distance from the tonic in semitones. */
type Degree = [steps: number, quality: Quality];

// The chords of each key. Minor keys mostly use the major chord on the fifth, too.
const IN_KEY: Record<'major' | 'minor', Degree[]> = {
  major: [
    [0, ''],
    [2, 'm'],
    [4, 'm'],
    [5, ''],
    [7, ''],
    [9, 'm'],
    [11, 'dim'],
  ],
  minor: [
    [0, 'm'],
    [2, 'dim'],
    [3, ''],
    [5, 'm'],
    [7, 'm'],
    [7, ''],
    [8, ''],
    [10, ''],
  ],
};

// Which chords of the key tend to follow each one, with the most usual first. The numbers
// are semitones above the tonic.
const FOLLOWS: Record<'major' | 'minor', Record<number, number[]>> = {
  major: {
    0: [5, 7, 9, 2, 4],
    2: [7, 5, 0, 9, 4],
    4: [9, 5, 2, 0, 7],
    5: [0, 7, 2, 9, 4],
    7: [0, 9, 5, 2, 4],
    9: [5, 2, 7, 4, 0],
    11: [0, 4, 9, 5, 7],
  },
  minor: {
    0: [8, 5, 10, 3, 7],
    2: [7, 0, 10, 5, 8],
    3: [8, 10, 5, 0, 7],
    5: [0, 7, 10, 8, 3],
    7: [0, 8, 5, 3, 10],
    8: [10, 3, 5, 0, 7],
    10: [0, 3, 8, 5, 7],
  },
};

// The chords that a seventh chord can lead to, with the most usual first.
const TARGETS: Record<'major' | 'minor', Degree[]> = {
  major: [
    [7, ''],
    [9, 'm'],
    [5, ''],
    [2, 'm'],
  ],
  minor: [
    [5, 'm'],
    [3, ''],
    [8, ''],
    [10, ''],
  ],
};

const BORROWED: Record<'major' | 'minor', [...Degree, string][]> = {
  major: [
    [5, 'm', 'wistful, often before the home chord'],
    [10, '', 'a rock sound'],
    [8, '', 'dramatic'],
    [3, '', 'bold and dark'],
  ],
  minor: [
    [5, '', 'brighter than the usual minor chord'],
    [1, '', 'dark and tense'],
    [0, '', 'a bright ending'],
  ],
};

const COLORS: Record<'major' | 'minor' | 'dim', [Quality, string][]> = {
  major: [
    ['', 'simpler'],
    ['maj7', 'softer'],
    ['7', 'bluesy, wants to move on'],
    ['add9', 'richer'],
    ['6', 'sweeter'],
    ['sus2', 'open'],
    ['sus4', 'tense, often before the plain chord'],
  ],
  minor: [
    ['m', 'simpler'],
    ['m7', 'softer'],
    ['m(add9)', 'richer'],
    ['sus2', 'open'],
    ['sus4', 'tense, often before the plain chord'],
  ],
  dim: [
    ['dim', 'simpler'],
    ['m7b5', 'softer'],
    ['dim7', 'more tense'],
  ],
};

const SCALE = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

// How far each note is from the tonic in fifths, by semitones. This gives the usual names,
// such as Bb and not A# in C.
const FIFTHS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

const modeOf = (key: Key) => (key.minor ? 'minor' : 'major');

/** Makes ideas for a key. `song` decides between names such as F# and Gb. */
function ideasIn(key: Key, song: Chord[]) {
  const tonic = positionOf(tonicName(key, song));
  const chordAt = ([steps, quality]: Degree) =>
    parseChord(noteAt(tonic + FIFTHS[((steps % 12) + 12) % 12]) + quality)!;
  const idea = (degree: Degree, why: string): Idea => {
    const chord = chordAt(degree);
    return {chord, role: numeral(chord, key), why};
  };
  return {chordAt, idea};
}

/** Chords that can follow the last one. */
export function nextChords(last: Chord, key: Key, song: Chord[]): IdeaGroup[] {
  const mode = modeOf(key);
  const {chordAt, idea} = ideasIn(key, song);
  const steps = stepsFrom(key, last);
  // A chord from another key mostly goes a fourth up, like a dominant, or home.
  const order = FOLLOWS[mode][steps] ?? [(steps + 5) % 12, 0, 5, 7, 9, 8, 10];
  const isSus = last.quality.includes('sus');
  const rank = ([s]: Degree) => {
    if (isSus && s === steps) {
      return -1;
    }
    const i = order.indexOf(s);
    return i < 0 ? order.length : i;
  };
  const isLast = ({chord}: Idea) =>
    chord.root === last.root &&
    (chordKey(chord) === chordKey(last) ||
      (familyOf(chord) === familyOf(last) && !isDominant(chord)));
  const inKey = [...IN_KEY[mode]]
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        // The major chord on the fifth leads home more strongly.
        Number(familyOf(chordAt(b)) === 'major') -
          Number(familyOf(chordAt(a)) === 'major'),
    )
    .map(degree =>
      idea(
        degree,
        degree[0] === 0
          ? 'home'
          : isSus && degree[0] === steps
          ? 'resolves the last chord'
          : '',
      ),
    );
  return withoutRepeats(
    [
      {title: 'In the key, with the most usual first', ideas: inKey},
      {
        title: 'To lead to another chord',
        ideas: TARGETS[mode].map(target =>
          idea([target[0] + 7, '7'], `leads to ${chordAt(target).name}`),
        ),
      },
      {
        title: 'For a surprise',
        ideas: BORROWED[mode].map(([s, quality, why]) =>
          idea([s, quality], why),
        ),
      },
    ],
    isLast,
  );
}

/** Chords that can take the place of this one. */
export function substitutes(
  chord: Chord,
  key: Key,
  song: Chord[],
): IdeaGroup[] {
  const mode = modeOf(key);
  const {idea} = ideasIn(key, song);
  const steps = stepsFrom(key, chord);
  const inScale = (note: number) =>
    SCALE[mode].includes((note - key.tonic + 24) % 12);
  const family = familyOf(chord);
  const third =
    family !== 'open'
      ? family
      : inScale(chord.root + 4) || !inScale(chord.root + 3)
      ? 'major'
      : 'minor';

  // The same root, so also the same spelling as in the note.
  const root = /^[A-G][#b]?/.exec(chord.name)![0];
  const variant = (quality: Quality, why: string): Idea => {
    const other = parseChord(root + quality)!;
    return {chord: other, role: numeral(other, key), why};
  };
  const triad = QUALITIES[COLORS[third][0][0]].notes;
  const colors = COLORS[third]
    .filter(([quality]) =>
      QUALITIES[quality].notes.every(
        note => triad.includes(note) || inScale(chord.root + note),
      ),
    )
    .map(([quality, why]) => variant(quality, why));

  const notesOf = ({root: from, quality}: Chord) =>
    QUALITIES[quality].notes.map(note => (from + note) % 12);
  const own = new Set(triad.map(note => (chord.root + note) % 12));
  const related = IN_KEY[mode]
    .map(degree => idea(degree, 'shares two notes'))
    .filter(
      other =>
        other.chord.root !== chord.root &&
        notesOf(other.chord).filter(note => own.has(note)).length === 2,
    );
  const others = [...related];
  if (third === 'major') {
    others.push(variant('m', 'darker'));
  } else if (third === 'minor') {
    others.push(variant('', 'brighter'));
  }
  if (isDominant(chord) || (steps === 7 && third === 'major')) {
    // It has the same two notes that want to move on.
    others.push(idea([steps + 6, '7'], 'jazzy, slides down a semitone'));
  }
  return withoutRepeats(
    [
      {title: 'The same chord with another color', ideas: colors},
      {title: 'Another chord', ideas: others},
    ],
    other => chordKey(other.chord) === chordKey(chord),
  );
}

/** Leaves out ideas that came up before, and groups that are empty then. */
function withoutRepeats(
  groups: IdeaGroup[],
  isUnwanted: (idea: Idea) => boolean,
): IdeaGroup[] {
  const seen = new Set<string>();
  return groups
    .map(({title, ideas}) => ({
      title,
      ideas: ideas.filter(idea => {
        const id = chordKey(idea.chord);
        const isNew = !seen.has(id) && !isUnwanted(idea);
        seen.add(id);
        return isNew;
      }),
    }))
    .filter(group => group.ideas.length > 0);
}
