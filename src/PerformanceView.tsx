import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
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
} from './performance';
import {Scroll} from './Scroll';
import {sequenceStore} from './sequenceStore';
import {DEFAULT_TIME_SIGNATURE, type Sequence} from './sequence';
import {message} from './sdk';
import {ALL_NOTES, readSettings, type Settings} from './settings';
import {songStore} from './songStore';
import {afterRedraw, Button, styles, Toggle, useBeforeClose} from './ui';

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
}: {
  notePath: string;
  /** Of the note. */
  settings: Settings;
  onSettings: (settings: Settings) => void;
  /** The songs may have changed whenever this becomes true. */
  isShown: boolean;
  onOpen: (tool: PerformanceLink) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'working'});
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
      setScreen(old => {
        if (saved.items.length === 0) {
          return {name: 'none'};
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
}

function linesOf(sheet: Sheet, parts: Sequence[]): StageLine[] {
  return sheet.sections.flatMap((section, s) =>
    section.lines.map((line, i) => ({
      line,
      heading:
        i === 0
          ? `${section.name}${
              section.timeSignature ? ` (${section.timeSignature})` : ''
            }`
          : null,
      timeSignature: parts[s]?.timeSignature ?? DEFAULT_TIME_SIGNATURE,
    })),
  );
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
        lines: linesOf(sheet, parts),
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
  const showDiagrams = diagramsOf(settings, song.id) ?? made.hasChords === true;

  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const firstInView = () => {
    const index = ys.current.findIndex(y => y >= offset.current - 1);
    return index < 0 ? Math.max(0, lines.length - 1) : index;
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
      return;
    }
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

  const chooseLevel = (chosen: number) => {
    setLevel(chosen);
    if (chosen !== level) {
      onSettings(withScrollLevel(settings, song.id, chosen));
      saveScrollLevel(notePath, song.id, chosen).catch(e =>
        console.warn('Saving the scroll speed failed', e),
      );
    }
    if (chosen === 0) {
      clearTimer();
      setIsScrolling(false);
      return;
    }
    setIsScrolling(true);
    scrollFrom(isScrolling ? current.current : firstInView(), chosen);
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

  const toggleSound = (isOn: boolean) => {
    onSound(isOn);
    if (schedule) {
      startMetronome(isOn);
    }
  };

  const toggleDiagrams = () => {
    const isOn = !showDiagrams;
    onSettings(withDiagrams(settings, song.id, isOn));
    saveDiagrams(notePath, song.id, isOn).catch(e =>
      console.warn('Saving the diagrams choice failed', e),
    );
  };

  if (made.problem !== undefined || !made.sheet) {
    return <Text style={styles.text}>{made.problem}</Text>;
  }
  const {sheet} = made;
  const diagrams = made.diagrams ?? [];

  const hint = (
    <View style={styles.row}>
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
          <Toggle<number>
            title="Scroll"
            options={[0, 1, 2, 3, 4, 5].map(value => ({
              label: String(value),
              value,
            }))}
            selected={level}
            onSelect={chooseLevel}
          />
        )}
        {tempo !== null && level > 0 && !isScrolling && (
          <Text style={styles.text}>Tap a speed to start scrolling.</Text>
        )}
        {!canClick ? (
          tempo !== null && hint
        ) : (
          <>
            <View style={own.wrap}>
              {schedule ? (
                <Button label="Stop" primary onPress={stopMetronome} />
              ) : (
                <Button
                  label="Start"
                  primary
                  onPress={() => startMetronome(isSound)}
                />
              )}
              <Toggle<string>
                title="Sound"
                options={[
                  {label: 'On', value: 'on'},
                  {label: 'Off', value: 'off'},
                ]}
                selected={isSound ? 'on' : 'off'}
                onSelect={value => toggleSound(value === 'on')}
              />
              <Toggle<string>
                title="Beat"
                options={[
                  {label: 'Shown', value: 'on'},
                  {label: 'Hidden', value: 'off'},
                ]}
                selected={isBeat ? 'on' : 'off'}
                onSelect={value => onBeat(value === 'on')}
              />
            </View>
            {isBeat && tempo > FASTEST_VISIBLE_BPM && (
              <Text style={styles.text}>
                Above {FASTEST_VISIBLE_BPM} BPM, the screen may not keep up with
                the sound.
              </Text>
            )}
            {isBeat && (
              <BeatBoxes
                schedule={schedule}
                beats={patternOf(timeSignature).length}
              />
            )}
          </>
        )}
        <View style={own.wrap}>
          <Text style={[styles.text, own.fill]}>
            {[tempo !== null && `${tempo} BPM`, timeSignature]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {diagrams.length > 0 && (
            <Button
              label={showDiagrams ? 'Hide diagrams' : 'Show diagrams'}
              onPress={toggleDiagrams}
            />
          )}
        </View>
        {problem !== '' && <Text style={styles.text}>{problem}</Text>}
      </View>
      <Scroll
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={own.sheet}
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
        {detailsOf(sheet).map(detail => (
          <Text key={detail} style={styles.text}>
            {detail}
          </Text>
        ))}
        {showDiagrams && (
          <View style={own.diagrams}>
            {diagrams.map(({name, shape}) => (
              <View key={name} style={own.diagram}>
                <Text style={[styles.text, styles.strong]}>{name}</Text>
                <DiagramView shape={shape} />
              </View>
            ))}
          </View>
        )}
        {lines.map(({line, heading}, i) => (
          <View
            key={i}
            style={heading ? own.first : undefined}
            onLayout={event => {
              ys.current[i] = event.nativeEvent.layout.y;
            }}>
            {heading && (
              <Text style={[styles.text, styles.strong]}>{heading}</Text>
            )}
            <LineText line={line} />
          </View>
        ))}
      </Scroll>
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
    gap: 12,
    borderBottomWidth: 2,
    borderColor: '#000000',
    paddingBottom: 12,
  },
  wrap: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16},
  fill: {flex: 1},
  choice: {gap: 4},
  sheet: {gap: 4, paddingBottom: 400},
  first: {marginTop: 20},
  diagrams: {flexDirection: 'row', flexWrap: 'wrap', gap: 16},
  diagram: {alignItems: 'center'},
  mono: {
    fontFamily: 'monospace',
    fontSize: 20,
    lineHeight: 28,
    color: '#000000',
  },
  chords: {fontWeight: '700'},
  beats: {flexDirection: 'row', gap: 8},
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
