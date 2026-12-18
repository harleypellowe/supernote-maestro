import {
  chordsOverLyrics,
  fileNameOf,
  sheetOf,
  toChordPro,
  toText,
} from '../src/exportSong';
import {toPdf, winAnsi} from '../src/pdf';

jest.mock('sn-plugin-lib', () => ({}));
import {beatStrums, type Bar, type Sequence} from '../src/sequence';

const bar = (chords: [number, string][], words: string[] = []): Bar => ({
  chords: chords.map(([slot, name]) => ({slot, name})),
  strums: beatStrums('4/4'),
  words,
});

const VERSE: Sequence = {
  id: 'v',
  name: 'Verse 1',
  timeSignature: '4/4',
  bars: [
    bar([[0, 'G']], ['Out', 'on', 'the']),
    bar([[0, 'D']], ['open', 'road']),
    bar([[0, 'Em'], [4, 'C']], ['we', 'drove', 'all', 'night']),
    bar([], ['long']),
  ],
};
const INTRO: Sequence = {
  id: 'i',
  name: 'Intro',
  timeSignature: '4/4',
  bars: [bar([[0, 'G']]), bar([]), bar([[0, 'C'], [4, 'D']])],
};
const CHORUS: Sequence = {
  id: 'c',
  name: 'Chorus',
  timeSignature: '4/4',
  bars: [bar([[0, 'C']], ['Home', '[again]'])],
};
const SONG = {id: 's', name: 'Road song', parts: ['i', 'v', 'c', 'c']};
const SEQUENCES = [INTRO, VERSE, CHORUS];

test('puts the chords over the words of their beat', () => {
  const sheet = sheetOf(SONG, SEQUENCES, new Map());
  expect(sheet.sections.map(s => s.name)).toEqual([
    'Intro',
    'Verse 1',
    'Chorus',
    'Chorus',
  ]);
  expect(toText(sheet)).toBe(
    [
      'Road song',
      '4/4',
      '',
      '[Intro]',
      '| G | % | C D |',
      '',
      '[Verse 1]',
      'G          D         Em       C',
      'Out on the open road we drove all night long',
      '',
      '[Chorus]',
      'C',
      'Home [again]',
      '',
      '[Chorus]',
      'C',
      'Home [again]',
      '',
    ].join('\n'),
  );
});

test('writes ChordPro with sections and metadata', () => {
  const settings = new Map([
    ['title', 'Open Road'],
    ['key', '7'],
    ['tempo', '96'],
  ]);
  expect(toChordPro(sheetOf(SONG, SEQUENCES, settings))).toBe(
    [
      '{title: Open Road}',
      '{subtitle: Road song}',
      '{key: G}',
      '{tempo: 96}',
      '{time: 4/4}',
      '',
      '{comment: Intro}',
      '| [G] | % | [C] [D] |',
      '',
      '{start_of_verse: Verse 1}',
      '[G]Out on the [D]open road [Em]we drove [C]all night long',
      '{end_of_verse}',
      '',
      '{start_of_chorus: Chorus}',
      '[C]Home (again)',
      '{end_of_chorus}',
      '',
      '{start_of_chorus: Chorus}',
      '[C]Home (again)',
      '{end_of_chorus}',
      '',
    ].join('\n'),
  );
});

test('with a capo, writes the shapes to play and the key that sounds', () => {
  const song = {id: 's', name: 'Bb song', parts: ['x']};
  const sequence: Sequence = {
    id: 'x',
    name: 'Verse',
    timeSignature: '3/4',
    bars: [bar([[0, 'Bb']], ['la']), bar([[0, 'Eb']], ['la'])],
  };
  // Bb major, capo on fret 3.
  const settings = new Map([
    ['key', '10'],
    ['capo', '3'],
  ]);
  const sheet = sheetOf(song, [sequence], settings);
  expect(toText(sheet)).toContain('G  C\nla la');
  expect(toText(sheet)).toContain(
    'Key: G major · Capo on fret 3 · 3/4\nThe chords are the shapes to play behind the capo. It sounds in Bb major.',
  );
  expect(toChordPro(sheet)).toContain('{key: G}\n{capo: 3}');
});

test('names each time signature if the parts differ', () => {
  const waltz = {...CHORUS, id: 'w', name: 'Bridge', timeSignature: '3/4'};
  const sheet = sheetOf(
    {id: 's', name: 'Song', parts: ['c', 'w']},
    [CHORUS, waltz],
    new Map(),
  );
  expect(sheet.timeSignature).toBeNull();
  expect(toText(sheet)).toContain('[Bridge] (3/4)');
  expect(toChordPro(sheet)).toContain(
    '{time: 3/4}\n{start_of_bridge: Bridge}',
  );
});

