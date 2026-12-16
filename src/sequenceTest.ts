// Only for the first device test of sequences. See how long a chart takes to write, and
// whether a page can be added. Remove this file, SequenceTestView.tsx and testChart.ts
// once the real tool replaces them.
import {
  FileUtils,
  PluginCommAPI,
  PluginFileAPI,
  PluginManager,
  PluginNoteAPI,
  type Element,
  type Point,
} from 'sn-plugin-lib';
import {drawChart, move, type Diagrams} from './chart';
import {countStrokes, createStroke, recycle, selectOnly} from './insert';
import {unwrap, type Target} from './lasso';
import {mapPage} from './pageMap';
import {ensurePermission, FILE_READ, FILE_WRITE} from './permissions';
import {testChart} from './testChart';

export interface Options {
  where: 'this' | 'new';
  diagrams: Diagrams;
  /** How many strokes to create at the same time. */
  batch: number;
}

// Relative to the width of the page.
const MARGIN = 0.05;
const SIZE = 36 / 1920;
const ROW_GAP = 0.8; // Relative to the height of a capital.
const CLEARANCE = 12;
const STEP = 16;
const PEN = {type: 10, color: 0, thickness: 300};
const CHECKS = 10;
const CHECK_INTERVAL_MS = 300;

type Size = {width: number; height: number};

/** The whole chart, with its top left corner at 0, 0. */
export function layOutTest(diagrams: Diagrams, pageWidth: number) {
  const size = pageWidth * SIZE;
  const width = pageWidth * (1 - 2 * MARGIN);
  const rows = drawChart(testChart(), diagrams, width, size);
  const strokes: Point[][] = [];
  let height = 0;
  for (const row of rows) {
    strokes.push(...move(row.strokes, 0, height));
    height += row.height + ROW_GAP * size;
  }
  return {strokes, width, height: height - ROW_GAP * size, rows: rows.length};
}

/**
 * Writes the test chart. `report` gets every result right away, so that those before a
 * failure are kept. Nothing is written over anything, and nothing is deleted.
 */
