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
