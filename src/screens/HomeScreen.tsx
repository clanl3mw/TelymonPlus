import React, { useCallback, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TVFocusGuideView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useApp } from '../storage/AppStore';
import { normalize } from '../m3u/parser';
import type { Channel } from '../m3u/types';
import { Brand } from '../components/Brand';
import { Focusable } from '../components/Focusable';
import { ChannelCard, cardMetrics } from '../components/ChannelCard';
import { TextField } from '../components/TextField';
import { Button } from '../components/Button';
import { colors, font, isTV, radius, s, spacing } from '../theme';

export const SEARCH = '__search';
export const FAVS = '__favs';
export const RECENT = '__recent';
export const ALL = '__all';
export const GUIDE = '__guide';

/** Lives in the App root so it survives opening the player. */
export interface HomeState {
  section: string;
  query: string;
  /** Channel to give the remote's focus to when coming back from the player */
  focusId?: string;
}

type Props = {
  state: HomeState;
  onChange(next: Partial<HomeState>): void;
  onPlay(list: Channel[], index: number): void;
  onManagePlaylists(): void;
  /** Opens the TV guide with the channels of the current section */
  onOpenGuide(list: Channel[]): void;
};

type NavProps = {
  k: string;
  label: string;
  count?: number;
  active: boolean;
  preferred?: boolean;
  onSelect(k: string): void;
};

function SectionItem({
  k,
  label,
  count,
  active,
  preferred,
  onSelect,
}: NavProps) {
  return (
    <Focusable
      onPress={() => onSelect(k)}
      style={[styles.navItem, active && styles.navActive]}
      hasTVPreferredFocus={preferred}
    >
      {focused => (
        <View style={styles.navRow}>
          <Text
            numberOfLines={1}
            style={[styles.navText, (focused || active) && styles.navTextOn]}
          >
            {label}
          </Text>
          {count != null && count > 0 ? (
            <Text style={styles.navCount}>{count}</Text>
          ) : null}
        </View>
      )}
    </Focusable>
  );
}

