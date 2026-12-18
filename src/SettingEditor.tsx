import React, {useEffect, useRef, useState} from 'react';
import {Pressable, Text, TextInput, View} from 'react-native';
import {capoOption, suggestCapos, type CapoOption} from './capo';
import type {Chord} from './chord';
import {
  capoOf,
  chosenKey,
  instrumentOf,
  isTempo,
  MAX_CAPO,
  MAX_TEMPO,
  MIN_TEMPO,
  saveCapo,
  saveInstrument,
  saveKey,
  saveTempo,
  saveTimeSignature,
  canSaveTitle,
  saveTitle,
  saveTuning,
  tempoOf,
  TIME_SIGNATURES,
  timeSignatureOf,
  titleOf,
  tuningOf,
  withCapo,
  withInstrument,
  withKey,
  withTempo,
  withTimeSignature,
  withTitle,
  withTuning,
} from './defaults';
import {DiagramView} from './DiagramView';
import {
  guessKeys,
  isRoughGuess,
  isSameKey,
  keyName,
  moveKey,
  numeral,
  signatureOf,
  tonicName,
  type Key,
} from './key';
import type {Settings} from './settings';
import {
  INSTRUMENTS,
  isSameTuning,
  isValidTuning,
  noteName,
  usualTuning,
  type Instrument,
  type Tuning,
} from './tuning';
import {afterRedraw, arrow, Button, capoName, styles} from './ui';

// Where the tempo starts, in beats per minute.
const DEFAULT_TEMPO = 120;
const C_MAJOR: Key = {tonic: 0, minor: false};

export type SettingName =
  | 'title'
  | 'tempo'
  | 'key'
  | 'time'
  | 'instrument'
  | 'tuning'
  | 'capo';

type Screen =
  | {name: 'working'; text: string}
  | {name: 'title'; problem?: string}
  | {name: 'instrument'; selected: Instrument}
  | {name: 'tuning'; selected: Tuning}
  | {name: 'tempo'; problem?: string}
  | {name: 'time'; selected: string}
  | {name: 'key'; selected: Key}
  | {name: 'capo'; suggestions: CapoOption[]; selected: CapoOption};

