import type { AiMessage } from '@unira/client';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Cited, useAiBlock } from '@/components/ai';
import { icons } from '@/components/header-action';
import { openMenu } from '@/components/menu';
import { Button, Empty, Icon, Row, Section, Skeleton, Text, useTheme } from '@/components/ui';
import { api, useAct, useGet } from '@/lib/api';

const ideas = ['Qu’est-ce qui demande une réponse de ma part ?', 'Quelles décisions ont été prises cette semaine ?', 'Que dois-je savoir avant ma prochaine réunion ?'];
export default function Assistant() {
  const t = useTheme(), header = useHeaderHeight(), ai = useAiBlock(), list = useRef<React.ComponentRef<typeof ScrollView>>(null), [id, setId] = useState<string | null>(null), [text, setText] = useState('');
  const past = useGet<{ id: string; title: string }[]>('/ai/conversations'), current = useGet<{ messages: AiMessage[] }>(`/ai/conversations/${id}`, undefined, !!id), messages = id ? current.data?.messages ?? [] : [];
  const ask = useAct((question: string) => api<{ conversationId: string }>('/ai/ask', { body: { question, conversationId: id ?? undefined } }), { refresh: ['ai'], onSuccess: (r) => { setId(r.conversationId); setText(''); } });
  const remove = useAct((c: string) => api(`/ai/conversations/${c}`, { method: 'DELETE' }), { refresh: ['ai'], done: 'Conversation supprimée' });
  const send = (q: string) => { if (q.trim() && ai.ready && !ask.isPending) ask.mutate(q.trim()); };
  const bubble = (s: string) => <View style={{ alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: t.hover, borderRadius: 16, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 10 }}><Text selectable>{s}</Text></View>;
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={header} style={{ flex: 1 }}>
      <ScrollView ref={list} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (id) list.current?.scrollToEnd({ animated: true }); }} contentContainerStyle={{ padding: 16, gap: 22 }}>
        {ai.block}
        {ai.ready && !id && !ask.isPending ? <><Empty title="Posez une question sur votre travail">L’assistant lit vos contenus et cite ses sources. Il n’agit jamais à votre place.</Empty><Section>{ideas.map((q, i) => <Row key={q} first={!i} title={q} lines={2} onPress={() => send(q)} />)}</Section></> : null}
        {!id && past.data?.length ? <Section title="Conversations">{past.data.map((c, i) => <Row key={c.id} first={!i} title={c.title} onPress={() => setId(c.id)} onLongPress={() => openMenu(c.title, [{ title: 'Supprimer', danger: true, run: () => remove.mutate(c.id) }])} />)}</Section> : null}
        {id ? <Button title="Nouvelle conversation" onPress={() => setId(null)} /> : null}
        {id && current.isPending ? <Skeleton rows={2} /> : null}
        {messages.map((m) => (m.role === 'user' ? <View key={m.id}>{bubble(m.content)}</View> : <Cited key={m.id} text={m.content} sources={m.sources} />))}
        {ask.isPending ? <>{bubble(ask.variables)}<Text kind="row" tone="muted" accessibilityLiveRegion="polite">Lecture de vos sources</Text></> : null}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.canvas }}>
        <TextInput accessibilityLabel="Votre question" multiline maxLength={4000} placeholder="Votre question" placeholderTextColor={t.faint} editable={ai.ready} value={text} onChangeText={setText} style={{ flex: 1, minHeight: 46, maxHeight: 140, borderRadius: 14, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, color: t.text, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: 'Inter_400Regular' }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Envoyer la question" disabled={!ai.ready || !text.trim() || ask.isPending} onPress={() => send(text)} style={{ width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: t.inverse, opacity: ai.ready && text.trim() && !ask.isPending ? 1 : 0.4 }}><Icon name={icons.send} tone="inverseText" /></Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
