import { fmt, providerName, safeUrl, shortDate, type CalEvent, type Hit } from '@unira/client';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, View } from 'react-native';
import { AiSummary } from '@/components/ai';
import { Button, Failure, Note, Row, Section, Skeleton, Text } from '@/components/ui';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { openHit, openUrl } from '@/lib/links';

type Brief = { event: CalEvent; related: Hit[]; conflicts: { id: string; title: string }[] };
export default function Meeting() {
  const { id } = useLocalSearchParams<{ id: string }>(), { tz, can } = useSession(), q = useGet<Brief>(`/calendar/${id}/brief`), e = q.data?.event;
  const remove = useAct(() => api(`/calendar/${id}`, { method: 'DELETE' }), { refresh: ['calendar', 'dashboard'], done: 'Événement supprimé', onSuccess: () => router.back() });
  if (q.error && !e) return <Failure error={q.error} retry={() => void q.refetch()} />;
  if (!e || !q.data) return <Skeleton rows={3} />;
  const time = (d: string) => fmt(d, { hour: '2-digit', minute: '2-digit' }, tz), edit = e.canEdit && can('content:write');
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 48 }}>
      <View style={{ gap: 4 }}><Text kind="title" selectable>{e.title}</Text><Text kind="row">{`${fmt(e.startsAt, { weekday: 'long', day: 'numeric', month: 'long' }, e.allDay ? 'UTC' : tz)}${e.allDay ? ', toute la journée' : `, ${time(e.startsAt)} à ${time(e.endsAt)}`}`}</Text>{e.location ? <Text kind="row" tone="muted" selectable>{e.location}</Text> : null}</View>
      {q.data.conflicts.length ? <Note>{`En conflit avec ${q.data.conflicts.map((c) => c.title).join(', ')}.`}</Note> : null}
      {safeUrl(e.meetingUrl) ? <Button variant="primary" title="Rejoindre" onPress={() => openUrl(e.meetingUrl)} /> : null}
      <AiSummary body={{ type: 'event', id }} title="Préparer la réunion" />
      {e.attendees.length ? <Section title="Participants">{e.attendees.map((a, i) => <Row key={a.email} first={!i} title={a.name || a.email} sub={a.name ? a.email : null} />)}</Section> : null}
      {e.description ? <Section title="Description"><View style={{ padding: 14 }}><Text kind="row" selectable>{e.description}</Text></View></Section> : null}
      {q.data.related.length ? <Section title="À relire avant">{q.data.related.map((h, i) => <Row key={h.id} first={!i} title={h.title || h.excerpt} sub={providerName(h.provider)} right={shortDate(h.occurredAt, tz)} onPress={() => openHit(h)} />)}</Section> : null}
      {edit && !e.allDay ? <Button title="Modifier" onPress={() => router.push({ pathname: '/event-form', params: { id } })} /> : null}
      {edit ? <Button variant="danger" title="Supprimer" busy={remove.isPending} onPress={() => Alert.alert('Supprimer l’événement', 'Il sera supprimé de votre calendrier et les participants peuvent être prévenus.', [{ text: 'Garder', style: 'cancel' }, { text: 'Supprimer', style: 'destructive', onPress: () => remove.mutate() }])} /> : null}
      {safeUrl(e.url) ? <Button title={edit ? 'Ouvrir dans le calendrier d’origine' : 'Répondre dans le calendrier d’origine'} onPress={() => openUrl(e.url)} /> : null}
    </ScrollView>
  );
}
