import React, {useState} from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {useBack} from './back';
import {BarView, StrumMark} from './BarView';
import {parseChord} from './chord';
import {
  barShape,
  capoOf,
  playedChords,
  shapeChoices,
  startShape,
  TIME_SIGNATURES,
} from './defaults';
import {chartOf} from './chart';
import {DiagramView} from './DiagramView';
import {planChart} from './insertChart';
import {InsertView} from './InsertView';
import {
  changeBar,
  chordNames,
  emptyBar,
  fitBar,
  inOrder,
  insertBar,
  lostIn,
  moveBar,
  moveWords,
  nextStrum,
  removeBar,
  setChord,
  slotName,
  slotsOf,
  type Bar,
  type Sequence,
  type WordPlace,
} from './sequence';
import type {Settings} from './settings';
import {Scroll} from './Scroll';
import {isSame, type Shape} from './shapes';
import {Button, Choice, styles, useBeforeClose} from './ui';

interface OpenBar {
  index: number;
  /** The lyrics as typed, which are used once the bar is closed. */
  words: string;
}

type Screen =
  | {name: 'bars'}
  | ({name: 'bar'; note?: string} & OpenBar)
  | ({
      name: 'chord';
      slot: number;
      input: string;
      problem?: string;
      /** The chord name that is selected, before it is saved. */
      picked: string | null;
      /** The shape that is selected, for the chord `shapeFor`. */
      shape?: Shape;
      shapeFor?: string | null;
    } & OpenBar)
  | {name: 'time'; selected: string}
  | {name: 'rename'; input: string}
  | {name: 'insert'};

const GAP = 12;
const MARGIN = 40; // Of the container.
const MIN_BAR = 210;
const MIN_SLOT = 24;

const count = (number: number, thing: string) =>
  `${number} ${thing}${number === 1 ? '' : 's'}`;

