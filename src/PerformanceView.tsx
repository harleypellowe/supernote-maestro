import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {outline, type Song} from './arrangement';
import {useBack} from './back';
import {
  diagramsOf,
  type DiagramPlace,
  isBeatShown,
  isSoundOn,
  saveBeat,
  saveDiagrams,
  saveScrollLevel,
  saveSound,
  scrollLevelOf,
  tempoOf,
  timeSignatureOf,
  withDiagrams,
  withScrollLevel,
} from './defaults';
import {DiagramView} from './DiagramView';
import {
  barsText,
  chordsOverLyrics,
  detailsOf,
  partsOf,
  sheetOf,
  type Sheet,
  type SheetLine,
  SAME_CHORD,
} from './exportSong';
import {changeClicks, keepAwake, startClicks, stopClicks} from './metronome';
import {
  beatAt,
  diagramChords,
  FASTEST_VISIBLE_BPM,
  hasChords,
  lineSeconds,
  nextBarAt,
  nextStep,
  patternOf,
  scheduleOf,
  withPattern,
  type Schedule,
  chordCount,
  partShapes,
} from './performance';
import {Scroll} from './Scroll';
import type {Shape} from './shapes';
import {sequenceStore} from './sequenceStore';
import {DEFAULT_TIME_SIGNATURE, type Sequence} from './sequence';
import {message} from './sdk';
import {ALL_NOTES, readSettings, type Settings} from './settings';
import {songStore} from './songStore';
import {afterRedraw, Button, styles, useBeforeClose} from './ui';

/** The tools that Performance can send the user to. */
export type PerformanceLink = 'songs' | 'settings';

type Screen =
  | {name: 'working'}
  | {name: 'failed'; text: string}
  | {name: 'none'}
  | {name: 'list'}
  | {name: 'song'; id: string};

/** The silence before the first click, as in BardSoundPackage.kt. Also without the sound. */
const LEAD_IN_MS = 175;

