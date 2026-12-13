import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Focusable } from './Focusable';
import { ChannelLogo } from './ChannelLogo';
import { ProgressBar } from './ProgressBar';
import { colors, font, radius, spacing } from '../theme';
import type { Channel } from '../m3u/types';
import { useNow, useProgrammes } from '../epg/store';
import { nowNext, progress } from '../epg/guide';

type Props = {
  channel: Channel;
  number: number;
  width: number;
  favorite: boolean;
  /** Show what is on now (the playlist has a TV guide) */
  guide?: boolean;
  onPress(): void;
  onLongPress(): void;
  preferredFocus?: boolean;
};

const PAD = spacing.sm;
const BORDER = 2;
const LINE = Math.round(font.body * 1.3);
const CAP_LINE = Math.round(font.caption * 1.35);
const BAR = 3;
const EPG_H = CAP_LINE + spacing.xs + BAR;

/** Cards have a fixed, computable height so the grid can jump straight to a channel. */
export function cardMetrics(width: number, guide = false) {
  const inner = width - PAD * 2 - BORDER * 2;
  const logoH = Math.round((inner * 10) / 16);
  const text = guide ? LINE + EPG_H : LINE * 2;
  const rowHeight =
    spacing.xs * 2 + BORDER * 2 + PAD * 2 + logoH + spacing.sm + text;
  return { logoH, rowHeight };
}

function OnNow({ channel }: { channel: Channel }) {
  const list = useProgrammes(channel);
  const now = useNow();
  const p = nowNext(list, now).now;
  return (
    <View style={styles.epg}>
      <Text numberOfLines={1} style={[styles.onNow, !p && styles.onNowEmpty]}>
        {p ? p.title : list === undefined ? ' ' : 'Sin información'}
      </Text>
      <ProgressBar value={p ? progress(p, now) : 0} height={BAR} />
    </View>
  );
}

function ChannelCardBase({
  channel,
  number,
  width,
  favorite,
  guide,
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
          <View
            style={[
              styles.logoWrap,
              { height: cardMetrics(width, guide).logoH },
            ]}
          >
            <ChannelLogo
              uri={channel.logo}
              name={channel.name}
              size={width * 0.46}
            />
            <Text style={styles.number}>{number}</Text>
            {favorite && <Text style={styles.fav}>★</Text>}
          </View>
          <Text
            numberOfLines={guide ? 1 : 2}
            style={[
              styles.name,
              guide ? styles.nameOne : styles.nameTwo,
              focused && styles.nameFocused,
            ]}
          >
            {channel.name}
          </Text>
          {guide && <OnNow channel={channel} />}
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
    marginTop: spacing.sm,
    fontWeight: '600',
  },
  nameOne: { height: LINE },
  nameTwo: { height: LINE * 2 },
  nameFocused: { color: colors.text },
  epg: { height: EPG_H, justifyContent: 'space-between' },
  onNow: {
    color: colors.accent,
    fontSize: font.caption,
    lineHeight: CAP_LINE,
    height: CAP_LINE,
  },
  onNowEmpty: { color: colors.textDim },
});
