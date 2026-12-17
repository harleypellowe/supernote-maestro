import React, {useState} from 'react';
import {Pressable, ScrollView, Text, View} from 'react-native';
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
import {Button, close, styles} from './ui';

/** What belongs to the whole song, for all tools. */
export function SongSettingsView({
  notePath,
  settings,
  onChange,
  song,
  semitones,
}: {
  notePath: string;
  settings: Settings;
  /** Called with the new settings once they are saved. */
  onChange: (settings: Settings) => void;
  /** The chords that Maestro knows, to suggest a key and a capo. */
  song: Chord[];
  /** How far they are transposed, but not in the note yet. */
  semitones: number;
}): React.JSX.Element {
  const [open, setOpen] = useState<SettingName | null>(null);
  const [problem, setProblem] = useState<string>();

  if (open) {
    return (
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <SettingEditor
          name={open}
          notePath={notePath}
          settings={settings}
          song={song}
          semitones={semitones}
          onDone={(next, text) => {
            if (next) {
              onChange(next);
            }
            setProblem(text);
            setOpen(null);
          }}
        />
      </ScrollView>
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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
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
          onPress={() => setOpen(name)}>
          <Text style={[styles.text, styles.strong, styles.settingName]}>
            {label}
          </Text>
          <Text style={[styles.text, styles.lineText]}>{value}</Text>
        </Pressable>
      ))}
      <View style={styles.buttons}>
        <Button label="Close" onPress={close} />
      </View>
    </ScrollView>
  );
}
