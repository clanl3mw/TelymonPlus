/** Downloads a playlist as text, with a timeout and a friendly error. */
export async function downloadPlaylist(
  url: string,
  timeoutMs = 45_000,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url.trim(), {
      signal: controller.signal,
      headers: { 'User-Agent': 'TelymonPlus/1.0', Accept: '*/*' },
    });
    if (!res.ok) throw new Error(`El servidor respondió ${res.status}`);
    const text = await res.text();
    if (!/#EXTINF|#EXTM3U|^\s*[a-z]+:\/\//im.test(text)) {
      throw new Error('El enlace no contiene una lista M3U válida');
    }
    return text;
  } catch (e: any) {
    if (e?.name === 'AbortError')
      throw new Error('La lista tardó demasiado en descargarse');
    if (e instanceof TypeError)
      throw new Error('No se pudo conectar. Revisa el enlace y tu conexión');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
