import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {ToolPage} from './back';
import {readSelection, type ReadLines} from './lasso';
import {lineOf, typedLines, type LyricLine} from './lines';
import {isLoaded, loadDictionary} from './rhymes';
import {RhymesView} from './RhymesView';
import {readForms, type SavedForms} from './savedForms';
import {SyllablesView, type LookUp} from './SyllablesView';
import {ThemesView} from './ThemesView';
import {ThesaurusView} from './ThesaurusView';
import {afterRedraw, Button, message, styles} from './ui';
import type {Asked} from './WordPicker';

export const LYRIC_TOOLS = ['lyrics', 'rhymes', 'thesaurus', 'themes'] as const;
export type LyricTool = (typeof LYRIC_TOOLS)[number];

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {
      name: 'tools';
      /** Goes up with every reading, so that the tools start over. */
      id: number;
      /** Null if the user types the lines. */
      read: ReadLines | null;
      forms: SavedForms;
      timing: string;
    };

const NOTHING = {rhymes: null, thesaurus: null};

const inSeconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The tools for lyrics, which share their lines, so that a correction counts in all. */
export function LyricsView({
  notePath,
  selection,
  typed,
  onType,
  readingTime,
  tool,
  opened,
  onShow,
  onWriting,
}: {
  notePath: string;
  /** Null if nothing is selected. Then the user can type the lines. */
  selection: ReadLines | null;
  /** The lines that the user typed before. */
  typed: string[];
  /** Called with the new lines, to save them. */
  onType: (lines: string[]) => void;
  /** How long reading the selection took, in milliseconds. */
  readingTime: number;
  /** The open tool, if it is one of these. */
  tool: string | null;
  /** The tools that were opened. The others do no work yet. */
  opened: readonly string[];
  onShow: (tool: LyricTool) => void;
  /** Says when words are being written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'working', text: ''});
  const [lines, setLines] = useState<LyricLine[]>([]);
  // The word to look up in each dictionary. Always a new object, also for the same word.
  const [asked, setAsked] = useState<Record<LookUp, Asked | null>>(NOTHING);
  const [note, setNote] = useState<{text?: string} | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  // Only those from before this was opened.
  const firstTyped = useRef(typed);

  const prepare = useCallback(
    async (read: ReadLines | null, ms: number, id: number) => {
      const count = read?.lines.length ?? 0;
      let timing = `Reading ${count} ${
        count === 1 ? 'line' : 'lines'
      } took ${inSeconds(ms)}`;
      // Without any lines, it can wait until the user has typed some.
      if (!isLoaded() && (read || firstTyped.current.length > 0)) {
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
      const forms = await readForms(notePath);
      if (id === task.current) {
        setLines(
          read
            ? read.lines.map(line => lineOf(line.text, line.isChords))
            : typedLines(firstTyped.current, []),
        );
        setAsked(NOTHING);
        setNote(null);
        setScreen({
          name: 'tools',
          id,
          read,
          forms,
          timing: read ? `${timing}.` : '',
        });
      }
    },
    [notePath],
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

  /** Reads the lines again, but leaves the music as it is. */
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

  const changeLines = (next: LyricLine[]) => {
    setLines(next);
    if (!selection) {
      firstTyped.current = next.map(line => line.text ?? '');
      onType(firstTyped.current);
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
        </View>
      </>
    );
  }
  const {id, read, forms, timing} = screen;
  const page = (name: LyricTool, view: React.JSX.Element) =>
    opened.includes(name) && (
      <ToolPage key={`${name} ${id}`} name={name} isOpen={name === tool}>
        {view}
      </ToolPage>
    );
  const lyrics = {
    lines,
    setLines: changeLines,
    notePath,
    selection: read,
    onWriting,
    onShowLyrics: (text?: string) => {
      setNote({text});
      onShow('lyrics');
    },
  };
  return (
    <>
      {page(
        'lyrics',
        <SyllablesView
          lines={lines}
          setLines={changeLines}
          notePath={notePath}
          isTyped={!read}
          saved={forms}
          note={note}
          onWriting={onWriting}
          timing={timing}
          onReadAgain={readAgain}
          onKeep={texts => {
            firstTyped.current = texts;
            onType(texts);
          }}
          onLookUp={(where, word, replace) => {
            setAsked(old => ({...old, [where]: {word, replace}}));
            onShow(where);
          }}
        />,
      )}
      {page(
        'rhymes',
        <RhymesView {...lyrics} asked={asked.rhymes} timing={timing} />,
      )}
      {page('thesaurus', <ThesaurusView {...lyrics} asked={asked.thesaurus} />)}
      {page('themes', <ThemesView {...lyrics} />)}
    </>
  );
}
