import type {Song} from './arrangement';
import {createStore, escape} from './store';

const FORMAT = '1';
// Between the format, the name and the parts, and between two parts.
const [FIELD, ITEM] = ['~', "'"];

const encode = ({name, parts}: Song): string =>
  [FORMAT, escape(name), parts.join(ITEM)].join(FIELD);

function decode(id: string, text: string): Song | null {
  try {
    const [format, name, parts] = text.split(FIELD);
    return format === FORMAT
      ? {
          id,
          name: decodeURIComponent(name),
          parts: parts.split(ITEM).filter(Boolean),
        }
      : null;
  } catch (e) {
    console.warn('Reading a song failed', e);
    return null;
  }
}

/** The songs of a note. */
export const songStore = createStore<Song>({
  kind: 'songs',
  thing: 'the song',
  encode,
  decode,
});
