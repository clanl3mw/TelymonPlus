import React from 'react';
import { ActivityIndicator, StyleSheet, Text, ViewStyle } from 'react-native';
import { Focusable } from './Focusable';
import { colors, font, radius, spacing } from '../theme';

type Props = {
  title: string;
  onPress(): void;
  variant?: 'primary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  hasTVPreferredFocus?: boolean;
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
  hasTVPreferredFocus,
}: Props) {
  return (
    <Focusable
      onPress={onPress}
      disabled={disabled || loading}
      hasTVPreferredFocus={hasTVPreferredFocus}
      style={[
        styles.btn,
        styles[variant],
        (disabled || loading) && styles.disabled,
        style,
      ]}
      focusedStyle={variant === 'primary' ? styles.primaryFocused : undefined}
    >
      {loading ? (
        <ActivityIndicator color={colors.text} />
      ) : (
        <Text
          style={[
            styles.text,
            variant === 'danger' && { color: colors.danger },
          ]}
        >
          {title}
        </Text>
      )}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  btn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.primary },
  primaryFocused: { backgroundColor: colors.primary, borderColor: colors.text },
  ghost: { backgroundColor: colors.surface },
  danger: { backgroundColor: colors.surface },
  disabled: { opacity: 0.5 },
  text: { color: colors.text, fontSize: font.body, fontWeight: '700' },
});
