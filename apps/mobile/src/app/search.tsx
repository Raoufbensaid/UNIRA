import { providerName, shortDate, type Hit } from '@unira/client';
import { useDeferredValue, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Empty, Failure, Field, Provider, Row, Skeleton } from '@/components/ui';
import { useGet, useSession } from '@/lib/api';
import { openHit } from '@/lib/links';

export default function Search() {
  const { tz } = useSession(), [text, setText] = useState(''), term = useDeferredValue(text.trim()), q = useGet<{ hits: Hit[] }>('/search', { q: term, limit: 60 }, term.length > 1);
  return <FlatList contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" data={term.length > 1 ? q.data?.hits ?? [] : []} keyExtractor={(h) => h.id}
    ListHeaderComponent={<View style={{ padding: 16 }}><Field label="Rechercher partout" autoFocus value={text} onChangeText={setText} returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" /></View>}
    ListEmptyComponent={term.length < 2 ? <Empty title="Que cherchez-vous ?">E-mails, messages, réunions, documents et tickets de vos sources.</Empty> : q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : <Empty title="Aucun résultat">Essayez un autre mot.</Empty>}
    renderItem={({ item: h }) => <Row title={h.title || '(sans titre)'} sub={`${providerName(h.provider)}${h.author ? `, ${h.author}` : ''}`} left={<Provider id={h.provider} />} right={shortDate(h.occurredAt, tz)} onPress={() => openHit(h)} />} />;
}
