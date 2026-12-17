import React, {useEffect, useRef, useState} from 'react';
import {Pressable, Text, TextInput, View} from 'react-native';
import {useBack} from './back';
import {saveFormId} from './defaults';
import {
  formGroups,
  isOwn,
  makeForm,
  patternText,
  rhymesOf,
  targetsFor,
  valueOf,
  type Form,
  type LineRhyme,
} from './forms';
import {linesOf} from './draft';
import {planSheet} from './insertChart';
import {InsertView} from './InsertView';
import {
  correctLine,
  hasKeptWords,
  isStillThere,
  typedLines,
  writtenWords,
  type LyricLine,
  type WrittenWord,
} from './lines';
import {isLoaded, loadDictionary} from './rhymes';
import {inTurn, type SavedForms} from './savedForms';
import {ALL_NOTES, saveSetting} from './settings';
import {drawLyrics} from './sheet';
import {
  countText,
  offBy,
  stressOf,
  usualCount,
  type LineCount,
  type Target,
  type WordCount,
} from './syllables';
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
  | {name: 'lines'; problem?: string}
  | {name: 'edit'; index: number}
  | {name: 'type'; text: string}
  | {name: 'insert'}
  | {name: 'forms'; problem?: string}
  | {name: 'make'; problem?: string}
  | {name: 'delete'; form: Form}
  | {name: 'start'};

const NOTHING_TYPED = {name: '', pattern: '', rhyme: ''};

const allText = (lines: LyricLine[]) =>
  lines.map(line => line.text ?? '').join('\n');

/** A dictionary to look a word up in. */
export type LookUp = 'rhymes' | 'thesaurus';

/**
 * The lyrics. It counts the syllables in each line, and compares them with a form.
 * If nothing is selected, the user can type the lyrics here.
 */
