/**
 * TV guide: pure helpers and the full flow with a fake native module
 * (cards show what is on, the guide grid opens and plays a channel).
 */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { BackHandler, NativeModules, Text, TextInput } from 'react-native';
import App from '../App';
import { cellAt, nowNext, progress, rowCells } from '../src/epg/guide';
import type { Programme } from '../src/epg/types';

const M = 60_000;
const P = (start: number, stop: number, title: string): Programme => ({
  start: start * M,
  stop: stop * M,
  title,
});

describe('guide helpers', () => {
  const list = [P(0, 60, 'A'), P(60, 90, 'B'), P(120, 180, 'C')];

  test('nowNext finds the programme on air and the next one', () => {
    expect(nowNext(list, 30 * M)).toEqual({ now: list[0], next: list[1] });
    expect(nowNext(list, 100 * M)).toEqual({ next: list[2] }); // gap
    expect(nowNext(list, 500 * M)).toEqual({});
    expect(nowNext(null, 0)).toEqual({});
  });

  test('progress is clamped to 0..1', () => {
    expect(progress(list[0], 30 * M)).toBe(0.5);
    expect(progress(list[0], -5 * M)).toBe(0);
    expect(progress(list[0], 999 * M)).toBe(1);
  });

  test('rowCells clips to the window and fills gaps', () => {
    const cells = rowCells(list, 30 * M, 150 * M);
    expect(cells.map(c => c.programme?.title ?? '-')).toEqual([
      'A',
      'B',
      '-',
      'C',
    ]);
    expect(cells[0].from).toBe(30 * M); // clipped
    expect(cells[0].start).toBe(0);
    expect(cells[3].to).toBe(150 * M);
    // A channel without guide is one navigable "no information" cell
    const empty = rowCells(null, 0, 120 * M);
    expect(empty).toHaveLength(1);
    expect(empty[0].programme).toBeNull();
  });

  test('cellAt picks the cell under a time, else the closest', () => {
    const cells = rowCells(list, 0, 180 * M);
    expect(cellAt(cells, 70 * M)).toBe(1);
    expect(cellAt(cells, -10 * M)).toBe(0);
    expect(cellAt(cells, 999 * M)).toBe(cells.length - 1);
  });
});

const M3U = `#EXTM3U url-tvg="http://epg.example/guide.xml.gz"
#EXTINF:-1 tvg-id="uno.es" group-title="Noticias",Canal Uno
http://srv/1.m3u8
#EXTINF:-1 group-title="Noticias",Canal Dos
http://srv/2.ts
`;

const flush = async () => {
  for (let i = 0; i < 8; i++) {
    await act(async () => {
      await new Promise<void>(res => setTimeout(() => res(), 0));
    });
  }
};

const texts = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root
    .findAllByType(Text)
    .map(t => [].concat(t.props.children as any).join(''));

const pressText = async (
  r: ReactTestRenderer.ReactTestRenderer,
  label: string,
  partial = false,
) => {
  const nodes = r.root.findAll(
    n =>
      typeof n.props.onPress === 'function' &&
      n.findAllByType(Text).some(t => {
        const s = [].concat(t.props.children as any).join('');
        return partial ? s.includes(label) : s === label;
      }),
  );
  // Deepest match: the pressable itself, not a parent component that also has onPress
  const node = partial ? nodes[nodes.length - 1] : nodes[0];
  if (!node) throw new Error(`No pressable with text "${label}"`);
  await act(async () => node.props.onPress());
  await flush();
};

let backListeners: (() => boolean)[] = [];
const fakeEpg = {
  load: jest.fn(async () => ({
    fetchedAt: Date.now(),
    channels: 1,
    programmes: 2,
    stale: false,
  })),
  programmes: jest.fn(async (refs: (string | null)[][]) => {
    const now = Date.now();
    return refs.map(([tvgId]) =>
      tvgId === 'uno.es'
        ? [
            [
              now - 45 * M, // always before the 30-min slot the guide starts at
              now + 40 * M,
              'Telediario',
              'Noticias del día',
              'Noticias',
            ],
            [now + 40 * M, now + 100 * M, 'El tiempo', null, null],
          ]
        : null,
    );
  }),
  clear: jest.fn(),
};

