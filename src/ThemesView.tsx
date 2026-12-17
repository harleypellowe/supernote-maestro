import React, {useState} from 'react';
import {Pressable, Text, View} from 'react-native';
import {THEMES} from './themes';
import {Button, close, styles} from './ui';
import {toggled, WordTool, type LyricsProps} from './WordTool';

// How many words of a theme the list shows.
const SAMPLES = 8;

/** Themes for songs, with words that suit them. */
export function ThemesView(props: LyricsProps): React.JSX.Element {
  const [open, setOpen] = useState<number | null>(null);
  // From all themes.
  const [chosen, setChosen] = useState<string[]>([]);
  return (
    // A new one scrolls to the top.
    <WordTool
      key={open}
      {...props}
      chosen={chosen}
      onChoose={setChosen}
      useLabel="Use these">
      {open === null ? renderList() : renderTheme(open)}
    </WordTool>
  );

  function renderList() {
    return (
      <>
        <Text style={styles.text}>
          {`What is your song about? Tap a theme to see words for it. You can choose words from several themes, and then ${
            props.selection
              ? 'write them into your note'
              : 'add them to the end of your lyrics'
          }.`}
        </Text>
        {THEMES.map(({name, words}, i) => {
          const count = words.filter(word => chosen.includes(word)).length;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              style={styles.line}
              onPress={() => setOpen(i)}>
              <View style={styles.lineText}>
                <Text style={styles.chord}>{name}</Text>
                <Text style={styles.text}>
                  {`${words.slice(0, SAMPLES).join(', ')}…`}
                </Text>
              </View>
              {count > 0 && (
                <Text style={styles.text}>{`${count} chosen`}</Text>
              )}
            </Pressable>
          );
        })}
        <View style={styles.buttons}>
          <Button label="Close" onPress={close} />
        </View>
      </>
    );
  }

  function renderTheme(index: number) {
    const {name, words} = THEMES[index];
    const move = (by: number) =>
      setOpen((index + by + THEMES.length) % THEMES.length);
    return (
      <>
        <Text style={styles.chord}>{name}</Text>
        <View style={styles.keys}>
          <Button label="All themes" onPress={() => setOpen(null)} />
          <Button label="Previous theme" onPress={() => move(-1)} />
          <Button label="Next theme" onPress={() => move(1)} />
        </View>
        <Text style={styles.text}>
          Tap the words you like. Tap one again to remove it.
        </Text>
        <View style={styles.keys}>
          {words.map(word => {
            const isChosen = chosen.includes(word);
            return (
              <Pressable
                key={word}
                accessibilityRole="button"
                accessibilityState={{selected: isChosen}}
                style={[styles.button, isChosen && styles.picked]}
                onPress={() => setChosen(toggled(chosen, word))}>
                <Text style={[styles.text, isChosen && styles.picked]}>
                  {word}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </>
    );
  }
}
