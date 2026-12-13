import React, { useState } from 'react';
import { Image, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors } from '../theme';

/** Channel logo with a monogram fallback when the provider has no (or a broken) logo. */
export function ChannelLogo({
  uri,
  name,
  size,
  style,
}: {
  uri?: string;
  name: string;
  size: number;
  style?: ViewStyle;
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase();

  return (
    <View style={[styles.box, { width: size, height: size }, style]}>
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={styles.img}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.32 }]}>
          {initials || 'TV'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  img: { width: '100%', height: '100%' },
  initials: { color: colors.accent, fontWeight: '800' },
});