/** Changes the bars of a sequence. Every change is passed on at once, to be saved. */
export function SequenceEditor(props: {
  sequence: Sequence;
  notePath: string;
  /** Of the note, for the diagrams. */
  settings: Settings;
  /** The names of the chords of the song, to choose from. */
  chords: string[];
  /** If saving does not work. */
  problem?: string;
  onChange: (sequence: Sequence) => void;
  /** While the bars are written into the note. */
  onWriting: (isWriting: boolean) => void;
  onInserted: () => void;
}): React.JSX.Element {
  const {sequence, settings} = props;
  const {bars, timeSignature} = sequence;
  const [screen, setScreen] = useState<Screen>({name: 'bars'});
  // How the sequence was before each change.
  const [history, setHistory] = useState<Sequence[]>([]);
  // Whether the open bar was changed already. All its changes are undone together.
  const [isChanged, setIsChanged] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [words, setWords] = useState<[WordPlace, WordPlace] | null>(null);
  const [copied, setCopied] = useState<Bar | null>(null);
  const [cut, setCut] = useState<number | null>(null);
  const {width} = useWindowDimensions();

  const commit = (changes: Partial<Sequence>, isSameChange = false) => {
    if (!isSameChange) {
      setHistory([...history, sequence]);
    }
    // The numbers of the bars may be others now. The bar itself is still there.
    setCut(null);
    props.onChange({...sequence, ...changes});
  };

  const undo = () => {
    props.onChange(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setSelected(null);
    setWords(null);
    setCut(null);
  };

  /** Puts the cut or copied bar in front of the one with this number. */
  const paste = (at: number) => {
    if (cut !== null) {
      commit({bars: moveBar(bars, cut, at)});
      setSelected(at > cut ? at - 1 : at);
    } else if (copied) {
      commit({bars: insertBar(bars, at, fitBar(copied, timeSignature))});
      setSelected(at);
    }
  };

  const tapWord = (place: WordPlace) => {
    setSelected(null);
    // A third tap starts over.
    const isFirst =
      !words ||
      words[0].bar !== words[1].bar ||
      words[0].word !== words[1].word;
    setWords(isFirst ? [place, place] : inOrder(words[0], place));
  };

  const moveTo = (bar: number) => {
    const [first, last] = words!;
    // Words that are in this bar already stay where they are.
    if (first.bar !== bar || last.bar !== bar) {
      commit({bars: moveWords(bars, first, last, bar)});
    }
    setWords(null);
  };

  const changeOpenBar = (next: Bar[]) => {
    commit({bars: next}, isChanged);
    setIsChanged(true);
  };

  const openBar = (index: number) => {
    setIsChanged(false);
    setScreen({name: 'bar', index, words: bars[index].words.join(' ')});
  };

  const closeBar = ({index, words: text}: OpenBar) => {
    const next = text.split(/\s+/).filter(Boolean);
    if (next.join(' ') !== bars[index].words.join(' ')) {
      changeOpenBar(changeBar(bars, index, {words: next}));
    }
    setScreen({name: 'bars'});
  };

  const showBars = () => setScreen({name: 'bars'});
  // The list of sequences goes back from the bars.
  useBack(
    screen.name === 'bars'
      ? null
      : () => {
          if (screen.name === 'bar') {
            closeBar(screen);
          } else if (screen.name === 'chord') {
            setScreen({name: 'bar', index: screen.index, words: screen.words});
          } else {
            showBars();
          }
        },
  );
  useBeforeClose(() => {
    if (screen.name === 'bar' || screen.name === 'chord') {
      closeBar(screen);
    }
  });

  switch (screen.name) {
    case 'bars':
      return renderBars();
    case 'bar':
      return renderBar(screen);
    case 'chord':
      return renderChord(screen);
    case 'time':
      return renderTime(screen.selected);
    case 'rename':
      return renderRename(screen.input);
    case 'insert':
      return (
        <InsertView
          name={sequence.name}
          hasChords={bars.some(bar => bar.chords.length > 0)}
          planFor={(where, diagrams) =>
            planChart(
              [{chart: chartOf(sequence, settings)}],
              diagrams,
              where,
              props.notePath,
            )
          }
          onBack={showBars}
          onWriting={props.onWriting}
          onDone={props.onInserted}
        />
      );
  }

  function renderBars() {
    const free = width - 2 * MARGIN;
    const least = Math.max(MIN_BAR, slotsOf(timeSignature) * MIN_SLOT + 20);
    const columns = Math.max(1, Math.floor((free + GAP) / (least + GAP)));
    const barWidth = Math.floor((free - (columns - 1) * GAP) / columns);
    const wordsIn = (bar: number): [number, number] | null =>
      !words || bar < words[0].bar || bar > words[1].bar
        ? null
        : [
            bar === words[0].bar ? words[0].word : 0,
            bar === words[1].bar ? words[1].word : Infinity,
          ];
    return (
      <>
        <Text style={styles.chord}>{`${sequence.name}, ${timeSignature}`}</Text>
        <Scroll style={styles.scroll}>
          <View style={own.bars}>
            {bars.map((bar, i) => (
              <BarView
                key={i}
                bar={bar}
                number={i + 1}
                width={barWidth}
                isSelected={i === selected}
                isCut={i === cut}
                words={wordsIn(i)}
                onMoveHere={words && (() => moveTo(i))}
                onPress={() =>
                  words ? moveTo(i) : setSelected(i === selected ? null : i)
                }
                onPressWord={word => tapWord({bar: i, word})}
              />
            ))}
          </View>
        </Scroll>
        <View style={styles.footer}>
          {props.problem && <Text style={styles.text}>{props.problem}</Text>}
          {words ? renderWordActions(words) : renderBarActions()}
        </View>
      </>
    );
  }

  function renderWordActions([first, last]: [WordPlace, WordPlace]) {
    const from = bars[first.bar].words[first.word];
    const to = bars[last.bar].words[last.word];
    const isOne = first.bar === last.bar && first.word === last.word;
    return (
      <>
        <Text style={styles.text}>
          {isOne
            ? `“${from}” is selected. Tap another word to select everything up to it, or tap the bar to move it to.`
            : `“${from}” to “${to}” is selected. Tap the bar to move it to.`}
          {' Words in between move along.'}
        </Text>
        <View style={own.buttons}>
          <Button label="Cancel" onPress={() => setWords(null)} />
        </View>
      </>
    );
  }

  function renderBarActions() {
    const canPaste = cut !== null || copied !== null;
    const isOpen = selected !== null && selected < bars.length;
    return (
      <>
        <Text style={styles.text}>
          {cut !== null
            ? `Bar ${cut + 1} is cut. Tap another bar to paste it there.`
            : isOpen
            ? `Bar ${selected + 1} is selected.`
            : bars.length > 0
            ? 'Tap a bar to change, copy or move it. Tap a word to move lyrics.'
            : 'There are no bars yet.'}
        </Text>
        <View style={own.buttons}>
          {isOpen && (
            <>
              <Button primary label="Edit" onPress={() => openBar(selected)} />
              <Button
                label="Copy"
                onPress={() => {
                  setCopied(bars[selected]);
                  setCut(null);
                }}
              />
              <Button
                label="Cut"
                onPress={() => {
                  setCopied(null);
                  setCut(selected);
                }}
              />
            </>
          )}
          {isOpen && canPaste && selected !== cut && (
            <>
              <Button label="Paste before" onPress={() => paste(selected)} />
              <Button label="Paste after" onPress={() => paste(selected + 1)} />
            </>
          )}
          {cut !== null && (
            <Button label="Do not move it" onPress={() => setCut(null)} />
          )}
          {bars.length === 0 && copied && (
            <Button label="Paste" onPress={() => paste(0)} />
          )}
          {isOpen && (
            <Button
              label="Delete"
              onPress={() => {
                commit({bars: removeBar(bars, selected)});
                setSelected(null);
              }}
            />
          )}
          <Button
            label={isOpen ? 'Add a bar after it' : 'Add a bar'}
            onPress={() => {
              const at = isOpen ? selected + 1 : bars.length;
              commit({bars: insertBar(bars, at, emptyBar(timeSignature))});
              setSelected(at);
            }}
          />
          {history.length > 0 && <Button label="Undo" onPress={undo} />}
          {!isOpen && (
            <>
              {bars.length > 0 && cut === null && (
                <Button
                  primary
                  label="Insert into the note"
                  onPress={() => setScreen({name: 'insert'})}
                />
              )}
            </>
          )}
        </View>
        <View style={styles.more}>
          {!isOpen && (
            <>
              <Button
                label={`Time signature: ${timeSignature}`}
                onPress={() =>
                  setScreen({name: 'time', selected: timeSignature})
                }
              />
              <Button
                label="Rename"
                onPress={() =>
                  setScreen({name: 'rename', input: sequence.name})
                }
              />
            </>
          )}
        </View>
      </>
    );
  }

  function renderBar(open: Extract<Screen, {name: 'bar'}>) {
    const {index} = open;
    const bar = bars[index];
    const strum = (slot: number) => {
      const strums = bar.strums.map((s, i) => (i === slot ? nextStrum(s) : s));
      changeOpenBar(changeBar(bars, index, {strums}));
      setScreen({...open, note: undefined});
    };
    return (
      <Scroll
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.chord}>{`Bar ${index + 1}`}</Text>
        <Text style={styles.text}>
          Each column is an eighth note. Tap the top to set a chord, and the
          bottom to change the strum: down, up or none. Tap a diagram to choose
          another shape.
        </Text>
        <View style={own.columns}>
          {bar.strums.map((current, slot) => {
            const chord = bar.chords.find(c => c.slot === slot);
            return (
              <View key={slot} style={own.column}>
                <Text style={[styles.text, own.slotName]}>
                  {slotName(slot, timeSignature)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Chord ${slot + 1}: ${
                    chord?.name ?? 'none'
                  }`}
                  style={own.cell}
                  onPress={() => openChord(open, slot)}>
                  <Text style={styles.chord}>{chord?.name ?? '+'}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Strum ${slot + 1}: ${current ?? 'none'}`}
                  style={own.cell}
                  onPress={() => strum(slot)}>
                  <StrumMark strum={current} />
                </Pressable>
              </View>
            );
          })}
        </View>
        <View style={own.buttons}>
          <Button
            label="Use this strumming in all bars"
            onPress={() => {
              changeOpenBar(bars.map(b => ({...b, strums: bar.strums})));
              setScreen({...open, note: 'All bars have this strumming now.'});
            }}
          />
        </View>
        {open.note && <Text style={styles.text}>{open.note}</Text>}
        {bar.chords.length > 0 && (
          <View style={styles.cards}>
            {bar.chords.map(({slot, name, shape: own}) => {
              const chord = parseChord(name);
              const shape = chord && barShape(chord, own, settings);
              return (
                <Pressable
                  key={slot}
                  accessibilityRole="button"
                  accessibilityLabel={`${name} at eighth note ${slot + 1}`}
                  style={styles.card}
                  onPress={() => openChord(open, slot)}>
                  <Text style={styles.chord}>{name}</Text>
                  {shape ? (
                    <DiagramView shape={shape} />
                  ) : (
                    <Text style={styles.text}>No shape found</Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
        <Text style={styles.text}>Lyrics in this bar:</Text>
        <TextInput
          style={styles.input}
          accessibilityLabel="Lyrics in this bar"
          value={open.words}
          onChangeText={text => setScreen({...open, words: text})}
          autoCorrect={false}
          cursorColor="#000000"
        />
        {props.problem && <Text style={styles.text}>{props.problem}</Text>}
        <View style={styles.buttons}>
          <Button primary label="Done" onPress={() => closeBar(open)} />
        </View>
      </Scroll>
    );
  }

  function openChord(open: OpenBar, slot: number) {
    const current = bars[open.index].chords.find(chord => chord.slot === slot);
    setScreen({
      name: 'chord',
      index: open.index,
      words: open.words,
      slot,
      input: '',
      picked: current?.name ?? null,
      shape: current?.shape,
      shapeFor: current?.name ?? null,
    });
  }

  function renderChord(open: Extract<Screen, {name: 'chord'}>) {
    const {index, slot, input} = open;
    const bar = bars[index];
    const current = bar.chords.find(chord => chord.slot === slot);
    const back = () => setScreen({name: 'bar', index, words: open.words});
    const typed = input.trim();
    const typedChord = typed
      ? parseChord(typed.charAt(0).toUpperCase() + typed.slice(1))
      : null;
    // What is typed counts over a button.
    const shown = typed ? typedChord?.name ?? null : open.picked;
    const chord = shown ? parseChord(shown) : null;
    const preferred = chord && startShape(chord, settings);
    const choices = chord ? shapeChoices(chord, settings) : [];
    // The shape of the note first.
    const shapes = preferred
      ? [preferred, ...choices.filter(c => !isSame(c, preferred))]
      : choices;
    const chosenShape =
      (open.shapeFor === shown &&
        open.shape &&
        shapes.find(
          c => c.length === open.shape!.length && isSame(c, open.shape!),
        )) ||
      preferred;
    const played = chord && playedChords([chord], settings)[0];
    const capo = capoOf(settings);

    const remove = () => {
      changeOpenBar(changeBar(bars, index, setChord(bar, slot, null)));
      back();
    };
    // Saves the chord and its shape, and goes back to the bar in any case.
    const save = () => {
      if (typed && !typedChord) {
        setScreen({
          ...open,
          problem:
            'Bard does not know this chord. Write it like Am7, F#m, Bb, Dsus4, Cadd9 or G/B.',
        });
        return;
      }
      if (!shown) {
        back();
        return;
      }
      // Only a shape that is not the one of the note is kept with the bar.
      const own =
        chosenShape && preferred && !isSame(chosenShape, preferred)
          ? chosenShape
          : undefined;
      const isSameChord =
        current?.name === shown &&
        (current.shape && own
          ? isSame(current.shape, own)
          : !current.shape === !own);
      if (!isSameChord) {
        changeOpenBar(changeBar(bars, index, setChord(bar, slot, shown, own)));
      }
      back();
    };
    const names = [...new Set([...props.chords, ...chordNames(bars)])];
    return (
      <Scroll
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.text}>
          {`Which chord starts in bar ${index + 1}, at eighth note ${
            slot + 1
          }?`}
          {names.length > 0
            ? ' Tap one of your chords, or type another one.'
            : ' Type it here. The chords that you enter in the Chords tool are here as buttons.'}
        </Text>
        <View style={own.buttons}>
          {names.map(name => (
            <Choice
              key={name}
              label={name}
              selected={!typed && name === open.picked}
              onPress={() =>
                setScreen({
                  ...open,
                  picked: name,
                  input: '',
                  problem: undefined,
                })
              }
            />
          ))}
        </View>
        <TextInput
          style={styles.input}
          accessibilityLabel="Chord"
          placeholder="Type another chord"
          placeholderTextColor="#000000"
          value={input}
          onChangeText={text =>
            setScreen({...open, input: text, problem: undefined})
          }
          onSubmitEditing={save}
          autoCapitalize="none"
          autoCorrect={false}
          cursorColor="#000000"
        />
        {open.problem && <Text style={styles.text}>{open.problem}</Text>}
        {chord && (
          <>
            <Text style={styles.text}>
              {capo > 0 && played
                ? `With the capo on fret ${capo}, play ${played.name} for ${chord.name}. `
                : ''}
              {shapes.length > 1
                ? `Tap the shape for ${chord.name} in this bar. The first is the one of this note, from the Chords tool. The one with the thick frame is selected.`
                : shapes.length === 1
                ? `Bard knows only this shape for ${chord.name}.`
                : `Bard found no shape for ${chord.name}.`}
            </Text>
            <View style={styles.cards}>
              {shapes.map(shape => {
                const isSelected = !!chosenShape && isSame(shape, chosenShape);
                return (
                  <Pressable
                    key={shape.join()}
                    accessibilityRole="button"
                    accessibilityLabel={`Shape ${shape.join(' ')}`}
                    accessibilityState={{selected: isSelected}}
                    style={[styles.card, isSelected && styles.selected]}
                    onPress={() =>
                      setScreen({...open, shape, shapeFor: shown})
                    }>
                    <DiagramView shape={shape} />
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
        <View style={styles.buttons}>
          <Button primary label="Save" onPress={save} />
          {current && (
            <Button label={`Remove ${current.name}`} onPress={remove} />
          )}
          <Button label="Cancel" onPress={back} />
        </View>
      </Scroll>
    );
  }

  function renderTime(choice: string) {
    const {chords, strums} = lostIn(bars, choice);
    const lost = [
      ...(chords > 0 ? [count(chords, 'chord')] : []),
      ...(strums > 0 ? [count(strums, 'strum')] : []),
    ].join(' and ');
    return (
      <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.text}>
          Which time signature does this sequence have? The one of the note does
          not change.
        </Text>
        <View style={styles.cards}>
          {TIME_SIGNATURES.map(other => (
            <Pressable
              key={other}
              accessibilityRole="button"
              accessibilityState={{selected: other === choice}}
              style={[styles.card, other === choice && styles.selected]}
              onPress={() => setScreen({name: 'time', selected: other})}>
              <Text style={styles.chord}>{other}</Text>
            </Pressable>
          ))}
        </View>
        {lost !== '' && (
          <Text style={styles.text}>
            {`The bars are shorter in ${choice}. This removes ${lost} at their ends. The lyrics stay.`}
          </Text>
        )}
        <View style={styles.buttons}>
          <Button
            label={
              lost !== ''
                ? `Change to ${choice} and remove them`
                : 'Use this time signature'
            }
            onPress={() => {
              if (choice !== timeSignature) {
                commit({
                  timeSignature: choice,
                  bars: bars.map(bar => fitBar(bar, choice)),
                });
              }
              setScreen({name: 'bars'});
            }}
          />
          <Button label="Cancel" onPress={showBars} />
        </View>
      </Scroll>
    );
  }

  function renderRename(input: string) {
    const rename = () => {
      const name = input.trim();
      if (name && name !== sequence.name) {
        commit({name});
      }
      setScreen({name: 'bars'});
    };
    return (
      <>
        <Text style={styles.text}>
          What is this part of the song called, such as Verse or Chorus?
        </Text>
        <TextInput
          style={styles.input}
          accessibilityLabel="Name"
          value={input}
          onChangeText={text => setScreen({name: 'rename', input: text})}
          onSubmitEditing={rename}
          maxLength={60}
          autoFocus
          selectTextOnFocus
          cursorColor="#000000"
        />
        <View style={styles.buttons}>
          <Button primary label="Use this name" onPress={rename} />
          <Button label="Cancel" onPress={showBars} />
        </View>
      </>
    );
  }
}

const own = StyleSheet.create({
  bars: {flexDirection: 'row', flexWrap: 'wrap', gap: GAP},
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: 16},
  columns: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  column: {width: 96, gap: 8},
  slotName: {textAlign: 'center', minHeight: 30},
  cell: {
    minHeight: 56,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
});
