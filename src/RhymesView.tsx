import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {
  findRhymes,
  isLoaded,
  wordsIn,
  type RhymeGroup,
  type Rhymes,
  type WordList as Syllables,
} from './rhymes';
import {
  afterRedraw,
  Button,
  Choice,
  close,
  Credits,
  message,
  styles,
  Toggle,
} from './ui';
import type {WrittenWord} from './lines';
import {
  findReplaced,
  likeliestWord,
  WordPicker,
  type Asked,
} from './WordPicker';
import {toggled, WordList, WordTool, type LyricsProps} from './WordTool';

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

/** Which rhymes to show. */
interface Filter {
  /** The title of a group. */
  title: string;
  syllables: number;
}

const matches = (list: Syllables, syllables: number) =>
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
  // Without rhymes, until there is a word to look up.
  | {name: 'rhymes'; found: Found | null}
  | {name: 'credits'};

interface Found {
  rhymes: Rhymes;
  filter: Filter;
  /** True to show all words, not only the first ones. */
  isLong: boolean;
  seconds: number;
}

/** The rhyming dictionary. It starts with the word that was asked for, or else the last one. */
export function RhymesView({
  asked,
  timing,
  ...lyrics
}: LyricsProps & {
  /** A word to look up. A new object looks it up again. */
  asked: Asked | null;
  /** How long reading took. */
  timing: string;
}): React.JSX.Element {
  const {lines, selection} = lyrics;
  const [screen, setScreen] = useState<Screen>({name: 'working', text: ''});
  // The rhymes that the user tapped.
  const [chosen, setChosen] = useState<string[]>([]);
  // The word that the user tapped in the lyrics, to replace it.
  const [picked, setPicked] = useState<WrittenWord | null>(null);
  // What the user chose last, also for the next words.
  const wanted = useRef<Filter>({title: KINDS[0].title, syllables: 1});
  const last = useRef<Found | null>(null);
  const lastTry = useRef<[string, number]>(['', 0]);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  const show = useCallback(async (word: string, sound = 0) => {
    const id = ++task.current;
    lastTry.current = [word, sound];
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
      const found = {
        rhymes,
        filter: closest(rhymes.groups, wanted.current),
        isLong: false,
        seconds: (Date.now() - start) / 1000,
      };
      if (id === task.current) {
        last.current = found;
        setScreen({name: 'rhymes', found});
      }
    } catch (e) {
      if (id === task.current) {
        setScreen({name: 'failed', text: message(e)});
      }
    }
  }, []);

  const likeliest = useRef<string | undefined>(undefined);
  likeliest.current = likeliestWord(lines);
  const hasWords = likeliest.current !== undefined;
  useEffect(() => {
    if (asked) {
      setPicked(asked.replace);
      setChosen([]);
      show(wordsIn(asked.word)[0] ?? asked.word);
    } else if (last.current) {
      // The user is working with the rhymes for a word already.
    } else if (likeliest.current) {
      show(likeliest.current);
    } else {
      setScreen({name: 'rhymes', found: null});
    }
    // The lyrics can also be typed after this was opened.
  }, [asked, show, hasWords]);

  useEffect(
    () => () => {
      task.current++;
    },
    [],
  );

  const back = () => setScreen({name: 'rhymes', found: last.current});
  const word = last.current?.rhymes.word;
  return (
    <WordTool
      {...lyrics}
      chosen={screen.name === 'rhymes' ? chosen : []}
      onChoose={setChosen}
      replaced={word === undefined ? null : findReplaced(lines, word, picked)}>
      {renderScreen()}
    </WordTool>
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
              <Button
                label="Try again"
                onPress={() => show(...lastTry.current)}
              />
              <Button label="Close" onPress={close} />
            </View>
          </>
        );
      case 'credits':
        return <Credits onBack={back} />;
      case 'rhymes':
        return (
          <>
            <WordPicker
              lines={lines}
              isTyped={!selection}
              selected={screen.found?.rhymes.word ?? null}
              action="Find rhymes"
              onPick={(next, isTyped) => {
                // A typed word helps to find more for the word of the lyrics.
                if (!isTyped) {
                  setPicked(null);
                }
                show(next);
              }}
            />
            {screen.found && renderRhymes(screen.found)}
            <View style={styles.buttons}>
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

  function renderRhymes(current: Found) {
    const {rhymes, filter, isLong} = current;
    const {like, sounds, sound, groups} = rhymes;
    const change = (changes: Partial<Found>) => {
      const found = {...current, ...changes};
      last.current = found;
      setScreen({name: 'rhymes', found});
    };
    const choose = (changes: Partial<Filter>) => {
      wanted.current = {...filter, ...changes};
      change({filter: wanted.current, isLong: false});
    };
    const group = groups.find(({title}) => title === filter.title);
    const all = (group?.lists ?? [])
      .filter(list => matches(list, filter.syllables))
      .flatMap(list => list.words);
    const shown = isLong ? all : all.slice(0, SHORT_LIST);
    const kinds = KINDS.filter(
      kind =>
        kind !== END_OF_WORD || groups.some(({title}) => title === kind.title),
    );
    return (
      <>
        <Text style={styles.chord}>{`Rhymes for “${rhymes.word}”`}</Text>
        {like && (
          <Text style={styles.text}>
            {`Maestro does not know how “${rhymes.word}” is said. These rhyme with “${like}”, which ends the same way.`}
          </Text>
        )}
        {sounds.length > 0 && (
          <View style={styles.group}>
            <Text style={styles.text}>
              {`How do you say “${rhymes.word}”?`}
            </Text>
            <View style={styles.keys}>
              {sounds.map((example, i) => (
                <Choice
                  key={example}
                  label={example}
                  selected={i === sound}
                  onPress={() => show(rhymes.word, i)}
                />
              ))}
            </View>
          </View>
        )}
        {groups.length === 0 ? (
          <Text style={styles.text}>
            {`Maestro found no rhymes for “${rhymes.word}”. Check that it was read right, or type another word.`}
          </Text>
        ) : (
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
            {all.length === 0 ? (
              <Text style={styles.text}>{nothingFor(group, filter)}</Text>
            ) : (
              <>
                <Text style={styles.text}>
                  Common words come first. Tap one to replace your word with it,
                  or several to keep them.
                </Text>
                <WordList
                  words={shown}
                  chosen={chosen}
                  onToggle={item => setChosen(toggled(chosen, item))}
                  hasMore={shown.length < all.length}
                />
              </>
            )}
            {all.length > SHORT_LIST && (
              <View style={styles.row}>
                <Button
                  label={isLong ? 'Show fewer' : `Show all ${all.length}`}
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
