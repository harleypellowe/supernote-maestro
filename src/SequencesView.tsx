import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, Text, TextInput, View} from 'react-native';
import {useBack} from './back';
import type {Song} from './arrangement';
import {timeSignatureOf} from './defaults';
import {
  DEFAULT_TIME_SIGNATURE,
  emptyBar,
  newId,
  newName,
  type Bar,
  type Sequence,
} from './sequence';
import {SequenceEditor} from './SequenceEditor';
import {sequenceStore} from './sequenceStore';
import type {Settings} from './settings';
import {songStore} from './songStore';
import {
  barsOf,
  correctLine,
  textOfLine,
  unknownChords,
  type SongLine,
} from './song';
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
  | {name: 'check'}
  | {name: 'correct'; index: number; input: string}
  | {name: 'duplicate'; sequence: Sequence}
  // With the songs that it is a part of.
  | {name: 'delete'; sequence: Sequence; songs: Song[]}
  | {name: 'editor'; id: string};

const nothing = () => {};

/**
 * The sequences of a note. The lines of a selection can become a new one.
 */
export function SequencesView({
  notePath,
  found,
  isTyped,
  settings,
  chords,
  onWriting = nothing,
}: {
  notePath: string;
  /** The lines of the selection, or those that the user typed. */
  found: SongLine[];
  isTyped: boolean;
  /** Of the note. */
  settings: Settings;
  /** The names of the chords of the song, to choose from. */
  chords: string[];
  /** Says when a sequence is being written into the note. */
  onWriting?: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Opening the sequences…',
  });
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [lines, setLines] = useState<SongLine[]>(found);
  const [saveProblem, setSaveProblem] = useState<string>();
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);
  // The last change that is being saved.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const open = useCallback(async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Opening the sequences…'});
    await afterRedraw();
    try {
      const {items: saved, unreadable} = await sequenceStore.load(notePath);
      if (id === task.current) {
        setSequences(saved);
        setSaveProblem(undefined);
        setScreen({
          name: 'list',
          problem:
            unreadable > 0
              ? `${unreadable} saved ${
                  unreadable === 1 ? 'sequence' : 'sequences'
                } could not be read. If you used a later version of Maestro before, install that one again.`
              : undefined,
        });
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, [notePath]);

  useEffect(() => {
    open();
  }, [open]);

  // What the user typed can change in the other tools.
  useEffect(() => setLines(found), [found]);

  const save = (sequence: Sequence) => {
    const result = sequenceStore.save(notePath, sequence).then(
      () => setSaveProblem(undefined),
      e => {
        console.warn('Saving a sequence failed', e);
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

  const change = (sequence: Sequence) => {
    setSequences(old => old.map(s => (s.id === sequence.id ? sequence : s)));
    save(sequence);
  };

  const create = (bars: Bar[], timeSignature: string) => {
    const sequence: Sequence = {
      id: newId(sequences),
      name: newName(sequences),
      timeSignature,
      bars,
    };
    setSequences([...sequences, sequence]);
    save(sequence);
    setScreen({name: 'editor', id: sequence.id});
  };

  const usualTime = () => timeSignatureOf(settings) ?? DEFAULT_TIME_SIGNATURE;

  const askToDelete = async (sequence: Sequence) => {
    const id = ++task.current;
    let songs: Song[] = [];
    try {
      const {items} = await songStore.load(notePath);
      songs = items.filter(({parts}) => parts.includes(sequence.id));
    } catch (e) {
      // The songs then show that a sequence is missing.
      console.warn('Reading the songs failed', e);
    }
    if (id === task.current) {
      setScreen({name: 'delete', sequence, songs});
    }
  };

  const remove = async ({id, name}: Sequence, songs: Song[]) => {
    const current = ++task.current;
    setScreen({name: 'working', text: `Deleting ${name}…`});
    let problem: string | undefined;
    try {
      await sequenceStore.remove(notePath, id);
    } catch (e) {
      console.warn('Deleting a sequence failed', e);
      problem = `${name} could not be deleted. Please try again.`;
    }
    if (!problem) {
      try {
        for (const song of songs) {
          const parts = song.parts.filter(part => part !== id);
          await songStore.save(notePath, {...song, parts});
        }
      } catch (e) {
        // The songs show that it is missing, and it can be removed there.
        console.warn('Changing a song failed', e);
      }
    }
    if (current === task.current) {
      if (!problem) {
        setSequences(old => old.filter(sequence => sequence.id !== id));
      }
      setScreen({name: 'list', problem});
    }
  };

  useBack(
    screen.name === 'working' ||
      screen.name === 'failed' ||
      screen.name === 'list'
      ? null
      : () =>
          setScreen(
            screen.name === 'correct' ? {name: 'check'} : {name: 'list'},
          ),
  );
  // Closing waits for the last change. After an error, a second tap closes Maestro anyway.
  useBeforeClose(async () => {
    if (!saveProblem) {
      try {
        await saving.current;
      } catch {
        throw new Error(
          'The last change to a sequence could not be saved. Tap × again to close Maestro anyway.',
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

  /** Closes Maestro, or shows the list if the sequence itself could not be saved. */
  const finishInserting = async () => {
    onWriting(false);
    setScreen({name: 'list'});
    await finish();
  };

  const changeLine = (index: number, changes: Partial<SongLine>) =>
    setLines(lines.map((l, i) => (i === index ? {...l, ...changes} : l)));

  if (screen.name === 'editor') {
    return (
      <SequenceEditor
        key={screen.id}
        sequence={sequences.find(({id}) => id === screen.id)!}
        notePath={notePath}
        settings={settings}
        chords={chords}
        problem={saveProblem}
        onChange={change}
        onDone={() => setScreen({name: 'list'})}
        onWriting={onWriting}
        onInserted={finishInserting}
      />
    );
  }
  return (
    <Scroll
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {renderScreen(screen)}
    </Scroll>
  );

  function renderScreen(shown: Exclude<Screen, {name: 'editor'}>) {
    switch (shown.name) {
      case 'working':
        return <Text style={styles.text}>{shown.text}</Text>;
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{shown.text}</Text>
            <View style={styles.buttons}>
              <Button label="Try again" onPress={open} />
            </View>
          </>
        );
      case 'list':
        return renderList(shown.problem);
      case 'check':
        return renderCheck();
      case 'correct':
        return renderCorrect(shown);
      case 'duplicate': {
        const {name, bars, timeSignature} = shown.sequence;
        return (
          <>
            <Text style={styles.text}>
              {`Copy ${name} with its lyrics, or only its chords and strumming for other lyrics?`}
            </Text>
            <View style={styles.buttons}>
              <Button
                label="With the lyrics"
                onPress={() => create(bars, timeSignature)}
              />
              <Button
                label="Only the music"
                onPress={() =>
                  create(
                    bars.map(bar => ({...bar, words: []})),
                    timeSignature,
                  )
                }
              />
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'list'})}
              />
            </View>
          </>
        );
      }
      case 'delete':
        return (
          <>
            <Text style={styles.text}>
              {`Delete ${shown.sequence.name}? This cannot be undone. Your note does not change.`}
              {shown.songs.length > 0 &&
                ` It is also taken out of ${shown.songs
                  .map(({name}) => name)
                  .join(', ')}.`}
            </Text>
            <View style={styles.buttons}>
              <Button
                label="Delete it"
                onPress={() => remove(shown.sequence, shown.songs)}
              />
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'list'})}
              />
            </View>
          </>
        );
    }
  }

  function renderList(problem?: string) {
    return (
      <>
        <Text style={styles.text}>
          {sequences.length > 0
            ? 'The sequences of this note. Tap one to open it.'
            : 'This note has no sequences yet. A sequence is a part of a song, divided into bars with chords, strumming and lyrics.'}
          {lines.length > 0
            ? ''
            : ' To make one from chords and lyrics, type them in My lyrics and Chords, or lasso them in the note and open Maestro again.'}
        </Text>
        {problem && <Text style={styles.text}>{problem}</Text>}
        {saveProblem && <Text style={styles.text}>{saveProblem}</Text>}
        {sequences.map(sequence => {
          const {id, name, bars, timeSignature} = sequence;
          const words = bars.flatMap(bar => bar.words).slice(0, 6);
          return (
            <View key={id} style={styles.row}>
              <Pressable
                accessibilityRole="button"
                style={[styles.line, styles.lineText]}
                onPress={() => setScreen({name: 'editor', id})}>
                <View style={styles.lineText}>
                  <Text style={styles.chord}>{name}</Text>
                  <Text style={styles.text}>
                    {`${bars.length} ${
                      bars.length === 1 ? 'bar' : 'bars'
                    } in ${timeSignature}${
                      words.length > 0 ? `: ${words.join(' ')}…` : ''
                    }`}
                  </Text>
                </View>
              </Pressable>
              <Button
                label="Duplicate"
                name={`Duplicate ${name}`}
                onPress={() => setScreen({name: 'duplicate', sequence})}
              />
              <Button
                label="Delete"
                name={`Delete ${name}`}
                onPress={() => askToDelete(sequence)}
              />
            </View>
          );
        })}
        <View style={styles.buttons}>
          {lines.length > 0 && (
            <Button
              label={
                isTyped ? 'New from what you typed' : 'New from the selection'
              }
              onPress={() => setScreen({name: 'check'})}
            />
          )}
          <Button
            label="New empty sequence"
            onPress={() => create([emptyBar(usualTime())], usualTime())}
          />
        </View>
      </>
    );
  }

  function renderCheck() {
    const unknown = lines.flatMap(unknownChords);
    const hasBarLines = lines.some(line => line.barLines.length > 0);
    return (
      <>
        <Text style={styles.text}>
          {isTyped
            ? 'Check that the chords are over the right lines. Tap a line to change it for this sequence. Type | for a bar line.'
            : 'Check what Maestro read. Tap a line to correct it. If Maestro took lyrics for chords, or the other way round, tap the button next to it. A | is a bar line. If one is missing, you can type it.'}
        </Text>
        {lines.map((line, index) => (
          <View key={index} style={styles.row}>
            <Button
              label={line.kind === 'chords' ? 'Chords' : 'Lyrics'}
              name={`Line ${index + 1} has ${line.kind}. Change it`}
              onPress={() =>
                changeLine(index, {
                  kind: line.kind === 'chords' ? 'lyrics' : 'chords',
                })
              }
            />
            <Pressable
              accessibilityRole="button"
              style={[styles.line, styles.lineText]}
              onPress={() =>
                setScreen({name: 'correct', index, input: textOfLine(line)})
              }>
              <Text style={line.kind === 'chords' ? styles.chord : styles.text}>
                {textOfLine(line)}
              </Text>
            </Pressable>
          </View>
        ))}
        <Text style={styles.text}>
          {`The sequence is in ${usualTime()}. `}
          {hasBarLines
            ? 'The bar lines divide the song into bars. In lines without them, each chord starts a new bar.'
            : 'Each chord starts a new bar, with the words under it.'}
          {' You can change all of this next.'}
        </Text>
        {unknown.length > 0 && (
          <Text style={styles.text}>
            {`Maestro does not know ${unknown
              .map(name => `“${name}”`)
              .join(', ')}. Correct it, or it will be left out.`}
          </Text>
        )}
        <View style={styles.buttons}>
          <Button
            label="Make the bars"
            onPress={() => {
              const bars = barsOf(lines, usualTime());
              create(bars.length ? bars : [emptyBar(usualTime())], usualTime());
            }}
          />
          <Button label="Cancel" onPress={() => setScreen({name: 'list'})} />
        </View>
      </>
    );
  }

  function renderCorrect(shown: Extract<Screen, {name: 'correct'}>) {
    const {index, input} = shown;
    const use = () => {
      changeLine(index, correctLine(lines[index], input));
      setScreen({name: 'check'});
    };
    return (
      <>
        <Text style={styles.text}>
          {lines[index].kind === 'chords'
            ? 'Correct the chords. Put a space between them, and type | for a bar line.'
            : 'Correct the lyrics in this line. Type | for a bar line.'}
        </Text>
        <TextInput
          style={styles.input}
          accessibilityLabel="Line"
          value={input}
          onChangeText={text => setScreen({...shown, input: text})}
          onSubmitEditing={use}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          cursorColor="#000000"
        />
        <View style={styles.buttons}>
          <Button label="Use this line" onPress={use} />
          <Button label="Cancel" onPress={() => setScreen({name: 'check'})} />
        </View>
      </>
    );
  }
}
