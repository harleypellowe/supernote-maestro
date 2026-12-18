import React, {useEffect, useRef, useState} from 'react';
import {NativeModules, StyleSheet, Text, View} from 'react-native';
import {Scroll} from './Scroll';
import {Button, styles, Toggle} from './ui';

// A test for the device, before the Performance tool is built: can a plugin play sound through
// Bluetooth, how steady is it, can e-ink show the beat, and can the screen be kept on.

interface BardSound {
  outputs(): Promise<Record<string, unknown>>;
  start(options: {
    bpm: number;
    beatsPerBar: number;
    engine: Engine;
    usage: Usage;
  }): Promise<number>;
  stop(): Promise<void>;
  status(): Promise<Record<string, unknown> | null>;
  keepAwake(isOn: boolean): Promise<Record<string, unknown>>;
}

type Engine = 'track' | 'tone' | 'none';
type Usage = 'media' | 'sonification';
type Look = 'boxes' | 'number';

const sound = NativeModules.BardSound as BardSound | undefined;

const describe = (value: unknown) =>
  value === null || value === undefined
    ? 'none'
    : Object.entries(value as Record<string, unknown>)
        .map(
          ([key, v]) =>
            `${key}: ${
              typeof v === 'number' ? Math.round(v * 10) / 10 : String(v)
            }`,
        )
        .join('\n');

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Statistics of the screen's beat timer, in ms. */
interface Timing {
  beats: number;
  lateTotal: number;
  lateMost: number;
}

