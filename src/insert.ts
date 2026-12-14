import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {unwrap, type Target} from './lasso';
import {mapPage} from './pageMap';
import {placeDiagrams, type Item} from './place';

const PRESSURE = 2000; // Of 4096.
const TECHNICAL_PEN = 10;
// A thicker pen would fill the spaces of a diagram.
const MAX_THICKNESS = 300;
const CHECKS = 4;
const CHECK_INTERVAL_MS = 300;
// Less than the gap between a chord name and its diagram.
const SELECTION_MARGIN = 6;
const REMOVE_LASSO = 2;

/**
 * Adds a diagram for each chord to the note, on the layer of the chord names, and selects
 * them. Supernote cannot undo strokes added by a plugin, but selected ones can be deleted
 * right away. Adds nothing if any of the chords has no room.
 */
export async function insertDiagrams(
  items: Item[],
  target: Target,
): Promise<void> {
  const path = unwrap(
    await PluginCommAPI.getCurrentFilePath(),
    'Reading the note path',
  );
  const page = unwrap(
    await PluginCommAPI.getCurrentPageNum(),
    'Reading the page number',
  );
  if (path !== target.notePath || page !== target.page) {
    throw new Error(
      'Another page is open now. Please select the chord names again.',
    );
  }

  // The file functions below work on the saved note.
  unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note');
  const existing = await readPage(target);
  const before = countStrokes(existing);
  let placement;
  try {
    const names = boundsOf(
      items.map(({box}) => [
        {x: box.left, y: box.top},
        {x: box.right, y: box.bottom},
      ]),
    );
    const map = await mapPage(existing, target.pageSize, names);
    placement = placeDiagrams(
      items,
      target.writingHeight,
      target.pageSize,
      map,
    );
  } finally {
    recycle(existing);
  }
  const {strokes, noRoom} = placement;
  if (noRoom.length > 0) {
    throw new Error(
      `There is no room under or over ${noRoom.join(
        ', ',
      )}. Nothing was added. ` +
        'Leave about 1 cm free there, or tap those chords and leave them out.',
    );
  }

  const elements: Element[] = [];
  try {
    for (const stroke of strokes) {
      elements.push(await createStroke(stroke, target));
    }
    unwrap(
      await PluginFileAPI.insertElements(
        target.notePath,
        target.page,
        elements,
      ),
      'Writing the diagrams',
    );
  } finally {
    recycle(elements);
  }
  unwrap(await PluginCommAPI.reloadFile(), 'Showing the diagrams');

  // Elements can be skipped without an error, and the page reads as before for a moment.
  for (let check = 0; check < CHECKS; check++) {
    const current = await readPage(target);
    recycle(current);
    if (countStrokes(current) >= before + strokes.length) {
      await selectOnly(strokes, target);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
  throw new Error(
    'The diagrams may be incomplete. Please look at the note before trying again.',
  );
}

/** Selects the strokes, or nothing if that would also select something else. */
async function selectOnly(
  strokes: Point[][],
  {pageSize}: Target,
): Promise<void> {
  // The diagrams are already in the note, so a failure here is not worth reporting.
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
    console.warn('Selecting the diagrams failed', e);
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

async function createStroke(stroke: Point[], target: Target): Promise<Element> {
  const points = stroke.map(p => ({x: Math.round(p.x), y: Math.round(p.y)}));
  const element = unwrap<Element>(
    await PluginCommAPI.createElement(Element.TYPE_STROKE),
    'Creating a stroke',
  );
  element.pageNum = target.page;
  element.layerNum = target.layer;
  element.thickness = Math.min(target.pen.thickness, MAX_THICKNESS);
  const data = element.stroke!;
  // Other pens draw lines of uneven width, or that show through.
  data.penType = TECHNICAL_PEN;
  data.penColor = target.pen.color;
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

async function readPage(target: Target): Promise<Element[]> {
  return unwrap<Element[]>(
    await PluginFileAPI.getElements(target.page, target.notePath),
    'Reading the page',
  );
}

function countStrokes(elements: Element[]): number {
  return elements.filter(e => e.type === Element.TYPE_STROKE).length;
}

// Point data lives in a native cache until it is released.
function recycle(elements: Element[]) {
  elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
}
