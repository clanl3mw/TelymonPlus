import { NativeModules } from 'react-native';
import type { Channel } from '../m3u/types';
import type { Programme } from './types';

/**
 * Native TV guide module ("TelymonEpg", Kotlin): downloads and parses the XMLTV
 * outside the JS thread and answers per-channel queries.
 */
export type ChannelRef = [string | null, string | null, string | null];

type Row = [number, number, string, string | null, string | null];

interface EpgNative {
  load(
    playlistId: string,
    url: string,
    channels: ChannelRef[],
    force: boolean,
    maxAgeMs: number,
  ): Promise<{
    fetchedAt: number;
    channels: number;
    programmes: number;
    stale: boolean;
  }>;
  programmes(channels: ChannelRef[]): Promise<(Row[] | null)[]>;
  clear(playlistId: string): void;
}

/** Read on each call (not at import) so tests can install a fake module. */
const native = (): EpgNative | undefined => NativeModules.TelymonEpg;

/** False where the native part does not exist yet (iOS for now). */
export const epgAvailable = () => !!native();

export const refOf = (c: Channel): ChannelRef => [
  c.tvgId ?? null,
  c.tvgName ?? null,
  c.name ?? null,
];

export function loadGuide(
  playlistId: string,
  url: string,
  channels: Channel[],
  force: boolean,
  maxAgeMs: number,
) {
  const Native = native();
  if (!Native) return Promise.reject(new Error('Guía no disponible'));
  return Native.load(playlistId, url, channels.map(refOf), force, maxAgeMs);
}

export async function fetchProgrammes(
  channels: Channel[],
): Promise<(Programme[] | null)[]> {
  const Native = native();
  if (!Native || channels.length === 0) return channels.map(() => null);
  const rows = await Native.programmes(channels.map(refOf));
  return rows.map(list =>
    list
      ? list.map(([start, stop, title, desc, category]) => ({
          start,
          stop,
          title,
          desc: desc ?? undefined,
          category: category ?? undefined,
        }))
      : null,
  );
}

export function clearGuide(playlistId: string) {
  native()?.clear(playlistId);
}
