import {emptyBar, newId, type Bar, type Sequence} from './sequence';
import {
  barsOf,
  kindOf,
  lineOf,
  textOfLine,
  withBarLines,
  type SongLine,
} from './song';

// How people write the names of the parts of a song, without spaces and in small letters.
const NAMES: Record<string, string[]> = {
  Intro: ['intro', 'introduction', 'in'],
  Verse: ['verse', 'vers', 'ver', 'vs'],
  'Pre-Chorus': ['prechorus', 'prech', 'prechor', 'pre', 'pc'],
  Chorus: ['chorus', 'chor', 'cho', 'ch'],
  'Post-Chorus': ['postchorus', 'postch', 'postchor', 'post'],
  Refrain: ['refrain'],
  Bridge: ['bridge', 'brdg', 'bdg', 'brg', 'br'],
  'Middle 8': ['middle8', 'middleeight', 'mid8', 'm8'],
  Interlude: ['interlude'],
  Instrumental: ['instrumental', 'instr', 'inst'],
  Solo: ['solo', 'guitarsolo', 'pianosolo'],
  Break: ['break'],
  Breakdown: ['breakdown'],
  Hook: ['hook'],
  Riff: ['riff'],
  Turnaround: ['turnaround'],
  Tag: ['tag'],
  Coda: ['coda'],
  Ending: ['ending'],
  Outro: ['outro', 'out'],
};
const byText = new Map(
  Object.entries(NAMES).flatMap(([name, texts]) =>
    texts.map(text => [text, name] as const),
  ),
);

// Also what handwriting recognition makes of 1 and 2, and Roman numerals.
const NUMBERS: Record<string, number> = {
  ...{one: 1, i: 1, l: 1, '|': 1, first: 1},
  ...{two: 2, ii: 2, ll: 2, '||': 2, z: 2, second: 2},
  ...{three: 3, iii: 3, lll: 3, '|||': 3, third: 3},
  ...{four: 4, iv: 4, fourth: 4, five: 5, v: 5, fifth: 5, six: 6, vi: 6},
};

// A longer name counts with one wrong letter. Shorter ones would be too many other words.
const LONG_NAME = 5;

/**
 * The name of a part of a song, such as "Verse 2" for "V2", "2nd verse" or "[VERSE 2]". Null
 * if the text is something else, or has more than the name in it.
 */
export function sectionName(text: string): string | null {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z0-9|×]+/g, ' ')
    .trim()
    // How often it is played.
    .replace(/\s*(\b[x×] ?\d+|\b\d+ ?[x×])$/, '')
    .trim();
  // Such as "Middle 8", where the number is not which one it is.
  const exact = byText.get(clean.replace(/ /g, ''));
  if (exact) {
    return exact;
  }
  const before =
    /^(?:(\d{1,2}) ?(?:st|nd|rd|th)|(first|second|third|fourth|fifth)) (.+)$/.exec(
      clean,
    );
  const after =
    /^(.*?[a-z]) ?(\d{1,2}|\|{1,3})$/.exec(clean) ??
    /^(.+) ([a-z]+)$/.exec(clean) ??
    // A V with a number right after it, which looks like a letter.
    /^(v)([lzi|])$/.exec(clean);
  const [title, digits] = before
    ? [before[3], before[1] ?? before[2]]
    : after
    ? [after[1], after[2]]
    : [clean, ''];
  const number = /^\d+$/.test(digits) ? Number(digits) : NUMBERS[digits];
  if (!number) {
    return nameOf(clean);
  }
  // Without a number, a V is more likely a tick.
  const name = title === 'v' ? 'Verse' : nameOf(title);
  return name && `${name} ${number}`;
}

/**
 * Divides text that starts with the name of a section and goes on with the next line, as when
 * two lines are so close that they were read as one: "OutroHere we are". Null if it does not.
 */
export function splitName(text: string): {name: string; rest: string} | null {
  const match =
    /^([^\n]+)\n([^]+)$/.exec(text.trim()) ??
    // A space would not be enough, because a line can start with "Break My".
    /^(.*?[a-z0-9:.)\]])(?=[A-Z])(.+)$/.exec(text.trim());
  const name = match && sectionName(match[1]);
  return name ? {name, rest: match[2].trim()} : null;
}

function nameOf(text: string): string | null {
  const letters = text.replace(/ /g, '');
  const exact = byText.get(letters);
  if (exact || letters.length < LONG_NAME) {
    return exact ?? null;
  }
  const similar = [...byText.keys()].find(
    name =>
      name.length >= LONG_NAME &&
      name[0] === letters[0] &&
      differsByOne(name, letters),
  );
  return similar ? byText.get(similar)! : null;
}

