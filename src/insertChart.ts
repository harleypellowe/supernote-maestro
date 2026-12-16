import {
  FileUtils,
  PluginCommAPI,
  PluginFileAPI,
  PluginManager,
  PluginNoteAPI,
  type Point,
} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {
  drawSections,
  move,
  type ChartRow,
  type Diagrams,
  type Row,
  type Section,
} from './chart';
import {countStrokes, insert, readPage, recycle, selectOnly} from './insert';
import {unwrap, type Target} from './lasso';
import {canDraw} from './lettering';
import {mapPage} from './pageMap';
import {ensurePermission, FILE_READ, FILE_WRITE} from './permissions';

// Relative to the width of the page.
const MARGIN = 0.05;
const SIZE = 36 / 1920; // The height of a capital.
// If a bar is too long for the page, the chart gets smaller.
const SIZES = [1, 0.85, 0.7, 0.6];
const ROW_GAP = 0.8; // Relative to the height of a capital.
const CLEARANCE = 12;
const STEP = 16;
const PEN = {type: 10, color: 0, thickness: 300};
// More than for a few chords, because a chart has hundreds of strokes.
const CHECKS = 10;

type Size = {width: number; height: number};

/** A chart, or something else in rows, that is ready to be written. */
export interface ChartPlan {
  /** Where the user is now. */
  notePath: string;
  page: number;
  pageSize: Size;
  /** Whether it goes on new pages after that one. */
  isNew: boolean;
  /** The strokes for each page. */
  pages: Point[][][];
}

export type Where = 'this' | 'new';

/** Finds a place for a chart. */
export const planChart = (
  sections: Section[],
  diagrams: Diagrams,
  where: Where,
  notePath: string,
): Promise<ChartPlan> =>
  planRows(
    pageSize => layOutRows(sections, diagrams, pageSize),
    where,
    notePath,
  );

/** Finds a place for rows that `draw` makes for this width and height of a capital. */
export const planSheet = (
  draw: (width: number, size: number) => Row[],
  where: Where,
  notePath: string,
): Promise<ChartPlan> =>
  planRows(
    ({width}) => draw(width * (1 - 2 * MARGIN), width * SIZE),
    where,
    notePath,
  );

/**
 * Finds a place for rows: free space on the open page, or new pages. `isNew` in the
 * result is true if the page has no room, also if new pages were not asked for. This does
 * not change the note.
 */
async function planRows(
  draw: (pageSize: Size) => Row[],
  where: Where,
  notePath: string,
): Promise<ChartPlan> {
  await ensurePermission(FILE_READ, 'Maestro needs this to find free space.');
  await ensurePermission(
    FILE_WRITE,
    'Maestro needs this to write into your note.',
  );
  const {path, page} = await openPage();
  if (path !== notePath) {
    throw new Error(
      'Another note is open now. Nothing was added. Please close Maestro and open it again.',
    );
  }
  const pageSize = unwrap<Size>(
    await PluginFileAPI.getPageSize(notePath, page),
    'Reading the page size',
  );
  const rows = draw(pageSize);
  const plan = {notePath, page, pageSize};
  if (where === 'this') {
    // The file functions work on the saved note.
    unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note');
    const strokes = await findSpace(stack(rows, pageSize), plan);
    if (strokes) {
      return {...plan, isNew: false, pages: [strokes]};
    }
  }
  const margin = pageSize.width * MARGIN;
  return {
    ...plan,
    isNew: true,
    pages: paginate(rows, pageSize).map(part =>
      move(stack(part, pageSize), margin, margin),
    ),
  };
}

