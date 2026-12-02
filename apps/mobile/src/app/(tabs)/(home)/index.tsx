import { addDays, fmt, providerName, shortDate, startOfDay, today, type Dashboard } from '@unira/client';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { HeaderAction, icons } from '@/components/header-action';
import { AiSummary } from '@/components/ai';
import { Badge, Button, Empty, Failure, Provider, Row, Section, Skeleton, Text, refresher } from '@/components/ui';
import { api, useAct, useGet, useSession } from '@/lib/api';

export default function Home() {
  const { me, tz } = useSession(), day = today(tz);
  const q = useGet<Dashboard>('/dashboard', { from: startOfDay(day, tz).toISOString(), to: startOfDay(addDays(day, 1), tz).toISOString() }), d = q.data;
  const done = useAct((id: string) => api(`/tasks/${id}`, { method: 'PATCH', body: { done: true } }), { refresh: ['dashboard', 'tasks'], done: 'Tâche terminée' });
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" refreshControl={refresher(q)} contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 40 }}>
      <View style={{ gap: 2 }}><Text kind="title">{`Bonjour ${me.name.split(' ')[0]}`}</Text><Text kind="row" tone="muted">{`${fmt(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }, tz)}${d ? `, ${d.counts.unread} non lu${d.counts.unread > 1 ? 's' : ''}` : ''}`}</Text></View>
      {q.error && !d ? <Failure error={q.error} retry={() => void q.refetch()} /> : !d ? <Skeleton /> : !d.sources.length ? <Section><Empty title="Connectez une source" action={<Button title="Voir les intégrations" variant="primary" onPress={() => router.push('/integrations')} />}>Vos e-mails, messages et réunions arriveront ici.</Empty></Section> : <>
        <AiSummary body={{ type: 'day' }} title="Résumer ma journée" />
        <Section title="Agenda">{d.events.length ? d.events.map((e, i) => <Row key={e.id} first={!i} title={e.title} sub={e.location} left={<Text kind="mono" tone="muted" style={{ width: 48 }}>{e.allDay ? 'Jour' : fmt(e.startsAt, { hour: '2-digit', minute: '2-digit' }, tz)}</Text>} onPress={() => router.push(`/meeting/${e.id}`)} />) : <Row first title="Aucun événement aujourd’hui" />}</Section>
        <Section title="À traiter" action={<HeaderAction label="Toutes les tâches" icon={icons.next} to="/tasks" />}>
          {d.priorities.map((p, i) => <Row key={p.id} first={!i} bold title={p.title} sub={p.actor} left={<Provider id={p.provider} />} right={shortDate(p.occurredAt, tz)} onPress={() => router.push(`/item/${p.id}`)} />)}
          {d.tasks.map((x, i) => <Row key={x.id} first={!i && !d.priorities.length} title={x.title} sub={x.dueAt ? `Échéance ${shortDate(x.dueAt, tz)}` : 'Tâche'} right={x.priority === 1 ? <Badge accent>Haute</Badge> : null} accessibilityHint="Appuyer pour terminer la tâche" onPress={() => done.mutate(x.id)} left={<View style={{ width: 34, alignItems: 'center' }}><View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: '#A8AAB5' }} /></View>} />)}
          {!d.priorities.length && !d.tasks.length ? <Row first title="Rien d’important en attente" /> : null}
        </Section>
        {d.messages.length ? <Section title="Mentions" action={<HeaderAction label="Messagerie" icon={icons.next} to="/chat" />}>{d.messages.map((m, i) => <Row key={m.id} first={!i} title={m.text} sub={`${m.author}, ${m.channelName}`} right={shortDate(m.sentAt, tz)} onPress={() => router.push(`/chat/${encodeURIComponent(m.channelId)}?source=${m.integrationId}`)} />)}</Section> : null}
        <Section title="Sources">{d.sources.map((s, i) => <Row key={s.id} first={!i} title={providerName(s.provider)} sub={s.accountLabel} left={<Provider id={s.provider} />} right={s.status === 'CONNECTED' ? null : <Text kind="small" tone="danger">À vérifier</Text>} onPress={() => router.push('/integrations')} />)}</Section>
      </>}
    </ScrollView>
  );
}
