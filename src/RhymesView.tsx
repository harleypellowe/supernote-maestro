import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {replaceWord, writeWords} from './insert';
import {findWord, type ReadLines} from './lasso';
import {
  wordsByLine,
  writtenWords,
  type LyricLine,
  type WrittenWord,
} from './lines';
import {ensurePermission, FILE_WRITE} from './permissions';
import {findRhymes, wordsIn, type Rhymes} from './rhymes';
import {afterRedraw, Button, close, Credits, message, styles} from './ui';

// Until the user asks for all: the words shown for each number of syllables, and the most
// syllables shown.
const SHORT_LIST = 24;
const FEW_SYLLABLES = 3;
// The words of the selection that can be tapped, from its end. The last word of each line is
// always one of them.
const MAX_WORDS = 12;

/** A word to look up, for a rhyme to end this line with. */
export interface Asked {
  word: string;
  line: number;
}

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {
      name: 'rhymes';
      rhymes: Rhymes;
      /** The line that should rhyme with this word, if Syllables asked for it. */
      line?: number;
      /** The titles of the groups that show all their words. */
      open: string[];
      seconds: number;
      problem?: string;
    }
  | {name: 'type'; problem?: string}
  | {name: 'credits'};

/** The tab with rhymes. It starts with the word that was asked for, or else the last one. */
export function RhymesView({
  lines: allLines,
  selection,
  asked,
  home,
  timing,
  onWriting,
}: {
  lines: LyricLine[];
  selection: ReadLines;
  /** A word to look up. A new object looks it up again. */
  asked: Asked | null;
  /** Goes back to the main screen when this goes up. */
  home: number;
  /** How long reading took. */
  timing: string;
  /** Called with true while words are written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'working', text: ''});
  const [input, setInput] = useState('');
  // The rhymes that the user tapped, to add to the note.
  const [chosen, setChosen] = useState<string[]>([]);
  const last = useRef<Extract<Screen, {name: 'rhymes'}> | null>(null);
  const lastTry = useRef<[string, number, number?]>(['', 0]);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const show = useCallback(async (word: string, sound = 0, line?: number) => {
    const id = ++task.current;
    lastTry.current = [word, sound, line];
    setScreen({
      name: 'working',
      text: `Looking for rhymes for “${word}”…`,
    });
    await afterRedraw();
    const start = Date.now();
    try {
      const rhymes = findRhymes(word, sound);
      const next = {
        name: 'rhymes' as const,
        rhymes,
        line,
        open: [],
        seconds: (Date.now() - start) / 1000,
      };
      if (id === task.current) {
        last.current = next;
        setScreen(next);
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, []);

  const lines = wordsByLine(allLines);
  const words = lines.flat().map(word => wordsIn(word)[0]);
  // Lines rhyme at their end, so the last word is the likeliest.
  const likeliest = useRef(words[words.length - 1]);
  useEffect(() => {
    const word = asked?.word ?? likeliest.current;
    if (word) {
      show(wordsIn(word)[0] ?? word, 0, asked?.line);
    } else {
      setScreen({
        name: 'type',
        problem:
          'Maestro could not read a word in the selection. Type it here.',
      });
    }
  }, [asked, show]);

  // So that a write that ends later does not close Maestro after it was opened again.
  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  useEffect(() => {
    if (home > 0) {
      setScreen(now => (now.name === 'working' ? now : last.current ?? now));
    }
  }, [home]);

  const toggleWord = (word: string) =>
    setChosen(
      chosen.includes(word)
        ? chosen.filter(w => w !== word)
        : [...chosen, word],
    );

  /** Adds the chosen words to the note, or puts the one that is chosen in place of another. */
  const write = async (replaced?: WrittenWord) => {
    const id = ++task.current;
    const back = last.current!;
    onWriting(true);
    setScreen({
      name: 'working',
      text: replaced
        ? `Replacing “${replaced.word}” with “${chosen[0]}”…`
        : 'Writing the words into the note…',
    });
    await afterRedraw();
    try {
      const {strokes, target} = selection;
      await ensurePermission(
        FILE_WRITE,
        'Maestro needs this to write the words into your note.',
      );
      if (replaced) {
        const {before, after, parts, position} = replaced;
        const old = await findWord(selection.lines[replaced.line], replaced);
        if (id !== task.current) {
          return;
        }
        await replaceWord(
          before + chosen[0] + after,
          {text: parts[position], strokes: old},
          target,
        );
      } else {
        await writeWords(chosen, strokes, target);
      }
    } catch (e) {
      if (id === task.current) {
        onWriting(false);
        setScreen({...back, problem: message(e)});
      }
      return;
    }
    if (id === task.current) {
      await close();
    }
  };

  const typed = () => {
    const [word] = wordsIn(input);
    if (word) {
      show(word);
    } else {
      setScreen({name: 'type', problem: 'Type a word, with letters only.'});
    }
  };

  return (
    <>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {renderScreen()}
      </ScrollView>
      {screen.name === 'rhymes' && chosen.length > 0 && renderChosen(screen)}
    </>
  );

  /** The word that a rhyme would replace, or null if it is not in the selection. */
  function findReplaced({rhymes, line}: Extract<Screen, {name: 'rhymes'}>) {
    if (line !== undefined) {
      // The word on the screen is in another line, which this one should rhyme with.
      const word = writtenWords(allLines, line).pop();
      return word ? {word, copies: 1} : null;
    }
    const all = allLines.flatMap((item, i) =>
      item.leftOut ? [] : writtenWords(allLines, i),
    );
    // A single word can be replaced even if it was misread and then typed.
    const same =
      all.length === 1
        ? all
        : all.filter(({word}) => wordsIn(word)[0] === rhymes.word);
    return same.length > 0
      ? {word: same[same.length - 1], copies: same.length}
      : null;
  }

  function renderChosen(current: Extract<Screen, {name: 'rhymes'}>) {
    const replaced = chosen.length === 1 ? findReplaced(current) : null;
    return (
      <View style={styles.footer}>
        <Text style={styles.text}>
          <Text style={styles.strong}>Chosen: </Text>
          {chosen.join(', ')}
        </Text>
        {replaced && (
          <Text style={styles.text}>
            {replaced.copies > 1 &&
              `“${replaced.word.word}” is in the selection ${replaced.copies} times. Only the last one is replaced. `}
            Undo does not bring back a word that you replace.
          </Text>
        )}
        <View style={styles.keys}>
          {replaced && (
            <Button
              label={`Replace “${replaced.word.word}”`}
              onPress={() => write(replaced.word)}
            />
          )}
          <Button label="Add to the note" onPress={() => write()} />
          <Button label="Clear" onPress={() => setChosen([])} />
        </View>
      </View>
    );
  }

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
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button
                label="Try again"
                onPress={() => show(...lastTry.current)}
              />
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'type':
        return (
          <>
            {screen.problem && (
              <Text style={styles.text}>{screen.problem}</Text>
            )}
            <Text style={styles.text}>Which word should rhyme?</Text>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={typed}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
            />
            <View style={styles.buttons}>
              <Button label="Find rhymes" onPress={typed} />
              {last.current ? (
                <Button label="Back" onPress={() => setScreen(last.current!)} />
              ) : (
                <Button label="Close" onPress={close} />
              )}
            </View>
          </>
        );
      case 'credits':
        return (
          <Credits onBack={() => last.current && setScreen(last.current)} />
        );
      case 'rhymes':
        return renderRhymes(screen);
    }
  }

  function renderRhymes(current: Extract<Screen, {name: 'rhymes'}>) {
    const {rhymes, open: opened} = current;
    const {word, like, sounds, sound, groups} = rhymes;
    const ends = new Set(lines.map(line => wordsIn(line[line.length - 1])[0]));
    const unique = [...new Set(words)];
    const choices = unique.filter(
      (item, i) => i >= unique.length - MAX_WORDS || ends.has(item),
    );
    const toggle = (title: string) => {
      const next = {
        ...current,
        open: opened.includes(title)
          ? opened.filter(t => t !== title)
          : [...opened, title],
      };
      last.current = next;
      setScreen(next);
    };
    return (
      <>
        <Text style={styles.chord}>{`Rhymes for “${word}”`}</Text>
        {current.problem && <Text style={styles.text}>{current.problem}</Text>}
        {like && (
          <Text style={styles.text}>
            {`Maestro does not know how “${word}” is said. These rhyme with “${like}”, which ends the same way.`}
          </Text>
        )}
        {choices.length > 1 && (
          <View style={styles.keys}>
            {choices.map(choice => (
              <Choice
                key={choice}
                label={choice}
                selected={choice === word}
                onPress={() => show(choice)}
              />
            ))}
          </View>
        )}
        {sounds.length > 0 && (
          <View style={styles.group}>
            <Text style={styles.text}>{`How do you say “${word}”?`}</Text>
            <View style={styles.keys}>
              {sounds.map((example, i) => (
                <Choice
                  key={example}
                  label={example}
                  selected={i === sound}
                  onPress={() => show(word, i, current.line)}
                />
              ))}
            </View>
          </View>
        )}
        {groups.length === 0 && (
          <Text style={styles.text}>
            {`Maestro found no rhymes for “${word}”. Check that it was read right, or type another word.`}
          </Text>
        )}
        {groups.length > 0 && (
          <Text style={styles.text}>
            Common words come first. Tap one to replace your word with it, or
            several to add them to the note.
          </Text>
        )}
        {groups.map(group => {
          const isOpen = opened.includes(group.title);
          const lists = isOpen
            ? group.lists
            : group.lists.filter(list => list.syllables <= FEW_SYLLABLES);
          const hidden = group.lists.length - lists.length;
          const isLong =
            hidden > 0 ||
            group.lists.some(list => list.words.length > SHORT_LIST);
          return (
            <View key={group.title} style={styles.group}>
              <Text style={styles.chord}>{group.title}</Text>
              {lists.map(({syllables, words: found}) => {
                const shown = isOpen ? found : found.slice(0, SHORT_LIST);
                return (
                  <Text key={syllables} style={styles.words}>
                    <Text style={styles.strong}>
                      {syllables === 1
                        ? '1 syllable: '
                        : `${syllables} syllables: `}
                    </Text>
                    {shown.map((item, i) => (
                      <React.Fragment key={item}>
                        {i > 0 && ', '}
                        <Text
                          accessibilityRole="button"
                          accessibilityState={{
                            selected: chosen.includes(item),
                          }}
                          style={chosen.includes(item) && styles.picked}
                          onPress={() => toggleWord(item)}>
                          {item}
                        </Text>
                      </React.Fragment>
                    ))}
                    {shown.length < found.length ? ', …' : ''}
                  </Text>
                );
              })}
              {hidden > 0 && (
                <Text style={styles.text}>
                  {`More with ${FEW_SYLLABLES + 1} syllables or more.`}
                </Text>
              )}
              {isLong && (
                <View style={styles.row}>
                  <Button
                    label={isOpen ? 'Show fewer' : 'Show all'}
                    name={`${
                      isOpen ? 'Show fewer' : 'Show all'
                    } ${group.title.toLowerCase()}`}
                    onPress={() => toggle(group.title)}
                  />
                </View>
              )}
            </View>
          );
        })}
        <Text style={styles.text}>
          {`${timing} Looking up the rhymes took ${current.seconds.toFixed(
            1,
          )} s.`}
        </Text>
        <View style={styles.buttons}>
          <Button
            label="Type a word"
            onPress={() => {
              setInput('');
              setScreen({name: 'type'});
            }}
          />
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

function Choice(props: {
  label: string;
  selected: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected: props.selected}}
      style={[styles.button, props.selected && styles.chosen]}
      onPress={props.onPress}>
      <Text style={styles.text}>{props.label}</Text>
    </Pressable>
  );
}
