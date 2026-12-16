import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import type {Bar, Strum} from './sequence';
import {Button, styles} from './ui';

/** An arrow for a strum, drawn with borders so that it does not depend on a font. */
export function StrumMark({strum}: {strum: Strum}): React.JSX.Element {
  return (
    <View style={own.mark}>
      {strum === 'up' && <View style={own.upHead} />}
      {strum && <View style={own.shaft} />}
      {strum === 'down' && <View style={own.downHead} />}
    </View>
  );
}

/** A bar in the editor, with its chords over its strums over its words. */
export function BarView(props: {
  bar: Bar;
  number: number;
  width: number;
  isSelected: boolean;
  isCut: boolean;
  /** Which words are selected, as the first and the last number. */
  words: [number, number] | null;
  /** To move the selected words here, if there are any. */
  onMoveHere: (() => void) | null;
  onPress: () => void;
  onPressWord: (word: number) => void;
}): React.JSX.Element {
  const {bar, number, words} = props;
  const slots = bar.strums.length;
  const percent = (count: number) => `${(count / slots) * 100}%` as const;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Bar ${number}`}
      accessibilityState={{selected: props.isSelected}}
      style={[
        own.bar,
        {width: props.width},
        props.isSelected && own.selectedBar,
      ]}
      onPress={props.onPress}>
      <View style={own.header}>
        <Text style={styles.text}>{number}</Text>
        {props.isCut && <Text style={styles.text}>Cut</Text>}
      </View>
      <View style={own.chords}>
        {bar.chords.map(({slot, name}, i) => (
          <Text
            key={slot}
            numberOfLines={1}
            style={[
              styles.chord,
              own.chord,
              {
                left: percent(slot),
                width: percent((bar.chords[i + 1]?.slot ?? slots) - slot),
              },
            ]}>
            {name}
          </Text>
        ))}
      </View>
      <View style={own.strums}>
        {bar.strums.map((strum, slot) => (
          <View key={slot} style={own.slot}>
            <StrumMark strum={strum} />
          </View>
        ))}
      </View>
      <View style={own.words}>
        {bar.words.map((word, i) => {
          const isPicked = !!words && i >= words[0] && i <= words[1];
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{selected: isPicked}}
              style={[own.word, isPicked && styles.picked]}
              onPress={() => props.onPressWord(i)}>
              <Text style={[styles.text, isPicked && styles.picked]}>
                {word}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {props.onMoveHere && (
        <Button
          label="Move here"
          name={`Move here, to bar ${number}`}
          onPress={props.onMoveHere}
        />
      )}
    </Pressable>
  );
}

// Half the width of an arrow.
const HEAD = 6;

const own = StyleSheet.create({
  bar: {padding: 10, gap: 4, borderWidth: 2, borderColor: '#000000'},
  // The same size, with the extra border taken from the padding.
  selectedBar: {borderWidth: 6, padding: 6},
  header: {flexDirection: 'row', justifyContent: 'space-between'},
  chords: {height: 34},
  chord: {position: 'absolute', top: 0},
  strums: {flexDirection: 'row'},
  slot: {flex: 1, alignItems: 'flex-start'},
  mark: {width: 2 * HEAD, height: 28, alignItems: 'center'},
  shaft: {width: 2, flex: 1, backgroundColor: '#000000'},
  downHead: {
    width: 0,
    height: 0,
    borderLeftWidth: HEAD,
    borderRightWidth: HEAD,
    borderTopWidth: HEAD + 3,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#000000',
  },
  upHead: {
    width: 0,
    height: 0,
    borderLeftWidth: HEAD,
    borderRightWidth: HEAD,
    borderBottomWidth: HEAD + 3,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#000000',
  },
  words: {flexDirection: 'row', flexWrap: 'wrap', minHeight: 48},
  // Wide and high enough to tap short words, too.
  word: {
    minWidth: 32,
    minHeight: 48,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
