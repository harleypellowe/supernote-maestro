import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Keyboard, Pressable, Text, TextInput, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {goBackIn, ToolPage, useBack} from './src/back';
import {parseChord, type Chord} from './src/chord';
import {
  capoOf,
  chosenKey,
  defaultShape,
  instrumentOf,
  playedChords,
  saveDefaultShape,
  saveKey,
  saveTempo,
  shapeChoices,
  startShape,
  timeSignatureOf,
  titleOf,
  tuningOf,
  withKey,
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
import {guessKeys, keyName, moveKey, type Key} from './src/key';
import {
  openNotePath,
  readSelection,
  type Selection,
  type Target,
  type Word,
} from './src/lasso';
import {LYRIC_TOOLS, LyricsView} from './src/LyricsView';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import {sequenceStore} from './src/sequenceStore';
import {SequencesView} from './src/SequencesView';
import {learnMisread, loadMisreads, suggestChords} from './src/misreads';
import {readSettings, type Settings} from './src/settings';
import {chordKey, isSame, type Shape} from './src/shapes';
import {drawChords} from './src/sheet';
import {SongSettingsView} from './src/SongSettingsView';
import {SongsView} from './src/SongsView';
import {Tiles, type Tile} from './src/Tiles';
import {transposeChords} from './src/transpose';
import {isSameTuning} from './src/tuning';
import {Scroll} from './src/Scroll';
import {
  afterRedraw,
  arrow,
  Button,
  close,
  closeSafely,
  Corner,
  Credits,
  message,
  styles,
  Tabs,
  useBeforeClose,
} from './src/ui';

// The button in the toolbar of the note. Those in the lasso toolbar have other numbers.
const TOOLBAR_BUTTON = 303;
// If the host sends no button press, Maestro opens anyway.
const PRESS_WAIT_MS = 1000;

/** Maestro looks the same for all buttons. What is selected decides what the tools work on. */
function App(): React.JSX.Element {
  const [press, setPress] = useState<{
    /** True if there has to be a selection. */
    isFromLasso: boolean;
    count: number;
  } | null>(null);
  // Of the song in the open note.
  const [title, setTitle] = useState<string | null>(null);
  const [hasCredits, setHasCredits] = useState(false);
  // Why Maestro did not close.
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let count = 0;
    // The SDK passes on a press that came before the listener, so this also gets the first.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: event => {
        setHasCredits(false);
        setProblem(null);
        setPress({isFromLasso: event?.id !== TOOLBAR_BUTTON, count: ++count});
      },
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

  const leave = async () => {
    setProblem(null);
    try {
      await closeSafely();
    } catch (e) {
      setProblem(message(e));
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, styles.headerTitle]} numberOfLines={1}>
          {title ? `Maestro: ${title}` : 'Maestro'}
        </Text>
        <Corner
          label="i"
          name="Credits"
          onPress={() => {
            Keyboard.dismiss();
            setHasCredits(!hasCredits);
          }}
        />
        <Corner label="×" name="Close Maestro" onPress={leave} />
      </View>
      {problem && <Text style={styles.text}>{problem}</Text>}
      {hasCredits && (
        <>
          <View style={styles.row}>
            <Button label="← Back" onPress={() => setHasCredits(false)} />
            <Text style={styles.chord}>Credits</Text>
          </View>
          <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
            <Credits />
          </Scroll>
        </>
      )}
      {/* The view may stay mounted between uses, so start again on each press. */}
      {press && (
        <View style={hasCredits ? styles.hidden : styles.page}>
          <Tools
            key={press.count}
            isFromLasso={press.isFromLasso}
            onTitle={setTitle}
          />
        </View>
      )}
    </View>
  );
}

const TABS = ['Lyrics', 'Music'] as const;
type Tab = (typeof TABS)[number];
type Tool =
  | (typeof LYRIC_TOOLS)[number]
  | 'settings'
  | 'chords'
  | 'sequences'
  | 'songs';

