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
import {capoOption, suggestCapos, type CapoOption} from './src/capo';
import {parseChord, type Chord} from './src/chord';
import {
  capoOf,
  chosenKey,
  defaultShape,
  MAX_CAPO,
  playedChords,
  saveCapo,
  saveDefaultShape,
  saveKey,
  saveTuning,
  shapeChoices,
  startShape,
  tuningOf,
  withCapo,
  withKey,
  withTuning,
} from './src/defaults';
import {DiagramView} from './src/DiagramView';
import {nextChords, substitutes, type Idea, type IdeaGroup} from './src/ideas';
import {writeChords, type NewChord} from './src/insert';
import {
  guessKeys,
  isRoughGuess,
  isSameKey,
  keyName,
  moveKey,
  numeral,
  tonicName,
  type Key,
} from './src/key';
import {readSelection, type Selection, type Word} from './src/lasso';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import {readSettings, type Settings} from './src/settings';
import {chordKey, isSame, type Shape} from './src/shapes';
import {transposeChords} from './src/transpose';
import {
  isSameTuning,
  isValidTuning,
  noteName,
  PRESETS,
  tuningName,
  type Tuning,
} from './src/tuning';

/** A chord name in the selection, and what to do with it. */
interface Card {
  word: Word;
  /** As it is in the note, so before transposing. */
  chord: Chord | null;
  /** For the transposed chord. */
  shape: Shape | null;
  /** True if the shape was picked for this card only, so a new default does not change it. */
  picked: boolean;
  unsure: boolean;
  leftOut: boolean;
}

