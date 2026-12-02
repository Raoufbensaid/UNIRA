import { ago, type SessionRow } from '@unira/client';
import { FlatList } from 'react-native';
import { openMenu } from '@/components/menu';
import { Badge, Failure, Row, Skeleton, refresher } from '@/components/ui';
import { api, useAct, useGet, useSession } from '@/lib/api';

export default function Sessions() {
  const { me } = useSession(), q = useGet<SessionRow[]>('/auth/sessions'), revoke = useAct((id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }), { refresh: ['auth'], done: 'Appareil déconnecté' });
  return <FlatList contentInsetAdjustmentBehavior="automatic" data={q.data ?? []} keyExtractor={(s) => s.id} refreshControl={refresher(q)} ListEmptyComponent={q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : <Skeleton rows={2} />}
    renderItem={({ item: s }) => { const name = s.client === 'mobile' ? 'Application mobile' : 'Navigateur'; return <Row title={name} sub={`${s.ip ?? 'adresse inconnue'}, ${ago(s.lastSeenAt)}`} right={s.id === me.sessionId ? <Badge>Cet appareil</Badge> : 'Gérer'} onPress={s.id === me.sessionId ? undefined : () => openMenu(name, [{ title: 'Déconnecter cet appareil', danger: true, run: () => revoke.mutate(s.id) }])} />; }} />;
}
