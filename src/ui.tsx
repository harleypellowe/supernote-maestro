import React, {useEffect, useRef} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import {CREDITS} from './notices';
import {allSaved} from './store';

export const message = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

/** Such as "C → D", or only the name if nothing changes. */
export const arrow = (from: string, to: string) =>
  from === to ? from : `${from} → ${to}`;

export const capoName = (fret: number) =>
  fret > 0 ? `Capo: fret ${fret}` : 'No capo';

// What tools have to do before Maestro closes, with the innermost screen last.
const closing: (() => Promise<void>)[] = [];

/**
 * Saves what is only on the screen before Maestro closes. If it throws, Maestro stays open
 * the first time, and shows why.
 */
export function useBeforeClose(save: () => void | Promise<void>) {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const run = async () => latest.current();
    closing.push(run);
    return () => {
      closing.splice(closing.indexOf(run), 1);
    };
  }, []);
}

/** Closes Maestro once everything is saved, or throws if something could not be. */
export const closeSafely = async () => {
  // A tool saves what a screen inside it has just passed on.
  await Promise.all([...closing].reverse().map(run => run()));
  await allSaved();
  await PluginManager.closePluginView();
};

/** Closes Maestro in any case, after something was written into the note. */
export const close = async () => {
  for (const result of await Promise.allSettled(
    [...closing].reverse().map(run => run()),
  )) {
    if (result.status === 'rejected') {
      console.warn('Saving before closing failed', result.reason);
    }
  }
  await allSaved();
  await PluginManager.closePluginView();
};

/** Gives the screen time to show what changed before slow work starts. */
export const afterRedraw = () =>
  new Promise<void>(resolve => setTimeout(resolve, 100));

export function Button(props: {
  label: string;
  /** For screen readers, if the label is not clear enough. */
  name?: string;
  narrow?: boolean;
  /** The main action of a screen, in black. A screen has at most one. */
  primary?: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.name}
      style={[
        styles.button,
        props.narrow && styles.narrow,
        props.primary && styles.primary,
      ]}
      onPress={props.onPress}>
      <Text style={[styles.text, props.primary && styles.primaryText]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

/** A small square button in the top right corner. */
export function Corner(props: {
  label: string;
  name: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.name}
      hitSlop={8}
      style={styles.square}
      onPress={props.onPress}>
      <Text style={styles.sign}>{props.label}</Text>
    </Pressable>
  );
}

/** A button that stays marked while its choice is the open one. */
export function Choice(props: {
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

// Covers the top corners of a tab, so that they look cut off at an angle. A view without a
// size shows its borders as triangles: a black one, and a smaller white one on top of it.
const CutCorners = () => (
  <>
    <View style={[styles.corner, styles.leftEdge]} />
    <View style={[styles.corner, styles.leftCut]} />
    <View style={[styles.corner, styles.rightEdge]} />
    <View style={[styles.corner, styles.rightCut]} />
  </>
);

/** Tabs, with the open one in black. */
export function Tabs<T extends string>(props: {
  names: readonly T[];
  selected: T;
  onPress: (name: T) => void;
}): React.JSX.Element {
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {props.names.map(name => {
        const isSelected = name === props.selected;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{selected: isSelected}}
            style={[styles.tab, isSelected && styles.picked]}
            onPress={() => props.onPress(name)}>
            <Text style={[styles.chord, isSelected && styles.picked]}>
              {name}
            </Text>
            <CutCorners />
          </Pressable>
        );
      })}
    </View>
  );
}

