import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { colors } from '../theme';

/** Thin bar showing how much of a programme has aired (0..1). */
export function ProgressBar({
  value,
  height = 3,
  style,
}: {
  value: number;
  height?: number;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.track, { height, borderRadius: height }, style]}>
      <View
        style={[
          styles.fill,
          { width: `${Math.round(value * 100)}%`, borderRadius: height },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary },
});
