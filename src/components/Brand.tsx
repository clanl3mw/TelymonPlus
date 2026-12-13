import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, font, spacing } from '../theme';

export function Brand({
  size = 34,
  showName = true,
}: {
  size?: number;
  showName?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Image
        source={require('../assets/logo.png')}
        style={{ width: size, height: size }}
      />
      {showName && (
        <Text style={[styles.name, { fontSize: size * 0.6 }]}>
          Telymon<Text style={styles.plus}>+</Text>
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: {
    color: colors.text,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontSize: font.title,
  },
  plus: { color: colors.primary },
});
