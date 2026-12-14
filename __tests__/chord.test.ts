import {parseChord, QUALITIES, readHandwritten, type Chord} from '../src/chord';
import {fingers, shapeOf, shapesOf, TUNING, type Shape} from '../src/shapes';

const name = (text: string) => parseChord(text)?.name ?? null;
const shape = (text: string) =>
  shapeOf(parseChord(text)!)!
    .map(fret => (fret < 0 ? 'x' : fret))
    .join(' ');

test.each([
  ['C', 'C'],
  ['Am', 'Am'],
  ['Amin', 'Am'],
  ['A-7', 'Am7'],
  ['Ami7', 'Am7'],
  ['B♭', 'Bb'],
  ['F♯m', 'F#m'],
  ['CM7', 'Cmaj7'],
  ['Cma7', 'Cmaj7'],
  ['CMaj7', 'Cmaj7'],
  ['CΔ', 'Cmaj7'],
  ['CΔ7', 'Cmaj7'],
  ['Cmaj', 'C'],
  ['AmM7', 'Am(maj7)'],
  ['Dsus', 'Dsus4'],
  ['A7sus4', 'A7sus4'],
  ['B°', 'Bdim'],
  ['B°7', 'Bdim7'],
  ['Bø', 'Bm7b5'],
  ['Bm7(b5)', 'Bm7b5'],
  ['C+', 'Caug'],
  ['C6/9', 'C6/9'],
  ['C69', 'C6/9'],
  ['Em(add9)', 'Em(add9)'],
  ['G / B', 'G/B'],
  ['D/F#', 'D/F#'],
  ['Bbm7/Ab', 'Bbm7/Ab'],
  ['hello', null],
  ['Be', null],
  ['Am I', null],
  ['', null],
  ['C/', null],
])('reads %s as %s', (text, expected) => expect(name(text)).toBe(expected));

test.each([
  ['Am', 'Am', false],
  ['A m 7', 'Am7', false],
  ['AM', 'Am', false],
  ['AM7', 'Amaj7', true],
  ['c', 'C', true],
  ['67', 'G7', true],
  ['137', 'B7', true],
  ['0m', 'Dm', true],
  ['GlB', 'G/B', true],
  ['FHm', 'F#m', true],
  ['Em.', 'Em', false],
])('reads handwritten %s as %s', (raw, expected, unsure) => {
  const reading = readHandwritten(raw);
  expect(reading.chord?.name).toBe(expected);
  expect(reading.unsure).toBe(unsure);
});

test('does not make chords out of words', () => {
  for (const word of ['love', 'the', 'and', 'you', 'Because', 'I', '|', '/']) {
    expect(readHandwritten(word).chord).toBeNull();
  }
});

test.each([
  ['C', 'x 3 2 0 1 0'],
  ['G', '3 2 0 0 0 3'],
  ['E', '0 2 2 1 0 0'],
  ['Am', 'x 0 2 2 1 0'],
  ['F', '1 3 3 2 1 1'],
  ['Bb', 'x 1 3 3 3 1'],
  ['B', 'x 2 4 4 4 2'],
  ['Bm', 'x 2 4 4 3 2'],
  ['C#m', 'x 4 6 6 5 4'],
  ['Eb', 'x 6 8 8 8 6'],
  ['Ab', '4 6 6 5 4 4'],
  ['E7', '0 2 0 1 0 0'],
  ['A7', 'x 0 2 0 2 0'],
  ['Em7', '0 2 0 0 0 0'],
  ['Asus2', 'x 0 2 2 0 0'],
  ['Amaj7', 'x 0 2 1 2 0'],
  ['D/F#', '2 0 0 2 3 2'],
])('plays %s as %s', (text, expected) => expect(shape(text)).toBe(expected));

const ROOTS = 'C C# Db D Eb E F F# Gb G Ab A Bb B'.split(' ');

function check(text: string) {
  const chord = parseChord(text)!;
  const shapes = shapesOf(chord);
  if (!shapes.length) {
    throw new Error(`${text} has no shape`);
  }
  expect(shapes[0]).toEqual(shapeOf(chord));
  expect(shapes.length).toBeLessThanOrEqual(8);
  expect(new Set(shapes.map(String)).size).toBe(shapes.length);
  shapes.forEach(frets => checkShape(text, chord, frets));
}

function checkShape(text: string, chord: Chord, frets: Shape) {
  const {notes, optional = []} = QUALITIES[chord.quality] as any;
  const pitches = notes.map((n: number) => (chord.root + n) % 12);
  const bass = chord.bass ?? chord.root;
  const played = frets.flatMap((f, s) => (f < 0 ? [] : [(TUNING[s] + f) % 12]));
  const label = `${text} ${frets}`;
  expect([label, played[0]]).toEqual([label, bass]);
  const wrong = played.filter(p => p !== bass && !pitches.includes(p));
  expect([label, wrong]).toEqual([label, []]);
  const missing = notes.filter(
    (n: number) =>
      !optional.includes(n) && !played.includes((chord.root + n) % 12),
  );
  expect([label, missing]).toEqual([label, []]);
  expect([label, fingers(frets) <= 4]).toEqual([label, true]);
  const pressed = frets.filter(f => f > 0);
  const span = pressed.length ? Math.max(...pressed) - Math.min(...pressed) : 0;
  expect([label, span <= 4]).toEqual([label, true]);
}

test('every shape has the right notes and can be played', () => {
  for (const root of ROOTS) {
    for (const quality of Object.keys(QUALITIES)) {
      check(root + quality);
    }
  }
});

test.each(['C', 'F', 'G', 'Am', 'Bm', 'F#m7', 'G/B'])(
  'offers several ways to play %s',
  text => expect(shapesOf(parseChord(text)!).length).toBeGreaterThan(3),
);

test('finds shapes for slash chords', () => {
  for (const root of ROOTS) {
    for (const quality of ['', 'm', '7', 'm7']) {
      for (const bass of ROOTS) {
        check(`${root}${quality}/${bass}`);
      }
    }
  }
});
