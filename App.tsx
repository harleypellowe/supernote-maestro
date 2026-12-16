import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
import {
  draftStore,
  EMPTY_DRAFT,
  parseChords,
  songLinesOf,
  type Draft,
} from './src/draft';
import {nextChords, substitutes, type Idea, type IdeaGroup} from './src/ideas';
import {writeChords, writeTempo, type NewChord} from './src/insert';
import {planSheet} from './src/insertChart';
import {InsertView} from './src/InsertView';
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
  openNotePath,
  readSelection,
  type Selection,
  type Target,
  type Word,
} from './src/lasso';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import {readSettings, type Settings} from './src/settings';
import {chordKey, isSame, type Shape} from './src/shapes';
import {transposeChords} from './src/transpose';
import {LYRIC_TABS, LyricsView} from './src/LyricsView';
import {drawChords} from './src/sheet';
import {sequenceStore} from './src/sequenceStore';
import {SequencesView} from './src/SequencesView';
import {SongsView} from './src/SongsView';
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
import {afterRedraw, Button, close, message, styles, Tabs} from './src/ui';

// The button in the toolbar of the note. Those in the lasso toolbar have other numbers.
const TOOLBAR_BUTTON = 303;
// If the host sends no button press, Maestro opens anyway.
const PRESS_WAIT_MS = 1000;
// Where the tempo starts, in beats per minute.
const DEFAULT_TEMPO = 120;

/** Maestro looks the same for all buttons. What is selected decides which tabs there are. */
function App(): React.JSX.Element {
  const [press, setPress] = useState<{
    /** True if there has to be a selection. */
    isFromLasso: boolean;
    count: number;
  } | null>(null);
  useEffect(() => {
    let count = 0;
    // The SDK passes on a press that came before the listener, so this also gets the first.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: event =>
        setPress({isFromLasso: event?.id !== TOOLBAR_BUTTON, count: ++count}),
    });
    const timer = setTimeout(
      () => setPress(last => last ?? {isFromLasso: false, count: ++count}),
      PRESS_WAIT_MS,
    );
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Maestro</Text>
      {/* The view may stay mounted between uses, so start again on each press. */}
      {press && <Tools key={press.count} isFromLasso={press.isFromLasso} />}
    </View>
  );
}

// In the order of writing a song.
const TABS = [...LYRIC_TABS, 'Chords', 'Sequences', 'Songs'] as const;
type Tab = (typeof TABS)[number];

/** The tab that suits the selection best, or else what the note has so far. */
function firstTab(
  selection: Selection | null,
  {chords, lyrics}: Draft,
  hasSequences: boolean,
): Tab {
  if (!selection) {
    return hasSequences
      ? 'Sequences'
      : chords.length > 0 && lyrics.length === 0
      ? 'Chords'
      : 'Lyrics';
  }
  const {lines} = selection;
  return lines.some(line => line.isChords)
    ? 'Chords'
    : lines.length === 1
    ? 'Rhymes'
    : 'Lyrics';
}

type Opening =
  | {name: 'working'}
  | {name: 'failed'; text: string}
  | {
      name: 'tools';
      notePath: string;
      /** Null if nothing is selected. Then the user can type lyrics and chords. */
      selection: Selection | null;
      readingTime: number;
    };

