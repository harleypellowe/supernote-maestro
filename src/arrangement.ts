import {chartOf, type Section} from './chart';
import {chordNames, type Sequence} from './sequence';
import type {Settings} from './settings';

/** Sequences in the order in which they are played, saved for a note. */
export interface Song {
  id: string;
  name: string;
  /**
   * The IDs of the sequences, so that a change to one counts everywhere. One that cannot be
   * found keeps its place, because it may only be unreadable for now.
   */
  parts: string[];
}

export const insertPart = (parts: string[], at: number, id: string) => [
  ...parts.slice(0, at),
  id,
  ...parts.slice(at),
];

export const removePart = (parts: string[], index: number) =>
  parts.filter((_, i) => i !== index);

/** Moves a part one place up (-1) or down (1). */
export const shiftPart = (parts: string[], index: number, by: -1 | 1) =>
  insertPart(removePart(parts, index), index + by, parts[index]);

export const MISSING = 'Missing section';

export const findPart = (sequences: Sequence[], id: string) =>
  sequences.find(sequence => sequence.id === id);

/** The order of the parts, such as "Intro → Verse → Chorus". */
export const outline = ({parts}: Song, sequences: Sequence[]): string =>
  parts.map(id => findPart(sequences, id)?.name ?? MISSING).join(' → ');

/** Whether a part that comes again is only a title, or has all its bars. */
export type Repeats = 'name' | 'full';

export const hasRepeats = ({parts}: Song) => new Set(parts).size < parts.length;

/** The parts of the song, ready to be drawn. */
export function sectionsOf(
  {parts}: Song,
  sequences: Sequence[],
  settings: Settings,
  repeats: Repeats,
): Section[] {
  return parts.map((id, i): Section => {
    const sequence = findPart(sequences, id);
    if (!sequence) {
      throw new Error(
        `Section ${
          i + 1
        } of the song is missing. Nothing was added. Please go back and remove it from the song first.`,
      );
    }
    return repeats === 'name' && parts.indexOf(id) < i
      ? {title: sequence.name}
      : {title: sequence.name, chart: chartOf(sequence, settings)};
  });
}

const count = (number: number, thing: string) =>
  `${number} ${thing}${number === 1 ? '' : 's'}`;

/** Such as "8 sections, 96 bars". */
export function lengthOf({parts}: Song, sequences: Sequence[]): string {
  const bars = parts.reduce(
    (sum, id) => sum + (findPart(sequences, id)?.bars.length ?? 0),
    0,
  );
  return `${count(parts.length, 'section')}, ${count(bars, 'bar')}`;
}

/** Such as "8 bars in 4/4: G D Em C". */
export function describePart({bars, timeSignature}: Sequence): string {
  const chords = chordNames(bars);
  return `${count(bars.length, 'bar')} in ${timeSignature}${
    chords.length > 0 ? `: ${chords.join(' ')}` : ''
  }`;
}
