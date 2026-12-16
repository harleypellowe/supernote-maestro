import type {Chart, ChartBar} from '../src/chart';
import {parseChord} from '../src/chord';
import type {Strum} from '../src/sequence';
import {shapeOf} from '../src/shapes';
import {STANDARD} from '../src/tuning';

// "Auld Lang Syne" by Robert Burns, which is in the public domain. Only the capitals that
// Maestro can write are used, so far.
const BARS: [string, string][] = [
  ['C', 'should auld'],
  ['G7', 'acquaintance be'],
  ['C', 'forgot and never'],
  ['F', 'brought to mind'],
  ['C', 'should auld'],
  ['G7', 'acquaintance be'],
  ['F G7', 'forgot and days of'],
  ['C', 'auld lang syne'],
  ['C', 'for auld lang'],
  ['G7', 'syne my dear'],
  ['C', 'for auld lang'],
  ['F', "syne we'll"],
  ['Am', 'take a cup of'],
  ['G7', 'kindness yet'],
  ['F G7', 'for days of auld'],
  ['C', 'lang syne'],
];
const STRUMS: Strum[] = [
  'down',
  null,
  'down',
  null,
  'down',
  'up',
  'down',
  'up',
];

/** 16 bars, as tried on the device. */
export const testChart = (): Chart => ({
  timeSignature: '4/4',
  bars: BARS.map(
    ([names, words]): ChartBar => ({
      chords: names.split(' ').map((name, i) => ({
        slot: i * 4,
        name,
        shape: shapeOf(parseChord(name)!, STANDARD),
      })),
      strums: STRUMS,
      words: words.split(' '),
    }),
  ),
});
