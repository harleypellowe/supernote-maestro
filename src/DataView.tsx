import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {PluginCommAPI} from 'sn-plugin-lib';
import {
  deleteAll,
  deleteNotes,
  findSavedData,
  type SavedData,
} from './savedData';
import {message, unwrap} from './sdk';
import {afterRedraw, Button, styles} from './ui';

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {name: 'list'; data: SavedData; done?: string}
  | {
      name: 'confirm';
      data: SavedData;
      text: string;
      action: () => Promise<void>;
      done: string;
    };

/** "Note/Songs/Blue.note", without the folders of the device. */
const shortName = (notePath: string) =>
  notePath.replace(/^\/storage\/emulated\/\d+\//, '');

const SHARED =
  'what all notes share: the chords you corrected and your own forms';

function everything({notes, hasShared}: SavedData): string {
  const count = notes.length === 1 ? 'One note' : `${notes.length} notes`;
  if (notes.length === 0) {
    return `Only ${SHARED}.`;
  }
  return hasShared ? `${count}, and ${SHARED}.` : `${count}.`;
}

/** What Bard saved, and deleting it. `onDeleted` is told when Bard has to read again. */
export function DataView({
  onDeleted,
}: {
  onDeleted: () => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Looking for saved data…',
  });
  const [notePath, setNotePath] = useState<string | null>(null);
  const isMounted = useRef(true);
  useEffect(
    () => () => {
      isMounted.current = false;
    },
    [],
  );

  const load = useCallback(async (done?: string) => {
    try {
      // If this fails, it is still possible to delete the data of all notes.
      let path: string | null = null;
      try {
        path = unwrap<string>(
          await PluginCommAPI.getCurrentFilePath(),
          'Reading the note path',
        );
      } catch (e) {
        console.warn('Reading the note path failed', e);
      }
      const data = await findSavedData();
      if (isMounted.current) {
        setNotePath(path);
        setScreen({name: 'list', data, done});
      }
    } catch (e) {
      if (isMounted.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<void>, done: string) => {
    setScreen({name: 'working', text: 'Deleting…'});
    await afterRedraw();
    try {
      await action();
    } catch (e) {
      console.warn('Deleting saved data failed', e);
      if (isMounted.current) {
        setScreen({
          name: 'failed',
          text: `${message(e)} Close Bard and try again.`,
        });
      }
      onDeleted();
      return;
    }
    onDeleted();
    await load(done);
  };

  switch (screen.name) {
    case 'working':
      return <Text style={styles.text}>{screen.text}</Text>;
    case 'failed':
      return (
        <>
          <Text style={styles.text}>{screen.text}</Text>
          <View style={styles.row}>
            <Button label="Try again" onPress={() => load()} />
          </View>
        </>
      );
    case 'confirm':
      return (
        <>
          <Text style={styles.text}>{screen.text}</Text>
          <View style={styles.row}>
            <Button
              primary
              label="Delete Bard's data"
              onPress={() => run(screen.action, screen.done)}
            />
            <Button
              label="Cancel"
              onPress={() => setScreen({name: 'list', data: screen.data})}
            />
          </View>
        </>
      );
  }

  const {data, done} = screen;
  const confirm = (
    text: string,
    action: () => Promise<void>,
    doneText: string,
  ) =>
    setScreen({
      name: 'confirm',
      data,
      text: `${text} This cannot be undone. Nothing in your notes changes.`,
      action,
      done: doneText,
    });
  const thisNote = data.notes.find(note => note.notePath === notePath);
  const missing = data.notes.filter(note => !note.exists);
  const isEmpty = data.notes.length === 0 && !data.hasShared;
  return (
    <>
      <Text style={styles.text}>
        Bard keeps what you set and type for each note in its own folder on this
        Supernote: the song settings, typed lyrics and chords, sections and
        songs. When a note is deleted, renamed or moved, they stay there until
        you delete them here. Nothing is sent anywhere. Deleting here removes
        only this data of Bard. Your notes and your handwriting stay as they
        are.
      </Text>
      {done && <Text style={[styles.text, styles.strong]}>{done}</Text>}
      {isEmpty && <Text style={styles.text}>Bard has nothing saved.</Text>}
      {thisNote && (
        <View style={styles.group}>
          <Text style={styles.chord}>This note</Text>
          <Text style={styles.text}>{shortName(thisNote.notePath)}</Text>
          <View style={styles.row}>
            <Button
              label="Delete Bard's data for this note"
              onPress={() =>
                confirm(
                  `Delete what Bard saved for ${shortName(
                    thisNote.notePath,
                  )}: its song settings, typed lines, sections and songs?`,
                  () => deleteNotes([thisNote.notePath]),
                  'Deleted what Bard saved for this note.',
                )
              }
            />
          </View>
        </View>
      )}
      {missing.length > 0 && (
        <View style={styles.group}>
          <Text style={styles.chord}>Notes that are not there any more</Text>
          {missing.map(note => (
            <Text key={note.notePath} style={styles.text}>
              {shortName(note.notePath)}
            </Text>
          ))}
          <View style={styles.row}>
            <Button
              label={
                missing.length === 1
                  ? "Delete Bard's data for this note"
                  : `Delete Bard's data for these ${missing.length} notes`
              }
              onPress={() =>
                confirm(
                  missing.length === 1
                    ? 'Delete what Bard saved for this note? If it was renamed or moved, Bard will not have it there either.'
                    : `Delete what Bard saved for these ${missing.length} notes? If they were renamed or moved, Bard will not have it there either.`,
                  () => deleteNotes(missing.map(note => note.notePath)),
                  'Deleted what Bard saved for notes that are not there any more.',
                )
              }
            />
          </View>
        </View>
      )}
      {!isEmpty && (
        <View style={styles.group}>
          <Text style={styles.chord}>All of Bard's data</Text>
          <Text style={styles.text}>{everything(data)}</Text>
          <View style={styles.row}>
            <Button
              label="Delete all of Bard's data"
              onPress={() =>
                confirm(
                  'Delete everything that Bard saved, for all notes, including the chords you corrected and your own forms?',
                  deleteAll,
                  'Deleted everything that Bard saved.',
                )
              }
            />
          </View>
        </View>
      )}
    </>
  );
}
