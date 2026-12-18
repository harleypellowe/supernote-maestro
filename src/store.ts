import {FileUtils} from 'sn-plugin-lib';
import {folderOf, listFolder, type Kind} from './settings';

/**
 * Things that are saved for a note, such as sequences. As the SDK cannot write text, each is
 * kept in the names of empty folders, like the settings. A name can have 255 characters, so
 * an item has several:
 * <id>-<version>-<part>-<number of parts>=<part of the text>
 * A version counts only if all its parts are there. The old one is deleted after that, so
 * nothing is lost if saving is interrupted.
 */
const NAME = /([a-z0-9]+)-(\d+)-(\d+)-(\d+)=([^/]*)$/;
const PART = 200;

interface Version {
  id: string;
  version: number;
  count: number;
  parts: Map<number, string>;
  paths: string[];
}

/** What can be saved, and how to turn it into text. */
interface Storable<T> {
  /** Also the name of the folder. */
  kind: Kind;
  /** For error messages, such as "the sequence". */
  thing: string;
  /** Only with characters that the name of a folder can have. */
  encode: (item: T) => string;
  /** Returns null if the text is not such an item, or one from a later version of Maestro. */
  decode: (id: string, text: string) => T | null;
}

export interface Store<T> {
  /** The saved items, from old to new, and how many could not be read. */
  load: (notePath: string) => Promise<{items: T[]; unreadable: number}>;
  /** Saves an item. If there are several changes to save, only the last one is written. */
  save: (notePath: string, item: T) => Promise<void>;
  remove: (notePath: string, id: string) => Promise<void>;
}

// One thing after the other, so that the last change wins. For all kinds together, and for
// settings, so that closing waits for everything.
let queue: Promise<unknown> = Promise.resolve();

/** Saves something once everything before it is saved. */
export function inTurn<T>(action: () => Promise<T>): Promise<T> {
  const result = queue.then(action);
  queue = result.catch(() => {});
  return result;
}

/** Waits until everything is saved or has failed. */
export const allSaved = async (): Promise<void> => {
  await queue;
};

export function createStore<T extends {id: string}>({
  kind,
  thing,
  encode,
  decode,
}: Storable<T>): Store<T> {
  // What still has to be saved, by note and ID.
  const pending = new Map<string, T>();
  const keyOf = (notePath: string, id: string) => `${notePath}/${id}`;

  const write = async (notePath: string, item: T) => {
    const {id} = item;
    const old = (await readVersions(notePath, kind)).filter(v => v.id === id);
    const version = Math.max(0, ...old.map(v => v.version)) + 1;
    const text = encode(item);
    const count = Math.ceil(text.length / PART);
    const folder = await folderOf(notePath, kind);
    for (let i = 0; i < count; i++) {
      const part = text.slice(i * PART, (i + 1) * PART);
      const name = `${id}-${version}-${i}-${count}=${part}`;
      if (!(await FileUtils.makeDir(`${folder}/${name}`))) {
        throw new Error(`Saving ${thing} failed.`);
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
  };

  return {
    load: notePath =>
      inTurn(async () => {
        const versions = await readVersions(notePath, kind);
        const items: T[] = [];
        let unreadable = 0;
        for (const id of new Set(versions.map(version => version.id))) {
          const complete = versions
            .filter(v => v.id === id && v.parts.size === v.count)
            .sort((a, b) => b.version - a.version);
          const texts = complete.map(({parts, count}) =>
            Array.from({length: count}, (_, i) => parts.get(i)).join(''),
          );
          let found: T | null = null;
          for (const text of texts) {
            found ??= decode(id, text);
          }
          if (found) {
            items.push(found);
          } else if (complete.length > 0) {
            unreadable++;
          }
        }
        items.sort((a, b) => parseInt(a.id, 36) - parseInt(b.id, 36));
        return {items, unreadable};
      }),

    save: (notePath, item) => {
      const key = keyOf(notePath, item.id);
      pending.set(key, item);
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
    },

    remove: (notePath, id) => {
      pending.delete(keyOf(notePath, id));
      return inTurn(async () => {
        const versions = (await readVersions(notePath, kind))
          .filter(version => version.id === id)
          // The current one last, so that an older one never comes back.
          .sort((a, b) => a.version - b.version);
        for (const path of versions.flatMap(version => version.paths)) {
          if (!(await FileUtils.deleteDir(path))) {
            throw new Error(`Deleting ${thing} failed.`);
          }
        }
      });
    },
  };
}

async function readVersions(notePath: string, kind: Kind): Promise<Version[]> {
  const versions = new Map<string, Version>();
  for (const path of await listFolder(await folderOf(notePath, kind))) {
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

// Only characters that the name of a folder can have, and none of !'()*~, which separate things.
export const escape = (text: string) =>
  encodeURIComponent(text).replace(
    /[!'()*~]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
