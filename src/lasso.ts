import {Element, PluginCommAPI, PluginFileAPI, type Point} from 'sn-plugin-lib';
import {boundsOf, typicalHeight} from './bounds';
import {readHandwritten, type Reading} from './chord';
import {groupWords, type Group} from './groups';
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
  /** What the handwriting recognition returned, or null if it failed. */
  raw: string | null;
}

export interface Selection {
  target: Target;
  words: Word[];
  /** Numbers for test builds. */
  details: string;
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
  await ensurePermission(
    FILE_READ,
    'Maestro needs this to read the chord names you select.',
  );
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

  try {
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
    if (strokes.length === 0) {
      throw new Error(
        'There is no handwriting in the selection. Lasso the chord names and try again.',
      );
    }

    const words: Word[] = [];
    const details: string[] = [];
    for (const group of groupWords(strokes)) {
      const started = Date.now();
      let raw: string | null = null;
      let problem = '';
      try {
        raw = await recognize(
          group.strokes.map(i => written[i]),
          pageSize,
        );
      } catch (e) {
        problem = ` ${e instanceof Error ? e.message : e}`;
      }
      details.push(
        `${JSON.stringify(raw)} ${group.strokes.length} strokes ${
          Date.now() - started
        } ms${problem}`,
      );
      const isSeparator =
        raw !== null &&
        group.strokes.length <= 2 &&
        SEPARATOR.test(raw.replace(/\s/g, '')) &&
        isThin(group.strokes.map(i => strokes[i]));
      if (!isSeparator) {
        words.push({box: group.box, raw, ...readHandwritten(raw ?? '')});
      }
    }
    if (words.length === 0) {
      throw new Error('There are no chord names in the selection.');
    }

    const first = written[0];
    const writingHeight = typicalHeight(strokes);
    const pen = {
      type: first.stroke!.penType,
      color: first.stroke!.penColor,
      thickness: first.thickness,
    };
    return {
      target: {
        notePath,
        page,
        pageSize,
        layer: Math.max(0, first.layerNum),
        pen,
        writingHeight,
      },
      words,
      details: [
        `Page ${pageSize.width} × ${pageSize.height}, writing ${Math.round(
          writingHeight,
        )} px, pen ${pen.type}, thickness ${pen.thickness}`,
        ...details,
      ].join('\n'),
    };
  } finally {
    // Not earlier, because recognition skips elements that are released.
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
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
