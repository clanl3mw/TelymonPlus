import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { clearLastCrash, copyText, lastCrash } from '../device';
import { colors, font, radius, spacing } from '../theme';

/** After a crash, the next launch shows what failed so it can be sent to us. */
export function CrashReport() {
  const [report, setReport] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    lastCrash()
      .then(setReport)
      .catch(() => {});
  }, []);

  if (!report) return null;
  const close = () => {
    clearLastCrash();
    setReport(null);
  };

  return (
    <View style={styles.backdrop}>
      <View style={styles.box}>
        <Text style={styles.title}>La app se cerró la última vez</Text>
        <Text style={styles.text}>
          Copia este informe y mándaselo a quien te pasó la app: con él se puede
          arreglar el fallo.
        </Text>
        <ScrollView style={styles.scroll}>
          <Text style={styles.report} selectable>
            {report}
          </Text>
        </ScrollView>
        <View style={styles.row}>
          <Button
            title={copied ? '✓ Copiado' : 'Copiar informe'}
            hasTVPreferredFocus
            onPress={() => {
              copyText(report);
              setCopied(true);
            }}
          />
          <Button title="Cerrar" variant="ghost" onPress={close} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  box: {
    width: '100%',
    maxWidth: 720,
    maxHeight: '90%',
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  text: { color: colors.textMuted, fontSize: font.body },
  scroll: { maxHeight: 320 },
  report: {
    color: colors.textDim,
    fontSize: font.caption,
    fontFamily: 'monospace',
  },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
});