const TILES: Record<Tab, Tile<Tool>[]> = {
  Lyrics: [
    {
      tool: 'lyrics',
      title: 'My lyrics',
      image: require('./assets/tiles/lyrics.png'),
    },
    {
      tool: 'forms',
      title: 'Forms',
      image: require('./assets/tiles/forms.png'),
    },
    {
      tool: 'rhymes',
      title: 'Rhyming Dictionary',
      image: require('./assets/tiles/rhymes.png'),
    },
    {
      tool: 'thesaurus',
      title: 'Thesaurus',
      image: require('./assets/tiles/thesaurus.png'),
    },
    {
      tool: 'themes',
      title: 'Themes',
      image: require('./assets/tiles/themes.png'),
    },
  ],
  Music: [
    {
      tool: 'settings',
      title: 'Song settings',
      image: require('./assets/tiles/settings.png'),
    },
    {
      tool: 'chords',
      title: 'Chords',
      image: require('./assets/tiles/chords.png'),
    },
    {
      tool: 'sequences',
      title: 'Sequences',
      image: require('./assets/tiles/sequences.png'),
    },
    {
      tool: 'songs',
      title: 'Songs',
      image: require('./assets/tiles/songs.png'),
    },
  ],
};

/** The tab that suits the selection best, or else what the note has so far. */
function firstTab(
  selection: Selection | null,
  {chords, lyrics}: Draft,
  hasSequences: boolean,
): Tab {
  const isMusic = selection
    ? selection.lines.some(line => line.isChords)
    : lyrics.length === 0 && (chords.length > 0 || hasSequences);
  return isMusic ? 'Music' : 'Lyrics';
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
      /** If the settings could not be read. */
      settingsProblem?: string;
    };

/** The chords that all tools know of. */
interface KnownChords {
  song: Chord[];
  /** How far they are transposed, but not in the note yet. */
  semitones: number;
  /** Those that the tempo can go over, or null if that was not looked at yet. */
  inNote: ChordInNote[] | null;
}

type ChordInNote = Parameters<typeof writeTempo>[2][number];

/** The chords that are in the note, with the shapes that were chosen or else the usual ones. */
const chordsInNote = (
  items: {word: Word; chord: Chord | null; shape: Shape | null}[],
) =>
  items.flatMap(({word, chord, shape}): ChordInNote[] =>
    chord && shape ? [{name: chord.name, box: word.box, shape}] : [],
  );

const typedChords = ({chords}: Draft) =>
  parseChords(chords.join('\n')).lines.flat();

