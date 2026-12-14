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
import {defaultShape, saveDefaultShape, startShape} from './src/defaults';
import {DiagramView} from './src/DiagramView';
import {insertDiagrams} from './src/insert';
import {readSelection, type Selection, type Word} from './src/lasso';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import type {Item} from './src/place';
import {readSettings, type Settings} from './src/settings';
import {chordKey, isSame, shapesOf, type Shape} from './src/shapes';

/** A chord name in the selection, and what to do with it. */
interface Card {
  word: Word;
  chord: Chord | null;
  shape: Shape | null;
  /** True if the shape was picked for this card only, so a new default does not change it. */
  picked: boolean;
  unsure: boolean;
  leftOut: boolean;
}

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {name: 'chords'; problem?: string}
  | {
      name: 'shapes';
      index: number;
      shapes: Shape[];
      selected: Shape;
      /** Whether the user ticked the box, which then stays on for other shapes. */
      ticked: boolean;
      isDefault: boolean;
    }
  | {name: 'correct'; index: number; problem?: string};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const withChord = (chord: Chord | null, settings: Settings) => ({
  chord,
  shape: chord && startShape(chord, settings),
  picked: false,
});

function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the chord names…',
  });
  const [cards, setCards] = useState<Card[]>([]);
  const [input, setInput] = useState('');
  const selection = useRef<Selection | null>(null);
  // Of the open note.
  const settings = useRef<Settings>(new Map());
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const open = useCallback(async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Reading the chord names…'});
    await afterRedraw();
    try {
      const read = await readSelection();
      let saved: Settings = new Map();
      let problem: string | undefined;
      try {
        saved = await readSettings(read.target.notePath);
      } catch (e) {
        console.warn('Reading the settings failed', e);
        problem =
          'Your default shapes for this note could not be read, so these are the usual ones.';
      }
      const next = read.words.map(word => ({
        word,
        ...withChord(word.chord, saved),
        unsure: word.unsure,
        leftOut: false,
      }));
      if (id === task.current) {
        selection.current = read;
        settings.current = saved;
        setCards(next);
        setScreen({name: 'chords', problem});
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

  const openCard = async (index: number) => {
    const {chord, shape, unsure} = cards[index];
    if (!chord || !shape || unsure) {
      openCorrect(index);
      return;
    }
    const id = ++task.current;
    setScreen({
      name: 'working',
      text: `Looking for ways to play ${chord.name}…`,
    });
    await afterRedraw();
    if (id === task.current) {
      const preferred = defaultShape(chord, settings.current);
      const shapes = shapesOf(chord);
      for (const other of [preferred, shape]) {
        // A shape that an earlier version offered.
        if (other && !shapes.some(s => isSame(s, other))) {
          shapes.push(other);
        }
      }
      setScreen({
        name: 'shapes',
        index,
        shapes,
        selected: shape,
        ticked: false,
        isDefault: !!preferred && isSame(shape, preferred),
      });
    }
  };

  const chooseShape = async (
    index: number,
    shape: Shape,
    isDefault: boolean,
  ) => {
    const id = ++task.current;
    const chord = cards[index].chord!;
    const before = defaultShape(chord, settings.current);
    const wasDefault = !!before && isSame(shape, before);
    let next = settings.current;
    let problem: string | undefined;
    if (isDefault !== wasDefault) {
      try {
        next = await saveDefaultShape(
          selection.current!.target.notePath,
          chord,
          isDefault ? shape : null,
          next,
        );
      } catch (e) {
        console.warn('Saving the default shape failed', e);
        problem = `The default for ${chord.name} could not be changed. The shape you chose is used for this diagram only.`;
      }
    }
    if (id !== task.current) {
      return;
    }
    settings.current = next;
    const preferred = defaultShape(chord, next);
    setCards(
      cards.map((card, i) => {
        if (i === index) {
          const picked = !preferred || !isSame(shape, preferred);
          return {...card, shape, picked, leftOut: false};
        }
        return card.chord &&
          !card.picked &&
          chordKey(card.chord) === chordKey(chord)
          ? {...card, shape: startShape(card.chord, next)}
          : card;
      }),
    );
    setScreen({name: 'chords', problem});
  };

  const openCorrect = (index: number) => {
    const {chord, word} = cards[index];
    setInput(chord?.name ?? word.raw?.trim() ?? '');
    setScreen({name: 'correct', index});
  };

  const correct = (index: number) => {
    const chord = parseChord(
      input.trim().charAt(0).toUpperCase() + input.trim().slice(1),
    );
    const changes = withChord(chord, settings.current);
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
      case 'shapes': {
        const {index, shapes, selected, isDefault} = screen;
        const name = cards[index].chord!.name;
        const preferred = defaultShape(cards[index].chord!, settings.current);
        return (
          <>
            <Text style={styles.text}>
              {shapes.length > 1
                ? `Tap the shape to use for ${name}. The one with the thick frame is selected.`
                : `Maestro knows only this shape for ${name}.`}
            </Text>
            <View style={styles.cards}>
              {shapes.map(shape => {
                const isSelected = isSame(shape, selected);
                return (
                  <Pressable
                    key={shape.join()}
                    accessibilityRole="button"
                    accessibilityState={{selected: isSelected}}
                    style={[styles.card, isSelected && styles.selected]}
                    onPress={() =>
                      setScreen({
                        ...screen,
                        selected: shape,
                        isDefault:
                          screen.ticked ||
                          (!!preferred && isSame(shape, preferred)),
                      })
                    }>
                    <DiagramView shape={shape} />
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{checked: isDefault}}
              style={styles.option}
              onPress={() =>
                setScreen({
                  ...screen,
                  ticked: !isDefault,
                  isDefault: !isDefault,
                })
              }>
              <View style={styles.box}>
                {isDefault && <View style={styles.tick} />}
              </View>
              <Text
                style={styles.text}>{`Default for ${name} in this note`}</Text>
            </Pressable>
            <View style={styles.buttons}>
              <Button
                label="Use this shape"
                onPress={() => chooseShape(index, selected, isDefault)}
              />
              <Button
                label="Correct the name"
                onPress={() => openCorrect(index)}
              />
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
              Check the chords. Tap one to change its shape, correct it or leave
              it out.
            </Text>
            <View style={styles.cards}>
              {cards.map((card, index) => (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  style={styles.card}
                  onPress={() => openCard(index)}>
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
  // The same size as a card, with the extra border taken from the padding.
  selected: {borderWidth: 6, padding: 8},
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 56,
    gap: 16,
  },
  box: {
    width: 32,
    height: 32,
    padding: 5,
    borderWidth: 2,
    borderColor: '#000000',
  },
  tick: {flex: 1, backgroundColor: '#000000'},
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
