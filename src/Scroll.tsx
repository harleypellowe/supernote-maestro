import React, {useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

// The smallest part of the bar that is black, so that it can be seen in a long text.
const MIN_THUMB = 48;

/**
 * A view that scrolls, with a bar next to it if there is more than fits. The bar of Android is
 * grey and goes away, which is hard to see on e-ink.
 */
export function Scroll({
  style,
  children,
  ref,
  onScroll,
  onLayout,
  ...props
}: Omit<ScrollViewProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** For scrolling from the code, as Performance does. */
  ref?: React.Ref<ScrollView>;
}): React.JSX.Element {
  const [height, setHeight] = useState(0);
  const [content, setContent] = useState(0);
  const [offset, setOffset] = useState(0);
  // Sizes can be off by a rounding error.
  const hidden = content - height;
  const isLong = height > 0 && hidden > 1;
  const thumb = Math.min(
    height,
    Math.max(MIN_THUMB, (height * height) / Math.max(content, 1)),
  );
  const top =
    Math.min(1, Math.max(0, offset / Math.max(hidden, 1))) * (height - thumb);
  return (
    <View style={style}>
      <ScrollView
        {...props}
        ref={ref}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
        onLayout={event => {
          setHeight(event.nativeEvent.layout.height);
          onLayout?.(event);
        }}
        onContentSizeChange={(_, size) => setContent(size)}
        onScroll={event => {
          setOffset(event.nativeEvent.contentOffset.y);
          onScroll?.(event);
        }}>
        {children}
      </ScrollView>
      {isLong && (
        <View pointerEvents="none" style={own.bar}>
          <View style={own.track} />
          <View
            testID="scroll-thumb"
            style={[own.thumb, {top, height: thumb}]}
          />
        </View>
      )}
    </View>
  );
}

const own = StyleSheet.create({
  // In the margin of the screen, so that what scrolls has the same width with and without it.
  bar: {position: 'absolute', top: 0, bottom: 0, right: -26, width: 12},
  track: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 5,
    width: 2,
    backgroundColor: '#000000',
  },
  thumb: {
    position: 'absolute',
    left: 0,
    width: 12,
    borderRadius: 6,
    backgroundColor: '#000000',
  },
});
