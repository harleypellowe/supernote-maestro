import {PluginFileAPI} from 'sn-plugin-lib';
import {runTest, type Options} from '../src/sequenceTest';

// A note with pages, where a new page goes before or after the one given.
const mockNote = {
  pages: [] as any[][],
  pending: [] as [any[], any[]][],
  page: 0,
  offset: 0,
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
        ? mockOk(mockNote.pages[page])
        : {success: false, error: {message: 'no such page'}},
    getNoteTotalPageNum: async () => mockOk(mockNote.pages.length),
    getNotePageTemplate: async () => mockOk(mockNote.template),
    generateNoteTemplatePng: async () => mockOk(true),
    insertNotePage: jest.fn(async ({page, template}) => {
      if (!mockNote.accepted.includes(template)) {
        return {success: false, error: {code: 802, message: 'no template'}};
      }
      mockNote.pages.splice(page + mockNote.offset, 0, []);
      return mockOk(true);
    }),
    insertElements: jest.fn(async (_path, page, elements) => {
      mockNote.pending.push([
        mockNote.pages[page],
        elements.filter((e: any) => mockNote.cache.has(e.uuid)),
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
const run = async (changes: Partial<Options>) => {
  const lines: string[] = [];
  await runTest({where: 'this', diagrams: 'first', batch: 20, ...changes}, l =>
    lines.push(l),
  );
  return lines;
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockNote, {
    pages: [[line(50)], [line(100), line(150)], [line(70)]],
    pending: [],
    page: 1,
    offset: 0,
    template: {name: 'style_8mm_ruled_line_a5x2', md5: '0'},
    accepted: ['style_8mm_ruled_line', '/plugin/template.png', 'style_white'],
  });
  mockNote.cache.clear();
});

test.each([1, 20])('adds the chart to this page, %s at once', async batch => {
  const lines = await run({batch});
  expect(mockNote.pages.map(p => p.length > 100)).toEqual([false, true, false]);
  // Under what is written there.
  const added = mockNote.pages[1].slice(2);
  expect(added.every(e => e.data.every((p: any) => p.y > 150))).toBe(true);
  expect(lines.some(l => l.startsWith('All strokes are there'))).toBe(true);
  expect(mockNote.cache.size).toBe(0);
});

test.each([
  ['before', 0, 2],
  ['after', -1, 1],
])(
  'finds the empty page if pages go %s the one given',
  async (_, offset, page) => {
    mockNote.offset = offset;
    await run({where: 'new'});
    expect(mockNote.pages).toHaveLength(4);
    expect(mockNote.page).toBe(page);
    expect(mockNote.pages[page].length).toBeGreaterThan(100);
    expect(mockNote.pages.filter(p => p.length > 2)).toHaveLength(1);
  },
);

test.each([
  ['system', 'style_8mm_ruled_line_a5x2', '0', 'style_8mm_ruled_line'],
  ['custom', 'style_white_mine', 'ab12', '/plugin/template.png'],
])('uses the %s template of the page', async (_, name, md5, expected) => {
  mockNote.template = {name, md5};
  await run({where: 'new'});
  const calls = jest.mocked(PluginFileAPI.insertNotePage).mock.calls;
  expect(calls.map(([{template}]) => template)).toEqual([expected]);
});

test('adds a white page if no other way works', async () => {
  mockNote.accepted = ['style_white'];
  const lines = await run({where: 'new'});
  expect(lines.filter(l => l.startsWith('Not with'))).toHaveLength(2);
  expect(mockNote.pages).toHaveLength(4);
});

test('writes nothing if no page can be added', async () => {
  mockNote.accepted = [];
  await expect(run({where: 'new'})).rejects.toThrow('No page could be added');
  expect(mockNote.pages).toHaveLength(3);
  expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
});

test('writes nothing if the new page is somewhere else', async () => {
  mockNote.offset = 1;
  await expect(run({where: 'new'})).rejects.toThrow('not next to this one');
  expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
});

test('writes nothing if there is no room', async () => {
  mockNote.pages[1] = [400, 900, 1400, 1900, 2400].map(line);
  await expect(run({})).rejects.toThrow('no free space');
  expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
});
