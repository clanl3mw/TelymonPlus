import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  ViewStyle,
  PressableProps,
} from 'react-native';
import { colors, radius } from '../theme';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  focusedStyle?: StyleProp<ViewStyle>;
  /** Scale up slightly when focused with the remote (10-foot UI cue) */
  grow?: boolean;
  children: React.ReactNode | ((focused: boolean) => React.ReactNode);
};

/**
 * Pressable that shows a clear focus state for D-pad navigation on TV
 * (blue ring from the logo's "+"), and behaves as a normal button on touch screens.
 */
export function Focusable({
  style,
  focusedStyle,
  grow,
  children,
  ...rest
}: Props) {
  return (
    <Pressable
      {...rest}
      style={state => {
        const focused = (state as any).focused as boolean;
        return [
          styles.base,
          style,
          focused && styles.focused,
          focused && grow && styles.grow,
          focused && focusedStyle,
          state.pressed && styles.pressed,
        ];
      }}
    >
      {state => {
        const focused = (state as any).focused as boolean;
        return typeof children === 'function' ? children(focused) : children;
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, borderWidth: 2, borderColor: 'transparent' },
  focused: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
  },
  grow: { transform: [{ scale: 1.06 }] },
  pressed: { opacity: 0.75 },
});
