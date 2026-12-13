import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Playlist } from '../m3u/types';

const K = {
  playlists: 'telymon:playlists',
  active: 'telymon:activePlaylist',
  favorites: 'telymon:favorites',
  recents: 'telymon:recents',
  cacheCount: (id: string) => `telymon:cache:${id}:n`,
  cacheChunk: (id: string, i: number) => `telymon:cache:${id}:${i}`,
  cacheTime: (id: string) => `telymon:cache:${id}:t`,
};

/** Android's AsyncStorage rows are limited (~2 MB): big lists are stored in chunks. */
const CHUNK = 500_000;

async function readJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
const writeJSON = (key: string, value: unknown) =>
  AsyncStorage.setItem(key, JSON.stringify(value));

export const storage = {
  getPlaylists: () => readJSON<Playlist[]>(K.playlists, []),
  setPlaylists: (p: Playlist[]) => writeJSON(K.playlists, p),

  getActive: () => AsyncStorage.getItem(K.active),
  setActive: (id: string | null) =>
    id ? AsyncStorage.setItem(K.active, id) : AsyncStorage.removeItem(K.active),

  getFavorites: () => readJSON<string[]>(K.favorites, []),
  setFavorites: (ids: string[]) => writeJSON(K.favorites, ids),

  getRecents: () => readJSON<string[]>(K.recents, []),
  setRecents: (ids: string[]) => writeJSON(K.recents, ids),

  async getCachedText(
    id: string,
  ): Promise<{ text: string; time: number } | null> {
    try {
      const n = parseInt(
        (await AsyncStorage.getItem(K.cacheCount(id))) || '0',
        10,
      );
      if (!n) return null;
      const keys = Array.from({ length: n }, (_, i) => K.cacheChunk(id, i));
      const pairs = await AsyncStorage.multiGet(keys);
      if (pairs.some(([, v]) => v == null)) return null;
      const time = parseInt(
        (await AsyncStorage.getItem(K.cacheTime(id))) || '0',
        10,
      );
      return { text: pairs.map(([, v]) => v).join(''), time };
    } catch {
      return null;
    }
  },

  async setCachedText(id: string, text: string) {
    await this.clearCache(id);
    const pairs: [string, string][] = [];
    for (let i = 0, c = 0; i < text.length; i += CHUNK, c++) {
      pairs.push([K.cacheChunk(id, c), text.slice(i, i + CHUNK)]);
    }
    try {
      await AsyncStorage.multiSet(pairs);
      await AsyncStorage.multiSet([
        [K.cacheCount(id), String(pairs.length)],
        [K.cacheTime(id), String(Date.now())],
      ]);
    } catch {
      // Out of space: the app still works, it just downloads the list again next time
      await this.clearCache(id);
    }
  },

  async clearCache(id: string) {
    const keys = (await AsyncStorage.getAllKeys()).filter(k =>
      k.startsWith(`telymon:cache:${id}:`),
    );
    if (keys.length) await AsyncStorage.multiRemove(keys);
  },
};
