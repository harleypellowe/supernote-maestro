import {findPart, type Song} from './arrangement';
import {parseChord, type Chord} from './chord';
import {capoOf, chosenKey, tempoOf, titleOf} from './defaults';
import {keyName, moveKey, tonicName, type Key} from './key';
import {slotsOf, type Bar, type Sequence} from './sequence';
import type {Settings} from './settings';
import {transposeChords} from './transpose';

/** Lyrics from where a chord starts until the next one. */
export interface Segment {
  chord: string | null;
  text: string;
}

/** A line with lyrics, or a line of bars that are only played. */
export type SheetLine = (
  | {kind: 'sung'; segments: Segment[]}
  | {kind: 'bars'; bars: string[][]}
) & {
  /** How many bars the line has, which is how long it takes to play. */
  barCount: number;
};

export interface SheetSection {
  name: string;
  /** Only if the parts of the song do not all have the same one. */
  timeSignature: string | null;
  lines: SheetLine[];
}

/** A song as a lead sheet with chords over the lyrics. */
export interface Sheet {
  title: string;
  /** The name of this version of the song, if it is not the title. */
  subtitle: string | null;
  /** For the chords as they are written, which are the shapes to play behind a capo. */
  key: {name: string; short: string} | null;
  /** The key that sounds with the capo. */
  soundingKey: string | null;
  capo: number;
  tempo: number | null;
  /** If all parts have the same one. */
  timeSignature: string | null;
  sections: SheetSection[];
}

/** At most this many bars in a line, as in most lead sheets. */
const BARS_PER_LINE = 4;
/**
 * A line with chords over the lyrics gets no wider than this, if it can be helped. It is what
 * fits into a line of the PDF.
 */
const MAX_WIDTH = 72;
/** For a bar in which the chord before goes on. */
export const SAME_CHORD = '%';

/**
 * Makes the sheet for a song. With a capo, the chords are the shapes to play, as in most
 * song books. Throws an error for the user if a part is missing.
 */
export function sheetOf(
  song: Song,
  sequences: Sequence[],
  settings: Settings,
): Sheet {
  const parts = partsOf(song, sequences);
  const capo = capoOf(settings);
  const {written, parsed, played} = chordsOf(parts, settings);
  const names = new Map(
    written.map((name, i) => [name, played[i]?.name ?? name]),
  );
  const playedChords = played.filter((c): c is Chord => c !== null);
  const soundingChords = parsed.filter((c): c is Chord => c !== null);

  const chosen = chosenKey(settings);
  const key: Key | null = chosen && moveKey(chosen, -capo);
  const times = new Set(parts.map(part => part.timeSignature));
  const timeSignature = times.size === 1 ? [...times][0] : null;
  const title = titleOf(settings) ?? song.name;
  return {
    title,
    subtitle: title === song.name ? null : song.name,
    key: key && {
      name: keyName(key, playedChords),
      short: tonicName(key, playedChords) + (key.minor ? 'm' : ''),
    },
    soundingKey: chosen && capo > 0 ? keyName(chosen, soundingChords) : null,
    capo,
    tempo: tempoOf(settings),
    timeSignature,
    sections: parts.map(part => ({
      name: part.name,
      timeSignature: timeSignature ? null : part.timeSignature,
      lines: linesOf(part, name => names.get(name) ?? name),
    })),
  };
}

/** The sections of a song in order. Throws an error for the user if one is missing. */
export function partsOf(song: Song, sequences: Sequence[]): Sequence[] {
  return song.parts.map((id, i) => {
    const sequence = findPart(sequences, id);
    if (!sequence) {
      throw new Error(
        `Section ${
          i + 1
        } of the song is missing. Please go back and remove it from the song first.`,
      );
    }
    return sequence;
  });
}

/**
 * The chords of the parts in order, each once: as written, as read, and as played behind the
 * capo, which is how the sheet names them.
 */
