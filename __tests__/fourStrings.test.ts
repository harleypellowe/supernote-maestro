import {parseChord, QUALITIES} from '../src/chord';
import {
  capoOf,
  defaultShape,
  instrumentOf,
  isTempo,
  shapeChoices,
  startShape,
  tempoOf,
  tuningOf,
  withCapo,
  withInstrument,
  withTempo,
  withTuning,
} from '../src/defaults';
import {diagramBox, drawDiagram} from '../src/diagram';
import {barreOf, fingers} from '../src/shapes';
import {
  GUITAR,
  INSTRUMENTS,
  isValidTuning,
  STANDARD,
  usualTuning,
} from '../src/tuning';

jest.mock('sn-plugin-lib', () => ({}));

const named = (name: string) => INSTRUMENTS.find(i => i.name === name)!;
const on = (name: string) => withInstrument(new Map(), named(name));
const play = (name: string, chord: string) =>
  startShape(parseChord(chord)!, on(name))!
    .map(fret => (fret < 0 ? 'x' : fret))
    .join('');

test.each([
  ['Ukulele', 'C', '0003'],
  ['Ukulele', 'G', '0232'],
  ['Ukulele', 'F', '2010'],
  ['Ukulele', 'Bb', '3211'],
  // The shapes of a ukulele, a fourth lower.
  ['Baritone ukulele', 'G', '0003'],
  ['Baritone ukulele', 'D', '0232'],
  // The short string is a G, which is not in a D or an A.
  ['Banjo (5 strings)', 'G', '00000'],
  ['Banjo (5 strings)', 'C', '02012'],
  ['Banjo (5 strings)', 'D', 'x0234'],
  ['Banjo (5 strings)', 'A', 'x2222'],
  ['Mandolin', 'G', '0023'],
  ['Mandolin', 'D', '2002'],
  ['Mandolin', 'Am', '2230'],
  // The shapes of a mandolin, a fifth lower.
  ['Tenor banjo (4 strings)', 'C', '0023'],
  ['Tenor banjo (4 strings)', 'G', '2002'],
])('%s plays %s as %s', (instrument, chord, expected) =>
  expect(play(instrument, chord)).toBe(expected),
);

const ROOTS = 'C Db D Eb E F F# G Ab A Bb B'.split(' ');
const ALL = INSTRUMENTS.filter(i => i !== GUITAR).flatMap(instrument =>
  instrument.presets.map(({name, tuning}) => ({instrument, name, tuning})),
);