beforeEach(() => {
  (NativeModules as any).TelymonEpg = fakeEpg;
  backListeners = [];
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_e, fn: any) => {
      backListeners.push(fn);
      return {
        remove: () => (backListeners = backListeners.filter(f => f !== fn)),
      };
    });
  (globalThis as any).fetch = jest.fn(async () => ({
    ok: true,
    status: 200,
    text: async () => M3U,
  }));
});

afterEach(() => {
  delete (NativeModules as any).TelymonEpg;
});

test('guide: on-now in cards, guide grid, player info bar', async () => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(<App />);
  });
  await flush();

  const [, urlInput] = r.root.findAllByType(TextInput);
  await act(async () =>
    urlInput.props.onChangeText('http://example.com/l.m3u'),
  );
  await pressText(r, 'Añadir lista');
  await flush();

  // The guide link announced by the list is loaded with the list's channels
  expect(fakeEpg.load).toHaveBeenCalled();
  const call = (fakeEpg.load.mock.calls as any[])[0];
  expect(call[1]).toBe('http://epg.example/guide.xml.gz');
  expect(call[2]).toEqual([
    ['uno.es', null, 'Canal Uno'],
    [null, null, 'Canal Dos'],
  ]);

  // Cards: what is on now (or no information)
  let t = texts(r);
  expect(t).toContain('Telediario');
  expect(t).toContain('Sin información');

  // Guide grid
  await pressText(r, '▦  Guía TV');
  t = texts(r);
  expect(t).toContain('Guía TV');
  // Started before the window: shown with a ‹ mark
  expect(t).toContain('‹ Telediario');
  expect(t).toContain('El tiempo');
  expect(t).toContain('Canal Dos');

  // OK on a programme plays its channel
  await pressText(r, 'Telediario', true);
  expect(r.root.findByProps({ testID: 'video' }).props.source.uri).toBe(
    'http://srv/1.m3u8',
  );

  // Player info bar: now and next
  t = texts(r);
  expect(t).toContain('AHORA');
  expect(t).toContain('DESPUÉS');
  expect(t.some(x => x.startsWith('quedan 4'))).toBe(true); // ~40 min left

  // Player -> guide -> back returns to the player
  await pressText(r, '▦ Guía');
  expect(texts(r)).toContain('Guía TV');
  await act(async () => {
    for (const fn of [...backListeners].reverse()) if (fn()) break;
  });
  await flush();
  expect(r.root.findAllByProps({ testID: 'video' }).length).toBeGreaterThan(0);

  await act(async () => r.unmount());
});

test('playlists screen lets the user set another guide link', async () => {
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  fakeEpg.load.mockClear();
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(<App />);
  });
  await flush();
  const [, urlInput] = r.root.findAllByType(TextInput);
  await act(async () =>
    urlInput.props.onChangeText('http://example.com/l.m3u'),
  );
  await pressText(r, 'Añadir lista');

  await pressText(r, 'Mi lista ▾');
  expect(texts(r)).toContain('Guía de programación (EPG)');
  const field = r.root
    .findAllByType(TextInput)
    .find(i => i.props.placeholder === 'http://epg.example/guide.xml.gz')!;
  await act(async () =>
    field.props.onChangeText('https://otra.example/epg.xml'),
  );
  await pressText(r, 'Guardar enlace');
  await flush();

  const last = (fakeEpg.load.mock.calls as any[]).at(-1);
  expect(last[1]).toBe('https://otra.example/epg.xml');
  expect(last[3]).toBe(true); // forced download of the new link
  expect(fakeEpg.clear).toHaveBeenCalled();
  await act(async () => r.unmount());
});
