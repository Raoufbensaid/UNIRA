import * as Localization from 'expo-localization';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SLOGAN } from '@unira/brand';
import { Button, Field, Logo, Note, Text, useTheme } from '@/components/ui';
import { api, signIn, webUrl } from '@/lib/api';
import { openUrl } from '@/lib/links';

export default function Login() {
  const t = useTheme(), inset = useSafeAreaInsets(), [create, setCreate] = useState(false), [f, setF] = useState({ name: '', email: '', password: '' }), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (create) await api('/auth/register', { body: f });
      await signIn(f.email, f.password);
      if (create) await api('/auth/me', { method: 'PATCH', body: { timezone: Localization.getCalendars()[0]?.timeZone ?? 'UTC' } }).catch(() => {});
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: t.canvas }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, gap: 18, paddingHorizontal: 24, paddingTop: inset.top + 28, paddingBottom: inset.bottom + 24, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
        <Logo height={38} />
        <View style={{ flex: 1, justifyContent: 'center', gap: 18, paddingVertical: 24 }}>
          <Text kind="title" style={{ fontSize: 30, lineHeight: 36 }}>{create ? 'Créer un compte' : 'Connexion'}</Text>
          {create ? <Field label="Nom" value={f.name} onChangeText={set('name')} autoComplete="name" textContentType="name" /> : null}
          <Field label="Adresse e-mail" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" />
          <Field label="Mot de passe" hint={create ? '10 caractères minimum' : undefined} value={f.password} onChangeText={set('password')} secureTextEntry autoCapitalize="none" autoComplete={create ? 'new-password' : 'current-password'} textContentType={create ? 'newPassword' : 'password'} onSubmitEditing={() => void submit()} returnKeyType="go" />
          {error ? <Note bad>{error}</Note> : null}
          <Button variant="primary" title={create ? 'Créer le compte' : 'Se connecter'} busy={busy} disabled={!f.email || !f.password || (create && !f.name)} onPress={() => void submit()} />
          <Button title={create ? 'J’ai déjà un compte' : 'Créer un compte'} onPress={() => { setCreate(!create); setError(''); }} />
          {create ? null : <Text kind="row" tone="muted" accessibilityRole="link" onPress={() => openUrl(`${webUrl}/forgot`)} style={{ paddingVertical: 10, textAlign: 'center' }}>Mot de passe oublié</Text>}
        </View>
        <Text kind="small" tone="faint">{SLOGAN}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
