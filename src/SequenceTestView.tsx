import React, {useEffect, useRef, useState} from 'react';
import {ScrollView, Text, View} from 'react-native';
import {runTest, type Options} from './sequenceTest';
import {afterRedraw, Button, close, message, styles, Toggle} from './ui';

/** The first device test of sequences. Starts again whenever `run` changes. */
export function SequenceTestView({run}: {run: number}): React.JSX.Element {
  const [options, setOptions] = useState<Options>({
    where: 'this',
    diagrams: 'first',
    batch: 1,
  });
  const [state, setState] = useState<'ready' | 'working' | 'done'>('ready');
  const [lines, setLines] = useState<string[]>([]);
  const isWorking = useRef(false);

  // The view may stay mounted between uses. A test that still runs goes on.
  useEffect(() => {
    if (!isWorking.current) {
      setState('ready');
    }
  }, [run]);

  const start = async () => {
    if (isWorking.current) {
      return;
    }
    isWorking.current = true;
    setState('working');
    await afterRedraw();
    const {where, diagrams, batch} = options;
    const results = [
      `Chart on ${where} page, diagrams: ${diagrams}, ${batch} at once`,
    ];
    try {
      await runTest(options, line => results.push(line));
    } catch (e) {
      results.push(`FAILED: ${message(e)}`);
    }
    isWorking.current = false;
    setLines(results);
    setState('done');
  };

  const change = (changes: Partial<Options>) =>
    setOptions({...options, ...changes});

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sequences: device test</Text>
      {state === 'working' ? (
        <Text style={styles.text}>
          Writing the chart… This may take a minute or more. The results show
          when it is done.
        </Text>
      ) : state === 'done' ? (
        <>
          <ScrollView style={styles.scroll}>
            {lines.map((line, i) => (
              <Text key={i} style={styles.text}>
                {line}
              </Text>
            ))}
          </ScrollView>
          <View style={styles.buttons}>
            <Button label="Another test" onPress={() => setState('ready')} />
            <Button label="Close" onPress={close} />
          </View>
        </>
      ) : (
        <>
          <Text style={styles.text}>
            This adds a chart of 16 bars to the open note and measures how long
            it takes. Use a test note: Supernote cannot undo it. The chart is
            selected afterwards, so that you can delete it.
          </Text>
          <Toggle
            title="Page"
            options={[
              {label: 'This page', value: 'this'},
              {label: 'A new page', value: 'new'},
            ]}
            selected={options.where}
            onSelect={where => change({where})}
          />
          <Toggle
            title="Diagrams"
            options={[
              {label: 'Every time', value: 'all'},
              {label: 'First use', value: 'first'},
              {label: 'None', value: 'none'},
            ]}
            selected={options.diagrams}
            onSelect={diagrams => change({diagrams})}
          />
          <Toggle
            title="Strokes"
            options={[
              {label: 'One by one', value: 1},
              {label: '20 at once', value: 20},
            ]}
            selected={options.batch}
            onSelect={batch => change({batch})}
          />
          <View style={styles.buttons}>
            <Button label="Add the chart" onPress={start} />
            <Button label="Close" onPress={close} />
          </View>
        </>
      )}
    </View>
  );
}
