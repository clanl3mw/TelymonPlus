export interface Channel {
  /** Stable id: playlist id + stream url (urls are unique enough inside one list) */
  id: string;
  name: string;
  url: string;
  logo?: string;
  group: string;
  tvgId?: string;
  tvgName?: string;
  /** Catch-up / archive days advertised by the provider (informative) */
  catchupDays?: number;
  /** Extra HTTP headers some providers require (#EXTVLCOPT / pipe syntax) */
  headers?: Record<string, string>;
}

export interface ParsedPlaylist {
  channels: Channel[];
  groups: string[];
  /** EPG url announced in the #EXTM3U header (url-tvg / x-tvg-url) */
  epgUrl?: string;
}

export interface Playlist {
  id: string;
  name: string;
  url: string;
  addedAt: number;
  /** Channel count from the last successful load */
  channelCount?: number;
  lastLoadedAt?: number;
  /** TV guide (XMLTV) link chosen by the user; overrides the one in the list header */
  epgUrl?: string;
}
