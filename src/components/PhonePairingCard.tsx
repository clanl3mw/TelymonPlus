import React, { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { QRCode } from './QRCode';
import { usePhonePairing } from '../pairing/usePhonePairing';
import { useApp } from '../storage/AppStore';
import { colors, font, radius, s, spacing } from '../theme';

/**
 * "Add from your phone": shows a QR; the phone opens a form served by the TV
 * and the playlist is added here. onAdded runs after a successful add.
 */
export function PhonePairingCard({ onAdded }: { onAdded?(): void }) {
  const { addPlaylist } = useApp();
  const handle = useCallback(
    async ({ name, url }: { name: string; url: string }) => {
      const res = await addPlaylist(name, url);
      // Leave the screen a moment later, after the phone got its answer
      if (onAdded) setTimeout(onAdded, 300);
      return `«${res.name}» ya está en tu tele con ${res.count.toLocaleString(
        'es-ES',
      )} canales.`;
    },
    [addPlaylist, onAdded],
  );
  const { state, receiving } = usePhonePairing(handle);
  const qrSize = s(165);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Añádela desde el móvil</Text>
      <View style={styles.qrWrap}>
        {state.status === 'ready' ? (
          <QRCode value={state.url} size={qrSize} />
        ) : (
          <View
            style={[styles.qrPlaceholder, { width: qrSize, height: qrSize }]}
          >
            {state.status === 'starting' ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={styles.errorText}>{state.message}</Text>
            )}
          </View>
        )}
        {receiving && (
          <View style={styles.receiving}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.receivingText} numberOfLines={2}>
              Recibiendo {receiving.name ? `«${receiving.name}»` : 'la lista'}{' '}
              desde el móvil…
            </Text>
          </View>
        )}
      </View>
      <View style={styles.steps}>
        <Text style={styles.step}>
          <Text style={styles.num}>1 </Text>Conecta el móvil a la misma WiFi que
          la tele.
        </Text>
        <Text style={styles.step}>
          <Text style={styles.num}>2 </Text>Escanea el código con la cámara.
        </Text>
        <Text style={styles.step}>
          <Text style={styles.num}>3 </Text>Pega el enlace y pulsa «Enviar a la
          tele».
        </Text>
      </View>
      {state.status === 'ready' && (
        <Text style={styles.address}>
          o abre <Text style={styles.addressStrong}>{state.address}</Text> en el
          navegador
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.sm + 2,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.text, fontSize: font.title, fontWeight: '800' },
  qrWrap: { alignItems: 'center', justifyContent: 'center' },
  qrPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.background,
    padding: spacing.md,
  },
  receiving: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 12,
    backgroundColor: colors.overlayStrong,
  },
  receivingText: {
    color: colors.text,
    fontSize: font.body,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorText: {
    color: colors.textMuted,
    fontSize: font.caption,
    textAlign: 'center',
  },
  steps: { gap: spacing.xs, alignSelf: 'stretch' },
  step: {
    color: colors.textMuted,
    fontSize: font.caption + 1,
    lineHeight: (font.caption + 1) * 1.4,
  },
  num: { color: colors.accent, fontWeight: '800' },
  address: { color: colors.textDim, fontSize: font.caption },
  addressStrong: { color: colors.accent, fontWeight: '700' },
});
