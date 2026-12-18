import {TIME_SIGNATURES} from './defaults';
import {fitBar, type Bar, type Sequence, type Strum} from './sequence';
import {createStore, escape} from './store';

const FORMAT = '1';
// Between bars, between the three parts of a bar, between items, and after a slot number. A
// chord with a shape of its own has it after its name, as frets after another SLOT, which
// earlier versions of Bard leave out.
const [BAR, SECTION, ITEM, SLOT] = ['~', '!', "'", '('];
const STRUMS: [Strum, string][] = [
  [null, '-'],
  ['down', 'd'],
  ['up', 'u'],
];

export const encode = ({name, timeSignature, bars}: Sequence): string =>
  [
    FORMAT,
    escape(name),
    escape(timeSignature),
    ...bars.map(({chords, strums, words}) =>
      [
        chords
          .map(
            c =>
              `${c.slot}${SLOT}${escape(c.name)}${
                c.shape ? `${SLOT}${c.shape.join(',')}` : ''
              }`,
          )
          .join(ITEM),
        strums.map(s => STRUMS.find(([strum]) => strum === s)![1]).join(''),
        words.map(escape).join(ITEM),
      ].join(SECTION),
    ),
  ].join(BAR);

/** Returns null if the text is not a sequence, or one from a later version of Bard. */
export function decode(id: string, text: string): Sequence | null {
  try {
    const [format, name, time, ...bars] = text.split(BAR);
    const timeSignature = decodeURIComponent(time);
    if (format !== FORMAT || !TIME_SIGNATURES.includes(timeSignature)) {
      return null;
    }
    const items = (list: string) => list.split(ITEM).filter(Boolean);
    return {
      id,
      name: decodeURIComponent(name),
      timeSignature,
      bars: bars.map((bar): Bar => {
        const [chords, strums, words] = bar.split(SECTION);
        return fitBar(
          {
            chords: items(chords).map(chord => {
              const [slot, chordName, frets] = chord.split(SLOT);
              const shape = frets?.split(',').map(Number);
              return {
                slot: Number(slot),
                name: decodeURIComponent(chordName),
                ...(shape?.every(fret => Number.isInteger(fret) && fret >= -1)
                  ? {shape}
                  : {}),
              };
            }),
            strums: [...strums].map(
              s => STRUMS.find(([, letter]) => letter === s)?.[0] ?? null,
            ),
            words: items(words).map(decodeURIComponent),
          },
          timeSignature,
        );
      }),
    };
  } catch (e) {
    console.warn('Reading a sequence failed', e);
    return null;
  }
}

/** The sequences of a note. */
export const sequenceStore = createStore<Sequence>({
  kind: 'sequences',
  thing: 'the section',
  encode,
  decode,
});