/** Changes one setting of the song. */
export function SettingEditor({
  name: setting,
  notePath,
  settings,
  song,
  semitones,
  onWriteTempo,
  tempo: firstTempo,
  problem: firstProblem,
  onDone,
}: {
  name: SettingName;
  notePath: string;
  settings: Settings;
  /** The chords of the song, after transposing. */
  song: Chord[];
  /** How far they are transposed. The key is saved for the chords before that. */
  semitones: number;
  /** Writes the tempo into the note, if there is a chord to write it over. */
  onWriteTempo?: (tempo: number) => void;
  /** The tempo that could not be written, and why. */
  tempo?: number;
  problem?: string;
  /** With the new settings if something changed, and a text if it could not be saved. */
  onDone: (settings?: Settings, problem?: string) => void;
}): React.JSX.Element {
  const instrument = instrumentOf(settings);
  const tempo = tempoOf(settings);
  const timeSignature = timeSignatureOf(settings);
  const capo = capoOf(settings);
  const guesses = guessKeys(song);
  const written = chosenKey(settings);
  const chosen = written && moveKey(written, semitones);

  const [screen, setScreen] = useState<Screen>(() => {
    switch (setting) {
      case 'title':
        return {name: setting};
      case 'tempo':
        return {name: setting, problem: firstProblem};
      case 'key':
        return {name: setting, selected: chosen ?? guesses[0] ?? C_MAJOR};
      case 'time':
        return {name: setting, selected: timeSignature ?? TIME_SIGNATURES[0]};
      case 'instrument':
        return {name: setting, selected: instrument};
      case 'tuning':
        return {name: setting, selected: tuningOf(settings)};
      case 'capo':
        return {name: 'working', text: 'Looking for easier shapes…'};
    }
  });
  const [input, setInput] = useState(
    setting === 'title'
      ? titleOf(settings) ?? ''
      : String(firstTempo ?? tempo ?? DEFAULT_TEMPO),
  );
  const isOpen = useRef(true);

  const openCapo = useRef(() => {});
  openCapo.current = () => {
    const suggestions = suggestCapos(song, settings);
    setScreen({
      name: 'capo',
      suggestions,
      // Without a choice so far, start with the best one.
      selected:
        (capo === 0 && suggestions[0]) || capoOption(song, capo, settings),
    });
  };
  useEffect(() => {
    isOpen.current = true;
    if (setting === 'capo') {
      afterRedraw().then(() => isOpen.current && openCapo.current());
    }
    return () => {
      isOpen.current = false;
    };
  }, [setting]);

  /** Saves a setting, and uses it even if that fails. */
  const save = async (
    what: string,
    action: () => Promise<void>,
    next: Settings,
  ) => {
    let problem: string | undefined;
    try {
      await action();
    } catch (e) {
      console.warn(`Saving the ${what} failed`, e);
      problem = `The ${what} could not be saved for this note. It is used only until you close Maestro.`;
    }
    if (isOpen.current) {
      onDone(next, problem);
    }
  };

  /** Saves something that all shapes depend on, which takes a moment to change. */
  const saveForShapes = async (...args: Parameters<typeof save>) => {
    setScreen({name: 'working', text: `Changing the ${args[0]}…`});
    await afterRedraw();
    await save(...args);
  };

  const chooseTitle = (text: string) => {
    const title = text.trim() || null;
    if (title && !canSaveTitle(title)) {
      setScreen({
        name: 'title',
        problem: 'This title is too long to save. Please shorten it.',
      });
      return;
    }
    save('title', () => saveTitle(notePath, title), withTitle(settings, title));
  };

  const chooseInstrument = (selected: Instrument) =>
    selected === instrument
      ? onDone()
      : saveForShapes(
          'instrument',
          () => saveInstrument(notePath, selected),
          withInstrument(settings, selected),
        );

  const chooseTuning = (tuning: Tuning) =>
    isSameTuning(tuning, tuningOf(settings))
      ? onDone()
      : saveForShapes(
          'tuning',
          () => saveTuning(notePath, tuning, settings),
          withTuning(settings, tuning),
        );

  const chooseCapo = (fret: number) =>
    fret === capo
      ? onDone()
      : saveForShapes(
          'capo',
          () => saveCapo(notePath, fret, settings),
          withCapo(settings, fret),
        );

  /** Null goes back to the key that Maestro finds. */
  const chooseKey = (selected: Key | null) => {
    const key = selected && moveKey(selected, -semitones);
    return save('key', () => saveKey(notePath, key), withKey(settings, key));
  };

  /** Passes on the tempo that the user entered, or asks for another one. */
  const enterTempo = (use: (entered: number) => void) => {
    const text = input.trim();
    if (isTempo(text)) {
      use(Number(text));
    } else {
      setScreen({
        name: 'tempo',
        problem: `Please enter a whole number from ${MIN_TEMPO} to ${MAX_TEMPO}.`,
      });
    }
  };

  /** Null removes the tempo. */
  const chooseTempo = (selected: number | null) =>
    save(
      'tempo',
      () => saveTempo(notePath, selected),
      withTempo(settings, selected),
    );

  /** Null removes the time signature. */
  const chooseTimeSignature = (selected: string | null) =>
    save(
      'time signature',
      () => saveTimeSignature(notePath, selected),
      withTimeSignature(settings, selected),
    );

  return <>{renderScreen()}</>;

  function renderScreen() {
    switch (screen.name) {
      case 'working':
        return <Text style={styles.text}>{screen.text}</Text>;
      case 'title':
        return (
          <>
            <Text style={styles.text}>
              What is the song called? Maestro shows the title at the top, uses
              it for new songs, and writes it over a song that you insert into
              the note.
            </Text>
            <TextInput
              style={styles.input}
              accessibilityLabel="Title"
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => chooseTitle(input)}
              maxLength={60}
              cursorColor="#000000"
            />
            {screen.problem && (
              <Text style={styles.text}>{screen.problem}</Text>
            )}
            <View style={styles.buttons}>
              <Button
                primary
                label="Use this title"
                onPress={() => chooseTitle(input)}
              />
              {titleOf(settings) !== null && (
                <Button
                  label="Remove the title"
                  onPress={() => chooseTitle('')}
                />
              )}
              <Button label="Cancel" onPress={() => onDone()} />
            </View>
          </>
        );
      case 'instrument': {
        const {selected} = screen;
        return (
          <>
            <Text style={styles.text}>
              Which instrument are the diagrams in this note for?
            </Text>
            <View style={styles.cards}>
              {INSTRUMENTS.map(other => {
                const isSelected = other === selected;
                return (
                  <Pressable
                    key={other.id}
                    accessibilityRole="button"
                    accessibilityState={{selected: isSelected}}
                    style={[styles.card, isSelected && styles.selected]}
                    onPress={() =>
                      setScreen({name: 'instrument', selected: other})
                    }>
                    <Text style={styles.text}>{other.name}</Text>
                    <Text style={styles.text}>
                      {usualTuning(other).map(noteName).join(' ')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.text}>
              Each instrument has its own tuning, capo and default shapes.
              Diagrams that are already in the note do not change.
            </Text>
            <View style={styles.buttons}>
              <Button
                primary
                label="Use this instrument"
                onPress={() => chooseInstrument(selected)}
              />
              <Button label="Cancel" onPress={() => onDone()} />
            </View>
          </>
        );
      }
      case 'time': {
        const {selected} = screen;
        return (
          <>
            <Text style={styles.text}>
              What is the time signature of the song?
            </Text>
            <View style={styles.cards}>
              {TIME_SIGNATURES.map(other => (
                <Pressable
                  key={other}
                  accessibilityRole="button"
                  accessibilityState={{selected: other === selected}}
                  style={[styles.card, other === selected && styles.selected]}
                  onPress={() => setScreen({name: 'time', selected: other})}>
                  <Text style={styles.chord}>{other}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.text}>
              Maestro remembers it for this note, and new sequences start with
              it. When you write the tempo into the note, the time signature
              goes in front of it.
            </Text>
            <View style={styles.buttons}>
              <Button
                primary
                label="Use this time signature"
                onPress={() => chooseTimeSignature(selected)}
              />
              {timeSignature !== null && (
                <Button
                  label="Remove the time signature"
                  onPress={() => chooseTimeSignature(null)}
                />
              )}
              <Button label="Cancel" onPress={() => onDone()} />
            </View>
          </>
        );
      }
      case 'tempo': {
        const {problem} = screen;
        const move = (by: number) => {
          const next = (Number(input) || DEFAULT_TEMPO) + by;
          setInput(
            String(Math.round(Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, next)))),
          );
        };
        return (
          <>
            <Text style={styles.text}>
              How fast is the song, in beats per minute (BPM)?
            </Text>
            <View style={styles.row}>
              <Button
                label="−"
                narrow
                name="Slower by one"
                onPress={() => move(-1)}
              />
              <TextInput
                style={[styles.input, styles.number]}
                accessibilityLabel="Beats per minute"
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => enterTempo(chooseTempo)}
                keyboardType="number-pad"
                maxLength={3}
                selectTextOnFocus
                cursorColor="#000000"
              />
              <Button
                label="+"
                narrow
                name="Faster by one"
                onPress={() => move(1)}
              />
            </View>
            {problem && <Text style={styles.text}>{problem}</Text>}
            <Text style={styles.text}>
              {'Maestro remembers the tempo for this note. ' +
                (onWriteTempo
                  ? `It can also write ${
                      timeSignature ? `${timeSignature} and the tempo` : 'it'
                    } over the first chord you selected. A tempo that is already there stays, so erase that first.`
                  : 'To write it into the note, lasso a chord there, open Maestro again, and set the tempo here.')}
            </Text>
            <View style={styles.buttons}>
              <Button
                primary
                label="Use this tempo"
                onPress={() => enterTempo(chooseTempo)}
              />
              {onWriteTempo && (
                <Button
                  label="Write it into the note"
                  onPress={() => enterTempo(onWriteTempo)}
                />
              )}
              {tempo !== null && (
                <Button
                  label="Remove the tempo"
                  onPress={() => chooseTempo(null)}
                />
              )}
              <Button label="Cancel" onPress={() => onDone()} />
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
          if (isValidTuning(tuning, instrument)) {
            select(tuning);
          }
        };
        return (
          <>
            <Text style={styles.text}>
              {`${instrument.name}: how is it tuned in this note? Tap a tuning, or change single strings below.`}
            </Text>
            <View style={styles.cards}>
              {instrument.presets.map(({name, tuning}) => {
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
                    name={`String ${selected.length - string} up`}
                    onPress={() => tune(string, 1)}
                  />
                  <Text style={styles.chord}>{noteName(note)}</Text>
                  <Button
                    label="−"
                    narrow
                    name={`String ${selected.length - string} down`}
                    onPress={() => tune(string, -1)}
                  />
                </View>
              ))}
            </View>
            <Text style={styles.text}>
              {instrument.drone
                ? 'The short string is on the left. Diagrams show it open (o) if its note is in the chord, and otherwise not played (x). '
                : 'The strings are in the same order as in the diagrams. '}
              Maestro takes chord names as the notes that sound. If you tune all
              strings down, but still write G for the usual G shape, keep the
              usual tuning.
            </Text>
            <View style={styles.buttons}>
              <Button
                primary
                label="Use this tuning"
                onPress={() => chooseTuning(selected)}
              />
              <Button label="Cancel" onPress={() => onDone()} />
            </View>
          </>
        );
      }
      case 'key': {
        const {selected} = screen;
        const hasChords = song.length > 0;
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
              {hasChords
                ? `The chords suggest ${names[0]}${
                    others && `, but it could also be ${others}`
                  }.`
                : 'Which key is the song in? Once Maestro knows its chords, it can suggest one.'}
              {hasChords && isRoughGuess(song)
                ? ' This is a rough guess, because there are only a few different chords.'
                : ''}
            </Text>
            <View style={styles.cards}>
              {guesses.map((key, i) => renderKey(key, names[i]))}
            </View>
            {hasChords && (
              <Text style={styles.text}>Or choose another key:</Text>
            )}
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
              {`${keyName(selected, song)} has ${signatureOf(selected, song)}.${
                hasChords ? ' Your chords in this key:' : ''
              }`}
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
                primary
                label="Use this key"
                onPress={() => chooseKey(selected)}
              />
              {chosen && (
                <Button
                  label="Let Maestro find the key"
                  onPress={() => chooseKey(null)}
                />
              )}
              <Button label="Cancel" onPress={() => onDone()} />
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
            select(capoOption(song, next, settings));
          }
        };
        return (
          <>
            <Text style={styles.text}>
              {song.length === 0
                ? 'Where is the capo? Once Maestro knows your chords, it can suggest a fret.'
                : suggestions.length > 0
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
            {song.length > 0 && (
              <Text style={styles.text}>
                {`${barreCount(barres)}${
                  missing > 0 ? `, and ${missing} without a shape` : ''
                }. ${fret > 0 ? 'The chord to play is on the right:' : ''}`}
              </Text>
            )}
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
              {instrument.drone
                ? ' Raise the short string by as many frets, too.'
                : ''}
            </Text>
            <View style={styles.buttons}>
              <Button
                primary
                label={fret > 0 ? 'Use this capo' : 'Use no capo'}
                onPress={() => chooseCapo(fret)}
              />
              <Button label="Cancel" onPress={() => onDone()} />
            </View>
          </>
        );
      }
    }
  }
}

const barreCount = (count: number) =>
  count === 0
    ? 'No barre chords'
    : `${count} barre ${count === 1 ? 'chord' : 'chords'}`;