/** Ideas for the chord after the last one, or for another one in place of a card. */
interface IdeasScreen {
  name: 'ideas';
  kind: 'next' | 'instead';
  /** The card of the last chord, or of the one to replace. */
  index: number;
  groups: IdeaGroup[];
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
  | {name: 'tuning'; selected: Tuning}
  | {name: 'transpose'; selected: number}
  | {name: 'key'; selected: Key}
  | {name: 'capo'; suggestions: CapoOption[]; selected: CapoOption}
  | IdeasScreen
  | {
      name: 'idea';
      idea: Idea;
      shape: Shape | null;
      from: IdeasScreen;
      problem?: string;
    }
  | {name: 'correct'; index: number; problem?: string};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const withChord = (chord: Chord | null, steps: number, settings: Settings) => {
  const [transposed] = transposeChords([chord], steps);
  return {
    chord,
    shape: transposed && startShape(transposed, settings),
    picked: false,
  };
};

function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the chord names…',
  });
  const [cards, setCards] = useState<Card[]>([]);
  const [semitones, setSemitones] = useState(0);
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
          'The tuning, capo, key and default shapes for this note could not be read, so these are the usual shapes for standard tuning without a capo.';
      }
      const next = read.words.map(word => ({
        word,
        ...withChord(word.chord, 0, saved),
        unsure: word.unsure,
        leftOut: false,
      }));
      if (id === task.current) {
        selection.current = read;
        settings.current = saved;
        setCards(next);
        setSemitones(0);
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

  // The chord of each card, as it will be in the note.
  const chords = transposeChords(
    cards.map(card => card.chord),
    semitones,
  );
  const newChords = cards.flatMap(
    ({word, shape, leftOut}, index): NewChord[] => {
      const chord = chords[index];
      const old = semitones === 0 ? null : word.strokes;
      return chord && !leftOut
        ? [{name: chord.name, box: word.box, shape, old}]
        : [];
    },
  );
  const hasDiagrams = newChords.some(chord => chord.shape);
  const capo = capoOf(settings.current);
  // The chords to play behind the capo, so that the others sound.
  const played = playedChords(chords, settings.current);
  // The key is the one after transposing, too.
  const song = chords.flatMap((chord, i) =>
    chord && !cards[i].leftOut ? chord : [],
  );
  const lastIndex = cards.reduce(
    (last, card, i) => (card.chord && !card.leftOut ? i : last),
    -1,
  );
  const guesses = guessKeys(song);
  const written = chosenKey(settings.current);
  const chosen = written && moveKey(written, semitones);

  const write = async (
    list: NewChord[],
    text: string,
    back: Extract<Screen, {problem?: string}> = {name: 'chords'},
  ) => {
    const id = ++task.current;
    const {target} = selection.current!;
    setScreen({name: 'working', text});
    await afterRedraw();
    try {
      await ensurePermission(
        FILE_WRITE,
        'Maestro needs this to write the chords into your note.',
      );
      await writeChords(list, target);
    } catch (e) {
      if (id === task.current) {
        setScreen({...back, problem: message(e)});
      }
      return;
    }
    if (semitones !== 0 && chosen) {
      try {
        await saveKey(target.notePath, chosen);
      } catch (e) {
        // The chords are in the note, so this is no reason to try again.
        console.warn('Saving the transposed key failed', e);
      }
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
    const {shape, unsure} = cards[index];
    const chord = chords[index];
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
      const shapes = shapeChoices(chord, settings.current);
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
    const chord = chords[index]!;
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
        problem = `The default for ${
          played[index]!.name
        } could not be changed. The shape you chose is used for this diagram only.`;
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
        const other = chords[i];
        return other && !card.picked && chordKey(other) === chordKey(chord)
          ? {...card, shape: startShape(other, next)}
          : card;
      }),
    );
    setScreen({name: 'chords', problem});
  };

  const chooseTuning = async (tuning: Tuning) => {
    if (isSameTuning(tuning, tuningOf(settings.current))) {
      setScreen({name: 'chords'});
      return;
    }
    await changeGuitar(
      'tuning',
      () => saveTuning(selection.current!.target.notePath, tuning),
      withTuning(settings.current, tuning),
    );
  };

  const openCapo = async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Looking for easier shapes…'});
    await afterRedraw();
    if (id === task.current) {
      const suggestions = suggestCapos(song, settings.current);
      setScreen({
        name: 'capo',
        suggestions,
        // Without a choice so far, start with the best one.
        selected:
          (capo === 0 && suggestions[0]) ||
          capoOption(song, capo, settings.current),
      });
    }
  };

  const chooseCapo = async (fret: number) => {
    if (fret === capo) {
      setScreen({name: 'chords'});
      return;
    }
    await changeGuitar(
      'capo',
      () => saveCapo(selection.current!.target.notePath, fret),
      withCapo(settings.current, fret),
    );
  };

  /** Changes something that all shapes depend on. */
  const changeGuitar = async (
    what: 'tuning' | 'capo',
    save: () => Promise<void>,
    next: Settings,
  ) => {
    const id = ++task.current;
    setScreen({name: 'working', text: `Changing the ${what}…`});
    await afterRedraw();
    let problem: string | undefined;
    try {
      await save();
    } catch (e) {
      console.warn(`Saving the ${what} failed`, e);
      problem = `The ${what} could not be saved for this note. It is used for these diagrams only.`;
    }
    if (id !== task.current) {
      return;
    }
    settings.current = next;
    // Shapes that were picked before would be wrong now.
    setCards(
      cards.map(card => ({...card, ...withChord(card.chord, semitones, next)})),
    );
    setScreen({name: 'chords', problem});
  };

  const transpose = async (selected: number) => {
    if (selected === semitones) {
      setScreen({name: 'chords'});
      return;
    }
    const id = ++task.current;
    setScreen({name: 'working', text: 'Transposing the chords…'});
    await afterRedraw();
    if (id !== task.current) {
      return;
    }
    // Shapes that were picked belong to the chords from before.
    setCards(
      cards.map(card => ({
        ...card,
        ...withChord(card.chord, selected, settings.current),
      })),
    );
    setSemitones(selected);
    setScreen({name: 'chords'});
  };

  /** Null goes back to the key that Maestro finds. */
  const chooseKey = async (selected: Key | null) => {
    const id = ++task.current;
    const key = selected && moveKey(selected, -semitones);
    let problem: string | undefined;
    try {
      await saveKey(selection.current!.target.notePath, key);
    } catch (e) {
      console.warn('Saving the key failed', e);
      problem =
        'The key could not be saved for this note. It is used only until you close Maestro.';
    }
    if (id === task.current) {
      settings.current = withKey(settings.current, key);
      setScreen({name: 'chords', problem});
    }
  };

  const openIdeas = (kind: IdeasScreen['kind'], index: number) => {
    const chord = chords[index]!;
    const key = chosen ?? guesses[0] ?? guessKeys([chord])[0];
    const find = kind === 'next' ? nextChords : substitutes;
    setScreen({name: 'ideas', kind, index, groups: find(chord, key, song)});
  };

  const writeIdea = (
    screenOfIdea: Extract<Screen, {name: 'idea'}>,
    withDiagram: boolean,
  ) => {
    const {idea, shape, from} = screenOfIdea;
    const {box, strokes} = cards[from.index].word;
    const isNext = from.kind === 'next';
    const lineStart = Math.min(...cards.map(card => card.word.box.left));
    write(
      [
        {
          name: idea.chord.name,
          box,
          shape: withDiagram ? shape : null,
          old: isNext ? null : strokes,
          ...(isNext && {after: {strokes, lineStart}}),
        },
      ],
      `Writing ${idea.chord.name}…`,
      screenOfIdea,
    );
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
    const changes = withChord(chord, semitones, settings.current);
    if (changes.shape) {
      change(index, {...changes, unsure: false, leftOut: false});
    } else {
      setScreen({
        name: 'correct',
        index,
        problem: chord
          ? `Maestro found no way to play ${
              transposeChords([chord], semitones)[0]!.name
            } in this tuning.`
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
        const chord = chords[index]!;
        const {name} = played[index]!;
        const preferred = defaultShape(chord, settings.current);
        return (
          <>
            <Text style={styles.text}>
              {capo > 0
                ? `With the capo on fret ${capo}, play ${name} for ${chord.name}. `
                : ''}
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
              {semitones === 0 && (
                <Button
                  label="Other chords instead"
                  onPress={() => openIdeas('instead', index)}
                />
              )}
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
            </View>
          </>
        );
      }
      case 'tuning': {
        const {selected} = screen;
        const select = (tuning: Tuning) =>
          setScreen({name: 'tuning', selected: tuning});
        const tune = (string: number, by: number) => {
          const tuning = selected.map((note, s) =>
            s === string ? note + by : note,
          );
          if (isValidTuning(tuning)) {
            select(tuning);
          }
        };
        return (
          <>
            <Text style={styles.text}>
              How is the guitar tuned in this note? Tap a tuning, or change
              single strings below.
            </Text>
            <View style={styles.cards}>
              {PRESETS.map(({name, tuning}) => {
                const isSelected = isSameTuning(tuning, selected);
                return (
                  <Pressable
                    key={name}
                    accessibilityRole="button"
                    accessibilityState={{selected: isSelected}}
                    style={[styles.card, isSelected && styles.selected]}
                    onPress={() => select(tuning)}>
                    <Text style={styles.text}>{name}</Text>
                    <Text style={styles.text}>
                      {tuning.map(noteName).join(' ')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.cards}>
              {selected.map((note, string) => (
                <View key={string} style={styles.string}>
                  <Button
                    label="+"
                    narrow
                    name={`String ${6 - string} up`}
                    onPress={() => tune(string, 1)}
                  />
                  <Text style={styles.chord}>{noteName(note)}</Text>
                  <Button
                    label="−"
                    narrow
                    name={`String ${6 - string} down`}
                    onPress={() => tune(string, -1)}
                  />
                </View>
              ))}
            </View>
            <Text style={styles.text}>
              The lowest string is on the left. Maestro takes chord names as the
              notes that sound. If you tune all strings down, but still write G
              for the usual G shape, keep the standard tuning.
            </Text>
            <View style={styles.buttons}>
              <Button
                label="Use this tuning"
                onPress={() => chooseTuning(selected)}
              />
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
            </View>
          </>
        );
      }
      case 'transpose': {
        const {selected} = screen;
        const move = (by: number) =>
          // After a whole octave, the chords are the same again.
          setScreen({name: 'transpose', selected: (selected + by) % 12 || 0});
        const before = cards.map(card => card.chord);
        const moved = transposeChords(before, selected);
        const changes = new Set(
          before.flatMap((chord, i) =>
            chord ? arrow(chord.name, moved[i]!.name) : [],
          ),
        );
        return (
          <>
            <Text style={styles.text}>
              How far should the chords go up or down? A semitone is one fret.
            </Text>
            <View style={styles.row}>
              <Button
                label="−"
                narrow
                name="One semitone down"
                onPress={() => move(-1)}
              />
              <Text style={[styles.chord, styles.distance]}>
                {distance(selected)}
              </Text>
              <Button
                label="+"
                narrow
                name="One semitone up"
                onPress={() => move(1)}
              />
            </View>
            <View style={styles.cards}>
              {[...changes].map(text => (
                <View key={text} style={styles.card}>
                  <Text style={styles.chord}>{text}</Text>
                </View>
              ))}
            </View>
            <View style={styles.buttons}>
              <Button
                label="Use these chords"
                onPress={() => transpose(selected)}
              />
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
            </View>
          </>
        );
      }
      case 'key': {
        const {selected} = screen;
        const names = guesses.map(key => keyName(key, song));
        const others = names.slice(1).join(' or ');
        const roles = new Map(
          song.map(chord => [chord.name, numeral(chord, selected)]),
        );
        const renderKey = (key: Key, label: string, narrow = false) => {
          const isSelected = isSameKey(key, selected);
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={keyName(key, song)}
              accessibilityState={{selected: isSelected}}
              style={[
                styles.card,
                narrow && styles.narrow,
                isSelected && styles.selected,
              ]}
              onPress={() => setScreen({name: 'key', selected: key})}>
              <Text style={styles.chord}>{label}</Text>
            </Pressable>
          );
        };
        return (
          <>
            <Text style={styles.text}>
              {chosen ? `You chose ${keyName(chosen, song)}. ` : ''}
              {`The chords suggest ${names[0]}${
                others && `, but it could also be ${others}`
              }.`}
              {isRoughGuess(song)
                ? ' This is a rough guess, because there are only a few different chords.'
                : ''}
            </Text>
            <View style={styles.cards}>
              {guesses.map((key, i) => renderKey(key, names[i]))}
            </View>
            <Text style={styles.text}>Or choose another key:</Text>
            {[false, true].map(minor => (
              <View key={String(minor)} style={styles.keys}>
                <Text style={[styles.text, styles.mode]}>
                  {minor ? 'Minor' : 'Major'}
                </Text>
                {Array.from({length: 12}, (_, tonic) => {
                  const key = {tonic, minor};
                  return renderKey(key, tonicName(key, song), true);
                })}
              </View>
            ))}
            <Text style={styles.text}>
              {`The chords in ${keyName(selected, song)}:`}
            </Text>
            <View style={styles.cards}>
              {[...roles].map(([name, role]) => (
                <View key={name} style={styles.card}>
                  <Text style={styles.chord}>{name}</Text>
                  <Text style={styles.text}>{role}</Text>
                </View>
              ))}
            </View>
            <View style={styles.buttons}>
              <Button
                label="Use this key"
                onPress={() => chooseKey(selected)}
              />
              {chosen && (
                <Button
                  label="Let Maestro find the key"
                  onPress={() => chooseKey(null)}
                />
              )}
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
            </View>
          </>
        );
      }
      case 'capo': {
        const {suggestions, selected} = screen;
        const {fret, chords: list, barres, missing} = selected;
        const select = (option: CapoOption) =>
          setScreen({name: 'capo', suggestions, selected: option});
        const move = (by: number) => {
          const next = fret + by;
          if (next >= 0 && next <= MAX_CAPO) {
            select(capoOption(song, next, settings.current));
          }
        };
        return (
          <>
            <Text style={styles.text}>
              {suggestions.length > 0
                ? 'With a capo, the song sounds the same, but these shapes are easier. The best one is first.'
                : 'No capo makes these chords much easier. You can still choose one below.'}
            </Text>
            <View style={styles.cards}>
              {suggestions.map(option => {
                const isSelected = option.fret === fret;
                return (
                  <Pressable
                    key={option.fret}
                    accessibilityRole="button"
                    accessibilityState={{selected: isSelected}}
                    style={[styles.card, isSelected && styles.selected]}
                    onPress={() => select(option)}>
                    <Text style={styles.chord}>{capoName(option.fret)}</Text>
                    <Text style={styles.text}>
                      {option.chords.map(chord => chord.played).join(' ')}
                    </Text>
                    <Text style={styles.text}>{barreCount(option.barres)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.row}>
              <Button
                label="−"
                narrow
                name="One fret down"
                onPress={() => move(-1)}
              />
              <Text style={[styles.chord, styles.distance]}>
                {capoName(fret)}
              </Text>
              <Button
                label="+"
                narrow
                name="One fret up"
                onPress={() => move(1)}
              />
            </View>
            <Text style={styles.text}>
              {`${barreCount(barres)}${
                missing > 0 ? `, and ${missing} without a shape` : ''
              }. ${fret > 0 ? 'The chord to play is on the right:' : ''}`}
            </Text>
            <View style={styles.cards}>
              {list.map(chord => (
                <View key={chord.name} style={styles.card}>
                  <Text style={styles.chord}>
                    {arrow(chord.name, chord.played)}
                  </Text>
                  {chord.shape ? (
                    <DiagramView shape={chord.shape} />
                  ) : (
                    <Text style={styles.text}>No shape found</Text>
                  )}
                </View>
              ))}
            </View>
            <Text style={styles.text}>
              The names in your note stay as they are, because they are the
              chords that sound. New diagrams show what to play, counted from
              the capo. They do not say where the capo is, so write that down
              yourself.
            </Text>
            <View style={styles.buttons}>
              <Button
                label={fret > 0 ? 'Use this capo' : 'Use no capo'}
                onPress={() => chooseCapo(fret)}
              />
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
            </View>
          </>
        );
      }
      case 'ideas': {
        const {kind, index, groups} = screen;
        const {name} = chords[index]!;
        const key = chosen ?? guesses[0];
        return (
          <>
            <Text style={styles.text}>
              {kind === 'next'
                ? `What could come after ${name}? `
                : `What could you play instead of ${name}? `}
              {key &&
                (chosen
                  ? `These ideas are for ${keyName(key, song)}. `
                  : `These ideas are for ${keyName(
                      key,
                      song,
                    )}, which is a guess. If it is wrong, go back and tap Key. `)}
              Tap a chord to see how to play it.
            </Text>
            {groups.map(({title, ideas}) => (
              <View key={title} style={styles.group}>
                <Text style={styles.text}>{title}</Text>
                <View style={styles.cards}>
                  {ideas.map(idea => (
                    <Pressable
                      key={idea.chord.name}
                      accessibilityRole="button"
                      style={styles.card}
                      onPress={() =>
                        setScreen({
                          name: 'idea',
                          idea,
                          shape: startShape(idea.chord, settings.current),
                          from: screen,
                        })
                      }>
                      <Text style={styles.chord}>{idea.chord.name}</Text>
                      <Text style={styles.text}>{idea.role}</Text>
                      {idea.why !== '' && (
                        <Text style={styles.text}>{idea.why}</Text>
                      )}
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
            <View style={styles.buttons}>
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
            </View>
          </>
        );
      }
      case 'idea': {
        const {idea, shape, from, problem} = screen;
        const {name} = idea.chord;
        const old = chords[from.index]!.name;
        const isNext = from.kind === 'next';
        return (
          <>
            <Text style={styles.text}>
              {isNext ? `${name} after ${old}` : `${name} instead of ${old}`}
            </Text>
            <View style={styles.cards}>
              <View style={styles.card}>
                <Text style={styles.chord}>{name}</Text>
                <Text style={styles.text}>{idea.role}</Text>
                {capo > 0 && (
                  <Text style={styles.text}>
                    {`Play ${
                      playedChords(
                        [...song, idea.chord],
                        settings.current,
                      ).pop()!.name
                    }`}
                  </Text>
                )}
                {shape ? (
                  <DiagramView shape={shape} />
                ) : (
                  <Text style={styles.text}>No shape found</Text>
                )}
              </View>
            </View>
            <Text style={styles.text}>
              {isNext
                ? `Maestro writes it after ${old}, or on the next line if there is no room. Undo does not remove it, but it stays selected where possible, so that you can delete it.`
                : `The new name replaces your handwriting, and undo does not bring it back. A diagram for ${old} that is already in the note does not change.`}
            </Text>
            {problem && <Text style={styles.text}>{problem}</Text>}
            <View style={styles.buttons}>
              <Button
                label={isNext ? `Add ${name}` : `Replace ${old}`}
                onPress={() => writeIdea(screen, false)}
              />
              {shape && (
                <Button
                  label={
                    isNext
                      ? 'Add it with a diagram'
                      : 'Replace it and add a diagram'
                  }
                  onPress={() => writeIdea(screen, true)}
                />
              )}
              <Button label="Back" onPress={() => setScreen(from)} />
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
              {word.raw ? `Read as “${word.raw.trim()}”. ` : ''}
              {semitones === 0
                ? 'Which chord is it?'
                : 'Which chord is it in the note, before transposing?'}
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
                  {renderCard(card, chords[index], capo ? played[index] : null)}
                </Pressable>
              ))}
            </View>
            {semitones !== 0 && (
              <Text style={styles.text}>
                The new names replace your handwriting, and undo does not bring
                it back. Diagrams that are already in the note do not change.
                {newChords.length < cards.length
                  ? ' Names that are left out or not read stay as they are.'
                  : ''}
              </Text>
            )}
            {screen.problem && (
              <Text style={styles.text}>{screen.problem}</Text>
            )}
            <View style={styles.buttons}>
              {semitones === 0 && hasDiagrams && (
                <Button
                  label="Insert"
                  onPress={() =>
                    write(
                      newChords.filter(chord => chord.shape),
                      'Drawing the diagrams…',
                    )
                  }
                />
              )}
              {semitones !== 0 && newChords.length > 0 && (
                <Button
                  label="Replace names"
                  onPress={() =>
                    write(
                      newChords.map(chord => ({...chord, shape: null})),
                      'Replacing the names…',
                    )
                  }
                />
              )}
              {semitones !== 0 && hasDiagrams && (
                <Button
                  label="Replace names and add diagrams"
                  onPress={() =>
                    write(
                      newChords,
                      'Replacing the names and drawing the diagrams…',
                    )
                  }
                />
              )}
              {cards.some(card => card.chord) && (
                <Button
                  label={
                    semitones === 0
                      ? 'Transpose'
                      : `Transpose: ${distance(semitones)}`
                  }
                  onPress={() =>
                    setScreen({name: 'transpose', selected: semitones})
                  }
                />
              )}
              {semitones === 0 && lastIndex >= 0 && (
                <Button
                  label="What comes next?"
                  onPress={() => openIdeas('next', lastIndex)}
                />
              )}
              {song.length > 0 && (
                <Button
                  label={
                    chosen
                      ? `Key: ${keyName(chosen, song)}`
                      : `Key: probably ${keyName(guesses[0], song)}`
                  }
                  onPress={() =>
                    setScreen({name: 'key', selected: chosen ?? guesses[0]})
                  }
                />
              )}
              {song.length > 0 && (
                <Button
                  label={capo > 0 ? capoName(capo) : 'Find a capo'}
                  onPress={openCapo}
                />
              )}
              <Button
                label={`Tuning: ${tuningName(tuningOf(settings.current))}`}
                onPress={() =>
                  setScreen({
                    name: 'tuning',
                    selected: tuningOf(settings.current),
                  })
                }
              />
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
    }
  }
}

function renderCard(
  {word, chord, shape, unsure, leftOut}: Card,
  transposed: Chord | null,
  /** The chord to play behind the capo, if there is one. */
  played: Chord | null,
) {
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
      <Text style={styles.chord}>
        {transposed ? arrow(name, transposed.name) : '?'}
      </Text>
      {played && <Text style={styles.text}>{`Play ${played.name}`}</Text>}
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

const arrow = (from: string, to: string) =>
  from === to ? from : `${from} → ${to}`;

const capoName = (fret: number) =>
  fret > 0 ? `Capo: fret ${fret}` : 'No capo';

const barreCount = (count: number) =>
  count === 0
    ? 'No barre chords'
    : `${count} barre ${count === 1 ? 'chord' : 'chords'}`;

const distance = (steps: number) => {
  const count = Math.abs(steps);
  return count === 0
    ? 'Not transposed'
    : `${count} ${count === 1 ? 'semitone' : 'semitones'} ${
        steps > 0 ? 'up' : 'down'
      }`;
};

const close = () => PluginManager.closePluginView();

const afterRedraw = () =>
  new Promise<void>(resolve => setTimeout(resolve, 100));

function Button(props: {
  label: string;
  /** For screen readers, if the label is not clear enough. */
  name?: string;
  narrow?: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.name}
      style={[styles.button, props.narrow && styles.narrow]}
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
  narrow: {minWidth: 72},
  group: {gap: 8},
  keys: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8},
  mode: {width: 72},
  string: {alignItems: 'center', gap: 8},
  row: {flexDirection: 'row', alignItems: 'center', gap: 24},
  // As wide as the longest text, so that the buttons stay where they are.
  distance: {minWidth: 240, textAlign: 'center'},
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
