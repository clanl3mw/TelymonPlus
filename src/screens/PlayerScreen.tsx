import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useTVEventHandler,
  View,
} from 'react-native';
import Video, {
  type OnLoadData,
  type OnVideoErrorData,
  type VideoRef,
} from 'react-native-video';
import type { Channel } from '../m3u/types';
import { VlcVideo, vlcAvailable } from '../components/VlcVideo';
import { describeVideoError } from './playerErrors';
import { useApp } from '../storage/AppStore';
import { ChannelLogo } from '../components/ChannelLogo';
import { Focusable } from '../components/Focusable';
import { Button } from '../components/Button';
import { ProgressBar } from '../components/ProgressBar';
import { useNow, useNowNext } from '../epg/store';
import { formatRange, formatTime, minutesLeft, progress } from '../epg/guide';
import { colors, font, isTV, radius, s, spacing } from '../theme';

const HIDE_AFTER = 5000;
/** Give the server time to close the previous connection (1-connection accounts) */
const SWITCH_DELAY = 1200;
/** VLC gets this long to show a picture before it counts as failed */
const VLC_TIMEOUT = 25000;
/**
 * Some devices never report an error when they lack the decoder: the player
 * just keeps loading. Without a picture after this long, VLC takes over.
 */
const EXO_TIMEOUT = 15000;

/**
 * Who plays the channel: the device player (ExoPlayer, hardware decoders),
 * then VLC with hardware decoding, then VLC decoding everything in software.
 */
type Engine = 'exo' | 'vlc' | 'vlc-sw';
/** Channels that only played with VLC in this session: start there next time */
const engineFor = new Map<string, Engine>();
const ROW_H = s(56);
const FITS = ['contain', 'cover', 'stretch'] as const;
const FIT_LABEL: Record<(typeof FITS)[number], string> = {
  contain: 'Ajustar',
  cover: 'Rellenar',
  stretch: 'Estirar',
};

