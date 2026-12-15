import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {formIdOf, saveFormId} from './defaults';
import {
  formGroups,
  isChordLine,
  isOwn,
  makeForm,
  ownForms,
  patternText,
  rhymesOf,
  targetsFor,
  valueOf,
  type Form,
  type LineRhyme,
} from './forms';
import {readLines} from './lasso';
import {CREDITS} from './notices';
import {isLoaded, loadDictionary} from './rhymes';
import {RhymesView, type GivenWord} from './RhymesView';
import {ALL_NOTES, readSettings, saveSetting} from './settings';
import {
  countLine,
  countText,
  offBy,
  stressOf,
  usualCount,
  type LineCount,
  type Target,
  type WordCount,
} from './syllables';
import {afterRedraw, Button, close, message, styles} from './ui';

interface Line {
  /** As it was read or typed, or null if it could not be read. */
  text: string | null;
  count: LineCount | null;
  /** True for a line that is not lyrics, such as chord names or "Chorus". */
  leftOut: boolean;
}

type Screen =
  | {name: 'working'; text: string}
  | {name: 'failed'; text: string}
  | {name: 'lines'; problem?: string}
  | {name: 'edit'; index: number}
  | {name: 'forms'; problem?: string}
  | {name: 'make'; problem?: string}
  | {name: 'delete'; form: Form}
  | {name: 'start'}
  | {name: 'rhymes'; given: GivenWord}
  | {name: 'credits'};

const lineOf = (text: string | null): Line => ({
  text,
  count: text === null ? null : countLine(text),
  leftOut: text !== null && isChordLine(text),
});

const NOTHING_TYPED = {name: '', pattern: '', rhyme: ''};

