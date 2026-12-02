import { fmt, providerName, type Channel, type ChatMessage } from '@unira/client';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { icons } from '@/components/header-action';
import { openMenu } from '@/components/menu';
import { Badge, Button, Failure, Icon, Note, Skeleton, Text, useTheme } from '@/components/ui';
import { api, useAct, useGet, useList, useSession } from '@/lib/api';
import { openUrl } from '@/lib/links';

export default function Conversation() {
  const t = useTheme(), { bottom } = useSafeAreaInsets(), header = useHeaderHeight(), { channel, source } = useLocalSearchParams<{ channel: string; source: string }>(), { tz, can } = useSession(), [text, setText] = useState(''), [thread, setThread] = useState<string>();
  const c = useGet<Channel[]>('/chat/channels').data?.find((x) => x.channelId === channel && x.integrationId === source), q = useList<ChatMessage>('/chat/messages', { integrationId: source, channelId: channel, threadId: thread });
  const send = useAct(() => api('/chat/messages', { body: { integrationId: source, channelId: channel, threadId: thread, text: text.trim() } }), { refresh: ['chat'], done: 'Message envoyé', onSuccess: () => setText('') });
  const name = c ? `${c.channelKind === 'channel' ? '#' : ''}${c.channelName}` : '', root = (m: ChatMessage) => m.threadId ?? m.externalId.split(':').at(-1)!;
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={header} style={{ flex: 1 }}>
      <Stack.Screen options={{ title: thread ? 'Fil de discussion' : name }} />
      {q.error && !q.data ? <Failure error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : (
        <FlatList inverted data={q.data?.pages.flatMap((p) => p.items)} keyExtractor={(m) => m.id} onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }} contentContainerStyle={{ padding: 12 }}
          renderItem={({ item: m }) => <Pressable accessibilityHint="Appui long pour les actions" onLongPress={() => openMenu(m.text, [...(thread ? [] : [{ title: 'Ouvrir le fil', run: () => setThread(root(m)) }]), ...(m.url ? [{ title: `Ouvrir dans ${providerName(c?.provider ?? '')}`, run: () => openUrl(m.url) }] : [])])} style={{ padding: 10, gap: 3, borderRadius: 12, borderCurve: 'continuous', backgroundColor: m.mentionsMe ? t.accentSoft : 'transparent' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text kind="row" weight={600}>{m.author}</Text><Text kind="mono" tone="faint">{fmt(m.sentAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, tz)}</Text>{m.mentionsMe ? <Badge accent>Vous mentionne</Badge> : null}</View><Text>{m.text}</Text>{m.files.length ? <Text kind="small" tone="muted">{`Fichiers : ${m.files.map((f) => f.name).join(', ')}`}</Text> : null}</Pressable>} />)}
      <View style={{ borderTopWidth: 1, borderTopColor: t.line, padding: 12, paddingBottom: bottom + 12, gap: 10 }}>
        {thread ? <Button title="Revenir à la conversation" onPress={() => setThread(undefined)} /> : null}
        {!c?.canWrite || !can('content:write') ? <Note>{c?.canWrite ? 'Votre rôle ne permet pas d’envoyer de message.' : 'Source en lecture seule : l’envoi n’est pas disponible.'}</Note> : <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}><TextInput accessibilityLabel="Écrire un message" multiline placeholder={thread ? 'Répondre dans le fil' : `Écrire dans ${name}`} placeholderTextColor={t.faint} value={text} onChangeText={setText} style={{ flex: 1, minHeight: 46, maxHeight: 140, borderRadius: 14, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, color: t.text, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: 'Inter_400Regular' }} /><Pressable accessibilityRole="button" accessibilityLabel="Envoyer le message" disabled={!text.trim() || send.isPending} onPress={() => send.mutate()} style={{ width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: t.inverse, opacity: text.trim() && !send.isPending ? 1 : 0.4 }}><Icon name={icons.send} tone="inverseText" /></Pressable></View>}
      </View>
    </KeyboardAvoidingView>
  );
}
