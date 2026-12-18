import {NativeModules} from 'react-native';
import {FileUtils} from 'sn-plugin-lib';
import type {Song} from './arrangement';
import {fileNameOf, sheetOf, toChordPro, toText} from './exportSong';
import {toPdf} from './pdf';
import {ensurePermission, FILE_WRITE} from './permissions';
import type {Sequence} from './sequence';
import type {Settings} from './settings';

export type Format = 'pdf' | 'chordpro' | 'text';

export const FORMATS: {format: Format; label: string; about: string}[] = [
  {
    format: 'pdf',
    label: 'PDF',
    about: 'To print or share. Chords over the lyrics, on A4 pages.',
  },
  {
    format: 'chordpro',
    label: 'ChordPro',
    about: 'For song book apps such as OnSong, SongbookPro and ChordPro.',
  },
  {
    format: 'text',
    label: 'Text',
    about: 'Chords over the lyrics, to paste into an email or a message.',
  },
];

const EXTENSIONS: Record<Format, string> = {
  pdf: 'pdf',
  chordpro: 'cho',
  text: 'txt',
};

interface MaestroFiles {
  writeFile(path: string, text: string, encoding: 'utf8' | 'latin1'): Promise<number>;
}

/** A file ready to be written. */
export interface ExportPlan {
  folder: string;
  name: string;
  text: string;
  encoding: 'utf8' | 'latin1';
  /** Whether a file with this name is there already. */
  exists: boolean;
}

/** Makes the file for a song, and finds out where it goes. Throws errors for the user. */
export async function planExport(
  format: Format,
  song: Song,
  sequences: Sequence[],
  settings: Settings,
): Promise<ExportPlan> {
  const sheet = sheetOf(song, sequences, settings);
  const folder = (await FileUtils.getExportPath()).replace(/\/+$/, '');
  const name = fileNameOf(sheet, EXTENSIONS[format]);
  return {
    folder,
    name,
    text:
      format === 'pdf'
        ? toPdf(sheet)
        : format === 'chordpro'
        ? toChordPro(sheet)
        : toText(sheet),
    encoding: format === 'pdf' ? 'latin1' : 'utf8',
    exists: await FileUtils.exists(`${folder}/${name}`),
  };
}

/** "Song (2).pdf", or the next number that is free. */
export async function freeName({folder, name}: ExportPlan): Promise<string> {
  const dot = name.lastIndexOf('.');
  const [base, extension] = [name.slice(0, dot), name.slice(dot)];
  for (let i = 2; ; i++) {
    const next = `${base} (${i})${extension}`;
    if (!(await FileUtils.exists(`${folder}/${next}`))) {
      return next;
    }
  }
}

/** Writes the file, replacing one with the same name. Returns its path. */
export async function writeExport(plan: ExportPlan): Promise<string> {
  const files = NativeModules.MaestroFiles as MaestroFiles | undefined;
  if (!files) {
    throw new Error(
      'This copy of Maestro was built without the part that writes files. Please install the latest version of Maestro again.',
    );
  }
  await ensurePermission(
    FILE_WRITE,
    'Maestro needs this to save the file in the EXPORT folder.',
  );
  if (!(await FileUtils.makeDir(plan.folder))) {
    throw new Error(`The folder ${plan.folder} could not be made.`);
  }
  const path = `${plan.folder}/${plan.name}`;
  try {
    await files.writeFile(path, plan.text, plan.encoding);
  } catch (e) {
    console.warn('Writing the file failed', e);
    throw new Error(
      `${plan.name} could not be saved in ${plan.folder}. Check that the device has free space, and try again.`,
    );
  }
  if (!(await FileUtils.exists(path))) {
    throw new Error(
      `${plan.name} seemed to be saved, but it is not in ${plan.folder}. Please try again.`,
    );
  }
  return path;
}
