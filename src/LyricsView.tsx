import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {readSelection, type ReadLines} from './lasso';
import {lineOf, type LyricLine} from './lines';
import {isLoaded, loadDictionary} from './rhymes';
import {RhymesView, type Asked} from './RhymesView';
import {readForms, type SavedForms} from './savedForms';
import {SyllablesView} from './SyllablesView';
import {afterRedraw, Button, close, message, styles} from './ui';

export const LYRIC_TABS = ['Rhymes', 'Syllables'] as const;
export type LyricTab = (typeof LYRIC_TABS)[number];

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {
      name: 'tools';
      /** Goes up with every reading, so that the tools start over. */
      id: number;
      read: ReadLines;
      forms: SavedForms;
      timing: string;
    };

const inSeconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The tabs for lyrics, which share their lines, so that a correction counts in both. */
export function LyricsView({
  selection,
  readingTime,
  tab,
  opened,
  home,
  onShow,
  onWriting,
}: {
  selection: ReadLines;
  /** How long reading the selection took, in milliseconds. */
  readingTime: number;
  /** The open tab, which may be one that is not for lyrics. */
  tab: string;
  /** The tabs that were opened. The others do no work yet. */
  opened: readonly string[];
  /** For each tab, goes up to show its main screen again. */
  home: Record<LyricTab, number>;
  onShow: (tab: LyricTab) => void;
  /** Says when words are being written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'working', text: ''});
  const [lines, setLines] = useState<LyricLine[]>([]);
  // The word that Syllables wants rhymes for. Always a new object, also for the same word.
  const [asked, setAsked] = useState<Asked | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const prepare = useCallback(
    async (read: ReadLines, ms: number, id: number) => {
      const count = read.lines.length;
      let timing = `Reading ${count} ${
        count === 1 ? 'line' : 'lines'
      } took ${inSeconds(ms)}`;
      if (!isLoaded()) {
        setScreen({
          name: 'working',
          text: 'Opening the dictionary. The first time takes a few seconds…',
        });
        await afterRedraw();
        const loading = Date.now();
        loadDictionary();
        timing += `, and opening the dictionary ${inSeconds(
          Date.now() - loading,
        )}`;
      }
      const forms = await readForms(read.target.notePath);
      if (id === task.current) {
        setLines(read.lines.map(line => lineOf(line.text, line.isChords)));
        setAsked(null);
        setScreen({name: 'tools', id, read, forms, timing: `${timing}.`});
      }
    },
    [],
  );

  const open = useCallback(async () => {
    const id = ++task.current;
    try {
      await prepare(selection, readingTime, id);
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, [prepare, selection, readingTime]);

  /** Reads the lines again, but leaves the other tabs as they are. */
  const readAgain = async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Reading the lines…'});
    await afterRedraw();
    try {
      const start = Date.now();
      const read = await readSelection();
      if (!read) {
        throw new Error('There is no handwriting in the selection any more.');
      }
      if (id === task.current) {
        await prepare(read, Date.now() - start, id);
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  };

  useEffect(() => {
    open();
  }, [open]);

  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  if (screen.name !== 'tools') {
    return (
      <>
        <Text style={styles.text}>{screen.text}</Text>
        <View style={styles.buttons}>
          {screen.name === 'failed' && (
            // With the lines that were read when Maestro opened.
            <Button label="Try again" onPress={open} />
          )}
          <Button label="Close" onPress={close} />
        </View>
      </>
    );
  }
  const {id, read, forms, timing} = screen;
  const pageStyle = (name: LyricTab) =>
    name === tab ? styles.page : styles.hidden;
  return (
    <>
      {opened.includes('Rhymes') && (
        <View key={`Rhymes ${id}`} style={pageStyle('Rhymes')}>
          <RhymesView
            lines={lines}
            selection={read}
            asked={asked}
            home={home.Rhymes}
            timing={timing}
            onWriting={onWriting}
          />
        </View>
      )}
      {opened.includes('Syllables') && (
        <View key={`Syllables ${id}`} style={pageStyle('Syllables')}>
          <SyllablesView
            lines={lines}
            setLines={setLines}
            notePath={read.target.notePath}
            saved={forms}
            home={home.Syllables}
            timing={timing}
            onReadAgain={readAgain}
            onFindRhymes={(word, line) => {
              setAsked({word, line});
              onShow('Rhymes');
            }}
          />
        </View>
      )}
    </>
  );
}
