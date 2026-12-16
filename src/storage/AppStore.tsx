import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { parseM3U, hash } from '../m3u/parser';
import { cleanUrl, downloadPlaylist } from '../m3u/loader';
import type { Channel, Playlist } from '../m3u/types';
import type { EpgStatus } from '../epg/types';
import { clearGuide, epgAvailable, loadGuide } from '../epg/native';
import { invalidateGuide } from '../epg/store';
import { storage } from './storage';

/** Cached lists older than this are refreshed in the background on open. */
const STALE_MS = 12 * 60 * 60 * 1000;
const MAX_RECENTS = 30;

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

interface AppState {
  booted: boolean;
  playlists: Playlist[];
  active: Playlist | null;
  channels: Channel[];
  groups: string[];
  loadState: LoadState;
  loadError: string | null;
  favorites: Set<string>;
  recents: string[];
  /** Downloads, validates and activates a playlist; resolves with its channel count */
  addPlaylist(
    name: string,
    url: string,
  ): Promise<{ name: string; count: number }>;
  removePlaylist(id: string): Promise<void>;
  selectPlaylist(id: string): Promise<void>;
  reload(): Promise<void>;
  toggleFavorite(id: string): void;
  markWatched(id: string): void;
  /** TV guide of the active playlist */
  epg: EpgStatus;
  /** Guide link in use: the user's one, else the one announced by the list */
  epgUrl: string | null;
  /** Guide link announced in the list header (url-tvg), if any */
  listEpgUrl: string | null;
  /** Saves a guide link for a playlist (empty = use the list's own) */
  setEpgUrl(playlistId: string, url: string): void;
  reloadEpg(): void;
}

