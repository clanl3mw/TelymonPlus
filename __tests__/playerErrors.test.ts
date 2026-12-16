import { describeVideoError } from '../src/screens/playerErrors';

describe('describeVideoError', () => {
  it('explains decoder errors and keeps the technical detail', () => {
    const r = describeVideoError({
      errorString: 'ExoPlaybackException: ERROR_CODE_DECODER_INIT_FAILED',
      errorException:
        'androidx.media3.exoplayer.ExoPlaybackException: MediaCodecVideoRenderer error, format=video/mpeg2\n  at ...',
      errorCode: '24001',
    });
    expect(r.reason).toBe(
      'Este aparato no sabe decodificar el formato del canal',
    );
    expect(r.detail).toContain('DECODER_INIT_FAILED');
    expect(r.detail).toContain('video/mpeg2');
    expect(r.detail).not.toContain('at ...');
  });

  it('recognises server and network errors', () => {
    expect(
      describeVideoError({
        errorString: 'ExoPlaybackException: ERROR_CODE_IO_BAD_HTTP_STATUS',
      }).reason,
    ).toBe('El servidor rechazó la conexión');
    expect(
      describeVideoError({
        errorString:
          'ExoPlaybackException: ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT',
      }).reason,
    ).toBe('No se pudo conectar con el servidor');
  });

  it('survives an empty error', () => {
    expect(describeVideoError(undefined)).toEqual({
      reason: 'Error del reproductor',
      detail: '',
    });
  });
});
