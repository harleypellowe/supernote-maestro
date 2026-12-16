import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {replaceWord, writeWords} from './insert';
import {planSheet, writeChart} from './insertChart';
import {findWord, type ReadLines} from './lasso';
import {
  correctLine,
  wordsByLine,
  writtenWords,
  type LyricLine,
  type WrittenWord,
} from './lines';
import {ensurePermission, FILE_WRITE} from './permissions';
import {
  findRhymes,
  isLoaded,
  wordsIn,
  type RhymeGroup,
  type Rhymes,
  type WordList,
} from './rhymes';
import {drawLyrics} from './sheet';
import {
  afterRedraw,
  Button,
  close,
  Credits,
  message,
  styles,
  Toggle,
} from './ui';

// The kinds of rhymes to choose from, with the title of their group. The last one is only
// there for words such as "yesterday".
const KINDS = [
  {label: 'Perfect', title: 'Perfect rhymes'},
  {label: 'Near', title: 'Near rhymes'},
  {label: 'Same vowels', title: 'The same vowels'},
  {label: 'End of word', title: 'Rhymes with the end of the word'},
];
const END_OF_WORD = KINDS[3];
// The last one is for all longer words, too.
const SYLLABLES = [1, 2, 3, 4];
const MOST = 4;
// The rhymes shown until the user asks for all.
const SHORT_LIST = 60;
// The words of the selection that can be tapped, from its end. The last word of each line is
// always one of them.
const MAX_WORDS = 12;

/** A word to look up, for a rhyme to end this line with. */
export interface Asked {
  word: string;
  line: number;
}

/** Which rhymes to show. */
interface Filter {
  /** The title of a group. */
  title: string;
  syllables: number;
}

const matches = (list: WordList, syllables: number) =>
  Math.min(list.syllables, MOST) === syllables;

/** What the user wants to see, or the closest to it that this word has rhymes for. */
function closest(groups: RhymeGroup[], wanted: Filter): Filter {
  // The groups start with the best rhymes.
  const group = groups.find(g => g.title === wanted.title) ?? groups[0];
  if (!group) {
    return wanted;
  }
  const distance = (n: number) => Math.abs(n - wanted.syllables);
  const [syllables] = SYLLABLES.filter(n =>
    group.lists.some(list => matches(list, n)),
  ).sort((a, b) => distance(a) - distance(b));
  return {title: group.title, syllables};
}

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {
      name: 'rhymes';
      rhymes: Rhymes;
      /** The line that should rhyme with this word, if the Lyrics tab asked for it. */
      line?: number;
      filter: Filter;
      /** True to show all words, not only the first ones. */
      isLong: boolean;
      seconds: number;
      problem?: string;
    }
  | {name: 'type'; problem?: string}
  | {name: 'credits'};

