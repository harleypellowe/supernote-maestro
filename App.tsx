import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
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
  instrumentOf,
  isTempo,
  MAX_CAPO,
  MAX_TEMPO,
  MIN_TEMPO,
  playedChords,
  saveCapo,
  saveDefaultShape,
  saveInstrument,
  saveKey,
  saveTempo,
  saveTimeSignature,
  saveTuning,
  shapeChoices,
  startShape,
  tempoOf,
  TIME_SIGNATURES,
  timeSignatureOf,
  tuningOf,
  withCapo,
  withInstrument,
  withKey,
  withTempo,
  withTimeSignature,
  withTuning,
} from './src/defaults';
import {DiagramView} from './src/DiagramView';
import {nextChords, substitutes, type Idea, type IdeaGroup} from './src/ideas';
import {writeChords, writeTempo, type NewChord} from './src/insert';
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
import {
  readSelection,
  type Selection,
  type Target,
  type Word,
} from './src/lasso';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import {readSettings, type Settings} from './src/settings';
import {chordKey, isSame, type Shape} from './src/shapes';
import {transposeChords} from './src/transpose';
import {LyricsView} from './src/LyricsView';
import {SequencesView} from './src/SequencesView';
import {SongsView} from './src/SongsView';
import {allSaved} from './src/store';
import {
  INSTRUMENTS,
  isSameTuning,
  isValidTuning,
  noteName,
  tuningName,
  usualTuning,
  type Instrument,
  type Tuning,
} from './src/tuning';
import {
  afterRedraw,
  Button,
  close as closeNow,
  message,
  styles,
  Tabs,
} from './src/ui';

// The lasso button for lyrics is 301, and the one for chords is 300. Before version 0.13 there was
// also 302, for syllables, which the Supernote may still show after an update.
const LYRICS_BUTTONS = [301, 302];
// In the toolbar of the note, so it needs no selection.
const SEQUENCES_BUTTON = 303;
// If the host sends no button press, Maestro shows chords, as it did before there were two.
const PRESS_WAIT_MS = 1000;
// Where the tempo starts, in beats per minute.
const DEFAULT_TEMPO = 120;

const close = async () => {
  await allSaved();
  await closeNow();
};

type Tool = 'chords' | 'lyrics' | 'sequences';

const toolOf = (button: number): Tool =>
  button === SEQUENCES_BUTTON
    ? 'sequences'
    : LYRICS_BUTTONS.includes(button)
    ? 'lyrics'
    : 'chords';

function App(): React.JSX.Element {
  const [press, setPress] = useState<{tool: Tool; count: number} | null>(null);
  useEffect(() => {
    let count = 0;
    // The SDK passes on a press that came before the listener, so this also gets the first.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: event =>
        setPress({tool: toolOf(event?.id), count: ++count}),
    });
    const timer = setTimeout(
      () => setPress(last => last ?? {tool: 'chords', count: ++count}),
      PRESS_WAIT_MS,
    );
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  if (!press) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Maestro</Text>
      </View>
    );
  }
  if (press.tool === 'sequences') {
    return <SongTools key={press.count} />;
  }
  return press.tool === 'lyrics' ? (
    <LyricsView run={press.count} />
  ) : (
    <ChordTools run={press.count} />
  );
}

const TABS = ['Chords', 'Sequences', 'Songs'] as const;
type Tab = (typeof TABS)[number];

/** Which tab is open, and which ones were opened before. */
function useTabs(first: Tab) {
  const [tab, setTab] = useState<Tab>(first);
  // How often the user tapped the tab that was open, to go back to its main screen.
  const [home, setHome] = useState({Chords: 0, Sequences: 0, Songs: 0});
  // Tabs do no work until they are opened. After that they stay, so that nothing is lost.
  const [opened, setOpened] = useState<readonly Tab[]>([first]);
  const reset = useCallback(() => {
    setTab(first);
    setOpened([first]);
  }, [first]);
  const onPress = (name: Tab) => {
    Keyboard.dismiss();
    if (name === tab) {
      setHome(old => ({...old, [name]: old[name] + 1}));
    }
    setTab(name);
    setOpened(old => (old.includes(name) ? old : [...old, name]));
  };
  const pageStyle = (name: Tab) => (name === tab ? styles.page : styles.hidden);
  return {tab, home, opened, reset, onPress, pageStyle};
}

