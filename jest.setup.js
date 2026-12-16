/* global jest */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// The native video player cannot run under Jest: render a plain view that exposes its props
jest.mock('react-native-video', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Video = React.forwardRef((props, _ref) =>
    React.createElement(View, { ...props, testID: 'video' }),
  );
  return { __esModule: true, default: Video };
});

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

/* global globalThis */
// The playlist loader uses XMLHttpRequest; tests mock fetch, so route XHR
// through whatever fetch the test installed.
class FetchBackedXHR {
  open(method, url) {
    this.method = method;
    this.url = url;
    this.headers = {};
  }
  setRequestHeader(k, v) {
    this.headers[k] = v;
  }
  send() {
    Promise.resolve()
      .then(() =>
        globalThis.fetch(this.url, {
          method: this.method,
          headers: this.headers,
        }),
      )
      .then(async res => {
        this.status = res.status ?? (res.ok === false ? 500 : 200);
        if (res.ok === false && res.status === undefined) this.status = 500;
        this.responseText = await res.text();
        this.onload && this.onload();
      })
      .catch(e => {
        this.responseText = String(e && e.message);
        this.onerror && this.onerror();
      });
  }
}
globalThis.XMLHttpRequest = FetchBackedXHR;