test.each(ALL)(
  '$instrument.name in $name has right and playable shapes for every chord',
  ({instrument, tuning}) => {
    expect(isValidTuning(tuning, instrument)).toBe(true);
    const settings = withTuning(withInstrument(new Map(), instrument), tuning);
    expect(tuningOf(settings)).toEqual(tuning);
    const names = ROOTS.flatMap(root => [
      ...Object.keys(QUALITIES).map(quality => root + quality),
      ...ROOTS.map(bass => `${root}/${bass}`),
    ]);
    const wrong: string[] = [];
    const missing: string[] = [];
    const rootless = new Set<string>();
    for (const name of names) {
      const chord = parseChord(name)!;
      const {notes, optional = []} = QUALITIES[chord.quality] as any;
      const toNote = (n: number) => (chord.root + n) % 12;
      const allowed = [...notes.map(toNote), chord.bass];
      const needed = notes
        .filter((n: number) => !optional.includes(n))
        .map(toNote);
      const shapes = shapeChoices(chord, settings);
      if (shapes.length === 0) {
        missing.push(name);
      }
      if (
        shapes.length > 8 ||
        new Set(shapes.map(String)).size < shapes.length
      ) {
        wrong.push(`${name}: ${shapes.length} shapes`);
      }
      for (const shape of shapes) {
        const all = shape.flatMap((f, s) =>
          f < 0 ? [] : [(tuning[s] + f) % 12],
        );
        // The short string is only a bonus.
        const main = instrument.drone && shape[0] === 0 ? all.slice(1) : all;
        const pressed = shape.filter(f => f > 0);
        const isRight =
          shape.length === tuning.length &&
          all.every(note => allowed.includes(note)) &&
          needed.every(
            (note: number) => note === chord.root || main.includes(note),
          ) &&
          (chord.bass === null || main.includes(chord.bass)) &&
          fingers(shape) <= 4 &&
          (!instrument.drone || shape[0] <= 0) &&
          (!pressed.length || Math.max(...pressed) - Math.min(...pressed) <= 4);
        if (!main.includes(chord.root)) {
          rootless.add(name);
        }
        if (!isRight) {
          wrong.push(`${name}: ${shape}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    // Only a few with a bass from outside the chord, for which the screen says so.
    expect(missing.filter(name => !name.slice(1).includes('/'))).toEqual([]);
    expect(missing.length).toBeLessThan(3);
    // Only a few chords with many notes, or a strange bass.
    const common = /^[A-G][#b]?(m|5|6|7|m7|maj7|sus2|sus4|dim|aug)?$/;
    expect([...rootless].filter(name => common.test(name))).toEqual([]);
    expect(rootless.size).toBeLessThan(20);
  },
);

test('starts with the first of the choices', () => {
  for (const {instrument, tuning} of ALL) {
    const settings = withTuning(withInstrument(new Map(), instrument), tuning);
    for (const name of ['C', 'F#m7', 'Ab9', 'G/B', 'Bdim7']) {
      const chord = parseChord(name)!;
      expect(startShape(chord, settings)).toEqual(
        shapeChoices(chord, settings)[0],
      );
    }
  }
});

test('finds a barre on four strings', () => {
  expect(barreOf([2, 2, 2, 2])).toEqual({fret: 2, from: 0, to: 3});
  expect(barreOf([2, 3, 2, 2])).toEqual({fret: 2, from: 0, to: 3});
  expect(barreOf([-1, 2, 2, 2, 5])).toEqual({fret: 2, from: 1, to: 3});
  expect(barreOf([2, 3, 2, 3])).toBeNull();
  expect(barreOf([2, 2, 2, 0])).toBeNull();
});

test('draws as many strings as the instrument has', () => {
  for (const shape of [
    [0, 0, 0, 3],
    [0, 2, 0, 1, 2],
    [3, 2, 0, 0, 0, 3],
  ]) {
    const width = (shape.length - 1) * 10;
    const strokes = drawDiagram(shape, 10);
    // The strings, the frets, the nut, and a mark for each string.
    expect(strokes).toHaveLength(3 + shape.length);
    expect(Math.max(...strokes[0].map(p => p.x))).toBe(width);
    expect(diagramBox(shape, 10).right).toBeCloseTo(width + 3.6);
  }
});

test('keeps the settings of each instrument apart', () => {
  const dropD = [38, 45, 50, 55, 59, 64];
  const guitar = withCapo(withTuning(new Map(), dropD), 3);
  const ukulele = withInstrument(guitar, named('Ukulele'));
  expect(tuningOf(ukulele)).toEqual(usualTuning(named('Ukulele')));
  expect(capoOf(ukulele)).toBe(0);
  const changed = withCapo(withTuning(ukulele, [55, 60, 64, 69]), 2);
  expect(tuningOf(changed)).toEqual([55, 60, 64, 69]);
  expect(capoOf(changed)).toBe(2);
  const back = withInstrument(changed, GUITAR);
  expect(tuningOf(back)).toEqual(dropD);
  expect(capoOf(back)).toBe(3);
});

test('ignores damaged settings', () => {
  const unknown = new Map([['instrument', 'harp']]);
  expect(instrumentOf(unknown)).toBe(GUITAR);
  expect(tuningOf(unknown)).toEqual(STANDARD);
  const ukulele = new Map([
    ...on('Ukulele'),
    ['tuning:ukulele', STANDARD.join()],
    ['shape:C@ukulele', '0,0,0,0,0,3'],
  ] as [string, string][]);
  expect(tuningOf(ukulele)).toEqual(usualTuning(named('Ukulele')));
  expect(defaultShape(parseChord('C')!, ukulele)).toBeNull();
});

test('reads the tempo, within limits', () => {
  expect(tempoOf(new Map())).toBeNull();
  expect(tempoOf(withTempo(new Map(), 96))).toBe(96);
  expect(withTempo(withTempo(new Map(), 96), null).size).toBe(0);
  expect(['20', '300'].every(isTempo)).toBe(true);
  expect(['', '19', '301', '9.5', '-90', 'x', '1e2'].some(isTempo)).toBe(false);
});
