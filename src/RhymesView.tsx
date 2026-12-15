import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {writeWords} from './insert';
import {readText, type Text as Read} from './lasso';
import {CREDITS} from './notices';
import {ensurePermission, FILE_WRITE} from './permissions';
import {findRhymes, isLoaded, wordsIn, type Rhymes} from './rhymes';
import {afterRedraw, Button, close, message, styles} from './ui';

// Until the user asks for all: the words shown for each number of syllables, and the most
// syllables shown.
const SHORT_LIST = 24;
const FEW_SYLLABLES = 3;
// The words of the selection that can be tapped, from its end.
const MAX_WORDS = 12;

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {
      name: 'rhymes';
      rhymes: Rhymes;
      /** The titles of the groups that show all their words. */
      open: string[];
      seconds: number;
      problem?: string;
    }
  | {name: 'type'; problem?: string}
  | {name: 'credits'};

/** A word that was read already, and the selection that it is from. */
export interface GivenWord {
  word: string;
  selection: Pick<Read, 'strokes' | 'target'>;
}

/**
 * Rhymes for a lassoed word, or for the given one. Starts again whenever `run` or `given` changes.
 */
export function RhymesView({
  run,
  given,
  onBack,
}: {
  run: number;
  given?: GivenWord;
  /** Goes back to the screen that gave the word. */
  onBack?: () => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the words…',
  });
  // The words in the selection, in writing order.
  const [words, setWords] = useState<string[]>([]);
  const [input, setInput] = useState('');
  // The rhymes that the user tapped, to add to the note.
  const [chosen, setChosen] = useState<string[]>([]);
  const selection = useRef<GivenWord['selection'] | null>(null);
  const last = useRef<Extract<Screen, {name: 'rhymes'}> | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const show = useCallback(async (word: string, sound = 0) => {
    const id = ++task.current;
    setScreen({
      name: 'working',
      text: isLoaded()
        ? `Looking for rhymes for “${word}”…`
        : 'Opening the rhyming dictionary. The first time takes a few seconds…',
    });
    await afterRedraw();
    const start = Date.now();
    try {
      const rhymes = findRhymes(word, sound);
      const next = {
        name: 'rhymes' as const,
        rhymes,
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

  const open = useCallback(async () => {
    if (given) {
      selection.current = given.selection;
      setWords([given.word]);
      setChosen([]);
      await show(given.word);
      return;
    }
    const id = ++task.current;
    setScreen({name: 'working', text: 'Reading the words…'});
    await afterRedraw();
    let read: string[];
    try {
      const result = await readText();
      if (id === task.current) {
        selection.current = result;
      }
      read = wordsIn(result.text);
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
      return;
    }
    if (id !== task.current) {
      return;
    }
    setWords(read);
    setChosen([]);
    if (read.length === 0) {
      setInput('');
      setScreen({
        name: 'type',
        problem:
          'Maestro could not read a word in the selection. Type it here.',
      });
      return;
    }
    // Lines rhyme at their end, so the last word is the likeliest.
    await show(read[read.length - 1]);
  }, [show, given]);

  // The view may stay mounted between uses, so start again on each press.
  useEffect(() => {
    open();
  }, [open, run]);

  const toggleWord = (word: string) =>
    setChosen(
      chosen.includes(word)
        ? chosen.filter(w => w !== word)
        : [...chosen, word],
    );

  const write = async () => {
    const id = ++task.current;
    const back = last.current!;
    setScreen({name: 'working', text: 'Writing the words into the note…'});
    await afterRedraw();
    try {
      const {strokes, target} = selection.current!;
      await ensurePermission(
        FILE_WRITE,
        'Maestro needs this to write the words into your note.',
      );
      await writeWords(chosen, strokes, target);
    } catch (e) {
      if (id === task.current) {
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
    <View style={styles.container}>
      <Text style={styles.title}>Maestro</Text>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {renderScreen()}
      </ScrollView>
      {screen.name === 'rhymes' && chosen.length > 0 && selection.current && (
        <View style={styles.footer}>
          <Text style={styles.text}>
            <Text style={styles.strong}>To add: </Text>
            {chosen.join(', ')}
          </Text>
          <View style={styles.row}>
            <Button label="Add to the note" onPress={write} />
            <Button label="Clear" onPress={() => setChosen([])} />
          </View>
        </View>
      )}
    </View>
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
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button label="Try again" onPress={open} />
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
          <>
            {CREDITS.map(({title, paragraphs}) => (
              <View key={title ?? ''} style={styles.group}>
                {title && <Text style={styles.chord}>{title}</Text>}
                {paragraphs.map(text => (
                  <Text key={text.slice(0, 40)} style={styles.text}>
                    {text}
                  </Text>
                ))}
              </View>
            ))}
            <View style={styles.buttons}>
              <Button
                label="Back"
                onPress={() => last.current && setScreen(last.current)}
              />
            </View>
          </>
        );
      case 'rhymes':
        return renderRhymes(screen);
    }
  }

  function renderRhymes(current: Extract<Screen, {name: 'rhymes'}>) {
    const {rhymes, open: opened} = current;
    const {word, like, sounds, sound, groups} = rhymes;
    const choices = [...new Set(words)].slice(-MAX_WORDS);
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
                  onPress={() => show(word, i)}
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
            Common words come first. Tap words to add them to the note.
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
          {`Looking them up took ${current.seconds.toFixed(1)} s.`}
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
          {onBack && <Button label="Back to the lines" onPress={onBack} />}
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
