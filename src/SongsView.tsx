import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, Text, View} from 'react-native';
import {lengthOf, outline, type Song} from './arrangement';
import {openNotePath} from './lasso';
import {newId, newName, type Sequence} from './sequence';
import {sequenceStore} from './sequenceStore';
import {readSettings, type Settings} from './settings';
import {SongEditor} from './SongEditor';
import {songStore} from './songStore';
import {afterRedraw, Button, close, message, styles} from './ui';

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
  isShown,
  home,
  onWriting,
}: {
  /** Without one, this looks which note is open. */
  notePath?: string;
  /** The sequences may have changed whenever this becomes true. */
  isShown: boolean;
  /** Goes up to show the list again. */
  home: number;
  /** Says when a song is being written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>(OPENING);
  const [songs, setSongs] = useState<Song[]>([]);
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [saveProblem, setSaveProblem] = useState<string>();
  const openNote = useRef({path: '', settings: new Map() as Settings});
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
      const note = notePath ?? (await openNotePath());
      const saved = await songStore.load(note);
      const {items} = await sequenceStore.load(note);
      const settings = await readSettings(note);
      if (id !== task.current) {
        return;
      }
      openNote.current = {path: note, settings};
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

  useEffect(() => {
    setScreen(old =>
      old.name === 'working' || old.name === 'failed' ? old : {name: 'list'},
    );
  }, [home]);

  const save = (song: Song) => {
    changes.current++;
    const result = songStore.save(openNote.current.path, song).then(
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
    const song = {id: newId(songs), name: newName(songs, 'Song'), parts};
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
      await songStore.remove(openNote.current.path, id);
      setSongs(old => old.filter(song => song.id !== id));
    } catch (e) {
      console.warn('Deleting a song failed', e);
      problem = `${name} could not be deleted. Please try again.`;
    }
    if (current === task.current) {
      setScreen({name: 'list', problem});
    }
  };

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
        notePath={openNote.current.path}
        settings={openNote.current.settings}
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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {renderScreen()}
    </ScrollView>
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
              <Button label="Try again" onPress={load} />
              <Button label="Close" onPress={finish} />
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
              <Button label="Delete it" onPress={() => remove(song)} />
              <Button label="Back" onPress={() => setScreen({name: 'list'})} />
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
            ? ' Make some sequences first, on the Sequences tab.'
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
            <Button label="New song" onPress={() => create([])} />
          )}
          <Button label="Close" onPress={finish} />
        </View>
      </>
    );
  }
}
