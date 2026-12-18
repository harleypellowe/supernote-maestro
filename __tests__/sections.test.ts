import {lineOf, textOfLine} from '../src/song';
import {
  joinLines,
  nameLine,
  sectionName,
  sectionsIn,
  sequencesFrom,
  splitLine,
  splitName,
} from '../src/sections';

test.each([
  ['Verse 1', 'Verse 1'],
  ['VERSE', 'Verse'],
  ['V2', 'Verse 2'],
  ['v 3', 'Verse 3'],
  ['Vl', 'Verse 1'],
  ['Verse l', 'Verse 1'],
  ['Verse II', 'Verse 2'],
  ['verse two:', 'Verse 2'],
  ['2nd Verse', 'Verse 2'],
  ['In', 'Intro'],
  ['Intro', 'Intro'],
  ['OUT', 'Outro'],
  ['outro.', 'Outro'],
  ['Ch', 'Chorus'],
  ['ch.2', 'Chorus 2'],
  ['[Chorus x2]', 'Chorus'],
  ['Chorus 2x', 'Chorus'],
  ['Chonus', 'Chorus'],
  ['Pre-Chorus', 'Pre-Chorus'],
  ['pre chorus 1', 'Pre-Chorus 1'],
  ['Br', 'Bridge'],
  ['Bridge', 'Bridge'],
  ['Middle 8', 'Middle 8'],
])('%s is the name of a section', (text, name) => {
  expect(sectionName(text)).toBe(name);
});

test.each([
  ...['', 'V', 'C', 'Am', 'G7', 'B', 'Em |', 'C G', 'Into', 'Fridge', 'I'],
  ...['In the morning', 'Out of time', 'Course', 'one', '2', 'x2', '| |'],
  ...['The chorus of birds', 'Verse 1 C G'],
])('%s is something else', text => {
  expect(sectionName(text)).toBeNull();
});

const name = (text: string) => nameLine(text, {left: 0, right: 1});
const sung = (text: string) => lineOf('lyrics', text, []);

test('leaves out what comes first, and names that only repeat', () => {
  const found = sectionsIn([
    sung('Title'),
    name('Chorus'),
    name('Verse 1'),
    sung('a'),
    name('Chorus'),
    sung('b'),
    name('Solo'),
    name('Solo'),
  ]);
  expect(found.map(s => [s.name, s.lines.length])).toEqual([
    ['Verse 1', 1],
    ['Chorus', 1],
    ['Solo', 0],
  ]);
});

test('gives each sequence its own name and ID', () => {
  const lines = [name('Chorus'), sung('a'), name('Chorus'), sung('b')];
  const old = sequencesFrom(lines, '3/4', []);
  const all = [...old, ...sequencesFrom([name('Chorus')], '3/4', old)];
  expect(all.map(s => s.name)).toEqual(['Chorus', 'Chorus (2)', 'Chorus (3)']);
  expect(new Set(all.map(s => s.id)).size).toBe(3);
  expect(all[2].bars).toHaveLength(1);
  expect(all[0].bars[0].strums).toHaveLength(6);
});

test('divides a name from a line that was read together with it', () => {
  expect(splitName('OutroHere are some lyrics')).toEqual({
    name: 'Outro',
    rest: 'Here are some lyrics',
  });
  expect(splitName('Verse 2\nhere we are')).toEqual({
    name: 'Verse 2',
    rest: 'here we are',
  });
  expect(splitName('Verse 2Here we are')?.name).toBe('Verse 2');
  for (const text of ['Break My heart', 'Outro', 'Outrohere', 'McCartney']) {
    expect(splitName(text)).toBeNull();
  }
});

describe('dividing and joining lines', () => {
  const read = lineOf('lyrics', 'Happy birthday to you A C', [
    ...[0, 100, 200, 300].map(left => ({left, right: left + 50})),
    {left: 400, right: 420},
    {left: 500, right: 520},
  ]);

  test('divides one where the user started a new line, and guesses each part', () => {
    const parts = splitLine(read, 'Happy birthday to you\n\nA C\n');
    expect(parts.map(p => [p.kind, textOfLine(p)])).toEqual([
      ['lyrics', 'Happy birthday to you'],
      ['chords', 'A C'],
    ]);
    // The words keep their places.
    expect(parts[1].items.map(item => item.left)).toEqual([400, 500]);
    const [heading, rest] = splitLine(read, 'Outro\nHappy days');
    expect([heading.isName, textOfLine(heading), rest.kind]).toEqual([
      true,
      'Outro',
      'lyrics',
    ]);
  });

  test('joins two, with the words of the second after the first', () => {
    const chords = lineOf('chords', 'A C', [
      {left: 10, right: 20},
      {left: 310, right: 320},
    ]);
    const words = lineOf('lyrics', 'Happy birthday', [
      {left: 0, right: 50},
      {left: 100, right: 150},
    ]);
    const joined = joinLines(words, chords);
    expect([joined.kind, textOfLine(joined)]).toEqual([
      'lyrics',
      'Happy birthday A C',
    ]);
    const named = joinLines(nameLine('Verse 1', {left: 0, right: 9}), chords);
    expect([named.kind, named.isName, textOfLine(named)]).toEqual([
      'chords',
      undefined,
      'Verse 1 A C',
    ]);
  });
});

describe('chordsOverWords', () => {
  const {chordsOverWords, lineOf} = require('../src/song');
  const box = (left: number) => ({left, right: left + 100});
  test('puts chords over the word they were written over', () => {
    const chords = lineOf('chords', 'A C', [box(300), box(1050)]);
    const lyrics = lineOf(
      'lyrics',
      'Happy birthday to you',
      [0, 300, 700, 1000].map(box),
    );
    expect(chordsOverWords(chords, lyrics)).toEqual([
      {word: 'Happy', chords: []},
      {word: 'birthday', chords: ['A']},
      {word: 'to', chords: []},
      {word: 'you', chords: ['C']},
    ]);
  });
  test('puts chords before the first word over it, and keeps bar lines', () => {
    const chords = lineOf('chords', 'G | D', [box(0), box(150), box(480)]);
    const lyrics = lineOf('lyrics', 'la la', [box(200), box(500)]);
    expect(chordsOverWords(chords, lyrics)).toEqual([
      {word: 'la', chords: ['G', '|']},
      {word: 'la', chords: ['D']},
    ]);
  });
});
