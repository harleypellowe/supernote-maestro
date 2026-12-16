import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
  type Rect,
} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {unwrap, type Pen, type Target} from './lasso';
import {canDraw} from './lettering';
import {mapPage, type PageMap} from './pageMap';
import {placeDiagrams, type Item} from './place';
import {placeTempo} from './placeTempo';
import {placeWords} from './placeWords';
import {placeNames, placeNext, placeWord} from './rename';
import type {Shape} from './shapes';

const PRESSURE = 2000; // Of 4096.
const TECHNICAL_PEN = 10;
const MARKER = 11;
// A thicker pen would fill the spaces of a diagram.
const MAX_THICKNESS = 300;
const CHECKS = 4;
// Creating 20 strokes at once takes half the time of one after the other.
const BATCH = 20;
const CHECK_INTERVAL_MS = 300;
// Less than the gap between a chord name and its diagram.
const SELECTION_MARGIN = 6;
const REMOVE_LASSO = 2;
// How far a point may be from where it was when it was selected, in pixels.
const ROUNDING = 1;

/** A chord to write into the note. */
export interface NewChord {
  name: string;
  /** Where the handwritten name is on the page, or the one that a new chord follows. */
  box: Rect;
  /** The shape for the diagram, or null for none. */
  shape: Shape | null;
  /** The handwriting that the name replaces, or null to leave the name as it is. */
  old: Point[][] | null;
  /** For a new chord: the handwriting it follows, and where the lines of the song start. */
  after?: {strokes: Point[][]; lineStart: number};
}

/** What to say when replacing fails. */
interface Messages {
  /** What to select again if another page is open. */
  what: string;
  notFound: string;
  incomplete: string;
  notRemoved: string;
  unsure: string;
}

const LOOK = 'Please close Maestro and look at the note before trying again.';
const NAMES: Messages = {
  what: 'the chord names',
  notFound:
    'Maestro could not find the chord names in the note again. Nothing was changed. Please select them again.',
  incomplete:
    'The new chords may be incomplete, so the old names were not removed. Please look at the note before trying again.',
  notRemoved: `The new names are in the note, but the old ones could not be removed. ${LOOK}`,
  unsure: `The new names are in the note, but the old ones may not have been removed correctly. ${LOOK}`,
};
const WORD: Messages = {
  what: 'the word',
  notFound:
    'Maestro could not find the word in the note again. Nothing was changed. Please select it again.',
  incomplete:
    'The new word may be incomplete, so the old one was not removed. Please look at the note before trying again.',
  notRemoved: `The new word is in the note, but the old one could not be removed. ${LOOK}`,
  unsure: `The new word is in the note, but the old one may not have been removed correctly. ${LOOK}`,
};

export interface NewStroke {
  points: Point[];
  pen: Pen;
}

/**
 * Replaces the old names and adds the diagrams, on the layer of the chord names, and
 * selects what is new. Supernote cannot undo strokes added by a plugin, but selected ones
 * can be deleted right away. Changes nothing if any of the chords has no room.
 *
 * The old names are only deleted once the new ones are known to be in the note.
 */
export async function writeChords(
  chords: NewChord[],
  target: Target,
): Promise<void> {
  const old = chords.flatMap(chord => chord.old ?? []);
  await replace(old, target, NAMES, others => layOut(chords, others, target));
}

/**
 * Writes a word in the place of a handwritten one, in the pen and size of that word, and
 * selects it. Changes nothing if there is no room. The old word is only deleted once the
 * new one is known to be in the note.
 */
export async function replaceWord(
  word: string,
  old: {text: string; strokes: Point[][]},
  target: Target,
): Promise<void> {
  const text = word.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  if (!canDraw(text)) {
    throw new Error(
      `Maestro has no letters to write “${word}”. Nothing was changed.`,
    );
  }
  await replace(old.strokes, target, WORD, async others => {
    const map = await mapPage(others, target.pageSize, boundsOf(old.strokes));
    const strokes = placeWord(text, old, map);
    if (!strokes) {
      throw new Error(
        `There is no room to write “${word}” there. Nothing was changed. ` +
          'Make space after the old word, or add the new one to the note instead.',
      );
    }
    const pen = penForLetters(target.pen);
    return strokes.map(points => ({points, pen}));
  });
}

/**
 * Writes the tempo, such as "96 BPM", over the first of these chords, after the time signature
 * if there is one. It gets the pen and size of the handwriting, and is selected. Changes nothing if there is no room.
 */
