/** Error of react-native-video (ExoPlayer on Android). */
export type VideoError = {
  errorString?: string;
  errorException?: string;
  errorCode?: string;
  error?: string;
  localizedDescription?: string;
};

/** Plain-language reason + technical detail for the error screen. */
export function describeVideoError(e: VideoError | undefined): {
  reason: string;
  detail: string;
} {
  const raw = e?.errorString || e?.localizedDescription || e?.error || '';
  // "ExoPlaybackException: ERROR_CODE_DECODING_FAILED" -> "DECODING_FAILED"
  const m = /ERROR_CODE_([A-Z0-9_]+)/.exec(raw);
  const code = m ? m[1] : '';
  let reason = 'Error del reproductor';
  if (/^(DECOD|AUDIO_TRACK)/.test(code)) {
    reason = 'Este aparato no sabe decodificar el formato del canal';
  } else if (code === 'IO_BAD_HTTP_STATUS') {
    reason = 'El servidor rechazó la conexión';
  } else if (/^IO_NETWORK|^IO_.*TIMEOUT/.test(code)) {
    reason = 'No se pudo conectar con el servidor';
  } else if (/^IO_/.test(code)) {
    reason = 'Fallo al descargar la emisión';
  } else if (/^PARSING_/.test(code)) {
    reason = 'Formato de emisión no reconocido';
  } else if (code === 'BEHIND_LIVE_WINDOW') {
    reason = 'La emisión se ha retrasado demasiado';
  }
  // First line of the Java exception: names the failing decoder or HTTP status
  const exc = (e?.errorException || '')
    .split('\n')[0]
    .replace(/^[\w.]+\.(\w+(Exception|Error))/, '$1')
    .slice(0, 160);
  const detail = [code || raw.slice(0, 80), exc].filter(Boolean).join(' · ');
  return { reason, detail };
}
