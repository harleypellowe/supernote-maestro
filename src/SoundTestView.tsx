import React, {useEffect, useRef, useState} from 'react';
import {NativeModules, StyleSheet, Text, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {Scroll} from './Scroll';
import {Button, styles, Toggle, useBeforeClose} from './ui';

// A test for the device, before the Performance tool is built: can a plugin play sound through
// Bluetooth, how steady is it, can e-ink show the beat, and can the screen be kept on.

interface BardSound {
  outputs(): Promise<Record<string, unknown>>;
  start(options: {
    bpm: number;
    beatsPerBar: number;
    leadInMs: number;
  }): Promise<number>;
  stop(): Promise<void>;
  status(): Promise<Record<string, unknown> | null>;
  keepAwake(isOn: boolean): Promise<Record<string, unknown>>;
}

type Look = 'boxes' | 'number';

/** Above this, e-ink may not show each beat in time. 160 kept up on the Manta, 200 did not. */
const FASTEST_VISIBLE_BPM = 160;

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
  const [isSound, setIsSound] = useState(true);
  const [isVisual, setIsVisual] = useState(true);
  const [leadInMs, setLeadInMs] = useState(250);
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

  // Bard's × button: the screen can stay mounted after it, so unmounting does not stop the sound.
  useBeforeClose(async () => {
    await stop();
    await sound?.keepAwake(false).catch(() => {});
  });
  // What PluginHost says about the plugin, such as the screen going away (3, Stop), however it
  // was closed. The docs give 0 to 5, but not when each comes.
  const [lifeStates, setLifeStates] = useState<string[]>([]);
  const latestStop = useRef(stop);
  latestStop.current = stop;
  useEffect(() => {
    const subscription = PluginManager.registerPluginLifeListener({
      onMsg: (msg: {state?: number} | null) => {
        const state = msg?.state;
        const time = new Date().toTimeString().slice(0, 8);
        setLifeStates(states => [...states, `${state} at ${time}`]);
        if (typeof state === 'number' && state >= 3) {
          latestStop.current();
          sound?.keepAwake(false).catch(() => {});
        }
      },
    });
    return () => subscription.remove();
  }, []);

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
      if (isSound) {
        startMs = await sound!.start({bpm, beatsPerBar, leadInMs});
        if (isDelayed) {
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
    if (!isVisual) {
      return;
    }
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
      {isVisual && bpm > FASTEST_VISIBLE_BPM && (
        <Text style={styles.text}>
          Above {FASTEST_VISIBLE_BPM} BPM, the screen may not keep up with the
          sound.
        </Text>
      )}
      <View style={local.beats}>
        {!isVisual ? (
          <Text style={styles.text}>Beat not shown</Text>
        ) : look === 'boxes' ? (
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
      <Toggle<string>
        title="Sound"
        options={[
          {label: 'On', value: 'on'},
          {label: 'Off', value: 'off'},
        ]}
        selected={isSound ? 'on' : 'off'}
        onSelect={value => setIsSound(value === 'on')}
      />
      <Toggle<string>
        title="Beat"
        options={[
          {label: 'Shown', value: 'on'},
          {label: 'Hidden', value: 'off'},
        ]}
        selected={isVisual ? 'on' : 'off'}
        onSelect={value => setIsVisual(value === 'on')}
      />
      <Toggle<number>
        title="Silence"
        options={[0, 125, 250, 500].map(value => ({
          label: `${value} ms`,
          value,
        }))}
        selected={leadInMs}
        onSelect={setLeadInMs}
      />
      <Toggle<number>
        title="Tempo"
        options={[60, 120, 160, 170, 180, 190, 200].map(value => ({
          label: `${value}`,
          value,
        }))}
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
      <Text style={[styles.text, styles.strong]}>Plugin states seen</Text>
      <Text style={styles.text}>
        {lifeStates.length > 0 ? lifeStates.join(', ') : 'none'}
      </Text>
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