/** Reads the selection once, for all tabs. */
function Tools({isFromLasso}: {isFromLasso: boolean}): React.JSX.Element {
  const [opening, setOpening] = useState<Opening>({name: 'working'});
  const [tab, setTab] = useState<Tab>('Sequences');
  // Tabs do no work until they are opened. After that they stay, so that nothing is lost.
  const [opened, setOpened] = useState<readonly Tab[]>([]);
  // How often the user tapped the tab that was open, to go back to its main screen.
  const [home, setHome] = useState<Record<Tab, number>>({
    Lyrics: 0,
    Rhymes: 0,
    Chords: 0,
    Sequences: 0,
    Songs: 0,
  });
  // What the user typed. It is only used without a selection.
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const latestDraft = useRef(draft);
  const [isUnsaved, setIsUnsaved] = useState(false);
  // Without tabs while writing, so that the same things are not added twice.
  const [isWriting, setIsWriting] = useState(false);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const open = useCallback(async () => {
    const id = ++task.current;
    setOpening({name: 'working'});
    await afterRedraw();
    try {
      const notePath = await openNotePath();
      const start = Date.now();
      const selection = await readSelection(isFromLasso);
      const readingTime = Date.now() - start;
      let saved = EMPTY_DRAFT;
      let hasSequences = false;
      if (!selection) {
        saved = (await draftStore.load(notePath)).items[0] ?? EMPTY_DRAFT;
        hasSequences = (await sequenceStore.load(notePath)).items.length > 0;
      }
      if (id === task.current) {
        const first = firstTab(selection, saved, hasSequences);
        latestDraft.current = saved;
        setDraft(saved);
        setTab(first);
        setOpened([first]);
        setOpening({
          name: 'tools',
          notePath,
          selection,
          readingTime,
        });
      }
    } catch (e) {
      if (id === task.current) {
        setOpening({name: 'failed', text: message(e)});
      }
    }
  }, [isFromLasso]);

  useEffect(() => {
    open();
  }, [open]);

  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  const typedLines = useMemo(() => songLinesOf(draft), [draft]);

  if (opening.name !== 'tools') {
    return (
      <>
        <Text style={styles.text}>
          {opening.name === 'failed'
            ? opening.text
            : isFromLasso
            ? 'Reading your selection…'
            : 'Opening…'}
        </Text>
        <View style={styles.buttons}>
          {opening.name === 'failed' && (
            <Button label="Try again" onPress={open} />
          )}
          <Button label="Close" onPress={close} />
        </View>
      </>
    );
  }

  const show = (name: Tab) => {
    Keyboard.dismiss();
    setTab(name);
    setOpened(old => (old.includes(name) ? old : [...old, name]));
  };
  const onPress = (name: Tab) => {
    if (name === tab) {
      setHome(old => ({...old, [name]: old[name] + 1}));
    }
    show(name);
  };
  const isLyricTab = (name: Tab) => LYRIC_TABS.some(other => other === name);
  const pageStyle = (isShown: boolean) =>
    isShown ? styles.page : styles.hidden;
  const {notePath, selection, readingTime} = opening;
  const type = (changes: Partial<Draft>) => {
    const next = {...latestDraft.current, ...changes};
    latestDraft.current = next;
    setDraft(next);
    draftStore.save(notePath, next).then(
      () => setIsUnsaved(false),
      e => {
        console.warn('Saving what was typed failed', e);
        setIsUnsaved(true);
      },
    );
  };
  return (
    <>
      {!isWriting && (
        <Tabs<Tab> names={TABS} selected={tab} onPress={onPress} />
      )}
      {isUnsaved && (
        <Text style={styles.text}>
          What you typed could not be saved. Maestro tries again with the next
          change.
        </Text>
      )}
      {opened.some(isLyricTab) && (
        <View style={pageStyle(isLyricTab(tab))}>
          <LyricsView
            notePath={notePath}
            selection={selection}
            typed={draft.lyrics}
            onType={lyrics => type({lyrics})}
            readingTime={readingTime}
            tab={tab}
            opened={opened}
            home={home}
            onShow={show}
            onWriting={setIsWriting}
          />
        </View>
      )}
      {opened.includes('Chords') && (
        <View style={pageStyle(tab === 'Chords')}>
          <Chords
            notePath={notePath}
            selection={selection}
            typed={draft.chords}
            onType={chords => type({chords})}
            home={home.Chords}
            onWriting={setIsWriting}
          />
        </View>
      )}
      {opened.includes('Sequences') && (
        <View style={pageStyle(tab === 'Sequences')}>
          <SequencesView
            notePath={notePath}
            found={selection ? selection.songLines : typedLines}
            isTyped={!selection}
            home={home.Sequences}
            onWriting={setIsWriting}
          />
        </View>
      )}
      {opened.includes('Songs') && (
        <View style={pageStyle(tab === 'Songs')}>
          <SongsView
            notePath={notePath}
            isShown={tab === 'Songs'}
            home={home.Songs}
            onWriting={setIsWriting}
          />
        </View>
      )}
    </>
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
  /** For a typed chord: which line it is in. */
  line?: number;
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
  | {name: 'chords'; problem?: string}
  | {name: 'type'; text: string; problem?: string}
  | {name: 'insert'}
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

/** A chord that is not in the note yet. */
const typedCard = (chord: Chord, line: number, settings: Settings): Card => ({
  word: {
    raw: null,
    box: {left: 0, top: 0, right: 0, bottom: 0},
    strokes: [],
    chord,
    unsure: false,
  },
  ...withChord(chord, 0, settings),
  unsure: false,
  leftOut: false,
  line,
});

/** The cards of each line. Those of a selection are all in one. */
function byLine(cards: Card[]): {card: Card; index: number}[][] {
  const lines = new Map<number, {card: Card; index: number}[]>();
  cards.forEach((card, index) => {
    const line = card.line ?? 0;
    lines.set(line, [...(lines.get(line) ?? []), {card, index}]);
  });
  return [...lines.values()];
}

const textsOf = (cards: Card[]) =>
  byLine(cards).map(line => line.map(({card}) => card.chord!.name).join(' '));

/** Chord diagrams and other help with the chords that are selected or typed. */
function Chords({
  notePath,
  selection,
  typed,
  onType,
  home,
  onWriting,
}: {
  notePath: string;
  /** Null if nothing is selected. Then the user can type the chords. */
  selection: Selection | null;
  /** The lines of chords that the user typed before. */
  typed: string[];
  /** Called with the new lines, to save them. */
  onType: (lines: string[]) => void;
  /** Goes up to show all chords again. */
  home: number;
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Looking for ways to play the chords…',
  });
  const [cards, setCards] = useState<Card[]>([]);
  const [semitones, setSemitones] = useState(0);
  const [input, setInput] = useState('');
  const isTyped = !selection;
  // Only those from before this was opened.
  const firstTyped = useRef(typed);
  // Of the open note.
  const settings = useRef<Settings>(new Map());
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  useEffect(() => {
    const open = async () => {
      const id = ++task.current;
      await afterRedraw();
      let saved: Settings = new Map();
      let problem: string | undefined;
      try {
        saved = await readSettings(notePath);
      } catch (e) {
        console.warn('Reading the settings failed', e);
        problem =
          'The settings for this note, such as the instrument and the tuning, could not be read. These are the usual shapes for a guitar in standard tuning without a capo.';
      }
      if (id === task.current) {
        settings.current = saved;
        setCards(
          selection
            ? selection.words.map(word => ({
                word,
                ...withChord(word.chord, 0, saved),
                unsure: word.unsure,
                leftOut: false,
              }))
            : parseChords(firstTyped.current.join('\n')).lines.flatMap(
                (line, i) => line.map(chord => typedCard(chord, i, saved)),
              ),
        );
        setScreen({name: 'chords', problem});
      }
    };
    open();
  }, [notePath, selection]);

  // So that a write that ends later does not close Maestro after it was opened again.
  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  useEffect(() => {
    // What the user is typing stays.
    setScreen(old =>
      old.name === 'working' || old.name === 'type' ? old : {name: 'chords'},
    );
  }, [home]);

  /** Changes the chords. Typed ones are saved, too. */
  const changeCards = (next: Card[]) => {
    setCards(next);
    if (isTyped) {
      onType(textsOf(next));
    }
  };

  const applyTyped = (text: string) => {
    const {lines, unknown} = parseChords(text);
    if (unknown.length > 0) {
      setScreen({
        name: 'type',
        text,
        problem: `Maestro does not know ${unknown
          .map(name => `“${name}”`)
          .join(', ')}. Write chords like Am7, F#m, Bb, Dsus4, Cadd9 or G/B.`,
      });
      return;
    }
    const next = lines.flatMap((line, i) =>
      line.map(chord => typedCard(chord, i, settings.current)),
    );
    // Shapes that were picked stay, as far as the chords are the same.
    changeCards(
      next.map((card, i) =>
        cards[i]?.chord?.name === card.chord!.name
          ? {...cards[i], line: card.line}
          : card,
      ),
    );
    setScreen({name: 'chords'});
  };

  // The words of lines that Maestro took for lyrics.
  const allWords = selection?.allWords ?? [];
  const lyrics = allWords.filter(
    word => !cards.some(card => card.word === word),
  );

  const readLyricsAsChords = () =>
    setCards(
      allWords.map(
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
    if (!selection) {
      return;
    }
    const id = ++task.current;
    setScreen({name: 'working', text});
    onWriting(true);
    await afterRedraw();
    try {
      await ensurePermission(
        FILE_WRITE,
        'Maestro needs this to write into your note.',
      );
      await action(selection.target);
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
            await saveKey(notePath, chosen);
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
    changeCards(
      cards.map((card, i) => (i === index ? {...card, ...changes} : card)),
    );
    setScreen({name: 'chords'});
  };

  const leaveOut = (index: number) => {
    if (isTyped) {
      changeCards(cards.filter((_, i) => i !== index));
      setScreen({name: 'chords'});
    } else {
      change(index, {leftOut: true});
    }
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
          notePath,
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
      () => saveInstrument(notePath, selected),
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
      () => saveTuning(notePath, tuning, settings.current),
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
      () => saveCapo(notePath, fret, settings.current),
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
    if (isTyped) {
      // There are no old names in the note, so these just become the chords.
      const moved = transposeChords(
        cards.map(card => card.chord),
        selected,
      );
      changeCards(
        cards.map((card, i) => ({
          ...card,
          ...withChord(moved[i], 0, settings.current),
        })),
      );
      if (written) {
        await chooseKey(moveKey(written, selected));
      } else {
        setScreen({name: 'chords'});
      }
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
      await saveKey(notePath, key);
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
      await saveTempo(notePath, selected);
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
      await saveTimeSignature(notePath, selected);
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
          await saveTempo(notePath, entered);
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

  /** Adds a typed chord after the last one, and suggests what comes after that. */
  const addTyped = (chord: Chord) => {
    const line = cards[cards.length - 1].line!;
    const nextSong = [...song, chord];
    const key = chosen ?? guessKeys(nextSong)[0];
    changeCards([...cards, typedCard(chord, line, settings.current)]);
    setScreen({
      name: 'ideas',
      kind: 'next',
      index: cards.length,
      groups: nextChords(chord, key, nextSong),
    });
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

  if (screen.name === 'insert') {
    const lines = byLine(cards).map(line =>
      line.map(({card, index}) => ({
        name: chords[index]!.name,
        shape: card.shape,
      })),
    );
    return (
      <InsertView
        name="your chords"
        what="chords"
        hasChords
        planFor={(where, diagrams) =>
          planSheet(
            (width, size) => drawChords(lines, diagrams, width, size),
            where,
            notePath,
          )
        }
        onBack={() => setScreen({name: 'chords'})}
        onWriting={onWriting}
        onDone={close}
      />
    );
  }
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {renderScreen()}
    </ScrollView>
  );

  function renderTyping(text: string, problem?: string) {
    return (
      <>
        <Text style={styles.text}>
          Type your chords with spaces between them, such as C G Am F. You can
          start a new line for each line of the song. Maestro keeps them with
          this note, and can write them into it. For chords that are in the note
          already, lasso them and open Maestro again.
        </Text>
        <TextInput
          style={[styles.input, styles.area]}
          accessibilityLabel="Chords"
          value={text}
          onChangeText={next => setScreen({name: 'type', text: next})}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          cursorColor="#000000"
        />
        {problem && <Text style={styles.text}>{problem}</Text>}
        <View style={styles.buttons}>
          <Button label="Use these chords" onPress={() => applyTyped(text)} />
          {cards.length > 0 ? (
            <Button label="Back" onPress={() => setScreen({name: 'chords'})} />
          ) : (
            <Button label="Close" onPress={close} />
          )}
        </View>
      </>
    );
  }

  function renderScreen() {
    switch (screen.name) {
      case 'insert':
        return null;
      case 'type':
        return renderTyping(screen.text, screen.problem);
      case 'working':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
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
                label={isTyped ? 'Remove it' : 'Leave it out'}
                onPress={() => leaveOut(index)}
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
        const canInsert = !isTyped && !hasNewNames && chordsInNote.length > 0;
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
                  : 'To write it into the note, lasso a chord there and open Maestro again.')}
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
              {isTyped && kind === 'next'
                ? `So far: ${song.map(chord => chord.name).join(' ')}. `
                : ''}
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
              {isTyped
                ? isNext
                  ? `It goes after ${old} in your chords.`
                  : `It takes the place of ${old} in your chords.`
                : isNext
                ? `Maestro writes it after ${old}, or on the next line if there is no room. Undo does not remove it, but it stays selected where possible, so that you can delete it.`
                : 'This does not change your note yet. You can change other chords, too, and then replace the names together.'}
            </Text>
            {problem && <Text style={styles.text}>{problem}</Text>}
            <View style={styles.buttons}>
              {isNext ? (
                <Button
                  label={`Add ${name}`}
                  onPress={() =>
                    isTyped ? addTyped(idea.chord) : addIdea(screen, false)
                  }
                />
              ) : (
                <Button
                  label={`Use ${name}`}
                  onPress={() =>
                    change(from.index, {
                      ...(isTyped
                        ? {chord: idea.chord}
                        : {instead: idea.chord}),
                      shape,
                      picked: false,
                      leftOut: false,
                    })
                  }
                />
              )}
              {isNext && shape && !isTyped && (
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
                label={isTyped ? 'Remove it' : 'Leave it out'}
                onPress={() => leaveOut(index)}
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
        if (isTyped && cards.length === 0) {
          return renderTyping('', screen.problem);
        }
        return (
          <>
            <Text style={styles.text}>
              {isTyped
                ? 'These are the chords you typed. Tap one to change its shape or its name, or to remove it.'
                : cards.length > 0
                ? 'Check the chords. Tap one to change its shape, correct it or leave it out.'
                : 'There are no chord names in the selection.'}
            </Text>
            {byLine(cards).map((line, i) => (
              <View key={i} style={styles.cards}>
                {line.map(({card, index}) => (
                  <Pressable
                    key={index}
                    accessibilityRole="button"
                    style={styles.card}
                    onPress={() => openCard(index)}>
                    {renderCard(
                      card,
                      chords[index],
                      capo ? played[index] : null,
                    )}
                  </Pressable>
                ))}
              </View>
            ))}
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
              {isTyped && cards.length > 0 && (
                <>
                  <Button
                    label="Insert into the note"
                    onPress={() => setScreen({name: 'insert'})}
                  />
                  <Button
                    label="Edit all chords"
                    onPress={() =>
                      setScreen({
                        name: 'type',
                        text: textsOf(cards).join('\n'),
                      })
                    }
                  />
                </>
              )}
              {!isTyped && !hasNewNames && hasDiagrams && (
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
