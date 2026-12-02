import { shortDate, type Channel } from '@unira/client';
import { router } from 'expo-router';
import { FlatList } from 'react-native';
import { Badge, Empty, Failure, Provider, Row, Skeleton, refresher } from '@/components/ui';
import { useGet, useSession } from '@/lib/api';

export default function Chat() {
  const { tz } = useSession(), q = useGet<Channel[]>('/chat/channels');
  return <FlatList contentInsetAdjustmentBehavior="automatic" data={q.data ?? []} keyExtractor={(c) => c.integrationId + c.channelId} refreshControl={refresher(q)}
    ListEmptyComponent={q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : <Empty title="Aucune conversation">Connectez Slack pour retrouver vos canaux et messages directs.</Empty>}
    renderItem={({ item: c }) => <Row bold={c.mentions > 0} title={`${c.channelKind === 'channel' ? '#' : ''}${c.channelName}`} sub={`${c.author} : ${c.text}`} left={<Provider id={c.provider} />} right={c.mentions ? <Badge accent>{String(c.mentions)}</Badge> : shortDate(c.sentAt, tz)} onPress={() => router.push(`/chat/${encodeURIComponent(c.channelId)}?source=${c.integrationId}`)} />} />;
}
