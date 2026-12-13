import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TVFocusGuideView,
  useTVEventHandler,
  useWindowDimensions,
  View,
} from 'react-native';
import type { Channel } from '../m3u/types';
import { useApp } from '../storage/AppStore';
import { Button } from '../components/Button';
import { ChannelLogo } from '../components/ChannelLogo';
import { Focusable } from '../components/Focusable';
import { ProgressBar } from '../components/ProgressBar';
import { useNow, useProgrammes } from '../epg/store';
import {
  type Cell,
  cellAt,
  floorToSlot,
  formatDay,
  formatRange,
  formatTime,
  HOUR,
  MINUTE,
  progress,
  rowCells,
} from '../epg/guide';
import { colors, font, isTV, radius, s, spacing } from '../theme';

const ROW_H = s(56);
const CH_W = s(200);
const SLOT = 30 * MINUTE;
/** How far the guide can be moved from "now" (the TV keeps 6 h back and 48 h ahead) */
const MIN_BACK = 4 * HOUR;
const MAX_AHEAD = 36 * HOUR;
/** A focus change this recent means the key press moved the focus (not an edge press) */
const FOCUS_SETTLE_MS = 150;

type Props = {
  list: Channel[];
  /** Channel to start on (the one being watched, or the first) */
  focusId?: string;
  onPlay(list: Channel[], index: number): void;
  onBack(): void;
};

interface Focused {
  row: number;
  index: number;
  count: number;
  cell: Cell;
  channel: Channel;
  at: number;
}

type RowProps = {
  channel: Channel;
  row: number;
  number: number;
  from: number;
  to: number;
  ppm: number;
  gridW: number;
  /** Only the row that must take the focus gets a time */
  targetTime: number | null;
  onFocusCell(f: Omit<Focused, 'at'>): void;
  onPress(row: number): void;
};

const GuideRow = memo(function GuideRowBase({
  channel,
  row,
  number,
  from,
  to,
  ppm,
  gridW,
  targetTime,
  onFocusCell,
  onPress,
}: RowProps) {
  const list = useProgrammes(channel);
  const now = useNow();
  const cells = useMemo(() => rowCells(list, from, to), [list, from, to]);
  const target = targetTime == null ? -1 : cellAt(cells, targetTime);

  return (
    <View style={styles.row}>
      <View style={styles.channel}>
        <Text style={styles.chNum}>{number}</Text>
        <ChannelLogo uri={channel.logo} name={channel.name} size={s(32)} />
        <Text style={styles.chName} numberOfLines={2}>
          {channel.name}
        </Text>
      </View>
      <TVFocusGuideView
        trapFocusLeft
        trapFocusRight
        style={[styles.cells, { width: gridW }]}
      >
        {cells.map((c, i) => {
          const live = !!c.programme && c.start <= now && now < c.stop;
          const past = c.stop <= now;
          return (
            <Focusable
              key={c.key}
              hasTVPreferredFocus={i === target}
              onFocus={() =>
                onFocusCell({
                  row,
                  index: i,
                  count: cells.length,
                  cell: c,
                  channel,
                })
              }
              onPress={() => onPress(row)}
              style={[
                styles.cell,
                live && styles.cellLive,
                past && styles.cellPast,
                {
                  left: (c.from - from) * ppm,
                  width: Math.max(4, (c.to - c.from) * ppm - 3),
                },
              ]}
              focusedStyle={styles.cellFocused}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.cellTitle,
                  !c.programme && styles.cellEmpty,
                  past && styles.cellTitlePast,
                ]}
              >
                {c.start < from ? '‹ ' : ''}
                {c.programme
                  ? c.programme.title
                  : list === undefined
                  ? '…'
                  : 'Sin información'}
              </Text>
              {c.programme && (c.to - c.from) * ppm > s(70) && (
                <Text numberOfLines={1} style={styles.cellTime}>
                  {formatTime(c.start)}
                </Text>
              )}
            </Focusable>
          );
        })}
      </TVFocusGuideView>
    </View>
  );
});

function Details({ focused, now }: { focused: Focused | null; now: number }) {
  if (!focused) return <View style={styles.details} />;
  const p = focused.cell.programme;
  const live = !!p && p.start <= now && now < p.stop;
  return (
    <View style={styles.details}>
      <Text style={styles.detChannel} numberOfLines={1}>
        {focused.channel.name.toUpperCase()}
      </Text>
      <Text style={styles.detTitle} numberOfLines={1}>
        {p ? p.title : 'Sin información de la guía'}
      </Text>
      {p && (
        <View style={styles.detMeta}>
          {live && <Text style={styles.detLive}>● AHORA</Text>}
          <Text style={styles.detTime}>
            {formatDay(p.start, now)} · {formatRange(p)}
            {p.category ? ` · ${p.category}` : ''}
          </Text>
          {live && (
            <ProgressBar
              value={progress(p, now)}
              height={4}
              style={styles.detBar}
            />
          )}
        </View>
      )}
      {p?.desc ? (
        <Text style={styles.detDesc} numberOfLines={2}>
          {p.desc}
        </Text>
      ) : null}
    </View>
  );
}

