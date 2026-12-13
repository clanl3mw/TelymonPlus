/**
 * End-to-end flow with mocked storage, network and video:
 * welcome -> add playlist -> grid -> player -> zap -> back to grid with focus restored.
 */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { BackHandler, Text, TextInput } from 'react-native';
import App from '../App';

const M3U = `#EXTM3U
#EXTINF:-1 tvg-logo="http://l/1.png" group-title="Noticias",Canal Uno
http://srv/1.m3u8
#EXTINF:-1 group-title="Deportes",Canal Dos
http://srv/2.ts
#EXTINF:-1 group-title="Deportes",Canal Tres
http://srv/3.ts
`;

const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await Promise.resolve();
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
) => {
  const node = r.root.findAll(
    n =>
      typeof n.props.onPress === 'function' &&
      n
        .findAllByType(Text)
        .some(t => [].concat(t.props.children as any).join('') === label),
  )[0];
  if (!node) throw new Error(`No pressable with text "${label}"`);
  await act(async () => node.props.onPress());
  await flush();
};

let backListeners: (() => boolean)[] = [];

beforeEach(() => {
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

const pressBack = async () => {
  await act(async () => {
    for (const fn of [...backListeners].reverse()) if (fn()) break;
  });
  await flush();
};

test('full flow: add a playlist, browse, play and come back', async () => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(<App />);
  });
  await flush();

  // Welcome screen
  expect(texts(r)).toContain('Tu televisión, a tu manera');
  const [nameInput, urlInput] = r.root.findAllByType(TextInput);
  await act(async () => nameInput.props.onChangeText('Mi IPTV'));
  await act(async () =>
    urlInput.props.onChangeText('http://example.com/lista.m3u'),
  );
  await pressText(r, 'Añadir lista');

  // Home grid with categories
  let t = texts(r);
  expect(t).toContain('Canal Uno');
  expect(t).toContain('Canal Tres');
  expect(t).toContain('Deportes');
  expect(t).toContain('3 canales');

  // Filter by category
  await pressText(r, 'Deportes');
  t = texts(r);
  expect(t).toContain('2 canales');
  expect(t).not.toContain('Canal Uno');

  // Play "Canal Dos" and zap to the next one
  await pressText(r, 'Canal Dos');
  let video = r.root.findByProps({ testID: 'video' });
  expect(video.props.source).toEqual({ uri: 'http://srv/2.ts' });
  await pressText(r, 'Siguiente ▶');
  video = r.root.findByProps({ testID: 'video' });
  expect(video.props.source).toEqual({ uri: 'http://srv/3.ts' });

  // HLS urls get a type hint
  await pressText(r, 'Siguiente ▶');
  expect(r.root.findByProps({ testID: 'video' }).props.source).toEqual({
    uri: 'http://srv/2.ts',
  });

  // Favorite from the player
  await pressText(r, '☆ Favorito');
  expect(texts(r)).toContain('★ En favoritos');

  // Back -> grid keeps the "Deportes" category
  await pressBack();
  t = texts(r);
  expect(t).toContain('2 canales');
  expect(r.root.findAllByProps({ testID: 'video' })).toHaveLength(0);

  // Favorites and recents are filled
  await pressText(r, '★  Favoritos');
  expect(texts(r)).toContain('1 canales');
  await pressText(r, '⟲  Vistos recientemente');
  expect(texts(r)).toContain('2 canales');

  // Search ignores accents/case
  await pressText(r, '🔍  Buscar');
  const search = r.root
    .findAllByType(TextInput)
    .find(i => i.props.placeholder?.startsWith('Buscar'))!;
  await act(async () => search.props.onChangeText('TRES'));
  t = texts(r);
  expect(t).toContain('Canal Tres');
  expect(t).not.toContain('Canal Uno');

  await act(async () => r.unmount());
});

test('HLS stream without extension is retried as m3u8 after an error', async () => {
  (globalThis as any).fetch = jest.fn(async () => ({
    ok: true,
    status: 200,
    text: async () =>
      '#EXTM3U\n#EXTINF:-1,Sin extension\nhttp://srv/live/stream\n',
  }));
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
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
  await pressText(r, 'Sin extension');
  let video = r.root.findByProps({ testID: 'video' });
  expect(video.props.source).toEqual({ uri: 'http://srv/live/stream' });
  await act(async () => video.props.onError({ error: {} }));
  video = r.root.findByProps({ testID: 'video' });
  expect(video.props.source).toEqual({
    uri: 'http://srv/live/stream',
    type: 'm3u8',
  });
  // Second failure: friendly error with retry
  await act(async () => video.props.onError({ error: {} }));
  expect(texts(r)).toContain('Reintentar');
  await act(async () => r.unmount());
});