/** Plays a song of the note: its lead sheet, which can scroll by itself, and a metronome. */
export function PerformanceView({
  notePath,
  settings,
  onSettings,
  isShown,
  onOpen,
  request,
}: {
  notePath: string;
  /** Of the note. */
  settings: Settings;
  onSettings: (settings: Settings) => void;
  /** The songs may have changed whenever this becomes true. */
  isShown: boolean;
  onOpen: (tool: PerformanceLink) => void;
  /** A song to open, from Songs. A new object each time, also for the same song. */
  request?: {songId: string} | null;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'working'});
  // The song to open once the songs are read.
  const wanted = useRef<string | null>(request?.songId ?? null);
  const lastRequest = useRef(request);
  if (request !== lastRequest.current) {
    lastRequest.current = request;
    wanted.current = request?.songId ?? null;
  }
  const [songs, setSongs] = useState<Song[]>([]);
  const [sequences, setSequences] = useState<Sequence[]>([]);
  // The settings for all notes, for the sound and the beat on the screen.
  const [shared, setShared] = useState<Settings>(new Map());
  const task = useRef(0);

  const load = useCallback(async () => {
    const id = ++task.current;
    setScreen(old => (old.name === 'failed' ? {name: 'working'} : old));
    await afterRedraw();
    try {
      const saved = await songStore.load(notePath);
      const {items} = await sequenceStore.load(notePath);
      let common: Settings = new Map();
      try {
        common = await readSettings(ALL_NOTES);
      } catch (e) {
        // The sound is on and the beat shown, as at first.
        console.warn('Reading the settings for all notes failed', e);
      }
      if (id !== task.current) {
        return;
      }
      setSongs(saved.items);
      setSequences(items);
      setShared(common);
      const asked = wanted.current;
      wanted.current = null;
      setScreen(old => {
        if (saved.items.length === 0) {
          return {name: 'none'};
        }
        if (asked && saved.items.some(song => song.id === asked)) {
          return {name: 'song', id: asked};
        }
        if (
          old.name === 'song' &&
          saved.items.some(song => song.id === old.id)
        ) {
          return old;
        }
        return saved.items.length === 1
          ? {name: 'song', id: saved.items[0].id}
          : {name: 'list'};
      });
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, [notePath]);

  useEffect(() => {
    if (isShown) {
      load();
    }
  }, [load, isShown]);

  useBack(
    screen.name === 'song' && songs.length > 1
      ? () => setScreen({name: 'list'})
      : null,
  );

  const changeShared = (name: 'sound' | 'beat', isOn: boolean) => {
    const changed = new Map(shared);
    const value =
      name === 'sound' ? (isOn ? null : 'off') : isOn ? null : 'hidden';
    if (value === null) {
      changed.delete(name);
    } else {
      changed.set(name, value);
    }
    setShared(changed);
    (name === 'sound' ? saveSound(isOn) : saveBeat(isOn)).catch(e =>
      console.warn('Saving a setting for all notes failed', e),
    );
  };

  switch (screen.name) {
    case 'working':
      return <Text style={styles.text}>Reading the songs…</Text>;
    case 'failed':
      return (
        <View style={styles.content}>
          <Text style={styles.text}>{screen.text}</Text>
          <View style={styles.row}>
            <Button label="Try again" primary onPress={load} />
          </View>
        </View>
      );
    case 'none':
      return (
        <View style={styles.content}>
          <Text style={styles.text}>Make a song</Text>
          <View style={styles.row}>
            <Button label="Songs" primary onPress={() => onOpen('songs')} />
          </View>
        </View>
      );
    case 'list':
      return (
        <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
          <Text style={styles.text}>Which song do you want to play?</Text>
          {songs.map(song => (
            <View key={song.id} style={own.choice}>
              <Button
                label={song.name}
                onPress={() => setScreen({name: 'song', id: song.id})}
              />
              <Text style={styles.text}>{outline(song, sequences)}</Text>
            </View>
          ))}
        </Scroll>
      );
    case 'song': {
      const song = songs.find(({id}) => id === screen.id)!;
      return (
        <Stage
          key={song.id}
          notePath={notePath}
          song={song}
          sequences={sequences}
          settings={settings}
          onSettings={onSettings}
          isSoundOn={isSoundOn(shared)}
          onSound={isOn => changeShared('sound', isOn)}
          isBeatShown={isBeatShown(shared)}
          onBeat={isOn => changeShared('beat', isOn)}
          isShown={isShown}
          onOpen={onOpen}
        />
      );
    }
  }
}

/** A line of the sheet, with what is needed to time it. */
interface StageLine {
  line: SheetLine;
  /** The first line of a section has its name. */
  heading: string | null;
  timeSignature: string;
  /** For each chord that the line names, in order. */
  shapes: (Shape | null)[];
}

function linesOf(
  sheet: Sheet,
  parts: Sequence[],
  settings: Settings,
): StageLine[] {
  return sheet.sections.flatMap((section, s) => {
    // The lines name the chords of their part in the order of its bars.
    const shapes = parts[s] ? partShapes(parts[s], settings) : [];
    let next = 0;
    return section.lines.map((line, i) => ({
      line,
      shapes: shapes.slice(next, (next += chordCount(line))),
      heading:
        i === 0
          ? `${section.name}${
              section.timeSignature ? ` (${section.timeSignature})` : ''
            }`
          : null,
      timeSignature: parts[s]?.timeSignature ?? DEFAULT_TIME_SIGNATURE,
    }));
  });
}

function Stage({
  notePath,
  song,
  sequences,
  settings,
  onSettings,
  isSoundOn: isSound,
  onSound,
  isBeatShown: isBeat,
  onBeat,
  isShown,
  onOpen,
}: {
  notePath: string;
  song: Song;
  sequences: Sequence[];
  settings: Settings;
  onSettings: (settings: Settings) => void;
  isSoundOn: boolean;
  onSound: (isOn: boolean) => void;
  isBeatShown: boolean;
  onBeat: (isOn: boolean) => void;
  isShown: boolean;
  onOpen: (tool: PerformanceLink) => void;
}): React.JSX.Element {
  const made = useMemo(() => {
    try {
      const parts = partsOf(song, sequences);
      const sheet = sheetOf(song, sequences, settings);
      return {
        parts,
        sheet,
        lines: linesOf(sheet, parts, settings),
        diagrams: diagramChords(parts, settings),
        hasChords: hasChords(parts),
      };
    } catch (e) {
      return {problem: message(e)};
    }
  }, [song, sequences, settings]);

  const tempo = tempoOf(settings);
  const canClick = tempo !== null && timeSignatureOf(settings) !== null;
  const [level, setLevel] = useState(() => scrollLevelOf(settings, song.id));
  const [isScrolling, setIsScrolling] = useState(false);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [problem, setProblem] = useState('');
  // The line being played while the sheet scrolls, which has a mark beside it.
  const [playing, setPlaying] = useState<number | null>(null);
  // Of the sheet, so that the last line can scroll up to the top.
  const [sheetHeight, setSheetHeight] = useState(0);
  const [timeSignature, setTimeSignature] = useState(
    () => made.lines?.[0]?.timeSignature || DEFAULT_TIME_SIGNATURE,
  );

  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  const ys = useRef<number[]>([]);
  const current = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSchedule = useRef<Schedule | null>(null);
  latestSchedule.current = schedule;
  // Goes up with every start and stop of the metronome, so that late answers are ignored.
  const run = useRef(0);
  // For the timers, which outlive the screen they were made on.
  const latestTimeSignature = useRef(timeSignature);
  latestTimeSignature.current = timeSignature;
  const latestSound = useRef(isSound);
  latestSound.current = isSound;
  // Whether the user moves the sheet, and not the scrolling.
  const isDragged = useRef(false);

  const lines = made.lines ?? [];
  const place: DiagramPlace =
    diagramsOf(settings, song.id) ?? (made.hasChords ? 'top' : 'off');

  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const firstInView = () => {
    const index = ys.current.findIndex(y => y >= offset.current - 1);
    if (index >= 0) {
      return index;
    }
    // Past the last line, or before the lines were measured.
    return ys.current.length > 0 ? Math.max(0, lines.length - 1) : 0;
  };

  /** The metronome follows the section of the line being played. */
  const follow = async (index: number) => {
    const next = lines[index]?.timeSignature;
    if (!next || next === latestTimeSignature.current) {
      return;
    }
    latestTimeSignature.current = next;
    setTimeSignature(next);
    const running = latestSchedule.current;
    if (!running) {
      return;
    }
    const thisRun = run.current;
    const pattern = patternOf(next);
    let at: number | null = null;
    try {
      at = latestSound.current
        ? await changeClicks(pattern)
        : nextBarAt(running, Date.now());
    } catch (e) {
      setProblem(message(e));
    }
    if (at !== null && thisRun === run.current && latestSchedule.current) {
      setSchedule(withPattern(latestSchedule.current, at, pattern));
    }
  };

  // Scrolls on by a step after each, until the end.
  const scrollFrom = (index: number, at: number) => {
    clearTimer();
    current.current = index;
    if (index >= lines.length || tempo === null || at === 0) {
      setIsScrolling(false);
      setPlaying(null);
      return;
    }
    setPlaying(index);
    const seconds = lines.map(({line, timeSignature: ts}) =>
      lineSeconds(line.barCount, ts, tempo, at),
    );
    const step = nextStep(seconds, index);
    timer.current = setTimeout(() => {
      const next = index + step.count;
      // One line stays above the one being played.
      const y = ys.current[Math.max(0, next - 1)];
      if (next < lines.length && y !== undefined) {
        isDragged.current = false;
        scroll.current?.scrollTo({y, animated: false});
      }
      follow(next);
      scrollFrom(next, at);
    }, step.seconds * 1000);
  };

  // The speed only changes the speed. Start starts the scrolling.
  const chooseLevel = (chosen: number) => {
    setLevel(chosen);
    if (chosen !== level) {
      onSettings(withScrollLevel(settings, song.id, chosen));
      saveScrollLevel(notePath, song.id, chosen).catch(e =>
        console.warn('Saving the scroll speed failed', e),
      );
    }
    if (isScrolling) {
      // From the line being played, at the new speed, or not at all.
      scrollFrom(current.current, chosen);
    }
  };

  // After the user moved the sheet, it goes on from there.
  const afterDrag = () => {
    if (!isDragged.current) {
      return;
    }
    const index = firstInView();
    follow(index);
    if (isScrolling) {
      scrollFrom(index, level);
    }
  };

  const startMetronome = async (withSound: boolean) => {
    if (tempo === null) {
      return;
    }
    const thisRun = ++run.current;
    setProblem('');
    const pattern = patternOf(timeSignature);
    let startMs = Date.now() + LEAD_IN_MS;
    if (withSound) {
      try {
        startMs = await startClicks(tempo, pattern);
      } catch (e) {
        // The beat on the screen still helps.
        setProblem(message(e));
      }
    }
    if (thisRun === run.current) {
      setSchedule(scheduleOf(tempo, startMs, pattern));
    }
  };

  const stopMetronome = () => {
    run.current++;
    setSchedule(null);
    stopClicks();
  };

  const stopAll = () => {
    clearTimer();
    setIsScrolling(false);
    setPlaying(null);
    stopMetronome();
  };
  const latestStop = useRef(stopAll);
  latestStop.current = stopAll;

  // However Bard is closed or the tool is left, nothing goes on playing. Closing does not
  // unmount this screen.
  useBeforeClose(() => latestStop.current());
  useEffect(() => {
    if (!isShown) {
      latestStop.current();
    }
  }, [isShown]);
  useEffect(() => {
    const subscription = PluginManager.registerPluginLifeListener({
      // 3 and above: the screen is gone (stopped, unmounted or destroyed).
      onMsg: (msg: {state?: number} | null) => {
        if (typeof msg?.state === 'number' && msg.state >= 3) {
          latestStop.current();
        }
      },
    });
    return () => {
      subscription.remove();
      clearTimer();
      stopClicks();
    };
  }, []);

  // The screen stays on while something runs.
  const isRunning = isScrolling || schedule !== null;
  const wasRunning = useRef(false);
  useEffect(() => {
    if (isRunning !== wasRunning.current) {
      wasRunning.current = isRunning;
      keepAwake(isRunning);
    }
  }, [isRunning]);
  useEffect(
    () => () => {
      if (wasRunning.current) {
        keepAwake(false);
      }
    },
    [],
  );

  const willScroll = tempo !== null && level > 0;
  const canMetronome = canClick && (isSound || isBeat);

  /** Starts what is on: the scrolling, the metronome, or both. */
  const start = () => {
    if (!willScroll && !canMetronome) {
      setProblem(
        canClick
          ? 'Choose a speed, or turn on the sound or the beat.'
          : 'Choose a speed.',
      );
      return;
    }
    setProblem('');
    if (willScroll) {
      setIsScrolling(true);
      scrollFrom(firstInView(), level);
    }
    if (canMetronome) {
      startMetronome(isSound);
    }
  };

  // While something runs, the switches take effect at once.
  const toggleSound = (isOn: boolean) => {
    onSound(isOn);
    if (!isRunning || !canClick) {
      return;
    }
    if (isOn || isBeat) {
      startMetronome(isOn);
    } else {
      stopMetronome();
    }
  };

  const toggleBeat = (isOn: boolean) => {
    onBeat(isOn);
    if (!isRunning || !canClick) {
      return;
    }
    if (!isOn && !isSound) {
      stopMetronome();
    } else if (isOn && !schedule) {
      startMetronome(isSound);
    }
  };

  const placeDiagrams = (chosen: DiagramPlace) => {
    onSettings(withDiagrams(settings, song.id, chosen));
    saveDiagrams(notePath, song.id, chosen).catch(e =>
      console.warn('Saving the diagrams choice failed', e),
    );
  };

  if (made.problem !== undefined || !made.sheet) {
    return <Text style={styles.text}>{made.problem}</Text>;
  }
  const {sheet} = made;
  const diagrams = made.diagrams ?? [];

  const hint = (
    <View style={own.hint}>
      <Text style={[styles.text, own.fill]}>
        Set the tempo and time signature
      </Text>
      <Button label="Song settings" onPress={() => onOpen('settings')} />
    </View>
  );

  return (
    <View style={own.stage}>
      <View style={own.controls}>
        {tempo === null ? (
          hint
        ) : (
          <>
            <View style={own.top}>
              <Pressable
                accessibilityRole="button"
                style={own.start}
                onPress={isRunning ? stopAll : start}>
                <Text style={own.startText}>
                  {isRunning ? 'Stop' : 'Start'}
                </Text>
              </Pressable>
              <Text style={[styles.title, own.fill]}>
                {`${tempo} BPM · ${timeSignature}`}
              </Text>
            </View>
            {!isRunning && (
              <Switch
                label="Speed"
                options={SPEEDS}
                selected={level}
                onSelect={chooseLevel}
              />
            )}
          </>
        )}
        {tempo !== null && !canClick && hint}
        {/* While the song plays, the sheet gets the room of the settings. */}
        {!isRunning && (
          <View style={own.switches}>
            {canClick && (
              <>
                <Switch
                  label="Sound"
                  options={ON_OFF}
                  selected={isSound}
                  onSelect={toggleSound}
                />
                <Switch
                  label="Beat"
                  options={SHOWN_HIDDEN}
                  selected={isBeat}
                  onSelect={toggleBeat}
                />
              </>
            )}
            {diagrams.length > 0 && (
              <Switch
                label="Diagrams"
                options={PLACES}
                selected={place}
                onSelect={placeDiagrams}
              />
            )}
          </View>
        )}
        {!isRunning && canClick && isBeat && tempo > FASTEST_VISIBLE_BPM && (
          <Text style={styles.text}>
            Above {FASTEST_VISIBLE_BPM} BPM, the screen may not keep up with the
            sound.
          </Text>
        )}
        {isBeat && schedule && (
          <BeatBoxes
            schedule={schedule}
            beats={patternOf(timeSignature).length}
          />
        )}
        {problem !== '' && <Text style={styles.text}>{problem}</Text>}
        {place === 'top' && diagrams.length > 0 && (
          <DiagramStrip diagrams={diagrams} />
        )}
      </View>
      <Scroll
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={[
          own.sheet,
          // The last line can come up to the top.
          {paddingBottom: Math.max(0, sheetHeight - 120)},
        ]}
        onLayout={event => setSheetHeight(event.nativeEvent.layout.height)}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          offset.current = event.nativeEvent.contentOffset.y;
        }}
        onScrollBeginDrag={() => {
          isDragged.current = true;
          clearTimer();
        }}
        onScrollEndDrag={afterDrag}
        onMomentumScrollEnd={() => {
          afterDrag();
          isDragged.current = false;
        }}>
        <Text style={styles.title}>{sheet.title}</Text>
        {sheet.subtitle && <Text style={styles.text}>{sheet.subtitle}</Text>}
        {/* The tempo and time signature are in the controls. */}
        {detailsOf({...sheet, tempo: null, timeSignature: null}).map(detail => (
          <Text key={detail} style={styles.text}>
            {detail}
          </Text>
        ))}
        {lines.map(({line, heading, shapes}, i) => (
          <View
            key={i}
            style={[own.line, heading ? own.first : undefined]}
            onLayout={event => {
              ys.current[i] = event.nativeEvent.layout.y;
            }}>
            {heading && (
              <Text style={[styles.text, styles.strong]}>{heading}</Text>
            )}
            <View>
              {i === playing && (
                <View
                  style={own.mark}
                  accessibilityLabel="The line being played"
                />
              )}
              {place === 'chords' && shapes.some(Boolean) ? (
                <ShapedLine line={line} shapes={shapes} />
              ) : (
                <LineText line={line} />
              )}
            </View>
          </View>
        ))}
      </Scroll>
    </View>
  );
}