const Ctx = createContext<AppState | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [booted, setBooted] = useState(false);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [recents, setRecents] = useState<string[]>([]);
  const loadToken = useRef(0);
  const [listEpgUrl, setListEpgUrl] = useState<string | null>(null);
  const [epg, setEpg] = useState<EpgStatus>({ status: 'none' });
  const [epgReload, setEpgReload] = useState(0);
  const epgForce = useRef(false);

  const persistPlaylists = useCallback((next: Playlist[]) => {
    setPlaylists(next);
    storage.setPlaylists(next);
  }, []);

  const applyText = useCallback((p: Playlist, text: string) => {
    const parsed = parseM3U(text, p.id);
    setChannels(parsed.channels);
    setGroups(parsed.groups);
    setListEpgUrl(parsed.epgUrl || null);
    return parsed.channels.length;
  }, []);

  /** Loads a playlist: cache first (instant), network when missing/stale/forced. */
  const load = useCallback(
    async (p: Playlist, all: Playlist[], force = false) => {
      const token = ++loadToken.current;
      setLoadError(null);
      let shown = false;
      if (!force) {
        const cached = await storage.getCachedText(p.id);
        if (token !== loadToken.current) return;
        if (cached) {
          applyText(p, cached.text);
          setLoadState('ready');
          shown = true;
          if (Date.now() - cached.time < STALE_MS) return;
        }
      }
      if (!shown) {
        setChannels([]);
        setGroups([]);
        setLoadState('loading');
      }
      try {
        const text = await downloadPlaylist(p.url);
        if (token !== loadToken.current) return;
        const count = applyText(p, text);
        setLoadState('ready');
        storage.setCachedText(p.id, text);
        persistPlaylists(
          all.map(x =>
            x.id === p.id
              ? { ...x, channelCount: count, lastLoadedAt: Date.now() }
              : x,
          ),
        );
      } catch (e: any) {
        if (token !== loadToken.current) return;
        // With a cached copy on screen a failed background refresh is not an error
        if (!shown) {
          setLoadState('error');
          setLoadError(e?.message || 'No se pudo cargar la lista');
        }
      }
    },
    [applyText, persistPlaylists],
  );

  // Boot: restore everything from disk
  useEffect(() => {
    (async () => {
      const [pl, act, fav, rec] = await Promise.all([
        storage.getPlaylists(),
        storage.getActive(),
        storage.getFavorites(),
        storage.getRecents(),
      ]);
      setPlaylists(pl);
      setFavorites(new Set(fav));
      setRecents(rec);
      const current = pl.find(p => p.id === act) || pl[0];
      setActiveId(current?.id ?? null);
      setBooted(true);
      if (current) load(current, pl);
    })();
  }, [load]);

  const active = useMemo(
    () => playlists.find(p => p.id === activeId) || null,
    [playlists, activeId],
  );

  // TV guide: follows the active playlist and its guide link
  const epgUrl = active?.epgUrl || listEpgUrl || null;
  const channelsRef = useRef(channels);
  channelsRef.current = channels;
  const hasChannels = channels.length > 0;
  useEffect(() => {
    invalidateGuide();
    if (!active || !epgUrl || !hasChannels || !epgAvailable()) {
      setEpg({ status: 'none' });
      return;
    }
    let alive = true;
    const force = epgForce.current;
    epgForce.current = false;
    const ready = (
      r: { fetchedAt: number; channels: number; programmes: number },
      refreshing = false,
    ) =>
      setEpg({
        status: 'ready',
        fetchedAt: r.fetchedAt,
        channels: r.channels,
        programmes: r.programmes,
        refreshing,
      });
    setEpg({ status: 'loading' });
    (async () => {
      try {
        const r = await loadGuide(
          active.id,
          epgUrl,
          channelsRef.current,
          force,
          STALE_MS,
        );
        if (!alive) return;
        ready(r, r.stale);
        invalidateGuide();
        if (!r.stale) return;
        // Show the saved guide now and refresh it in the background
        try {
          const fresh = await loadGuide(
            active.id,
            epgUrl,
            channelsRef.current,
            true,
            STALE_MS,
          );
          if (!alive) return;
          ready(fresh);
          invalidateGuide();
        } catch {
          if (alive) ready(r);
        }
      } catch (e: any) {
        if (alive)
          setEpg({
            status: 'error',
            message: e?.message || 'No se pudo cargar la guía',
          });
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, epgUrl, hasChannels, epgReload]);

  const value: AppState = {
    booted,
    playlists,
    active,
    channels,
    groups,
    loadState,
    loadError,
    favorites,
    recents,
    epg,
    epgUrl,
    listEpgUrl,

    setEpgUrl(playlistId, url) {
      const clean = cleanUrl(url);
      clearGuide(playlistId);
      persistPlaylists(
        playlists.map(p =>
          p.id === playlistId ? { ...p, epgUrl: clean || undefined } : p,
        ),
      );
      if (playlistId === activeId) {
        epgForce.current = true;
        setEpgReload(n => n + 1);
      }
    },

    reloadEpg() {
      epgForce.current = true;
      setEpgReload(n => n + 1);
    },

    async addPlaylist(name, url) {
      const clean = cleanUrl(url);
      const text = await downloadPlaylist(clean); // throws a readable error if it is not valid
      const p: Playlist = {
        id: hash(clean + Date.now()),
        name: name.trim() || 'Mi lista',
        url: clean,
        addedAt: Date.now(),
        lastLoadedAt: Date.now(),
      };
      ++loadToken.current;
      p.channelCount = applyText(p, text);
      setLoadState('ready');
      setLoadError(null);
      const next = [...playlists, p];
      persistPlaylists(next);
      setActiveId(p.id);
      storage.setActive(p.id);
      storage.setCachedText(p.id, text);
      return { name: p.name, count: p.channelCount };
    },

    async removePlaylist(id) {
      const next = playlists.filter(p => p.id !== id);
      persistPlaylists(next);
      storage.clearCache(id);
      clearGuide(id);
      // Drop favorites/recents that belonged to that list
      const prefix = `${id}:`;
      const fav = [...favorites].filter(f => !f.startsWith(prefix));
      setFavorites(new Set(fav));
      storage.setFavorites(fav);
      const rec = recents.filter(r => !r.startsWith(prefix));
      setRecents(rec);
      storage.setRecents(rec);
      if (activeId === id) {
        const nextActive = next[0] || null;
        setActiveId(nextActive?.id ?? null);
        storage.setActive(nextActive?.id ?? null);
        if (nextActive) load(nextActive, next);
        else {
          ++loadToken.current;
          setChannels([]);
          setGroups([]);
          setLoadState('idle');
        }
      }
    },

    async selectPlaylist(id) {
      const p = playlists.find(x => x.id === id);
      if (!p || id === activeId) return;
      setActiveId(id);
      storage.setActive(id);
      await load(p, playlists);
    },

    async reload() {
      if (active) await load(active, playlists, true);
    },

    toggleFavorite(id) {
      setFavorites(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        storage.setFavorites([...next]);
        return next;
      });
    },

    markWatched(id) {
      setRecents(prev => {
        const next = [id, ...prev.filter(r => r !== id)].slice(0, MAX_RECENTS);
        storage.setRecents(next);
        return next;
      });
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppStoreProvider');
  return v;
}
