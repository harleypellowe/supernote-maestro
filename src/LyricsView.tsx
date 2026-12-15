import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Keyboard, Text, View} from 'react-native';
import {readLines, type ReadLines} from './lasso';
import {lineOf, type LyricLine} from './lines';
import {isLoaded, loadDictionary} from './rhymes';
import {RhymesView, type Asked} from './RhymesView';
import {readForms, type SavedForms} from './savedForms';
import {SyllablesView} from './SyllablesView';
import {afterRedraw, Button, close, message, styles, Tabs} from './ui';

const TABS = ['Rhymes', 'Syllables'] as const;
type Tab = (typeof TABS)[number];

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

/** The tools for lassoed lyrics, as tabs. Starts again whenever `run` changes. */
export function LyricsView({run}: {run: number}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the lines…',
  });
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [tab, setTab] = useState<Tab>('Rhymes');
  // The tabs that were opened. The others do no work yet.
  const [opened, setOpened] = useState<Tab[]>([]);
  // How often the user tapped the tab that was open, to go back to its main screen.
  const [home, setHome] = useState({Rhymes: 0, Syllables: 0});
  // The word that Syllables wants rhymes for. Always a new object, also for the same word.
  const [asked, setAsked] = useState<Asked | null>(null);
  // Without tabs while writing, so that the same words are not added twice.
  const [isWriting, setIsWriting] = useState(false);
  // Goes up with every reading, so that results of an earlier one are ignored.
  const task = useRef(0);

  const open = useCallback(async (keepTab?: Tab) => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Reading the lines…'});
    await afterRedraw();
    try {
      const start = Date.now();
      const read = await readLines();
      const readIn = Date.now() - start;
      if (id !== task.current) {
        return;
      }
      let timing = `Reading ${read.lines.length} ${
        read.lines.length === 1 ? 'line' : 'lines'
      } took ${inSeconds(readIn)}`;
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
      if (id !== task.current) {
        return;
      }
      const next = read.lines.map(line => lineOf(line.text));
      const sung = next.filter(line => !line.leftOut);
      const first = keepTab ?? (sung.length === 1 ? 'Rhymes' : 'Syllables');
      setLines(next);
      setTab(first);
      setOpened([first]);
      setHome({Rhymes: 0, Syllables: 0});
      setAsked(null);
      setIsWriting(false);
      setScreen({name: 'tools', id, read, forms, timing: `${timing}.`});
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

  const show = (next: Tab) => {
    Keyboard.dismiss();
    setTab(next);
    setOpened(old => (old.includes(next) ? old : [...old, next]));
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Maestro</Text>
      {renderScreen()}
    </View>
  );

  function renderScreen() {
    if (screen.name !== 'tools') {
      return (
        <>
          <Text style={styles.text}>{screen.text}</Text>
          <View style={styles.buttons}>
            {screen.name === 'failed' && (
              <Button label="Try again" onPress={() => open()} />
            )}
            <Button label="Close" onPress={close} />
          </View>
        </>
      );
    }
    const {id, read, forms, timing} = screen;
    const pageStyle = (name: Tab) =>
      name === tab ? styles.page : styles.hidden;
    return (
      <>
        {!isWriting && (
          <Tabs
            names={TABS}
            selected={tab}
            onPress={name =>
              name === tab
                ? setHome(old => ({...old, [name]: old[name] + 1}))
                : show(name)
            }
          />
        )}
        {/* Both stay there once opened, so that nothing is lost by switching. */}
        {opened.includes('Rhymes') && (
          <View key={`Rhymes ${id}`} style={pageStyle('Rhymes')}>
            <RhymesView
              lines={lines}
              selection={read}
              asked={asked}
              home={home.Rhymes}
              timing={timing}
              onWriting={setIsWriting}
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
              onReadAgain={() => open('Syllables')}
              onFindRhymes={(word, line) => {
                setAsked({word, line});
                show('Rhymes');
              }}
            />
          </View>
        )}
      </>
    );
  }
}
