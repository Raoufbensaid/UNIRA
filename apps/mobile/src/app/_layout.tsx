import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular';
import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useFonts } from 'expo-font';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Appearance, AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MenuHost } from '@/components/menu';
import { useStackOptions } from '@/components/stack';
import { Button, Failure, Text, Toaster, useTheme } from '@/components/ui';
import { api, client, restoreCache, signOut, useLive, useMe, useSignedIn } from '@/lib/api';
import { toast } from '@/lib/feedback';
import { nativePath } from '@/lib/links';
import '@/lib/push';

void SplashScreen.preventAutoHideAsync();
const ready = restoreCache();

export default function Root() {
  const [fonts, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, JetBrainsMono_400Regular }), [cache, setCache] = useState(false);
  useEffect(() => { void ready.finally(() => setCache(true)); }, []);
  useEffect(() => { const s = AppState.addEventListener('change', (v) => focusManager.setFocused(v === 'active')); return () => s.remove(); }, []);
  if (!cache || (!fonts && !fontError)) return null;
  return <GestureHandlerRootView style={{ flex: 1 }}><QueryClientProvider client={client}><Gate /><Toaster /><MenuHost /><StatusBar style="auto" /></QueryClientProvider></GestureHandlerRootView>;
}

function Gate() {
  const signed = useSignedIn(), options = useStackOptions(), t = useTheme(), me = useMe(signed), ok = signed && !!me.data?.verified && me.data.organizations.length > 0;
  useLive(ok);
  useEffect(() => { if (!signed || me.data || me.error) void SplashScreen.hideAsync(); }, [signed, me.data, me.error]);
  useEffect(() => { if (me.data) Appearance.setColorScheme?.(me.data.theme === 'system' ? 'unspecified' : me.data.theme); }, [me.data]);
  useEffect(() => {
    if (!ok || process.env.EXPO_OS === 'web') return;
    const go = (r: Notifications.NotificationResponse | null) => { const link = r?.notification.request.content.data?.link; if (typeof link === 'string') router.push(nativePath(link)); };
    go(Notifications.getLastNotificationResponse()); Notifications.clearLastNotificationResponse();
    const s = Notifications.addNotificationResponseReceivedListener(go);
    return () => s.remove();
  }, [ok]);
  if (signed && !me.data) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: t.canvas }}>{me.error ? <><Failure error={me.error} retry={() => void me.refetch()} /><View style={{ paddingHorizontal: 28 }}><Button title="Se déconnecter" onPress={() => void signOut()} /></View></> : null}</View>;
  if (signed && !ok) return <Blocked verified={!!me.data?.verified} email={me.data!.email} again={() => void me.refetch()} />;
  return <>
    {signed && me.isError ? <Offline /> : null}
    <Stack screenOptions={options}>
      <Stack.Protected guard={ok}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'UNIRA' }} />
        <Stack.Screen name="item/[id]" options={{ title: '' }} /><Stack.Screen name="mail/[id]" options={{ title: 'E-mail' }} /><Stack.Screen name="meeting/[id]" options={{ title: 'Événement' }} />
        <Stack.Screen name="chat/index" options={{ title: 'Messagerie' }} /><Stack.Screen name="chat/[channel]" options={{ title: '' }} />
        <Stack.Screen name="search" options={{ title: 'Recherche' }} /><Stack.Screen name="notifications" options={{ title: 'Notifications' }} /><Stack.Screen name="tasks" options={{ title: 'Tâches' }} />
        <Stack.Screen name="integrations" options={{ title: 'Intégrations' }} /><Stack.Screen name="sessions" options={{ title: 'Appareils connectés' }} />
        <Stack.Screen name="compose" options={{ title: 'Message', presentation: 'modal' }} /><Stack.Screen name="event-form" options={{ title: 'Événement', presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={!signed}><Stack.Screen name="login" options={{ headerShown: false, title: 'Connexion' }} /></Stack.Protected>
    </Stack>
  </>;
}
function Offline() {
  const t = useTheme(), { top } = useSafeAreaInsets();
  return <View accessibilityRole="alert" style={{ paddingTop: top + 6, paddingBottom: 6, paddingHorizontal: 16, backgroundColor: t.hover }}><Text kind="small">Serveur injoignable : dernières données enregistrées.</Text></View>;
}
function Blocked({ verified, email, again }: { verified: boolean; email: string; again: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 14, padding: 28, backgroundColor: t.canvas }}>
      <Text kind="title">{verified ? 'Aucune organisation' : 'Confirmez votre adresse'}</Text>
      <Text tone="muted">{verified ? 'Créez une organisation ou acceptez une invitation depuis l’application web.' : `Ouvrez le lien envoyé à ${email}, connectez-vous si besoin, puis revenez ici.`}</Text>
      <Button variant="primary" title="J’ai terminé" onPress={again} />
      {verified ? null : <Button title="Renvoyer le lien" onPress={() => api('/auth/resend', { body: {} }).then(() => toast('Lien envoyé'), (e: Error) => toast(e.message, true))} />}
      <Button title="Se déconnecter" onPress={() => void signOut()} />
    </View>
  );
}
