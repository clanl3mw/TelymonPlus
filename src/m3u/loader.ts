/**
 * Links copied on some phones (Xiaomi HyperOS, chat apps) carry invisible
 * characters: zero-width or non-breaking spaces, direction marks, line breaks.
 * Browsers drop them; the app's HTTP client fails with a network error.
 */
// Built from a string: control characters (line breaks, tabs...) are the point
const INVISIBLE = new RegExp(
  // eslint-disable-next-line no-control-regex
  '[\\u0000-\\u0020\\u007f-\\u00a0\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u206f\\u3000\\u3164\\ufeff\\uffa0]+',
  'g',
);

export function cleanUrl(url: string): string {
  return url.replace(INVISIBLE, '').trim();
}

/**
 * Turns the Android/OkHttp network error into a reason a person understands.
 * The raw text stays in brackets so it can be diagnosed from a photo.
 */
export function describeNetworkError(raw: string): string {
  const r = raw || 'sin detalle';
  let why = 'Revisa el enlace y tu conexión';
  if (/resolve host|no address associated|UnknownHost/i.test(r))
    why = 'Este aparato no encuentra el servidor (fallo de DNS de tu red)';
  else if (/ECONNREFUSED|refused/i.test(r))
    why = 'El servidor rechazó la conexión';
  else if (/timed? ?out|ETIMEDOUT/i.test(r))
    why = 'El servidor no contesta desde esta red';
  else if (/ENETUNREACH|EHOSTUNREACH|unreachable/i.test(r))
    why = 'Este aparato no tiene conexión a Internet';
  else if (/CLEARTEXT/i.test(r)) why = 'El aparato bloquea los enlaces http://';
  else if (/SSL|certificate|handshake|trust anchor/i.test(r))
    why = 'Fallo con el certificado https; prueba el enlace http://';
  return `No se pudo conectar. ${why} (${r})`;
}

/**
 * Downloads a playlist as text, with a timeout and a readable error.
 * Uses XMLHttpRequest instead of fetch: fetch hides the native error behind
 * "Network request failed", while XHR keeps it in responseText.
 */
export function downloadPlaylist(
  url: string,
  timeoutMs = 45_000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', cleanUrl(url));
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('User-Agent', 'TelymonPlus/1.0');
    xhr.setRequestHeader('Accept', '*/*');
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`El servidor respondió ${xhr.status}`));
        return;
      }
      const text = xhr.responseText;
      if (!/#EXTINF|#EXTM3U|^\s*[a-z]+:\/\//im.test(text)) {
        reject(new Error('El enlace no contiene una lista M3U válida'));
        return;
      }
      resolve(text);
    };
    xhr.ontimeout = () =>
      reject(new Error('La lista tardó demasiado en descargarse'));
    xhr.onerror = () => {
      let raw = '';
      try {
        raw = String(xhr.responseText || '');
      } catch {}
      reject(new Error(describeNetworkError(raw)));
    };
    xhr.send();
  });
}