export function SyllablesView({
  lines,
  setLines,
  notePath,
  isTyped,
  saved,
  note,
  timing,
  onReadAgain,
  onKeep,
  onLookUp,
  onWriting,
}: {
  lines: LyricLine[];
  setLines: (lines: LyricLine[]) => void;
  notePath: string;
  /** Whether the user types the lines, instead of selecting them. */
  isTyped: boolean;
  saved: SavedForms;
  /** What another tool changed in the lyrics. A new object shows the lyrics again. */
  note: {text?: string} | null;
  /** How long reading took. */
  timing: string;
  onReadAgain: () => void;
  /** Saves typed lines as Maestro closes, when nothing has to be counted any more. */
  onKeep: (texts: string[]) => void;
  /** Looks up a word, to find another one in place of one of the lyrics. */
  onLookUp: (tool: LookUp, word: string, replace: WrittenWord | null) => void;
  /** Says when the lyrics are being written into the note. */
  onWriting: (isWriting: boolean) => void;
}): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({
    name: 'lines',
    problem: saved.problem,
  });
  const [input, setInput] = useState('');
  const [form, setForm] = useState(saved.form);
  // The forms that the user made.
  const [own, setOwn] = useState(saved.own);
  // The line of the form that the first line of the selection is compared with, from 0.
  const [start, setStart] = useState(0);
  const [typed, setTyped] = useState(NOTHING_TYPED);
  // Goes up with every new task, so that results of an earlier one are ignored.
  const task = useRef(0);

  // The word that the user tapped, to do something with it.
  const [tapped, setTapped] = useState<WrittenWord | null>(null);
  const picked = tapped && isStillThere(lines, tapped) ? tapped : null;

  useEffect(() => {
    if (note) {
      setTapped(null);
      // What the user is typing stays.
      setScreen(now =>
        now.name === 'working' || now.name === 'type'
          ? now
          : {name: 'lines', problem: note.text},
      );
    }
  }, [note]);

  const back = () => setScreen({name: 'lines'});

  const applyText = async (text: string) => {
    const texts = linesOf(text);
    if (!isLoaded() && texts.length > 0) {
      setScreen({
        name: 'working',
        text: 'Opening the dictionary. The first time takes a few seconds…',
      });
      await afterRedraw();
    }
    loadDictionary();
    setLines(typedLines(texts, lines));
    back();
  };

  const edit = (index: number) => {
    setInput(lines[index].text ?? '');
    setTapped(null);
    setScreen({name: 'edit', index});
  };

  const change = (index: number, next: (line: LyricLine) => LyricLine) =>
    setLines(lines.map((line, i) => (i === index ? next(line) : line)));

  const save = (index: number) => {
    change(index, line => correctLine(line, input.trim()));
    back();
  };

  const hasNewText =
    (screen.name === 'type' && screen.text.trim() !== allText(lines).trim()) ||
    (screen.name === 'edit' &&
      input.trim() !== (lines[screen.index].text ?? '').trim());
  const isFirstScreen =
    screen.name === 'lines' ||
    screen.name === 'working' ||
    (screen.name === 'type' && lines.length === 0);
  useBack(
    isFirstScreen
      ? null
      : () => {
          if (screen.name === 'make' || screen.name === 'delete') {
            setScreen({name: 'forms'});
          } else if (screen.name === 'type' && hasNewText) {
            // Only Cancel gives up what was typed.
            applyText(screen.text);
          } else if (screen.name === 'edit' && hasNewText) {
            save(screen.index);
          } else {
            back();
          }
        },
  );
  useBeforeClose(() => {
    if (!isTyped || !hasNewText) {
      return;
    }
    if (screen.name === 'type') {
      onKeep(linesOf(screen.text));
    } else if (screen.name === 'edit') {
      onKeep(
        lines.map((line, i) =>
          i === screen.index ? input.trim() : line.text ?? '',
        ),
      );
    }
  });

  const choose = async (next: Form | null) => {
    const id = ++task.current;
    setForm(next);
    setStart(0);
    back();
    try {
      await inTurn(() => saveFormId(notePath, next && next.id));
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
    setScreen({name: 'working', text: 'Deleting the form…'});
    try {
      await inTurn(async () => {
        await saveSetting(ALL_NOTES, old.id, null);
        if (form?.id === old.id) {
          await saveFormId(notePath, null);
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

  if (screen.name === 'insert') {
    return (
      <InsertView
        name="your lyrics"
        what="lyrics"
        hasChords={false}
        planFor={where =>
          planSheet(
            (width, size) =>
              drawLyrics(
                lines.map(line => line.text ?? ''),
                width,
                size,
              ),
            where,
            notePath,
          )
        }
        onBack={back}
        onWriting={onWriting}
        onDone={close}
      />
    );
  }
  return (
    <>
      <Scroll
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {renderScreen()}
      </Scroll>
      {screen.name === 'lines' && picked && renderPicked(picked)}
    </>
  );

  function renderPicked(word: WrittenWord) {
    return (
      <View style={styles.footer}>
        <Text style={styles.chord}>{`“${word.word}”`}</Text>
        <View style={styles.keys}>
          <Button
            label="Find rhymes"
            onPress={() => onLookUp('rhymes', word.word, word)}
          />
          <Button
            label="Thesaurus"
            onPress={() => onLookUp('thesaurus', word.word, word)}
          />
          <Button label="Correct the line" onPress={() => edit(word.line)} />
          <Button label="Cancel" onPress={() => setTapped(null)} />
        </View>
      </View>
    );
  }

  /** The words of a line, to tap, with their syllables. */
  function renderWords(line: LyricLine, index: number) {
    const words = writtenWords(lines, index);
    return (
      <View style={styles.lyrics}>
        {words.map((word, i) => {
          const isPicked =
            !!picked &&
            picked.line === index &&
            picked.position === word.position &&
            picked.before === word.before;
          const count = line.count?.words[i];
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{selected: isPicked}}
              style={[styles.lyric, isPicked && styles.picked]}
              onPress={() => setTapped(isPicked ? null : word)}>
              <Text style={[styles.text, isPicked && styles.picked]}>
                {count && !line.leftOut ? wordText(count) : word.word}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  function renderScreen() {
    switch (screen.name) {
      case 'working':
        return <Text style={styles.text}>{screen.text}</Text>;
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
              <Button label="Save" onPress={() => save(screen.index)} />
              <Button label="Cancel" onPress={back} />
            </View>
          </>
        );
      case 'type':
        return renderTyping(screen.text);
      case 'insert':
        return null;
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
              <Button
                label="Cancel"
                onPress={() => setScreen({name: 'forms'})}
              />
            </View>
          </>
        );
      case 'start':
        return (
          <>
            <Text style={styles.text}>
              {`Which line of the form ${
                isTyped ? 'do your lyrics' : 'does your selection'
              } start with?`}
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
          </>
        );
      case 'lines':
        return isTyped && lines.length === 0
          ? renderTyping('', screen.problem)
          : renderLines(screen.problem);
    }
  }

  function renderTyping(text: string, problem?: string) {
    return (
      <>
        {problem && <Text style={styles.text}>{problem}</Text>}
        <Text style={styles.text}>
          Type your lyrics, with a new line for each line of the song and an
          empty one between verses. Maestro keeps them with this note, and can
          write them into it. For lyrics that are in the note already, lasso
          them and open Maestro again.
        </Text>
        <TextInput
          style={[styles.input, styles.area]}
          accessibilityLabel="Lyrics"
          value={text}
          onChangeText={next => setScreen({name: 'type', text: next})}
          multiline
          autoCorrect={false}
          cursorColor="#000000"
        />
        <View style={styles.buttons}>
          <Button label="Save" onPress={() => applyText(text)} />
          {lines.length > 0 && <Button label="Cancel" onPress={back} />}
        </View>
      </>
    );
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
          <Button label="Cancel" onPress={() => setScreen({name: 'forms'})} />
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
                : `${
                    isTyped ? 'Type' : 'Lasso'
                  } several lines to compare them, or choose a form.`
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
          } Tap a word for rhymes or other words, or next to the words to correct the line. Leave out lines that are not sung, such as “Chorus”.`}
        </Text>
        {lines.map((line, i) =>
          isTyped && line.text === '' ? (
            <View key={i} style={styles.verseGap} />
          ) : (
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
                  {line.leftOut
                    ? '–'
                    : line.count
                    ? countText(line.count)
                    : '?'}
                </Text>
                <View style={styles.lineText}>
                  {line.count?.words.length &&
                  (!line.leftOut || hasKeptWords(line.text)) ? (
                    renderWords(line, i)
                  ) : (
                    <Text style={styles.text}>{lineText(line)}</Text>
                  )}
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
                      onLookUp(
                        'rhymes',
                        rhymes[i]!.match!.word,
                        writtenWords(lines, i).pop() ?? null,
                      )
                    }
                  />
                )}
              </View>
            </View>
          ),
        )}
        {timing !== '' && <Text style={styles.text}>{timing}</Text>}
        <View style={styles.buttons}>
          {isTyped ? (
            <>
              <Button
                label="Insert into the note"
                onPress={() => setScreen({name: 'insert'})}
              />
              <Button
                label="Edit all lyrics"
                onPress={() =>
                  setScreen({
                    name: 'type',
                    text: allText(lines),
                  })
                }
              />
            </>
          ) : (
            <Button label="Read again" onPress={onReadAgain} />
          )}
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
              ? `${
                  isTyped ? 'You have' : 'Your selection is'
                } line ${last} of ${length}.`
              : `${isTyped ? 'You have' : 'Your selection is'} lines ${
                  start + 1
                }–${last} of ${length}.`}
          </Text>
        )}
      </View>
    );
  }
}

function lineText({text, count, leftOut}: LyricLine): string {
  if (count === null) {
    return 'Maestro could not read this line. Tap it to type it.';
  }
  return leftOut ? `${text} (left out)` : text ?? '';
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
