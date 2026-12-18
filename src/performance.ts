import {barShape} from './defaults';
import {parseChord} from './chord';
import {chordsOf, type SheetLine} from './exportSong';
import type {Sequence} from './sequence';
import type {Settings} from './settings';
import type {Shape} from './shapes';

/** How fast each scroll level goes, as a share of the tempo. Level 0 does not scroll. */
export const SCROLL_LEVELS = [0, 0.5, 0.75, 1, 1.25, 1.5];

/** Above this, the e-ink screen of the Manta could not show every beat in time. */
export const FASTEST_VISIBLE_BPM = 170;

/** A jump of the sheet should not come sooner than this, because each one redraws the screen. */
export const MIN_STEP_SECONDS = 2;

/**
 * The beats in a bar. The tempo counts the lower note of the time signature, so 6/8 has six
 * beats of an eighth note and 2/2 two of a half note.
 */
export const beatsPerBar = (timeSignature: string): number =>
  Number(timeSignature.split('/')[0]) || 4;

/**
 * How loud each beat of a bar clicks: 2 on beat 1, 1 at the start of each group of three in
 * 6/8, 9/8 and 12/8, and 0 for the others.
 */
export function patternOf(timeSignature: string): number[] {
  const [beats, unit] = timeSignature.split('/').map(Number);
  const count = beats || 4;
  const isCompound = unit === 8 && count > 3 && count % 3 === 0;
  return Array.from({length: count}, (_, i) =>
    i === 0 ? 2 : isCompound && i % 3 === 0 ? 1 : 0,
  );
}

/** How long a line of the sheet stays, in seconds, at a scroll level above 0. */
export function lineSeconds(
  barCount: number,
  timeSignature: string,
  bpm: number,
  level: number,
): number {
  return (
    (barCount * beatsPerBar(timeSignature) * 60) / (bpm * SCROLL_LEVELS[level])
  );
}

/**
 * The next jump from line `from`: one line, or two if one would come too soon after the last.
 * Returns how many lines to go on, and after how many seconds.
 */
export function nextStep(
  seconds: number[],
  from: number,
): {count: number; seconds: number} {
  const first = seconds[from] ?? 0;
  if (first >= MIN_STEP_SECONDS || from + 1 >= seconds.length) {
    return {count: 1, seconds: first};
  }
  return {count: 2, seconds: first + seconds[from + 1]};
}

/** When the metronome plays which bar, in Date.now() time. */
export interface Schedule {
  periodMs: number;
  /** Each from a beat 1 on, in order. */
  segments: {fromMs: number; pattern: number[]}[];
}

export const scheduleOf = (
  bpm: number,
  startMs: number,
  pattern: number[],
): Schedule => ({
  periodMs: 60000 / bpm,
  segments: [{fromMs: startMs, pattern}],
});

/** The schedule with another bar from `fromMs` on, which must be a beat 1. */
export const withPattern = (
  {periodMs, segments}: Schedule,
  fromMs: number,
  pattern: number[],
): Schedule => ({
  periodMs,
  segments: [...segments.filter(s => s.fromMs < fromMs), {fromMs, pattern}],
});

/** When the next bar starts, at `now` or after it. */
export function nextBarAt({periodMs, segments}: Schedule, now: number): number {
  const segment =
    [...segments].reverse().find(s => s.fromMs <= now) ?? segments[0];
  const bar = periodMs * segment.pattern.length;
  if (now <= segment.fromMs) {
    return segment.fromMs;
  }
  return segment.fromMs + Math.ceil((now - segment.fromMs) / bar) * bar;
}

/**
 * The beat at `now`, counted from 0 in its bar, or -1 before the first, and when the next one
 * comes. The beat on the screen follows this.
 */
export function beatAt(
  {periodMs, segments}: Schedule,
  now: number,
): {beat: number; beats: number; nextAtMs: number} {
  let index = segments.length - 1;
  while (index >= 0 && segments[index].fromMs > now) {
    index--;
  }
  if (index < 0) {
    return {
      beat: -1,
      beats: segments[0].pattern.length,
      nextAtMs: segments[0].fromMs,
    };
  }
  const {fromMs, pattern} = segments[index];
  const n = Math.floor((now - fromMs) / periodMs + 1e-9);
  const following = segments[index + 1]?.fromMs ?? Infinity;
  return {
    beat: n % pattern.length,
    beats: pattern.length,
    nextAtMs: Math.min(fromMs + (n + 1) * periodMs, following),
  };
}

/** Whether any section of the song has a chord. */
export const hasChords = (parts: Sequence[]): boolean =>
  parts.some(({bars}) => bars.some(bar => bar.chords.length > 0));

/**
 * The diagrams for the song, one for each chord and shape in the order in which they come,
 * named as the sheet names them, behind the capo. A chord with a shape of its own in some bars
 * has a diagram for each. Chords without a shape are left out.
 */
export function diagramChords(
  parts: Sequence[],
  settings: Settings,
): {name: string; shape: Shape}[] {
  const {written, parsed, played} = chordsOf(parts, settings);
  const seen = new Set<string>();
  const diagrams: {name: string; shape: Shape}[] = [];
  for (const chord of parts.flatMap(({bars}) =>
    bars.flatMap(bar => bar.chords),
  )) {
    const i = written.indexOf(chord.name);
    const read = parsed[i];
    const shape = read && barShape(read, chord.shape, settings);
    const name = played[i]?.name ?? chord.name;
    const key = `${name} ${shape?.join()}`;
    if (shape && !seen.has(key)) {
      seen.add(key);
      diagrams.push({name, shape});
    }
  }
  return diagrams;
}

/**
 * The shape of each chord of a part, in the order in which its lines name them: the shape
 * chosen in the bar, or else the one of the note. Null for a chord without a shape.
 */
export function partShapes(
  part: Sequence,
  settings: Settings,
): (Shape | null)[] {
  return part.bars.flatMap(bar =>
    [...bar.chords]
      .sort((a, b) => a.slot - b.slot)
      .map(chord => {
        const parsed = parseChord(chord.name);
        return parsed && barShape(parsed, chord.shape, settings);
      }),
  );
}

/** How many chords a line of the sheet names. */
export const chordCount = (line: SheetLine): number =>
  line.kind === 'bars'
    ? line.bars.flat().length
    : line.segments.filter(segment => segment.chord).length;
