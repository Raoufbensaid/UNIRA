import { ago, type Notice } from '@unira/client';
import { Stack, router } from 'expo-router';
import { FlatList } from 'react-native';
import { HeaderAction } from '@/components/header-action';
import { Empty, Failure, Row, Skeleton, refresher } from '@/components/ui';
import { api, useAct, useGet } from '@/lib/api';
import { nativePath } from '@/lib/links';

export default function Notifications() {
  const q = useGet<{ items: Notice[]; unread: number }>('/notifications'), read = useAct((id?: string) => api('/notifications/read', { body: id ? { id } : {} }), { refresh: ['notifications'] });
  return <>
    <Stack.Screen options={{ headerRight: q.data?.unread ? () => <HeaderAction label="Tout marquer lu" icon={{ ios: 'checkmark', android: 'done_all', web: 'done_all' }} onPress={() => read.mutate(undefined)} /> : undefined }} />
    <FlatList contentInsetAdjustmentBehavior="automatic" data={q.data?.items ?? []} keyExtractor={(n) => n.id} refreshControl={refresher(q)} ListEmptyComponent={q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : <Empty title="Rien à signaler">Mentions, rappels et automatisations apparaîtront ici.</Empty>}
      renderItem={({ item: n }) => <Row bold={!n.readAt} lines={3} title={n.title} sub={n.body || null} right={ago(n.createdAt)} onPress={() => { if (!n.readAt) read.mutate(n.id); if (n.link) router.push(nativePath(n.link)); }} />} />
  </>;
}
