import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import type {WrittenWord} from './lines';
import {
  findSynonyms,
  isThesaurusLoaded,
  type Sense,
  type Synonyms,
} from './thesaurus';
import {afterRedraw, Button, close, Credits, message, styles} from './ui';
import {findReplaced, WordPicker, type Asked} from './WordPicker';
import {toggled, WordList, WordTool, type LyricsProps} from './WordTool';

// The words of a group that are shown until the user asks for all.
const SHORT_LIST = 30;

type Screen =
  | {name: 'working'; text: string}
  // Without synonyms, until there is a word to look up.
  | {name: 'words'; found: Synonyms | null; problem?: string}
  | {name: 'credits'};

/** Words with a similar meaning. */
export function ThesaurusView({
  asked,
  ...lyrics
}: LyricsProps & {
  /** A word to look up. A new object looks it up again. */
  asked: Asked | null;
}): React.JSX.Element {
  const {lines, selection} = lyrics;
  const [screen, setScreen] = useState<Screen>({name: 'words', found: null});
  const [chosen, setChosen] = useState<string[]>([]);
  const [isLong, setIsLong] = useState(false);
  // The word that the user tapped in the lyrics, to replace it.
  const [picked, setPicked] = useState<WrittenWord | null>(null);
  const last = useRef<Synonyms | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const show = useCallback(async (word: string) => {
    const id = ++task.current;
    if (!isThesaurusLoaded()) {
      setScreen({
        name: 'working',
        text: 'Opening the thesaurus. The first time takes a few seconds…',
      });
      await afterRedraw();
    }
    if (id !== task.current) {
      return;
    }
    try {
      last.current = findSynonyms(word);
      setIsLong(false);
      setScreen({name: 'words', found: last.current});
    } catch (e) {
      setScreen({name: 'words', found: last.current, problem: message(e)});
    }
  }, []);

  useEffect(() => {
    if (asked) {
      setPicked(asked.replace);
      setChosen([]);
      show(asked.word);
    }
  }, [asked, show]);

  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  const word = last.current?.word;
  return (
    <WordTool
      {...lyrics}
      chosen={screen.name === 'words' ? chosen : []}
      onChoose={setChosen}
      replaced={word === undefined ? null : findReplaced(lines, word, picked)}>
      {renderScreen()}
    </WordTool>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'working':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'credits':
        return (
          <Credits
            onBack={() => setScreen({name: 'words', found: last.current})}
          />
        );
      case 'words':
        return (
          <>
            <WordPicker
              lines={lines}
              isTyped={!selection}
              selected={screen.found?.word ?? null}
              action="Look it up"
              onPick={(next, isTyped) => {
                // A typed word helps to find more for the word of the lyrics.
                if (!isTyped) {
                  setPicked(null);
                }
                show(next);
              }}
            />
            {screen.problem && (
              <Text style={styles.text}>{screen.problem}</Text>
            )}
            {screen.found && renderWords(screen.found)}
            <View style={styles.buttons}>
              <Button
                label="Credits"
                onPress={() => setScreen({name: 'credits'})}
              />
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
    }
  }

  function renderWords({word: asWritten, found, senses}: Synonyms) {
    const others = found.filter(form => form !== asWritten);
    const hasMore = senses.some(({groups}) =>
      groups.some(({words}) => words.length > SHORT_LIST),
    );
    return (
      <>
        <Text style={styles.chord}>{`Other words for “${asWritten}”`}</Text>
        {senses.length === 0 && (
          <Text style={styles.text}>
            {`Maestro found no other words for “${asWritten}”. Try a word with a similar meaning, or a simpler form of it.`}
          </Text>
        )}
        {senses.length > 0 && others.length > 0 && (
          <Text style={styles.text}>
            {`These are ${
              found.includes(asWritten) ? 'also ' : ''
            }for “${others.join(
              '” and “',
            )}”, so the ending may not fit your line.`}
          </Text>
        )}
        {senses.map((sense, i) => (
          <View key={i} style={styles.group}>
            {renderSense(sense)}
          </View>
        ))}
        {hasMore && (
          <View style={styles.row}>
            <Button
              label={isLong ? 'Show fewer words' : 'Show longer lists'}
              onPress={() => setIsLong(!isLong)}
            />
          </View>
        )}
      </>
    );
  }

  function renderSense({kind, meaning, groups}: Sense) {
    return (
      <>
        <Text style={styles.text}>
          <Text style={styles.strong}>{kind}</Text>
          {meaning && `: ${meaning}`}
        </Text>
        {groups.map(({title, words}) => (
          <View key={title} style={styles.labelled}>
            <Text style={[styles.text, styles.label]}>{title}</Text>
            <View style={styles.lineText}>
              <WordList
                words={isLong ? words : words.slice(0, SHORT_LIST)}
                chosen={chosen}
                onToggle={item => setChosen(toggled(chosen, item))}
                hasMore={!isLong && words.length > SHORT_LIST}
              />
            </View>
          </View>
        ))}
      </>
    );
  }
}
