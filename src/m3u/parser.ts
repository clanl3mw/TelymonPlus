import type { Channel, ParsedPlaylist } from './types';

export const UNGROUPED = 'Sin categoría';

const ATTR_RE = /([a-zA-Z0-9_-]+)="([^"]*)"/g;

function parseAttributes(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let m: RegExpExecArray | null;
  ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(s))) {
    out[m[1].toLowerCase()] = m[2].trim();
  }
  return out;
}

/** Finds the comma that separates attributes from the title, skipping commas inside quotes. */
function titleComma(s: string): number {
  let inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (c === ',' && !inQuotes) return i;
  }
  return -1;
}

/** Kodi-style "url|User-Agent=x&Referer=y" headers. */
function splitPipeHeaders(raw: string): {
  url: string;
  headers?: Record<string, string>;
} {
  const pipe = raw.indexOf('|');
  if (pipe < 0) return { url: raw };
  const headers: Record<string, string> = {};
  for (const part of raw.slice(pipe + 1).split('&')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const key = part.slice(0, eq).trim();
      let value = part.slice(eq + 1).trim();
      try {
        value = decodeURIComponent(value);
      } catch {
        /* keep raw value */
      }
      if (key) headers[key] = value;
    }
  }
  return {
    url: raw.slice(0, pipe),
    headers: Object.keys(headers).length ? headers : undefined,
  };
}

const VLC_OPT_HEADERS: Record<string, string> = {
  'http-user-agent': 'User-Agent',
  'http-referrer': 'Referer',
  'http-referer': 'Referer',
  'http-origin': 'Origin',
};

/** Simple 32-bit FNV-1a hash, enough to build short stable ids. */
/* eslint-disable no-bitwise */
export function hash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
/* eslint-enable no-bitwise */

/**
 * Parses an M3U / M3U8 (extended) playlist.
 * Tolerant by design: IPTV lists in the wild are often malformed.
 */
export function parseM3U(text: string, playlistId = 'p'): ParsedPlaylist {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const channels: Channel[] = [];
  const groupSet = new Set<string>();
  const seen = new Set<string>();
  let epgUrl: string | undefined;

  let info: Partial<Channel> | null = null;
  let pendingGroup: string | undefined;
  let pendingHeaders: Record<string, string> = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTM3U')) {
      const a = parseAttributes(line);
      epgUrl =
        (a['url-tvg'] || a['x-tvg-url'] || a['tvg-url'])
          ?.split(',')[0]
          ?.trim() || epgUrl;
      continue;
    }

    if (line.startsWith('#EXTINF')) {
      const body = line.slice(line.indexOf(':') + 1);
      const comma = titleComma(body);
      const attrPart = comma >= 0 ? body.slice(0, comma) : body;
      const title = comma >= 0 ? body.slice(comma + 1).trim() : '';
      const a = parseAttributes(attrPart);
      const catchup = parseInt(a['catchup-days'] || a['tvg-rec'] || '', 10);
      info = {
        name: title || a['tvg-name'] || '',
        logo: a['tvg-logo'] || a.logo || undefined,
        group: a['group-title'] || undefined,
        tvgId: a['tvg-id'] || undefined,
        tvgName: a['tvg-name'] || undefined,
        catchupDays:
          Number.isFinite(catchup) && catchup > 0 ? catchup : undefined,
      };
      continue;
    }

    if (line.startsWith('#EXTGRP:')) {
      pendingGroup = line.slice(8).trim() || undefined;
      continue;
    }

    if (line.startsWith('#EXTVLCOPT:')) {
      const opt = line.slice(11);
      const eq = opt.indexOf('=');
      if (eq > 0) {
        const header = VLC_OPT_HEADERS[opt.slice(0, eq).trim().toLowerCase()];
        if (header) pendingHeaders[header] = opt.slice(eq + 1).trim();
      }
      continue;
    }

    if (line.startsWith('#')) continue; // other directives / comments

    // A stream url
    const { url, headers: pipeHeaders } = splitPipeHeaders(line);
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
      info = null;
      pendingGroup = undefined;
      pendingHeaders = {};
      continue;
    }
    const group = info?.group || pendingGroup || UNGROUPED;
    const headers = { ...pendingHeaders, ...(pipeHeaders || {}) };
    let id = `${playlistId}:${hash(url)}`;
    if (seen.has(id)) id = `${id}:${channels.length}`;
    seen.add(id);

    channels.push({
      id,
      url,
      name: info?.name || url.split('/').pop() || url,
      logo: info?.logo,
      group,
      tvgId: info?.tvgId,
      tvgName: info?.tvgName,
      catchupDays: info?.catchupDays,
      headers: Object.keys(headers).length ? headers : undefined,
    });
    groupSet.add(group);

    info = null;
    pendingGroup = undefined;
    pendingHeaders = {};
  }

  // Keep the provider's order but move the "no category" bucket to the end
  const groups = [...groupSet];
  const idx = groups.indexOf(UNGROUPED);
  if (idx >= 0) {
    groups.splice(idx, 1);
    groups.push(UNGROUPED);
  }
  return { channels, groups, epgUrl };
}

/** Accent/case-insensitive normalisation used by search. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
