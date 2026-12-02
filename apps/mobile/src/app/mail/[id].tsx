import { fmt, providerName, type MailThread } from '@unira/client';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { AiSummary } from '@/components/ai';
import { HeaderAction, icons } from '@/components/header-action';
import { openMenu } from '@/components/menu';
import { Button, Failure, Note, Section, Skeleton, Text } from '@/components/ui';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { openUrl } from '@/lib/links';

export default function Mail() {
  const { id } = useLocalSearchParams<{ id: string }>(), { tz, can } = useSession(), q = useGet<MailThread>(`/mail/${id}`), d = q.data, m = d?.messages.find((x) => x.id === id), last = d?.messages.filter((x) => !x.draft).at(-1) ?? m;
  const flag = useAct((set: object) => api(`/mail/${id}`, { method: 'PATCH', body: set }), { refresh: ['mail', 'inbox', 'dashboard'], done: 'Modifié' });
  if (q.error && !d) return <Failure error={q.error} retry={() => void q.refetch()} />;
  if (!d || !m || !last) return <Skeleton rows={3} />;
  const write = can('content:write'), reply = (mode: 'reply' | 'all' | 'forward') => router.push({ pathname: '/compose', params: { thread: id, mode } });
  return <>
    <Stack.Screen options={{ title: providerName(d.provider), headerRight: write ? () => <HeaderAction label="Plus d’actions" icon={icons.more} onPress={() => openMenu(d.subject, [
      ...(d.canWrite ? [{ title: 'Répondre à tous', run: () => reply('all') }, { title: 'Transférer le texte', run: () => reply('forward') }] : []),
      { title: m.read ? 'Marquer non lu' : 'Marquer lu', run: () => flag.mutate({ read: !m.read }) }, { title: m.starred ? 'Retirer des favoris' : 'Ajouter aux favoris', run: () => flag.mutate({ starred: !m.starred }) }, { title: m.archived ? 'Remettre en réception' : 'Archiver', run: () => flag.mutate({ archived: !m.archived }) }])} /> : undefined }} />
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
      <Text kind="title" selectable>{d.subject || '(sans objet)'}</Text>
      <AiSummary body={{ type: 'email', id }} title="Résumer l’échange" />
      {d.messages.map((x) => <Section key={x.id}><View style={{ padding: 16, gap: 10 }}><View><Text kind="row" weight={600}>{x.fromName || x.fromEmail}</Text><Text kind="small" tone="muted" selectable>{`${x.draft ? 'Brouillon, ' : ''}à ${x.to.join(', ') || 'personne'}`}</Text><Text kind="mono" tone="faint">{fmt(x.sentAt, { dateStyle: 'medium', timeStyle: 'short' }, tz)}</Text></View><Text selectable>{x.bodyText || x.snippet}</Text>{x.attachments.length ? <Text kind="small" tone="muted">{`Pièces jointes : ${x.attachments.map((a) => a.name).join(', ')}. Téléchargement dans l’application web.`}</Text> : null}</View></Section>)}
      {d.canWrite && write ? <Button variant="primary" title="Répondre" onPress={() => reply('reply')} /> : <Note>Source en lecture seule : la réponse n’est pas disponible.</Note>}
      {m.url ? <Button title={`Ouvrir dans ${providerName(d.provider)}`} onPress={() => openUrl(m.url)} /> : null}
    </ScrollView>
  </>;
}
