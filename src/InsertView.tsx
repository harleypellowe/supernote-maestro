import React, {useEffect, useRef, useState} from 'react';
import {ScrollView, Text, View} from 'react-native';
import {chartOf, type Diagrams} from './chart';
import {planChart, writeChart, type ChartPlan} from './insertChart';
import type {Sequence} from './sequence';
import type {Settings} from './settings';
import {afterRedraw, Button, message, styles, Toggle} from './ui';

type Screen =
  | {name: 'options'}
  | {name: 'working'; text: string}
  | {name: 'noRoom'; plan: ChartPlan}
  | {name: 'failed'; text: string};

const DIAGRAMS: {label: string; value: Diagrams}[] = [
  {label: 'First time', value: 'first'},
  {label: 'Every time', value: 'all'},
  {label: 'None', value: 'none'},
];

/** Measured on a Manta: about 100 strokes in a second, and a little more. */
const secondsFor = ({pages}: ChartPlan) =>
  Math.ceil((2 + pages.flat().length / 100) / 5) * 5;

/** Asks how to draw a sequence, and writes it into the note. */
export function InsertView(props: {
  sequence: Sequence;
  notePath: string;
  settings: Settings;
  onBack: () => void;
  /** Says when nothing else should be started. */
  onWriting: (isWriting: boolean) => void;
  onDone: () => void;
}): React.JSX.Element {
  const {sequence, notePath, settings, onWriting} = props;
  const [screen, setScreen] = useState<Screen>({name: 'options'});
  const [diagrams, setDiagrams] = useState<Diagrams>('first');
  // False once the user has opened something else.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  /** Shows a text while working, and what went wrong. */
  const work = async (text: string, action: () => Promise<void>) => {
    onWriting(true);
    setScreen({name: 'working', text});
    await afterRedraw();
    try {
      await action();
    } catch (e) {
      if (isOpen.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    } finally {
      if (isOpen.current) {
        onWriting(false);
      }
    }
  };

  const write = async (plan: ChartPlan) => {
    setScreen({
      name: 'working',
      text: `Writing the chart. This takes about ${secondsFor(plan)} seconds…`,
    });
    await afterRedraw();
    // Closing Maestro or opening it again stops what has not started yet.
    if (!isOpen.current) {
      return;
    }
    await writeChart(plan);
    if (isOpen.current) {
      props.onDone();
    }
  };

  const start = (where: 'this' | 'new') =>
    work('Finding a place for the chart…', async () => {
      const plan = await planChart(
        chartOf(sequence, settings),
        diagrams,
        where,
        notePath,
      );
      if (plan.isNew && where === 'this') {
        setScreen({name: 'noRoom', plan});
      } else {
        await write(plan);
      }
    });

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      <Text style={styles.chord}>{`Insert ${sequence.name}`}</Text>
      {renderScreen()}
    </ScrollView>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'options':
        return (
          <>
            <Text style={styles.text}>
              Maestro writes the bars into your note, where nothing else is, or
              on a new page after this one. Supernote cannot undo this, but the
              chart stays selected so that you can move or delete it.
            </Text>
            {sequence.bars.some(bar => bar.chords.length > 0) && (
              <Toggle
                title="Chord diagrams"
                options={DIAGRAMS}
                selected={diagrams}
                onSelect={setDiagrams}
              />
            )}
            <View style={styles.buttons}>
              <Button
                label="Insert on this page"
                onPress={() => start('this')}
              />
              <Button
                label="Insert on a new page"
                onPress={() => start('new')}
              />
              <Button label="Back" onPress={props.onBack} />
            </View>
          </>
        );
      case 'working':
        return <Text style={styles.text}>{screen.text}</Text>;
      case 'noRoom': {
        const {plan} = screen;
        const count = plan.pages.length;
        const pages = count === 1 ? 'a new page' : `${count} new pages`;
        return (
          <>
            <Text style={styles.text}>
              {`This page does not have enough free space. The chart can go on ${pages} after this one.`}
            </Text>
            <View style={styles.buttons}>
              <Button
                label={`Add ${pages}`}
                onPress={() => work('Adding the chart…', () => write(plan))}
              />
              <Button
                label="Back"
                onPress={() => setScreen({name: 'options'})}
              />
            </View>
          </>
        );
      }
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button
                label="Back"
                onPress={() => setScreen({name: 'options'})}
              />
            </View>
          </>
        );
    }
  }
}
