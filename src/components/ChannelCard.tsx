import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Focusable } from './Focusable';
import { ChannelLogo } from './ChannelLogo';
import { colors, font, radius, spacing } from '../theme';
import type { Channel } from '../m3u/types';

type Props = {
  channel: Channel;
  number: number;
  width: number;
  favorite: boolean;
  onPress(): void;
  onLongPress(): void;
  preferredFocus?: boolean;
};

const PAD = spacing.sm;
const BORDER = 2;
const LINE = Math.round(font.body * 1.3);

/** Cards have a fixed, computable height so the grid can jump straight to a channel. */
export function cardMetrics(width: number) {
  const inner = width - PAD * 2 - BORDER * 2;
  const logoH = Math.round((inner * 10) / 16);
  const rowHeight =
    spacing.xs * 2 + BORDER * 2 + PAD * 2 + logoH + spacing.sm + LINE * 2;
  return { logoH, rowHeight };
}

function ChannelCardBase({
  channel,
  number,
  width,
  favorite,
  onPress,
  onLongPress,
  preferredFocus,
}: Props) {
  return (
    <Focusable
      grow
      onPress={onPress}
      onLongPress={onLongPress}
      hasTVPreferredFocus={preferredFocus}
      style={[styles.card, { width }]}
    >
      {focused => (
        <>
          <View style={[styles.logoWrap, { height: cardMetrics(width).logoH }]}>
            <ChannelLogo
              uri={channel.logo}
              name={channel.name}
              size={width * 0.46}
            />
            <Text style={styles.number}>{number}</Text>
            {favorite && <Text style={styles.fav}>★</Text>}
          </View>
          <Text
            numberOfLines={2}
            style={[styles.name, focused && styles.nameFocused]}
          >
            {channel.name}
          </Text>
        </>
      )}
    </Focusable>
  );
}

export const ChannelCard = memo(ChannelCardBase);

const styles = StyleSheet.create({
  card: {
    margin: spacing.xs,
    padding: PAD,
    borderWidth: BORDER,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
  },
  logoWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  number: {
    position: 'absolute',
    left: 6,
    top: 4,
    color: colors.textDim,
    fontSize: font.caption,
    fontWeight: '700',
  },
  fav: {
    position: 'absolute',
    right: 6,
    top: 2,
    color: colors.favorite,
    fontSize: font.body,
  },
  name: {
    color: colors.textMuted,
    fontSize: font.body,
    lineHeight: LINE,
    height: LINE * 2,
    marginTop: spacing.sm,
    fontWeight: '600',
  },
  nameFocused: { color: colors.text },
});