export async function writeTempo(
  tempo: number,
  timeSignature: string | null,
  chords: Item[],
  target: Target,
): Promise<void> {
  const {pageSize, writingHeight} = target;
  const {box} = chords[0];
  const text = `${timeSignature ? `${timeSignature}  ` : ''}${tempo} BPM`;
  await replace([], target, NAMES, async others => {
    const place = (map: PageMap) =>
      placeTempo(text, box, writingHeight, pageSize, map);
    const map = await mapPage(others, pageSize, box);
    // Diagrams go over the names if there are lyrics under them, so leave them that space.
    const withDiagrams = await mapPage(others, pageSize, box);
    placeDiagrams(chords, writingHeight, pageSize, withDiagrams);
    const strokes = place(withDiagrams) ?? place(map);
    if (!strokes) {
      throw new Error(
        'There is no room for the tempo over the first chord. Nothing was added. ' +
          'Leave about 1 cm free there.',
      );
    }
    const pen = penForLetters(target.pen);
    return strokes.map(points => ({points, pen}));
  });
}

/**
 * Adds strokes and then deletes the old ones, if any. `draw` gets the page without the old
 * strokes.
 */
async function replace(
  old: Point[][],
  target: Target,
  messages: Messages,
  draw: (others: Element[]) => Promise<NewStroke[]>,
): Promise<void> {
  await prepare(target, messages.what);
  const existing = await readPage(target);
  const before = countStrokes(existing);
  let strokes: NewStroke[];
  try {
    const found = await findStrokes(existing, old);
    if (found.length < old.length) {
      throw new Error(messages.notFound);
    }
    const others = existing.filter(element => !found.includes(element));
    strokes = await draw(others);
  } finally {
    recycle(existing);
  }

  const after = before + strokes.length;
  if (!(await insert(strokes, target, after))) {
    throw new Error(
      old.length > 0
        ? messages.incomplete
        : 'What was added may be incomplete. Please look at the note before trying again.',
    );
  }
  if (old.length > 0) {
    await deleteStrokes(old, after, target, messages);
  }
  await selectOnly(
    strokes.map(stroke => stroke.points),
    target,
  );
}

/**
 * Writes the words as a list under the lassoed handwriting, or next to it, with the pen of
 * that handwriting, and selects them. Changes nothing if there is no room.
 */
export async function writeWords(
  words: string[],
  selection: Point[][],
  target: Target,
): Promise<void> {
  await prepare(target, 'the words');
  const existing = await readPage(target);
  const before = countStrokes(existing);
  let lines: Point[][] | null;
  try {
    const map = await mapPage(existing, target.pageSize, boundsOf(selection));
    lines = placeWords(
      words,
      selection,
      target.writingHeight,
      target.pageSize,
      map,
    );
  } finally {
    recycle(existing);
  }
  if (!lines) {
    throw new Error(
      'There is no room for the words under or next to the selection. Nothing was added. ' +
        'Make some space there, or choose fewer words.',
    );
  }
  const pen = penForLetters(target.pen);
  const strokes = lines.map(points => ({points, pen}));
  if (!(await insert(strokes, target, before + strokes.length))) {
    throw new Error(
      'What was added may be incomplete. Please look at the note before trying again.',
    );
  }
  await selectOnly(lines, target);
}

/** Checks that the same page is still open, and saves the note for the file functions. */
async function prepare(target: Target, what: string): Promise<void> {
  const path = unwrap(
    await PluginCommAPI.getCurrentFilePath(),
    'Reading the note path',
  );
  const page = unwrap(
    await PluginCommAPI.getCurrentPageNum(),
    'Reading the page number',
  );
  if (path !== target.notePath || page !== target.page) {
    throw new Error(`Another page is open now. Please select ${what} again.`);
  }
  unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note');
}

/**
 * Adds the strokes to the page and shows them. Returns false if the page does not have
 * `after` strokes then: elements can be skipped without an error.
 */
