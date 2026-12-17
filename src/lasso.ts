import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
  type Rect,
} from 'sn-plugin-lib';
import {findBarLines, isLine, isUpright, splitAtLines} from './barLines';
import {boundsOf, typicalHeight} from './bounds';
import {readHandwritten, type Reading} from './chord';
import {groupWords, joinMarks, rowsOf, type Group} from './groups';
import {ensurePermission, FILE_READ} from './permissions';
import {nameLine, sectionName, splitName} from './sections';
import {kindOf, lineOf, type SongLine} from './song';

const READ_TIMEOUT_MS = 15000;
// Bar lines, rhythm slashes and the like.
const SEPARATOR = /^[|/\\\-–—.,:;'`_()[\]{}!lI1]*$/;

export interface Pen {
  type: number;
  color: number;
  thickness: number;
}

export interface Target {
  notePath: string;
  page: number;
  pageSize: {width: number; height: number};
  /** The layer and pen of the first selected stroke. */
  layer: number;
  pen: Pen;
  /** The typical height of a letter in pixels. */
  writingHeight: number;
}

export interface Word extends Reading {
  box: Group['box'];
  strokes: Point[][];
  /** What the handwriting recognition returned, or null if it failed. */
  raw: string | null;
}

/** A line of the selection, for the lyric tools. */
export interface Line {
  /** As the handwriting recognition read it, or null if that failed. */
  text: string | null;
  /** True for a line of chord names, which is not sung. */
  isChords: boolean;
  /** The strokes of each word, as far as the gaps show. */
  words: Point[][][];
}

/** The selection as lines from top to bottom. */
export interface ReadLines {
  lines: Line[];
  target: Target;
  /** Of all lines together. */
  strokes: Point[][];
}

export interface Selection extends ReadLines {
  /** The chord names, without the words of lines with lyrics. */
  words: Word[];
  /** Also those of the lyrics, as far as they were read one by one. */
  allWords: Word[];
  /** The same lines as chords and lyrics, for a sequence. */
  songLines: SongLine[];
}

// After this many words that are no chords, a line is read as a whole, which is faster.
const ENOUGH_WORDS = 3;

/** True for a chord name, as opposed to "a" and "am", which are words, too. */
const isChordName = ({chord, raw}: Word) =>
  chord !== null && !/^(a|am)$/.test(raw?.trim() ?? '');

/** Returns the result of an SDK call, or throws with the SDK's error message. */
export function unwrap<T>(response: unknown, action: string): T {
  const r = response as {
    success?: boolean;
    result?: T;
    error?: {code?: number; message?: string};
  } | null;
  if (!r?.success || r.result == null) {
    throw new Error(
      `${action} failed: ${r?.error?.message ?? 'no details'} (${
        r?.error?.code ?? '?'
      })`,
    );
  }
  return r.result;
}

/** The note that is open now. */
export async function openNotePath(): Promise<string> {
  await ensurePermission(
    FILE_READ,
    'Maestro needs this to read your selection and to find the songs of your note.',
  );
  return unwrap<string>(
    await PluginCommAPI.getCurrentFilePath(),
    'Reading the note path',
  );
}

/**
 * Reads the lassoed handwriting with Supernote's own recognition: chord names word by word,
 * and lyrics line by line. Returns null if no handwriting is selected. `isExpected` is for when
 * there should be a selection: then it throws if the SDK cannot get one.
 */
export async function readSelection(
  isExpected = true,
): Promise<Selection | null> {
  return readAll(
    await openLasso(
      'Maestro needs this to read the handwriting you select.',
      isExpected,
    ),
  );
}

/** Reads all handwriting on the open page, as chords, lyrics and names of sections. */
export async function readPageLines(): Promise<SongLine[]> {
  return (await readAll(await openWholePage()))?.songLines ?? [];
}

// The name of a section has at most this many words, such as "Verse 1 (x2)".
const NAME_WORDS = 4;

/**
 * Looks for names of sections on the open page, such as "Chorus". It reads only short lines
 * and what is marked, which is much faster than reading everything.
 */
export async function findSectionNames(): Promise<string[]> {
  const {elements, pageSize} = await openWholePage();
  try {
    const layout = await layOut(elements);
    const names: string[] = [];
    for (const row of layout?.rows ?? []) {
      const marked = row.filter(layout!.isMarked);
      const group = marked.length > 0 ? marked : row;
      if (group.length <= NAME_WORDS) {
        const name = await readName(group, layout!.written, pageSize);
        if (name) {
          names.push(name);
        }
      }
    }
    return [...new Set(names)];
  } finally {
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}

/** The name of a section if these words are one, and nothing else. */
async function readName(
  groups: Group[],
  written: Element[],
  pageSize: Target['pageSize'],
): Promise<string | null> {
  try {
    return sectionName(
      await recognize(
        groups.flatMap(group => group.strokes).map(i => written[i]),
        pageSize,
      ),
    );
  } catch (e) {
    console.warn('Reading the name of a section failed', e);
    return null;
  }
}

const MARKER = 11;

/**
 * Tells the marker that the user put over or under handwriting from writing. It would join
 * the words, and recognition would read it as a part of them.
 */
function findHighlights(written: Element[], strokes: Point[][]): boolean[] {
  const isMarker = written.map(({stroke}) => stroke!.penType === MARKER);
  const ink = strokes.filter((_, i) => !isMarker[i]);
  if (ink.length === 0 || ink.length === strokes.length) {
    return strokes.map(() => false);
  }
  const height = typicalHeight(ink);
  const boxes = ink.map(stroke => boundsOf([stroke]));
  return strokes.map((stroke, i) => {
    const mark = boundsOf([stroke]);
    return (
      isMarker[i] &&
      // Wider than a letter.
      mark.right - mark.left > 1.5 * height &&
      boxes.some(box => isIn(box, grow(mark, height / 2)))
    );
  });
}

/** Its points are in the middle of a thick line. */
const grow = ({left, top, right, bottom}: Rect, by: number): Rect => ({
  left: left - by,
  top: top - by,
  right: right + by,
  bottom: bottom + by,
});

/** True if the middle of a box is in an area. */
const isIn = (box: Rect, area: Rect) => {
  const x = (box.left + box.right) / 2;
  const y = (box.top + box.bottom) / 2;
  return x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
};

/** Divides handwriting into words and lines. Returns null if there is none. */
async function layOut(elements: Element[]) {
  const all = await strokesIn(elements);
  if (all.strokes.length === 0) {
    return null;
  }
  const isHighlight = findHighlights(all.written, all.strokes);
  const written = all.written.filter((_, i) => !isHighlight[i]);
  const strokes = all.strokes.filter((_, i) => !isHighlight[i]);

  const {isBarLine, height} = findBarLines(strokes);
  const longLines = strokes
    .filter((_, i) => isBarLine[i])
    .map(stroke => boundsOf([stroke]));
  // Without those lines, which would join the chords and the lyrics.
  const rest = strokes.flatMap((_, i) => (isBarLine[i] ? [] : i));
  const groups = groupWords(
    rest.map(i => strokes[i]),
    height,
  ).map(group => ({
    ...group,
    strokes: group.strokes.map(i => rest[i]),
  }));

  // Headings of the Supernote, and what the user highlighted.
  const marks = [
    ...all.strokes
      .filter((_, i) => isHighlight[i])
      .map(stroke => grow(boundsOf([stroke]), height / 2)),
    ...elements.flatMap(({title}) =>
      title
        ? {
            left: title.X,
            top: title.Y,
            right: title.X + title.width,
            bottom: title.Y + title.height,
          }
        : [],
    ),
  ];
  return {
    written,
    strokes,
    /** With the highlights. */
    allStrokes: all.strokes,
    height,
    longLines,
    rows: rowsOf(joinMarks(groups, height)),
    isMarked: ({box}: Group) => marks.some(mark => isIn(box, mark)),
  };
}

interface OpenPage extends Pick<Target, 'notePath' | 'page' | 'pageSize'> {
  elements: Element[];
}

/** Reads the handwriting among the elements, and releases them. */
async function readAll({
  notePath,
  page,
  pageSize,
  elements,
}: OpenPage): Promise<Selection | null> {
  try {
    const layout = await layOut(elements);
    if (!layout) {
      return null;
    }
    const {written, strokes, height, longLines, isMarked} = layout;

    /** The chords in a group that also has bar lines, or null if it is something else. */
    const readBetweenLines = async (group: Group) => {
      const split = splitAtLines(
        group.strokes.map(i => strokes[i]),
        height,
      );
      if (!split) {
        return null;
      }
      const found: Word[] = [];
      for (const part of split.parts) {
        const positions = part.map(i => group.strokes[i]);
        const raw = await recognize(
          positions.map(i => written[i]),
          pageSize,
        );
        const reading = readHandwritten(raw);
        if (!reading.chord) {
          return null;
        }
        const own = positions.map(i => strokes[i]);
        found.push({box: boundsOf(own), strokes: own, raw, ...reading});
      }
      return found.length > 0 ? {found, lines: split.lines} : null;
    };

    const allWords: Word[] = [];
    const words: Word[] = [];
    const lines: Line[] = [];
    const songLines: SongLine[] = [];
    const addName = (name: string, groups: Group[]) => {
      const box = boundsOf(
        groups.flatMap(group => group.strokes.map(i => strokes[i])),
      );
      songLines.push(nameLine(name, box));
      lines.push({
        text: name,
        isChords: false,
        words: groups.map(group => group.strokes.map(i => strokes[i])),
      });
    };
    for (const wholeRow of layout.rows) {
      let row = wholeRow;
      const marked = row.filter(isMarked);
      if (marked.length > 0 && marked.length <= NAME_WORDS) {
        const name = await readName(marked, written, pageSize);
        if (name) {
          addName(name, marked);
          // There can be chords or lyrics next to it.
          row = row.filter(group => !marked.includes(group));
          if (row.length === 0) {
            continue;
          }
        }
      }
      const found: Word[] = [];
      // Also those that look like a bar line, such as the 1 of "V 1".
      const allRaws: string[] = [];
      const top = Math.min(...row.map(group => group.box.top));
      const bottom = Math.max(...row.map(group => group.box.bottom));
      const barLines = longLines
        .filter(box => box.top < bottom && box.bottom > top)
        .map(box => (box.left + box.right) / 2);
      const longOnes = [...barLines];
      const inkOfWords = row.map(group => group.strokes.map(i => strokes[i]));
      let isSung = false;
      // What was read as a bar line, but could also be the word "I".
      let letters = '';
      for (const group of row) {
        let raw: string | null = null;
        if (!isSung) {
          try {
            raw = await recognize(
              group.strokes.map(i => written[i]),
              pageSize,
            );
          } catch (e) {
            // The user can still type this one.
            console.warn('Reading a word failed', e);
          }
        }
        allRaws.push(raw ?? '?');
        const own = group.strokes.map(i => strokes[i]);
        const isSeparator =
          raw !== null &&
          own.length <= 2 &&
          SEPARATOR.test(raw.replace(/\s/g, '')) &&
          isThin(own);
        if (!isSeparator) {
          const reading = readHandwritten(raw ?? '');
          if (raw !== null && !reading.chord) {
            try {
              const split = await readBetweenLines(group);
              if (split) {
                found.push(...split.found);
                barLines.push(...split.lines);
                continue;
              }
            } catch (e) {
              console.warn('Reading a part of a word failed', e);
            }
          }
          found.push({box: group.box, strokes: own, raw, ...reading});
          const raws = found.map(word => word.raw);
          isSung ||= raws.length >= ENOUGH_WORDS && kindOf(raws) === 'lyrics';
        } else if (own.every(s => isLine(s) || isUpright(s, 1 / 3))) {
          barLines.push(group.box.left);
        }
        if (isSeparator && /[a-z]/i.test(raw!)) {
          letters += raw!.trim();
        }
      }
      if (found.length === 0) {
        if (letters) {
          lines.push({text: letters, isChords: false, words: inkOfWords});
        }
        continue;
      }
      const raws = found.map(word => word.raw);
      const kind = isSung ? 'lyrics' : kindOf(raws);
      const shortName =
        kind === 'chords' ? sectionName(allRaws.join(' ')) : null;
      if (shortName) {
        addName(shortName, row);
        continue;
      }
      allWords.push(...found);
      if (kind === 'chords') {
        words.push(...found);
        const items = found.map(({chord, raw, box}) => ({
          text: chord?.name ?? (raw?.replace(/\s/g, '') || '?'),
          left: box.left,
          right: box.right,
          ...(raw ? {raw: raw.replace(/\s/g, '')} : {}),
        }));
        songLines.push({kind, items, barLines, isRead: true});
        lines.push({
          text: raws.includes(null) ? null : oneLine(raws.join(' ')),
          isChords: found.some(isChordName),
          words: inkOfWords,
        });
      } else {
        // Null if it was not read at all. The user can still type it.
        let text = raws.includes(null) ? null : raws.join(' ');
        try {
          // The whole line is easier to read than its words.
          text = await recognize(
            row.flatMap(group => group.strokes).map(i => written[i]),
            pageSize,
          );
        } catch (e) {
          console.warn('Reading a line failed', e);
        }
        const name = text === null ? null : sectionName(text);
        if (name) {
          addName(name, row);
          continue;
        }
        const joined = text === null ? null : splitName(text);
        if (joined) {
          // The other tools keep it as one line, because its strokes are not divided.
          songLines.push(nameLine(joined.name, boundsOf(inkOfWords.flat())));
        }
        // Only the whole line shows whether a short line is a bar line or the word "I".
        const line = lineOf(
          kind,
          joined?.rest ?? text ?? raws.map(raw => raw ?? '?').join(' '),
          row.map(group => group.box),
        );
        songLines.push({
          ...line,
          barLines: [...line.barLines, ...longOnes],
          isRead: true,
        });
        lines.push({
          text: text === null ? null : oneLine(text),
          isChords: false,
          words: inkOfWords,
        });
      }
    }
    if (lines.length === 0) {
      return null;
    }

    return {
      target: targetOf({notePath, page, pageSize}, written[0], height),
      words,
      allWords,
      lines,
      songLines,
      strokes: layout.allStrokes,
    };
  } finally {
    // Not earlier, because recognition skips elements that are released.
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

// A word may be read in up to this many pieces, around where it should be.
const MAX_PIECES = 3;
const NEARBY = 2;

/**
 * Finds the strokes of one word of a line. The line was read as a whole, so this reads its
 * words one by one, and throws unless one of them is clearly the word: its strokes will be
 * deleted, and that cannot be undone.
 */
export async function findWord(
  line: Line,
  {position, parts}: {position: number; parts: string[]},
): Promise<Point[][]> {
  const {words} = line;
  const asRead = line.text?.split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 1 && asRead.length <= 1) {
    return words.flat();
  }
  const wanted = lettersOf(parts[position]);
  // The user may have corrected it.
  const names = [wanted];
  if (asRead.length === parts.length) {
    names.push(lettersOf(asRead[position]));
  }
  // Which of the same words in the line it is.
  const same = parts.flatMap((part, i) =>
    lettersOf(part) === wanted ? [i] : [],
  );
  const choose = (starts: number[], count: number) => {
    if (starts.length !== same.length) {
      throw unclear(parts[position]);
    }
    const start = starts[same.indexOf(position)];
    return words.slice(start, start + count).flat();
  };

  // Select again, because the elements were released after reading.
  const {pageSize, elements} = await openLasso(
    'Maestro needs this to find the word you want to replace.',
  );
  try {
    const {written, strokes} = await strokesIn(elements);
    const byPoints = new Map(strokes.map((s, i) => [JSON.stringify(s), i]));
    /** True if these words, taken together, are the one to find. */
    const isWord = async (from: number, count: number, matches = isSame) => {
      const found = words
        .slice(from, from + count)
        .flat()
        .map(stroke => byPoints.get(JSON.stringify(stroke)));
      if (found.includes(undefined)) {
        throw new Error(
          'The selection is not the same any more. Nothing was changed. Please select the lines again.',
        );
      }
      try {
        const text = lettersOf(
          await recognize(
            found.map(i => written[i!]),
            pageSize,
          ),
        );
        return names.some(name => matches(name, text));
      } catch (e) {
        console.warn('Reading a word failed', e);
        return false;
      }
    };

    if (words.length === parts.length && (await isWord(position, 1, isAlike))) {
      return words[position];
    }
    const expected = Math.round((position / parts.length) * words.length);
    for (let count = 1; count <= MAX_PIECES; count++) {
      // All single words, but only the pairs and threes nearby, because each takes time.
      const first = count === 1 ? 0 : Math.max(0, expected - NEARBY);
      const last = Math.min(
        words.length - count,
        count === 1 ? Infinity : expected + NEARBY,
      );
      const starts: number[] = [];
      for (let i = first; i <= last; i++) {
        if (await isWord(i, count)) {
          starts.push(i);
        }
      }
      if (starts.length > 0) {
        return choose(starts, count);
      }
    }
    throw unclear(parts[position]);
  } finally {
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}

const unclear = (word: string) =>
  new Error(
    `Maestro could not tell which strokes are “${word}”. Nothing was changed. ` +
      'Lasso only that word, open Maestro again and choose the rhyme there.',
  );

const lettersOf = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9ß-öø-ÿ]/g, '');

const isSame = (a: string, b: string) => a !== '' && a === b;

/** True if at most one letter in four differs, as when a word is read without its line. */
function isAlike(a: string, b: string): boolean {
  let row = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(
        Math.min(
          row[j] + 1,
          next[j - 1] + 1,
          row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    }
    row = next;
  }
  return a !== '' && row[b.length] <= Math.floor(a.length / 4);
}

/** Where to write, with the pen of the first selected stroke. */
function targetOf(
  place: Pick<Target, 'notePath' | 'page' | 'pageSize'>,
  first: Element,
  writingHeight: number,
): Target {
  return {
    ...place,
    layer: Math.max(0, first.layerNum),
    pen: {
      type: first.stroke!.penType,
      color: first.stroke!.penColor,
      thickness: first.thickness,
    },
    writingHeight,
  };
}

/** The open note and page. */
async function openPlace(reason: string) {
  await ensurePermission(FILE_READ, reason);
  const notePath = unwrap<string>(
    await PluginCommAPI.getCurrentFilePath(),
    'Reading the note path',
  );
  const page = unwrap<number>(
    await PluginCommAPI.getCurrentPageNum(),
    'Reading the page number',
  );
  const pageSize = unwrap<{width: number; height: number}>(
    await PluginFileAPI.getPageSize(notePath, page),
    'Reading the page size',
  );
  return {notePath, page, pageSize};
}

/** The open page with everything on it. Release the elements when done. */
async function openWholePage(): Promise<OpenPage> {
  const place = await openPlace(
    'Maestro needs this to find the sections of your song.',
  );
  try {
    // The file functions work on the saved note.
    unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note');
  } catch (e) {
    // Only the last changes may be missing then.
    console.warn('Saving the note before reading it failed', e);
  }
  return {...place, elements: await readPage(place)};
}

/** Everything on a page of the saved note. Release the elements when done. */
export async function readPage({
  notePath,
  page,
}: Pick<Target, 'notePath' | 'page'>): Promise<Element[]> {
  const response = (await PluginFileAPI.getElements(page, notePath)) as {
    success?: boolean;
    result?: Element[] | null;
  } | null;
  // An empty page may have no list at all.
  return response?.success && !response.result
    ? []
    : unwrap<Element[]>(response, 'Reading the page');
}

/** The open note and page, and what is selected on it. Release the elements when done. */
async function openLasso(reason: string, isExpected = true): Promise<OpenPage> {
  const place = await openPlace(reason);
  let elements: Element[] = [];
  try {
    elements = unwrap<Element[]>(
      await PluginCommAPI.getLassoElements(),
      'Reading the selection',
    );
  } catch (e) {
    if (isExpected) {
      throw e;
    }
    // The SDK does not say whether this is an error or just no selection.
    console.log('Nothing is selected', e);
  }
  return {...place, elements};
}

/** The pen strokes among the elements, with their points. */
async function strokesIn(elements: Element[]) {
  const written: Element[] = [];
  const strokes: Point[][] = [];
  for (const element of elements) {
    if (element.type === Element.TYPE_STROKE && element.stroke) {
      const count = await element.stroke.points.size();
      if (count > 0) {
        written.push(element);
        strokes.push(await element.stroke.points.getRange(0, count));
      }
    }
  }
  return {written, strokes};
}

async function recognize(
  elements: Element[],
  pageSize: {width: number; height: number},
): Promise<string> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      PluginCommAPI.cancelRecognize().catch(() => {});
      reject(new Error('Reading the handwriting took too long.'));
    }, READ_TIMEOUT_MS);
  });
  try {
    return unwrap<string>(
      await Promise.race([
        PluginCommAPI.recognizeElements(elements, pageSize),
        timeout,
      ]),
      'Reading the handwriting',
    );
  } finally {
    clearTimeout(timer!);
  }
}

/** True for a line, as opposed to a letter that was misread as one. */
function isThin(strokes: Point[][]): boolean {
  const {left, top, right, bottom} = boundsOf(strokes);
  // How far the ink is from a straight line between two corners of its box.
  const [width, height] = [right - left, bottom - top];
  if (Math.min(width, height) < Math.max(width, height) / 4) {
    return true;
  }
  const points = strokes.flat();
  const distance = (flip: boolean) =>
    Math.max(
      ...points.map(p => {
        const across = (p.x - left) / width;
        const down = (p.y - top) / height;
        return Math.abs((flip ? 1 - across : across) - down);
      }),
    );
  return Math.min(distance(false), distance(true)) < 0.3;
}
