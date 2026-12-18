import React, {useMemo, useRef, useState} from 'react';
import {Text, TextInput, View} from 'react-native';
import {useBack} from './back';
import {checkLyrics, type Check} from './cliches';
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
  // Shows the clichés instead of the box to type in.
  const [isChecking, setIsChecking] = useState(false);
  const check = useMemo(
    () => (isChecking ? checkLyrics(text) : null),
    [isChecking, text],
  );
  // Where the word starts that the user tapped there, in the text of that time.
  const [tapped, setTapped] = useState<{text: string; start: number} | null>(
    null,
  );
  const picked = tapped?.text === text ? wordAt(text, tapped.start) : null;
  const edit = () => {
    setIsChecking(false);
    setTapped(null);
    cursor.current = null;
  };
  useBack(isInserting ? () => setIsInserting(false) : isChecking ? edit : null);
  // Null until the user taps into the box.
  const cursor = useRef<number | null>(null);
  const lookUp = (tool: LookUp) =>
    onLookUp(
      tool,
      isChecking
        ? picked
        : cursor.current === null
        ? null
        : wordAt(text, cursor.current),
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
        {check ? (
          <>
            <Summary check={check} />
            <Text
              style={[styles.input, styles.area, styles.fill, styles.marked]}>
              {check.pieces.map(({text: part, word, mark, start}) => (
                <Text
                  key={start}
                  style={
                    mark === 'cliche'
                      ? styles.picked
                      : mark && [styles.strong, styles.underlined]
                  }
                  onPress={
                    word === null ? undefined : () => setTapped({text, start})
                  }>
                  {part}
                </Text>
              ))}
            </Text>
          </>
        ) : (
          <>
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
          </>
        )}
        {timing !== '' && <Text style={styles.text}>{timing}</Text>}
      </Scroll>
      {check && (
        <Text style={styles.text}>
          {picked
            ? `Chosen: “${picked.word}”. Look for another word with the buttons below.`
            : 'Tap a word to choose it, and then look for another one.'}
        </Text>
      )}
      <View style={styles.keys}>
        <Button label="Find rhymes" onPress={() => lookUp('rhymes')} />
        <Button label="Thesaurus" onPress={() => lookUp('thesaurus')} />
        <Button
          label={isChecking ? 'Edit lyrics' : 'Find clichés'}
          onPress={isChecking ? edit : () => setIsChecking(true)}
        />
        <Button label="Analyze form" onPress={onForms} />
        {!isTyped ? (
          <Button label="Read again" onPress={onReadAgain} />
        ) : (
          text.trim() !== '' && (
            <Button
              primary
              label="Insert into the note"
              onPress={() => setIsInserting(true)}
            />
          )
        )}
      </View>
    </>
  );
}

/** What was found, which also explains the marks. */
function Summary({check}: {check: Check}): React.JSX.Element {
  const {pieces, cliches, common, repeated} = check;
  if (!pieces.some(({word}) => word !== null)) {
    return <Text style={styles.text}>There are no lyrics to check yet.</Text>;
  }
  if (!pieces.some(({mark}) => mark !== null)) {
    return (
      <Text style={styles.text}>
        Maestro found no clichés or overused words. It only knows common English
        ones, so there may be others.
      </Text>
    );
  }
  return (
    <View style={styles.group}>
      {cliches > 0 && (
        <Text style={styles.text}>
          <Text style={styles.picked}>White on black</Text>
          {`: clichés (${cliches})`}
        </Text>
      )}
      {(common > 0 || repeated.length > 0) && (
        <Text style={styles.text}>
          <Text style={[styles.strong, styles.underlined]}>Underlined</Text>
          {`: ${[
            ...(common > 0 ? [`common in songs (${common})`] : []),
            ...(repeated.length > 0
              ? [
                  `often in your lyrics (${repeated
                    .map(({word, lines}) => `“${word}” in ${lines} lines`)
                    .join(', ')})`,
                ]
              : []),
          ].join(', or ')}`}
        </Text>
      )}
    </View>
  );
}
