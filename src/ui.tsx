import React from 'react';
import {Pressable, StyleSheet, Text} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';

export const message = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

export const close = () => PluginManager.closePluginView();

/** Gives the screen time to show what changed before slow work starts. */
export const afterRedraw = () =>
  new Promise<void>(resolve => setTimeout(resolve, 100));

export function Button(props: {
  label: string;
  /** For screen readers, if the label is not clear enough. */
  name?: string;
  narrow?: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.name}
      style={[styles.button, props.narrow && styles.narrow]}
      onPress={props.onPress}>
      <Text style={styles.text}>{props.label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#ffffff', padding: 40, gap: 24},
  scroll: {flex: 1},
  content: {gap: 20},
  title: {fontSize: 28, fontWeight: '700', color: '#000000'},
  text: {fontSize: 20, lineHeight: 30, color: '#000000'},
  input: {
    borderWidth: 2,
    borderColor: '#000000',
    fontSize: 20,
    paddingHorizontal: 16,
    minHeight: 56,
    color: '#000000',
  },
  cards: {flexDirection: 'row', flexWrap: 'wrap', gap: 16},
  card: {
    minWidth: 160,
    maxWidth: 240,
    padding: 12,
    gap: 8,
    borderWidth: 2,
    borderColor: '#000000',
  },
  // The same size as a card, with the extra border taken from the padding.
  selected: {borderWidth: 6, padding: 8},
  narrow: {minWidth: 72},
  group: {gap: 8},
  keys: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8},
  mode: {width: 72},
  string: {alignItems: 'center', gap: 8},
  row: {flexDirection: 'row', alignItems: 'center', gap: 24},
  // As wide as the longest text, so that the buttons stay where they are.
  distance: {minWidth: 240, textAlign: 'center'},
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 56,
    gap: 16,
  },
  box: {
    width: 32,
    height: 32,
    padding: 5,
    borderWidth: 2,
    borderColor: '#000000',
  },
  tick: {flex: 1, backgroundColor: '#000000'},
  chord: {fontSize: 24, fontWeight: '700', color: '#000000'},
  strong: {fontWeight: '700'},
  // Words to tap in a paragraph, with room between the lines for a pen or a finger.
  words: {fontSize: 22, lineHeight: 44, color: '#000000'},
  picked: {backgroundColor: '#000000', color: '#ffffff'},
  // A line of lyrics to tap, with its count of syllables on the left.
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minHeight: 56,
    padding: 12,
    gap: 16,
    borderWidth: 2,
    borderColor: '#000000',
  },
  count: {minWidth: 72},
  letter: {minWidth: 28},
  lineText: {flex: 1, gap: 4},
  // The part of a line that is tapped to correct it, next to its button.
  lineMain: {flex: 1, flexDirection: 'row', gap: 16, minHeight: 48},
  // Stays at the bottom of the screen, under what scrolls.
  footer: {borderTopWidth: 2, borderColor: '#000000', paddingTop: 16, gap: 12},
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: 24, marginTop: 16},
  button: {
    minHeight: 48,
    minWidth: 120,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
  // The same size as a button, with the extra border taken from the padding.
  chosen: {borderWidth: 6, paddingHorizontal: 20},
});
