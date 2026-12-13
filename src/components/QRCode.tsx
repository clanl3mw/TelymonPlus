import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import qrcode from 'qrcode-generator';

type Props = {
  value: string;
  size: number;
  color?: string;
  background?: string;
};

/**
 * QR code drawn with plain Views (no SVG dependency). Dark modules of each row are merged
 * into horizontal runs, so a typical code needs a few hundred views at most.
 */
function QRCodeBase({
  value,
  size,
  color = '#0B0F19',
  background = '#FFFFFF',
}: Props) {
  const { count, runs } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const out: { r: number; c: number; len: number }[] = [];
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (!qr.isDark(r, c)) {
          c++;
          continue;
        }
        const start = c;
        while (c < n && qr.isDark(r, c)) c++;
        out.push({ r, c: start, len: c - start });
      }
    }
    return { count: n, runs: out };
  }, [value]);

  const quiet = 2; // white margin (modules) so phones can read it on dark backgrounds
  const cell = size / (count + quiet * 2);
  return (
    <View
      style={[
        styles.box,
        { width: size, height: size, backgroundColor: background },
      ]}
      accessibilityLabel="Código QR"
    >
      {runs.map((run, i) => (
        <View
          key={i}
          style={[
            styles.module,
            {
              top: (run.r + quiet) * cell,
              left: (run.c + quiet) * cell,
              width: run.len * cell + 0.5,
              height: cell + 0.5,
              backgroundColor: color,
            },
          ]}
        />
      ))}
    </View>
  );
}

export const QRCode = memo(QRCodeBase);

const styles = StyleSheet.create({
  box: { borderRadius: 12, overflow: 'hidden' },
  module: { position: 'absolute' },
});
