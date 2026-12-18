import React, {useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {useBack} from './back';
import type {Repeats} from './arrangement';
import type {Diagrams} from './chart';
import {writeChart, type ChartPlan, type Where} from './insertChart';
import {Scroll} from './Scroll';
import {message} from './sdk';
import {afterRedraw, Button, styles, Toggle} from './ui';

type Screen =
  | {name: 'options'}
  | {name: 'working'; text: string}
  | {name: 'newPages'; plan: ChartPlan; isFull: boolean}
  | {name: 'failed'; text: string};

const DIAGRAMS: {label: string; value: Diagrams}[] = [
  {label: 'First time', value: 'first'},
  {label: 'Every time', value: 'all'},
  {label: 'None', value: 'none'},
];

const REPEATS: {label: string; value: Repeats}[] = [
  {label: 'Only the name', value: 'name'},
  {label: 'In full', value: 'full'},
];

/** Measured on a Manta: about 100 strokes in a second, and 2 seconds more for a page. */
const secondsFor = ({pages}: ChartPlan) =>
  Math.ceil((2 * pages.length + pages.flat().length / 100) / 5) * 5;

/** Asks where and how to write something, and writes it into the note. */
export function InsertView(props: {
  name: string;
  what?: 'chart' | 'chords' | 'lyrics';
  hasChords: boolean;
  /** Whether a part of the song comes more than once. */
  hasRepeats?: boolean;
  /** Finds a place for it. Can throw an error for the user. */
  planFor: (
    where: Where,
    diagrams: Diagrams,
    repeats: Repeats,
  ) => Promise<ChartPlan>;
  onBack: () => void;
  /** Says when nothing else should be started. */
  onWriting: (isWriting: boolean) => void;
  onDone: () => void;
}): React.JSX.Element {
  const {what = 'chart', onWriting} = props;
  const [screen, setScreen] = useState<Screen>({name: 'options'});
  const [diagrams, setDiagrams] = useState<Diagrams>('first');
  const [repeats, setRepeats] = useState<Repeats>('name');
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
    screen.name === 'newPages' || screen.name === 'failed'
      ? () => setScreen({name: 'options'})
      : null,
  );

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
      text: `Writing the ${what}. This takes about ${secondsFor(
        plan,
      )} seconds…`,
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

  const start = (where: Where) =>
    work(`Finding a place for the ${what}…`, async () => {
      const plan = await props.planFor(where, diagrams, repeats);
      if (plan.isNew && (where === 'this' || plan.pages.length > 1)) {
        setScreen({name: 'newPages', plan, isFull: where === 'this'});
      } else {
        await write(plan);
      }
    });

  return (
    <Scroll
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      <Text style={styles.chord}>{`Insert ${props.name}`}</Text>
      {renderScreen()}
    </Scroll>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'options':
        return (
          <>
            <Text style={styles.text}>
              {`Maestro writes the ${what} into your note, where nothing else is, or on a new page after this one. Supernote cannot undo this, but what is new stays selected so that you can move or delete it.`}
            </Text>
            {props.hasChords && (
              <Toggle
                title="Chord diagrams"
                options={DIAGRAMS}
                selected={diagrams}
                onSelect={setDiagrams}
              />
            )}
            {props.hasRepeats && (
              <Toggle
                title="Repeated sections"
                options={REPEATS}
                selected={repeats}
                onSelect={setRepeats}
              />
            )}
            <View style={styles.buttons}>
              <Button
                primary
                label="Insert on this page"
                onPress={() => start('this')}
              />
              <Button
                label="Insert on a new page"
                onPress={() => start('new')}
              />
              <Button label="Cancel" onPress={props.onBack} />
            </View>
          </>
        );
      case 'working':
        return <Text style={styles.text}>{screen.text}</Text>;
      case 'newPages': {
        const {plan} = screen;
        const count = plan.pages.length;
        const pages = count === 1 ? 'a new page' : `${count} new pages`;
        return (
          <>
            <Text style={styles.text}>
              {screen.isFull
                ? `This page does not have enough free space. The ${what} can go on ${pages} after this one.`
                : `The ${what} ${
                    what === 'chart' ? 'needs' : 'need'
                  } ${pages}, after this one.`}
            </Text>
            <View style={styles.buttons}>
              <Button
                primary
                label={`Add ${pages}`}
                onPress={() => work(`Adding the ${what}…`, () => write(plan))}
              />
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'options'})}
              />
            </View>
          </>
        );
      }
      case 'failed':
        return <Text style={styles.text}>{screen.text}</Text>;
    }
  }
}
