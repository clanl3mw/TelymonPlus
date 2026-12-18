import { cleanUrl } from '../src/m3u/loader';

describe('cleanUrl', () => {
  it('drops invisible characters copied with the link', () => {
    const url = 'http://servidor.com:8088/m3u/abc.m3u';
    expect(cleanUrl(`​ ${url} \n`)).toBe(url);
    expect(cleanUrl(`http://servidor.com:8088/m3u/a​b﻿c.m3u`)).toBe(
      'http://servidor.com:8088/m3u/abc.m3u',
    );
    expect(cleanUrl(`‪${url}‬`)).toBe(url);
  });

  it('keeps normal links untouched', () => {
    const url = 'http://srv.com/get.php?username=a&password=b&type=m3u_plus';
    expect(cleanUrl(url)).toBe(url);
  });
});

import { describeNetworkError } from '../src/m3u/loader';

describe('describeNetworkError', () => {
  it('explains a DNS failure and keeps the raw text', () => {
    const raw =
      'Unable to resolve host "srv.duckdns.org": No address associated with hostname';
    const msg = describeNetworkError(raw);
    expect(msg).toContain('no encuentra el servidor');
    expect(msg).toContain(raw);
  });
  it('explains a timeout', () => {
    expect(
      describeNetworkError(
        'failed to connect to /1.2.3.4 (port 8088) after 10000ms: ETIMEDOUT',
      ),
    ).toContain('no contesta');
  });
});

import { downloadPlaylist } from '../src/m3u/loader';

describe('downloadPlaylist', () => {
  it('retries over https when the network redirects http in a loop', async () => {
    const calls: string[] = [];
    (globalThis as any).fetch = jest.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('http:'))
        throw new Error('Too many follow-up requests: 21');
      return { ok: true, status: 200, text: async () => '#EXTM3U\n' };
    });
    await expect(
      downloadPlaylist('http://srv.org:8088/m3u/a.m3u'),
    ).resolves.toBe('#EXTM3U\n');
    expect(calls).toEqual([
      'http://srv.org:8088/m3u/a.m3u',
      'https://srv.org:8088/m3u/a.m3u',
    ]);
  });

  it('does not retry other network errors', async () => {
    (globalThis as any).fetch = jest.fn(async () => {
      throw new Error('Unable to resolve host "srv.org"');
    });
    await expect(downloadPlaylist('http://srv.org/a.m3u')).rejects.toThrow(
      'no encuentra el servidor',
    );
    expect((globalThis as any).fetch).toHaveBeenCalledTimes(1);
  });
});

import { sameServerOverHttps } from '../src/m3u/loader';

describe('sameServerOverHttps', () => {
  it('moves the same server links to https and leaves others alone', () => {
    const list = [
      '#EXTM3U url-tvg="http://srv.org:8088/epg/a.xml"',
      '#EXTINF:-1 tvg-logo="http://srv.org:8088/logo/1.png",Uno',
      'http://srv.org:8088/live/a/b/1.ts',
      'http://srv.org/other.ts',
      'http://srv.org:80881/x.ts',
      'http://otro.com:8088/live/2.ts',
    ].join('\n');
    expect(sameServerOverHttps(list, 'https://srv.org:8088/m3u/a.m3u')).toBe(
      [
        '#EXTM3U url-tvg="https://srv.org:8088/epg/a.xml"',
        '#EXTINF:-1 tvg-logo="https://srv.org:8088/logo/1.png",Uno',
        'https://srv.org:8088/live/a/b/1.ts',
        'http://srv.org/other.ts',
        'http://srv.org:80881/x.ts',
        'http://otro.com:8088/live/2.ts',
      ].join('\n'),
    );
  });
});
