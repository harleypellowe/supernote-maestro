import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {useBack} from './back';
import {
  describePart,
  findPart,
  hasRepeats,
  insertPart,
  lengthOf,
  MISSING,
  removePart,
  sectionsOf,
  shiftPart,
  type Song,
} from './arrangement';
import {titleOf} from './defaults';
import {ExportView} from './ExportView';
import {planChart} from './insertChart';
import {InsertView} from './InsertView';
import type {Sequence} from './sequence';
import type {Settings} from './settings';
import {Scroll} from './Scroll';
import {Button, styles} from './ui';

/** Puts sequences in order. Every change is passed on at once, to be saved. */
export function SongEditor(props: {
  song: Song;
  sequences: Sequence[];
  notePath: string;
  /** Of the note, for the diagrams. */
  settings: Settings;
  /** If saving does not work. */
  problem?: string;
  onChange: (song: Song) => void;
  /** While the song is written into the note. */
  onWriting: (isWriting: boolean) => void;
  onInserted: () => void;
  /** Opens the song in Perform. */
  onPerform: () => void;
}): React.JSX.Element {
  const {song, sequences} = props;
  const {parts} = song;
  const title = titleOf(props.settings);
  // How the song was before each change.
  const [history, setHistory] = useState<Song[]>([]);
  const [selectedPart, setSelected] = useState<number | null>(null);
  // The new name while it is typed.
  const [input, setInput] = useState<string | null>(null);
  const [isInserting, setIsInserting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  // Deleting a sequence can make the song shorter.
  const selected =
    selectedPart !== null && selectedPart < parts.length ? selectedPart : null;

  const commit = (changes: Partial<Song>) => {
    setHistory([...history, song]);
    props.onChange({...song, ...changes});
  };

  const undo = () => {
    props.onChange(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setSelected(null);
  };

  const add = (id: string) => {
    const at = selected === null ? parts.length : selected + 1;
    commit({parts: insertPart(parts, at, id)});
    // So that the next one goes after this one. At the end, that happens anyway.
    if (selected !== null) {
      setSelected(at);
    }
  };

  const shift = (index: number, by: -1 | 1) => {
    commit({parts: shiftPart(parts, index, by)});
    setSelected(index + by);
  };

  // The list of songs goes back from the parts.
  useBack(
    isInserting
      ? () => setIsInserting(false)
      : isExporting
      ? () => setIsExporting(false)
      : input !== null
      ? () => setInput(null)
      : null,
  );

  if (isInserting) {
    return (
      <InsertView
        name={song.name}
        hasChords={parts.some(id =>
          findPart(sequences, id)?.bars.some(bar => bar.chords.length > 0),
        )}
        hasRepeats={hasRepeats(song)}
        planFor={async (where, diagrams, repeats) =>
          planChart(
            [
              ...(title ? [{title}] : []),
              ...sectionsOf(song, sequences, props.settings, repeats),
            ],
            diagrams,
            where,
            props.notePath,
          )
        }
        onBack={() => setIsInserting(false)}
        onWriting={props.onWriting}
        onDone={props.onInserted}
      />
    );
  }
  if (isExporting) {
    return (
      <ExportView
        song={song}
        sequences={sequences}
        settings={props.settings}
        onBack={() => setIsExporting(false)}
      />
    );
  }
  if (input !== null) {
    return renderRename(input);
  }
  return (
    <>
      <Text style={styles.chord}>
        {`${song.name}, ${lengthOf(song, sequences)}`}
      </Text>
      <Scroll style={styles.scroll} contentContainerStyle={own.parts}>
        {parts.map((id, i) => {
          const sequence = findPart(sequences, id);
          const name = sequence?.name ?? MISSING;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`Section ${i + 1}: ${name}`}
              accessibilityState={{selected: i === selected}}
              style={[styles.line, i === selected && own.selected]}
              onPress={() => setSelected(i === selected ? null : i)}>
              <Text style={[styles.chord, own.number]}>{i + 1}</Text>
              <View style={styles.lineText}>
                <Text style={styles.chord}>{name}</Text>
                <Text style={styles.text}>
                  {sequence
                    ? describePart(sequence)
                    : 'It was deleted or could not be read. You can remove it.'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </Scroll>
      <View style={styles.footer}>
        {props.problem && <Text style={styles.text}>{props.problem}</Text>}
        {selected !== null && (
          <View style={own.buttons}>
            {selected > 0 && (
              <Button label="Move up" onPress={() => shift(selected, -1)} />
            )}
            {selected < parts.length - 1 && (
              <Button label="Move down" onPress={() => shift(selected, 1)} />
            )}
            <Button
              label="Remove"
              onPress={() => {
                commit({parts: removePart(parts, selected)});
                setSelected(null);
              }}
            />
          </View>
        )}
        <Text style={styles.text}>
          {sequences.length === 0
            ? 'This note has no sections. Make them in the Sections tool first.'
            : selected !== null
            ? `Add after section ${selected + 1}:`
            : parts.length > 0
            ? 'Tap a section to move or remove it. Add to the end:'
            : 'Tap your sections in the order of the song. You can use one more than once.'}
        </Text>
        <Scroll style={own.sequences}>
          <View style={own.buttons}>
            {sequences.map(({id, name}) => (
              <Button
                key={id}
                label={name}
                name={`Add ${name}`}
                onPress={() => add(id)}
              />
            ))}
          </View>
        </Scroll>
        <View style={[own.buttons, own.actions]}>
          {parts.length > 0 && (
            <Button
              primary
              label="Insert into the note"
              onPress={() => setIsInserting(true)}
            />
          )}
          {parts.length > 0 && (
            <Button label="Perform" onPress={props.onPerform} />
          )}
          {parts.length > 0 && (
            <Button label="Export" onPress={() => setIsExporting(true)} />
          )}
          {history.length > 0 && <Button label="Undo" onPress={undo} />}
        </View>
        <View style={styles.more}>
          <Button label="Rename" onPress={() => setInput(song.name)} />
        </View>
      </View>
    </>
  );

  function renderRename(text: string) {
    const rename = () => {
      const name = text.trim();
      if (name && name !== song.name) {
        commit({name});
      }
      setInput(null);
    };
    return (
      <>
        <Text style={styles.text}>What is this song or version called?</Text>
        <TextInput
          style={styles.input}
          accessibilityLabel="Name"
          value={text}
          onChangeText={setInput}
          onSubmitEditing={rename}
          maxLength={60}
          autoFocus
          selectTextOnFocus
          cursorColor="#000000"
        />
        <View style={styles.buttons}>
          <Button primary label="Use this name" onPress={rename} />
          <Button label="Cancel" onPress={() => setInput(null)} />
        </View>
      </>
    );
  }
}

const own = StyleSheet.create({
  parts: {gap: 12},
  number: {minWidth: 36},
  // The same size as a line, with the extra border taken from the padding.
  selected: {borderWidth: 6, padding: 8},
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: 16},
  // About four rows. With more sequences, this scrolls.
  sequences: {flexGrow: 0, maxHeight: 248},
  actions: {marginTop: 12},
});
