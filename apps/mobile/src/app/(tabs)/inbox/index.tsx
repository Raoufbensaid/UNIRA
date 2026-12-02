import { shortDate, type InboxItem } from '@unira/client';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { icons } from '@/components/header-action';
import { openMenu } from '@/components/menu';
import { Empty, Failure, Icon, Provider, Row, Segments, Skeleton, Text, refresher, useTheme } from '@/components/ui';
import { api, useAct, useList, useSession } from '@/lib/api';

type View_ = 'all' | 'unread' | 'important' | 'starred' | 'archived';
export default function Inbox() {
  const t = useTheme(), { tz, can } = useSession(), [view, setView] = useState<View_>('all'), q = useList<InboxItem>('/inbox', { view }), writable = can('content:write');
  const set = useAct((v: { id: string; set: Partial<InboxItem>; done?: string }) => api('/inbox', { method: 'PATCH', body: { ids: [v.id], set: v.set } }), { refresh: ['inbox', 'mail', 'dashboard'] });
  const out = view === 'archived', archive = (e: InboxItem) => set.mutate({ id: e.id, set: { archived: !out } });
  const menu = (e: InboxItem) => openMenu(e.title, [
    { title: e.read ? 'Marquer non lu' : 'Marquer lu', run: () => set.mutate({ id: e.id, set: { read: !e.read } }) },
    { title: e.important ? 'Retirer la marque important' : 'Marquer important', run: () => set.mutate({ id: e.id, set: { important: !e.important } }) },
    { title: e.starred ? 'Retirer des favoris' : 'Ajouter aux favoris', run: () => set.mutate({ id: e.id, set: { starred: !e.starred } }) },
    { title: out ? 'Remettre dans la boîte' : 'Archiver', run: () => archive(e) },
  ]);
  return (
    <FlatList contentInsetAdjustmentBehavior="automatic" data={q.data?.pages.flatMap((p) => p.items) ?? []} keyExtractor={(e) => e.id} refreshControl={refresher(q)} onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
      ListHeaderComponent={<View style={{ padding: 10 }}><Segments<View_> value={view} onChange={setView} items={[{ id: 'all', label: 'Tout' }, { id: 'unread', label: 'Non lus' }, { id: 'important', label: 'Importants' }, { id: 'starred', label: 'Favoris' }, { id: 'archived', label: 'Archives' }]} /></View>}
      ListEmptyComponent={q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : <Empty title="Rien ici">Les nouveaux éléments apparaissent dès qu’une source se synchronise.</Empty>}
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ padding: 20 }} /> : undefined}
      renderItem={({ item: e }) => (
        <Swipeable enabled={writable} friction={1.6} rightThreshold={72} overshootRight={false} onSwipeableOpen={(side) => { if (side === 'left' || side === 'right') archive(e); }}
          renderRightActions={() => <View style={{ width: 112, backgroundColor: t.inverse, alignItems: 'center', justifyContent: 'center', gap: 2 }}><Icon name={icons.archive} tone="inverseText" /><Text kind="small" tone="inverseText">{out ? 'Remettre' : 'Archiver'}</Text></View>}>
          <Row bold={!e.read} title={e.title || '(sans titre)'} sub={`${e.actor}${e.snippet ? `, ${e.snippet}` : ''}`} left={<Provider id={e.provider} />}
            accessibilityActions={writable ? [{ name: 'archive', label: out ? 'Remettre dans la boîte' : 'Archiver' }] : []} onAccessibilityAction={() => archive(e)}
            right={<View style={{ alignItems: 'flex-end', gap: 4 }}><Text kind="mono" tone="faint">{shortDate(e.occurredAt, tz)}</Text>{e.important ? <Icon name={icons.flag} size={13} tone="accentText" /> : null}</View>}
            onPress={() => { if (!e.read && writable) set.mutate({ id: e.id, set: { read: true } }); router.push(`/item/${e.id}`); }} onLongPress={writable ? () => menu(e) : undefined} />
        </Swipeable>)} />
  );
}
