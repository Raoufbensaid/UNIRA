import { shortDate, type Task } from '@unira/client';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { openMenu } from '@/components/menu';
import { Badge, Button, Empty, Failure, Field, Row, Skeleton, refresher, useTheme } from '@/components/ui';
import { api, useAct, useGet, useSession } from '@/lib/api';

export default function Tasks() {
  const t = useTheme(), { tz, can } = useSession(), q = useGet<Task[]>('/tasks', { scope: 'mine', done: false }), [title, setTitle] = useState(''), refresh = ['tasks', 'dashboard'], write = can('tasks:write');
  const add = useAct(() => api('/tasks', { body: { title: title.trim() } }), { refresh, done: 'Tâche ajoutée', onSuccess: () => setTitle('') });
  const done = useAct((id: string) => api(`/tasks/${id}`, { method: 'PATCH', body: { done: true } }), { refresh, done: 'Tâche terminée' }), remove = useAct((id: string) => api(`/tasks/${id}`, { method: 'DELETE' }), { refresh, done: 'Tâche supprimée' });
  return <FlatList contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" data={q.data ?? []} keyExtractor={(x) => x.id} refreshControl={refresher(q)}
    ListHeaderComponent={write ? <View style={{ padding: 16, gap: 10 }}><Field label="Nouvelle tâche" value={title} onChangeText={setTitle} maxLength={300} /><Button title="Ajouter la tâche" disabled={!title.trim()} busy={add.isPending} onPress={() => add.mutate()} /></View> : undefined}
    ListEmptyComponent={q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : <Empty title="Aucune tâche en attente" />}
    renderItem={({ item: x }) => <Row lines={2} title={x.title} sub={x.dueAt ? `Échéance ${shortDate(x.dueAt, tz)}` : x.sourceLabel} accessibilityHint={write ? 'Appuyer pour terminer' : undefined} left={<View style={{ width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: t.lineStrong }} />} right={x.priority === 1 ? <Badge accent>Haute</Badge> : null} onPress={write ? () => done.mutate(x.id) : undefined} onLongPress={write ? () => openMenu(x.title, [{ title: 'Terminer', run: () => done.mutate(x.id) }, { title: 'Supprimer', danger: true, run: () => remove.mutate(x.id) }]) : undefined} />} />;
}
