import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {useBack} from './back';
import type {Song} from './arrangement';
import {timeSignatureOf} from './defaults';
import {
  DEFAULT_TIME_SIGNATURE,
  emptyBar,
  newId,
  newName,
  type Bar,
  type Sequence,
} from './sequence';
import {learnedName, readHandwritten} from './chord';
import {findSectionNames, readPageLines} from './lasso';
import {learnFromLine, learnMisread, suggestChords} from './misreads';
import {
  joinLines,
  namesIn,
  sectionsIn,
  sequencesFrom,
  splitLine,
} from './sections';
import {SequenceEditor} from './SequenceEditor';
import {sequenceStore} from './sequenceStore';
import type {Settings} from './settings';
import {songStore} from './songStore';
import {
  barsOf,
  correctLine,
  textOfLine,
  unknownChords,
  type SongLine,
} from './song';
import {Scroll} from './Scroll';
import {
  afterRedraw,
  Button,
  close,
  message,
  styles,
  useBeforeClose,
} from './ui';

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {name: 'list'; problem?: string}
  // One sequence from the selection or what was typed, or one for each section.
  | {name: 'check'; isBySection: boolean}
  | {name: 'correct'; index: number; input: string; isBySection: boolean}
  | {name: 'duplicate'; sequence: Sequence}
  // With the songs that it is a part of.
  | {name: 'delete'; sequence: Sequence; songs: Song[]}
  | {name: 'editor'; id: string};

const nothing = () => {};

const KINDS = {chords: 'Chords', lyrics: 'Lyrics', name: 'Section'};

/** What a line is, which the user can change. */
const kindOfLine = ({isName, kind}: SongLine) => (isName ? 'name' : kind);

