import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Channel } from '../m3u/types';
import { fetchProgrammes } from './native';
import { nowNext } from './guide';
import type { NowNext, Programme } from './types';

/**
 * Per-channel programme cache shared by every screen. Cards and guide rows ask for
 * their channel; requests made in the same tick go to native in one call.
 */
type Entry = Programme[] | null;

let version = 0;
const versionListeners = new Set<() => void>();
const cache = new Map<string, Entry>();
const waiting = new Map<
  string,
  { channel: Channel; resolve: ((e: Entry) => void)[] }
>();
let scheduled = false;

/** Call when the active guide changes: every screen asks again. */
export function invalidateGuide() {
  version++;
  cache.clear();
  versionListeners.forEach(l => l());
}

const subscribeVersion = (l: () => void) => {
  versionListeners.add(l);
  return () => versionListeners.delete(l);
};
export const useGuideVersion = () =>
  useSyncExternalStore(subscribeVersion, () => version);

async function flush() {
  scheduled = false;
  const batch = [...waiting.values()];
  waiting.clear();
  const askedAt = version;
  let results: Entry[];
  try {
    results = await fetchProgrammes(batch.map(b => b.channel));
  } catch {
    results = batch.map(() => null);
  }
  batch.forEach((b, i) => {
    if (askedAt === version) cache.set(b.channel.id, results[i]);
    b.resolve.forEach(r => r(results[i]));
  });
}

export function getProgrammes(channel: Channel): Promise<Entry> {
  if (cache.has(channel.id)) return Promise.resolve(cache.get(channel.id)!);
  return new Promise(resolve => {
    const w = waiting.get(channel.id);
    if (w) w.resolve.push(resolve);
    else waiting.set(channel.id, { channel, resolve: [resolve] });
    if (!scheduled) {
      scheduled = true;
      setTimeout(flush, 0);
    }
  });
}

/** Synchronous peek, so remounted rows draw at once without a blank frame. */
export const peekProgrammes = (id: string) => cache.get(id);

export function useProgrammes(channel: Channel | undefined, enabled = true) {
  const v = useGuideVersion();
  const [list, setList] = useState<Entry | undefined>(() =>
    channel ? peekProgrammes(channel.id) : undefined,
  );
  useEffect(() => {
    if (!channel || !enabled) return;
    let alive = true;
    const cached = peekProgrammes(channel.id);
    if (cached !== undefined) setList(cached);
    else {
      setList(undefined);
      getProgrammes(channel).then(l => alive && setList(l));
    }
    return () => {
      alive = false;
    };
  }, [channel, enabled, v]);
  return list;
}

// One shared clock for every card (instead of a timer per card)
let clockNow = Date.now();
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | null = null;
const subscribeClock = (l: () => void) => {
  clockListeners.add(l);
  if (!clockTimer) {
    clockNow = Date.now();
    clockTimer = setInterval(() => {
      clockNow = Date.now();
      clockListeners.forEach(x => x());
    }, 30_000);
  }
  return () => {
    clockListeners.delete(l);
    if (clockListeners.size === 0 && clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  };
};
/** Current time, updated every 30 s. */
export const useNow = () =>
  useSyncExternalStore(subscribeClock, () => clockNow);

export function useNowNext(
  channel: Channel | undefined,
  enabled = true,
): NowNext {
  const list = useProgrammes(channel, enabled);
  const now = useNow();
  return nowNext(list, now);
}