/** Hint the player about the container when the url gives it away. */
function streamType(url: string): string | undefined {
  const u = url.toLowerCase().split('?')[0];
  if (u.endsWith('.m3u8') || u.includes('/hls/')) return 'm3u8';
  if (u.endsWith('.mpd')) return 'mpd';
  return undefined;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return now.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

type Props = {
  list: Channel[];
  startIndex: number;
  /** Receives the channel that was on screen, so the grid can focus it */
  onClose(lastChannelId: string): void;
  /** Opens the TV guide on the channel being watched */
  onOpenGuide?(list: Channel[], channelId: string): void;
};

/** "Ahora" and "Después" lines of the info bar. */
function NowNextInfo({ channel }: { channel: Channel }) {
  const now = useNow();
  const { now: on, next } = useNowNext(channel);
  if (!on && !next) return null;
  return (
    <View style={styles.epg}>
      {on && (
        <View style={styles.epgRow}>
          <Text style={styles.epgLabel}>AHORA</Text>
          <Text style={styles.epgTime}>{formatRange(on)}</Text>
          <Text style={styles.epgTitle} numberOfLines={1}>
            {on.title}
          </Text>
          <Text style={styles.epgLeft}>quedan {minutesLeft(on, now)} min</Text>
        </View>
      )}
      {on && <ProgressBar value={progress(on, now)} height={4} />}
      {next && (
        <View style={styles.epgRow}>
          <Text style={[styles.epgLabel, styles.epgLabelNext]}>DESPUÉS</Text>
          <Text style={styles.epgTime}>{formatTime(next.start)}</Text>
          <Text style={[styles.epgTitle, styles.epgNext]} numberOfLines={1}>
            {next.title}
          </Text>
        </View>
      )}
    </View>
  );
}

export function PlayerScreen({
  list,
  startIndex,
  onClose: close,
  onOpenGuide,
}: Props) {
  const app = useApp();
  const [index, setIndex] = useState(startIndex);
  const [overlay, setOverlay] = useState(true);
  const [panel, setPanel] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [engine, setEngine] = useState<Engine>('exo');
  /** true while waiting before handing the channel to the next engine */
  const [switching, setSwitching] = useState(false);
  const exoError = useRef<string | null>(null);
  const switchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [paused, setPaused] = useState(false);
  const [fit, setFit] = useState<(typeof FITS)[number]>('contain');
  const [forceHls, setForceHls] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [quality, setQuality] = useState<string | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoRef = useRef<VideoRef>(null);
  const clock = useClock();

  const channel = list[index];
  const onClose = useCallback(
    () => close(list[index]?.id),
    [close, list, index],
  );

  const showOverlay = useCallback(() => {
    setOverlay(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setOverlay(false), HIDE_AFTER);
  }, []);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (switchTimer.current) clearTimeout(switchTimer.current);
    },
    [],
  );

  /** Start the channel again with the engine that last worked for it. */
  const resetEngine = useCallback((id: string | undefined) => {
    if (switchTimer.current) clearTimeout(switchTimer.current);
    setSwitching(false);
    exoError.current = null;
    setErrorDetail(null);
    setEngine((id && engineFor.get(id)) || 'exo');
  }, []);

  /** Hand the channel to the next engine, after the old connection is gone. */
  const switchTo = useCallback((next: Engine) => {
    setSwitching(true);
    setBuffering(true);
    if (switchTimer.current) clearTimeout(switchTimer.current);
    switchTimer.current = setTimeout(() => {
      setEngine(next);
      setSwitching(false);
    }, SWITCH_DELAY);
  }, []);

  // New channel: reset playback state, remember it as watched
  useEffect(() => {
    setBuffering(true);
    setError(null);
    resetEngine(channel?.id);
    setForceHls(false);
    setPaused(false);
    setQuality(null);
    if (channel) app.markWatched(channel.id);
    showOverlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const zap = useCallback(
    (delta: number) => {
      setIndex(i => (i + delta + list.length) % list.length);
    },
    [list.length],
  );

  // Remote control: ▲▼ / CH+ CH- change channel; any key shows the info bar
  useTVEventHandler(evt => {
    if (!evt || panel) return;
    const t = evt.eventType;
    if (t === 'up' || t === 'channelUp' || t === 'pageUp') zap(1);
    else if (t === 'down' || t === 'channelDown' || t === 'pageDown') zap(-1);
    else if (t === 'playPause') setPaused(p => !p);
    if (t !== 'blur' && t !== 'focus') showOverlay();
  });

  // Back button: close the channel panel first, then leave the player
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (panel) {
        setPanel(false);
        showOverlay();
      } else onClose();
      return true;
    });
    return () => sub.remove();
  }, [panel, onClose, showOverlay]);

  const source = useMemo(() => {
    if (!channel) return undefined;
    const type = forceHls ? 'm3u8' : streamType(channel.url);
    return {
      uri: channel.url,
      ...(type ? { type } : {}),
      ...(channel.headers ? { headers: channel.headers } : {}),
    };
  }, [channel, forceHls]);

  const fail = useCallback((reason: string, detail: string) => {
    setBuffering(false);
    setError(
      `No se pudo reproducir este canal. ${reason}. Puede que esté caído o no esté disponible ahora.`,
    );
    setErrorDetail(detail);
    setOverlay(true);
  }, []);

  const onError = useCallback(
    (e: OnVideoErrorData) => {
      // Many IPTV providers serve HLS from urls without extension: retry once as HLS
      if (!forceHls && !streamType(channel.url)) {
        setForceHls(true);
        return;
      }
      const { reason, detail } = describeVideoError(e?.error);
      exoError.current = detail;
      // The device player gave up: VLC decodes in software what it refuses
      if (vlcAvailable) switchTo('vlc');
      else fail(reason, detail);
    },
    [forceHls, channel, switchTo, fail],
  );

  const onVlcError = useCallback(
    (message: string) => {
      if (engine === 'vlc') {
        // Maybe the hardware decoder again: one more try fully in software
        switchTo('vlc-sw');
        return;
      }
      engineFor.delete(channel.id);
      const detail = [
        exoError.current && `Reproductor: ${exoError.current}`,
        message,
      ]
        .filter(Boolean)
        .join('\n');
      fail('Tampoco funcionó con VLC', detail);
    },
    [engine, channel, switchTo, fail],
  );

  // Device player: no picture in time (missing decoder, stuck stream) -> VLC
  const [exoShown, setExoShown] = useState(false);
  const exoAudioOnly = useRef(false);
  useEffect(() => {
    setExoShown(false);
    exoAudioOnly.current = false;
  }, [engine, attempt, index, forceHls]);
  useEffect(() => {
    if (engine !== 'exo' || switching || error || exoShown || !vlcAvailable)
      return;
    const t = setTimeout(() => {
      if (exoAudioOnly.current) return; // radio: there is nothing to show
      exoError.current = 'sin imagen tras 15 s';
      switchTo('vlc');
    }, EXO_TIMEOUT);
    return () => clearTimeout(t);
  }, [engine, switching, attempt, index, forceHls, error, exoShown, switchTo]);

  // VLC sometimes keeps waiting forever on a dead stream
  const [vlcLoaded, setVlcLoaded] = useState(false);
  useEffect(() => setVlcLoaded(false), [engine, attempt, index]);
  useEffect(() => {
    if (engine === 'exo' || switching || error || vlcLoaded) return;
    const t = setTimeout(
      () => onVlcError('VLC: no llegó imagen en 25 s'),
      VLC_TIMEOUT,
    );
    return () => clearTimeout(t);
  }, [engine, switching, attempt, index, error, vlcLoaded, onVlcError]);

  const setQualityFrom = useCallback((width?: number, height?: number) => {
    if (height)
      setQuality(
        height >= 2000
          ? '4K'
          : height >= 1000
          ? 'FHD'
          : height >= 700
          ? 'HD'
          : 'SD',
      );
    else if (width) setQuality(null);
  }, []);

  const onLoad = useCallback(
    (d: OnLoadData) => {
      setBuffering(false);
      // Audio-only streams (radios) never show a picture
      if (!d.videoTracks?.length && !d.naturalSize?.height)
        exoAudioOnly.current = true;
      const { width, height } = d.naturalSize || ({} as any);
      setQualityFrom(width, height);
    },
    [setQualityFrom],
  );

  const onVlcLoad = useCallback(
    ({ width, height }: { width: number; height: number }) => {
      setVlcLoaded(true);
      setBuffering(false);
      setQualityFrom(width, height);
      // Remember it: next time this channel starts directly with VLC
      engineFor.set(channel.id, engine);
    },
    [channel, engine, setQualityFrom],
  );

  if (!channel) return null;
  const fav = app.favorites.has(channel.id);
  const position = `${index + 1} / ${list.length}`;

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      {engine === 'exo' && !switching && (
        <Video
          key={`${channel.id}-${attempt}-${forceHls}`}
          ref={videoRef}
          source={source}
          style={StyleSheet.absoluteFill}
          resizeMode={fit}
          paused={paused}
          onLoad={onLoad}
          onBuffer={({ isBuffering }) => setBuffering(isBuffering)}
          onError={onError}
          onReadyForDisplay={() => setExoShown(true)}
          preventsDisplaySleepDuringVideoPlayback
          bufferConfig={{
            minBufferMs: 8000,
            maxBufferMs: 30000,
            bufferForPlaybackMs: 1500,
            bufferForPlaybackAfterRebufferMs: 3000,
          }}
          focusable={false}
        />
      )}
      {engine !== 'exo' && !switching && !error && (
        <VlcVideo
          key={`${channel.id}-${attempt}-${engine}`}
          url={channel.url}
          headers={channel.headers}
          hardware={engine === 'vlc'}
          paused={paused}
          fit={fit}
          style={StyleSheet.absoluteFill}
          onLoad={onVlcLoad}
          onBuffer={setBuffering}
          onError={onVlcError}
        />
      )}

      {/* Touch screens: tapping the video toggles the controls */}
      {!isTV && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => (overlay ? setOverlay(false) : showOverlay())}
        />
      )}

      {buffering && !error && (
        <View style={styles.center} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      )}

      {error && (
        <View style={styles.center}>
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>{channel.name}</Text>
            <Text style={styles.errorText}>{error}</Text>
            {errorDetail && (
              <Text style={styles.errorDetail}>{errorDetail}</Text>
            )}
            <View style={styles.row}>
              <Button
                title="Reintentar"
                hasTVPreferredFocus
                onPress={() => {
                  setError(null);
                  setBuffering(true);
                  setForceHls(false);
                  resetEngine(channel.id);
                  setAttempt(a => a + 1);
                }}
              />
              <Button
                title="Siguiente canal"
                variant="ghost"
                onPress={() => zap(1)}
              />
              <Button title="Salir" variant="ghost" onPress={onClose} />
            </View>
          </View>
        </View>
      )}

      {overlay && !panel && !error && (
        <>
          <View style={styles.topBar} pointerEvents="box-none">
            {!isTV && <Button title="←" variant="ghost" onPress={onClose} />}
            <View style={styles.flex} />
            <Text style={styles.clock}>{clock}</Text>
          </View>
          <View style={styles.bottomBar}>
            <View style={styles.infoRow}>
              <ChannelLogo
                uri={channel.logo}
                name={channel.name}
                size={s(64)}
                style={styles.logo}
              />
              <View style={styles.flex}>
                <Text style={styles.group} numberOfLines={1}>
                  {channel.group.toUpperCase()}
                </Text>
                <Text style={styles.name} numberOfLines={1}>
                  {fav ? '★ ' : ''}
                  {channel.name}
                </Text>
                <View style={styles.badges}>
                  <Text style={[styles.badge, styles.live]}>● EN DIRECTO</Text>
                  {quality && <Text style={styles.badge}>{quality}</Text>}
                  {engine !== 'exo' && <Text style={styles.badge}>VLC</Text>}
                  <Text style={styles.position}>{position}</Text>
                </View>
              </View>
            </View>
            {app.epg.status === 'ready' && <NowNextInfo channel={channel} />}
            <View style={styles.controls}>
              <Button
                title="◀ Anterior"
                variant="ghost"
                onPress={() => zap(-1)}
              />
              <Button
                title={paused ? '▶ Reanudar' : '❚❚ Pausa'}
                variant="ghost"
                onPress={() => setPaused(p => !p)}
                hasTVPreferredFocus
              />
              <Button
                title="Siguiente ▶"
                variant="ghost"
                onPress={() => zap(1)}
              />
              <Button
                title={fav ? '★ En favoritos' : '☆ Favorito'}
                variant="ghost"
                onPress={() => app.toggleFavorite(channel.id)}
              />
              <Button
                title="☰ Canales"
                variant="ghost"
                onPress={() => setPanel(true)}
              />
              {onOpenGuide && app.epg.status !== 'none' && (
                <Button
                  title="▦ Guía"
                  variant="ghost"
                  onPress={() => onOpenGuide(list, channel.id)}
                />
              )}
              <Button
                title={`⤢ ${FIT_LABEL[fit]}`}
                variant="ghost"
                onPress={() =>
                  setFit(f => FITS[(FITS.indexOf(f) + 1) % FITS.length])
                }
              />
              {vlcAvailable && (
                <Button
                  title={
                    engine === 'exo' ? '⇄ Usar VLC' : '⇄ Reproductor normal'
                  }
                  variant="ghost"
                  onPress={() => {
                    // Manual choice, remembered for this channel in this session
                    const next: Engine = engine === 'exo' ? 'vlc' : 'exo';
                    if (next === 'exo') engineFor.delete(channel.id);
                    else engineFor.set(channel.id, next);
                    exoError.current = null;
                    switchTo(next);
                  }}
                />
              )}
            </View>
            {isTV && (
              <Text style={styles.hint}>▲▼ cambiar de canal · ATRÁS salir</Text>
            )}
          </View>
        </>
      )}

      {panel && (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Canales</Text>
          <FlatList
            data={list}
            keyExtractor={c => c.id}
            initialScrollIndex={Math.max(0, index - 3)}
            getItemLayout={(_, i) => ({
              length: ROW_H,
              offset: ROW_H * i,
              index: i,
            })}
            renderItem={({ item, index: i }) => (
              <Focusable
                hasTVPreferredFocus={i === index}
                onPress={() => {
                  setIndex(i);
                  setPanel(false);
                }}
                style={[styles.panelRow, i === index && styles.panelRowOn]}
              >
                <Text style={styles.panelNum}>{i + 1}</Text>
                <ChannelLogo uri={item.logo} name={item.name} size={s(34)} />
                <Text style={styles.panelName} numberOfLines={1}>
                  {item.name}
                </Text>
              </Focusable>
            )}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  flex: { flex: 1 },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
  },
  clock: {
    color: colors.text,
    fontSize: font.title,
    fontWeight: '700',
    backgroundColor: colors.overlay,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.xl,
    paddingTop: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.overlay,
    borderTopWidth: 2,
    borderTopColor: colors.primary,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  logo: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 6,
  },
  group: {
    color: colors.accent,
    fontSize: font.caption,
    fontWeight: '700',
    letterSpacing: 1,
  },
  name: { color: colors.text, fontSize: font.display, fontWeight: '800' },
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 2,
  },
  badge: {
    color: colors.text,
    fontSize: font.caption,
    fontWeight: '800',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  live: { color: colors.danger, borderColor: colors.danger },
  position: {
    color: colors.textMuted,
    fontSize: font.caption,
    fontWeight: '600',
  },
  epg: { gap: spacing.xs, maxWidth: s(760) },
  epgRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  epgLabel: {
    color: colors.accent,
    fontSize: font.caption,
    fontWeight: '800',
    letterSpacing: 1,
    width: s(70),
  },
  epgLabelNext: { color: colors.textDim },
  epgTime: { color: colors.textMuted, fontSize: font.body, fontWeight: '600' },
  epgTitle: {
    flex: 1,
    color: colors.text,
    fontSize: font.title,
    fontWeight: '700',
  },
  epgNext: { color: colors.textMuted, fontSize: font.body },
  epgLeft: { color: colors.textDim, fontSize: font.caption },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { color: colors.textDim, fontSize: font.caption },
  errorBox: {
    maxWidth: 620,
    margin: spacing.xl,
    padding: spacing.xl,
    gap: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.overlayStrong,
    borderWidth: 1,
    borderColor: colors.border,
  },
  errorTitle: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  errorDetail: {
    color: colors.textDim,
    fontSize: font.caption,
    fontFamily: 'monospace',
  },
  errorText: {
    color: colors.textMuted,
    fontSize: font.body,
    lineHeight: font.body * 1.4,
  },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: s(360),
    maxWidth: '85%',
    backgroundColor: colors.overlayStrong,
    borderLeftWidth: 2,
    borderLeftColor: colors.primary,
    padding: spacing.md,
  },
  panelTitle: {
    color: colors.text,
    fontSize: font.title,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  panelRow: {
    height: ROW_H - 4,
    marginVertical: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  panelRowOn: { backgroundColor: 'rgba(37, 99, 235, 0.22)' },
  panelNum: {
    color: colors.textDim,
    fontSize: font.caption,
    width: s(34),
    textAlign: 'right',
  },
  panelName: {
    flex: 1,
    color: colors.text,
    fontSize: font.body,
    fontWeight: '600',
  },
});