/** The sequences and songs of the open note, without a selection. */
function SongTools(): React.JSX.Element {
  const {tab, home, opened, onPress, pageStyle} = useTabs('Sequences');
  const [isWriting, setIsWriting] = useState(false);
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Maestro</Text>
      {!isWriting && (
        <Tabs names={TABS.slice(1)} selected={tab} onPress={onPress} />
      )}
      <View style={pageStyle('Sequences')}>
        <SequencesView
          selection={null}
          home={home.Sequences}
          onWriting={setIsWriting}
        />
      </View>
      {opened.includes('Songs') && (
        <View style={pageStyle('Songs')}>
          <SongsView
            isShown={tab === 'Songs'}
            home={home.Songs}
            onWriting={setIsWriting}
          />
        </View>
      )}
    </View>
  );
}

/** The tools for lassoed chords, as tabs. Starts again whenever `run` changes. */
function ChordTools({run}: {run: number}): React.JSX.Element {
  const {tab, home, opened, reset, onPress, pageStyle} = useTabs('Chords');
  // What was read, for the other tabs. The number goes up with every reading.
  const [read, setRead] = useState<{id: number; selection: Selection} | null>(
    null,
  );
  // Without tabs while writing, so that the same chords are not added twice.
  const [isWriting, setIsWriting] = useState(false);
  const readings = useRef(0);

  const onRead = useCallback(
    (selection: Selection | null) => {
      setRead(selection && {id: ++readings.current, selection});
      reset();
      setIsWriting(false);
    },
    [reset],
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Maestro</Text>
      {read && !isWriting && (
        <Tabs names={TABS} selected={tab} onPress={onPress} />
      )}
      <View style={pageStyle('Chords')}>
        <Chords
          run={run}
          home={home.Chords}
          onRead={onRead}
          onWriting={setIsWriting}
        />
      </View>
      {read && opened.includes('Sequences') && (
        <View key={`sequences ${read.id}`} style={pageStyle('Sequences')}>
          <SequencesView
            selection={{
              notePath: read.selection.target.notePath,
              lines: read.selection.lines,
            }}
            home={home.Sequences}
            onWriting={setIsWriting}
          />
        </View>
      )}
      {read && opened.includes('Songs') && (
        <View key={`songs ${read.id}`} style={pageStyle('Songs')}>
          <SongsView
            notePath={read.selection.target.notePath}
            isShown={tab === 'Songs'}
            home={home.Songs}
            onWriting={setIsWriting}
          />
        </View>
      )}
    </View>
  );
}

