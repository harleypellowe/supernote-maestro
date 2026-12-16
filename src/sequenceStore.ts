import {FileUtils} from 'sn-plugin-lib';
import {TIME_SIGNATURES} from './defaults';
import {fitBar, type Bar, type Sequence, type Strum} from './sequence';
import {folderOf, listFolder} from './settings';

/**
 * The sequences of a note. As the SDK cannot write text, each is kept in the names of empty
 * folders, like the settings. A name can have 255 characters, so a sequence has several:
 * <id>-<version>-<part>-<number of parts>=<part of the text>
 * A version counts only if all its parts are there. The old one is deleted after that, so
 * nothing is lost if saving is interrupted.
 */
const NAME = /([a-z0-9]+)-(\d+)-(\d+)-(\d+)=([^/]*)$/;
const PART = 200;
const FORMAT = '1';

interface Version {
  id: string;
  version: number;
  count: number;
  parts: Map<number, string>;
  paths: string[];
}

// One thing after the other, so that the last change wins.
let queue: Promise<unknown> = Promise.resolve();
// What still has to be saved, by note and ID.
const pending = new Map<string, Sequence>();
const keyOf = (notePath: string, id: string) => `${notePath}/${id}`;

function inTurn<T>(action: () => Promise<T>): Promise<T> {
  const result = queue.then(action);
  queue = result.catch(() => {});
  return result;
}

/** Waits until everything is saved or has failed. */
export const allSaved = async (): Promise<void> => {
  await queue;
};

/** The saved sequences, from old to new, and how many could not be read. */
export function loadSequences(
  notePath: string,
): Promise<{sequences: Sequence[]; unreadable: number}> {
  return inTurn(async () => {
    const versions = await readVersions(notePath);
    const sequences: Sequence[] = [];
    let unreadable = 0;
    for (const id of new Set(versions.map(version => version.id))) {
      const complete = versions
        .filter(v => v.id === id && v.parts.size === v.count)
        .sort((a, b) => b.version - a.version);
      const texts = complete.map(({parts, count}) =>
        Array.from({length: count}, (_, i) => parts.get(i)).join(''),
      );
      let found: Sequence | null = null;
      for (const text of texts) {
        found ??= decode(id, text);
      }
      if (found) {
        sequences.push(found);
      } else if (complete.length > 0) {
        unreadable++;
      }
    }
    sequences.sort((a, b) => parseInt(a.id, 36) - parseInt(b.id, 36));
    return {sequences, unreadable};
  });
}

/** Saves a sequence. If there are several changes to save, only the last one is written. */
export function saveSequence(
  notePath: string,
  sequence: Sequence,
): Promise<void> {
  const key = keyOf(notePath, sequence.id);
  pending.set(key, sequence);
  return inTurn(async () => {
    const latest = pending.get(key);
    if (!latest) {
      return;
    }
    pending.delete(key);
    try {
      await write(notePath, latest);
    } catch (e) {
      // For the next try, unless there is a newer change.
      if (!pending.has(key)) {
        pending.set(key, latest);
      }
      throw e;
    }
  });
}

export function deleteSequence(notePath: string, id: string): Promise<void> {
  pending.delete(keyOf(notePath, id));
  return inTurn(async () => {
    const versions = (await readVersions(notePath))
      .filter(version => version.id === id)
      // The current one last, so that an older one never comes back.
      .sort((a, b) => a.version - b.version);
    for (const path of versions.flatMap(version => version.paths)) {
      if (!(await FileUtils.deleteDir(path))) {
        throw new Error('Deleting the sequence failed.');
      }
    }
  });
}

async function write(notePath: string, sequence: Sequence): Promise<void> {
  const {id} = sequence;
  const old = (await readVersions(notePath)).filter(v => v.id === id);
  const version = Math.max(0, ...old.map(v => v.version)) + 1;
  const text = encode(sequence);
  const count = Math.ceil(text.length / PART);
  const folder = await folderOf(notePath, 'sequences');
  for (let i = 0; i < count; i++) {
    const part = text.slice(i * PART, (i + 1) * PART);
    const name = `${id}-${version}-${i}-${count}=${part}`;
    if (!(await FileUtils.makeDir(`${folder}/${name}`))) {
      throw new Error('Saving the sequence failed.');
    }
  }
  for (const path of old.flatMap(v => v.paths)) {
    try {
      await FileUtils.deleteDir(path);
    } catch (e) {
      // It is not used any more, and the next time that this is saved deletes it.
      console.warn('Deleting an old version failed', e);
    }
  }
}

async function readVersions(notePath: string): Promise<Version[]> {
  const versions = new Map<string, Version>();
  for (const path of await listFolder(await folderOf(notePath, 'sequences'))) {
    const match = NAME.exec(path);
    if (match) {
      const [, id, version, part, count, text] = match;
      const key = `${id}-${version}`;
      const entry = versions.get(key) ?? {
        id,
        version: Number(version),
        count: Number(count),
        parts: new Map<number, string>(),
        paths: [],
      };
      entry.parts.set(Number(part), text);
      entry.paths.push(path);
      versions.set(key, entry);
    }
  }
  return [...versions.values()];
}

// Between bars, between the three parts of a bar, between items, and after a slot number.
const [BAR, SECTION, ITEM, SLOT] = ['~', '!', "'", '('];
const STRUMS: [Strum, string][] = [
  [null, '-'],
  ['down', 'd'],
  ['up', 'u'],
];

// Only characters that the name of a folder can have, and none of the separators.
const escape = (text: string) =>
  encodeURIComponent(text).replace(
    /[!'()*~]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

export const encode = ({name, timeSignature, bars}: Sequence): string =>
  [
    FORMAT,
    escape(name),
    escape(timeSignature),
    ...bars.map(({chords, strums, words}) =>
      [
        chords.map(c => `${c.slot}${SLOT}${escape(c.name)}`).join(ITEM),
        strums.map(s => STRUMS.find(([strum]) => strum === s)![1]).join(''),
        words.map(escape).join(ITEM),
      ].join(SECTION),
    ),
  ].join(BAR);

/** Returns null if the text is not a sequence, or one from a later version of Maestro. */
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
              const [slot, chordName] = chord.split(SLOT);
              return {slot: Number(slot), name: decodeURIComponent(chordName)};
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