export async function runTest(
  {where, diagrams, batch}: Options,
  report: (line: string) => void,
): Promise<void> {
  const started = Date.now();
  /** Runs a step and reports how long it took. */
  const timed = async <T>(name: string, step: () => T | Promise<T>) => {
    const start = Date.now();
    try {
      return await step();
    } finally {
      report(`${name}: ${((Date.now() - start) / 1000).toFixed(2)} s`);
    }
  };

  await ensurePermission(FILE_READ, 'Maestro needs this to find free space.');
  await ensurePermission(FILE_WRITE, 'Maestro needs this to add the chart.');
  const notePath = unwrap<string>(
    await PluginCommAPI.getCurrentFilePath(),
    'Reading the note path',
  );
  const current = unwrap<number>(
    await PluginCommAPI.getCurrentPageNum(),
    'Reading the page number',
  );
  await timed('Save the note', async () =>
    unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note'),
  );

  const page =
    where === 'new'
      ? await timed('Add a page', () => addPage(notePath, current, report))
      : current;
  const pageSize = unwrap<Size>(
    await PluginFileAPI.getPageSize(notePath, page),
    'Reading the page size',
  );
  report(`Page ${page + 1}, ${pageSize.width} × ${pageSize.height}`);

  const chart = await timed('Lay out the chart', () =>
    layOutTest(diagrams, pageSize.width),
  );
  const points = chart.strokes.reduce((sum, stroke) => sum + stroke.length, 0);
  report(
    `${chart.strokes.length} strokes, ${points} points, ${chart.rows} lines of bars`,
  );

  const existing = await readElements(notePath, page);
  const before = countStrokes(existing);
  let strokes: Point[][];
  try {
    strokes = await timed(`Find free space (${before} strokes there)`, () =>
      place(chart, existing, pageSize),
    );
  } finally {
    recycle(existing);
  }

  const target: Target = {
    notePath,
    page,
    pageSize,
    layer: 0,
    pen: PEN,
    writingHeight: pageSize.width * SIZE,
  };
  const elements: Element[] = [];
  try {
    await timed('Create the strokes', async () => {
      for (let i = 0; i < strokes.length; i += batch) {
        // Waits for all, also if one fails, so that every stroke gets released.
        const results = await Promise.allSettled(
          strokes
            .slice(i, i + batch)
            .map(stroke => createStroke({points: stroke, pen: PEN}, target)),
        );
        for (const result of results) {
          if (result.status === 'fulfilled') {
            elements.push(result.value);
          }
        }
        const failed = results.find(result => result.status === 'rejected');
        if (failed) {
          throw (failed as PromiseRejectedResult).reason;
        }
      }
    });
    await timed('Insert them', async () =>
      unwrap(
        await PluginFileAPI.insertElements(notePath, page, elements),
        'Writing into the note',
      ),
    );
  } finally {
    recycle(elements);
  }

  await timed('Reload the note', async () =>
    unwrap(await PluginCommAPI.reloadFile(), 'Showing the changes'),
  );
  if (page !== current) {
    await timed('Go to the page', async () =>
      unwrap(await PluginCommAPI.jumpToPage(page), 'Going to the new page'),
    );
  }
  await timed('Check the page', () =>
    check(notePath, page, before + strokes.length, report),
  );
  const open = unwrap<number>(
    await PluginCommAPI.getCurrentPageNum(),
    'Reading the page number',
  );
  report(`Open now: page ${open + 1}`);
  // Selecting works on the open page, which must be the one with the chart.
  if (open === page) {
    await timed('Select the chart', () => selectOnly(strokes, target));
  }
  report(`Everything: ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

/**
 * Adds a page and returns its number. The SDK's documentation does not say whether the
 * page goes before or after the one given, so this looks which of the two is empty.
 */
async function addPage(
  notePath: string,
  current: number,
  report: (line: string) => void,
): Promise<number> {
  const total = () =>
    PluginFileAPI.getNoteTotalPageNum(notePath).then(response =>
      unwrap<number>(response, 'Counting the pages'),
    );
  const count = async (page: number) => {
    const elements = await readElements(notePath, page);
    recycle(elements);
    return elements.length;
  };
  const template = unwrap<{name: string; md5: string}>(
    await PluginFileAPI.getNotePageTemplate(notePath, current),
    'Reading the template',
  );
  const pages = await total();
  const content = await count(current);
  report(
    `Template ${template.name} (${template.md5}), page ${
      current + 1
    } of ${pages} with ${content} elements`,
  );

  let isAdded = false;
  for (const {label, find} of templatesFor(template, notePath, current)) {
    try {
      const name = await find();
      if (!name) {
        continue;
      }
      unwrap(
        await PluginFileAPI.insertNotePage({
          notePath,
          page: current + 1,
          template: name,
        }),
        'Adding the page',
      );
      report(`Added with ${label}: ${name}`);
      isAdded = true;
      break;
    } catch (e) {
      report(`Not with ${label}: ${message(e)}`);
      // Never a second page, if this one was added in spite of the error.
      if ((await total()) !== pages) {
        throw new Error(
          'A page was added, but with an error. No chart was added.',
        );
      }
    }
  }
  if (!isAdded) {
    throw new Error('No page could be added. Nothing was changed.');
  }
  // Right away, so that the open note has the page as well, also if a later step fails.
  unwrap(await PluginCommAPI.reloadFile(), 'Showing the new page');
  const now = await total();
  if (now !== pages + 1) {
    throw new Error(
      `The note has ${now} pages, and had ${pages}. No chart was added.`,
    );
  }
  const first = await count(current);
  // If the new page went further on, there may be no next page with this number.
  const second = current + 1 < now ? await count(current + 1) : null;
  report(
    `Pages now: ${now}. Elements on page ${
      current + 1
    }: ${first}, and on page ${current + 2}: ${second}`,
  );
  if (first === content && second === 0) {
    return current + 1;
  }
  if (first === 0 && second === content) {
    return current;
  }
  throw new Error(
    'A page was added, but it is not next to this one. No chart was added.',
  );
}

/**
 * Ways to give a new page the template of this one, the best first. The Manta adds an ending
 * to the names, such as style_8mm_ruled_line_a5x2, which insertNotePage does not accept.
 */
const templatesFor = (
  {name, md5}: {name: string; md5: string},
  notePath: string,
  page: number,
) => [
  {
    label: 'the system template',
    find: async () => {
      if (md5 !== '0') {
        return null;
      }
      // The response is the list itself, although the documentation shows a result in it.
      const response = await PluginCommAPI.getNoteSystemTemplates();
      const list = (
        Array.isArray(response)
          ? response
          : (response as {result?: unknown[]} | null)?.result ?? []
      ) as {name: string}[];
      return (
        list
          .map(template => template.name)
          .filter(known => name === known || name.startsWith(`${known}_`))
          .sort((a, b) => b.length - a.length)[0] ?? null
      );
    },
  },
  {
    label: 'a picture of the template',
    find: async () => {
      const folder = await PluginManager.getPluginDirPath();
      if (!folder) {
        throw new Error('The plugin folder is not available.');
      }
      const path = `${folder.replace(/\/+$/, '')}/template.png`;
      if (await FileUtils.exists(path)) {
        await FileUtils.deleteFile(path);
      }
      unwrap(
        await PluginFileAPI.generateNoteTemplatePng(notePath, page, path),
        'Saving the template',
      );
      return path;
    },
  },
  {label: 'a white page', find: async () => 'style_white'},
];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Moves the chart to the first free space from the top. Throws if there is none. */
async function place(
  {strokes, width, height}: ReturnType<typeof layOutTest>,
  existing: Element[],
  pageSize: Size,
): Promise<Point[][]> {
  // Not on top of pictures either, so the selection is off the page.
  const nowhere = {left: -1, top: -1, right: -1, bottom: -1};
  const map = await mapPage(existing, pageSize, nowhere);
  const left = pageSize.width * MARGIN;
  const last = pageSize.height - left - height;
  for (let top = left; top <= last; top += STEP) {
    const area = {left, top, right: left + width, bottom: top + height};
    if (map.isFree(area, CLEARANCE)) {
      return move(strokes, left, top);
    }
  }
  throw new Error(
    `There is no free space of ${Math.round(
      height,
    )} pixels high on this page. ` +
      'No chart was added. Choose a new page, or a page with less on it.',
  );
}

async function check(
  notePath: string,
  page: number,
  expected: number,
  report: (line: string) => void,
): Promise<void> {
  let found = 0;
  for (let i = 1; i <= CHECKS; i++) {
    const elements = await readElements(notePath, page);
    found = countStrokes(elements);
    recycle(elements);
    if (found === expected) {
      report(`All strokes are there, at check ${i}`);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
  throw new Error(`The page has ${found} strokes instead of ${expected}.`);
}

async function readElements(notePath: string, page: number) {
  const response = (await PluginFileAPI.getElements(page, notePath)) as {
    success?: boolean;
    result?: Element[] | null;
  } | null;
  // We do not know whether an empty page gives an empty list or nothing.
  return response?.success && !response.result
    ? []
    : unwrap<Element[]>(response, 'Reading the page');
}