/** A chord name in the selection, and what to do with it. */
interface Card {
  word: Word;
  /** As it is in the note, so before transposing. */
  chord: Chord | null;
  /** What the user wants to play instead, also before transposing. */
  instead?: Chord;
  /** For the new chord. */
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
  | {name: 'instrument'; selected: Instrument}
  | {name: 'tuning'; selected: Tuning}
  | {name: 'tempo'; problem?: string}
  | {name: 'time'; selected: string}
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

const withChord = (chord: Chord | null, steps: number, settings: Settings) => {
  const [transposed] = transposeChords([chord], steps);
  return {
    chord,
    shape: transposed && startShape(transposed, settings),
    picked: false,
  };
};

/** The chord to play, before transposing. */
const wantedChord = (card: Card) => card.instead ?? card.chord;

/** A card with the usual shape for its chord. */
const withUsualShape = (card: Card, steps: number, settings: Settings) => ({
  ...card,
  ...withChord(wantedChord(card), steps, settings),
  chord: card.chord,
});

/** Chord diagrams and other help with chords. Starts again whenever `run` changes. */
function Chords({
  run,
  home,
  onRead,
  onWriting,
}: {
  run: number;
  /** Goes up to show all chords again. */
  home: number;
  onRead: (selection: Selection | null) => void;
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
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
    onRead(null);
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
          'The settings for this note, such as the instrument and the tuning, could not be read. These are the usual shapes for a guitar in standard tuning without a capo.';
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
        onRead(read);
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, [onRead]);

  // The view may stay mounted between uses, so start again on each press.
  useEffect(() => {
    open();
  }, [open, run]);

  useEffect(() => {
    setScreen(old =>
      old.name === 'working' || old.name === 'failed' ? old : {name: 'chords'},
    );
  }, [home]);

  // The words of lines that Maestro took for lyrics.
  const lyrics =
    selection.current?.allWords.filter(
      word => !cards.some(card => card.word === word),
    ) ?? [];

  const readLyricsAsChords = () =>
    setCards(
      selection.current!.allWords.map(
        word =>
          cards.find(card => card.word === word) ?? {
            word,
            ...withChord(word.chord, semitones, settings.current),
            unsure: word.unsure,
            leftOut: false,
          },
      ),
    );

  // The chord of each card, as it will be in the note.
  const chords = transposeChords(cards.map(wantedChord), semitones);
  // Whether names in the note have to be replaced.
  const hasNewNames =
    semitones !== 0 || cards.some(card => card.instead && !card.leftOut);
  const newChords = cards.flatMap(
    ({word, shape, leftOut, instead}, index): NewChord[] => {
      const chord = chords[index];
      const old = semitones === 0 && !instead ? null : word.strokes;
      return chord && !leftOut
        ? [{name: chord.name, box: word.box, shape, old}]
        : [];
    },
  );
  const hasDiagrams = newChords.some(chord => chord.shape);
  const instrument = instrumentOf(settings.current);
  const tempo = tempoOf(settings.current);
  const timeSignature = timeSignatureOf(settings.current);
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

  /** Runs something that writes into the note, and then closes Maestro. */
  const writeWith = async (
    action: (target: Target) => Promise<void>,
    text: string,
    back: Extract<Screen, {problem?: string}>,
  ) => {
    const id = ++task.current;
    const {target} = selection.current!;
    setScreen({name: 'working', text});
    onWriting(true);
    await afterRedraw();
    try {
      await ensurePermission(
        FILE_WRITE,
        'Maestro needs this to write into your note.',
      );
      await action(target);
    } catch (e) {
      if (id === task.current) {
        setScreen({...back, problem: message(e)});
        onWriting(false);
      }
      return;
    }
    if (id === task.current) {
      await close();
    }
  };

  const write = (
    list: NewChord[],
    text: string,
    back: Extract<Screen, {problem?: string}> = {name: 'chords'},
  ) =>
    writeWith(
      async target => {
        await writeChords(list, target);
        if (semitones !== 0 && chosen) {
          try {
            await saveKey(target.notePath, chosen);
          } catch (e) {
            // The chords are in the note, so this is no reason to try again.
            console.warn('Saving the transposed key failed', e);
          }
        }
      },
      text,
      back,
    );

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

  const chooseInstrument = async (selected: Instrument) => {
    if (selected === instrument) {
      setScreen({name: 'chords'});
      return;
    }
    await changeShapes(
      'instrument',
      () => saveInstrument(selection.current!.target.notePath, selected),
      withInstrument(settings.current, selected),
    );
  };

  const chooseTuning = async (tuning: Tuning) => {
    if (isSameTuning(tuning, tuningOf(settings.current))) {
      setScreen({name: 'chords'});
      return;
    }
    await changeShapes(
      'tuning',
      () =>
        saveTuning(
          selection.current!.target.notePath,
          tuning,
          settings.current,
        ),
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
    await changeShapes(
      'capo',
      () =>
        saveCapo(selection.current!.target.notePath, fret, settings.current),
      withCapo(settings.current, fret),
    );
  };

  /** Changes something that all shapes depend on. */
  const changeShapes = async (
    what: 'instrument' | 'tuning' | 'capo',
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
    setCards(cards.map(card => withUsualShape(card, semitones, next)));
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
      cards.map(card => withUsualShape(card, selected, settings.current)),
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
  const chooseTempo = async (selected: number | null) => {
    const id = ++task.current;
    let problem: string | undefined;
    try {
      await saveTempo(selection.current!.target.notePath, selected);
    } catch (e) {
      console.warn('Saving the tempo failed', e);
      problem =
        'The tempo could not be saved for this note. It is used only until you close Maestro.';
    }
    if (id === task.current) {
      settings.current = withTempo(settings.current, selected);
      setScreen({name: 'chords', problem});
    }
  };

  /** Null removes the time signature. */
  const chooseTimeSignature = async (selected: string | null) => {
    const id = ++task.current;
    let problem: string | undefined;
    try {
      await saveTimeSignature(selection.current!.target.notePath, selected);
    } catch (e) {
      console.warn('Saving the time signature failed', e);
      problem =
        'The time signature could not be saved for this note. It is used only until you close Maestro.';
    }
    if (id === task.current) {
      settings.current = withTimeSignature(settings.current, selected);
      setScreen({name: 'chords', problem});
    }
  };

  // Where the tempo can go: over the first of the chords that are in the note.
  const chordsInNote = cards.flatMap(({word, chord, shape}) =>
    chord && shape ? [{name: chord.name, box: word.box, shape}] : [],
  );
  const insertTempo = (entered: number) =>
    writeWith(
      async target => {
        await writeTempo(entered, timeSignature, chordsInNote, target);
        try {
          await saveTempo(target.notePath, entered);
        } catch (e) {
          // It is in the note, so this is no reason to try again.
          console.warn('Saving the tempo failed', e);
        }
      },
      'Writing the tempo…',
      {name: 'tempo'},
    );

  const openIdeas = (kind: IdeasScreen['kind'], index: number) => {
    const chord = kind === 'next' ? chords[index]! : cards[index].chord!;
    const key = chosen ?? guesses[0] ?? guessKeys([chord])[0];
    const find = kind === 'next' ? nextChords : substitutes;
    setScreen({name: 'ideas', kind, index, groups: find(chord, key, song)});
  };

  /** Writes a chord after the last one. */
  const addIdea = (
    screenOfIdea: Extract<Screen, {name: 'idea'}>,
    withDiagram: boolean,
  ) => {
    const {idea, shape, from} = screenOfIdea;
    const {box, strokes} = cards[from.index].word;
    const lineStart = Math.min(...cards.map(card => card.word.box.left));
    write(
      [
        {
          name: idea.chord.name,
          box,
          shape: withDiagram ? shape : null,
          old: null,
          after: {strokes, lineStart},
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
      change(index, {
        ...changes,
        instead: undefined,
        unsure: false,
        leftOut: false,
      });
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
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {renderScreen()}
    </ScrollView>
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
              {cards[index].instead && (
                <Button
                  label={`Go back to ${
                    transposeChords([cards[index].chord], semitones)[0]!.name
                  }`}
                  onPress={() =>
                    change(index, {
                      ...withChord(
                        cards[index].chord,
                        semitones,
                        settings.current,
                      ),
                      instead: undefined,
                    })
                  }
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
                label="Use this instrument"
                onPress={() => chooseInstrument(selected)}
              />
              <Button
                label="Back"
                onPress={() => setScreen({name: 'chords'})}
              />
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
              Maestro remembers it for this note and shows it with the chords.
              When you write the tempo into the note, the time signature goes in
              front of it.
            </Text>
            <View style={styles.buttons}>
              <Button
                label="Use this time signature"
                onPress={() => chooseTimeSignature(selected)}
              />
              {timeSignature !== null && (
                <Button
                  label="Remove the time signature"
                  onPress={() => chooseTimeSignature(null)}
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
      case 'tempo': {
        const {problem} = screen;
        const canInsert = !hasNewNames && chordsInNote.length > 0;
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
              {'Maestro remembers the tempo for this note and shows it with the chords. ' +
                (canInsert
                  ? `It can also write ${
                      timeSignature ? `${timeSignature} and the tempo` : 'it'
                    } over the first chord you selected. A tempo that is already there stays, so erase that first.`
                  : hasNewNames
                  ? 'To write it into the note, replace the names of the changed chords first.'
                  : 'To write it into the note, select a chord.')}
            </Text>
            <View style={styles.buttons}>
              <Button
                label="Use this tempo"
                onPress={() => enterTempo(chooseTempo)}
              />
              {canInsert && (
                <Button
                  label="Write it into the note"
                  onPress={() => enterTempo(insertTempo)}
                />
              )}
              {tempo !== null && (
                <Button
                  label="Remove the tempo"
                  onPress={() => chooseTempo(null)}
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
        const moved = transposeChords(cards.map(wantedChord), selected);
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
              {instrument.drone
                ? ' Raise the short string by as many frets, too.'
                : ''}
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
        const {name} = (kind === 'next' ? chords[index] : cards[index].chord)!;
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
        const isNext = from.kind === 'next';
        const old = (isNext ? chords[from.index] : cards[from.index].chord)!
          .name;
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
                : 'This does not change your note yet. You can change other chords, too, and then replace the names together.'}
            </Text>
            {problem && <Text style={styles.text}>{problem}</Text>}
            <View style={styles.buttons}>
              {isNext ? (
                <Button
                  label={`Add ${name}`}
                  onPress={() => addIdea(screen, false)}
                />
              ) : (
                <Button
                  label={`Use ${name}`}
                  onPress={() =>
                    change(from.index, {
                      instead: idea.chord,
                      shape,
                      picked: false,
                      leftOut: false,
                    })
                  }
                />
              )}
              {isNext && shape && (
                <Button
                  label="Add it with a diagram"
                  onPress={() => addIdea(screen, true)}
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
              {cards.length > 0
                ? 'Check the chords. Tap one to change its shape, correct it or leave it out.'
                : 'There are no chord names in the selection.'}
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
            {lyrics.length > 0 && (
              <View style={styles.row}>
                <Text style={[styles.text, styles.lineText]}>
                  Maestro took some of the lines for lyrics and left them out.
                </Text>
                <Button
                  label="Read them as chords"
                  onPress={readLyricsAsChords}
                />
              </View>
            )}
            {hasNewNames && (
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
              {!hasNewNames && hasDiagrams && (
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
              {hasNewNames && newChords.length > 0 && (
                <Button
                  label="Replace names"
                  onPress={() =>
                    write(
                      newChords
                        .filter(chord => chord.old)
                        .map(chord => ({...chord, shape: null})),
                      'Replacing the names…',
                    )
                  }
                />
              )}
              {hasNewNames && hasDiagrams && (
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
              {!hasNewNames && lastIndex >= 0 && (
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
                label={tempo === null ? 'Set the tempo' : `Tempo: ${tempo} BPM`}
                onPress={() => {
                  setInput(String(tempo ?? DEFAULT_TEMPO));
                  setScreen({name: 'tempo'});
                }}
              />
              <Button
                label={
                  timeSignature === null
                    ? 'Set the time signature'
                    : `Time signature: ${timeSignature}`
                }
                onPress={() =>
                  setScreen({
                    name: 'time',
                    selected: timeSignature ?? TIME_SIGNATURES[0],
                  })
                }
              />
              <Button
                label={`Instrument: ${instrument.name}`}
                onPress={() =>
                  setScreen({name: 'instrument', selected: instrument})
                }
              />
              <Button
                label={`Tuning: ${tuningName(
                  tuningOf(settings.current),
                  instrument,
                )}`}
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

export default App;
