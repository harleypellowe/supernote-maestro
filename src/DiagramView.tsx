import React from 'react';
import {StyleSheet, Text, View, type ViewStyle} from 'react-native';
import {layoutOf} from './diagram';
import {barreOf, type Shape} from './shapes';

const UNIT = 18; // Between two strings.
const FRET = 22;
const DOT = 14;
const STRINGS = [0, 1, 2, 3, 4, 5];
const LEFT = 12;
const TOP = 24;

/** Shows a chord diagram on the screen. */
export function DiagramView({shape}: {shape: Shape}): React.JSX.Element {
  const {firstFret, rows} = layoutOf(shape);
  const barre = barreOf(shape);
  const width = 5 * UNIT;
  const height = rows * FRET;
  const yOf = (fret: number) => TOP + (fret - firstFret + 0.5) * FRET;
  const black = (key: string, style: ViewStyle) => (
    <View key={key} style={[styles.black, style]} />
  );
  return (
    <View style={{width: LEFT + width + 36, height: TOP + height + 4}}>
      {STRINGS.map(s =>
        black(`string ${s}`, {
          left: LEFT + s * UNIT - 1,
          top: TOP,
          width: 2,
          height,
        }),
      )}
      {Array.from({length: rows + 1}, (_, row) =>
        black(`fret ${row}`, {
          left: LEFT - 1,
          top: TOP + row * FRET - 1,
          width: width + 2,
          height: 2,
        }),
      )}
      {firstFret === 1 ? (
        black('nut', {
          left: LEFT - 1,
          top: TOP - 5,
          width: width + 2,
          height: 6,
        })
      ) : (
        <Text
          style={[
            styles.label,
            {left: LEFT + width + 10, top: yOf(firstFret) - 10},
          ]}>
          {firstFret}fr
        </Text>
      )}
      {barre &&
        black('barre', {
          left: LEFT + barre.from * UNIT,
          top: yOf(barre.fret) - 4,
          width: (barre.to - barre.from) * UNIT,
          height: 8,
        })}
      {shape.map((fret, s) =>
        fret > 0 ? (
          black(`dot ${s}`, {
            left: LEFT + s * UNIT - DOT / 2,
            top: yOf(fret) - DOT / 2,
            width: DOT,
            height: DOT,
            borderRadius: DOT / 2,
          })
        ) : (
          <Text
            key={`mark ${s}`}
            style={[styles.mark, {left: LEFT + s * UNIT - UNIT / 2}]}>
            {fret === 0 ? 'o' : 'x'}
          </Text>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  black: {position: 'absolute', backgroundColor: '#000000'},
  mark: {
    position: 'absolute',
    top: 0,
    width: UNIT,
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 18,
    color: '#000000',
  },
  label: {position: 'absolute', fontSize: 14, lineHeight: 20, color: '#000000'},
});
