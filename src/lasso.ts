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

export interface Text {
  /** As the handwriting recognition read it. */
  text: string;
  target: Target;
  strokes: Point[][];
}

/** Reads all the lassoed handwriting at once, as text. */
export async function readText(): Promise<Text> {
  const {notePath, page, pageSize, elements} = await openLasso(
    'Maestro needs this to read the words you select.',
  );
  try {
    const {written, strokes} = await strokesIn(elements);
    if (written.length === 0) {
      throw new Error(
        'There is no handwriting in the selection. Lasso a word and try again.',
      );
    }
    return {
      text: await recognize(written, pageSize),
      target: targetOf({notePath, page, pageSize}, written[0], strokes),
      strokes,
    };
  } finally {
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}

export interface Line {
  /** As the handwriting recognition read it, or null if that failed. */
  text: string | null;
  box: Group['box'];
}

/** Reads the lassoed handwriting line by line, from top to bottom. */
export async function readLines(): Promise<{
  lines: Line[];
  target: Target;
  strokes: Point[][];
}> {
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
