import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {readLines} from './lasso';
import {CREDITS} from './notices';
import {isLoaded, loadDictionary} from './rhymes';
import {
  countLine,
  countText,
  offBy,
  usualCount,
  type LineCount,
  type WordCount,
} from './syllables';
import {afterRedraw, Button, close, message, styles} from './ui';

interface Line {
  /** As it was read or typed, or null if it could not be read. */
  text: string | null;
  count: LineCount | null;
}

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {name: 'lines'; seconds: number}
  | {name: 'edit'; index: number}
  | {name: 'credits'};

const lineOf = (text: string | null): Line => ({
  text,
  count: text === null ? null : countLine(text),
});

/** Syllables in each lassoed line. Starts again whenever `run` changes. */
export function SyllablesView({run}: {run: number}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the lines…',
  });
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState('');
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);
  const seconds = useRef(0);

  const open = useCallback(async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Reading the lines…'});
    await afterRedraw();
    try {
      const start = Date.now();
      const read = await readLines();
      if (id !== task.current) {
        return;
      }
      if (!isLoaded()) {
        setScreen({
          name: 'working',
          text: 'Opening the dictionary. The first time takes a few seconds…',
        });
        await afterRedraw();
        loadDictionary();
      }
      if (id === task.current) {
        seconds.current = (Date.now() - start) / 1000;
        setLines(read.map(line => lineOf(line.text)));
        setScreen({name: 'lines', seconds: seconds.current});
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, []);

  // The view may stay mounted between uses, so start again on each press.
  useEffect(() => {
    open();
  }, [open, run]);

  const back = () => setScreen({name: 'lines', seconds: seconds.current});

  const edit = (index: number) => {
    setInput(lines[index].text ?? '');
    setScreen({name: 'edit', index});
  };

  const save = (index: number) => {
    setLines(lines.map((line, i) => (i === index ? lineOf(input.trim()) : line)));
    back();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Maestro</Text>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {renderScreen()}
      </ScrollView>
    </View>
  );

  function renderScreen() {
    switch (screen.name) {
      case 'working':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{screen.text}</Text>
            <View style={styles.buttons}>
              <Button label="Try again" onPress={open} />
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'edit':
        return (
          <>
            <Text style={styles.chord}>{`Line ${screen.index + 1}`}</Text>
            <Text style={styles.text}>
              Correct the line as you sing it, and Maestro counts it again.
            </Text>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => save(screen.index)}
              autoCorrect={false}
              autoFocus
            />
            <View style={styles.buttons}>
              <Button label="Count" onPress={() => save(screen.index)} />
              <Button label="Back" onPress={back} />
            </View>
          </>
        );
      case 'credits':
        return (
          <>
            {CREDITS.map(({title, paragraphs}) => (
              <View key={title ?? ''} style={styles.group}>
                {title && <Text style={styles.chord}>{title}</Text>}
                {paragraphs.map(text => (
                  <Text key={text.slice(0, 40)} style={styles.text}>
                    {text}
                  </Text>
                ))}
              </View>
            ))}
            <View style={styles.buttons}>
              <Button label="Back" onPress={back} />
            </View>
          </>
        );
      case 'lines':
        return renderLines(screen.seconds);
    }
  }

  function renderLines(took: number) {
    const counts = lines.flatMap(line => (line.count ? [line.count] : []));
    const usual = usualCount(counts);
    const guessed = counts.some(count => count.guessed);
    return (
      <>
        <Text style={styles.chord}>Syllables</Text>
        <Text style={styles.text}>
          {usual === null
            ? lines.length > 1
              ? 'The lines have different numbers of syllables.'
              : 'Lasso several lines to compare them.'
            : `Most lines have ${usual} ${
                usual === 1 ? 'syllable' : 'syllables'
              }. The others are marked.`}
        </Text>
        <Text style={styles.text}>
          {`Words without a number have one syllable.${
            guessed
              ? ' A question mark means the word is not in the dictionary, so Maestro guessed.'
              : ''
          } Tap a line to correct it.`}
        </Text>
        {lines.map((line, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={`Correct line ${i + 1}`}
            style={styles.line}
            onPress={() => edit(i)}>
            <Text style={[styles.chord, styles.count]}>
              {line.count ? countText(line.count) : '?'}
            </Text>
            <View style={styles.lineText}>
              <Text style={styles.text}>
                {line.count
                  ? line.count.words.map(wordText).join(' ')
                  : 'Maestro could not read this line. Tap it to type it.'}
              </Text>
              {usual !== null && line.count && offNote(line.count, usual)}
            </View>
          </Pressable>
        ))}
        <Text style={styles.text}>
          {`Reading and counting took ${took.toFixed(1)} s.`}
        </Text>
        <View style={styles.buttons}>
          <Button label="Read again" onPress={open} />
          <Button
            label="Credits"
            onPress={() => setScreen({name: 'credits'})}
          />
          <Button label="Close" onPress={close} />
        </View>
      </>
    );
  }
}

/** As in "alone (2)", "fire (1–2)" or "flurbing (2?)". One syllable needs no number. */
function wordText(word: WordCount): string {
  if (word.max === 1 && !word.guessed) {
    return word.word;
  }
  return `${word.word} (${countText(word)}${word.guessed ? '?' : ''})`;
}

function offNote(count: LineCount, usual: number) {
  const off = offBy(count, usual);
  if (off === 0) {
    return null;
  }
  const n = Math.abs(off);
  return (
    <Text style={[styles.text, styles.strong]}>
      {`${n} ${n === 1 ? 'syllable' : 'syllables'} ${
        off > 0 ? 'more' : 'fewer'
      } than most`}
    </Text>
  );
}
