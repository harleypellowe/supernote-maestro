import {PluginFileAPI} from 'sn-plugin-lib';
import {boundsOf} from '../src/bounds';
import {chartOf, type Diagrams} from '../src/chart';
import {planChart, writeChart} from '../src/insertChart';
import {beatStrums} from '../src/sequence';
import {testChart} from './testChart';

// A note with pages, where a new page gets the number given.
const mockNote = {
  pages: [] as any[][],
  pending: [] as [any[], any[]][],
  page: 0,
  // How many pages can be added, and whether strokes get lost.
  room: 9,
  isLossy: false,
  template: {name: '', md5: ''},
  // What insertNotePage accepts.
  accepted: [] as string[],
  selected: 0,
  cache: new Set<string>(),
};
const mockOk = (result: unknown) => ({success: true, result});
const mockElement = (points: any[] = []) => {
  const accessor = (data: any[]) => ({
    size: async () => data.length,
    getRange: async (start: number, n: number) => data.slice(start, start + n),
    setRange: async (_: number, __: number, values: any[]) => {
      data.splice(0, data.length, ...values);
      return true;
    },
  });
  const uuid = String(Math.random());
  mockNote.cache.add(uuid);
  return {
    uuid,
    type: 0,
    data: points,
    stroke: {points: accessor(points), pressures: accessor([])},
  };
};
jest.mock('sn-plugin-lib', () => ({
  Element: {TYPE_STROKE: 0},
  FileUtils: {exists: async () => true, deleteFile: async () => true},
  PluginManager: {
    hasPermission: async () => 1,
    getPluginDirPath: async () => '/plugin/',
  },
  PluginNoteAPI: {saveCurrentNote: async () => mockOk(true)},
  PluginFileAPI: {
    getPageSize: async () => mockOk({width: 1920, height: 2560}),
    getElements: async (page: number) =>
      mockNote.pages[page]
        ? // An empty page may have no list.
          mockOk(mockNote.pages[page].length ? mockNote.pages[page] : null)
        : {success: false, error: {message: 'no such page'}},
    getNoteTotalPageNum: async () => mockOk(mockNote.pages.length),
    getNotePageTemplate: async () => mockOk(mockNote.template),
    generateNoteTemplatePng: async () => mockOk(true),
    insertNotePage: jest.fn(async ({page, template}) => {
      if (mockNote.room-- <= 0 || !mockNote.accepted.includes(template)) {
        return {success: false, error: {code: 802, message: 'no template'}};
      }
      mockNote.pages.splice(page, 0, []);
      return mockOk(true);
    }),
    insertElements: jest.fn(async (_path, page, elements) => {
      mockNote.pending.push([
        mockNote.pages[page],
        elements
          .filter((e: any) => mockNote.cache.has(e.uuid))
          .slice(mockNote.isLossy ? 1 : 0),
      ]);
      return mockOk(true);
    }),
  },
  PluginCommAPI: {
    getCurrentFilePath: async () => mockOk('/n.note'),
    getCurrentPageNum: async () => mockOk(mockNote.page),
    getLassoElements: async () =>
      mockOk(mockNote.pages[mockNote.page].slice(-mockNote.selected)),
    getNoteSystemTemplates: async () => [
      {name: 'style_white'},
      {name: 'style_8mm_ruled_line'},
    ],
    createElement: async () => mockOk(mockElement()),
    recycleElement: (uuid: string) => mockNote.cache.delete(uuid),
    reloadFile: async () => {
      mockNote.pending.forEach(([page, added]) => page.push(...added));
      mockNote.pending = [];
      return mockOk(true);
    },
    jumpToPage: async (page: number) => {
      mockNote.page = page;
      return mockOk(true);
    },
    lassoElements: async () => mockOk(true),
    setLassoBoxState: async () => mockOk(true),
  },
}));

const line = (y: number) =>
  mockElement([
    {x: 100, y},
    {x: 1800, y},
  ]);

const long = () => {
  const chart = testChart();
  return {...chart, bars: [1, 2, 3, 4].flatMap(() => chart.bars)};
};
const plan = (
  where: 'this' | 'new',
  chart = testChart(),
  diagrams: Diagrams = 'first',
) => planChart([{chart}], diagrams, where, '/n.note');
const counts = () => mockNote.pages.map(page => page.length);
const templates = () =>
  jest
    .mocked(PluginFileAPI.insertNotePage)
    .mock.calls.map(([{template}]) => template);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.assign(mockNote, {
    pages: [[line(50)], [line(100), line(150)], [line(70)]],
    pending: [],
    page: 1,
    room: 9,
    isLossy: false,
    template: {name: 'style_8mm_ruled_line_a5x2', md5: '0'},
    accepted: ['style_8mm_ruled_line', '/plugin/template.png', 'style_white'],
  });
  mockNote.cache.clear();
});

test('writes into free space on the open page', async () => {
  const found = await plan('this');
  expect(found.isNew).toBe(false);
  // Nothing happens before the writing.
  expect(counts()).toEqual([1, 2, 1]);
  await writeChart(found);
  expect(counts()).toEqual([1, 2 + found.pages[0].length, 1]);
  const added = mockNote.pages[1].slice(2).map(e => e.data);
  expect(boundsOf(added).top).toBeGreaterThan(150);
  expect(boundsOf(added).bottom).toBeLessThan(2560);
  expect(mockNote.page).toBe(1);
  expect(mockNote.cache.size).toBe(0);
});

