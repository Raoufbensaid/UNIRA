import { ago, type Catalog, type Integration } from '@unira/client';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef } from 'react';
import { Alert, ScrollView } from 'react-native';
import { openMenu } from '@/components/menu';
import { Failure, Provider, Row, Section, Skeleton, Text, refresher } from '@/components/ui';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { toast } from '@/lib/feedback';

const refresh = ['integrations', 'dashboard', 'inbox'];
export default function Integrations() {
  const back = useLocalSearchParams<{ state?: string; code?: string; error?: string }>(), { can } = useSession(), used = useRef(''), mine = useGet<Integration[]>('/integrations'), catalog = useGet<Catalog>('/integrations/catalog');
  const finish = useAct((v: { state: string; code: string }) => api('/integrations/complete', { body: v }), { refresh, done: 'Source connectée' });
  const take = (p: { state?: string | null; code?: string | null; error?: string | null }) => {
    if (p.error) toast('L’autorisation a été refusée.', true);
    // Le retour peut arriver par la session web et par le lien profond : une seule prise en compte.
    else if (p.state && p.code && used.current !== p.state) { used.current = p.state; finish.mutate({ state: p.state, code: p.code }); }
  };
  useEffect(() => { take(back); }, [back.state, back.code, back.error]); // eslint-disable-line react-hooks/exhaustive-deps
  const connect = useAct((provider: string) => api<{ url?: string }>('/integrations/connect', { body: { provider } }), { refresh, onSuccess: async (r) => {
    if (!r.url) { toast('Source connectée'); return; }
    const out = await WebBrowser.openAuthSessionAsync(r.url, 'unira://integrations');
    if (out.type === 'success') { const q = new URL(out.url).searchParams; take({ state: q.get('state'), code: q.get('code'), error: q.get('error') }); }
  } });
  const sync = useAct((id: string) => api(`/integrations/${id}/sync`, { body: {} }), { refresh, done: 'Synchronisation demandée' }), remove = useAct((id: string) => api(`/integrations/${id}`, { method: 'DELETE' }), { refresh: [...refresh, 'mail', 'chat', 'calendar'], done: 'Source déconnectée' });
  const menu = (i: Integration) => openMenu(`${i.name}, ${i.accountLabel}`, [i.status === 'NEEDS_REAUTH' ? { title: 'Reconnecter', run: () => connect.mutate(i.provider) } : { title: 'Synchroniser', run: () => sync.mutate(i.id) }, { title: 'Déconnecter', danger: true, run: () => Alert.alert('Déconnecter la source', 'Le contenu synchronisé sera effacé d’UNIRA. Rien n’est supprimé chez le fournisseur.', [{ text: 'Garder', style: 'cancel' }, { text: 'Déconnecter', style: 'destructive', onPress: () => remove.mutate(i.id) }]) }]);
  if (mine.error && !mine.data) return <Failure error={mine.error} retry={() => void mine.refetch()} />;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" refreshControl={refresher(mine)} contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}>
      <Section title="Connectées">{!mine.data ? <Skeleton rows={2} /> : mine.data.length ? mine.data.map((i, n) => <Row key={i.id} first={!n} title={i.name} sub={i.lastError ?? i.accountLabel} left={<Provider id={i.provider} />} right={i.status === 'CONNECTED' ? ago(i.lastSyncAt) : <Text kind="small" tone="danger">À vérifier</Text>} onPress={() => menu(i)} />) : <Row first title="Aucune source connectée" />}</Section>
      <Section title="Catalogue">{!catalog.data ? <Skeleton /> : catalog.data.connectors.map((c, n) => <Row key={c.id} first={!n} title={c.name} sub={c.configured ? c.description : 'Non configuré sur ce serveur'} lines={2} left={<Provider id={c.id} />} onPress={c.configured && can('integrations:use') ? () => Alert.alert(`Connecter ${c.name}`, c.permissions.join('\n'), [{ text: 'Annuler', style: 'cancel' }, { text: 'Continuer', onPress: () => connect.mutate(c.id) }]) : undefined} />)}</Section>
    </ScrollView>
  );
}