export function SoundTestView({
  isShown,
}: {
  isShown: boolean;
}): React.JSX.Element {
  const [engine, setEngine] = useState<Engine>('track');
  const [usage, setUsage] = useState<Usage>('media');
  const [bpm, setBpm] = useState(120);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [look, setLook] = useState<Look>('boxes');
  // Whether the screen shows the beat later, by the delay that Android reports for the output.
  const [isDelayed, setIsDelayed] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [beat, setBeat] = useState(-1);
  const [outputs, setOutputs] = useState('');
  const [status, setStatus] = useState('');
  const [awake, setAwake] = useState('');
  const [problem, setProblem] = useState('');
  const timing = useRef<Timing>({beats: 0, lateTotal: 0, lateMost: 0});
  const [timingText, setTimingText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const run = useRef(0);

  const stopBeats = () => {
    run.current++;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const stop = async () => {
    stopBeats();
    setIsRunning(false);
    setBeat(-1);
    try {
      await sound?.stop();
    } catch (e) {
      setProblem(errorText(e));
    }
  };

  // Stops when the tool is left or closed, as Performance will.
  useEffect(() => {
    if (!isShown) {
      stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isShown]);
  useEffect(
    () => () => {
      stopBeats();
      sound?.stop().catch(() => {});
      sound?.keepAwake(false).catch(() => {});
    },
    [],
  );

  const readOutputs = async () => {
    try {
      setOutputs(describe(await sound!.outputs()));
    } catch (e) {
      setOutputs(errorText(e));
    }
  };

  const readStatus = async () => {
    try {
      setStatus(describe(await sound!.status()));
    } catch (e) {
      setStatus(errorText(e));
    }
    const {beats, lateTotal, lateMost} = timing.current;
    setTimingText(
      `Screen beats: ${beats}, late on average ${
        beats ? Math.round(lateTotal / beats) : 0
      } ms, at most ${lateMost} ms`,
    );
  };

  const start = async () => {
    setProblem('');
    stopBeats();
    const thisRun = run.current;
    let startMs = Date.now() + 200;
    let delayMs = 0;
    try {
      if (engine !== 'none') {
        startMs = await sound!.start({bpm, beatsPerBar, engine, usage});
        if (isDelayed && engine === 'track') {
          // The stream needs a moment before Android can say how late it is.
          await new Promise(resolve => setTimeout(resolve, 600));
          const now = await sound!.status();
          const latency = now?.latencyMs;
          delayMs = typeof latency === 'number' ? Math.max(0, latency) : 0;
        }
      }
    } catch (e) {
      setProblem(errorText(e));
      return;
    }
    if (thisRun !== run.current) {
      return;
    }
    timing.current = {beats: 0, lateTotal: 0, lateMost: 0};
    setIsRunning(true);
    const period = 60000 / bpm;
    const first = startMs + delayMs;
    const tick = () => {
      if (thisRun !== run.current) {
        return;
      }
      const now = Date.now();
      const n = Math.max(0, Math.floor((now - first) / period));
      const late = now - (first + n * period);
      const t = timing.current;
      t.beats++;
      t.lateTotal += late;
      t.lateMost = Math.max(t.lateMost, Math.round(late));
      setBeat(n % beatsPerBar);
      timer.current = setTimeout(tick, first + (n + 1) * period - Date.now());
    };
    timer.current = setTimeout(tick, Math.max(0, first - Date.now()));
  };

  const keepAwake = async (isOn: boolean) => {
    try {
      setAwake(describe(await sound!.keepAwake(isOn)));
    } catch (e) {
      setAwake(errorText(e));
    }
  };

  if (!sound) {
    return (
      <Text style={styles.text}>
        This copy of Bard was built without the sound module (BardSound).
      </Text>
    );
  }

  return (
    <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={local.beats}>
        {look === 'boxes' ? (
          Array.from({length: beatsPerBar}, (_, i) => (
            <View
              key={i}
              style={[local.box, i === beat && local.on, i === 0 && local.one]}>
              <Text
                style={[
                  local.digit,
                  i === beat && local.onText,
                  i === 0 && local.oneText,
                ]}>
                {i + 1}
              </Text>
            </View>
          ))
        ) : (
          <Text style={[local.big, beat === 0 && local.bigOne]}>
            {beat < 0 ? '–' : beat + 1}
          </Text>
        )}
      </View>
      <View style={styles.row}>
        {isRunning ? (
          <Button label="Stop" primary onPress={stop} />
        ) : (
          <Button label="Start" primary onPress={start} />
        )}
        <Button label="Update numbers" onPress={readStatus} />
      </View>
      <Toggle<Engine>
        title="Sound"
        options={[
          {label: 'A: Stream', value: 'track'},
          {label: 'B: Tones', value: 'tone'},
          {label: 'Off', value: 'none'},
        ]}
        selected={engine}
        onSelect={setEngine}
      />
      <Toggle<Usage>
        title="As"
        options={[
          {label: 'Media', value: 'media'},
          {label: 'Sounds', value: 'sonification'},
        ]}
        selected={usage}
        onSelect={setUsage}
      />
      <Toggle<number>
        title="Tempo"
        options={[60, 120, 200].map(value => ({label: `${value}`, value}))}
        selected={bpm}
        onSelect={setBpm}
      />
      <Toggle<number>
        title="Beats"
        options={[
          {label: '3/4', value: 3},
          {label: '4/4', value: 4},
          {label: '6/8', value: 6},
        ]}
        selected={beatsPerBar}
        onSelect={setBeatsPerBar}
      />
      <Toggle<Look>
        title="Look"
        options={[
          {label: 'Boxes', value: 'boxes'},
          {label: 'Number', value: 'number'},
        ]}
        selected={look}
        onSelect={setLook}
      />
      <Toggle<string>
        title="Delay"
        options={[
          {label: 'None', value: 'none'},
          {label: 'Reported', value: 'reported'},
        ]}
        selected={isDelayed ? 'reported' : 'none'}
        onSelect={value => setIsDelayed(value === 'reported')}
      />
      <Text style={styles.text}>
        Changes take effect at the next Start.
      </Text>
      {problem !== '' && <Text style={styles.text}>Problem: {problem}</Text>}
      <Text style={[styles.text, styles.strong]}>Sound</Text>
      <Text style={styles.text}>{status || 'Tap Update numbers.'}</Text>
      <Text style={styles.text}>{timingText}</Text>
      <View style={styles.row}>
        <Button label="List outputs" onPress={readOutputs} />
      </View>
      <Text style={styles.text}>{outputs}</Text>
      <Text style={[styles.text, styles.strong]}>Keep awake</Text>
      <View style={styles.row}>
        <Button label="On" onPress={() => keepAwake(true)} />
        <Button label="Off" onPress={() => keepAwake(false)} />
      </View>
      <Text style={styles.text}>{awake}</Text>
    </Scroll>
  );
}

const local = StyleSheet.create({
  beats: {
    flexDirection: 'row',
    gap: 16,
    minHeight: 120,
    alignItems: 'center',
  },
  box: {
    width: 96,
    height: 96,
    borderWidth: 2,
    borderColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  one: {borderWidth: 6},
  on: {backgroundColor: '#000000'},
  digit: {fontSize: 44, color: '#000000'},
  oneText: {fontWeight: '700'},
  onText: {color: '#ffffff'},
  big: {fontSize: 96, lineHeight: 112, color: '#000000'},
  bigOne: {fontWeight: '700'},
});