const SPEEDS = ['Off', '½', '¾', '1', '1¼', '1½'].map((label, value) => ({
  label,
  value,
  name: value === 0 ? 'Off' : `${label} times the tempo`,
}));
const ON_OFF = [
  {label: 'On', value: true},
  {label: 'Off', value: false},
];
const PLACES: {label: string; value: DiagramPlace; name: string}[] = [
  {label: 'Off', value: 'off', name: 'Off'},
  {label: 'At top', value: 'top', name: 'At the top'},
  {label: 'Under chords', value: 'chords', name: 'Under each chord'},
];
const SHOWN_HIDDEN = [
  {label: 'Shown', value: true},
  {label: 'Hidden', value: false},
];

/** A row of options with its label right before it, so that it is clear which it belongs to. */
function Switch<T extends number | boolean | string>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: {label: string; value: T; name?: string}[];
  selected: T;
  onSelect: (value: T) => void;
}): React.JSX.Element {
  return (
    <View style={own.switch}>
      <Text style={[styles.text, styles.strong]}>{label}</Text>
      <View accessibilityRole="radiogroup" style={own.segments}>
        {options.map((option, i) => {
          const isSelected = option.value === selected;
          return (
            <Pressable
              key={String(option.value)}
              accessibilityRole="radio"
              accessibilityLabel={`${label}: ${option.name ?? option.label}`}
              accessibilityState={{checked: isSelected}}
              style={[
                own.segment,
                i > 0 && own.nextSegment,
                isSelected && styles.picked,
              ]}
              onPress={() => onSelect(option.value)}>
              <Text style={[styles.text, isSelected && styles.picked]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The diagrams in one row, which can be moved sideways if they do not all fit. */
function DiagramStrip({
  diagrams,
}: {
  diagrams: {name: string; shape: Shape}[];
}): React.JSX.Element {
  const [width, setWidth] = useState(0);
  const [content, setContent] = useState(0);
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={own.diagrams}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={size => setContent(size)}>
        {diagrams.map(({name, shape}) => (
          <View key={`${name} ${shape.join()}`} style={own.diagram}>
            <Text style={[styles.text, styles.strong]}>{name}</Text>
            <DiagramView shape={shape} />
          </View>
        ))}
      </ScrollView>
      {width > 0 && content > width + 1 && (
        <Text style={[styles.text, own.more]}>Swipe for more chords</Text>
      )}
    </View>
  );
}

function LineText({line}: {line: SheetLine}): React.JSX.Element {
  if (line.kind === 'bars') {
    return <Text style={[own.mono, own.chords]}>{barsText(line.bars)}</Text>;
  }
  const [chords, lyrics] = line.segments.some(segment => segment.chord)
    ? chordsOverLyrics(line.segments)
    : ['', line.segments.map(segment => segment.text).join('')];
  return (
    <>
      {chords.trim() !== '' && (
        <Text style={[own.mono, own.chords]}>{chords}</Text>
      )}
      <Text style={own.mono}>{lyrics}</Text>
    </>
  );
}

/** A line with a diagram under each chord name. */
function ShapedLine({
  line,
  shapes,
}: {
  line: SheetLine;
  shapes: (Shape | null)[];
}): React.JSX.Element {
  let next = 0;
  const diagramOf = () => {
    const shape = shapes[next++];
    return shape ? <DiagramView shape={shape} /> : null;
  };
  if (line.kind === 'bars') {
    return (
      <View style={own.shapedBars}>
        {line.bars.map((chords, b) => (
          <View key={b} style={own.shapedBar}>
            {chords.length === 0 ? (
              <Text style={[own.mono, own.chords]}>{SAME_CHORD}</Text>
            ) : (
              chords.map((name, c) => (
                <View key={c} style={own.shapedChord}>
                  <Text style={[own.mono, own.chords]}>{name}</Text>
                  {diagramOf()}
                </View>
              ))
            )}
          </View>
        ))}
      </View>
    );
  }
  // Each chord starts a column, with the lyrics until the next chord under its diagram.
  const columns: {chord: string | null; text: string}[] = [];
  for (const segment of line.segments) {
    if (segment.chord || columns.length === 0) {
      columns.push({chord: segment.chord, text: segment.text});
    } else {
      columns[columns.length - 1].text += segment.text;
    }
  }
  return (
    <View style={own.shapedLine}>
      {columns.map((column, i) => (
        <View
          key={i}
          style={[own.shapedColumn, column.chord ? own.shapedChord : null]}>
          <View>
            <Text style={[own.mono, own.chords]}>{column.chord ?? ' '}</Text>
            {column.chord ? diagramOf() : null}
          </View>
          <Text style={own.mono}>{column.text}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The beats of the bar, with the one being played in black. Only this redraws on each beat, so
 * that the e-ink screen keeps up.
 */
const BeatBoxes = memo(function BeatBoxes({
  schedule,
  beats,
}: {
  schedule: Schedule | null;
  beats: number;
}): React.JSX.Element {
  const [beat, setBeat] = useState({beat: -1, beats});
  useEffect(() => {
    if (!schedule) {
      setBeat({beat: -1, beats});
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = Date.now();
      const at = beatAt(schedule, now);
      setBeat({beat: at.beat, beats: at.beats});
      timer = setTimeout(tick, Math.max(0, at.nextAtMs - Date.now()));
    };
    tick();
    return () => clearTimeout(timer);
  }, [schedule, beats]);
  return (
    <View
      style={own.beats}
      accessibilityLabel={beat.beat < 0 ? 'Beat' : `Beat ${beat.beat + 1}`}>
      {Array.from({length: beat.beats}, (_, i) => (
        <View
          key={i}
          style={[own.box, i === 0 && own.one, i === beat.beat && own.on]}>
          <Text
            style={[
              own.digit,
              i === 0 && styles.strong,
              i === beat.beat && own.onText,
            ]}>
            {i + 1}
          </Text>
        </View>
      ))}
    </View>
  );
});

const own = StyleSheet.create({
  stage: {flex: 1, gap: 16},
  controls: {
    gap: 16,
    borderBottomWidth: 2,
    borderColor: '#000000',
    paddingBottom: 12,
  },
  top: {flexDirection: 'row', alignItems: 'center', gap: 24},
  start: {
    minWidth: 200,
    minHeight: 80,
    paddingHorizontal: 32,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startText: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
    color: '#ffffff',
  },
  hint: {flexDirection: 'row', alignItems: 'center', gap: 16},
  switches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 40,
    rowGap: 12,
  },
  switch: {flexDirection: 'row', alignItems: 'center', gap: 10},
  segments: {flexDirection: 'row', borderWidth: 2, borderColor: '#000000'},
  segment: {
    minHeight: 52,
    minWidth: 56,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nextSegment: {borderLeftWidth: 2, borderColor: '#000000'},
  more: {textAlign: 'right'},
  line: {paddingLeft: 24},
  mark: {
    position: 'absolute',
    left: -24,
    top: 2,
    bottom: 2,
    width: 8,
    backgroundColor: '#000000',
  },
  fill: {flex: 1},
  choice: {gap: 4},
  sheet: {gap: 4},
  first: {marginTop: 20},
  // Each diagram has room for a fret number at its side, so a small gap is enough.
  diagrams: {flexDirection: 'row', gap: 8},
  diagram: {alignItems: 'center'},
  mono: {
    fontFamily: 'monospace',
    fontSize: 20,
    lineHeight: 28,
    color: '#000000',
  },
  chords: {fontWeight: '700'},
  beats: {flexDirection: 'row', gap: 8},
  shapedLine: {flexDirection: 'row', flexWrap: 'wrap', rowGap: 16},
  // Lyrics at the bottom, so that they stay on one line when a column has no diagram.
  shapedColumn: {justifyContent: 'space-between'},
  shapedChord: {paddingRight: 8},
  shapedBars: {flexDirection: 'row', flexWrap: 'wrap', rowGap: 16},
  shapedBar: {
    flexDirection: 'row',
    borderLeftWidth: 2,
    borderRightWidth: 2,
    marginRight: -2,
    borderColor: '#000000',
    paddingLeft: 12,
    paddingRight: 4,
    minWidth: 60,
  },
  box: {
    width: 56,
    height: 56,
    borderWidth: 2,
    borderColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  one: {borderWidth: 5},
  on: {backgroundColor: '#000000'},
  digit: {fontSize: 24, color: '#000000'},
  onText: {color: '#ffffff'},
});