/** Syllables in each lassoed line. Starts again whenever `run` changes. */
export function SyllablesView({run}: {run: number}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'working',
    text: 'Reading the lines…',
  });
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  // The forms that the user made.
  const [own, setOwn] = useState<Form[]>([]);
  // The line of the form that the first line of the selection is compared with, from 0.
  const [start, setStart] = useState(0);
  const [typed, setTyped] = useState(NOTHING_TYPED);
  const selection = useRef<GivenWord['selection'] | null>(null);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);
  const seconds = useRef(0);
  // Settings are saved one after the other, so that the last choice wins.
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const open = useCallback(async () => {
    const id = ++task.current;
    setScreen({name: 'working', text: 'Reading the lines…'});
    await afterRedraw();
    try {
      const began = Date.now();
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
      const took = (Date.now() - began) / 1000;
      let made: Form[] = [];
      let chosen: Form | null = null;
      let problem: string | undefined;
      try {
        await saving.current;
        made = ownForms(await readSettings(ALL_NOTES));
        const formId = formIdOf(await readSettings(read.target.notePath));
        chosen =
          [...formGroups().flatMap(group => group.forms), ...made].find(
            f => f.id === formId,
          ) ?? null;
      } catch (e) {
        console.warn('Reading the forms failed', e);
        problem = 'Your forms, and the form for this note, could not be read.';
      }
      if (id === task.current) {
        seconds.current = took;
        selection.current = read;
        setOwn(made);
        setForm(chosen);
        setStart(0);
        setLines(read.lines.map(line => lineOf(line.text)));
        setScreen({name: 'lines', problem});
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

  const back = () => setScreen({name: 'lines'});

  const edit = (index: number) => {
    setInput(lines[index].text ?? '');
    setScreen({name: 'edit', index});
  };

  const change = (index: number, next: (line: Line) => Line) =>
    setLines(lines.map((line, i) => (i === index ? next(line) : line)));

  const save = (index: number) => {
    change(index, line => {
      const next = lineOf(input.trim());
      const wasChords = line.text !== null && isChordLine(line.text);
      // What the user chose stays, unless the line turned into chords or into lyrics.
      return next.leftOut === wasChords
        ? {...next, leftOut: line.leftOut}
        : next;
    });
    back();
  };

  const inTurn = (action: () => Promise<void>) => {
    const result = saving.current.then(action);
    saving.current = result.catch(() => {});
    return result;
  };

  const choose = async (next: Form | null) => {
    const id = ++task.current;
    const path = selection.current!.target.notePath;
    setForm(next);
    setStart(0);
    back();
    try {
      await inTurn(() => saveFormId(path, next && next.id));
    } catch (e) {
      console.warn('Saving the form failed', e);
      if (id === task.current) {
        setScreen({
          name: 'lines',
          problem:
            'The form could not be saved for this note. It is used only until you close Maestro.',
        });
      }
    }
  };

  const make = async () => {
    let made: Form;
    try {
      made = makeForm(typed.name, typed.pattern, typed.rhyme, [
        ...formGroups().flatMap(group => group.forms),
        ...own,
      ]);
    } catch (e) {
      setScreen({name: 'make', problem: message(e)});
      return;
    }
    const id = ++task.current;
    setScreen({name: 'working', text: 'Saving the form…'});
    try {
      await inTurn(() => saveSetting(ALL_NOTES, made.id, valueOf(made)));
    } catch (e) {
      console.warn('Saving a form failed', e);
      if (id === task.current) {
        setScreen({
          name: 'make',
          problem: 'The form could not be saved. Try again.',
        });
      }
      return;
    }
    if (id === task.current) {
      setOwn([...own, made].sort((a, b) => a.name.localeCompare(b.name)));
      setTyped(NOTHING_TYPED);
      await choose(made);
    }
  };

  const remove = async (old: Form) => {
    const id = ++task.current;
    const path = selection.current!.target.notePath;
    setScreen({name: 'working', text: 'Deleting the form…'});
    try {
      await inTurn(async () => {
        await saveSetting(ALL_NOTES, old.id, null);
        if (form?.id === old.id) {
          await saveFormId(path, null);
        }
      });
    } catch (e) {
      console.warn('Deleting a form failed', e);
      if (id === task.current) {
        setScreen({
          name: 'forms',
          problem: `“${old.name}” could not be deleted. Try again.`,
        });
      }
      return;
    }
    if (id === task.current) {
      setOwn(own.filter(f => f.id !== old.id));
      if (form?.id === old.id) {
        setForm(null);
        setStart(0);
      }
      setScreen({name: 'forms'});
    }
  };

  if (screen.name === 'rhymes') {
    return <RhymesView run={0} given={screen.given} onBack={back} />;
  }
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
      case 'forms':
        return renderForms(screen.problem);
      case 'make':
        return renderMake(screen.problem);
      case 'delete':
        return (
          <>
            <Text style={styles.text}>
              {`Delete “${screen.form.name}”? Notes that use it will have no form.`}
            </Text>
            <View style={styles.buttons}>
              <Button label="Delete" onPress={() => remove(screen.form)} />
              <Button label="Back" onPress={() => setScreen({name: 'forms'})} />
            </View>
          </>
        );
      case 'start':
        return (
          <>
            <Text style={styles.text}>
              Which line of the form does your selection start with?
            </Text>
            <View style={styles.keys}>
              {form?.lines.map((_, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`Start at line ${i + 1}`}
                  accessibilityState={{selected: i === start}}
                  style={[
                    styles.button,
                    styles.narrow,
                    i === start && styles.chosen,
                  ]}
                  onPress={() => {
                    setStart(i);
                    back();
                  }}>
                  <Text style={styles.text}>{i + 1}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.buttons}>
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
        return renderLines(screen.problem);
    }
  }

  function renderForms(problem?: string) {
    const groups = [
      ...formGroups(),
      ...(own.length > 0 ? [{title: 'Your own', forms: own}] : []),
    ];
    return (
      <>
        <Text style={styles.chord}>Choose a form</Text>
        {problem && <Text style={styles.text}>{problem}</Text>}
        <Text style={styles.text}>
          A form sets how many syllables each line should have. Maestro
          remembers it for this note.
        </Text>
        <View style={styles.row}>
          <Button label="No form" onPress={() => choose(null)} />
          <Button
            label="Make your own"
            onPress={() => setScreen({name: 'make'})}
          />
          <Button label="Back" onPress={back} />
        </View>
        {groups.map(group => (
          <View key={group.title} style={styles.group}>
            <Text style={styles.chord}>{group.title}</Text>
            {group.forms.map(item => (
              <View key={item.id} style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}: ${patternText(item)}`}
                  accessibilityState={{selected: item.id === form?.id}}
                  style={[
                    styles.line,
                    styles.lineMain,
                    item.id === form?.id && styles.selected,
                  ]}
                  onPress={() => choose(item)}>
                  <Text style={[styles.text, styles.lineText]}>
                    <Text style={styles.strong}>{item.name}</Text>
                    {`: ${patternText(item)}`}
                  </Text>
                </Pressable>
                {isOwn(item) && (
                  <Button
                    label="Delete"
                    name={`Delete ${item.name}`}
                    onPress={() => setScreen({name: 'delete', form: item})}
                  />
                )}
              </View>
            ))}
          </View>
        ))}
      </>
    );
  }

  function renderMake(problem?: string) {
    const field = (key: keyof typeof typed, label: string) => (
      <View style={styles.group}>
        <Text style={styles.text}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          style={styles.input}
          value={typed[key]}
          onChangeText={text => setTyped({...typed, [key]: text})}
          autoCorrect={false}
        />
      </View>
    );
    return (
      <>
        <Text style={styles.chord}>Make your own form</Text>
        {problem && <Text style={[styles.text, styles.strong]}>{problem}</Text>}
        {field('name', 'Name')}
        {field(
          'pattern',
          'Syllables in each line, such as 8-6-8-6. For a line of 7 to 9, type 7:9.',
        )}
        {field(
          'rhyme',
          'Rhymes, such as ABAB, if you like. Lines with the same letter should rhyme.',
        )}
        <View style={styles.buttons}>
          <Button label="Save" onPress={make} />
          <Button label="Back" onPress={() => setScreen({name: 'forms'})} />
        </View>
      </>
    );
  }

  function renderLines(problem?: string) {
    const used = lines.filter(line => !line.leftOut);
    const counts = used.flatMap(line => (line.count ? [line.count] : []));
    const usual = form ? null : usualCount(counts);
    const targets = form
      ? targetsFor(
          form,
          lines.map(line => line.leftOut),
          start,
        )
      : [];
    const rhymes = form
      ? rhymesOf(
          form,
          lines.map(({count, leftOut}) => ({
            lastWord: count?.words[count.words.length - 1]?.word ?? null,
            leftOut,
          })),
          start,
        )
      : [];
    const guessed = counts.some(count => count.guessed);
    return (
      <>
        <Text style={styles.chord}>Syllables</Text>
        {problem && <Text style={styles.text}>{problem}</Text>}
        <View style={styles.row}>
          <Button
            label={`Form: ${form?.name ?? 'none'}`}
            onPress={() => setScreen({name: 'forms'})}
          />
          {form && form.lines.length > 1 && (
            <Button
              label={`Starts at line ${start + 1}`}
              onPress={() => setScreen({name: 'start'})}
            />
          )}
        </View>
        {form ? (
          renderAbout(form, used.length)
        ) : (
          <Text style={styles.text}>
            {usual === null
              ? counts.length > 1
                ? 'The lines have different numbers of syllables.'
                : 'Lasso several lines to compare them, or choose a form.'
              : `Most lines have ${usual} ${
                  usual === 1 ? 'syllable' : 'syllables'
                }. The others are marked.`}
          </Text>
        )}
        <Text style={styles.text}>
          {`Words without a number have one syllable.${
            guessed
              ? ' A question mark means the word is not in the dictionary, so Maestro guessed.'
              : ''
          } Tap a line to correct it. Leave out lines that are not sung, such as “Chorus”.`}
        </Text>
        {lines.map((line, i) => (
          <View key={i} style={styles.line}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Correct line ${i + 1}`}
              style={styles.lineMain}
              onPress={() => edit(i)}>
              {rhymes[i] && (
                <Text style={[styles.chord, styles.letter]}>
                  {rhymes[i]!.letter}
                </Text>
              )}
              <Text style={[styles.chord, styles.count]}>
                {line.leftOut ? '–' : line.count ? countText(line.count) : '?'}
              </Text>
              <View style={styles.lineText}>
                <Text style={styles.text}>{lineText(line)}</Text>
                {!line.leftOut &&
                  line.count &&
                  line.count.words.length > 0 &&
                  (usual !== null
                    ? offUsual(line.count, usual)
                    : form &&
                      targets[i] &&
                      offTarget(line.count, targets[i]!, form))}
                {rhymes[i] && rhymeNote(rhymes[i]!)}
              </View>
            </Pressable>
            <View style={styles.group}>
              <Button
                label={line.leftOut ? 'Put back' : 'Leave out'}
                name={`${line.leftOut ? 'Put back' : 'Leave out'} line ${
                  i + 1
                }`}
                onPress={() =>
                  change(i, old => ({...old, leftOut: !old.leftOut}))
                }
              />
              {rhymes[i]?.match?.kind === 'none' && (
                <Button
                  label="Find rhymes"
                  name={`Find rhymes for line ${i + 1}`}
                  onPress={() =>
                    setScreen({
                      name: 'rhymes',
                      given: {
                        word: rhymes[i]!.match!.word,
                        selection: selection.current!,
                      },
                    })
                  }
                />
              )}
            </View>
          </View>
        ))}
        <Text style={styles.text}>
          {`Reading and counting took ${seconds.current.toFixed(1)} s.`}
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

  /** What the form is, and which part of it the selection has. */
  function renderAbout(current: Form, used: number) {
    const length = current.lines.length;
    const last = start + used;
    return (
      <View style={styles.group}>
        {current.about && <Text style={styles.text}>{current.about}</Text>}
        <Text style={styles.text}>
          <Text style={styles.strong}>Syllables: </Text>
          {patternText(current)}
        </Text>
        {current.rhythm && (
          <Text style={styles.text}>
            <Text style={styles.strong}>Rhythm: </Text>
            {`${current.rhythm}. The stress under each line is only a guide, because singing can change it.`}
          </Text>
        )}
        {used > 0 && used < length && last <= length && (
          <Text style={styles.text}>
            {used === 1
              ? `Your selection is line ${last} of ${length}.`
              : `Your selection is lines ${start + 1}–${last} of ${length}.`}
          </Text>
        )}
      </View>
    );
  }
}

function lineText({text, count, leftOut}: Line): string {
  if (count === null) {
    return 'Maestro could not read this line. Tap it to type it.';
  }
  return leftOut ? `${text} (left out)` : count.words.map(wordText).join(' ');
}

/** As in "alone (2)", "fire (1–2)" or "flurbing (2?)". One syllable needs no number. */
function wordText(word: WordCount): string {
  if (word.max === 1 && !word.guessed) {
    return word.word;
  }
  return `${word.word} (${countText(word)}${word.guessed ? '?' : ''})`;
}

function offUsual(count: LineCount, usual: number) {
  const off = offBy(count, {min: usual, max: usual});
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

function offTarget(count: LineCount, target: Target, form: Form) {
  const off = offBy(count, target);
  return (
    <>
      {form.rhythm && (
        <Text style={styles.text}>{stressOf(count, target)}</Text>
      )}
      {off !== 0 && (
        <Text style={[styles.text, styles.strong]}>
          {`${Math.abs(off)} ${off > 0 ? 'over' : 'under'} (target ${countText(
            target,
          )})`}
        </Text>
      )}
    </>
  );
}

/** Says nothing for a perfect rhyme, or for the first line with its letter. */
function rhymeNote({match}: LineRhyme) {
  if (!match || match.kind === 'perfect') {
    return null;
  }
  const {kind, word} = match;
  const isOff = kind === 'none';
  return (
    <Text style={[styles.text, isOff && styles.strong]}>
      {isOff
        ? `does not rhyme with “${word}”`
        : kind === 'near'
        ? `near rhyme with “${word}”`
        : kind === 'same'
        ? `same word as before: “${word}”`
        : kind === 'sound'
        ? `sounds the same as “${word}”`
        : `Maestro can’t tell if this rhymes with “${word}”`}
    </Text>
  );
}