export function chordsOf(parts: Sequence[], settings: Settings) {
  const written = [
    ...new Set(
      parts.flatMap(({bars}) =>
        bars.flatMap(bar => bar.chords.map(chord => chord.name)),
      ),
    ),
  ];
  const parsed = written.map(parseChord);
  // All at once, so that the song does not mix sharps and flats.
  const played = transposeChords(parsed, -capoOf(settings));
  return {written, parsed, played};
}

/** Divides the bars of a part into lines. */
function linesOf(
  {bars, timeSignature}: Sequence,
  rename: (chord: string) => string,
): SheetLine[] {
  const renamed = bars.map(bar => ({
    ...bar,
    chords: bar.chords.map(chord => ({...chord, name: rename(chord.name)})),
  }));
  const lines: SheetLine[] = [];
  if (!renamed.some(bar => bar.words.length > 0)) {
    for (let i = 0; i < renamed.length; i += BARS_PER_LINE) {
      lines.push({
        kind: 'bars',
        barCount: Math.min(BARS_PER_LINE, renamed.length - i),
        bars: renamed
          .slice(i, i + BARS_PER_LINE)
          .map(bar => bar.chords.map(chord => chord.name)),
      });
    }
    return lines;
  }
  // Halves a line that is too wide, so that phrases of two or four bars stay together.
  const add = (group: Segment[][]) => {
    const segments = group.flat();
    if (segments.length === 0) {
      return;
    }
    if (group.length > 1 && widthOf(segments) > MAX_WIDTH) {
      const half = Math.ceil(group.length / 2);
      add(group.slice(0, half));
      add(group.slice(half));
    } else {
      lines.push({
        kind: 'sung',
        barCount: group.length,
        segments: trimmed(segments),
      });
    }
  };
  const segments = renamed.map(bar => segmentsOf(bar, timeSignature));
  for (let i = 0; i < segments.length; i += BARS_PER_LINE) {
    add(segments.slice(i, i + BARS_PER_LINE));
  }
  return lines;
}

/**
 * The lyrics of a bar with its chords. A bar does not say over which word a chord is, so
 * the chords are spread over the words as they are over the beats.
 */
function segmentsOf({chords, words}: Bar, timeSignature: string): Segment[] {
  const sorted = [...chords].sort((a, b) => a.slot - b.slot);
  if (words.length === 0) {
    return sorted.map(chord => ({chord: chord.name, text: ' '}));
  }
  const slots = slotsOf(timeSignature);
  const over = (slot: number) =>
    Math.min(words.length - 1, Math.floor((slot / slots) * words.length));
  return words.flatMap((word, i) => {
    const here = sorted.filter(chord => over(chord.slot) === i);
    return [
      ...here.slice(0, -1).map(chord => ({chord: chord.name, text: ''})),
      {chord: here[here.length - 1]?.name ?? null, text: `${word} `},
    ];
  });
}

const trimmed = (segments: Segment[]): Segment[] =>
  segments.map((segment, i) =>
    i === segments.length - 1
      ? {...segment, text: segment.text.trimEnd()}
      : segment,
  );

const widthOf = (segments: Segment[]) =>
  Math.max(...chordsOverLyrics(trimmed(segments)).map(line => line.length));

/** A line with chords as two lines of text: the chords, and the lyrics under them. */
export function chordsOverLyrics(segments: Segment[]): [string, string] {
  let chords = '';
  let lyrics = '';
  for (const {chord, text} of segments) {
    if (chord) {
      // A space between two chords, even if the lyrics have to wait for it.
      const column = Math.max(
        lyrics.length,
        chords.length > 0 ? chords.length + 1 : 0,
      );
      lyrics = lyrics.padEnd(column);
      chords = chords.padEnd(column) + chord;
    }
    lyrics += text;
  }
  return [chords.trimEnd(), lyrics.trimEnd()];
}

/** Such as "| G | % | Em C |". */
export const barsText = (bars: string[][]) =>
  `| ${bars
    .map(chords => (chords.length > 0 ? chords.join(' ') : SAME_CHORD))
    .join(' | ')} |`;

