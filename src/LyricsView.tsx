import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {ToolPage} from './back';
import {linesOf} from './draft';
import {FormsView} from './FormsView';
import {readSelection, type ReadLines} from './lasso';
import {lineOf, textToEdit, typedLines, type LyricLine} from './lines';
import {MyLyricsView, type LookUp} from './MyLyricsView';
import {isLoaded, loadDictionary} from './rhymes';
import {RhymesView} from './RhymesView';
import {readForms, type SavedForms} from './savedForms';
import {ThemesView} from './ThemesView';
import {ThesaurusView} from './ThesaurusView';
import {message} from './sdk';
import {afterRedraw, Button, styles, useBeforeClose} from './ui';
import type {Asked} from './WordPicker';

export const LYRIC_TOOLS = [
  'lyrics',
  'forms',
  'rhymes',
  'thesaurus',
  'themes',
] as const;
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

const OPENING = 'Opening the dictionary. The first time takes a few seconds…';

// How long the user has to stop typing before the lyrics are saved.
const SAVE_WAIT_MS = 1000;

const inSeconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The tools for lyrics, which share their lines, so that a correction counts in all. */
export function LyricsView({
  notePath,
  selection,
  typed,
  onType,
  readingTime,
  tool,
  isShown,
  onShow,
  onLeave,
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
  /** The tool that is open in the tab, or null for the tiles. */
  tool: string | null;
  /** Whether the tab of these tools is the open one. */
  isShown: boolean;
  onShow: (tool: LyricTool) => void;
  /** Goes from the open tool to the one before. */
  onLeave: () => void;
  /** Says when words are being written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'working', text: ''});
  const [lines, setLines] = useState<LyricLine[]>([]);
  // The word to look up in each dictionary. Always a new object, also for the same word.
  const [asked, setAsked] = useState<Record<LookUp, Asked | null>>(NOTHING);
  // What was typed into the box with all lyrics, until another tool needs it as lines.
  const [text, setText] = useState<string | null>(null);
  // The lines from before the Forms tool was opened, for its Cancel button.
  const before = useRef<LyricLine[] | null>(null);
  const [note, setNote] = useState<{
    tool: 'lyrics' | 'forms';
    text?: string;
  } | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  // The last ones.
  const latest = useRef(typed);

  const prepare = useCallback(
    async (read: ReadLines | null, ms: number, id: number) => {
      const count = read?.lines.length ?? 0;
      let timing = `Reading ${count} ${
        count === 1 ? 'line' : 'lines'
      } took ${inSeconds(ms)}`;
      // Typed lines are only counted once another tool needs them.
      if (!isLoaded() && read) {
        setScreen({name: 'working', text: OPENING});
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
            ? read.lines.map((line, i) => ({
                ...lineOf(line.text, line.isChords),
                source: i,
              }))
            : [],
        );
        setText(read ? null : latest.current.join('\n'));
        before.current = null;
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

  const saveTyped = (next: string[]) => {
    if (!selection) {
      latest.current = next;
      onType(next);
    }
  };

  const changeLines = (next: LyricLine[]) => {
    setLines(next);
    saveTyped(next.map(line => line.text ?? ''));
  };

  // The tools that were opened. The others do no work yet, and one starts only once the lines
  // are counted.
  const started = useRef(new Set<LyricTool>());

  // What was typed, but is not saved yet.
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveText = useRef(() => {});
  saveText.current = () => {
    clearTimeout(timer.current);
    const typedText = unsaved.current;
    unsaved.current = null;
    if (typedText !== null) {
      saveTyped(linesOf(typedText));
    }
  };
  const changeText = (next: string) => {
    setText(next);
    setNote(null);
    unsaved.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => saveText.current(), SAVE_WAIT_MS);
  };
  useBeforeClose(() => saveText.current());
  useEffect(() => () => saveText.current(), []);

  // Only the box can show lyrics that are not counted yet.
  const isCounting = text !== null && tool !== null && tool !== 'lyrics';
  const isReady = screen.name === 'tools';
  useEffect(() => {
    if (!isShown || tool !== 'lyrics') {
      saveText.current();
    }
  }, [isShown, tool]);
  useEffect(() => {
    if (!isReady || !isCounting) {
      return;
    }
    let isOver = false;
    const count = async () => {
      const texts = linesOf(text);
      if (texts.length > 0 && !isLoaded()) {
        await afterRedraw();
        if (isOver) {
          return;
        }
        loadDictionary();
      }
      setLines(old => typedLines(texts, old));
      setText(null);
    };
    count();
    return () => {
      isOver = true;
    };
  }, [isReady, isCounting, text]);
  useEffect(() => {
    if (tool === 'forms' && isReady && !isCounting) {
      before.current ??= lines;
    } else if (tool === null || tool === 'lyrics' || tool === 'themes') {
      // It is kept while the user looks up a word of a form.
      before.current = null;
    }
  }, [tool, isReady, isCounting, lines]);

  const lookUp = (where: LookUp, word: Asked | null) => {
    if (word) {
      setAsked(old => ({...old, [where]: word}));
    }
    onShow(where);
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
            <Button primary label="Try again" onPress={open} />
          )}
        </View>
      </>
    );
  }
  const {id, read, forms, timing} = screen;
  const page = (name: LyricTool, view: React.JSX.Element) => {
    const isOpen = name === tool && !isCounting;
    if (isOpen) {
      started.current.add(name);
    }
    return (
      started.current.has(name) && (
        <ToolPage key={`${name} ${id}`} name={name} isOpen={isOpen}>
          {view}
        </ToolPage>
      )
    );
  };
  const lyrics = {
    lines,
    setLines: changeLines,
    notePath,
    selection: read,
    onWriting,
    onShowLyrics: (what?: string) => {
      const home = before.current ? 'forms' : 'lyrics';
      setNote({tool: home, text: what});
      onShow(home);
    },
  };
  return (
    <>
      {isCounting && <Text style={styles.text}>{OPENING}</Text>}
      {page(
        'lyrics',
        <MyLyricsView
          text={text ?? lines.map(textToEdit).join('\n')}
          onText={changeText}
          notePath={notePath}
          isTyped={!read}
          note={note?.tool === 'lyrics' ? note.text : undefined}
          timing={timing}
          onReadAgain={readAgain}
          onLookUp={(where, word) =>
            lookUp(where, word && {word: word.word, replace: word})
          }
          onForms={() => onShow('forms')}
          onWriting={onWriting}
        />,
      )}
      {page(
        'forms',
        <FormsView
          lines={lines}
          setLines={changeLines}
          notePath={notePath}
          isTyped={!read}
          saved={forms}
          note={note?.tool === 'forms' ? note : null}
          onKeep={saveTyped}
          onLookUp={(where, word, replace) => lookUp(where, {word, replace})}
          onShowLyrics={() => onShow('lyrics')}
          onSave={onLeave}
          onCancel={() => {
            if (before.current && before.current !== lines) {
              changeLines(before.current);
            }
            onLeave();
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
