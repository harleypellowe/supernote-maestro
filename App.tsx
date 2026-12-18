import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Keyboard, Text, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {goBackIn, ToolPage} from './src/back';
import {DataView} from './src/DataView';
import {
  ChordsView,
  chordsInNote,
  withChord,
  type KnownChords,
} from './src/ChordsView';
import {saveTempo, timeSignatureOf, titleOf} from './src/defaults';
import {
  draftStore,
  EMPTY_DRAFT,
  parseChords,
  songLinesOf,
  type Draft,
} from './src/draft';
import {writeTempo} from './src/insert';
import {openNotePath, readSelection, type Selection} from './src/lasso';
import {LYRIC_TOOLS, LyricsView} from './src/LyricsView';
import {ensurePermission, FILE_WRITE} from './src/permissions';
import {sequenceStore} from './src/sequenceStore';
import {SequencesView} from './src/SequencesView';
import {loadMisreads} from './src/misreads';
import {readSettings, type Settings} from './src/settings';
import {SongSettingsView} from './src/SongSettingsView';
import {PerformanceView} from './src/PerformanceView';
import {SongsView} from './src/SongsView';
import {Support} from './src/Support';
import {Tiles, type Tile} from './src/Tiles';
import {Scroll} from './src/Scroll';
import {message} from './src/sdk';
import {
  afterRedraw,
  Button,
  closeSafely,
  Corner,
  Credits,
  styles,
  Tabs,
} from './src/ui';

// The button in the toolbar of the note. Those in the lasso toolbar have other numbers.
const TOOLBAR_BUTTON = 303;
// If the host sends no button press, Bard opens anyway.
const PRESS_WAIT_MS = 1000;

type Panel = 'about' | 'support';

/** Bard looks the same for all buttons. What is selected decides what the tools work on. */
function App(): React.JSX.Element {
  const [press, setPress] = useState<{
    /** True if there has to be a selection. */
    isFromLasso: boolean;
    count: number;
  } | null>(null);
  // Of the song in the open note.
  const [title, setTitle] = useState<string | null>(null);
  // A screen over the tools, which stay as they are.
  const [panel, setPanel] = useState<Panel | null>(null);
  // Why Bard did not close.
  const [problem, setProblem] = useState<string | null>(null);
  // Goes up when saved data is deleted, so that the tools read again and do not save it back.
  const [deletions, setDeletions] = useState(0);
  useEffect(() => {
    let count = 0;
    // The SDK passes on a press that came before the listener, so this also gets the first.
    const subscription = PluginManager.registerButtonListener({
      onButtonPress: event => {
        setPanel(null);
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

  /** Opens a panel, or closes it if it is open. */
  const toggle = (name: Panel) => {
    Keyboard.dismiss();
    setPanel(open => (open === name ? null : name));
  };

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
          {title ? `Bard: ${title}` : 'Bard'}
        </Text>
        <Corner label="?" name="Support" onPress={() => toggle('support')} />
        <Corner label="i" name="About Bard" onPress={() => toggle('about')} />
        <Corner label="×" name="Close Bard" onPress={leave} />
      </View>
      {problem && <Text style={styles.text}>{problem}</Text>}
      {panel && (
        <>
          <View style={styles.row}>
            <Button label="← Back" onPress={() => setPanel(null)} />
            <Text style={styles.chord}>
              {panel === 'support' ? 'Support' : 'About Bard'}
            </Text>
          </View>
          <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
            {panel === 'support' ? (
              <Support />
            ) : (
              <>
                <Text style={styles.title}>Saved data</Text>
                <DataView onDeleted={() => setDeletions(n => n + 1)} />
                <Text style={styles.title}>Credits</Text>
                <Credits />
              </>
            )}
          </Scroll>
        </>
      )}
      {/* The view may stay mounted between uses, so start again on each press. */}
      {press && (
        <View style={panel ? styles.hidden : styles.page}>
          <Tools
            key={`${press.count}-${deletions}`}
            isFromLasso={press.isFromLasso}
            onTitle={setTitle}
          />
        </View>
      )}
    </View>
  );
}

const TABS = ['Text', 'Music'] as const;
type Tab = (typeof TABS)[number];
type Tool =
  | (typeof LYRIC_TOOLS)[number]
  | 'settings'
  | 'chords'
  | 'sequences'
  | 'songs'
  | 'performance';

const TILES: Record<Tab, Tile<Tool>[]> = {
  Text: [
    {
      tool: 'lyrics',
      title: 'My text',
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
      title: 'Sections',
      image: require('./assets/tiles/sequences.png'),
    },
    {
      tool: 'songs',
      title: 'Songs',
      image: require('./assets/tiles/songs.png'),
    },
    {
      tool: 'performance',
      title: 'Perform',
      image: require('./assets/tiles/performance.png'),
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
  return isMusic ? 'Music' : 'Text';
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
  // A song that Songs asks Perform to open.
  const [performRequest, setPerformRequest] = useState<{
    songId: string;
  } | null>(null);
  const [opening, setOpening] = useState<Opening>({name: 'working'});
  const [tab, setTab] = useState<Tab>('Text');
  // The tools that led to the open one of each tab, which is the last. Without any, the tab
  // shows its tiles.
  const [paths, setPaths] = useState<Record<Tab, readonly Tool[]>>({
    Text: [],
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
      'Bard needs this to write into your note.',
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
          What you typed could not be saved. Bard tries again with the next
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
            tool={paths.Text[paths.Text.length - 1] ?? null}
            isShown={tab === 'Text'}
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
        <ChordsView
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
          onOpenSections={() => show('sequences')}
          onPerform={songId => {
            setPerformRequest({songId});
            show('performance');
          }}
        />
      ))}
      {page('performance', () => (
        <PerformanceView
          notePath={notePath}
          settings={settings}
          onSettings={setSettings}
          isShown={tool === 'performance'}
          onOpen={show}
          request={performRequest}
        />
      ))}
    </>
  );
}

export default App;
