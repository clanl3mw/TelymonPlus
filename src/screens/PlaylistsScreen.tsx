import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../storage/AppStore';
import { Button } from '../components/Button';
import { Focusable } from '../components/Focusable';
import { AddPlaylistForm } from '../components/AddPlaylistForm';
import { Brand } from '../components/Brand';
import { PhonePairingCard } from '../components/PhonePairingCard';
import { pairingAvailable } from '../pairing/usePhonePairing';
import { TextField } from '../components/TextField';
import { epgAvailable } from '../epg/native';
import { colors, font, isTV, radius, s, spacing } from '../theme';

function timeAgo(ts?: number) {
  if (!ts) return 'nunca';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'ahora mismo';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

/** TV guide link and status of the active playlist. */
function GuideSettings() {
  const { active, epg, epgUrl, listEpgUrl, setEpgUrl, reloadEpg } = useApp();
  const [url, setUrl] = useState(active?.epgUrl ?? '');
  if (!epgAvailable() || !active) return null;

  const status = (() => {
    switch (epg.status) {
      case 'ready':
        return `${epg.channels} canales con guía · actualizada ${timeAgo(
          epg.fetchedAt,
        )}${epg.refreshing ? ' · actualizando…' : ''}`;
      case 'loading':
        return 'Descargando la guía…';
      case 'error':
        return epg.message;
      default:
        return 'Esta lista no trae guía. Pega abajo un enlace XMLTV (.xml o .xml.gz).';
    }
  })();

  return (
    <View style={styles.guideBox}>
      <Text style={styles.h2}>Guía de programación (EPG)</Text>
      <Text
        style={[styles.meta, epg.status === 'error' && styles.metaError]}
        numberOfLines={2}
      >
        {status}
      </Text>
      {epgUrl ? (
        <Text style={styles.url} numberOfLines={1}>
          {active.epgUrl ? 'Enlace propio: ' : 'Enlace de la lista: '}
          {epgUrl}
        </Text>
      ) : null}
      <TextField
        label="Otro enlace de guía (opcional)"
        placeholder={listEpgUrl || 'http://servidor.com/guia.xml.gz'}
        value={url}
        onChangeText={setUrl}
        keyboardType="url"
      />
      <View style={styles.guideButtons}>
        <Button
          title={url.trim() ? 'Guardar enlace' : 'Usar el de la lista'}
          onPress={() => setEpgUrl(active.id, url)}
          disabled={(url.trim() || undefined) === active.epgUrl}
        />
        {epgUrl ? (
          <Button
            title="Actualizar guía"
            variant="ghost"
            loading={epg.status === 'loading'}
            onPress={reloadEpg}
          />
        ) : null}
      </View>
    </View>
  );
}

export function PlaylistsScreen({ onBack }: { onBack(): void }) {
  const {
    playlists,
    active,
    selectPlaylist,
    removePlaylist,
    reload,
    loadState,
  } = useApp();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <ScrollView
      contentContainerStyle={styles.wrap}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Brand size={36} />
        <Button
          title="← Volver a los canales"
          variant="ghost"
          onPress={onBack}
          hasTVPreferredFocus
        />
      </View>

      <Text style={styles.h1}>Mis listas</Text>
      <View style={styles.list}>
        {playlists.map(p => {
          const isActive = p.id === active?.id;
          return (
            <View key={p.id} style={[styles.row, isActive && styles.rowActive]}>
              <Focusable
                style={styles.rowMain}
                onPress={async () => {
                  await selectPlaylist(p.id);
                  onBack();
                }}
              >
                <Text style={styles.name}>
                  {isActive ? '● ' : ''}
                  {p.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {p.channelCount != null ? `${p.channelCount} canales · ` : ''}
                  actualizada {timeAgo(p.lastLoadedAt)}
                </Text>
                <Text style={styles.url} numberOfLines={1}>
                  {p.url}
                </Text>
              </Focusable>
              {isActive && (
                <Button
                  title="Actualizar"
                  variant="ghost"
                  loading={loadState === 'loading'}
                  onPress={reload}
                />
              )}
              {confirmDelete === p.id ? (
                <>
                  <Button
                    title="Sí, borrar"
                    variant="danger"
                    onPress={() => removePlaylist(p.id)}
                  />
                  <Button
                    title="Cancelar"
                    variant="ghost"
                    onPress={() => setConfirmDelete(null)}
                  />
                </>
              ) : (
                <Button
                  title="Borrar"
                  variant="ghost"
                  onPress={() => setConfirmDelete(p.id)}
                />
              )}
            </View>
          );
        })}
      </View>

      {active && <GuideSettings key={active.id} />}

      <Text style={styles.h2}>Añadir otra lista</Text>
      <View style={styles.addRow}>
        {isTV && pairingAvailable && (
          <View style={styles.qrCol}>
            <PhonePairingCard onAdded={onBack} />
          </View>
        )}
        <View style={[styles.formBox, styles.flex]}>
          <AddPlaylistForm onAdded={onBack} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: spacing.xl,
    gap: spacing.lg,
    maxWidth: 900,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  h1: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  h2: {
    color: colors.text,
    fontSize: font.title,
    fontWeight: '700',
    marginTop: spacing.md,
  },
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowActive: { borderColor: colors.primary },
  rowMain: { flex: 1, padding: spacing.sm, gap: 2 },
  name: { color: colors.text, fontSize: font.title, fontWeight: '700' },
  meta: { color: colors.accent, fontSize: font.caption },
  url: { color: colors.textDim, fontSize: font.caption },
  metaError: { color: colors.danger },
  guideBox: {
    gap: spacing.sm,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  guideButtons: { flexDirection: 'row', gap: spacing.sm },
  addRow: { flexDirection: 'row', gap: spacing.lg, alignItems: 'stretch' },
  qrCol: { width: s(330) },
  flex: { flex: 1, justifyContent: 'center' },
  formBox: {
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
  },
});
