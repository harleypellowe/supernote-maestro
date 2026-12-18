import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {FileUtils} from 'sn-plugin-lib';
import {useBack} from './back';
import type {Song} from './arrangement';
import {
  FORMATS,
  freeName,
  planExport,
  writeExport,
  type ExportPlan,
  type Format,
} from './exportFile';
import type {Sequence} from './sequence';
import type {Settings} from './settings';
import {Scroll} from './Scroll';
import {message} from './sdk';
import {afterRedraw, Button, styles} from './ui';

type Screen =
  | {name: 'options'}
  | {name: 'working'; text: string}
  | {name: 'exists'; plan: ExportPlan}
  | {name: 'saved'; path: string; plan: ExportPlan}
  | {name: 'failed'; text: string};

/** Saves a song as a file in the EXPORT folder. */
export function ExportView(props: {
  song: Song;
  sequences: Sequence[];
  settings: Settings;
  onBack: () => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'options'});
  // False once the user has opened something else.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  // The screen around this one goes back from the options.
  useBack(
    screen.name === 'options' || screen.name === 'working'
      ? null
      : () => setScreen({name: 'options'}),
  );

  /** Shows a text while working, and what went wrong. */
  const work = async (text: string, action: () => Promise<void>) => {
    setScreen({name: 'working', text});
    await afterRedraw();
    try {
      await action();
    } catch (e) {
      if (isOpen.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  };

  const write = (plan: ExportPlan) =>
    work(`Saving ${plan.name}…`, async () => {
      const path = await writeExport(plan);
      if (isOpen.current) {
        setScreen({name: 'saved', path, plan});
      }
    });

  const start = (format: Format) =>
    work('Making the file…', async () => {
      const plan = await planExport(
        format,
        props.song,
        props.sequences,
        props.settings,
      );
      if (!isOpen.current) {
        return;
      }
      if (plan.exists) {
        setScreen({name: 'exists', plan});
      } else {
        await write(plan);
      }
    });

  const show = async (path: string) => {
    try {
      await FileUtils.openFilePath(path);
    } catch (e) {
      console.warn('Opening the file manager failed', e);
      setScreen({
        name: 'failed',
        text: 'The file manager could not be opened. The file is in the EXPORT folder.',
      });
    }
  };

  return (
    <Scroll style={styles.scroll} contentContainerStyle={styles.content}>
      <Text style={styles.chord}>{`Export ${props.song.name}`}</Text>
      {renderScreen()}
    </Scroll>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'options':
        return (
          <>
            <Text style={styles.text}>
              Maestro saves the song as a file in the EXPORT folder of your
              Supernote. From there, you can send it to your computer or a cloud
              drive.
            </Text>
            {FORMATS.map(({format, label, about}) => (
              <View key={format} style={styles.row}>
                <View style={own.format}>
                  <Button
                    label={label}
                    name={`Export as ${label}`}
                    onPress={() => start(format)}
                  />
                </View>
                <Text style={[styles.text, styles.lineText]}>{about}</Text>
              </View>
            ))}
            <View style={styles.buttons}>
              <Button label="Cancel" onPress={props.onBack} />
            </View>
          </>
        );
      case 'working':
        return <Text style={styles.text}>{screen.text}</Text>;
      case 'exists': {
        const {plan} = screen;
        return (
          <>
            <Text style={styles.text}>
              {`The EXPORT folder already has a file called ${plan.name}.`}
            </Text>
            <View style={styles.buttons}>
              <Button label="Replace it" onPress={() => write(plan)} />
              <Button
                primary
                label="Keep both"
                onPress={() =>
                  work('Finding a new name…', async () => {
                    const name = await freeName(plan);
                    await write({...plan, name, exists: false});
                  })
                }
              />
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'options'})}
              />
            </View>
          </>
        );
      }
      case 'saved':
        return (
          <>
            <Text style={styles.text}>
              {`${screen.plan.name} is saved in the EXPORT folder.`}
            </Text>
            <View style={styles.buttons}>
              <Button
                primary
                label="Show the file"
                onPress={() => show(screen.path)}
              />
              <Button
                label="Another format"
                onPress={() => setScreen({name: 'options'})}
              />
              <Button label="Done" onPress={props.onBack} />
            </View>
          </>
        );
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button
                primary
                label="Choose again"
                onPress={() => setScreen({name: 'options'})}
              />
            </View>
          </>
        );
    }
  }
}

const own = StyleSheet.create({
  // As wide as the longest name, so that the descriptions line up.
  format: {width: 176},
});
