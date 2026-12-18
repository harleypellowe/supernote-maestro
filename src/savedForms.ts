import {formIdOf} from './defaults';
import {formGroups, ownForms, type Form} from './forms';
import {ALL_NOTES, readSettings} from './settings';
import {allSaved} from './store';

export interface SavedForms {
  /** The forms that the user made. */
  own: Form[];
  /** The form of the note. */
  form: Form | null;
  problem?: string;
}

/** The forms of the user and the one for this note. Says what is wrong instead of failing. */
export async function readForms(notePath: string): Promise<SavedForms> {
  try {
    await allSaved();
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
