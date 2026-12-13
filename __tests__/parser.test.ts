import { parseM3U, normalize, UNGROUPED } from '../src/m3u/parser';

const SAMPLE = `﻿#EXTM3U url-tvg="http://epg.example.com/guide.xml.gz,http://backup/epg.xml" x-tvg-url="ignored"
#EXTINF:-1 tvg-id="la1.es" tvg-name="La 1 HD" tvg-logo="http://logos/la1.png" group-title="Generalistas",La 1 HD
http://example.com/live/la1.m3u8
#EXTINF:-1 tvg-id="news" group-title="Noticias, 24h" catchup-days="7",Canal 24 Horas, edición especial
http://example.com/live/24h.ts
#EXTINF:0,Sin grupo
#EXTVLCOPT:http-user-agent=MiReproductor/2.0
#EXTVLCOPT:http-referrer=http://ref.example.com/
https://example.com/stream/plain
#EXTINF:-1 tvg-logo="http://logos/x.png",Canal con cabeceras
#EXTGRP:Deportes
http://example.com/sport.m3u8|User-Agent=Kodi%2F20&Referer=http://kodi.ref/

#EXTINF:-1 group-title="Generalistas",Duplicado
http://example.com/live/la1.m3u8
#EXTINF:-1,Linea basura
esto no es una url
#EXTINF:-1 group-title="Cine",Cámara Lúcida
rtsp://cam.example.com/stream
`;

describe('parseM3U', () => {
  const r = parseM3U(SAMPLE, 'pl1');

  it('reads the EPG url from the header (first of a comma list)', () => {
    expect(r.epgUrl).toBe('http://epg.example.com/guide.xml.gz');
  });

  it('parses every valid entry and skips junk lines', () => {
    expect(r.channels.map(c => c.name)).toEqual([
      'La 1 HD',
      'Canal 24 Horas, edición especial',
      'Sin grupo',
      'Canal con cabeceras',
      'Duplicado',
      'Cámara Lúcida',
    ]);
  });

  it('reads attributes, including commas inside quoted values', () => {
    const [la1, news] = r.channels;
    expect(la1).toMatchObject({
      tvgId: 'la1.es',
      tvgName: 'La 1 HD',
      logo: 'http://logos/la1.png',
      group: 'Generalistas',
      url: 'http://example.com/live/la1.m3u8',
    });
    expect(news.group).toBe('Noticias, 24h');
    expect(news.catchupDays).toBe(7);
  });

  it('supports #EXTGRP, #EXTVLCOPT and Kodi pipe headers', () => {
    const plain = r.channels[2];
    expect(plain.group).toBe(UNGROUPED);
    expect(plain.headers).toEqual({
      'User-Agent': 'MiReproductor/2.0',
      Referer: 'http://ref.example.com/',
    });
    const sport = r.channels[3];
    expect(sport.group).toBe('Deportes');
    expect(sport.url).toBe('http://example.com/sport.m3u8');
    expect(sport.headers).toEqual({
      'User-Agent': 'Kodi/20',
      Referer: 'http://kodi.ref/',
    });
  });

  it('does not leak options of one entry into the next', () => {
    expect(r.channels[4].headers).toBeUndefined();
    expect(r.channels[4].logo).toBeUndefined();
  });

  it('gives unique ids even when a url is repeated', () => {
    const ids = r.channels.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => id.startsWith('pl1:'))).toBe(true);
  });

  it('keeps provider group order and puts "no category" last', () => {
    expect(r.groups).toEqual([
      'Generalistas',
      'Noticias, 24h',
      'Deportes',
      'Cine',
      UNGROUPED,
    ]);
  });

  it('handles plain (non extended) lists and CRLF line endings', () => {
    const p = parseM3U('http://a/1.ts\r\nhttp://a/2.ts\r\n');
    expect(p.channels.map(c => c.name)).toEqual(['1.ts', '2.ts']);
  });

  it('parses a large list quickly', () => {
    const big = ['#EXTM3U'];
    for (let i = 0; i < 50000; i++) {
      big.push(
        `#EXTINF:-1 tvg-id="c${i}" tvg-logo="http://l/${i}.png" group-title="G${
          i % 40
        }",Canal ${i}`,
      );
      big.push(`http://srv/live/u/p/${i}.ts`);
    }
    const t0 = Date.now();
    const p = parseM3U(big.join('\n'));
    expect(p.channels).toHaveLength(50000);
    expect(p.groups).toHaveLength(40);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe('normalize', () => {
  it('ignores accents and case for search', () => {
    expect(normalize('Cámara LÚCIDA')).toBe('camara lucida');
  });
});