/** Such as "Key: G major · 4/4 · 96 BPM". */
export function detailsOf(sheet: Sheet): string[] {
  const facts = [
    sheet.key && `Key: ${sheet.key.name}`,
    sheet.capo > 0 && `Capo on fret ${sheet.capo}`,
    sheet.timeSignature,
    sheet.tempo && `${sheet.tempo} BPM`,
  ].filter(Boolean);
  const lines = facts.length > 0 ? [facts.join(' · ')] : [];
  if (sheet.capo > 0) {
    lines.push(
      `The chords are the shapes to play behind the capo.${
        sheet.soundingKey ? ` It sounds in ${sheet.soundingKey}.` : ''
      }`,
    );
  }
  return lines;
}

const headingOf = ({name, timeSignature}: SheetSection) =>
  `[${name}]${timeSignature ? ` (${timeSignature})` : ''}`;

/** Plain text with the chords over the lyrics, which any app can show. */
export function toText(sheet: Sheet): string {
  const out = [sheet.title];
  if (sheet.subtitle) {
    out.push(sheet.subtitle);
  }
  out.push(...detailsOf(sheet));
  for (const section of sheet.sections) {
    out.push('', headingOf(section));
    for (const line of section.lines) {
      if (line.kind === 'bars') {
        out.push(barsText(line.bars));
      } else {
        const [chords, lyrics] = chordsOverLyrics(line.segments);
        out.push(...(chords ? [chords] : []), lyrics);
      }
    }
  }
  return `${out.join('\n')}\n`;
}

// The sections that ChordPro has its own directives for.
const ENVIRONMENTS = ['chorus', 'verse', 'bridge'];

// Brackets and braces would start a chord or a directive.
const lyric = (text: string) =>
  text.replace(/\[/g, '(').replace(/]/g, ')').replace(/[{}]/g, '');
const value = (text: string) => lyric(text).replace(/\s+/g, ' ').trim();

/** A ChordPro file, as song book apps such as OnSong and SongbookPro read them. */
export function toChordPro(sheet: Sheet): string {
  const out = [`{title: ${value(sheet.title)}}`];
  if (sheet.subtitle) {
    out.push(`{subtitle: ${value(sheet.subtitle)}}`);
  }
  if (sheet.key) {
    out.push(`{key: ${sheet.key.short}}`);
  }
  if (sheet.capo > 0) {
    out.push(`{capo: ${sheet.capo}}`);
  }
  if (sheet.tempo) {
    out.push(`{tempo: ${sheet.tempo}}`);
  }
  if (sheet.timeSignature) {
    out.push(`{time: ${sheet.timeSignature}}`);
  }
  for (const section of sheet.sections) {
    const name = value(section.name);
    const environment = ENVIRONMENTS.find(kind =>
      new RegExp(`\\b${kind}\\b`, 'i').test(name),
    );
    out.push('');
    if (section.timeSignature) {
      out.push(`{time: ${section.timeSignature}}`);
    }
    out.push(
      environment ? `{start_of_${environment}: ${name}}` : `{comment: ${name}}`,
    );
    for (const line of section.lines) {
      out.push(
        line.kind === 'bars'
          ? barsText(line.bars.map(chords => chords.map(c => `[${c}]`)))
          : line.segments
              .map(({chord, text}) => (chord ? `[${chord}]` : '') + lyric(text))
              .join('')
              .trimEnd(),
      );
    }
    if (environment) {
      out.push(`{end_of_${environment}}`);
    }
  }
  return `${out.join('\n')}\n`;
}

/** A name for the file, without the characters that file names cannot have. */
export function fileNameOf(sheet: Sheet, extension: string): string {
  const name = [sheet.title, sheet.subtitle].filter(Boolean).join(' - ');
  const safe = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 100);
  return `${safe || 'Song'}.${extension}`;
}
