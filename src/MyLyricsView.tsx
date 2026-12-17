import React, {useRef, useState} from 'react';
import {Text, TextInput, View} from 'react-native';
import {useBack} from './back';
import {linesOf, wordAt} from './draft';
import {planSheet} from './insertChart';
import {InsertView} from './InsertView';
import type {WrittenWord} from './lines';
import {Scroll} from './Scroll';
import {drawLyrics} from './sheet';
import {Button, close, styles} from './ui';

/** A dictionary to look a word up in. */
export type LookUp = 'rhymes' | 'thesaurus';

/** All lyrics in one large box, and the tools to use on them. */
export function MyLyricsView({
  text,
  onText,
  notePath,
  isTyped,
  note,
  timing,
  onReadAgain,
  onLookUp,
  onForms,
  onWriting,
}: {
  text: string;
  onText: (text: string) => void;
  notePath: string;
  /** Whether the user types the lyrics, instead of selecting them. */
  isTyped: boolean;
  /** What another tool changed in the lyrics. */
  note?: string;
  /** How long reading took. */
  timing: string;
  onReadAgain: () => void;
  /** Opens a dictionary, for the word with the cursor if there is one. */
  onLookUp: (tool: LookUp, word: WrittenWord | null) => void;
  onForms: () => void;
  /** Says when the lyrics are being written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [isInserting, setIsInserting] = useState(false);
  useBack(isInserting ? () => setIsInserting(false) : null);
  // Null until the user taps into the box.
  const cursor = useRef<number | null>(null);
  const lookUp = (tool: LookUp) =>
    onLookUp(
      tool,
      cursor.current === null ? null : wordAt(text, cursor.current),
    );

  if (isInserting) {
    return (
      <InsertView
        name="your lyrics"
        what="lyrics"
        hasChords={false}
        planFor={where =>
          planSheet(
            (width, size) => drawLyrics(linesOf(text), width, size),
            where,
            notePath,
          )
        }
        onBack={() => setIsInserting(false)}
        onWriting={onWriting}
        onDone={close}
      />
    );
  }
  return (
    <>
      <Scroll
        style={styles.scroll}
        contentContainerStyle={[styles.content, styles.fill]}
        keyboardShouldPersistTaps="handled">
        {note !== undefined && <Text style={styles.text}>{note}</Text>}
        <Text style={styles.text}>
          {isTyped
            ? 'Type your lyrics, with an empty line between verses. Maestro keeps them with this note. For lyrics that are in the note already, lasso them and open Maestro again.'
            : 'This is how Maestro read your selection. You can correct it here for the other tools. Your note does not change. A line with only “?” could not be read.'}
          {' To look up a word, tap it here first.'}
        </Text>
        <TextInput
          style={[styles.input, styles.area, styles.fill]}
          accessibilityLabel="Lyrics"
          value={text}
          onChangeText={onText}
          onSelectionChange={event => {
            cursor.current = event.nativeEvent.selection.start;
          }}
          multiline
          autoCorrect={false}
          cursorColor="#000000"
        />
        {timing !== '' && <Text style={styles.text}>{timing}</Text>}
      </Scroll>
      <View style={styles.keys}>
        <Button label="Find rhymes" onPress={() => lookUp('rhymes')} />
        <Button label="Thesaurus" onPress={() => lookUp('thesaurus')} />
        <Button label="Analyze form" onPress={onForms} />
        {!isTyped ? (
          <Button label="Read again" onPress={onReadAgain} />
        ) : (
          text.trim() !== '' && (
            <Button
              label="Insert into the note"
              onPress={() => setIsInserting(true)}
            />
          )
        )}
      </View>
    </>
  );
}
