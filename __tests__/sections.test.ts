import {lineOf} from '../src/song';
import {
  nameLine,
  sectionName,
  sectionsIn,
  sequencesFrom,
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