export async function insert(
  strokes: NewStroke[],
  target: Target,
  after: number,
  checks = CHECKS,
): Promise<boolean> {
  const elements: Element[] = [];
  try {
    for (let i = 0; i < strokes.length; i += BATCH) {
      // Waits for all, also if one fails, so that every stroke gets released.
      const results = await Promise.allSettled(
        strokes.slice(i, i + BATCH).map(stroke => createStroke(stroke, target)),
      );
      for (const result of results) {
        if (result.status === 'fulfilled') {
          elements.push(result.value);
        }
      }
      for (const result of results) {
        if (result.status === 'rejected') {
          throw result.reason;
        }
      }
    }
    unwrap(
      await PluginFileAPI.insertElements(
        target.notePath,
        target.page,
        elements,
      ),
      'Writing into the note',
    );
  } finally {
    recycle(elements);
  }
  unwrap(await PluginCommAPI.reloadFile(), 'Showing the changes');
  // The page reads as before for a moment.
  return check(target, current => countStrokes(current) >= after, checks);
}

// A marker needs its direction at each point, which drawn letters do not have.
const penForLetters = (pen: Pen): Pen => ({
  ...pen,
  type: pen.type === MARKER ? TECHNICAL_PEN : pen.type,
});

/** Finds a place for everything. `others` is the page without the names to replace. */
async function layOut(
  chords: NewChord[],
  others: Element[],
  target: Target,
): Promise<NewStroke[]> {
  const {pageSize, writingHeight, pen} = target;
  const area = boundsOf(
    chords.map(({box}) => [
      {x: box.left, y: box.top},
      {x: box.right, y: box.bottom},
    ]),
  );
  const map = await mapPage(others, pageSize, area);

  const renames = chords.flatMap(({name, old}) => (old ? {name, old} : []));
  const {names, noRoom: tooLong} = placeNames(renames, writingHeight, map);
  if (tooLong.length > 0) {
    throw new Error(
      `There is no room to write ${tooLong.join(', ')}. Nothing was changed. ` +
        'Make space after the old name, or leave that chord as it is.',
    );
  }
  names.flat().forEach(stroke => map.addLine(stroke));

  let next = 0;
  const items = chords.flatMap(({name, box, shape, old, after}): Item[] => {
    let current = old ? boundsOf(names[next++]) : box;
    if (after) {
      const added = placeNext(name, after.strokes, after.lineStart, map);
      if (!added) {
        throw new Error(
          `There is no room to write ${name} after the last chord or on the next line. Nothing was added.`,
        );
      }
      added.forEach(stroke => map.addLine(stroke));
      names.push(added);
      current = boundsOf(added);
    }
    return shape ? [{name, shape, box: current}] : [];
  });
  const {strokes, noRoom} = placeDiagrams(items, writingHeight, pageSize, map);
  if (noRoom.length > 0) {
    throw new Error(
      `There is no room under or over ${noRoom.join(', ')}. ` +
        `Nothing was ${renames.length > 0 ? 'changed' : 'added'}. ` +
        'Leave about 1 cm free there, or leave those diagrams out.',
    );
  }

  const namePen = penForLetters(pen);
  const diagramPen = {
    ...pen,
    // Other pens draw lines of uneven width, or that show through.
    type: TECHNICAL_PEN,
    thickness: Math.min(pen.thickness, MAX_THICKNESS),
  };
  return [
    ...names.flat().map(points => ({points, pen: namePen})),
    ...strokes.map(points => ({points, pen: diagramPen})),
  ];
}

/** Deletes exactly these strokes. `before` is how many strokes the page has now. */
async function deleteStrokes(
  strokes: Point[][],
  before: number,
  target: Target,
  messages: Messages,
): Promise<void> {
  try {
    // So that Supernote does not hold on to the old strokes as a selection.
    await PluginCommAPI.setLassoBoxState(REMOVE_LASSO);
  } catch (e) {
    console.warn('Removing the selection failed', e);
  }
  // Other strokes with the same points, if the user wrote or pasted a name twice.
  let copies: number;
  try {
    // Read again, because the new strokes may have changed the numbers.
    const current = await readPage(target);
    let numbers: number[];
    try {
      const found = await findStrokes(current, strokes);
      const others = current.filter(element => !found.includes(element));
      copies = (await findStrokes(others, strokes)).length;
      numbers = found.map(element => element.numInPage);
    } finally {
      recycle(current);
    }
    if (
      new Set(numbers).size !== strokes.length ||
      !numbers.every(n => Number.isInteger(n) && n > 0)
    ) {
      throw new Error('The old strokes were not found.');
    }
    unwrap(
      await PluginFileAPI.deleteElements(target.notePath, target.page, numbers),
      'Removing the old strokes',
    );
    unwrap(await PluginCommAPI.reloadFile(), 'Showing the changes');
  } catch (e) {
    console.warn('Removing the old strokes failed', e);
    throw new Error(messages.notRemoved);
  }
  const isDone = await check(
    target,
    async current =>
      countStrokes(current) === before - strokes.length &&
      (await findStrokes(current, strokes)).length === copies,
  );
  if (!isDone) {
    throw new Error(messages.unsure);
  }
}

