import {useRef, useState} from 'react';
import {close, useBeforeClose} from './ui';

/** Says that saved items could not be read, or nothing if all could. */
export const unreadableText = (count: number, thing: string) =>
  count > 0
    ? `${count} saved ${
        count === 1 ? thing : `${thing}s`
      } could not be read. If you used a later version of Maestro before, install that one again.`
    : undefined;

/**
 * Keeps track of changes to a list of saved things, such as songs. Closing waits for the last
 * change. If that fails, Maestro stays open the first time and says why.
 */
export function useSaving(thing: string) {
  const [problem, setProblem] = useState<string>();
  // The last change that is being saved.
  const saving = useRef<Promise<void>>(Promise.resolve());
  // True if the last change could not be saved.
  const isUnsaved = useRef(false);

  /** Shows whether a change was saved. */
  const track = (save: Promise<unknown>) => {
    const result = save.then(
      () => {
        isUnsaved.current = false;
        setProblem(undefined);
      },
      e => {
        console.warn(`Saving a ${thing} failed`, e);
        isUnsaved.current = true;
        setProblem(
          'The last change could not be saved. Maestro tries again with the next one.',
        );
        throw e;
      },
    );
    // Only closing waits for it.
    result.catch(() => {});
    saving.current = result;
  };

  useBeforeClose(async () => {
    if (!problem) {
      try {
        await saving.current;
      } catch {
        throw new Error(
          `The last change to a ${thing} could not be saved. Tap × again to close Maestro anyway.`,
        );
      }
    }
  });

  /** Closes Maestro once everything is saved. After an error, a second tap closes it anyway. */
  const finish = async () => {
    if (!problem) {
      try {
        await saving.current;
      } catch {
        return;
      }
    }
    await close();
  };

  return {problem, track, isUnsaved, finish};
}
