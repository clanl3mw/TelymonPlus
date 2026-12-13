import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Brand } from '../components/Brand';
import { AddPlaylistForm } from '../components/AddPlaylistForm';
import { colors, font, isTV, radius, s, spacing } from '../theme';

export function WelcomeScreen() {
  return (
    <ScrollView
      contentContainerStyle={styles.wrap}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <Brand size={s(64)} />
        <Text style={styles.title}>Tu televisión, a tu manera</Text>
        <Text style={styles.subtitle}>
          Añade el enlace de tu lista M3U para ver tus canales. Se guarda solo
          en este dispositivo.
        </Text>
        <AddPlaylistForm autoFocus={isTV} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 560,
    gap: spacing.lg,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  subtitle: {
    color: colors.textMuted,
    fontSize: font.body,
    lineHeight: font.body * 1.45,
  },
});
