import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Brand } from '../components/Brand';
import { AddPlaylistForm } from '../components/AddPlaylistForm';
import { PhonePairingCard } from '../components/PhonePairingCard';
import { pairingAvailable } from '../pairing/usePhonePairing';
import { colors, font, isTV, radius, s, spacing } from '../theme';

export function WelcomeScreen() {
  // On TV, typing a long URL with the remote is painful: offer the phone first
  const withPhone = isTV && pairingAvailable;
  return (
    <ScrollView
      contentContainerStyle={styles.wrap}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.inner, withPhone && styles.innerWide]}>
        <View style={styles.header}>
          <Brand size={s(44)} />
          <Text style={styles.title}>Tu televisión, a tu manera</Text>
          <Text style={styles.subtitle}>
            Añade el enlace de tu lista M3U para ver tus canales. Se guarda solo
            en este dispositivo.
          </Text>
        </View>
        <View style={withPhone ? styles.columns : undefined}>
          {withPhone && (
            <View style={styles.colQr}>
              <PhonePairingCard />
            </View>
          )}
          <View style={[styles.card, withPhone && styles.colForm]}>
            {withPhone && (
              <Text style={styles.cardTitle}>O escríbela con el mando</Text>
            )}
            <AddPlaylistForm autoFocus={isTV} />
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: isTV ? spacing.lg : spacing.xl,
  },
  inner: { width: '100%', maxWidth: 560, gap: spacing.md },
  innerWide: { maxWidth: 860 },
  header: { gap: spacing.sm },
  columns: { flexDirection: 'row', gap: spacing.lg, alignItems: 'stretch' },
  colQr: { width: s(330) },
  colForm: { flex: 1, justifyContent: 'center' },
  card: {
    gap: spacing.lg,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.text, fontSize: font.title, fontWeight: '800' },
  title: {
    color: colors.text,
    fontSize: font.heading,
    fontWeight: '800',
    marginTop: spacing.xs,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: font.body,
    lineHeight: font.body * 1.45,
  },
});
