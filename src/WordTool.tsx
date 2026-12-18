import React, {useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {replaceWord, writeWords} from './insert';
import {planSheet, writeChart} from './insertChart';
import {findWord, type ReadLines} from './lasso';
import {
  inPlaceOf,
  keepWords,
  replaceInLines,
  type LyricLine,
  type WrittenWord,
} from './lines';
import {ensurePermission, FILE_WRITE} from './permissions';
import {isLoaded, loadDictionary} from './rhymes';
import {drawLyrics} from './sheet';
import {Scroll} from './Scroll';
import {message} from './sdk';
import {afterRedraw, Button, close, styles} from './ui';

/** What all tools need that find words for the lyrics. */
export interface LyricsProps {
  lines: LyricLine[];
  setLines: (lines: LyricLine[]) => void;
  notePath: string;
  /** Null if the user types the lines. */
  selection: ReadLines | null;
  /** Called with true while words are written into the note. */
  onWriting: (isWriting: boolean) => void;
  /** Goes to the lyrics, with a text about what changed there. */
  onShowLyrics: (note?: string) => void;
}

/** A word of the lyrics that one of the chosen words can replace. */
export interface Replaced {
  word: WrittenWord;
  /** How often it is in the lyrics. Only this one is replaced. */
  copies: number;
  /** Whether the user tapped it in the lyrics, and wants to go back there. */
  isPicked: boolean;
}

/** A screen with words to tap, and under it those that were chosen and what to do with them. */
export function WordTool({
  lines,
  setLines,
  notePath,
  selection,
  onWriting,
  onShowLyrics,
  chosen,
  onChoose,
  replaced: possible = null,
  useLabel,
  children,
}: LyricsProps & {
  chosen: string[];
  onChoose: (words: string[]) => void;
  replaced?: Replaced | null;
  /** For the only button that uses the words, if this tool needs no other. */
  useLabel?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  // What Maestro is doing now, which hides everything else.
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{text: string; isKept: boolean} | null>(
    null,
  );
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);
  // So that a write that ends later does not close Maestro after it was opened again.
  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );
  // What was said about earlier words is over once the user chooses others.
  useEffect(() => {
    if (chosen.length > 0) {
      setNote(null);
    }
  }, [chosen]);

  // A line that the user added to the selection is not in the note.
  const isWritten =
    !selection ||
    (possible !== null && lines[possible.word.line].source !== undefined);
  const replaced = chosen.length === 1 && isWritten ? possible : null;

  /** Puts the words at the end of the lyrics that were typed. */
  const keep = async () => {
    if (!isLoaded()) {
      const id = ++task.current;
      setBusy('Opening the dictionary. The first time takes a few seconds…');
      await afterRedraw();
      loadDictionary();
      if (id !== task.current) {
        return;
      }
      setBusy(null);
    }
    setLines(keepWords(lines, chosen));
    setNote({
      text: `At the end of your lyrics now: ${chosen.join(', ')}.`,
      isKept: true,
    });
    onChoose([]);
  };

  /** Replaces a word of the lyrics that were typed, so the note does not change. */
  const replaceTyped = ({word, isPicked}: Replaced) => {
    const [next] = chosen;
    const changed = replaceInLines(lines, word, next);
    const text = `The line is now “${changed[word.line].text}”.`;
    setLines(changed);
    onChoose([]);
    if (isPicked) {
      onShowLyrics(text);
    } else {
      setNote({text, isKept: true});
    }
  };

  /** Adds the chosen words to the note, or puts the one that is chosen in place of another. */
  const write = async (old?: WrittenWord) => {
    const id = ++task.current;
    onWriting(true);
    setBusy(
      old
        ? `Replacing “${old.word}” with “${chosen[0]}”…`
        : 'Writing the words into the note…',
    );
    await afterRedraw();
    try {
      if (!selection) {
        const plan = await planSheet(
          (width, size) => drawLyrics([chosen.join(', ')], width, size),
          'this',
          notePath,
        );
        if (plan.isNew) {
          throw new Error(
            'This page has no free space for the words. Nothing was added.',
          );
        }
        await writeChart(plan);
      } else {
        const {strokes, target} = selection;
        await ensurePermission(
          FILE_WRITE,
          'Maestro needs this to write the words into your note.',
        );
        if (old) {
          const found = await findWord(
            selection.lines[lines[old.line].source!],
            old,
          );
          if (id !== task.current) {
            return;
          }
          await replaceWord(
            inPlaceOf(old, chosen[0]),
            {text: old.parts[old.position], strokes: found},
            target,
          );
        } else {
          await writeWords(chosen, strokes, target);
        }
      }
    } catch (e) {
      if (id === task.current) {
        onWriting(false);
        setBusy(null);
        setNote({text: message(e), isKept: false});
      }
      return;
    }
    if (id === task.current) {
      await close();
    }
  };

  return (
    <>
      {busy !== null && (
        <>
          <Text style={styles.text}>{busy}</Text>
        </>
      )}
      {/* It stays, so that it does not scroll back to the top if something goes wrong. */}
      <Scroll
        style={busy === null ? styles.scroll : styles.hidden}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {children}
      </Scroll>
      {busy === null && (chosen.length > 0 || note) && renderFooter()}
    </>
  );

  function renderFooter() {
    return (
      <View style={styles.footer}>
        {note && <Text style={styles.text}>{note.text}</Text>}
        {note?.isKept && (
          <View style={styles.keys}>
            <Button label="Show my lyrics" onPress={() => onShowLyrics()} />
          </View>
        )}
        {chosen.length > 0 && (
          <>
            <Text style={styles.words}>
              <Text style={styles.strong}>Chosen: </Text>
              {chosen.map((word, i) => (
                <React.Fragment key={word}>
                  {i > 0 && ', '}
                  <Text
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${word}`}
                    onPress={() => onChoose(chosen.filter(w => w !== word))}>
                    {word}
                  </Text>
                </React.Fragment>
              ))}
            </Text>
            <Text style={styles.text}>
              {'Tap a chosen word to remove it. '}
              {replaced &&
                (replaced.copies > 1
                  ? `“${replaced.word.word}” is in your ${
                      selection ? 'selection' : 'lyrics'
                    } ${replaced.copies} times. Only the last one is replaced. `
                  : '')}
              {replaced && selection
                ? 'Undo does not bring back a word that you replace.'
                : ''}
            </Text>
            <View style={styles.keys}>{renderActions()}</View>
          </>
        )}
      </View>
    );
  }

  function renderActions() {
    return (
      <>
        {replaced && (
          <Button
            label={`Replace “${replaced.word.word}”`}
            onPress={() =>
              selection ? write(replaced.word) : replaceTyped(replaced)
            }
          />
        )}
        {!selection && (
          <Button
            label={useLabel ?? 'Add to the end of my lyrics'}
            onPress={keep}
          />
        )}
        {(selection || !useLabel) && (
          <Button
            label={(selection && useLabel) || 'Add to the note'}
            onPress={() => write()}
          />
        )}
        <Button label="Clear" onPress={() => onChoose([])} />
      </>
    );
  }
}

/** Words separated by commas, to tap. */
export function WordList({
  words,
  chosen,
  onToggle,
  hasMore = false,
}: {
  words: string[];
  chosen: string[];
  onToggle: (word: string) => void;
  hasMore?: boolean;
}): React.JSX.Element {
  return (
    <Text style={styles.words}>
      {words.map((word, i) => (
        <React.Fragment key={word}>
          {i > 0 && ', '}
          <Text
            accessibilityRole="button"
            accessibilityState={{selected: chosen.includes(word)}}
            style={chosen.includes(word) && styles.picked}
            onPress={() => onToggle(word)}>
            {word}
          </Text>
        </React.Fragment>
      ))}
      {hasMore ? ', …' : ''}
    </Text>
  );
}

export const toggled = (chosen: string[], word: string) =>
  chosen.includes(word) ? chosen.filter(w => w !== word) : [...chosen, word];
