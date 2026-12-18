import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {styles} from './ui';

/** Where to report bugs and ideas. assets/support-qr.png is made from it by scripts/support-qr.py. */
export const ISSUES =
  'https://github.com/harleypellowe/supernote-maestro/issues';

/** How to report a bug, ask for a feature or give feedback. */
export function Support(): React.JSX.Element {
  return (
    <>
      <Text style={styles.text}>
        Found a bug, or have an idea or other feedback? Please create an issue
        on GitHub. Scan the code with your phone, or open this link on a
        computer:
      </Text>
      <Text style={[styles.text, styles.strong]} selectable>
        {ISSUES.replace(/^https:\/\//, '')}
      </Text>
      <Image
        source={require('../assets/support-qr.png')}
        style={localStyles.code}
        accessibilityLabel={`QR code for ${ISSUES}`}
      />
      <View style={styles.group}>
        <Text style={styles.chord}>For a bug, please say</Text>
        <Text style={styles.text}>
          Which Supernote you have, and its software version, from Settings.
        </Text>
        <Text style={styles.text}>
          What you did, what you expected, and what happened instead.
        </Text>
        <Text style={styles.text}>
          Any message that Bard showed. A photo of the screen helps.
        </Text>
      </View>
      <Text style={styles.text}>
        Issues on GitHub are public, so leave out anything private from your
        notes. Creating one needs a free GitHub account.
      </Text>
    </>
  );
}

const localStyles = StyleSheet.create({
  // As many pixels as the picture, so that e-ink shows it sharp.
  code: {width: 296, height: 296},
});
