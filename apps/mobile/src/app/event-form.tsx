import { today, wallOf, zoned, type CalEvent } from '@unira/client';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { openMenu } from '@/components/menu';
import { Button, Empty, Field, Note, Row, Section, Skeleton } from '@/components/ui';
import { useWritable } from '@/lib/accounts';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { toast } from '@/lib/feedback';

export default function EventForm() {
  const { id } = useLocalSearchParams<{ id?: string }>(), accounts = useWritable('calendar'), q = useGet<{ event: CalEvent }>(`/calendar/${id}/brief`, undefined, !!id);
  if (!accounts.ready || (id && !q.data)) return <Skeleton rows={3} />;
  if (!accounts.list.length) return <Empty title="Aucun calendrier modifiable" action={<Button title="Voir les intégrations" onPress={() => router.replace('/integrations')} />}>Connectez Google Calendar ou Microsoft Calendar.</Empty>;
  return <Form event={q.data?.event} accounts={accounts.list} />;
}
function Form({ event: e, accounts }: { event?: CalEvent; accounts: { id: string; accountLabel: string }[] }) {
  const { tz } = useSession(), s = e ? wallOf(e.startsAt, tz) : { day: today(tz), time: '09:00' };
  const [f, setF] = useState({ integrationId: e?.integrationId ?? accounts[0]!.id, title: e?.title ?? '', day: s.day, from: s.time, to: e ? wallOf(e.endsAt, tz).time : '09:30', location: e?.location ?? '', attendees: e?.attendees.map((a) => a.email).join(', ') ?? '', description: e?.description ?? '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v })), time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(f.day) && !Number.isNaN(Date.parse(f.day)) && time.test(f.from) && time.test(f.to) && f.to > f.from;
  const save = useAct(() => api<{ conflicts?: { title: string }[] }>(e ? `/calendar/${e.id}` : '/calendar', { method: e ? 'PATCH' : 'POST', body: { integrationId: f.integrationId, title: f.title, location: f.location, description: f.description, startsAt: zoned(`${f.day}T${f.from}`, tz).toISOString(), endsAt: zoned(`${f.day}T${f.to}`, tz).toISOString(), attendees: f.attendees.split(/[,;\s]+/).filter(Boolean), reminderMin: e ? e.reminderMin : 10 } }), { refresh: ['calendar', 'dashboard'], onSuccess: (r) => { toast(r.conflicts?.length ? `Enregistré, en conflit avec ${r.conflicts[0]!.title}` : 'Événement enregistré'); router.back(); } });
  // Un événement sur plusieurs jours garderait mal sa fin avec ce formulaire.
  if (e && wallOf(e.endsAt, tz).day !== s.day) return <Empty title="Événement sur plusieurs jours">Modifiez-le depuis l’application web.</Empty>;
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
      <Section><Row first title={accounts.find((a) => a.id === f.integrationId)?.accountLabel ?? ''} sub="Calendrier" onPress={e || accounts.length < 2 ? undefined : () => openMenu('Calendrier', accounts.map((a) => ({ title: a.accountLabel, run: () => set('integrationId')(a.id) })))} /></Section>
      <Field label="Titre" value={f.title} onChangeText={set('title')} maxLength={300} />
      <Field label="Date" hint="Année-mois-jour" value={f.day} onChangeText={set('day')} keyboardType="numbers-and-punctuation" />
      <Field label="Début" hint={`Heure au format 24 h, fuseau ${tz}`} value={f.from} onChangeText={set('from')} keyboardType="numbers-and-punctuation" />
      <Field label="Fin" value={f.to} onChangeText={set('to')} keyboardType="numbers-and-punctuation" />
      {valid ? null : <Note>Vérifiez la date et les heures : la fin doit suivre le début.</Note>}
      <Field label="Participants" hint="Adresses séparées par une virgule. Elles reçoivent une invitation." value={f.attendees} onChangeText={set('attendees')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Field label="Lieu" value={f.location} onChangeText={set('location')} /><Field label="Description" multiline value={f.description} onChangeText={set('description')} />
      <Button variant="primary" title={e ? 'Enregistrer' : 'Créer l’événement'} disabled={!valid || !f.title.trim()} busy={save.isPending} onPress={() => save.mutate()} />
    </ScrollView>
  );
}
