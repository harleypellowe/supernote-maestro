import {PluginCommAPI, PluginFileAPI, type Point} from 'sn-plugin-lib';
import {insertDiagrams} from '../src/insert';
import {readSelection} from '../src/lasso';
import type {Item} from '../src/place';
import {shapeOf} from '../src/shapes';
import {write} from './writing';

// A note that behaves like the one on the device, as far as we know.
const mockNote = {
  path: '/n.note',
  page: 2,
  elements: [] as any[],
  pending: [] as any[],
  selected: [] as any[],
  texts: [] as (string | Error)[],
  cache: new Set<string>(),
  calls: [] as string[],
};
const mockElement = (points: Point[] = []) => {
  const accessor = (data: unknown[]) => ({
    size: async () => data.length,
    getRange: async (start: number, count: number) =>
      data.slice(start, start + count),
    setRange: async (_: number, __: number, values: unknown[]) => {
      data.splice(0, data.length, ...values);
      return true;
    },
  });
  const uuid = String(Math.random());
  mockNote.cache.add(uuid);
  return {
    uuid,
    type: 0,
    layerNum: 1,
    thickness: 400,
    data: points,
    stroke: {
      penType: 16,
      penColor: 0x9d,
      points: accessor(points),
      pressures: accessor([]),
    },
  };
};
const mockOk = (result: unknown) => ({success: true, result});

jest.mock('sn-plugin-lib', () => ({
  Element: {TYPE_STROKE: 0},
  PluginManager: {hasPermission: async () => 1},
  PluginNoteAPI: {saveCurrentNote: async () => mockOk(true)},
  PluginFileAPI: {
    getPageSize: async () => mockOk({width: 1920, height: 2560}),
    getElements: async () => {
      mockNote.elements.forEach(e => mockNote.cache.add(e.uuid));
      return mockOk(mockNote.elements);
    },
    insertElements: jest.fn(async (_path, _page, elements) => {
      mockNote.pending = elements.filter((e: any) =>
        mockNote.cache.has(e.uuid),
      );
      return mockOk([]);
    }),
  },
  PluginCommAPI: {
    getCurrentFilePath: async () => mockOk(mockNote.path),
    getCurrentPageNum: async () => mockOk(mockNote.page),
    getLassoElements: async () => mockOk(mockNote.selected),
    recognizeElements: async (elements: any[]) => {
      if (!elements.every(e => mockNote.cache.has(e.uuid))) {
        throw new Error('released too early');
      }
      const text = mockNote.texts.shift()!;
      if (text instanceof Error) {
        throw text;
      }
      return mockOk(text);
    },
    recycleElement: (uuid: string) => mockNote.cache.delete(uuid),
    createElement: async () => mockOk(mockElement()),
    reloadFile: async () => {
      mockNote.elements = [...mockNote.elements, ...mockNote.pending];
      mockNote.pending = [];
      return mockOk(true);
    },
    lassoElements: async (rect: any) => {
      mockNote.selected = mockNote.elements.filter(({data}) =>
        data.some(
          (p: Point) =>
            p.x >= rect.left &&
            p.x <= rect.right &&
            p.y >= rect.top &&
            p.y <= rect.bottom,
        ),
      );
      return mockOk(true);
    },
    setLassoBoxState: jest.fn(async () => {
      mockNote.selected = [];
      return mockOk(true);
    }),
  },
}));

function writeNote(...words: [string, number, number][]) {
  const strokes = words.flatMap(([text, x, y]) => write(text, x, y));
  mockNote.elements = strokes.map(points => mockElement(points));
  mockNote.selected = mockNote.elements;
  mockNote.page = 2;
}
const read = (...texts: (string | Error)[]) => {
  mockNote.texts = texts;
  return readSelection();
};
const itemsOf = (words: Awaited<ReturnType<typeof read>>['words']) =>
  words.flatMap(({chord, box}): Item[] =>
    chord ? [{name: chord.name, shape: shapeOf(chord)!, box}] : [],
  );

beforeEach(() => jest.clearAllMocks());

test('reads each chord name, and skips bar lines', async () => {
  writeNote(['C', 200, 500], ['|', 450, 500], ['Am7', 600, 500]);
  const {words, target} = await read('C', 'l', 'Am 7');
  expect(words.map(word => word.chord?.name)).toEqual(['C', 'Am7']);
  expect(target).toMatchObject({page: 2, layer: 1});
  expect(mockNote.cache.size).toBe(0);
});

test('still offers a chord that could not be read', async () => {
  jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
  writeNote(['C', 200, 500], ['G', 600, 500]);
  const {words} = await read(new Error('busy'), 'G');
  expect(words.map(word => word.chord?.name ?? null)).toEqual([null, 'G']);
});

test('adds the diagrams and leaves only them selected', async () => {
  writeNote(['C', 200, 500], ['Am', 600, 500], ['F', 1000, 500]);
  const before = mockNote.elements.length;
  const {words, target} = await read('C', 'Am', 'F');
  await insertDiagrams(itemsOf(words), target);
  const added = mockNote.elements.slice(before);
  expect(added.length).toBeGreaterThan(20);
  expect(mockNote.selected).toEqual(added);
  expect(added[0]).toMatchObject({
    pageNum: 2,
    layerNum: 1,
    thickness: 300,
    stroke: {penType: 10, penColor: 0x9d},
  });
  for (const {data} of added) {
    expect(data.every((p: Point) => Number.isInteger(p.x + p.y))).toBe(true);
  }
});

test('removes the selection if it has the writing of the user in it', async () => {
  writeNote(['C', 200, 500], ['C', 200, 1000]);
  const {words, target} = await read('C', 'C');
  await insertDiagrams(itemsOf(words), target);
  expect(PluginCommAPI.setLassoBoxState).toHaveBeenCalledWith(2);
});

test('adds nothing on another page', async () => {
  writeNote(['C', 200, 500]);
  const {words, target} = await read('C');
  mockNote.page = 3;
  await expect(insertDiagrams(itemsOf(words), target)).rejects.toThrow(
    'Another page',
  );
  expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
});

test('adds nothing if one chord has no room', async () => {
  writeNote(['C', 200, 500], ['G', 200, 1000]);
  for (const y of [450, 620]) {
    mockNote.elements.push(
      mockElement([
        {x: 100, y},
        {x: 1800, y},
      ]),
    );
  }
  mockNote.selected = mockNote.elements.slice(0, 2);
  const {words, target} = await read('C', 'G');
  await expect(insertDiagrams(itemsOf(words), target)).rejects.toThrow(
    'no room under or over C.',
  );
  expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
});