test('offers a new page if this one is full', async () => {
  mockNote.pages[1] = [500, 1000, 1500, 2000].map(line);
  const found = await plan('this');
  expect(found.isNew).toBe(true);
  expect(found.pages).toHaveLength(1);
  expect(counts()).toEqual([1, 4, 1]);
  await writeChart(found);
  expect(counts()).toEqual([1, 4, found.pages[0].length, 1]);
  expect(mockNote.page).toBe(2);
  expect(templates()).toEqual(['style_8mm_ruled_line']);
});

test('continues a long chart on more pages, in order', async () => {
  mockNote.page = 2;
  const found = await plan('new', long(), 'all');
  const {length} = found.pages;
  expect(length).toBeGreaterThan(1);
  for (const strokes of found.pages) {
    const {top, bottom, left, right} = boundsOf(strokes);
    expect(Math.min(top, left)).toBeGreaterThan(80);
    expect(right).toBeLessThanOrEqual(1825);
    expect(bottom).toBeLessThanOrEqual(2560 - 95);
  }
  await writeChart(found);
  expect(counts()).toEqual([1, 2, 1, ...found.pages.map(p => p.length)]);
  // The first one is shown.
  expect(mockNote.page).toBe(3);
  expect(mockNote.cache.size).toBe(0);
});

test.each([
  ['custom', ['/plugin/template.png'], ['/plugin/template.png']],
  ['refused', ['style_white'], ['/plugin/template.png', 'style_white']],
])('copies a %s template', async (_, accepted, expected) => {
  mockNote.template = {name: 'mine', md5: 'ab12'};
  mockNote.accepted = accepted;
  await writeChart(await plan('new'));
  expect(templates()).toEqual(expected);
  expect(mockNote.pages).toHaveLength(4);
});

test('says what happened if pages cannot be added', async () => {
  mockNote.room = 0;
  await expect(writeChart(await plan('new'))).rejects.toThrow(
    'No page could be added. Nothing was changed.',
  );
  expect(counts()).toEqual([1, 2, 1]);

  mockNote.room = 1;
  await expect(writeChart(await plan('new', long(), 'all'))).rejects.toThrow(
    'The note has 1 more page now',
  );
  expect(counts()).toEqual([1, 2, 0, 1]);
});

test('never adds a second page after an error that came too late', async () => {
  jest.mocked(PluginFileAPI.insertNotePage).mockImplementationOnce(async () => {
    mockNote.pages.splice(2, 0, []);
    return {success: false, error: {message: 'late'}};
  });
  await expect(writeChart(await plan('new'))).rejects.toThrow(
    'The note has 1 more page now',
  );
  expect(counts()).toEqual([1, 2, 0, 1]);
});

test('notices missing strokes', async () => {
  mockNote.isLossy = true;
  await expect(writeChart(await plan('this'))).rejects.toThrow('incomplete');
});

test('writes nothing into another page or note', async () => {
  const found = await plan('this');
  mockNote.page = 0;
  await expect(writeChart(found)).rejects.toThrow('Another page is open');
  await expect(
    planChart([{chart: testChart()}], 'all', 'this', '/other.note'),
  ).rejects.toThrow('Another note is open');
  expect(counts()).toEqual([1, 2, 1]);
});

test('writes a song, and names the part with a bar that is too long', async () => {
  const song = [
    {title: 'Verse', chart: testChart()},
    {title: 'Chorus', chart: testChart()},
    {title: 'Verse'},
  ];
  const found = await planChart(song, 'all', 'new', '/n.note');
  await writeChart(found);
  expect(counts()).toEqual([1, 2, ...found.pages.map(p => p.length), 1]);

  const chart = testChart();
  chart.bars[2] = {...chart.bars[2], words: Array(60).fill('word')};
  await expect(
    planChart([song[0], {title: 'Bridge', chart}], 'all', 'new', '/n.note'),
  ).rejects.toThrow('Bar 3 of Bridge is too long');
  await expect(
    planChart([{title: '副歌'}], 'all', 'new', '/n.note'),
  ).rejects.toThrow('rename that sequence');
});

describe('what does not fit', () => {
  const withWords = (words: string) =>
    chartOf(
      {
        id: 'a',
        name: 'A',
        timeSignature: '4/4',
        bars: ['one', words].map(text => ({
          chords: [{slot: 0, name: 'F#m'}],
          strums: beatStrums('4/4'),
          words: text.split(' '),
        })),
      },
      new Map(),
    );

  test('makes the chart smaller for a long bar', async () => {
    const found = await plan('this', withWords('word '.repeat(19).trim()));
    expect(boundsOf(found.pages[0]).right).toBeLessThanOrEqual(1825);
  });

  test('names a bar that is too long, and letters it does not have', async () => {
    await expect(
      plan('this', withWords('word '.repeat(60).trim())),
    ).rejects.toThrow('Bar 2 is too long');
    await expect(plan('this', withWords('a 歌 b 歌'))).rejects.toThrow(
      'no letters to write “歌”.',
    );
  });
});
