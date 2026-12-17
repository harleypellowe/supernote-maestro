import {PluginCommAPI, PluginFileAPI, type Point} from 'sn-plugin-lib';
import {boundsOf} from '../src/bounds';
import {parseChord} from '../src/chord';
import {TIME_SIGNATURES} from '../src/defaults';
import {
  replaceWord,
  writeChords,
  writeTempo,
  writeWords,
  type NewChord,
} from '../src/insert';
import {
  findSectionNames,
  findWord,
  readPageLines,
  readSelection,
} from '../src/lasso';
import {shapeOf} from '../src/shapes';
import {textOfLine} from '../src/song';
import {STANDARD} from '../src/tuning';
import {SLANTED, UPRIGHT} from './handwriting';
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
// Supernote numbers the elements of a page from 1.
const mockNumber = () =>
  mockNote.elements.forEach((e, i) => {
    e.numInPage = i + 1;
  });
const mockOk = (result: unknown) => ({success: true, result});

jest.mock('sn-plugin-lib', () => ({
  Element: {TYPE_STROKE: 0},
  PluginManager: {hasPermission: async () => 1},
  PluginNoteAPI: {saveCurrentNote: async () => mockOk(true)},
  PluginFileAPI: {
    getPageSize: async () => mockOk({width: 1920, height: 2560}),
    getElements: async () => {
      mockNumber();
      mockNote.elements.forEach(e => mockNote.cache.add(e.uuid));
      return mockOk(mockNote.elements);
    },
    insertElements: jest.fn(async (_path, _page, elements) => {
      mockNote.pending = elements.filter((e: any) =>
        mockNote.cache.has(e.uuid),
      );
      return mockOk([]);
    }),
    deleteElements: jest.fn(async (_path, _page, numbers) => {
      mockNote.elements = mockNote.elements.filter(
        e => !numbers.includes(e.numInPage),
      );
      return mockOk(true);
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
      // At the start, so that the numbers of the others change.
      mockNote.elements = [...mockNote.pending, ...mockNote.elements];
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
const read = async (...texts: (string | Error)[]) => {
  mockNote.texts = texts;
  return (await readSelection())!;
};
const itemsOf = (words: Awaited<ReturnType<typeof read>>['words']) =>
  words.flatMap(({chord, box}): NewChord[] =>
    chord
      ? [{name: chord.name, shape: shapeOf(chord, STANDARD)!, box, old: null}]
      : [],
  );

beforeEach(() => jest.clearAllMocks());

test('reads each chord name, and skips bar lines', async () => {
  writeNote(['C', 200, 500], ['|', 450, 500], ['Am7', 600, 500]);
  const {words, target} = await read('C', 'l', 'Am 7');
  expect(words.map(word => word.chord?.name)).toEqual(['C', 'Am7']);
  expect(target).toMatchObject({page: 2, layer: 1});
  expect(mockNote.cache.size).toBe(0);
});

describe('chords and lyrics in one selection', () => {
  const barLine = (x: number, top: number, bottom: number) => {
    const line = mockElement([
      {x, y: top},
      {x: x + 4, y: bottom},
    ]);
    mockNote.elements = [...mockNote.elements, line];
    mockNote.selected = mockNote.elements;
  };

  test('tells them apart, and reads the lyrics as a whole', async () => {
    writeNote(
      ['C', 200, 500],
      ['Am', 700, 500],
      ['of', 200, 700],
      // With a dot, which is not a word of its own.
      ['i', 500, 700],
      ['of', 800, 700],
      ['i', 1100, 700],
    );
    // Three words are enough to know that the line has no chords.
    const {
      words,
      allWords,
      songLines: lines,
    } = await read(...['C', 'Am', 'oil', 'off', 'fig', 'oil of figs now']);
    expect(words.map(word => word.chord?.name)).toEqual(['C', 'Am']);
    expect(allWords).toHaveLength(6);
    expect(lines.map(line => [line.kind, textOfLine(line)])).toEqual([
      ['chords', 'C Am'],
      ['lyrics', 'oil of figs now'],
    ]);
    expect(lines[1].items[2].left).toBeCloseTo(800, -2);
    expect(mockNote.texts).toHaveLength(0);
    expect(mockNote.cache.size).toBe(0);
  });

  test('finds bar lines, also through both lines', async () => {
    writeNote(
      ['C', 200, 500],
      ['|', 500, 500],
      ['Am', 700, 500],
      ['of', 200, 700],
    );
    barLine(1000, 480, 780);
    const {songLines: lines} = await read('C', 'l', 'Am', 'oil', 'oil');
    expect(lines).toHaveLength(2);
    expect(lines[0].items).toHaveLength(2);
    const [short, long] = [...lines[0].barLines].sort((a, b) => a - b);
    expect(short).toBeCloseTo(500, -2);
    expect(long).toBeCloseTo(1000, -1);
  });

  const draw = (strokes: Point[][]) => {
    mockNote.elements = strokes.map(points => mockElement(points));
    mockNote.selected = mockNote.elements;
  };

  test.each([
    ['slanted', SLANTED, '| C | F G | Em | C |'],
    ['upright', UPRIGHT, '| C | F G | Em | C'],
  ])('finds %s bar lines in real handwriting', async (_, strokes, text) => {
    draw(strokes);
    const {
      words,
      songLines: lines,
      target,
    } = await read('C', 'F', 'G', 'Em', 'c');
    expect(words.map(word => word.chord?.name)).toEqual([
      'C',
      'F',
      'G',
      'Em',
      'C',
    ]);
    expect(lines.map(textOfLine)).toEqual([text]);
    // Of the letters, for the size of what Maestro writes.
    expect(target.writingHeight).toBeLessThan(85);
    expect(mockNote.texts).toHaveLength(0);
  });

  test('finds short bar lines that were read together with a chord', async () => {
    // Only a little higher than the letters.
    const shorten = (stroke: Point[]) => {
      const {top, bottom} = boundsOf([stroke]);
      return bottom - top > 120
        ? stroke.filter(p => p.y > 715 && p.y < 825)
        : stroke;
    };
    draw(SLANTED.map(shorten));
    const {words, songLines: lines} = await read(
      ...['/', 'C', '/', 'F', 'G', '/Em', 'Em', '/', 'C', '/'],
    );
    expect(words.map(word => word.chord?.name)).toEqual([
      'C',
      'F',
      'G',
      'Em',
      'C',
    ]);
    expect(lines.map(textOfLine)).toEqual(['| C | F G | Em | C |']);
  });

  test('finds bar lines among the lyrics, but not the word I', async () => {
    writeNote(
      ['|', 100, 500],
      ['of', 200, 500],
      ['|', 500, 500],
      ['of', 700, 500],
      ['|', 1000, 500],
      ['of', 1200, 500],
    );
    // A slanted one, through the line.
    const line = mockElement([
      {x: 1560, y: 440},
      {x: 1500, y: 740},
    ]);
    mockNote.elements = [...mockNote.elements, line];
    mockNote.selected = mockNote.elements;
    const {songLines: lines} = await read(
      ...['/', 'Hey,', 'I', 'think', "you're"],
      "/ Hey, I think/ you're",
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].kind).toBe('lyrics');
    expect(textOfLine(lines[0])).toBe("| Hey, I think | you're |");
  });
});

describe('names of sections', () => {
  const found = (lines: Awaited<ReturnType<typeof readPageLines>>) =>
    lines.map(line => [line.isName ? 'name' : line.kind, textOfLine(line)]);
  /** A wide line with the marker. */
  const highlight = (left: number, right: number, y: number) => {
    const line = mockElement([
      {x: left, y},
      {x: right, y: y + 5},
    ]);
    line.stroke.penType = 11;
    mockNote.elements = [...mockNote.elements, line];
    mockNote.selected = mockNote.elements;
  };

  test('finds them on lines of their own in the selection', async () => {
    writeNote(
      ['of', 200, 500],
      ['C', 200, 700],
      ['Am', 600, 700],
      ['of', 200, 900],
    );
    const {songLines, words} = await read('V2', 'C', 'Am', 'out', 'Out');
    expect(found(songLines)).toEqual([
      ['name', 'Verse 2'],
      ['chords', 'C Am'],
      ['name', 'Outro'],
    ]);
    expect(words.map(word => word.chord?.name)).toEqual(['C', 'Am']);
    expect(mockNote.texts).toHaveLength(0);
  });

  test('finds one that is close to the lyrics under it', async () => {
    // The lines have only 5 pixels between them.
    writeNote(
      ['Coffo', 200, 500],
      ['Bomo', 200, 575],
      ['ooo', 550, 575],
      ['mAi', 800, 575],
    );
    const {songLines, lines} = await read(
      ...['Outro', 'Outro', 'Here', 'are', 'lyrics', 'Here are lyrics'],
    );
    expect(found(songLines)).toEqual([
      ['name', 'Outro'],
      ['lyrics', 'Here are lyrics'],
    ]);
    expect(lines.map(line => line.words.length)).toEqual([1, 3]);
    expect(mockNote.texts).toHaveLength(0);
  });

  test('finds one that was read as one word with the line under it', async () => {
    writeNote(['Coffo', 200, 500]);
    const raw = 'Outro\nBoom-ba-duh-boom...';
    const {songLines} = await read(raw, raw);
    expect(found(songLines)).toEqual([
      ['name', 'Outro'],
      ['lyrics', 'Boom-ba-duh-boom...'],
    ]);
  });

  test('finds one that was read together with the lyrics', async () => {
    writeNote(['Coffo', 200, 500], ['ooo', 700, 500]);
    const {songLines, lines} = await read(
      ...['OutroHere', 'are', 'OutroHere are'],
    );
    expect(found(songLines)).toEqual([
      ['name', 'Outro'],
      ['lyrics', 'Here are'],
    ]);
    expect(lines.map(line => line.text)).toEqual(['OutroHere are']);
  });

  test('finds a highlighted one next to chords', async () => {
    writeNote(['of', 200, 500], ['C', 600, 500], ['Am', 900, 500]);
    highlight(180, 330, 530);
    const {songLines, target} = await read('Chorus', 'C', 'Am');
    expect(found(songLines)).toEqual([
      ['name', 'Chorus'],
      ['chords', 'C Am'],
    ]);
    expect(target.pen.type).toBe(16);
  });

  test('leaves a highlighted word in the lyrics', async () => {
    writeNote(['of', 200, 500], ['of', 600, 500]);
    highlight(180, 330, 530);
    const {songLines} = await read('love', 'love', 'me', 'love me');
    expect(found(songLines)).toEqual([['lyrics', 'love me']]);
  });

  test('looks only at short lines and headings of the page', async () => {
    writeNote(
      ['of', 200, 500],
      ...[200, 500, 800, 1100, 1400].map((x): [string, number, number] => [
        'of',
        x,
        700,
      ]),
      ...[200, 500, 800, 1100, 1400].map((x): [string, number, number] => [
        'of',
        x,
        900,
      ]),
    );
    // Nothing is selected.
    mockNote.selected = [];
    mockNote.elements.push({
      ...mockElement(),
      type: 100,
      stroke: null,
      title: {X: 180, Y: 880, width: 150, height: 110},
    });
    mockNote.texts = ['Intro', 'Chorus:'];
    expect(await findSectionNames()).toEqual(['Intro', 'Chorus']);
    expect(mockNote.texts).toHaveLength(0);
    expect(mockNote.cache.size).toBe(0);
  });

  test('reads the whole page', async () => {
    writeNote(['of', 200, 500], ['C', 200, 700]);
    mockNote.selected = [];
    mockNote.texts = ['Bridge', 'Bridge', 'C'];
    expect(found(await readPageLines())).toEqual([
      ['name', 'Bridge'],
      ['chords', 'C'],
    ]);
    expect(mockNote.cache.size).toBe(0);
    mockNote.elements = [];
    expect(await readPageLines()).toEqual([]);
  });
});

test('still offers a chord that could not be read', async () => {
  jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
  writeNote(['C', 200, 500], ['G', 600, 500]);
  const {words} = await read(new Error('busy'), 'G');
  expect(words.map(word => word.chord?.name ?? null)).toEqual([null, 'G']);
});

test('adds the diagrams and leaves only them selected', async () => {
  writeNote(['C', 200, 500], ['Am', 600, 500], ['F', 1000, 500]);
  const before = mockNote.elements;
  const {words, target} = await read('C', 'Am', 'F');
  await writeChords(itemsOf(words), target);
  const added = mockNote.elements.filter(e => !before.includes(e));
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
  await writeChords(itemsOf(words), target);
  expect(PluginCommAPI.setLassoBoxState).toHaveBeenCalledWith(2);
});

test('adds nothing on another page', async () => {
  writeNote(['C', 200, 500]);
  const {words, target} = await read('C');
  mockNote.page = 3;
  await expect(writeChords(itemsOf(words), target)).rejects.toThrow(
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
  await expect(writeChords(itemsOf(words), target)).rejects.toThrow(
    'no room under or over C.',
  );
  expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
});

describe('writing the tempo', () => {
  const addTempo = async (time: string | null = null) => {
    const {words, target} = await read('C', 'Am');
    const before = mockNote.elements;
    const items = itemsOf(words).map(item => ({...item, shape: item.shape!}));
    await writeTempo(108, time, items, target);
    const added = mockNote.elements.filter(e => !before.includes(e));
    return {words, target, added, box: boundsOf(added.map(e => e.data))};
  };
  const addLine = (y: number) => {
    const line = mockElement([
      {x: 100, y},
      {x: 1800, y},
    ]);
    mockNote.elements = [...mockNote.elements, line];
  };

  test('puts it over the first chord, like the handwriting', async () => {
    writeNote(['C', 200, 500], ['Am', 600, 500]);
    const old = mockNote.elements;
    const {added, box} = await addTempo();
    expect(Math.abs(box.left - 200)).toBeLessThan(10);
    expect(box.bottom).toBeLessThan(490);
    expect(box.bottom).toBeGreaterThan(430);
    expect(added[0]).toMatchObject({
      layerNum: 1,
      thickness: 400,
      stroke: {penType: 16, penColor: 0x9d},
    });
    expect(mockNote.selected).toEqual(added);
    expect(old.every(e => mockNote.elements.includes(e))).toBe(true);
    expect(PluginFileAPI.deleteElements).not.toHaveBeenCalled();
    expect(mockNote.cache.size).toBe(0);
  });

  test('puts the time signature in front', async () => {
    writeNote(['C', 200, 500], ['Am', 600, 500]);
    const alone = (await addTempo()).box;
    for (const time of TIME_SIGNATURES) {
      writeNote(['C', 200, 500], ['Am', 600, 500]);
      const {box} = await addTempo(time);
      expect(Math.abs(box.left - alone.left)).toBeLessThan(10);
      expect(box.right - alone.right).toBeGreaterThan(100);
      expect(box.bottom).toBeLessThan(490);
    }
  });

  test('is not taken for a chord when it is selected later', () => {
    for (const text of [...TIME_SIGNATURES, '96 BPM', '6/8 96 BPM']) {
      expect(parseChord(text)).toBeNull();
    }
  });

  test('leaves room for diagrams that have to go over the names', async () => {
    writeNote(['C', 200, 500], ['Am', 600, 500]);
    addLine(620);
    const {words, target, added, box} = await addTempo();
    const before = mockNote.elements;
    await writeChords(itemsOf(words), target);
    const diagrams = boundsOf(
      mockNote.elements.filter(e => !before.includes(e)).map(e => e.data),
    );
    expect(added.length).toBeGreaterThan(5);
    expect(diagrams.bottom).toBeLessThan(500);
    expect(diagrams.top).toBeGreaterThan(box.bottom);
  });

  test('stays on the page next to the right edge', async () => {
    writeNote(['C', 1800, 500]);
    expect((await addTempo()).box.right).toBeLessThan(1920);
  });

  test('adds nothing if there is no room', async () => {
    writeNote(['C', 200, 500], ['Am', 600, 500]);
    for (let y = 100; y < 500; y += 60) {
      addLine(y);
    }
    await expect(addTempo()).rejects.toThrow('no room for the tempo');
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
  });
});

describe('adding a chord after the last one', () => {
  const add = async (shape: NewChord['shape'] = null) => {
    const {words, target} = await read('C', 'Am');
    const {box, strokes} = words[words.length - 1];
    const after = {strokes, lineStart: words[0].box.left};
    const before = mockNote.elements;
    await writeChords([{name: 'F', box, shape, old: null, after}], target);
    return mockNote.elements.filter(e => !before.includes(e));
  };
  const isLeftOf = (x: number) => (e: any) =>
    e.data.every((p: Point) => p.x < x);

  test('writes it on the same line, like the handwriting', async () => {
    writeNote(['C', 200, 500], ['Am', 600, 500]);
    const old = mockNote.elements;
    const added = await add();
    const points = added.flatMap(e => e.data as Point[]);
    expect(Math.min(...points.map(p => p.y))).toBe(500);
    expect(Math.max(...points.map(p => p.y))).toBe(570);
    expect(Math.min(...points.map(p => p.x))).toBeGreaterThan(700);
    expect(added[0]).toMatchObject({
      layerNum: 1,
      thickness: 400,
      stroke: {penType: 16, penColor: 0x9d},
    });
    expect(old.every(e => mockNote.elements.includes(e))).toBe(true);
    expect(PluginFileAPI.deleteElements).not.toHaveBeenCalled();
    expect(mockNote.selected).toEqual(added);
    // So that the next ideas can follow it.
    mockNote.selected = mockNote.elements;
    // A new selection is in the cache again.
    mockNote.elements.forEach(e => mockNote.cache.add(e.uuid));
    const {words} = await read('C', 'Am', 'F');
    expect(words.map(word => word.chord?.name)).toEqual(['C', 'Am', 'F']);
  });

  test('adds a diagram under the new name', async () => {
    writeNote(['C', 200, 500], ['Am', 600, 500]);
    const added = await add(shapeOf(parseChord('F')!, STANDARD));
    const diagram = added.filter(e => e.stroke.penType === 10);
    expect(diagram.length).toBeGreaterThan(5);
    expect(diagram.some(isLeftOf(700))).toBe(false);
    expect(diagram.every(e => e.data.every((p: Point) => p.y > 570))).toBe(
      true,
    );
  });

  test('goes to the start of the next line if this one is full', async () => {
    writeNote(['C', 200, 500], ['Am', 1780, 500]);
    const added = await add();
    const points = added.flatMap(e => e.data as Point[]);
    expect(Math.abs(Math.min(...points.map(p => p.x)) - 200)).toBeLessThan(2);
    expect(Math.min(...points.map(p => p.y))).toBeGreaterThan(590);
  });

  test('adds nothing if there is no room', async () => {
    writeNote(['C', 200, 500], ['Am', 600, 500]);
    for (let y = 400; y < 1200; y += 40) {
      mockNote.elements = [
        ...mockNote.elements,
        mockElement([
          {x: y === 520 || y === 560 ? 730 : 100, y},
          {x: 1800, y},
        ]),
      ];
    }
    mockNote.selected = mockNote.elements.slice(0, 4);
    const {words, target} = await read('C', 'Am');
    const {box, strokes} = words[words.length - 1];
    const after = {strokes, lineStart: 200};
    await expect(
      writeChords([{name: 'F', box, shape: null, old: null, after}], target),
    ).rejects.toThrow('no room to write F');
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
  });
});

describe('replacing names', () => {
  const renamed = (
    words: Awaited<ReturnType<typeof read>>['words'],
    names: string[],
    withDiagrams = false,
  ) =>
    words.map(
      ({box, strokes}, i): NewChord => ({
        name: names[i],
        box,
        shape: withDiagrams ? shapeOf(parseChord(names[i])!, STANDARD) : null,
        old: strokes,
      }),
    );
  /** Lyrics under the names, which are not selected. */
  function addLyrics() {
    const lyrics = write('Co', 200, 900).map(points => mockElement(points));
    mockNote.elements = [...lyrics, ...mockNote.elements];
    return lyrics;
  }

  test.each([false, true])(
    'removes the old names and nothing else (diagrams: %s)',
    async withDiagrams => {
      writeNote(['C', 200, 500], ['Am', 600, 500]);
      const old = mockNote.elements;
      const lyrics = addLyrics();
      const {words, target} = await read('C', 'Am');
      await writeChords(renamed(words, ['D', 'Bm'], withDiagrams), target);
      const {elements} = mockNote;
      expect(elements.filter(e => old.includes(e))).toEqual([]);
      expect(elements.filter(e => lyrics.includes(e))).toEqual(lyrics);
      const added = elements.filter(e => !lyrics.includes(e));
      // Like the handwriting.
      expect(added[0]).toMatchObject({
        layerNum: 1,
        thickness: 400,
        stroke: {penType: 16, penColor: 0x9d},
      });
      expect(added.some(e => e.stroke.penType === 10)).toBe(withDiagrams);
      expect(mockNote.selected).toEqual(added);
      expect(mockNote.cache.size).toBe(0);
    },
  );

  test('removes a name that is written twice in one place only once', async () => {
    writeNote(['C', 200, 500]);
    const copy = write('C', 200, 500).map(points => mockElement(points));
    const selected = mockNote.elements;
    mockNote.elements = [...selected, ...copy];
    const {words, target} = await read('C');
    await writeChords(renamed(words, ['D']), target);
    expect(
      jest.mocked(PluginFileAPI.deleteElements).mock.calls[0][2],
    ).toHaveLength(1);
  });

  test('changes nothing if the names are not there any more', async () => {
    writeNote(['C', 200, 500], ['G', 600, 500]);
    const {words, target} = await read('C', 'G');
    mockNote.elements = mockNote.elements.slice(1);
    await expect(
      writeChords(renamed(words, ['D', 'A']), target),
    ).rejects.toThrow('Nothing was changed');
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
    expect(PluginFileAPI.deleteElements).not.toHaveBeenCalled();
  });

  test('changes nothing if a new name has no room', async () => {
    writeNote(['C', 200, 500]);
    mockNote.elements = [
      ...mockNote.elements,
      mockElement([
        {x: 250, y: 450},
        {x: 250, y: 650},
      ]),
    ];
    const {words, target} = await read('C');
    await expect(writeChords(renamed(words, ['Ebm7']), target)).rejects.toThrow(
      'no room to write Ebm7',
    );
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
  });

  test('keeps the old names if the new ones did not arrive', async () => {
    writeNote(['C', 200, 500]);
    const {words, target} = await read('C');
    jest
      .mocked(PluginFileAPI.insertElements)
      .mockImplementationOnce(async () => mockOk([]));
    await expect(writeChords(renamed(words, ['D']), target)).rejects.toThrow(
      'the old names were not removed',
    );
    expect(PluginFileAPI.deleteElements).not.toHaveBeenCalled();
  });

  test('says so if the old names cannot be removed', async () => {
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    writeNote(['C', 200, 500]);
    const {words, target} = await read('C');
    jest
      .mocked(PluginFileAPI.deleteElements)
      .mockImplementationOnce(async () => ({success: false}));
    await expect(writeChords(renamed(words, ['D']), target)).rejects.toThrow(
      'the old ones could not be removed',
    );
  });

  test('says so if the old names are still there afterwards', async () => {
    writeNote(['C', 200, 500]);
    const {words, target} = await read('C');
    jest
      .mocked(PluginFileAPI.deleteElements)
      .mockImplementationOnce(async () => mockOk(true));
    await expect(writeChords(renamed(words, ['D']), target)).rejects.toThrow(
      'may not have been removed correctly',
    );
  });
});

describe('rhymes', () => {
  test('writes the chosen words under the selection, and selects only them', async () => {
    writeNote(['Cof', 200, 500]);
    const before = mockNote.elements;
    // Each word first, and then the line.
    const {target, strokes} = await read('night', 'night');
    await writeWords(['light', 'fight'], strokes, target);
    const added = mockNote.elements.filter(e => !before.includes(e));
    expect(added.length).toBeGreaterThan(5);
    expect(mockNote.selected).toEqual(added);
    // In the pen of the writing, which was not a marker.
    expect(added[0]).toMatchObject({
      pageNum: 2,
      layerNum: 1,
      thickness: 400,
      stroke: {penType: 16, penColor: 0x9d},
    });
    const lowest = Math.max(...strokes.flat().map(p => p.y));
    for (const {data} of added) {
      expect(data.every((p: Point) => p.y > lowest)).toBe(true);
    }
  });

  test('adds nothing if there is no room', async () => {
    writeNote(['Cof', 200, 500]);
    // Each word first, and then the line.
    const {target, strokes} = await read('night', 'night');
    // Lines across the whole page, close together.
    for (let y = 10; y < 2560; y += 40) {
      mockNote.elements.push(
        mockElement([
          {x: 0, y},
          {x: 1920, y},
        ]),
      );
    }
    await expect(writeWords(['light'], strokes, target)).rejects.toThrow(
      'There is no room for the words',
    );
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
  });
});

describe('lyrics', () => {
  test('reads the selection line by line, from top to bottom', async () => {
    writeNote(
      ['om', 200, 500],
      ['moom', 600, 500],
      ['DAG', 200, 700],
      ['Gm', 200, 900],
    );
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const {lines, target, strokes} = await read(
      ...['all', 'night', 'all  night\n'],
      new Error('busy'),
      ...['long', 'long'],
    );
    expect(target).toMatchObject({page: 2, layer: 1, notePath: '/n.note'});
    expect(strokes).toHaveLength(mockNote.elements.length);
    expect(lines.map(line => line.text)).toEqual(['all night', null, 'long']);
    expect(lines.map(line => line.words.length)).toEqual([2, 1, 1]);
    expect(lines.some(line => line.isChords)).toBe(false);
    expect(mockNote.cache.size).toBe(0);
  });

  test('tells lines of chords from lyrics', async () => {
    writeNote(
      ['C', 200, 500],
      ['|', 450, 500],
      ['Am', 600, 500],
      ['of', 200, 700],
    );
    const {lines} = await read('C', 'l', 'Am', 'oil', 'oil');
    expect(lines.map(({text, isChords}) => [text, isChords])).toEqual([
      ['C Am', true],
      ['oil', false],
    ]);
  });

  // They look like a bar line and a chord.
  test.each([
    ['I', '|'],
    ['am', 'Am'],
  ])('keeps the word "%s"', async (text, ink) => {
    writeNote([ink, 200, 500]);
    const {lines} = await read(text);
    expect(lines).toMatchObject([{text, isChords: false}]);
  });

  test('returns null if nothing is selected', async () => {
    mockNote.elements = [];
    mockNote.selected = [];
    expect(await readSelection()).toBeNull();
    expect(await readSelection(false)).toBeNull();
  });

  test('reports an error of the SDK only if there should be a selection', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const failed = {success: false, error: {code: 1, message: 'no lasso'}};
    jest
      .spyOn(PluginCommAPI, 'getLassoElements')
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(failed);
    expect(await readSelection(false)).toBeNull();
    await expect(readSelection(true)).rejects.toThrow('no lasso');
  });
});

describe('replacing a word', () => {
  // What the recognition returns: first the line, then single words to find the right one.
  const open = async (line: string, ...texts: string[]) => {
    // Before the line, it reads up to three words to see that they are not chords.
    const groups = {'of moom om': 3, 'moom moom': 3, moom: 1}[line]!;
    const result = await read(...Array(groups).fill('oil'), line, ...texts);
    mockNote.elements.forEach(e => mockNote.cache.add(e.uuid));
    return result;
  };
  const parts = ['of', 'moom', 'om'];
  const threeWords = () =>
    writeNote(['of', 200, 500], ['moom', 500, 500], ['om', 900, 500]);

  test('puts the new word where the old one was, and removes only that', async () => {
    threeWords();
    const before = mockNote.elements;
    const {lines, target} = await open('of moom om', 'moom');
    const strokes = await findWord(lines[0], {position: 1, parts});
    expect(strokes).toEqual(lines[0].words[1]);
    await replaceWord('moon', {text: 'moom', strokes}, target);

    const removed = before.filter(e => !mockNote.elements.includes(e));
    expect(removed.map(e => e.data)).toEqual(strokes);
    const added = mockNote.elements.filter(e => !before.includes(e));
    expect(mockNote.selected).toEqual(added);
    expect(added[0]).toMatchObject({
      layerNum: 1,
      thickness: 400,
      stroke: {penType: 16, penColor: 0x9d},
    });
    // The same left edge, line and height.
    const [was, is] = [strokes.flat(), added.flatMap(e => e.data as Point[])];
    for (const edge of [
      (all: Point[]) => Math.min(...all.map(p => p.x)),
      (all: Point[]) => Math.min(...all.map(p => p.y)),
      (all: Point[]) => Math.max(...all.map(p => p.y)),
    ]) {
      expect(Math.abs(edge(is) - edge(was))).toBeLessThan(3);
    }
    expect(mockNote.cache.size).toBe(0);
  });

  test('stands on the same line if only the new word goes below it', async () => {
    writeNote(['moom', 500, 500]);
    const {lines, target} = await open('moom');
    const strokes = await findWord(lines[0], {position: 0, parts: ['moom']});
    await replaceWord('gloom', {text: 'moom', strokes}, target);
    const ys = mockNote.elements.flatMap(e => e.data.map((p: Point) => p.y));
    // Letters stand on 570: "l" starts at 500, and "g" ends 3 tenths below.
    expect(Math.abs(Math.min(...ys) - 500)).toBeLessThan(3);
    expect(Math.abs(Math.max(...ys) - 591)).toBeLessThan(6);
  });

  test('finds a word that was written in two pieces', async () => {
    writeNote(
      ['of', 200, 500],
      ['mo', 500, 500],
      ['om', 700, 500],
      ['om', 1000, 500],
    );
    const {lines} = await open(
      'of moom om',
      ...['of', 'mo', 'om', 'om'],
      ...['ofmo', 'moom', 'omom'],
    );
    expect(await findWord(lines[0], {position: 1, parts})).toEqual([
      ...lines[0].words[1],
      ...lines[0].words[2],
    ]);
  });

  test('finds the right one of two copies', async () => {
    writeNote(['moom', 200, 500], ['moom', 600, 500], ['of', 1000, 500]);
    // One group more than words, so the place alone does not tell.
    const {lines} = await open('moom moom', 'moom', 'moom', 'of');
    expect(
      await findWord(lines[0], {position: 1, parts: ['moom', 'moom']}),
    ).toEqual(lines[0].words[1]);
  });

  test('finds nothing rather than the wrong word', async () => {
    threeWords();
    const {lines} = await open(
      'of moom om',
      ...['xx', 'of', 'xx', 'om'],
      ...['a', 'b', 'c'],
    );
    await expect(findWord(lines[0], {position: 1, parts})).rejects.toThrow(
      'could not tell which strokes are “moom”',
    );
    expect(mockNote.cache.size).toBe(0);
  });

  test('changes nothing if the new word has no room', async () => {
    threeWords();
    const {lines, target} = await open('of moom om', 'moom');
    const strokes = await findWord(lines[0], {position: 1, parts});
    await expect(
      replaceWord('honeymoon-afternoons', {text: 'moom', strokes}, target),
    ).rejects.toThrow('There is no room');
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
    expect(PluginFileAPI.deleteElements).not.toHaveBeenCalled();
  });

  test('keeps the old word if the new one did not arrive', async () => {
    threeWords();
    const {lines, target} = await open('of moom om', 'moom');
    const strokes = await findWord(lines[0], {position: 1, parts});
    jest
      .mocked(PluginFileAPI.insertElements)
      .mockImplementationOnce(async () => mockOk([]));
    await expect(
      replaceWord('moon', {text: 'moom', strokes}, target),
    ).rejects.toThrow('the old one was not removed');
    expect(PluginFileAPI.deleteElements).not.toHaveBeenCalled();
  });
});
