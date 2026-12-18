import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {
  chordsOverWords,
  isUnknownChord,
  textOfLine,
  withBarLines,
  type SongLine,
} from './song';
import {styles} from './ui';

const KINDS = {chords: 'Chords', lyrics: 'Lyrics', name: 'Name'};

/** What a line is, which the user can change. */
export const kindOfLine = ({isName, kind}: SongLine) =>
  isName ? 'name' : kind;

/** A line of chords, and the lyrics under it if there are some. */
type Block = {index: number; line: SongLine; lyrics?: SongLine};

/** Puts each line of chords together with the lyrics under it. */
function blocksOf(lines: SongLine[]): Block[] {
  const blocks: Block[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const next = lines[index + 1];
    if (
      kindOfLine(line) === 'chords' &&
      next &&
      kindOfLine(next) === 'lyrics' &&
      next.items.length > 0
    ) {
      blocks.push({index, line, lyrics: next});
      index++;
    } else {
      blocks.push({index, line});
    }
  }
  return blocks;
}

/**
 * What Maestro read, as a lead sheet: the chords over the words they were written over, and the
 * chords it does not know in black. Tapping a line corrects it, and the label on the left says what
 * it is.
 */
export function LineSheet(props: {
  lines: SongLine[];
  onCorrect: (index: number) => void;
  onChangeKind: (index: number) => void;
}): React.JSX.Element {
  const {onCorrect, onChangeKind} = props;
  const kind = (index: number, line: SongLine) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Line ${index + 1} has ${
        line.isName ? 'the name of a section' : line.kind
      }. Change it`}
      hitSlop={4}
      style={own.kind}
      onPress={() => onChangeKind(index)}>
      <Text style={[styles.text, styles.underlined]}>
        {KINDS[kindOfLine(line)]}
      </Text>
    </Pressable>
  );
  return (
    <View style={own.sheet}>
      {blocksOf(props.lines).map(({index, line, lyrics}) => {
        if (lyrics) {
          return (
            <View key={index} style={own.block}>
              <View style={own.kinds}>
                {kind(index, line)}
                {kind(index + 1, lyrics)}
              </View>
              <View style={[own.box, own.columns]}>
                {chordsOverWords(line, lyrics).map(({word, chords}, i) => (
                  <View key={i} style={own.column}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Correct the chords of line ${
                        index + 1
                      }`}
                      style={own.chords}
                      onPress={() => onCorrect(index)}>
                      {chords.map((chord, j) => (
                        <ChordName key={j} text={chord} />
                      ))}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Correct the lyrics of line ${
                        index + 2
                      }`}
                      style={own.word}
                      onPress={() => onCorrect(index + 1)}>
                      <Text style={styles.text}>{word}</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          );
        }
        const lineKind = kindOfLine(line);
        return (
          <View
            key={index}
            style={[own.block, lineKind === 'name' && own.nameBlock]}>
            <View style={own.kinds}>{kind(index, line)}</View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Correct line ${index + 1}`}
              style={[own.box, lineKind === 'chords' && own.columns]}
              onPress={() => onCorrect(index)}>
              {lineKind === 'chords' ? (
                withBarLines(line).map((item, i) => (
                  <ChordName key={i} text={item.text} />
                ))
              ) : (
                <Text style={lineKind === 'name' ? styles.title : styles.text}>
                  {textOfLine(line)}
                </Text>
              )}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** A chord name, in black if Maestro does not know it. */
function ChordName({text}: {text: string}): React.JSX.Element {
  const isUnknown = isUnknownChord(text);
  return (
    <Text
      accessibilityLabel={isUnknown ? `${text}, not a known chord` : undefined}
      style={[styles.chord, isUnknown && own.unknown]}>
      {text === '?' ? 'not read' : text}
    </Text>
  );
}

const own = StyleSheet.create({
  sheet: {gap: 12},
  block: {flexDirection: 'row', gap: 16},
  // More room over a new section than between its lines.
  nameBlock: {marginTop: 16},
  // As wide as the longest label, so that the lines line up.
  kinds: {width: 96},
  kind: {minHeight: 48, justifyContent: 'center'},
  box: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 4,
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
  columns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    columnGap: 12,
  },
  // A word with its chords over it.
  column: {minWidth: 24},
  chords: {flexDirection: 'row', gap: 8, minHeight: 44, alignItems: 'flex-end'},
  word: {minHeight: 44, justifyContent: 'center'},
  unknown: {
    backgroundColor: '#000000',
    color: '#ffffff',
    paddingHorizontal: 6,
  },
});