/** Draws the rows of the chart, smaller if a bar would not fit otherwise. */
function layOutRows(
  sections: Section[],
  diagrams: Diagrams,
  pageSize: Size,
): ChartRow[] {
  const title = sections.map(s => s.title ?? '').find(name => !canDraw(name));
  if (title) {
    throw new Error(
      `Maestro does not have all letters to write the name “${title}”. Nothing was added. Please rename that sequence.`,
    );
  }
  const unknown = sections
    .flatMap(({chart}) => chart?.bars ?? [])
    .flatMap(({chords, words}) => [...chords.map(({name}) => name), ...words])
    .filter(word => !canDraw(word));
  if (unknown.length > 0) {
    throw new Error(
      `Maestro has no letters to write ${[...new Set(unknown)]
        .map(word => `“${word}”`)
        .join(', ')}. Nothing was added. Please change the lyrics in that bar.`,
    );
  }
  const width = pageSize.width * (1 - 2 * MARGIN);
  let tooLong = '';
  for (const scale of SIZES) {
    const size = pageSize.width * SIZE * scale;
    const parts = drawSections(sections, diagrams, width, size);
    const part = parts.findIndex(rows => rows.some(r => r.needed > width));
    if (part < 0) {
      return parts.flat();
    }
    const rows = parts[part];
    const index = rows.findIndex(row => row.needed > width);
    const bar = rows.slice(0, index).reduce((sum, row) => sum + row.bars, 1);
    const {title: name} = sections[part];
    tooLong = name ? `Bar ${bar} of ${name}` : `Bar ${bar}`;
  }
  throw new Error(
    `${tooLong} is too long for the page. Nothing was added. ` +
      'Please move some of its lyrics or chords to another bar.',
  );
}

const gapOf = (pageSize: Size) => ROW_GAP * SIZE * pageSize.width;

/** Puts the rows under each other, from 0, 0. */
function stack(rows: Row[], pageSize: Size): Point[][] {
  let top = 0;
  return rows.flatMap(({strokes, height, before = 0}, i) => {
    top += i > 0 ? before : 0;
    const moved = move(strokes, 0, top);
    top += height + gapOf(pageSize);
    return moved;
  });
}

/** Divides the rows over as many pages as they need. */
function paginate(rows: Row[], pageSize: Size): Row[][] {
  const height = pageSize.height - 2 * MARGIN * pageSize.width;
  const pages: Row[][] = [];
  let free = 0;
  for (const row of rows) {
    const before = row.before ?? 0;
    if (pages.length > 0 && before + row.height <= free) {
      free -= before;
    } else {
      pages.push([]);
      free = height;
    }
    pages[pages.length - 1].push(row);
    free -= row.height + gapOf(pageSize);
  }
  return pages;
}

/** Moves the chart to the first free space from the top, or returns null. */
async function findSpace(
  strokes: Point[][],
  {notePath, page, pageSize}: Pick<ChartPlan, 'notePath' | 'page' | 'pageSize'>,
): Promise<Point[][] | null> {
  const existing = await readPage({notePath, page});
  try {
    // Not on top of pictures either, so the selection is off the page.
    const nowhere = {left: -1, top: -1, right: -1, bottom: -1};
    const map = await mapPage(existing, pageSize, nowhere);
    const {right, bottom} = boundsOf(strokes);
    const left = pageSize.width * MARGIN;
    for (let top = left; top + bottom + left <= pageSize.height; top += STEP) {
      const area = {left, top, right: left + right, bottom: top + bottom};
      if (map.isFree(area, CLEARANCE)) {
        return move(strokes, left, top);
      }
    }
    return null;
  } finally {
    recycle(existing);
  }
}

/**
 * Writes the chart and selects it, or its first page. Nothing is written over anything, and
 * nothing is deleted.
 */