export function GuideScreen({ list, focusId, onPlay, onBack }: Props) {
  const app = useApp();
  const now = useNow();
  const { width } = useWindowDimensions();
  const windowMin = width >= 700 ? 120 : 90;
  const gridW = width - CH_W - spacing.lg * 2;
  const ppm = gridW / (windowMin * MINUTE);

  const startRow = Math.max(
    0,
    list.findIndex(c => c.id === focusId),
  );
  const base = floorToSlot(now);
  const [from, setFrom] = useState(() => floorToSlot(Date.now()));
  const to = from + windowMin * MINUTE;
  const [target, setTarget] = useState<{ row: number; time: number } | null>(
    () => ({ row: startRow, time: Date.now() }),
  );
  const [focused, setFocused] = useState<Focused | null>(null);
  const focusedRef = useRef<Focused | null>(null);
  const followNow = useRef(true);

  const numberOf = useMemo(
    () => new Map(app.channels.map((c, i) => [c.id, i + 1])),
    [app.channels],
  );

  const clamp = useCallback(
    (t: number) => Math.min(base + MAX_AHEAD, Math.max(base - MIN_BACK, t)),
    [base],
  );

  const onFocusCell = useCallback((f: Omit<Focused, 'at'>) => {
    const full = { ...f, at: Date.now() };
    focusedRef.current = full;
    setFocused(full);
    // The requested cell got the focus: stop asking for it (rows remount while scrolling)
    setTarget(t => (t && t.row === f.row ? null : t));
  }, []);

  const onPress = useCallback(
    (row: number) => onPlay(list, row),
    [list, onPlay],
  );

  /** Moves the window one hour, keeping the focus on the same or the adjacent programme. */
  const shift = useCallback(
    (dir: 1 | -1) => {
      const f = focusedRef.current;
      const next = clamp(from + dir * HOUR);
      if (next === from) return;
      followNow.current = false;
      if (f) {
        // Right: the instant the focused cell ends is still the same programme if it was cut,
        // or the next one. Left: the instant before it starts, same idea.
        setTarget({ row: f.row, time: dir > 0 ? f.cell.to : f.cell.from - 1 });
      }
      setFrom(next);
    },
    [clamp, from],
  );

  // D-pad at the edge of a row moves the time window
  useTVEventHandler(evt => {
    const f = focusedRef.current;
    if (!evt || !f) return;
    if (Date.now() - f.at < FOCUS_SETTLE_MS) return;
    if (evt.eventType === 'right' && f.index === f.count - 1) shift(1);
    else if (evt.eventType === 'left' && f.index === 0) shift(-1);
  });

  // Keep "now" in view as time passes, unless the user moved away on purpose
  useEffect(() => {
    if (followNow.current && now >= to) setFrom(floorToSlot(now));
  }, [now, to]);

  const moveBy = (dir: 1 | -1) => {
    followNow.current = false;
    setTarget(null);
    setFrom(f => clamp(f + dir * HOUR));
  };
  const goNow = () => {
    followNow.current = true;
    setTarget(null);
    setFrom(floorToSlot(Date.now()));
  };

  const slots = useMemo(() => {
    const out: number[] = [];
    for (let t = from; t < to; t += SLOT) out.push(t);
    return out;
  }, [from, to]);

  const renderItem = useCallback(
    ({ item, index }: { item: Channel; index: number }) => (
      <GuideRow
        channel={item}
        row={index}
        number={numberOf.get(item.id) || index + 1}
        from={from}
        to={to}
        ppm={ppm}
        gridW={gridW}
        targetTime={target && target.row === index ? target.time : null}
        onFocusCell={onFocusCell}
        onPress={onPress}
      />
    ),
    [numberOf, from, to, ppm, gridW, target, onFocusCell, onPress],
  );

  const header = (
    <View style={styles.header}>
      {!isTV && <Button title="←" variant="ghost" onPress={onBack} />}
      <Text style={styles.h1}>Guía TV</Text>
      <Text style={styles.day}>
        {formatDay(from, now)} · {formatTime(from)} – {formatTime(to)}
      </Text>
      <View style={styles.flex} />
      <Button title="◀ Antes" variant="ghost" onPress={() => moveBy(-1)} />
      <Button title="Ahora" variant="ghost" onPress={goNow} />
      <Button title="Después ▶" variant="ghost" onPress={() => moveBy(1)} />
    </View>
  );

  if (app.epg.status !== 'ready') {
    const e = app.epg;
    return (
      <View style={styles.root}>
        {header}
        <View style={styles.center}>
          {e.status === 'loading' && (
            <>
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={styles.muted}>
                Descargando la guía… la primera vez puede tardar un poco.
              </Text>
            </>
          )}
          {e.status === 'error' && (
            <>
              <Text style={styles.error}>{e.message}</Text>
              <Button
                title="Reintentar"
                onPress={app.reloadEpg}
                hasTVPreferredFocus
              />
            </>
          )}
          {e.status === 'none' && (
            <Text style={styles.muted}>
              Esta lista no trae guía de programación. Puedes añadir un enlace
              EPG en «Mis listas».
            </Text>
          )}
          <Button title="Volver" variant="ghost" onPress={onBack} />
        </View>
      </View>
    );
  }

  const nowX = now >= from && now < to ? (now - from) * ppm : null;

  return (
    <View style={styles.root}>
      {header}
      <Details focused={focused} now={now} />
      <View style={styles.ruler}>
        <View style={{ width: CH_W }} />
        <View style={[styles.rulerTrack, { width: gridW }]}>
          {slots.map(t => (
            <Text key={t} style={[styles.slot, { left: (t - from) * ppm }]}>
              {formatTime(t)}
            </Text>
          ))}
        </View>
      </View>
      <View style={styles.flex}>
        <FlatList
          data={list}
          keyExtractor={c => c.id}
          renderItem={renderItem}
          getItemLayout={(_, i) => ({
            length: ROW_H,
            offset: ROW_H * i,
            index: i,
          })}
          initialScrollIndex={startRow > 2 ? startRow - 2 : undefined}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          extraData={target}
        />
        {nowX != null && (
          <View
            pointerEvents="none"
            style={[styles.nowLine, { left: spacing.lg + CH_W + nowX }]}
          />
        )}
      </View>
      {isTV && (
        <Text style={styles.hint}>
          OK ver canal · ◀ ▶ al borde para cambiar de hora · ATRÁS salir
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  h1: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  day: {
    color: colors.accent,
    fontSize: font.body,
    fontWeight: '700',
    marginLeft: spacing.sm,
  },
  details: {
    height: s(128),
    overflow: 'hidden',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  detChannel: {
    color: colors.accent,
    fontSize: font.caption,
    fontWeight: '700',
    letterSpacing: 1,
  },
  detTitle: { color: colors.text, fontSize: font.title + 2, fontWeight: '800' },
  detMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detLive: { color: colors.danger, fontSize: font.caption, fontWeight: '800' },
  detTime: { color: colors.textMuted, fontSize: font.body },
  detBar: { width: s(120) },
  detDesc: {
    color: colors.textMuted,
    fontSize: font.caption + 1,
    lineHeight: (font.caption + 1) * 1.35,
  },
  ruler: {
    flexDirection: 'row',
    height: s(26),
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  rulerTrack: { borderBottomWidth: 1, borderBottomColor: colors.border },
  slot: {
    position: 'absolute',
    top: s(4),
    color: colors.textMuted,
    fontSize: font.caption,
    fontWeight: '700',
    paddingLeft: 4,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  row: {
    height: ROW_H,
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
  },
  channel: {
    width: CH_W,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  chNum: {
    color: colors.textDim,
    fontSize: font.caption,
    width: s(28),
    textAlign: 'right',
  },
  chName: {
    flex: 1,
    color: colors.text,
    fontSize: font.caption + 1,
    fontWeight: '600',
  },
  cells: { height: ROW_H },
  cell: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
  },
  cellLive: { backgroundColor: colors.surfaceRaised },
  cellPast: { opacity: 0.55 },
  cellFocused: { backgroundColor: colors.primary, borderColor: colors.text },
  cellTitle: {
    color: colors.text,
    fontSize: font.caption + 1,
    fontWeight: '600',
  },
  cellTitlePast: { color: colors.textMuted },
  cellEmpty: { color: colors.textDim, fontWeight: '400' },
  cellTime: { color: colors.textMuted, fontSize: font.caption - 1 },
  nowLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.danger,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  muted: {
    color: colors.textMuted,
    fontSize: font.body,
    textAlign: 'center',
    maxWidth: 560,
  },
  error: {
    color: colors.danger,
    fontSize: font.title,
    textAlign: 'center',
    maxWidth: 560,
  },
  hint: {
    color: colors.textDim,
    fontSize: font.caption,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
});
