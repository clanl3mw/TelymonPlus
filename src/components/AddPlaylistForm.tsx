import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { TextField } from './TextField';
import { Button } from './Button';
import { useApp } from '../storage/AppStore';
import { colors, font, spacing } from '../theme';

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
    if (!/^https?:\/\/\S+$/i.test(url.trim())) {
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
});