/** Such as "Intro, Verse 1 and Chorus". */
const listOf = (names: string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : names.join('');

const count = (number: number) =>
  `${number} ${number === 1 ? 'sequence' : 'sequences'}`;

/**
 * The sequences of a note. The lines of a selection can become a new one.
 */
export function SequencesView({
  notePath,
  found,
  isTyped,
  settings,
  chords,
  onWriting = nothing,
}: {
  notePath: string;
  /** The lines of the selection, or those that the user typed. */
  found: SongLine[];
  isTyped: boolean;
  /** Of the note. */
  settings: Settings;
  /** The names of the chords of the song, to choose from. */
  chords: string[];
  /** Says when a sequence is being written into the note. */
  onWriting?: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Opening the sequences…',
  });
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [foundLines, setFoundLines] = useState<SongLine[]>(found);
  // All handwriting on the page, once the user wants sequences from it.
  const [pageLines, setPageLines] = useState<SongLine[]>([]);
  // The names of sections on the page, or null while Maestro looks for them.
  const [pageNames, setPageNames] = useState<string[] | null>(
    isTyped ? null : [],
  );
  // Whether the sections became sequences, so that they are not offered again.
  const [isMade, setIsMade] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string>();
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);
  // The last change that is being saved.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const open = useCallback(async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Opening the sequences…'});
    await afterRedraw();
    try {
      const {items: saved, unreadable} = await sequenceStore.load(notePath);
      if (id === task.current) {
        setSequences(saved);
        setSaveProblem(undefined);
        setScreen({
          name: 'list',
          problem:
            unreadable > 0
              ? `${unreadable} saved ${
                  unreadable === 1 ? 'sequence' : 'sequences'
                } could not be read. If you used a later version of Maestro before, install that one again.`
              : undefined,
        });
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, [notePath]);

  useEffect(() => {
    open();
  }, [open]);

  // What the user typed can change in the other tools.
  useEffect(() => setFoundLines(found), [found]);

  // With a selection, its lines say what the sections are.
  useEffect(() => {
    if (!isTyped) {
      return;
    }
    let isOpen = true;
    (async () => {
      // The list comes first.
      await afterRedraw();
      let names: string[] = [];
      try {
        names = await findSectionNames();
      } catch (e) {
        // The user did not ask for it, and the rest works without.
        console.warn('Looking for sections failed', e);
      }
      if (isOpen) {
        setPageNames(names);
      }
    })();
    return () => {
      isOpen = false;
    };
  }, [isTyped]);

  const save = (...changed: Sequence[]) => {
    const result = Promise.all(
      changed.map(sequence => sequenceStore.save(notePath, sequence)),
    ).then(
      () => setSaveProblem(undefined),
      e => {
        console.warn('Saving a sequence failed', e);
        setSaveProblem(
          'The last change could not be saved. Maestro tries again with the next one.',
        );
        throw e;
      },
    );
    // Only closing waits for it.
    result.catch(() => {});
    saving.current = result;
  };

  const change = (sequence: Sequence) => {
    setSequences(old => old.map(s => (s.id === sequence.id ? sequence : s)));
    save(sequence);
  };

  const create = (bars: Bar[], timeSignature: string) => {
    const sequence: Sequence = {
      id: newId(sequences),
      name: newName(sequences),
      timeSignature,
      bars,
    };
    setSequences([...sequences, sequence]);
    save(sequence);
    setScreen({name: 'editor', id: sequence.id});
  };

  const createSections = (lines: SongLine[]) => {
    const made = sequencesFrom(lines, usualTime(), sequences);
    setSequences([...sequences, ...made]);
    save(...made);
    setIsMade(true);
    setScreen({name: 'list'});
  };

  /** Shows what was read, to check it before it becomes sequences. */
  const checkSections = async () => {
    if (!isTyped) {
      setScreen({name: 'check', isBySection: true});
      return;
    }
    const id = ++task.current;
    setScreen({
      name: 'working',
      text: 'Reading the handwriting on this page… A full page can take a while.',
    });
    await afterRedraw();
    let problem: string | undefined;
    try {
      const read = await readPageLines();
      if (id === task.current) {
        setPageLines(read);
      }
      if (namesIn(read).length === 0) {
        problem =
          'Maestro could not read the names of the sections this time. Please try again, or lasso the song and open Maestro again.';
      }
    } catch (e) {
      problem = message(e);
    }
    if (id === task.current) {
      setScreen(
        problem ? {name: 'list', problem} : {name: 'check', isBySection: true},
      );
    }
  };

  const usualTime = () => timeSignatureOf(settings) ?? DEFAULT_TIME_SIGNATURE;

  const askToDelete = async (sequence: Sequence) => {
    const id = ++task.current;
    let songs: Song[] = [];
    try {
      const {items} = await songStore.load(notePath);
      songs = items.filter(({parts}) => parts.includes(sequence.id));
    } catch (e) {
      // The songs then show that a sequence is missing.
      console.warn('Reading the songs failed', e);
    }
    if (id === task.current) {
      setScreen({name: 'delete', sequence, songs});
    }
  };

  const remove = async ({id, name}: Sequence, songs: Song[]) => {
    const current = ++task.current;
    setScreen({name: 'working', text: `Deleting ${name}…`});
    let problem: string | undefined;
    try {
      await sequenceStore.remove(notePath, id);
    } catch (e) {
      console.warn('Deleting a sequence failed', e);
      problem = `${name} could not be deleted. Please try again.`;
    }
    if (!problem) {
      try {
        for (const song of songs) {
          const parts = song.parts.filter(part => part !== id);
          await songStore.save(notePath, {...song, parts});
        }
      } catch (e) {
        // The songs show that it is missing, and it can be removed there.
        console.warn('Changing a song failed', e);
      }
    }
    if (current === task.current) {
      if (!problem) {
        setSequences(old => old.filter(sequence => sequence.id !== id));
      }
      setScreen({name: 'list', problem});
    }
  };

  useBack(
    screen.name === 'working' ||
      screen.name === 'failed' ||
      screen.name === 'list'
      ? null
      : () =>
          setScreen(
            screen.name === 'correct'
              ? {name: 'check', isBySection: screen.isBySection}
              : {name: 'list'},
          ),
  );
  // Closing waits for the last change. After an error, a second tap closes Maestro anyway.
  useBeforeClose(async () => {
    if (!saveProblem) {
      try {
        await saving.current;
      } catch {
        throw new Error(
          'The last change to a sequence could not be saved. Tap × again to close Maestro anyway.',
        );
      }
    }
  });

  /** Closes Maestro once everything is saved. After an error, a second tap closes it anyway. */
  const finish = async () => {
    if (!saveProblem) {
      try {
        await saving.current;
      } catch {
        return;
      }
    }
    await close();
  };

  /** Closes Maestro, or shows the list if the sequence itself could not be saved. */
  const finishInserting = async () => {
    onWriting(false);
    setScreen({name: 'list'});
    await finish();
  };

  const linesFor = (isBySection: boolean) =>
    isBySection && isTyped ? pageLines : foundLines;

  const changeLine = (
    isBySection: boolean,
    index: number,
    changes: Partial<SongLine>,
  ) =>
    (isBySection && isTyped ? setPageLines : setFoundLines)(old =>
      old.map((l, i) => (i === index ? {...l, ...changes} : l)),
    );

  /** Puts other lines in place of `count` lines from `index` on. */
  const replaceLines = (
    isBySection: boolean,
    index: number,
    replaced: number,
    next: SongLine[],
  ) =>
    (isBySection && isTyped ? setPageLines : setFoundLines)(old => [
      ...old.slice(0, index),
      ...next,
      ...old.slice(index + replaced),
    ]);

  /** Puts a chord in place of a name that could not be read, and remembers it. */
  const pickChord = (
    isBySection: boolean,
    index: number,
    item: number,
    name: string,
  ) => {
    const line = linesFor(isBySection)[index];
    if (line.isRead) {
      learnMisread(line.items[item].raw ?? line.items[item].text, name);
    }
    changeLine(isBySection, index, {
      items: line.items.map((other, i) =>
        // Chosen now, not before.
        i === item ? {...other, text: name, raw: undefined} : other,
      ),
    });
  };

  /** From chords to lyrics, to the name of a section, and back. */
  const changeKind = (isBySection: boolean, index: number) => {
    const line = linesFor(isBySection)[index];
    const kind = kindOfLine(line);
    changeLine(isBySection, index, {
      kind: kind === 'name' ? 'chords' : 'lyrics',
      isName: kind === 'lyrics',
    });
  };

  if (screen.name === 'editor') {
    return (
      <SequenceEditor
        key={screen.id}
        sequence={sequences.find(({id}) => id === screen.id)!}
        notePath={notePath}
        settings={settings}
        chords={chords}
        problem={saveProblem}
        onChange={change}
        onDone={() => setScreen({name: 'list'})}
        onWriting={onWriting}
        onInserted={finishInserting}
      />
    );
  }
  return (
    <Scroll
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {renderScreen(screen)}
    </Scroll>
  );

  function renderScreen(shown: Exclude<Screen, {name: 'editor'}>) {
    switch (shown.name) {
      case 'working':
        return <Text style={styles.text}>{shown.text}</Text>;
      case 'failed':
        return (
          <>
            <Text style={styles.text}>{shown.text}</Text>
            <View style={styles.buttons}>
              <Button label="Try again" onPress={open} />
            </View>
          </>
        );
      case 'list':
        return renderList(shown.problem);
      case 'check':
        return renderCheck(shown.isBySection);
      case 'correct':
        return renderCorrect(shown);
      case 'duplicate': {
        const {name, bars, timeSignature} = shown.sequence;
        return (
          <>
            <Text style={styles.text}>
              {`Copy ${name} with its lyrics, or only its chords and strumming for other lyrics?`}
            </Text>
            <View style={styles.buttons}>
              <Button
                label="With the lyrics"
                onPress={() => create(bars, timeSignature)}
              />
              <Button
                label="Only the music"
                onPress={() =>
                  create(
                    bars.map(bar => ({...bar, words: []})),
                    timeSignature,
                  )
                }
              />
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'list'})}
              />
            </View>
          </>
        );
      }
      case 'delete':
        return (
          <>
            <Text style={styles.text}>
              {`Delete ${shown.sequence.name}? This cannot be undone. Your note does not change.`}
              {shown.songs.length > 0 &&
                ` It is also taken out of ${shown.songs
                  .map(({name}) => name)
                  .join(', ')}.`}
            </Text>
            <View style={styles.buttons}>
              <Button
                label="Delete it"
                onPress={() => remove(shown.sequence, shown.songs)}
              />
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'list'})}
              />
            </View>
          </>
        );
    }
  }

  /** Says that there are sections in the handwriting, and offers to use them. */
  function renderSections() {
    if (pageNames === null) {
      return (
        <Text style={styles.text}>
          Looking for sections, such as Verse or Chorus, in your handwriting…
        </Text>
      );
    }
    const names = isTyped ? pageNames : namesIn(foundLines);
    if (isMade || names.length === 0) {
      return null;
    }
    const isKnown = names.every(name => sequences.some(s => s.name === name));
    return (
      <View style={[styles.card, own.alert]}>
        <Text style={styles.chord}>
          Maestro found sections in your handwriting
        </Text>
        <Text style={styles.text}>
          {`${isTyped ? 'On this page' : 'In the selection'}: ${listOf(
            names,
          )}. `}
          {isKnown
            ? 'This note already has sequences with these names. Creating them again does not change those.'
            : 'Maestro can make a sequence from each, with the chords and lyrics under its name.'}
        </Text>
        <View style={styles.buttons}>
          <Button
            label="Create sequences from my handwriting"
            onPress={checkSections}
          />
        </View>
      </View>
    );
  }

  function renderList(problem?: string) {
    return (
      <>
        {renderSections()}
        <Text style={styles.text}>
          {sequences.length > 0
            ? 'The sequences of this note. Tap one to open it.'
            : 'This note has no sequences yet. A sequence is a part of a song, divided into bars with chords, strumming and lyrics.'}
          {foundLines.length > 0
            ? ''
            : ' To make one from chords and lyrics, type them in My lyrics and Chords, or lasso them in the note and open Maestro again.'}
        </Text>
        {problem && <Text style={styles.text}>{problem}</Text>}
        {saveProblem && <Text style={styles.text}>{saveProblem}</Text>}
        {sequences.map(sequence => {
          const {id, name, bars, timeSignature} = sequence;
          const words = bars.flatMap(bar => bar.words).slice(0, 6);
          return (
            <View key={id} style={styles.row}>
              <Pressable
                accessibilityRole="button"
                style={[styles.line, styles.lineText]}
                onPress={() => setScreen({name: 'editor', id})}>
                <View style={styles.lineText}>
                  <Text style={styles.chord}>{name}</Text>
                  <Text style={styles.text}>
                    {`${bars.length} ${
                      bars.length === 1 ? 'bar' : 'bars'
                    } in ${timeSignature}${
                      words.length > 0 ? `: ${words.join(' ')}…` : ''
                    }`}
                  </Text>
                </View>
              </Pressable>
              <Button
                label="Duplicate"
                name={`Duplicate ${name}`}
                onPress={() => setScreen({name: 'duplicate', sequence})}
              />
              <Button
                label="Delete"
                name={`Delete ${name}`}
                onPress={() => askToDelete(sequence)}
              />
            </View>
          );
        })}
        <View style={styles.buttons}>
          {foundLines.length > 0 && (
            <Button
              label={
                isTyped ? 'New from what you typed' : 'New from the selection'
              }
              onPress={() => setScreen({name: 'check', isBySection: false})}
            />
          )}
          <Button
            label="New empty sequence"
            onPress={() => create([emptyBar(usualTime())], usualTime())}
          />
        </View>
      </>
    );
  }

  function renderCheck(isBySection: boolean) {
    const lines = linesFor(isBySection);
    const song = lines.filter(line => !line.isName);
    const unknown = song.flatMap(unknownChords);
    const sections = sectionsIn(lines).length;
    const hasBarLines = lines.some(line => line.barLines.length > 0);
    const chordItems = lines.flatMap((line, index) =>
      line.kind === 'chords' && !line.isName
        ? line.items.map((item, i) => ({
            index,
            item: i,
            text: item.text,
            raw: line.isRead ? item.raw : undefined,
            chord: readHandwritten(item.text).chord?.name ?? null,
          }))
        : [],
    );
    const played = chordItems.map(({chord}) => chord);
    // Names that could not be read, with chords that they may be.
    const unread = chordItems.flatMap(({chord, ...rest}, i) =>
      chord
        ? []
        : {
            ...rest,
            ideas: suggestChords(
              played,
              played
                .slice(0, i)
                .reverse()
                .find(name => name !== null) ?? null,
            ),
          },
    );
    const learned = chordItems.filter(
      ({raw, text}) => raw && raw !== text && learnedName(raw) === text,
    ) as {raw: string; text: string}[];
    return (
      <>
        <Text style={styles.text}>
          {isTyped && !isBySection
            ? 'Check that the chords are over the right lines. Tap a line to change it for this sequence. Type | for a bar line.'
            : 'Check what Maestro read. Tap a line to correct it, divide it or join it with the next one. If Maestro took lyrics for chords, or the other way round, tap the button next to it. A | is a bar line. If one is missing, you can type it.'}
          {isBySection &&
            ' A new sequence starts at each line that says Section. What is above the first one is left out.'}
          {!isBySection &&
            song.length < lines.length &&
            ' Lines that say Section are left out.'}
        </Text>
        {lines.map((line, index) => (
          <View key={index} style={styles.row}>
            <Button
              label={KINDS[kindOfLine(line)]}
              name={`Line ${index + 1} has ${
                line.isName ? 'the name of a section' : line.kind
              }. Change it`}
              onPress={() => changeKind(isBySection, index)}
            />
            <Pressable
              accessibilityRole="button"
              style={[styles.line, styles.lineText]}
              onPress={() =>
                setScreen({
                  name: 'correct',
                  index,
                  input: textOfLine(line),
                  isBySection,
                })
              }>
              <Text
                style={
                  line.isName
                    ? styles.title
                    : line.kind === 'chords'
                    ? styles.chord
                    : styles.text
                }>
                {textOfLine(line)}
              </Text>
            </Pressable>
          </View>
        ))}
        <Text style={styles.text}>
          {`${
            isBySection ? 'The sequences are' : 'The sequence is'
          } in ${usualTime()}. `}
          {hasBarLines
            ? 'The bar lines divide the song into bars. In lines without them, each chord starts a new bar.'
            : 'Each chord starts a new bar, with the words under it.'}
          {' You can change all of this next.'}
        </Text>
        {learned.length > 0 && (
          <Text style={styles.text}>
            {`Maestro read ${listOf(
              learned.map(({raw, text}) => `“${raw}” as ${text}`),
            )}, as you corrected it before. If that is wrong, tap the line and correct it again.`}
          </Text>
        )}
        {unknown.length > 0 && (
          <Text style={styles.text}>
            {`Maestro does not know ${unknown
              .map(name => `“${name}”`)
              .join(
                ', ',
              )}. Tap a chord below, or the line to correct it, or it will be left out. Maestro remembers your choice for your handwriting.`}
          </Text>
        )}
        {unread.map(({index, item, text, ideas}) => (
          <View key={`${index} ${item}`} style={styles.labelled}>
            <Text style={[styles.chord, styles.label]}>{`“${text}”`}</Text>
            <View style={[styles.keys, styles.lineText]}>
              {ideas.map(name => (
                <Button
                  key={name}
                  label={name}
                  name={`${name} for “${text}” in line ${index + 1}`}
                  narrow
                  onPress={() => pickChord(isBySection, index, item, name)}
                />
              ))}
            </View>
          </View>
        ))}
        <View style={styles.buttons}>
          {!isBySection && (
            <Button
              label="Make the bars"
              onPress={() => {
                const bars = barsOf(song, usualTime());
                create(
                  bars.length ? bars : [emptyBar(usualTime())],
                  usualTime(),
                );
              }}
            />
          )}
          {isBySection && sections > 0 && (
            <Button
              label={`Create ${count(sections)}`}
              onPress={() => createSections(lines)}
            />
          )}
          <Button label="Cancel" onPress={() => setScreen({name: 'list'})} />
        </View>
      </>
    );
  }

  function renderCorrect(shown: Extract<Screen, {name: 'correct'}>) {
    const {index, input, isBySection} = shown;
    const line = linesFor(isBySection)[index];
    const goBack = () => setScreen({name: 'check', isBySection});
    const lines = linesFor(isBySection);
    const isSplit = input.trim().includes('\n');
    /** The line with the typed text, which can be several. */
    const corrected = () =>
      isSplit
        ? splitLine(line, input)
        : // A section needs a name.
        input.trim() || !line.isName
        ? [{...line, ...correctLine(line, input)}]
        : [line];
    const learn = () => learnFromLine(line, input.replace(/\n/g, ' '));
    const use = () => {
      learn();
      replaceLines(isBySection, index, 1, corrected());
      goBack();
    };
    const join = () => {
      learn();
      const typed = corrected();
      replaceLines(isBySection, index, 2, [
        ...typed.slice(0, -1),
        joinLines(typed[typed.length - 1], lines[index + 1]),
      ]);
      goBack();
    };
    return (
      <>
        <Text style={styles.text}>
          {line.isName
            ? 'What is this section called?'
            : line.kind === 'chords'
            ? 'Correct the chords. Put a space between them, and type | for a bar line.'
            : 'Correct the lyrics in this line. Type | for a bar line.'}
          {
            ' To divide the line, start a new line where it should end. Maestro then guesses again what each part is.'
          }
        </Text>
        <TextInput
          style={[styles.input, styles.area]}
          accessibilityLabel="Line"
          value={input}
          onChangeText={text => setScreen({...shown, input: text})}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          cursorColor="#000000"
        />
        <View style={styles.buttons}>
          <Button
            label={isSplit ? 'Use these lines' : 'Use this line'}
            onPress={use}
          />
          {index < lines.length - 1 && (
            <Button label="Join with the next line" onPress={join} />
          )}
          <Button label="Cancel" onPress={goBack} />
        </View>
      </>
    );
  }
}

const own = StyleSheet.create({
  // As wide as the screen, with a thick border so that it stands out.
  alert: {maxWidth: '100%', borderWidth: 6, padding: 16},
});
