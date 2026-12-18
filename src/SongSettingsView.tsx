import React, {useEffect, useRef, useState} from 'react';
import {Pressable, Text} from 'react-native';
import {useBack} from './back';
import type {Chord} from './chord';
import {
  capoOf,
  chosenKey,
  instrumentOf,
  tempoOf,
  timeSignatureOf,
  titleOf,
  tuningOf,
} from './defaults';
import {guessKeys, keyName, moveKey, signatureOf} from './key';
import {SettingEditor, type SettingName} from './SettingEditor';
import type {Settings} from './settings';
import {tuningName} from './tuning';
import {Scroll} from './Scroll';
import {message} from './sdk';
import {afterRedraw, close, styles} from './ui';

/** What belongs to the whole song, for all tools. */
export function SongSettingsView({
  notePath,
  settings,
  onChange,
  song,
  semitones,
  onWriteTempo,
  onWriting,
}: {
  notePath: string;
  settings: Settings;
  /** Called with the new settings once they are saved. */
  onChange: (settings: Settings) => void;
  /** The chords that Maestro knows, to suggest a key and a capo. */
  song: Chord[];
  /** How far they are transposed, but not in the note yet. */
  semitones: number;
  /** Writes the tempo into the note, if there is a chord to write it over. */
  onWriteTempo?: (tempo: number) => Promise<void>;
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [open, setOpen] = useState<SettingName | null>(null);
  const [problem, setProblem] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  // The tempo that could not be written, and why.
  const [failed, setFailed] = useState<{tempo: number; problem: string}>();
  useBack(open ? () => show(null) : null);
  // So that a write that ends later does not close Maestro after it was opened again.
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const show = (name: SettingName | null) => {
    setFailed(undefined);
    setOpen(name);
  };

  const write = async (tempo: number) => {
    setIsBusy(true);
    onWriting(true);
    await afterRedraw();
    try {
      await onWriteTempo!(tempo);
    } catch (e) {
      if (isMounted.current) {
        setFailed({tempo, problem: message(e)});
        setIsBusy(false);
        onWriting(false);
      }
      return;
    }
    if (isMounted.current) {
      await close();
    }
  };

  if (isBusy) {
    return <Text style={styles.text}>Writing the tempo…</Text>;
  }

  if (open) {
    return (
      <Scroll
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <SettingEditor
          // It starts again with the reason if writing failed.
          key={failed?.problem}
          name={open}
          notePath={notePath}
          settings={settings}
          song={song}
          semitones={semitones}
          onWriteTempo={onWriteTempo && write}
          tempo={failed?.tempo}
          problem={failed?.problem}
          onDone={(next, text) => {
            if (next) {
              onChange(next);
            }
            setProblem(text);
            show(null);
          }}
        />
      </Scroll>
    );
  }

  const written = chosenKey(settings);
  const key = written && moveKey(written, semitones);
  const [guess] = guessKeys(song);
  const tempo = tempoOf(settings);
  const capo = capoOf(settings);
  const instrument = instrumentOf(settings);
  const rows: [SettingName, string, string][] = [
    ['title', 'Title', titleOf(settings) ?? 'Not set'],
    ['tempo', 'Tempo', tempo === null ? 'Not set' : `${tempo} BPM`],
    [
      'key',
      'Key signature',
      key
        ? `${keyName(key, song)}, ${signatureOf(key, song)}`
        : guess
        ? `Not set. Your chords suggest ${keyName(guess, song)}`
        : 'Not set',
    ],
    ['time', 'Time signature', timeSignatureOf(settings) ?? 'Not set'],
    ['instrument', 'Instrument', instrument.name],
    ['tuning', 'Tuning', tuningName(tuningOf(settings), instrument)],
    ['capo', 'Capo', capo > 0 ? `Fret ${capo}` : 'No capo'],
  ];
  return (
    <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
      <Text style={styles.text}>
        These are for the whole song, and Maestro remembers them for this note.
        Tap one to change it.
      </Text>
      {problem && <Text style={styles.text}>{problem}</Text>}
      {rows.map(([name, label, value]) => (
        <Pressable
          key={name}
          accessibilityRole="button"
          style={styles.line}
          onPress={() => show(name)}>
          <Text style={[styles.text, styles.strong, styles.settingName]}>
            {label}
          </Text>
          <Text style={[styles.text, styles.lineText]}>{value}</Text>
        </Pressable>
      ))}
    </Scroll>
  );
}