test('breaks long lines at bars', () => {
  const words = 'these are quite a lot of words for one bar'.split(' ');
  const long: Sequence = {
    ...VERSE,
    bars: [
      bar([[0, 'G']], words),
      bar([[0, 'C']], words),
      bar([[0, 'D']], words),
    ],
  };
  const sheet = sheetOf({id: 's', name: 'S', parts: ['v']}, [long], new Map());
  expect(sheet.sections[0].lines).toHaveLength(3);
});

test('halves four bars that are too wide, to keep phrases together', () => {
  const words = 'twenty letters or so'.split(' ');
  const four: Sequence = {
    ...VERSE,
    bars: ['G', 'C', 'D', 'G'].map(name => bar([[0, name]], words)),
  };
  const sheet = sheetOf({id: 's', name: 'S', parts: ['v']}, [four], new Map());
  expect(toText(sheet)).toContain(
    'G                    C\ntwenty letters or so twenty letters or so\nD',
  );
  expect(sheet.sections[0].lines).toHaveLength(2);
});

test('gives chords that come close together room', () => {
  expect(
    chordsOverLyrics([
      {chord: 'Gmaj7', text: ''},
      {chord: 'Dsus4', text: 'a '},
      {chord: null, text: 'b'},
    ]),
  ).toEqual(['Gmaj7 Dsus4', '      a b']);
});

test('refuses a song with a missing part', () => {
  expect(() =>
    sheetOf({id: 's', name: 'S', parts: ['v', 'gone']}, [VERSE], new Map()),
  ).toThrow('Section 2 of the song is missing');
});

test('makes file names that any folder accepts', () => {
  const sheet = sheetOf(SONG, SEQUENCES, new Map([['title', 'AC/DC: "Hits"?']]));
  expect(fileNameOf(sheet, 'pdf')).toBe('AC-DC- -Hits-- - Road song.pdf');
  expect(fileNameOf({...sheet, title: '...', subtitle: null}, 'cho')).toBe(
    'Song.cho',
  );
});

test('turns text into the bytes of the standard PDF fonts', () => {
  expect(winAnsi('Café – “ja” ♯ 你')).toBe(
    'Café \u0096 \u0093ja\u0094 # ?',
  );
  // An accent written as its own character.
  expect(winAnsi('Café')).toBe('Café');
});

describe('PDF', () => {
  const objectsOf = (pdf: string) => {
    const start = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(start, start + 4)).toBe('xref');
    const offsets = [...pdf.slice(start).matchAll(/(\d{10}) 00000 n \n/g)].map(
      match => Number(match[1]),
    );
    offsets.forEach((offset, i) =>
      expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true),
    );
    return offsets.length;
  };

  test('has a valid table of objects and stream lengths', () => {
    const pdf = toPdf(sheetOf(SONG, SEQUENCES, new Map()));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.endsWith('%%EOF\n')).toBe(true);
    expect([...pdf].every(char => char.charCodeAt(0) < 256)).toBe(true);
    // Catalog, pages, information, 4 fonts, and a page with its contents.
    expect(objectsOf(pdf)).toBe(9);
    for (const match of pdf.matchAll(
      /<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g,
    )) {
      expect(match[2].length).toBe(Number(match[1]));
    }
    expect(pdf).toContain('(Out on the open road we drove all night long) Tj');
    expect(pdf).toContain('(Home [again]) Tj');
  });

  test('continues on more pages, with page numbers', () => {
    const many = {...SONG, parts: Array(30).fill('v')};
    const pdf = toPdf(sheetOf(many, SEQUENCES, new Map()));
    const pages = Number(/\/Count (\d+)/.exec(pdf)![1]);
    expect(pages).toBeGreaterThan(1);
    expect(objectsOf(pdf)).toBe(7 + 2 * pages);
    expect(pdf).toContain(`Page ${pages} of ${pages}`);
  });

  test('escapes brackets and backslashes', () => {
    const odd = {...CHORUS, bars: [bar([[0, 'C']], ['(a)\\b'])]};
    const pdf = toPdf(
      sheetOf({id: 's', name: 'S', parts: ['c']}, [odd], new Map()),
    );
    expect(pdf).toContain('(\\(a\\)\\\\b) Tj');
  });
});
