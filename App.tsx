import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {parseChord, type Chord} from './src/chord';
import {DiagramView} from './src/DiagramView';
import {insertDiagrams} from './src/insert';
import {readSelection, type Selection, type Word} from './src/lasso';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import type {Item} from './src/place';
import {shapeOf, type Shape} from './src/shapes';

/** A chord name in the selection, and what to do with it. */
interface Card {
  word: Word;
  chord: Chord | null;
  shape: Shape | null;
  unsure: boolean;
  leftOut: boolean;
}

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {name: 'chords'; problem?: string}
  | {name: 'correct'; index: number; problem?: string};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const withChord = (chord: Chord | null) => ({
  chord,
  shape: chord && shapeOf(chord),
});

function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the chord names…',
  });
  const [cards, setCards] = useState<Card[]>([]);
  const [input, setInput] = useState('');
  const selection = useRef<Selection | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const open = useCallback(async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Reading the chord names…'});
    await afterRedraw();
    try {
      const read = await readSelection();
      const next = read.words.map(word => ({
        word,
        ...withChord(word.chord),
        unsure: word.unsure,
        leftOut: false,
      }));
      if (id === task.current) {
        selection.current = read;
        setCards(next);
        setScreen({name: 'chords'});
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, []);

  useEffect(() => {
    // The view may stay mounted between uses, so also start again on each press.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: open,
    });
    open();
    return () => subscription.remove();
  }, [open]);

  const items = cards.flatMap(({word, chord, shape, leftOut}): Item[] =>
    chord && shape && !leftOut
      ? [{name: chord.name, shape, box: word.box}]
      : [],
  );

  const insert = async () => {
    const id = ++task.current;
    const {target} = selection.current!;
    setScreen({name: 'working', text: 'Drawing the diagrams…'});
    await afterRedraw();
    try {
      await ensurePermission(
        FILE_WRITE,
        'Maestro needs this to draw the diagrams into your note.',
      );
      await insertDiagrams(items, target);
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'chords', problem: message(e)});
      }
      return;
    }
    if (id === task.current) {
      await close();
    }
  };

  const change = (index: number, changes: Partial<Card>) => {
    setCards(
      cards.map((card, i) => (i === index ? {...card, ...changes} : card)),
    );
    setScreen({name: 'chords'});
  };

  const correct = (index: number) => {
    const chord = parseChord(
      input.trim().charAt(0).toUpperCase() + input.trim().slice(1),
    );
    const changes = withChord(chord);
    if (changes.shape) {
      change(index, {...changes, unsure: false, leftOut: false});
    } else {
      setScreen({
        name: 'correct',
        index,
        problem: chord
          ? `Maestro found no way to play ${chord.name}.`
          : 'Maestro does not know this chord. Write it like Am7, F#m, Bb, Dsus4, Cadd9 or G/B.',
      });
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
      case 'correct': {
        const {index, problem} = screen;
        const {word} = cards[index];
        return (
          <>
            <Text style={styles.text}>
              {word.raw ? `Read as “${word.raw.trim()}”. ` : ''}Which chord is
              it?
            </Text>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => correct(index)}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              cursorColor="#000000"
            />
            {problem && <Text style={styles.text}>{problem}</Text>}
            <View style={styles.buttons}>
              <Button label="Use this chord" onPress={() => correct(index)} />
              <Button
                label="Leave it out"
                onPress={() => change(index, {leftOut: true})}
              />
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
            </View>
          </>
        );
      }
      case 'chords':
        return (
          <>
            <Text style={styles.text}>
              Check the chords. Tap one to correct it or leave it out.
            </Text>
            <View style={styles.cards}>
              {cards.map((card, index) => (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  style={styles.card}
                  onPress={() => {
                    setInput(card.chord?.name ?? card.word.raw?.trim() ?? '');
                    setScreen({name: 'correct', index});
                  }}>
                  {renderCard(card)}
                </Pressable>
              ))}
            </View>
            {screen.problem && (
              <Text style={styles.text}>{screen.problem}</Text>
            )}
            <View style={styles.buttons}>
              {items.length > 0 && <Button label="Insert" onPress={insert} />}
              <Button label="Close" onPress={close} />
            </View>
            <Text style={styles.details}>
              Test details{'\n'}
              {selection.current?.details}
            </Text>
          </>
        );
    }
  }
}

function renderCard({word, chord, shape, unsure, leftOut}: Card) {
  const name = chord?.name ?? word.raw?.trim() ?? '';
  if (leftOut) {
    return (
      <>
        <Text style={styles.chord}>{name || '?'}</Text>
        <Text style={styles.text}>Left out</Text>
      </>
    );
  }
  return (
    <>
      <Text style={styles.chord}>{chord ? name : '?'}</Text>
      {shape ? (
        <DiagramView shape={shape} />
      ) : (
        <Text style={styles.text}>
          {chord
            ? 'No shape found'
            : name
            ? `Not a chord: “${name}”`
            : 'Not read'}
        </Text>
      )}
      {shape && unsure && <Text style={styles.text}>Is this right?</Text>}
    </>
  );
}

const close = () => PluginManager.closePluginView();

const afterRedraw = () =>
  new Promise<void>(resolve => setTimeout(resolve, 100));

function Button(props: {
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      style={styles.button}
      onPress={props.onPress}>
      <Text style={styles.text}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#ffffff', padding: 40, gap: 24},
  scroll: {flex: 1},
  content: {gap: 20},
  title: {fontSize: 28, fontWeight: '700', color: '#000000'},
  text: {fontSize: 20, lineHeight: 30, color: '#000000'},
  details: {fontSize: 14, lineHeight: 20, color: '#000000', marginTop: 24},
  input: {
    borderWidth: 2,
    borderColor: '#000000',
    fontSize: 20,
    paddingHorizontal: 16,
    minHeight: 56,
    color: '#000000',
  },
  cards: {flexDirection: 'row', flexWrap: 'wrap', gap: 16},
  card: {
    minWidth: 160,
    maxWidth: 240,
    padding: 12,
    gap: 8,
    borderWidth: 2,
    borderColor: '#000000',
  },
  chord: {fontSize: 24, fontWeight: '700', color: '#000000'},
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: 24, marginTop: 16},
  button: {
    minHeight: 48,
    minWidth: 120,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
});

export default App;