/** True if one letter is wrong, missing or too many. */
function differsByOne(a: string, b: string): boolean {
  let start = 0;
  while (start < a.length && a[start] === b[start]) {
    start++;
  }
  const restOfA = a.slice(start);
  const restOfB = b.slice(start);
  return (
    restOfA.slice(1) === restOfB.slice(1) ||
    restOfA.slice(1) === restOfB ||
    restOfA === restOfB.slice(1)
  );
}

/** What a line that the user typed or divided is: a name, chords or lyrics. */
function guessLine(
  text: string,
  boxes: {left: number; right: number}[],
): SongLine {
  const name = sectionName(text);
  if (name !== null && !text.includes('|')) {
    return nameLine(text.trim(), {
      left: Math.min(...boxes.map(box => box.left)),
      right: Math.max(...boxes.map(box => box.right)),
    });
  }
  return lineOf(kindOf(text.split(/\s+/)), text, boxes);
}

/**
 * Divides a line where the user started new lines in its text. Each part keeps the places of
 * its words if their number did not change, and is guessed again as a name, chords or lyrics.
 */
export function splitLine(line: SongLine, text: string): SongLine[] {
  const parts = text
    .split('\n')
    .map(part => part.trim())
    .filter(Boolean);
  const boxes = withBarLines(line);
  const counts = parts.map(part => part.split(/\s+/).length);
  const isSame = counts.reduce((a, b) => a + b, 0) === boxes.length;
  let from = 0;
  return parts.map((part, i) => {
    const own = isSame ? boxes.slice(from, from + counts[i]) : boxes;
    from += counts[i];
    return guessLine(part, own.length > 0 ? own : [{left: 0, right: 1}]);
  });
}

/**
 * One line from two, with the words of the second after those of the first. A name of a
 * section takes the kind of the other line.
 */
export function joinLines(first: SongLine, second: SongLine): SongLine {
  const [a, b] = [withBarLines(first), withBarLines(second)];
  const end = Math.max(...a.map(item => item.right));
  const start = Math.min(...b.map(item => item.left));
  // Two lines under each other would mix their words.
  const shift = b.length && a.length && start < end ? end - start + 1 : 0;
  const boxes = [
    ...a,
    ...b.map(item => ({left: item.left + shift, right: item.right + shift})),
  ];
  const kind = first.isName ? second.kind : first.kind;
  return lineOf(
    kind,
    `${textOfLine(first)} ${textOfLine(second)}`.trim(),
    boxes,
  );
}

/** A line with the name of a section. `box` is where it is on the page. */
export const nameLine = (
  name: string,
  box: {left: number; right: number},
): SongLine => ({...lineOf('lyrics', name, [box]), isName: true});

/** The names of the sections in these lines, each once. */
export const namesIn = (lines: SongLine[]): string[] => [
  ...new Set(lines.filter(line => line.isName).map(nameOfLine)),
];

// As long as a name that the user can type.
const nameOfLine = (line: SongLine) => textOfLine(line).slice(0, 60);

export interface Section {
  name: string;
  lines: SongLine[];
}

/**
 * Divides lines at the names of sections. What comes before the first one, such as the title,
 * is left out. So is a name without lines if the same one is there with lines or before,
 * because that only says that the part is played again.
 */
export function sectionsIn(lines: SongLine[]): Section[] {
  const sections: Section[] = [];
  for (const line of lines) {
    if (line.isName) {
      sections.push({name: nameOfLine(line), lines: []});
    } else {
      sections[sections.length - 1]?.lines.push(line);
    }
  }
  return sections.filter(
    (section, i) =>
      section.lines.length > 0 ||
      !sections.some(
        (other, j) =>
          other.name === section.name && (other.lines.length > 0 || j < i),
      ),
  );
}

/** A sequence for each section, with names that the others do not have. */
export function sequencesFrom(
  lines: SongLine[],
  timeSignature: string,
  old: Sequence[],
): Sequence[] {
  const made: Sequence[] = [];
  for (const section of sectionsIn(lines)) {
    const all = [...old, ...made];
    const bars: Bar[] = barsOf(section.lines, timeSignature);
    made.push({
      id: newId(all),
      name: freeName(section.name, all),
      timeSignature,
      bars: bars.length > 0 ? bars : [emptyBar(timeSignature)],
    });
  }
  return made;
}

function freeName(name: string, others: {name: string}[]): string {
  const isTaken = (text: string) => others.some(other => other.name === text);
  let free = name;
  for (let i = 2; isTaken(free); i++) {
    free = `${name} (${i})`;
  }
  return free;
}
