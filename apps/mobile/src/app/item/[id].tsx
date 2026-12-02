import { fmt, kindName, providerName, safeUrl, type CalEvent, type ChatMessage, type Doc, type InboxItem, type MailFull } from '@unira/client';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { HeaderAction, icons } from '@/components/header-action';
import { Badge, Button, Failure, Skeleton, Text } from '@/components/ui';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { openUrl, refHref } from '@/lib/links';

type Detail = Partial<MailFull> & Partial<ChatMessage> & Partial<CalEvent> & Partial<Doc>;
export default function Item() {
  const { id } = useLocalSearchParams<{ id: string }>(), { tz, can } = useSession(), q = useGet<{ event: InboxItem; detail: Detail | null }>(`/inbox/${id}`), e = q.data?.event, d = q.data?.detail;
  const archive = useAct(() => api('/inbox', { method: 'PATCH', body: { ids: [id], set: { archived: !e?.archived } } }), { refresh: ['inbox', 'mail', 'dashboard'], done: e?.archived ? 'Remis dans la boîte' : 'Archivé', onSuccess: () => router.back() });
  const task = useAct(() => api('/tasks', { body: { title: (e?.title || 'À traiter').slice(0, 300), sourceUrl: safeUrl(e?.url)?.slice(0, 2000) ?? null, sourceLabel: e?.title.slice(0, 200) } }), { refresh: ['tasks', 'dashboard'], done: 'Tâche ajoutée' });
  if (q.error && !e) return <Failure error={q.error} retry={() => void q.refetch()} />;
  if (!e) return <Skeleton rows={3} />;
  const inner = refHref(e.refType, e.refId) ?? (d?.channelId ? (`/chat/${encodeURIComponent(d.channelId)}?source=${d.integrationId}` as const) : null);
  return <>
    <Stack.Screen options={{ title: providerName(e.provider), headerRight: can('content:write') ? () => <HeaderAction label={e.archived ? 'Remettre dans la boîte' : 'Archiver'} icon={icons.archive} onPress={() => archive.mutate()} /> : undefined }} />
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 48 }}>
      <View style={{ alignItems: 'flex-start' }}><Badge>{kindName[e.kind]}</Badge></View>
      <Text kind="title" selectable>{e.title || '(sans titre)'}</Text>
      <Text kind="row" tone="muted">{`${e.actor}, ${fmt(e.occurredAt, { dateStyle: 'medium', timeStyle: 'short' }, tz)}`}</Text>
      <Text selectable>{d?.bodyText || d?.text || d?.description || d?.excerpt || e.snippet || 'Cette source ne fournit pas de texte pour cet élément.'}</Text>
      {inner ? <Button variant="primary" title={e.refType === 'email' ? 'Ouvrir et répondre' : e.refType === 'calendar' ? 'Ouvrir l’événement' : 'Ouvrir la conversation'} onPress={() => router.push(inner)} /> : null}
      {can('tasks:write') ? <Button title="Créer une tâche" busy={task.isPending} onPress={() => task.mutate()} /> : null}
      {safeUrl(e.url) ? <Button title={`Ouvrir dans ${providerName(e.provider)}`} onPress={() => openUrl(e.url)} /> : null}
    </ScrollView>
  </>;
}