/** The tab with rhymes. It starts with the word that was asked for, or else the last one. */
export function RhymesView({
  lines: allLines,
  setLines,
  notePath,
  selection,
  asked,
  home,
  timing,
  onWriting,
}: {
  lines: LyricLine[];
  setLines: (lines: LyricLine[]) => void;
  notePath: string;
  /** Null if the user types the lines. */
  selection: ReadLines | null;
  /** A word to look up. A new object looks it up again. */
  asked: Asked | null;
  /** Goes back to the main screen when this goes up. */
  home: number;
  /** How long reading took. */
  timing: string;
  /** Called with true while words are written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'working', text: ''});
  const [input, setInput] = useState('');
  // The rhymes that the user tapped, to add to the note.
  const [chosen, setChosen] = useState<string[]>([]);
  // What the user chose last, also for the next words.
  const wanted = useRef<Filter>({title: KINDS[0].title, syllables: 1});
  const [hasAllWords, setHasAllWords] = useState(false);
  const last = useRef<Extract<Screen, {name: 'rhymes'}> | null>(null);
  const lastTry = useRef<[string, number, number?]>(['', 0]);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const show = useCallback(async (word: string, sound = 0, line?: number) => {
    const id = ++task.current;
    lastTry.current = [word, sound, line];
    setScreen({
      name: 'working',
      text: `Looking for rhymes for “${word}”…${
        isLoaded() ? '' : ' The first time takes a few seconds.'
      }`,
    });
    await afterRedraw();
    const start = Date.now();
    try {
      const rhymes = findRhymes(word, sound);
      const next = {
        name: 'rhymes' as const,
        rhymes,
        line,
        filter: closest(rhymes.groups, wanted.current),
        isLong: false,
        seconds: (Date.now() - start) / 1000,
      };
      if (id === task.current) {
        last.current = next;
        setScreen(next);
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, []);

  const lines = wordsByLine(allLines);
  const words = lines.flat().map(word => wordsIn(word)[0]);
  // Lines rhyme at their end, so the last word is the likeliest.
  const likeliest = useRef<string | undefined>(undefined);
  likeliest.current = words[words.length - 1];
  const hasWords = words.length > 0;
  const isTyped = !selection;
  useEffect(() => {
    if (asked) {
      show(wordsIn(asked.word)[0] ?? asked.word, 0, asked.line);
    } else if (last.current) {
      // The user is working with the rhymes for a word already.
    } else if (likeliest.current) {
      show(likeliest.current);
    } else {
      setScreen({
        name: 'type',
        problem: isTyped
          ? undefined
          : 'Maestro could not read a word in the selection. Type it here.',
      });
    }
    // The lyrics can also be typed after this was opened.
  }, [asked, show, hasWords, isTyped]);

  // So that a write that ends later does not close Maestro after it was opened again.
  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  useEffect(() => {
    if (home > 0) {
      setScreen(now => (now.name === 'working' ? now : last.current ?? now));
    }
  }, [home]);

  const toggleWord = (word: string) =>
    setChosen(
      chosen.includes(word)
        ? chosen.filter(w => w !== word)
        : [...chosen, word],
    );

  /** Replaces a word of the lyrics that were typed, so the note does not change. */
  const replaceTyped = ({
    word,
    line,
    position,
    parts,
    before,
    after,
  }: WrittenWord) => {
    const text = parts
      .map((part, i) => (i === position ? before + chosen[0] + after : part))
      .join(' ');
    setLines(
      allLines.map((item, i) => (i === line ? correctLine(item, text) : item)),
    );
    setChosen([]);
    setScreen({
      ...last.current!,
      problem: `Line ${line + 1} of your lyrics now has “${
        chosen[0]
      }” instead of “${word}”.`,
    });
  };

  /** Adds the chosen words to the note, or puts the one that is chosen in place of another. */
  const write = async (replaced?: WrittenWord) => {
    const id = ++task.current;
    const back = last.current!;
    onWriting(true);
    setScreen({
      name: 'working',
      text: replaced
        ? `Replacing “${replaced.word}” with “${chosen[0]}”…`
        : 'Writing the words into the note…',
    });
    await afterRedraw();
    try {
      if (!selection) {
        const plan = await planSheet(
          (width, size) => drawLyrics([chosen.join(', ')], width, size),
          'this',
          notePath,
        );
        if (plan.isNew) {
          throw new Error(
            'This page has no free space for the words. Nothing was added.',
          );
        }
        await writeChart(plan);
        if (id === task.current) {
          await close();
        }
        return;
      }
      const {strokes, target} = selection;
      await ensurePermission(
        FILE_WRITE,
        'Maestro needs this to write the words into your note.',
      );
      if (replaced) {
        const {before, after, parts, position} = replaced;
        const old = await findWord(selection.lines[replaced.line], replaced);
        if (id !== task.current) {
          return;
        }
        await replaceWord(
          before + chosen[0] + after,
          {text: parts[position], strokes: old},
          target,
        );
      } else {
        await writeWords(chosen, strokes, target);
      }
    } catch (e) {
      if (id === task.current) {
        onWriting(false);
        setScreen({...back, problem: message(e)});
      }
      return;
    }
    if (id === task.current) {
      await close();
    }
  };

  const typed = () => {
    const [word] = wordsIn(input);
    if (word) {
      show(word);
    } else {
      setScreen({name: 'type', problem: 'Type a word, with letters only.'});
    }
  };

  // What the words come from.
  const whole = selection ? 'your selection' : 'your lyrics';
  return (
    <>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {renderScreen()}
      </ScrollView>
      {screen.name === 'rhymes' && chosen.length > 0 && renderChosen(screen)}
    </>
  );

  /** The word that a rhyme would replace, or null if it is not in the selection. */
  function findReplaced({rhymes, line}: Extract<Screen, {name: 'rhymes'}>) {
    if (line !== undefined) {
      // The word on the screen is in another line, which this one should rhyme with.
      const word = writtenWords(allLines, line).pop();
      return word ? {word, copies: 1} : null;
    }
    const all = allLines.flatMap((item, i) =>
      item.leftOut ? [] : writtenWords(allLines, i),
    );
    // A single word can be replaced even if it was misread and then typed.
    const same =
      all.length === 1
        ? all
        : all.filter(({word}) => wordsIn(word)[0] === rhymes.word);
    return same.length > 0
      ? {word: same[same.length - 1], copies: same.length}
      : null;
  }

  function renderChosen(current: Extract<Screen, {name: 'rhymes'}>) {
    const replaced = chosen.length === 1 ? findReplaced(current) : null;
    return (
      <View style={styles.footer}>
        <Text style={styles.text}>
          <Text style={styles.strong}>Chosen: </Text>
          {chosen.join(', ')}
        </Text>
        {replaced && (
          <Text style={styles.text}>
            {replaced.copies > 1 &&
              `“${replaced.word.word}” is in ${whole} ${replaced.copies} times. Only the last one is replaced. `}
            {selection
              ? 'Undo does not bring back a word that you replace.'
              : 'Replacing changes the lyrics that you typed, and not the note.'}
          </Text>
        )}
        <View style={styles.keys}>
          {replaced && (
            <Button
              label={`Replace “${replaced.word.word}”`}
              onPress={() =>
                selection ? write(replaced.word) : replaceTyped(replaced.word)
              }
            />
          )}
          <Button label="Add to the note" onPress={() => write()} />
          <Button label="Clear" onPress={() => setChosen([])} />
        </View>
      </View>
    );
  }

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
              <Button
                label="Try again"
                onPress={() => show(...lastTry.current)}
              />
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'type':
        return (
          <>
            {screen.problem && (
              <Text style={styles.text}>{screen.problem}</Text>
            )}
            <Text style={styles.text}>Which word should rhyme?</Text>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={typed}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
            />
            <View style={styles.buttons}>
              <Button label="Find rhymes" onPress={typed} />
              {last.current ? (
                <Button label="Back" onPress={() => setScreen(last.current!)} />
              ) : (
                <Button label="Close" onPress={close} />
              )}
            </View>
          </>
        );
      case 'credits':
        return (
          <Credits onBack={() => last.current && setScreen(last.current)} />
        );
      case 'rhymes':
        return renderRhymes(screen);
    }
  }

  /** Says which words of the selection are not there to tap, and why. */
  function wordNotes(hidden: number): string[] {
    const notes: string[] = [];
    if (hidden > 0) {
      notes.push(
        hasAllWords
          ? `These are all the words of ${whole}, each shown once.`
          : `To save space, these are only the last ${MAX_WORDS} different words of ${whole}, and the last word ` +
              `of each line. ${hidden} more ${
                hidden === 1 ? 'is' : 'are'
              } not shown.`,
      );
    }
    if (allLines.some(line => line.leftOut && line.text !== '')) {
      notes.push(
        'Lines that are left out on the Lyrics tab, such as chord names, are not included.',
      );
    }
    if (allLines.length > 1 && allLines.some(line => line.text === null)) {
      notes.push(
        'Maestro could not read every line. You can type the missing ones on the Lyrics tab.',
      );
    }
    return notes;
  }

  function renderRhymes(current: Extract<Screen, {name: 'rhymes'}>) {
    const {rhymes, filter, isLong} = current;
    const {word, like, sounds, sound, groups} = rhymes;
    const ends = new Set(lines.map(line => wordsIn(line[line.length - 1])[0]));
    const unique = [...new Set(words)];
    const short = unique.filter(
      (item, i) => i >= unique.length - MAX_WORDS || ends.has(item),
    );
    const choices = hasAllWords ? unique : short;
    const hidden = unique.length - short.length;
    const change = (changes: Partial<typeof current>) => {
      const next = {...current, ...changes};
      last.current = next;
      setScreen(next);
    };
    const choose = (changes: Partial<Filter>) => {
      wanted.current = {...filter, ...changes};
      change({filter: wanted.current, isLong: false});
    };
    const group = groups.find(({title}) => title === filter.title);
    const found = (group?.lists ?? [])
      .filter(list => matches(list, filter.syllables))
      .flatMap(list => list.words);
    const shown = isLong ? found : found.slice(0, SHORT_LIST);
    const kinds = KINDS.filter(
      kind =>
        kind !== END_OF_WORD || groups.some(({title}) => title === kind.title),
    );
    return (
      <>
        <Text style={styles.chord}>{`Rhymes for “${word}”`}</Text>
        {current.problem && <Text style={styles.text}>{current.problem}</Text>}
        {like && (
          <Text style={styles.text}>
            {`Maestro does not know how “${word}” is said. These rhyme with “${like}”, which ends the same way.`}
          </Text>
        )}
        {wordNotes(hidden).map(note => (
          <Text key={note} style={styles.text}>
            {note}
          </Text>
        ))}
        {choices.length > 1 && (
          <View style={styles.keys}>
            {choices.map(choice => (
              <Choice
                key={choice}
                label={choice}
                selected={choice === word}
                onPress={() => show(choice)}
              />
            ))}
            {hidden > 0 && (
              <Button
                label={hasAllWords ? 'Show fewer words' : 'Show all words'}
                onPress={() => setHasAllWords(!hasAllWords)}
              />
            )}
          </View>
        )}
        {sounds.length > 0 && (
          <View style={styles.group}>
            <Text style={styles.text}>{`How do you say “${word}”?`}</Text>
            <View style={styles.keys}>
              {sounds.map((example, i) => (
                <Choice
                  key={example}
                  label={example}
                  selected={i === sound}
                  onPress={() => show(word, i, current.line)}
                />
              ))}
            </View>
          </View>
        )}
        {groups.length === 0 && (
          <Text style={styles.text}>
            {`Maestro found no rhymes for “${word}”. Check that it was read right, or type another word.`}
          </Text>
        )}
        {groups.length > 0 && (
          <>
            <Toggle
              title="Rhyme"
              options={kinds.map(({label, title}) => ({label, value: title}))}
              selected={filter.title}
              onSelect={title => choose({title})}
            />
            <Toggle
              title="Syllables"
              options={SYLLABLES.map(n => ({
                label: n === MOST ? `${n}+` : `${n}`,
                value: n,
              }))}
              selected={filter.syllables}
              onSelect={syllables => choose({syllables})}
            />
            {found.length === 0 ? (
              <Text style={styles.text}>{nothingFor(group, filter)}</Text>
            ) : (
              <>
                <Text style={styles.text}>
                  Common words come first. Tap one to replace your word with it,
                  or several to add them to the note.
                </Text>
                <Text style={styles.words}>
                  {shown.map((item, i) => (
                    <React.Fragment key={item}>
                      {i > 0 && ', '}
                      <Text
                        accessibilityRole="button"
                        accessibilityState={{selected: chosen.includes(item)}}
                        style={chosen.includes(item) && styles.picked}
                        onPress={() => toggleWord(item)}>
                        {item}
                      </Text>
                    </React.Fragment>
                  ))}
                  {shown.length < found.length ? ', …' : ''}
                </Text>
              </>
            )}
            {found.length > SHORT_LIST && (
              <View style={styles.row}>
                <Button
                  label={isLong ? 'Show fewer' : `Show all ${found.length}`}
                  onPress={() => change({isLong: !isLong})}
                />
              </View>
            )}
          </>
        )}
        <Text style={styles.text}>
          {`${
            timing && `${timing} `
          }Looking up the rhymes took ${current.seconds.toFixed(1)} s.`}
        </Text>
        <View style={styles.buttons}>
          <Button
            label="Type a word"
            onPress={() => {
              setInput('');
              setScreen({name: 'type'});
            }}
          />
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

/** Says that there are no such rhymes, and where there are some. */
function nothingFor(group: RhymeGroup | undefined, filter: Filter): string {
  if (!group) {
    return 'There are no rhymes of this kind for this word. Try another kind.';
  }
  const others = SYLLABLES.filter(n =>
    group.lists.some(list => matches(list, n)),
  ).map(n => (n === MOST ? `${n}+` : `${n}`));
  const count = `${filter.syllables}${filter.syllables === MOST ? '+' : ''}`;
  return (
    `There are no rhymes of this kind with ${count} ${
      filter.syllables === 1 ? 'syllable' : 'syllables'
    }. ` + `There are some with ${others.join(', ')}.`
  );
}

function Choice(props: {
  label: string;
  selected: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected: props.selected}}
      style={[styles.button, props.selected && styles.chosen]}
      onPress={props.onPress}>
      <Text style={styles.text}>{props.label}</Text>
    </Pressable>
  );
}
