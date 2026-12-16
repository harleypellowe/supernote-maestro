import {parseChord} from './chord';
import type {Bar, Chart, Strum} from './chart';
import {shapeOf} from './shapes';
import {STANDARD} from './tuning';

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
const PATTERN: Strum[] = [null, null, 'down', null, 'down', 'up', 'down', 'up'];

/** Always the same 16 bars, to measure how long writing a chart takes. */
export const testChart = (): Chart => ({
  timeSignature: '4/4',
  bars: BARS.map(([names, words]): Bar => {
    const chords = names.split(' ').map((name, i) => ({
      slot: i * 4,
      name,
      shape: shapeOf(parseChord(name)!, STANDARD),
    }));
    return {
      chords,
      strums: PATTERN.map((strum, slot) =>
        chords.some(chord => chord.slot === slot) ? null : strum,
      ),
      words: words.split(' '),
    };
  }),
});
