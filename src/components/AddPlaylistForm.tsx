import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { TextField } from './TextField';
import { Button } from './Button';
import { useApp } from '../storage/AppStore';
import { colors, font, isTV, spacing } from '../theme';
import { clipboardAvailable, readClipboard } from '../device';
import { cleanUrl } from '../m3u/loader';

export function AddPlaylistForm({
  onAdded,
  autoFocus,
}: {
  onAdded?(): void;
  autoFocus?: boolean;
}) {
  const { addPlaylist } = useApp();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef<TextInput>(null);

  const submit = async () => {
    if (!/^https?:\/\/\S+$/i.test(cleanUrl(url))) {
      setError('Escribe un enlace que empiece por http:// o https://');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addPlaylist(name, url);
      setName('');
      setUrl('');
      onAdded?.();
    } catch (e: any) {
      setError(e?.message || 'No se pudo añadir la lista');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <TextField
        label="Nombre"
        placeholder="Ej.: Mi IPTV"
        value={name}
        onChangeText={setName}
        returnKeyType="next"
        onSubmitEditing={() => urlRef.current?.focus()}
        hasTVPreferredFocus={autoFocus}
      />
      <TextField
        ref={urlRef}
        label="Enlace de la lista M3U"
        placeholder="http://servidor.com/lista.m3u"
        value={url}
        onChangeText={setUrl}
        keyboardType="url"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      {!isTV && clipboardAvailable && (
        <Button
          title="📋 Pegar enlace"
          variant="ghost"
          style={styles.paste}
          onPress={async () => {
            // Read the clipboard ourselves: some phones (Xiaomi HyperOS)
            // close the app when pasting through the system menu
            const text = await readClipboard();
            // Drop zero-width characters first: they would end up inside the link
            const link = /https?:\/\/\S+/i.exec(
              text.replace(
                /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u2060-\u206f\ufeff]/g,
                '',
              ),
            )?.[0];
            if (link) setUrl(cleanUrl(link));
            if (link) {
              setError(null);
            } else
              setError('No hay ningún enlace copiado (http:// o https://)');
          }}
        />
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        title={busy ? 'Cargando lista…' : 'Añadir lista'}
        onPress={submit}
        loading={busy}
        style={styles.submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md, width: '100%' },
  error: { color: colors.danger, fontSize: font.body },
  submit: { alignSelf: 'flex-start', marginTop: spacing.xs },
  paste: { alignSelf: 'flex-start' },
});
