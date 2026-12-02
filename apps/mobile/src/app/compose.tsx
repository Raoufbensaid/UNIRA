import { fmt, type MailThread } from '@unira/client';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { openMenu } from '@/components/menu';
import { Button, Empty, Field, Row, Section, Skeleton } from '@/components/ui';
import { useWritable } from '@/lib/accounts';
import { api, useAct, useGet } from '@/lib/api';
import { toast } from '@/lib/feedback';

type Draft = { integrationId: string; to: string; cc: string; subject: string; body: string; replyToId?: string };
function prefill(d: MailThread, mode: string): Draft {
  const last = d.messages.filter((x) => !x.draft).at(-1) ?? d.messages.at(-1)!, me = d.accountLabel.toLowerCase(), prefix = mode === 'forward' ? 'Tr' : 'Re';
  const toward = last.fromEmail.toLowerCase() === me ? last.to : [last.fromEmail];
  const subject = new RegExp(`^${prefix}\\s*:`, 'i').test(last.subject) ? last.subject : `${prefix}: ${last.subject}`;
  const body = `\n\nLe ${fmt(last.sentAt, { dateStyle: 'long', timeStyle: 'short' })}, ${last.fromName || last.fromEmail} a écrit :\n${last.bodyText.split('\n').map((l) => `> ${l}`).join('\n')}`.slice(0, 60_000);
  if (mode === 'forward') return { integrationId: d.integrationId, to: '', cc: '', subject, body };
  const cc = mode === 'all' ? [...new Set([...last.to, ...last.cc].map((x) => x.toLowerCase()))].filter((x) => x !== me && !toward.some((y) => y.toLowerCase() === x)) : [];
  return { integrationId: d.integrationId, to: toward.join(', '), cc: cc.join(', '), subject, body, replyToId: last.id };
}
export default function Compose() {
  const { thread, mode = 'reply' } = useLocalSearchParams<{ thread?: string; mode?: string }>(), accounts = useWritable('mail'), q = useGet<MailThread>(`/mail/${thread}`, undefined, !!thread);
  if (!accounts.ready || (thread && !q.data)) return <Skeleton rows={3} />;
  if (!accounts.list.length) return <Empty title="Aucun compte d’envoi" action={<Button title="Voir les intégrations" onPress={() => router.replace('/integrations')} />}>Connectez Gmail ou Outlook pour écrire un e-mail.</Empty>;
  return <Form start={q.data ? prefill(q.data, mode) : { integrationId: accounts.list[0]!.id, to: '', cc: '', subject: '', body: '' }} accounts={accounts.list} />;
}
function Form({ start, accounts }: { start: Draft; accounts: { id: string; accountLabel: string }[] }) {
  const [f, setF] = useState(start), set = (k: keyof Draft) => (v: string) => setF((x) => ({ ...x, [k]: v })), split = (s: string) => s.split(/[,;\s]+/).filter(Boolean);
  const send = useAct((asDraft: boolean) => api('/mail', { body: { ...f, to: split(f.to), cc: split(f.cc), asDraft } }), { refresh: ['mail', 'inbox'], onSuccess: (_r, asDraft) => { toast(asDraft ? 'Brouillon enregistré' : 'E-mail envoyé'); router.back(); } });
  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={64} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Section><Row first title={accounts.find((a) => a.id === f.integrationId)?.accountLabel ?? ''} sub="Compte d’envoi" onPress={f.replyToId || accounts.length < 2 ? undefined : () => openMenu('Compte d’envoi', accounts.map((a) => ({ title: a.accountLabel, run: () => set('integrationId')(a.id) })))} /></Section>
        <Field label="À" value={f.to} onChangeText={set('to')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} hint="Séparez les adresses par une virgule." />
        <Field label="Copie" value={f.cc} onChangeText={set('cc')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
        <Field label="Objet" value={f.subject} onChangeText={set('subject')} />
        <Field label="Message" multiline value={f.body} onChangeText={set('body')} style={{ minHeight: 220 }} />
        <View style={{ gap: 10 }}><Button variant="primary" title="Envoyer" busy={send.isPending && !send.variables} disabled={!f.to.trim() || send.isPending} onPress={() => send.mutate(false)} /><Button title="Enregistrer le brouillon" busy={send.isPending && send.variables} disabled={send.isPending} onPress={() => send.mutate(true)} /></View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