function Chip({ k, label, active, onSelect }: NavProps) {
  return (
    <Focusable
      onPress={() => onSelect(k)}
      style={[styles.chip, active && styles.chipOn]}
    >
      <Text
        style={[styles.chipText, active && styles.navTextOn]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Focusable>
  );
}

export function HomeScreen({
  state,
  onChange,
  onPlay,
  onManagePlaylists,
  onOpenGuide,
}: Props) {
  const app = useApp();
  const guide = app.epg.status === 'ready';
  const { width } = useWindowDimensions();
  const wide = width >= 700;
  const { section, query, focusId } = state;
  const listRef = useRef<Channel[]>([]);
  const setSection = useCallback(
    (s2: string) => {
      if (s2 === GUIDE) {
        // The guide shows the channels on screen (all of them from search/empty sections)
        onOpenGuide(listRef.current.length ? listRef.current : app.channels);
        return;
      }
      onChange({ section: s2, focusId: undefined });
    },
    [onChange, onOpenGuide, app.channels],
  );
  const setQuery = useCallback(
    (q: string) => onChange({ query: q }),
    [onChange],
  );

  const byId = useMemo(
    () => new Map(app.channels.map(c => [c.id, c])),
    [app.channels],
  );
  const byGroup = useMemo(() => {
    const m = new Map<string, Channel[]>();
    for (const c of app.channels) {
      const arr = m.get(c.group);
      if (arr) arr.push(c);
      else m.set(c.group, [c]);
    }
    return m;
  }, [app.channels]);
  const searchIndex = useMemo(
    () => app.channels.map(c => normalize(`${c.name} ${c.group}`)),
    [app.channels],
  );

  const list: Channel[] = useMemo(() => {
    switch (section) {
      case ALL:
        return app.channels;
      case FAVS:
        return app.channels.filter(c => app.favorites.has(c.id));
      case RECENT:
        return app.recents.map(id => byId.get(id)).filter(Boolean) as Channel[];
      case SEARCH: {
        const q = normalize(query.trim());
        if (!q) return [];
        const terms = q.split(/\s+/);
        const out: Channel[] = [];
        for (let i = 0; i < app.channels.length && out.length < 300; i++) {
          if (terms.every(t => searchIndex[i].includes(t)))
            out.push(app.channels[i]);
        }
        return out;
      }
      default:
        return byGroup.get(section) || [];
    }
  }, [
    section,
    query,
    app.channels,
    app.favorites,
    app.recents,
    byId,
    byGroup,
    searchIndex,
  ]);
  listRef.current = section === SEARCH ? [] : list;

  // Global channel number = position in the full list (stable, like a TV dial)
  const numberOf = useMemo(
    () => new Map(app.channels.map((c, i) => [c.id, i + 1])),
    [app.channels],
  );

  const sidebarW = wide ? s(230) : 0;
  const gridW = width - sidebarW - spacing.lg * 2;
  const target = isTV ? s(130) : wide ? 170 : 150;
  const cols = Math.max(2, Math.floor(gridW / target));
  const cardW = Math.floor(gridW / cols) - spacing.xs * 2;
  const { rowHeight } = cardMetrics(cardW, guide);
  const focusIndex = focusId ? list.findIndex(c => c.id === focusId) : -1;
  const getItemLayout = useCallback(
    (_: unknown, row: number) => ({
      length: rowHeight,
      offset: rowHeight * row,
      index: row,
    }),
    [rowHeight],
  );

  const sections = useMemo(
    () => [
      { key: SEARCH, label: '🔍  Buscar' },
      { key: FAVS, label: `★  Favoritos`, count: app.favorites.size },
      { key: RECENT, label: '⟲  Vistos recientemente' },
      { key: ALL, label: '☰  Todos los canales', count: app.channels.length },
      ...(app.epg.status === 'none'
        ? []
        : [{ key: GUIDE, label: '▦  Guía TV' }]),
    ],
    [app.favorites.size, app.channels.length, app.epg.status],
  );

  const title =
    sections.find(x => x.key === section)?.label.replace(/^\S+\s+/, '') ||
    section;

  const renderItem = useCallback(
    ({ item, index }: { item: Channel; index: number }) => (
      <ChannelCard
        channel={item}
        number={numberOf.get(item.id) || index + 1}
        width={cardW}
        favorite={app.favorites.has(item.id)}
        guide={guide}
        onPress={() => onPlay(list, index)}
        onLongPress={() => app.toggleFavorite(item.id)}
        preferredFocus={index === focusIndex}
      />
    ),
    [numberOf, cardW, app, list, onPlay, focusIndex, guide],
  );

  const empty = (() => {
    if (app.loadState === 'loading') return null;
    if (section === SEARCH)
      return query
        ? 'No hay canales que coincidan.'
        : 'Escribe el nombre de un canal o categoría.';
    if (section === FAVS)
      return isTV
        ? 'Aún no tienes favoritos. Mantén pulsado OK sobre un canal para añadirlo.'
        : 'Aún no tienes favoritos. Mantén pulsado un canal para añadirlo.';
    if (section === RECENT) return 'Aquí aparecerán los canales que veas.';
    return 'Esta lista no tiene canales.';
  })();

  return (
    <View style={[styles.root, wide ? styles.rootWide : null]}>
      {wide ? (
        <TVFocusGuideView
          autoFocus
          style={[styles.sidebar, { width: sidebarW }]}
        >
          <View style={styles.sideHeader}>
            <Brand size={s(34)} />
          </View>
          <Focusable onPress={onManagePlaylists} style={styles.playlistPick}>
            <Text style={styles.playlistLabel}>LISTA</Text>
            <Text style={styles.playlistName} numberOfLines={1}>
              {app.active?.name ?? '—'} ▾
            </Text>
          </Focusable>
          <FlatList
            data={app.groups}
            keyExtractor={g => g}
            ListHeaderComponent={
              <View style={styles.navGroup}>
                {sections.map(x => (
                  <SectionItem
                    key={x.key}
                    k={x.key}
                    label={x.label}
                    count={x.count}
                    active={section === x.key}
                    preferred={section === x.key && focusIndex < 0}
                    onSelect={setSection}
                  />
                ))}
                {app.groups.length > 0 && (
                  <Text style={styles.navHeading}>CATEGORÍAS</Text>
                )}
              </View>
            }
            renderItem={({ item }) => (
              <SectionItem
                k={item}
                label={item}
                count={byGroup.get(item)?.length}
                active={section === item}
                preferred={section === item && focusIndex < 0}
                onSelect={setSection}
              />
            )}
            initialNumToRender={20}
          />
        </TVFocusGuideView>
      ) : (
        <View>
          <View style={styles.topBar}>
            <Brand size={30} />
            <Button
              title={app.active?.name ?? 'Listas'}
              variant="ghost"
              onPress={onManagePlaylists}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {sections.map(x => (
              <Chip
                key={x.key}
                k={x.key}
                label={x.label}
                active={section === x.key}
                onSelect={setSection}
              />
            ))}
            {app.groups.map(g => (
              <Chip
                key={g}
                k={g}
                label={g}
                active={section === g}
                onSelect={setSection}
              />
            ))}
          </ScrollView>
        </View>
      )}

      <TVFocusGuideView autoFocus style={styles.content}>
        <View style={styles.contentHeader}>
          <Text style={styles.h1} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.count}>{list.length} canales</Text>
        </View>

        {section === SEARCH && (
          <View style={styles.search}>
            <TextField
              placeholder="Buscar canal o categoría…"
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
              hasTVPreferredFocus={focusIndex < 0}
            />
          </View>
        )}

        {app.loadState === 'loading' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={styles.muted}>Cargando {app.active?.name}…</Text>
          </View>
        )}
        {app.loadState === 'error' && (
          <View style={styles.center}>
            <Text style={styles.error}>{app.loadError}</Text>
            <View style={styles.row}>
              <Button
                title="Reintentar"
                onPress={app.reload}
                hasTVPreferredFocus
              />
              <Button
                title="Mis listas"
                variant="ghost"
                onPress={onManagePlaylists}
              />
            </View>
          </View>
        )}

        {app.loadState === 'ready' && (
          <FlatList
            key={`${section}-${cols}`}
            data={list}
            numColumns={cols}
            keyExtractor={c => c.id}
            renderItem={renderItem}
            getItemLayout={getItemLayout}
            initialScrollIndex={
              focusIndex > 0 ? Math.floor(focusIndex / cols) : undefined
            }
            contentContainerStyle={styles.grid}
            initialNumToRender={cols * 4}
            maxToRenderPerBatch={cols * 4}
            windowSize={7}
            removeClippedSubviews={!isTV}
            ListEmptyComponent={
              empty ? (
                <Text style={[styles.muted, styles.empty]}>{empty}</Text>
              ) : null
            }
          />
        )}
      </TVFocusGuideView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  rootWide: { flexDirection: 'row' },
  sidebar: {
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingHorizontal: spacing.sm,
  },
  sideHeader: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  playlistPick: {
    marginBottom: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.background,
  },
  playlistLabel: {
    color: colors.textDim,
    fontSize: font.caption - 1,
    fontWeight: '700',
    letterSpacing: 1,
  },
  playlistName: {
    color: colors.accent,
    fontSize: font.body,
    fontWeight: '700',
    marginTop: 2,
  },
  navGroup: { gap: 2 },
  navHeading: {
    color: colors.textDim,
    fontSize: font.caption - 1,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  navItem: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm - 1,
    marginVertical: 1,
  },
  navActive: { backgroundColor: 'rgba(37, 99, 235, 0.18)' },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  navText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: font.body,
    fontWeight: '600',
  },
  navTextOn: { color: colors.text },
  navCount: { color: colors.textDim, fontSize: font.caption },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  chips: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm - 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    maxWidth: 220,
  },
  chipOn: { backgroundColor: colors.primary },
  chipText: { color: colors.textMuted, fontSize: font.body, fontWeight: '600' },
  content: { flex: 1, paddingHorizontal: spacing.lg },
  contentHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  h1: {
    color: colors.text,
    fontSize: font.heading,
    fontWeight: '800',
    flexShrink: 1,
  },
  count: { color: colors.textDim, fontSize: font.body },
  search: { paddingBottom: spacing.md, maxWidth: 520 },
  grid: { paddingBottom: spacing.xl },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  muted: { color: colors.textMuted, fontSize: font.body },
  empty: { marginTop: spacing.xl, textAlign: 'center' },
  error: {
    color: colors.danger,
    fontSize: font.title,
    textAlign: 'center',
    maxWidth: 520,
  },
});