/** Reads the selection once, for all tools. */
function Tools({
  isFromLasso,
  onTitle,
}: {
  isFromLasso: boolean;
  onTitle: (title: string | null) => void;
}): React.JSX.Element {
  const [opening, setOpening] = useState<Opening>({name: 'working'});
  const [tab, setTab] = useState<Tab>('Lyrics');
  // The tools that led to the open one of each tab, which is the last. Without any, the tab
  // shows its tiles.
  const [paths, setPaths] = useState<Record<Tab, readonly Tool[]>>({
    Lyrics: [],
    Music: [],
  });
  // Tools do no work until they are opened. After that they stay, so that nothing is lost.
  const [opened, setOpened] = useState<readonly Tool[]>([]);
  // What the user typed. Without a selection, the tools work on it.
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const latestDraft = useRef(draft);
  const [settings, setSettings] = useState<Settings>(new Map());
  const [chords, setChords] = useState<KnownChords>({
    song: [],
    semitones: 0,
    inNote: null,
  });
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
      await loadMisreads();
      const start = Date.now();
      const selection = await readSelection(isFromLasso);
      const readingTime = Date.now() - start;
      const saved = (await draftStore.load(notePath)).items[0] ?? EMPTY_DRAFT;
      const hasSequences =
        !selection && (await sequenceStore.load(notePath)).items.length > 0;
      let savedSettings: Settings = new Map();
      let settingsProblem: string | undefined;
      try {
        savedSettings = await readSettings(notePath);
      } catch (e) {
        console.warn('Reading the settings failed', e);
        settingsProblem =
          'The settings for this note, such as the instrument and the tuning, could not be read. These are the usual shapes for a guitar in standard tuning without a capo.';
      }
      if (id === task.current) {
        latestDraft.current = saved;
        setDraft(saved);
        setSettings(savedSettings);
        setChords({
          song: selection
            ? selection.words.flatMap(word => word.chord ?? [])
            : typedChords(saved),
          semitones: 0,
          inNote: null,
        });
        setTab(firstTab(selection, saved, hasSequences));
        setOpening({
          name: 'tools',
          notePath,
          selection,
          readingTime,
          settingsProblem,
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

  const title = titleOf(settings);
  useEffect(() => onTitle(title), [onTitle, title]);

  const typedLines = useMemo(() => songLinesOf(draft), [draft]);
  // Also those that were typed before something was selected.
  const chordNames = useMemo(
    () => [
      ...new Set(
        [...chords.song, ...typedChords(draft)].map(chord => chord.name),
      ),
    ],
    [chords, draft],
  );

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
            <Button primary label="Try again" onPress={open} />
          )}
        </View>
      </>
    );
  }

  const path = paths[tab];
  const tool = path.length > 0 ? path[path.length - 1] : null;
  const show = (name: Tool) => {
    Keyboard.dismiss();
    setPaths(old => {
      const before = old[tab];
      // A tool that is on the way already is opened by going back to it.
      const at = before.indexOf(name);
      return {
        ...old,
        [tab]: at < 0 ? [...before, name] : before.slice(0, at + 1),
      };
    });
    setOpened(old => (old.includes(name) ? old : [...old, name]));
  };
  const showTiles = () => {
    Keyboard.dismiss();
    setPaths(old => ({...old, [tab]: []}));
  };
  const leaveTool = () => {
    Keyboard.dismiss();
    setPaths(old => ({...old, [tab]: old[tab].slice(0, -1)}));
  };
  /** To the screen before in this tool, the tool before, or the tiles. */
  const goBack = () => {
    Keyboard.dismiss();
    if (tool && !goBackIn(tool)) {
      leaveTool();
    }
  };
  const onPressTab = (name: Tab) => {
    if (name === tab) {
      showTiles();
    } else {
      Keyboard.dismiss();
      setTab(name);
    }
  };
  const isLyricTool = (name: Tool | null) =>
    LYRIC_TOOLS.some(other => other === name);
  const page = (name: Tool, view: () => React.JSX.Element) =>
    opened.includes(name) && (
      <ToolPage name={name} isOpen={name === tool}>
        {view()}
      </ToolPage>
    );
  const {notePath, selection, readingTime, settingsProblem} = opening;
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
  /** Writes the tempo over the first chord of the selection, and remembers it. */
  const insertTempo = async (tempo: number) => {
    const {target, words} = selection!;
    const places =
      chords.inNote ??
      chordsInNote(
        words.map(word => ({word, ...withChord(word.chord, 0, settings)})),
      );
    await ensurePermission(
      FILE_WRITE,
      'Maestro needs this to write into your note.',
    );
    await writeTempo(tempo, timeSignatureOf(settings), places, target);
    try {
      await saveTempo(notePath, tempo);
    } catch (e) {
      // It is in the note, so this is no reason to try again.
      console.warn('Saving the tempo failed', e);
    }
  };
  const hasChordsInNote =
    chords.inNote?.length !== 0 &&
    !!selection?.words.some(word => word.chord !== null);
  return (
    <>
      {!isWriting && (
        <Tabs<Tab> names={TABS} selected={tab} onPress={onPressTab} />
      )}
      {isUnsaved && (
        <Text style={styles.text}>
          What you typed could not be saved. Maestro tries again with the next
          change.
        </Text>
      )}
      {tool && !isWriting && (
        <View style={styles.row}>
          <Button label="← Back" onPress={goBack} />
          <Text style={styles.chord}>
            {TILES[tab].find(tile => tile.tool === tool)!.title}
          </Text>
        </View>
      )}
      {!tool && (
        <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
          <Tiles tiles={TILES[tab]} onPress={show} />
        </Scroll>
      )}
      {opened.some(isLyricTool) && (
        <View style={isLyricTool(tool) ? styles.page : styles.hidden}>
          <LyricsView
            notePath={notePath}
            selection={selection}
            typed={draft.lyrics}
            onType={lyrics => type({lyrics})}
            readingTime={readingTime}
            tool={paths.Lyrics[paths.Lyrics.length - 1] ?? null}
            isShown={tab === 'Lyrics'}
            onShow={show}
            onLeave={leaveTool}
            onWriting={setIsWriting}
          />
        </View>
      )}
      {page('settings', () => (
        <SongSettingsView
          notePath={notePath}
          settings={settings}
          onChange={setSettings}
          song={chords.song}
          semitones={chords.semitones}
          onWriteTempo={hasChordsInNote ? insertTempo : undefined}
          onWriting={setIsWriting}
        />
      ))}
      {page('chords', () => (
        <Chords
          notePath={notePath}
          selection={selection}
          typed={draft.chords}
          onType={lines => type({chords: lines})}
          settings={settings}
          onSettings={setSettings}
          settingsProblem={settingsProblem}
          onChords={setChords}
          onWriting={setIsWriting}
        />
      ))}
      {page('sequences', () => (
        <SequencesView
          notePath={notePath}
          found={selection ? selection.songLines : typedLines}
          isTyped={!selection}
          settings={settings}
          chords={chordNames}
          onWriting={setIsWriting}
        />
      ))}
      {page('songs', () => (
        <SongsView
          notePath={notePath}
          settings={settings}
          isShown={tool === 'songs'}
          onWriting={setIsWriting}
        />
      ))}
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
  | {name: 'transpose'; selected: number}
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
  settings: current,
  onSettings,
  settingsProblem,
  onChords,
  onWriting,
}: {
  notePath: string;
  /** Null if nothing is selected. Then the user can type the chords. */
  selection: Selection | null;
  /** The lines of chords that the user typed before. */
  typed: string[];
  /** Called with the new lines, to save them. */
  onType: (lines: string[]) => void;
  /** Of the open note. Other tools can change them, too. */
  settings: Settings;
  onSettings: (settings: Settings) => void;
  /** If the settings could not be read. */
  settingsProblem?: string;
  /** Called with the chords that are used, if something about them changes. */
  onChords: (chords: KnownChords) => void;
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
  const settings = useRef(current);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  useEffect(() => {
    const open = async () => {
      const id = ++task.current;
      await afterRedraw();
      if (id === task.current) {
        const saved = settings.current;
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
        setScreen({name: 'chords', problem: settingsProblem});
      }
    };
    open();
  }, [notePath, selection, settingsProblem]);

  // So that a write that ends later does not close Maestro after it was opened again.
  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  /** Uses other settings. Shapes that were picked are wrong if all shapes depend on them. */
  const applySettings = (next: Settings) => {
    const before = settings.current;
    settings.current = next;
    if (
      instrumentOf(before) !== instrumentOf(next) ||
      !isSameTuning(tuningOf(before), tuningOf(next)) ||
      capoOf(before) !== capoOf(next)
    ) {
      setCards(old => old.map(card => withUsualShape(card, semitones, next)));
    }
  };
  const apply = useRef(applySettings);
  apply.current = applySettings;
  // Those that were changed in another tool.
  useEffect(() => {
    if (current !== settings.current) {
      apply.current(current);
    }
  }, [current]);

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

  const showChords = () => setScreen({name: 'chords'});
  const isFirstScreen =
    screen.name === 'chords' ||
    screen.name === 'working' ||
    (screen.name === 'type' && cards.length === 0);
  const hasNewText =
    screen.name === 'type' && screen.text.trim() !== textsOf(cards).join('\n');
  useBack(
    isFirstScreen
      ? null
      : () => {
          if (screen.name === 'idea') {
            setScreen(screen.from);
          } else if (screen.name === 'type' && hasNewText) {
            // Only Cancel gives up what was typed.
            applyTyped(screen.text);
          } else {
            showChords();
          }
        },
  );
  // Typed chords that cannot be saved, once the user knows that.
  const refused = useRef<string | null>(null);
  useBeforeClose(() => {
    if (
      screen.name !== 'type' ||
      !hasNewText ||
      refused.current === screen.text
    ) {
      return;
    }
    const {lines, unknown} = parseChords(screen.text);
    if (unknown.length > 0) {
      refused.current = screen.text;
      throw new Error(
        `The chords you typed are not saved, because Maestro does not know ${unknown
          .map(name => `“${name}”`)
          .join(
            ', ',
          )}. Correct them in Chords, or tap × again to close without them.`,
      );
    }
    onType(lines.map(line => line.map(chord => chord.name).join(' ')));
  });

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
  const capo = capoOf(settings.current);
  // The chords to play behind the capo, so that the others sound.
  const played = playedChords(chords, settings.current);
  // The key is the one after transposing, too.
  const song = chords.flatMap((chord, i) =>
    chord && !cards[i].leftOut ? chord : [],
  );
  const isReady = screen.name !== 'working';
  const tell = useRef(() => {});
  tell.current = () =>
    onChords({
      song,
      semitones,
      // Over names that are about to change, nothing can be written yet.
      inNote: isTyped || hasNewNames ? [] : chordsInNote(cards),
    });
  useEffect(() => {
    if (isReady) {
      tell.current();
    }
  }, [cards, semitones, isReady]);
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
    onSettings(next);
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
        await changeKey(moveKey(written, selected));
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

  /** Moves the chosen key along with the typed chords. */
  const changeKey = async (key: Key) => {
    const id = ++task.current;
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
      onSettings(settings.current);
      setScreen({name: 'chords', problem});
    }
  };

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

  const correct = (index: number, text = input) => {
    const chord = parseChord(
      text.trim().charAt(0).toUpperCase() + text.trim().slice(1),
    );
    const changes = withChord(chord, semitones, settings.current);
    if (changes.shape) {
      learnMisread(cards[index].word.raw, chord!.name);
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
        onBack={showChords}
        onWriting={onWriting}
        onDone={close}
      />
    );
  }
  return (
    <Scroll
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {renderScreen()}
    </Scroll>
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
          <Button
            primary
            label="Use these chords"
            onPress={() => applyTyped(text)}
          />
          {cards.length > 0 && <Button label="Cancel" onPress={showChords} />}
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
        return <Text style={styles.text}>{screen.text}</Text>;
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
                primary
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
              <Button label="Cancel" onPress={showChords} />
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
                primary
                label="Use these chords"
                onPress={() => transpose(selected)}
              />
              <Button label="Cancel" onPress={showChords} />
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
                    )}, which is a guess. If it is wrong, set the key in Song settings. `)}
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
              <Button label="Cancel" onPress={() => setScreen(from)} />
            </View>
          </>
        );
      }
      case 'correct': {
        const {index, problem} = screen;
        const {word} = cards[index];
        const ideas =
          word.chord && !word.learned
            ? []
            : suggestChords(
                cards.map(card => card.chord?.name ?? null),
                cards
                  .slice(0, index)
                  .reverse()
                  .find(card => card.chord)?.chord?.name ?? null,
              );
        return (
          <>
            <Text style={styles.text}>
              {word.raw ? `Read as “${word.raw.trim()}”. ` : ''}
              {word.learned
                ? 'Maestro took it for this chord because you corrected it before. '
                : ''}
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
            {ideas.length > 0 && (
              <View style={styles.group}>
                <Text style={styles.text}>
                  Is it one of these? Maestro remembers your choice for your
                  handwriting.
                </Text>
                <View style={styles.keys}>
                  {ideas.map(name => (
                    <Button
                      key={name}
                      label={name}
                      narrow
                      onPress={() => correct(index, name)}
                    />
                  ))}
                </View>
              </View>
            )}
            <View style={styles.buttons}>
              <Button
                primary
                label="Use this chord"
                onPress={() => correct(index)}
              />
              <Button
                label={isTyped ? 'Remove it' : 'Leave it out'}
                onPress={() => leaveOut(index)}
              />
              <Button label="Cancel" onPress={showChords} />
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
                    primary
                    label="Insert into the note"
                    onPress={() => setScreen({name: 'insert'})}
                  />
                </>
              )}
              {!isTyped && !hasNewNames && hasDiagrams && (
                <Button
                  primary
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
                  primary={!hasDiagrams}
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
                  primary
                  label="Replace names and add diagrams"
                  onPress={() =>
                    write(
                      newChords,
                      'Replacing the names and drawing the diagrams…',
                    )
                  }
                />
              )}
            </View>
            <View style={styles.more}>
              {isTyped && cards.length > 0 && (
                <Button
                  label="Edit all chords"
                  onPress={() =>
                    setScreen({
                      name: 'type',
                      text: textsOf(cards).join('\n'),
                    })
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

const distance = (steps: number) => {
  const count = Math.abs(steps);
  return count === 0
    ? 'Not transposed'
    : `${count} ${count === 1 ? 'semitone' : 'semitones'} ${
        steps > 0 ? 'up' : 'down'
      }`;
};

export default App;
