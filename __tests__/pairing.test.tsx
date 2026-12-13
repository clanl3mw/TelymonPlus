/**
 * Phone -> TV pairing on a TV: QR is shown, a request "from the phone" adds the playlist,
 * and the phone gets a readable answer (success or error).
 */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { DeviceEventEmitter, NativeModules, Text } from 'react-native';

const pairing = {
  start: jest.fn(async () => ({
    ip: '192.168.1.50',
    port: 8642,
    token: 'abc',
    url: 'http://192.168.1.50:8642/abc',
  })),
  stop: jest.fn(),
  respond: jest.fn(),
  addListener: jest.fn(),
  removeListeners: jest.fn(),
};
NativeModules.TelymonPairing = pairing;

// Behave like a TV
jest.mock('../src/theme', () => ({
  ...jest.requireActual('../src/theme'),
  isTV: true,
}));

const M3U =
  '#EXTM3U\n#EXTINF:-1 group-title="A",Uno\nhttp://s/1.ts\n#EXTINF:-1,Dos\nhttp://s/2.ts\n';

const flush = async () => {
  for (let i = 0; i < 6; i++)
    await act(async () => {
      await Promise.resolve();
    });
};
const texts = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root
    .findAllByType(Text)
    .map(t => [].concat(t.props.children as any).join(''));

test('a playlist sent from the phone lands on the TV', async () => {
  const App = require('../App').default;
  let ok = true;
  (globalThis as any).fetch = jest.fn(async () =>
    ok
      ? { ok: true, status: 200, text: async () => M3U }
      : { ok: false, status: 404, text: async () => '' },
  );

  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(<App />);
  });
  await flush();

  // Welcome shows the QR with the TV address and the manual form
  expect(pairing.start).toHaveBeenCalled();
  expect(
    r.root.findAll(
      n =>
        typeof n.props.value === 'string' && typeof n.props.size === 'number',
    )[0].props.value,
  ).toBe('http://192.168.1.50:8642/abc');
  expect(texts(r)).toContain('192.168.1.50:8642/abc');
  expect(texts(r)).toContain('O escríbela con el mando');

  // A failing list: the phone gets the error and the TV stays on welcome
  ok = false;
  await act(async () => {
    DeviceEventEmitter.emit('TelymonPairingRequest', {
      id: 1,
      name: 'Mala',
      url: 'http://bad/list.m3u',
    });
  });
  await flush();
  expect(pairing.respond).toHaveBeenLastCalledWith(
    1,
    false,
    'El servidor respondió 404',
  );
  expect(texts(r)).toContain('O escríbela con el mando');

  // A good list: the phone gets a confirmation with the channel count, the TV shows the channels
  ok = true;
  await act(async () => {
    DeviceEventEmitter.emit('TelymonPairingRequest', {
      id: 2,
      name: 'Desde el móvil',
      url: 'http://ok/list.m3u',
    });
  });
  await flush();
  expect(pairing.respond).toHaveBeenLastCalledWith(
    2,
    true,
    '«Desde el móvil» ya está en tu tele con 2 canales.',
  );
  expect(texts(r)).toContain('Uno');
  expect(texts(r)).toContain('Desde el móvil ▾');

  // Leaving the welcome screen shuts the local server down
  expect(pairing.stop).toHaveBeenCalled();
  await act(async () => r.unmount());
});
