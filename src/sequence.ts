import type {Shape} from './shapes';

/** What to play in a slot, or null for nothing. */
export type Strum = 'down' | 'up' | null;

export interface BarChord {
  /** Where it starts, counted from 0. */
  slot: number;
  name: string;
  /**
   * The shape the user chose for this chord in this bar, if it is not the one of the note.
   * It is for the instrument, tuning and capo it was chosen with.
   */
  shape?: Shape;
}

export interface Bar {
  /** From left to right, with at most one in each slot. */
  chords: BarChord[];
  /** One for each slot, which is an eighth note. */
  strums: Strum[];
  words: string[];
}

/** Bars of music that are saved for a note. */
export interface Sequence {
  id: string;
  name: string;
  timeSignature: string;
  bars: Bar[];
}

export interface WordPlace {
  bar: number;
  word: number;
}

export const DEFAULT_TIME_SIGNATURE = '4/4';

/** The number of eighth notes in a bar, such as 8 in 4/4 and 6 in 6/8. */
export function slotsOf(timeSignature: string): number {
  const [beats, unit] = timeSignature.split('/').map(Number);
  return (beats * 8) / unit;
}

/** How many slots a main beat has. In 6/8, 9/8 and 12/8 it is three. */
export function beatOf(timeSignature: string): number {
  const [beats, unit] = timeSignature.split('/').map(Number);
  return unit === 8 ? (beats % 3 === 0 ? 3 : 1) : 8 / unit;
}

/** What to call a slot, such as 1 & 2 &, or nothing if it has no usual name. */
export function slotName(slot: number, timeSignature: string): string {
  const beat = beatOf(timeSignature);
  return slot % beat === 0 ? String(slot / beat + 1) : beat === 2 ? '&' : '';
}

export const emptyBar = (timeSignature: string): Bar => ({
  chords: [],
  strums: Array<Strum>(slotsOf(timeSignature)).fill(null),
  words: [],
});

/** A strum down on every beat. */
export function beatStrums(timeSignature: string): Strum[] {
  const beat = beatOf(timeSignature);
  return emptyBar(timeSignature).strums.map((_, slot) =>
    slot % beat === 0 ? 'down' : null,
  );
}

export const nextStrum = (strum: Strum): Strum =>
  strum === null ? 'down' : strum === 'down' ? 'up' : null;

/** Puts a bar in front of the one with this number. */
export const insertBar = (bars: Bar[], at: number, bar: Bar): Bar[] => [
  ...bars.slice(0, at),
  bar,
  ...bars.slice(at),
];

export const removeBar = (bars: Bar[], index: number): Bar[] =>
  bars.filter((_, i) => i !== index);

/** Moves a bar to the place in front of the one with the number `to`, as they are now. */
export function moveBar(bars: Bar[], from: number, to: number): Bar[] {
  return insertBar(removeBar(bars, from), to > from ? to - 1 : to, bars[from]);
}

export const changeBar = (
  bars: Bar[],
  index: number,
  changes: Partial<Bar>,
): Bar[] => bars.map((bar, i) => (i === index ? {...bar, ...changes} : bar));

/**
 * Sets the chord in a slot, with a shape of its own if it has one, or removes it if the name
 * is null.
 */
export const setChord = (
  bar: Bar,
  slot: number,
  name: string | null,
  shape?: Shape,
): Bar => ({
  ...bar,
  chords: [
    ...bar.chords.filter(chord => chord.slot !== slot),
    ...(name === null ? [] : [shape ? {slot, name, shape} : {slot, name}]),
  ].sort((a, b) => a.slot - b.slot),
});

/** The two places in singing order. */
export const inOrder = (a: WordPlace, b: WordPlace): [WordPlace, WordPlace] =>
  a.bar < b.bar || (a.bar === b.bar && a.word <= b.word) ? [a, b] : [b, a];

/**
 * Moves the words from `a` to `b` to another bar. What comes from earlier bars goes to its
 * beginning, and what comes from later ones to its end. The words in between move along, so
 * the lyrics keep their order.
 */
export function moveWords(
  bars: Bar[],
  a: WordPlace,
  b: WordPlace,
  target: number,
): Bar[] {
  const [start, end] = inOrder(a, b);
  const words = bars.map(bar => bar.words);
  const next = [...words];
  if (start.bar < target) {
    const moved = [
      ...words[start.bar].slice(start.word),
      ...words.slice(start.bar + 1, target).flat(),
    ];
    for (let i = start.bar + 1; i < target; i++) {
      next[i] = [];
    }
    next[start.bar] = words[start.bar].slice(0, start.word);
    next[target] = [...moved, ...next[target]];
  }
  if (end.bar > target) {
    const moved = [
      ...words.slice(target + 1, end.bar).flat(),
      ...words[end.bar].slice(0, end.word + 1),
    ];
    for (let i = target + 1; i < end.bar; i++) {
      next[i] = [];
    }
    next[end.bar] = words[end.bar].slice(end.word + 1);
    next[target] = [...next[target], ...moved];
  }
  return bars.map((bar, i) => ({...bar, words: next[i]}));
}

/** The bar in another time signature. Slots that do not exist there are lost. */
export function fitBar(bar: Bar, timeSignature: string): Bar {
  const {strums} = emptyBar(timeSignature);
  return {
    ...bar,
    chords: bar.chords.filter(chord => chord.slot < strums.length),
    strums: strums.map((_, slot) => bar.strums[slot] ?? null),
  };
}

/** How many chords and strums another time signature has no room for. */
export function lostIn(bars: Bar[], timeSignature: string) {
  const slots = slotsOf(timeSignature);
  return {
    chords: bars.flatMap(bar => bar.chords.filter(c => c.slot >= slots)).length,
    strums: bars.flatMap(bar => bar.strums.slice(slots).filter(Boolean)).length,
  };
}

/** The different chords, in the order of the song. */
export const chordNames = (bars: Bar[]): string[] => [
  ...new Set(bars.flatMap(bar => bar.chords.map(chord => chord.name))),
];

/** "Sequence 1" or the next number that is free. */
export function newName(
  items: {name: string}[],
  kind = 'Section',
  first = 1,
): string {
  const names = new Set(items.map(({name}) => name));
  let number = first;
  while (names.has(`${kind} ${number}`)) {
    number++;
  }
  return `${kind} ${number}`;
}

/** Sequences and songs are listed in the order of their IDs, so these grow with time. */
export function newId(items: {id: string}[]): string {
  const last = Math.max(0, ...items.map(({id}) => parseInt(id, 36)));
  return Math.max(Date.now(), last + 1).toString(36);
}
