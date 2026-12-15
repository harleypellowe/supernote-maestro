import {Element, PluginCommAPI, PluginFileAPI, type Point} from 'sn-plugin-lib';
import {boundsOf, typicalHeight} from './bounds';
import {readHandwritten, type Reading} from './chord';
import {groupWords, rowsOf, type Group} from './groups';
import {ensurePermission, FILE_READ} from './permissions';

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

export interface Selection {
  target: Target;
  words: Word[];
}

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

/** Reads the lassoed handwriting, word by word, with Supernote's own recognition. */
export async function readSelection(): Promise<Selection> {
  const {notePath, page, pageSize, elements} = await openLasso(
    'Maestro needs this to read the chord names you select.',
  );

  try {
    const {written, strokes} = await strokesIn(elements);
    if (strokes.length === 0) {
      throw new Error(
        'There is no handwriting in the selection. Lasso the chord names and try again.',
      );
    }

    const words: Word[] = [];
    for (const group of groupWords(strokes)) {
      let raw: string | null = null;
      try {
        raw = await recognize(
          group.strokes.map(i => written[i]),
          pageSize,
        );
      } catch (e) {
        // The user can still type this one.
        console.warn('Reading a word failed', e);
      }
      const isSeparator =
        raw !== null &&
        group.strokes.length <= 2 &&
        SEPARATOR.test(raw.replace(/\s/g, '')) &&
        isThin(group.strokes.map(i => strokes[i]));
      if (!isSeparator) {
        words.push({
          box: group.box,
          strokes: group.strokes.map(i => strokes[i]),
          raw,
          ...readHandwritten(raw ?? ''),
        });
      }
    }
    if (words.length === 0) {
      throw new Error('There are no chord names in the selection.');
    }

    return {
      target: targetOf({notePath, page, pageSize}, written[0], strokes),
      words,
    };
  } finally {
    // Not earlier, because recognition skips elements that are released.
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}

export interface Line {
  /** As the handwriting recognition read it, or null if that failed. */
  text: string | null;
  box: Group['box'];
  /** The strokes of each word, as far as the gaps show. */
  words: Point[][][];
}

export interface ReadLines {
  lines: Line[];
  target: Target;
  /** Of all lines together. */
  strokes: Point[][];
}

/** Reads the lassoed handwriting line by line, from top to bottom. */
export async function readLines(): Promise<ReadLines> {
  const {notePath, page, pageSize, elements} = await openLasso(
    'Maestro needs this to read the lines you select.',
  );
  try {
    const {written, strokes} = await strokesIn(elements);
    if (written.length === 0) {
      throw new Error(
        'There is no handwriting in the selection. Lasso the lines and try again.',
      );
    }
    const lines: Line[] = [];
    // One line at a time, because recognition may not keep the lines apart.
    for (const row of rowsOf(groupWords(strokes))) {
      let text: string | null = null;
      try {
        text = await recognize(
          row.flatMap(group => group.strokes).map(i => written[i]),
          pageSize,
        );
      } catch (e) {
        // The user can still type this one.
        console.warn('Reading a line failed', e);
      }
      lines.push({
        text: text?.replace(/\s+/g, ' ').trim() ?? null,
        box: row.reduce(
          (box, group) => ({
            left: Math.min(box.left, group.box.left),
            top: Math.min(box.top, group.box.top),
            right: Math.max(box.right, group.box.right),
            bottom: Math.max(box.bottom, group.box.bottom),
          }),
          row[0].box,
        ),
        words: row.map(group => group.strokes.map(i => strokes[i])),
      });
    }
    return {
      lines,
      target: targetOf({notePath, page, pageSize}, written[0], strokes),
      strokes,
    };
  } finally {
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}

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
      'Lasso only that word, tap Lyrics again and choose the rhyme there.',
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
  strokes: Point[][],
): Target {
  return {
    ...place,
    layer: Math.max(0, first.layerNum),
    pen: {
      type: first.stroke!.penType,
      color: first.stroke!.penColor,
      thickness: first.thickness,
    },
    writingHeight: typicalHeight(strokes),
  };
}

/** The open note and page, and what is selected on it. Release the elements when done. */
async function openLasso(reason: string) {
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
  const elements = unwrap<Element[]>(
    await PluginCommAPI.getLassoElements(),
    'Reading the selection',
  );
  return {notePath, page, pageSize, elements};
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
