import React, {useState} from 'react';
import {Text, TextInput, View} from 'react-native';
import {
  hasKeptWords,
  isStillThere,
  keptWords,
  wordsByLine,
  writtenWords,
  type LyricLine,
  type WrittenWord,
} from './lines';
import {wordsIn} from './rhymes';
import {Button, Choice, styles} from './ui';
import type {Replaced} from './WordTool';

// More words than this would push the results off the screen. Then only the last ones can be
// tapped at first, and the last word of each line.
const MAX_WORDS = 40;

/** A word of the lyrics to look up. */
export interface Asked {
  word: string;
  /** The word that a new one can replace. It is another one if the new one should rhyme with it. */
  replace: WrittenWord | null;
}

/** The different words of the lyrics, as the dictionaries have them. */
export function lyricWords(lines: LyricLine[]): string[] {
  const words = wordsByLine(lines).flat();
  return [
    ...new Set(
      [...keptWords(lines), ...words].flatMap(word => wordsIn(word)[0] ?? []),
    ),
  ];
}

/** The word to start with: lines rhyme at their end, so the last one is the likeliest. */
export function likeliestWord(lines: LyricLine[]): string | undefined {
  const last = wordsByLine(lines).pop()?.pop();
  return last === undefined ? undefined : wordsIn(last)[0];
}

/** The word that a chosen one would replace, or null if it is not in the lyrics. */
export function findReplaced(
  lines: LyricLine[],
  /** The word that was looked up. */
  word: string,
  picked: WrittenWord | null,
): Replaced | null {
  if (picked && isStillThere(lines, picked)) {
    return {word: picked, copies: 1, isPicked: true};
  }
  const all = lines.flatMap((item, i) =>
    item.leftOut ? [] : writtenWords(lines, i),
  );
  // A single word can be replaced even if it was misread and then typed.
  const same =
    all.length === 1
      ? all
      : all.filter(written => wordsIn(written.word)[0] === word);
  return same.length > 0
    ? {word: same[same.length - 1], copies: same.length, isPicked: false}
    : null;
}

/** A box for any word, and buttons for those of the lyrics. */
export function WordPicker({
  lines,
  isTyped,
  selected,
  action,
  onPick,
}: {
  lines: LyricLine[];
  isTyped: boolean;
  /** The word that is open now, if any. */
  selected: string | null;
  /** The label of the button for the box. */
  action: string;
  /** Says whether the word was typed, so that it may not be in the lyrics. */
  onPick: (word: string, isTyped: boolean) => void;
}): React.JSX.Element {
  const [input, setInput] = useState('');
  const [problem, setProblem] = useState(false);
  const [hasAllWords, setHasAllWords] = useState(false);
  const words = lyricWords(lines);
  const ends = new Set(
    wordsByLine(lines).map(line => wordsIn(line[line.length - 1])[0]),
  );
  const short = words.filter(
    (item, i) => i >= words.length - MAX_WORDS || ends.has(item),
  );
  const hidden = words.length - short.length;

  const enter = () => {
    const [word] = wordsIn(input);
    setProblem(!word);
    if (word) {
      setInput('');
      onPick(word, true);
    }
  };

  return (
    <>
      <View style={styles.keys}>
        <TextInput
          style={[styles.input, styles.lineText]}
          accessibilityLabel="Any word"
          placeholder="Type any word"
          placeholderTextColor="#000000"
          value={input}
          onChangeText={setInput}
          onSubmitEditing={enter}
          autoCapitalize="none"
          autoCorrect={false}
          cursorColor="#000000"
        />
        <Button primary label={action} onPress={enter} />
      </View>
      {problem && (
        <Text style={styles.text}>Type a word, with letters only.</Text>
      )}
      {words.length > 0 && (
        <Text accessibilityRole="header" style={styles.chord}>
          Words from your lyrics
        </Text>
      )}
      {wordNotes().map(note => (
        <Text key={note} style={styles.text}>
          {note}
        </Text>
      ))}
      {words.length > 0 && (
        <View style={styles.keys}>
          {(hasAllWords ? words : short).map(word => (
            <Choice
              key={word}
              label={word}
              selected={word === selected}
              onPress={() => onPick(word, false)}
            />
          ))}
          {hidden > 0 && (
            <Button
              label={hasAllWords ? 'Show fewer words' : 'Show all words'}
              onPress={() => setHasAllWords(!hasAllWords)}
            />
          )}
        </View>
      )}
    </>
  );

  /** Says which words are not there to tap, and why. */
  function wordNotes(): string[] {
    const whole = isTyped ? 'your lyrics' : 'your selection';
    if (words.length === 0) {
      return [
        isTyped
          ? 'Once you have typed lyrics, their words are here as buttons.'
          : 'Maestro could not read a word in the selection. Type it here.',
      ];
    }
    const notes: string[] = [];
    if (hidden > 0) {
      notes.push(
        hasAllWords
          ? `These are all the words of ${whole}, each shown once.`
          : `To save space, these are only the last ${MAX_WORDS} different words of ${whole}, and the last word ` +
              `of each line. ${hidden} more ${
                hidden === 1 ? 'is' : 'are'
              } not shown.`,
      );
    }
    if (
      lines.some(
        ({leftOut, text}) => leftOut && text !== '' && !hasKeptWords(text),
      )
    ) {
      notes.push(
        'Lines that are left out in Forms, such as chord names, are not included.',
      );
    }
    if (lines.length > 1 && lines.some(line => line.text === null)) {
      notes.push(
        'Maestro could not read every line. You can type the missing ones in My lyrics.',
      );
    }
    return notes;
  }
}