export async function writeChart(plan: ChartPlan): Promise<void> {
  const {notePath, pageSize, isNew, pages} = plan;
  const {path, page} = await openPage();
  if (path !== notePath || page !== plan.page) {
    throw new Error(
      'Another page is open now. Nothing was added. Please try again.',
    );
  }
  unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note');
  if (!isNew) {
    await writePage(pages[0], targetOf(plan, page));
    await selectOnly(pages[0], {pageSize});
    return;
  }

  await addPages(plan);
  try {
    for (let i = 0; i < pages.length; i++) {
      await writePage(pages[i], targetOf(plan, page + 1 + i));
    }
    unwrap(await PluginCommAPI.jumpToPage(page + 1), 'Going to the new page');
  } catch (e) {
    throw new Error(
      `${
        pages.length === 1 ? 'A new page was' : `${pages.length} new pages were`
      } added after this one, but something went wrong there. Please look at the note before trying again. ${messageOf(
        e,
      )}`,
    );
  }
  // Selecting works on the open page, which must be the one with the chart.
  if ((await openPage()).page === page + 1) {
    await selectOnly(pages[0], {pageSize});
  }
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

const targetOf = ({notePath, pageSize}: ChartPlan, page: number): Target => ({
  notePath,
  page,
  pageSize,
  layer: 0,
  pen: PEN,
  writingHeight: pageSize.width * SIZE,
});

async function openPage(): Promise<{path: string; page: number}> {
  return {
    path: unwrap<string>(
      await PluginCommAPI.getCurrentFilePath(),
      'Reading the note path',
    ),
    page: unwrap<number>(
      await PluginCommAPI.getCurrentPageNum(),
      'Reading the page number',
    ),
  };
}

async function writePage(strokes: Point[][], target: Target): Promise<void> {
  const existing = await readPage(target);
  const before = countStrokes(existing);
  recycle(existing);
  const isComplete = await insert(
    strokes.map(points => ({points, pen: PEN})),
    target,
    before + strokes.length,
    CHECKS,
  );
  if (!isComplete) {
    throw new Error(
      'What was added may be incomplete. Please look at the note before trying again.',
    );
  }
}

/** Adds empty pages after the open one, with the same template. */
async function addPages({notePath, page, pages}: ChartPlan): Promise<void> {
  const total = async () =>
    unwrap<number>(
      await PluginFileAPI.getNoteTotalPageNum(notePath),
      'Counting the pages',
    );
  const before = await total();
  const template = unwrap<{name: string; md5: string}>(
    await PluginFileAPI.getNotePageTemplate(notePath, page),
    'Reading the template',
  );
  // The number is the one that the new page gets.
  const add = async (name: string) =>
    unwrap(
      await PluginFileAPI.insertNotePage({
        notePath,
        page: page + 1,
        template: name,
      }),
      'Adding a page',
    );

  let used: string | null = null;
  for (const find of templatesFor(template, notePath, page)) {
    try {
      const name = await find();
      if (name) {
        await add(name);
        used = name;
        break;
      }
    } catch (e) {
      console.warn('Adding a page failed', e);
      // Never a second page, if this one was added in spite of the error.
      if ((await total()) !== before) {
        break;
      }
    }
  }
  let problem = '';
  try {
    for (let i = 1; used && i < pages.length; i++) {
      await add(used);
    }
  } catch (e) {
    problem = messageOf(e);
  }
  const added = (await total()) - before;
  if (added === 0) {
    throw new Error('No page could be added. Nothing was changed.');
  }
  // So that the open note has the pages as well, also if something is wrong with them.
  unwrap(await PluginCommAPI.reloadFile(), 'Showing the new pages');
  let isReady = used !== null && !problem && added === pages.length;
  for (let i = 1; isReady && i <= pages.length; i++) {
    const elements = await readPage({notePath, page: page + i});
    recycle(elements);
    isReady = elements.length === 0;
  }
  if (!isReady) {
    throw new Error(
      `Adding pages did not go as expected, so nothing was written. The note has ${added} more ${
        added === 1 ? 'page' : 'pages'
      } now. ${problem}`.trim(),
    );
  }
}

/**
 * Ways to give a new page the template of this one, the best first. The Manta adds an ending
 * to the names, such as style_8mm_ruled_line_a5x2, which insertNotePage does not accept.
 */
const templatesFor = (
  {name, md5}: {name: string; md5: string},
  notePath: string,
  page: number,
): (() => Promise<string | null>)[] => [
  async () => {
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
  // A template of the user, as a picture.
  async () => {
    const folder = await PluginManager.getPluginDirPath();
    if (!folder) {
      return null;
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
  async () => 'style_white',
];