/** A row of options that belong together, with the chosen one in black. */
export function Toggle<T extends string | number>(props: {
  title: string;
  options: {label: string; value: T}[];
  selected: T;
  onSelect: (value: T) => void;
}): React.JSX.Element {
  return (
    <View style={styles.toggle}>
      <Text style={[styles.text, styles.strong, styles.toggleTitle]}>
        {props.title}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.options}>
        {props.options.map(({label, value}, i) => {
          const isSelected = value === props.selected;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityLabel={`${props.title}: ${label}`}
              accessibilityState={{checked: isSelected}}
              style={[
                styles.segment,
                i > 0 && styles.nextSegment,
                isSelected && styles.picked,
              ]}
              onPress={() => props.onSelect(value)}>
              <Text style={[styles.text, isSelected && styles.picked]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Who made Maestro, and where its dictionaries come from. */
export function Credits(): React.JSX.Element {
  return (
    <>
      <View style={styles.group}>
        <Text style={styles.chord}>Harley Pellowe</Text>
        <Text style={styles.text}>Creator of Maestro</Text>
      </View>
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
    </>
  );
}

// How much of the top corners of a tab is cut off, along each side.
const CUT = 18;

export const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#ffffff', padding: 40, gap: 24},
  scroll: {flex: 1},
  // What a tab shows. The hidden one keeps its state.
  page: {flex: 1, gap: 24},
  hidden: {display: 'none'},
  tabs: {
    flexDirection: 'row',
    gap: 8,
    borderBottomWidth: 2,
    borderColor: '#000000',
  },
  tab: {
    flex: 1,
    minHeight: 56,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: '#000000',
  },
  // Over the border of the tab.
  corner: {
    position: 'absolute',
    top: -2,
    width: 0,
    height: 0,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  // 3 more along the sides makes a line of about 2 across the corner.
  leftEdge: {
    left: -2,
    borderTopWidth: CUT + 3,
    borderRightWidth: CUT + 3,
    borderTopColor: '#000000',
  },
  leftCut: {
    left: -2,
    borderTopWidth: CUT,
    borderRightWidth: CUT,
    borderTopColor: '#ffffff',
  },
  rightEdge: {
    right: -2,
    borderTopWidth: CUT + 3,
    borderLeftWidth: CUT + 3,
    borderTopColor: '#000000',
  },
  rightCut: {
    right: -2,
    borderTopWidth: CUT,
    borderLeftWidth: CUT,
    borderTopColor: '#ffffff',
  },
  toggle: {flexDirection: 'row', alignItems: 'center', gap: 16},
  // As wide as the longest title, so that the rows line up.
  toggleTitle: {minWidth: 104},
  options: {
    flexDirection: 'row',
    flexShrink: 1,
    borderWidth: 2,
    borderColor: '#000000',
  },
  segment: {
    flexShrink: 1,
    minHeight: 52,
    minWidth: 72,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nextSegment: {borderLeftWidth: 2, borderColor: '#000000'},
  content: {gap: 20},
  header: {flexDirection: 'row', alignItems: 'center', gap: 16},
  headerTitle: {flex: 1},
  square: {
    width: 56,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
  sign: {fontSize: 38, lineHeight: 46, fontWeight: '700', color: '#000000'},
  // One meaning of a word, with a line over it.
  meaning: {
    gap: 8,
    borderTopWidth: 2,
    borderColor: '#000000',
    paddingTop: 16,
  },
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
  // For several lines of text.
  area: {minHeight: 240, paddingVertical: 12, textAlignVertical: 'top'},
  // Takes the room that is left, but grows with its text.
  fill: {flexGrow: 1},
  number: {width: 120, textAlign: 'center'},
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
  underlined: {textDecorationLine: 'underline'},
  // Lyrics with marks, with room between the lines to tap a word.
  marked: {lineHeight: 40},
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
  // A word of a line, wide and high enough to tap short ones, too.
  lyric: {
    minWidth: 28,
    minHeight: 48,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  lyrics: {flexDirection: 'row', flexWrap: 'wrap'},
  // A list of words with its title on the left.
  labelled: {flexDirection: 'row', gap: 16},
  // As high as a row of words.
  label: {width: 120, lineHeight: 44},
  settingName: {width: 200},
  // Between two verses.
  verseGap: {height: 12},
  // In line with the words.
  count: {minWidth: 72, lineHeight: 48},
  letter: {minWidth: 28, lineHeight: 48},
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
  primary: {backgroundColor: '#000000'},
  primaryText: {color: '#ffffff', fontWeight: '700'},
  // Actions that are used less, in a row of their own under the main ones.
  more: {flexDirection: 'row', flexWrap: 'wrap', gap: 24},
});
