import React from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
} from 'react-native';

export interface Tile<T extends string> {
  tool: T;
  title: string;
  image: ImageSourcePropType;
}

const GAP = 24;
const MARGIN = 40; // Of the container.
// The title, the tabs, the button under the tiles, and the space between them.
const OTHERS = 300;
const SMALLEST = 200;

/** Square pictures to open a tool with, as large as the screen has room for. */
export function Tiles<T extends string>(props: {
  tiles: readonly Tile<T>[];
  onPress: (tool: T) => void;
}): React.JSX.Element {
  const {width, height} = useWindowDimensions();
  const sizeIn = (columns: number) => {
    const rows = Math.ceil(props.tiles.length / columns);
    return Math.min(
      (width - 2 * MARGIN - (columns - 1) * GAP) / columns,
      (height - OTHERS - (rows - 1) * GAP) / rows,
    );
  };
  // Four next to each other only if they get larger that way, as on a wide screen.
  const columns = sizeIn(4) > sizeIn(2) ? 4 : 2;
  const size = Math.floor(Math.max(SMALLEST, sizeIn(columns)));
  return (
    <View style={[own.tiles, {maxWidth: columns * size + (columns - 1) * GAP}]}>
      {props.tiles.map(({tool, title, image}) => (
        <Pressable
          key={tool}
          accessibilityRole="button"
          accessibilityLabel={title}
          style={[own.tile, {width: size, height: size}]}
          onPress={() => props.onPress(tool)}>
          <Image source={image} resizeMode="cover" style={own.image} />
          <View style={own.band}>
            <Text style={own.title}>{title}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const own = StyleSheet.create({
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    alignSelf: 'center',
  },
  tile: {
    borderWidth: 3,
    borderColor: '#000000',
    borderRadius: 32,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  image: {position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'},
  // Over the bottom of the picture, so that the name can be read on any of them.
  band: {
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    backgroundColor: '#000000',
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
  },
});