/** Finds the elements that have these points. The result is shorter if some are missing. */
async function findStrokes(
  elements: Element[],
  strokes: Point[][],
): Promise<Element[]> {
  const lengths = new Set(strokes.map(stroke => stroke.length));
  const candidates = new Map<Element, Point[]>();
  for (const element of lengths.size > 0 ? elements : []) {
    if (element.type === Element.TYPE_STROKE && element.stroke) {
      const {points} = element.stroke;
      const count = await points.size();
      if (lengths.has(count)) {
        candidates.set(element, await points.getRange(0, count));
      }
    }
  }
  return strokes.flatMap(stroke => {
    for (const [element, points] of candidates) {
      if (isSameStroke(points, stroke)) {
        // Only once, in case there are two copies on top of each other.
        candidates.delete(element);
        return [element];
      }
    }
    return [];
  });
}

const isSameStroke = (a: Point[], b: Point[]) =>
  a.length === b.length &&
  a.every(
    ({x, y}, i) =>
      Math.abs(x - b[i].x) <= ROUNDING && Math.abs(y - b[i].y) <= ROUNDING,
  );

/** Reads the page until it is as expected. Returns false if it is not after a few times. */
async function check(
  target: Target,
  isAsExpected: (elements: Element[]) => boolean | Promise<boolean>,
  checks = CHECKS,
): Promise<boolean> {
  for (let i = 0; i < checks; i++) {
    const current = await readPage(target);
    try {
      if (await isAsExpected(current)) {
        return true;
      }
    } finally {
      recycle(current);
    }
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
  return false;
}

/** Selects the strokes, or nothing if that would also select something else. */
export async function selectOnly(
  strokes: Point[][],
  {pageSize}: Pick<Target, 'pageSize'>,
): Promise<void> {
  // The strokes are already in the note, so a failure here is not worth reporting.
  try {
    const {left, top, right, bottom} = boundsOf(strokes);
    const lassoed = await PluginCommAPI.lassoElements({
      left: Math.max(0, Math.floor(left) - SELECTION_MARGIN),
      top: Math.max(0, Math.floor(top) - SELECTION_MARGIN),
      right: Math.min(pageSize.width, Math.ceil(right) + SELECTION_MARGIN),
      bottom: Math.min(pageSize.height, Math.ceil(bottom) + SELECTION_MARGIN),
    });
    if (
      !(lassoed as {success?: boolean} | null)?.success ||
      (await countSelected()) === strokes.length
    ) {
      return;
    }
    await PluginCommAPI.setLassoBoxState(REMOVE_LASSO);
  } catch (e) {
    console.warn('Selecting the chords failed', e);
  }
}

/** Returns the number of selected elements, or null if it cannot be read. */
async function countSelected(): Promise<number | null> {
  try {
    const elements = unwrap<Element[]>(
      await PluginCommAPI.getLassoElements(),
      'Reading the selection',
    );
    recycle(elements);
    return elements.length;
  } catch {
    return null;
  }
}

async function createStroke(
  stroke: NewStroke,
  target: Target,
): Promise<Element> {
  const points = stroke.points.map(p => ({
    x: Math.round(p.x),
    y: Math.round(p.y),
  }));
  const element = unwrap<Element>(
    await PluginCommAPI.createElement(Element.TYPE_STROKE),
    'Creating a stroke',
  );
  element.pageNum = target.page;
  element.layerNum = target.layer;
  element.thickness = stroke.pen.thickness;
  const data = element.stroke!;
  data.penType = stroke.pen.type;
  data.penColor = stroke.pen.color;
  const last = points.length - 1;
  const accepted = await Promise.all([
    data.points.setRange(0, last, points),
    data.pressures.setRange(
      0,
      last,
      points.map(() => PRESSURE),
    ),
  ]);
  if (accepted.includes(false)) {
    throw new Error('Creating a stroke failed.');
  }
  return element;
}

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

export function countStrokes(elements: Element[]): number {
  return elements.filter(e => e.type === Element.TYPE_STROKE).length;
}

// Point data lives in a native cache until it is released.
export function recycle(elements: Element[]) {
  elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
}
