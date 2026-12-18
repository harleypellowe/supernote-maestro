import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, Text, View} from 'react-native';
import {useBack} from './back';
import {lengthOf, outline, type Song} from './arrangement';
import {newId, newName, type Sequence} from './sequence';
import {sequenceStore} from './sequenceStore';
import type {Settings} from './settings';
import {titleOf} from './defaults';
import {SongEditor} from './SongEditor';
import {songStore} from './songStore';
import {Scroll} from './Scroll';
import {
  afterRedraw,
  Button,
  close,
  message,
  styles,
  useBeforeClose,
} from './ui';

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {name: 'list'; problem?: string}
  | {name: 'delete'; song: Song}
  | {name: 'editor'; id: string};

const OPENING: Screen = {name: 'working', text: 'Opening the songs…'};

/** The songs of a note, which put its sequences in order. */
export function SongsView({
  notePath,
  settings,
  isShown,
  onWriting,
}: {
  notePath: string;
  /** Of the note. */
  settings: Settings;
  /** The sequences may have changed whenever this becomes true. */
  isShown: boolean;
  /** Says when a song is being written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>(OPENING);
  const [songs, setSongs] = useState<Song[]>([]);
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [saveProblem, setSaveProblem] = useState<string>();
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);
  // Goes up with every change here, which is newer than what is being read.
  const changes = useRef(0);
  const isUnsaved = useRef(false);
  // The last change that is being saved.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const load = useCallback(async () => {
    const id = ++task.current;
    const before = changes.current;
    // What is on the screen stays there if the songs were opened before.
    setScreen(old => (old.name === 'failed' ? OPENING : old));
    await afterRedraw();
    try {
      const saved = await songStore.load(notePath);
      const {items} = await sequenceStore.load(notePath);
      if (id !== task.current) {
        return;
      }
      setSequences(items);
      if (before === changes.current && !isUnsaved.current) {
        setSongs(saved.items);
      }
      const {unreadable} = saved;
      const problem =
        unreadable > 0
          ? `${unreadable} saved ${
              unreadable === 1 ? 'song' : 'songs'
            } could not be read. If you used a later version of Maestro before, install that one again.`
          : undefined;
      setScreen(old =>
        old.name === 'working' ? {name: 'list', problem} : old,
      );
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, [notePath]);

  useEffect(() => {
    if (isShown) {
      load();
    }
  }, [load, isShown]);

  const save = (song: Song) => {
    changes.current++;
    const result = songStore.save(notePath, song).then(
      () => {
        isUnsaved.current = false;
        setSaveProblem(undefined);
      },
      e => {
        console.warn('Saving a song failed', e);
        isUnsaved.current = true;
        setSaveProblem(
          'The last change could not be saved. Maestro tries again with the next one.',
        );
        throw e;
      },
    );
    // Only closing waits for it.
    result.catch(() => {});
    saving.current = result;
  };

  const create = (parts: string[]) => {
    const title = titleOf(settings);
    const name = !title
      ? newName(songs, 'Song')
      : songs.some(song => song.name === title)
      ? newName(songs, title, 2)
      : title;
    const song = {id: newId(songs), name, parts};
    setSongs([...songs, song]);
    save(song);
    setScreen({name: 'editor', id: song.id});
  };

  const remove = async ({id, name}: Song) => {
    const current = ++task.current;
    changes.current++;
    setScreen({name: 'working', text: `Deleting ${name}…`});
    let problem: string | undefined;
    try {
      await songStore.remove(notePath, id);
      setSongs(old => old.filter(song => song.id !== id));
    } catch (e) {
      console.warn('Deleting a song failed', e);
      problem = `${name} could not be deleted. Please try again.`;
    }
    if (current === task.current) {
      setScreen({name: 'list', problem});
    }
  };

  useBack(
    screen.name === 'delete' || screen.name === 'editor'
      ? () => setScreen({name: 'list'})
      : null,
  );
  // Closing waits for the last change. After an error, a second tap closes Maestro anyway.
  useBeforeClose(async () => {
    if (!saveProblem) {
      try {
        await saving.current;
      } catch {
        throw new Error(
          'The last change to a song could not be saved. Tap × again to close Maestro anyway.',
        );
      }
    }
  });

  /** Closes Maestro once everything is saved. After an error, a second tap closes it anyway. */
  const finish = async () => {
    if (!saveProblem) {
      try {
        await saving.current;
      } catch {
        return;
      }
    }
    await close();
  };

  /** Closes Maestro, or shows the list if the song itself could not be saved. */
  const finishInserting = async () => {
    onWriting(false);
    setScreen({name: 'list'});
    await finish();
  };

  const opened =
    screen.name === 'editor' && songs.find(({id}) => id === screen.id);
  if (opened) {
    return (
      <SongEditor
        key={opened.id}
        song={opened}
        sequences={sequences}
        notePath={notePath}
        settings={settings}
        problem={saveProblem}
        onChange={song => {
          setSongs(old => old.map(s => (s.id === song.id ? song : s)));
          save(song);
        }}
        onDone={() => setScreen({name: 'list'})}
        onWriting={onWriting}
        onInserted={finishInserting}
      />
    );
  }
  return (
    <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
      {renderScreen()}
    </Scroll>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'working':
        return <Text style={styles.text}>{screen.text}</Text>;
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button primary label="Try again" onPress={load} />
            </View>
          </>
        );
      case 'delete': {
        const {song} = screen;
        return (
          <>
            <Text style={styles.text}>
              {`Delete ${song.name}? This cannot be undone. Its sequences stay.`}
            </Text>
            <View style={styles.buttons}>
              <Button primary label="Delete it" onPress={() => remove(song)} />
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'list'})}
              />
            </View>
          </>
        );
      }
      case 'list':
        return renderList(screen.problem);
      case 'editor':
        return renderList();
    }
  }

  function renderList(problem?: string) {
    return (
      <>
        <Text style={styles.text}>
          {songs.length > 0
            ? 'The songs of this note. Tap one to open it. To try another order, duplicate it first.'
            : 'This note has no songs yet. A song puts your sequences in order, such as Intro, Verse, Chorus, Verse. You can make several, to compare them.'}
          {sequences.length === 0
            ? ' Make some sequences first, in the Sequences tool.'
            : ''}
        </Text>
        {problem && <Text style={styles.text}>{problem}</Text>}
        {saveProblem && <Text style={styles.text}>{saveProblem}</Text>}
        {songs.map(song => (
          <View key={song.id} style={styles.row}>
            <Pressable
              accessibilityRole="button"
              style={[styles.line, styles.lineText]}
              onPress={() => setScreen({name: 'editor', id: song.id})}>
              <View style={styles.lineText}>
                <Text style={styles.chord}>{song.name}</Text>
                <Text style={styles.text}>{lengthOf(song, sequences)}</Text>
                {song.parts.length > 0 && (
                  <Text style={styles.text}>{outline(song, sequences)}</Text>
                )}
              </View>
            </Pressable>
            <Button
              label="Duplicate"
              name={`Duplicate ${song.name}`}
              onPress={() => create(song.parts)}
            />
            <Button
              label="Delete"
              name={`Delete ${song.name}`}
              onPress={() => setScreen({name: 'delete', song})}
            />
          </View>
        ))}
        <View style={styles.buttons}>
          {sequences.length > 0 && (
            <Button primary label="New song" onPress={() => create([])} />
          )}
        </View>
      </>
    );
  }
}
