import React, { forwardRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { colors, font, radius, spacing } from '../theme';

type Props = TextInputProps & { label?: string };

export const TextField = forwardRef<TextInput, Props>(
  ({ label, style, ...rest }, ref) => {
    const [focused, setFocused] = useState(false);
    return (
      <View style={styles.wrap}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
          onFocus={e => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[styles.input, focused && styles.focused, style]}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: {
    color: colors.textMuted,
    fontSize: font.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  input: {
    color: colors.text,
    fontSize: font.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 2,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  focused: { borderColor: colors.primary },
});
