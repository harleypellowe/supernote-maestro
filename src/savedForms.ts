import {formIdOf} from './defaults';
import {formGroups, ownForms, type Form} from './forms';
import {ALL_NOTES, readSettings} from './settings';

export interface SavedForms {
  /** The forms that the user made. */
  own: Form[];
  /** The form of the note. */
  form: Form | null;
  problem?: string;
}

// Settings are saved one after the other, so that the last choice wins.
let saving: Promise<unknown> = Promise.resolve();

/** Saves something once everything before it is saved. */
export function inTurn(action: () => Promise<void>): Promise<void> {
  const result = saving.then(action);
  saving = result.catch(() => {});
  return result;
}

/** The forms of the user and the one for this note. Says what is wrong instead of failing. */
export async function readForms(notePath: string): Promise<SavedForms> {
  try {
    await saving;
    const own = ownForms(await readSettings(ALL_NOTES));
    const id = formIdOf(await readSettings(notePath));
    const all = [...formGroups().flatMap(group => group.forms), ...own];
    return {own, form: all.find(form => form.id === id) ?? null};
  } catch (e) {
    console.warn('Reading the forms failed', e);
    return {
      own: [],
      form: null,
      problem: 'Your forms, and the form for this note, could not be read.',
    };
  }
}
