import { providerName, type AiSource, type AiStatus } from '@unira/client';
import { View } from 'react-native';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { openHit } from '@/lib/links';
import { Button, Note, Pressed, Section, Text } from './ui';

export function Cited({ text, sources }: { text: string; sources: AiSource[] }) {
  return (
    <View style={{ gap: 12 }}>
      <Text selectable>{text.split(/(\[\d+\])/g).map((p, i) => (/^\[\d+\]$/.test(p) ? <Text key={i} kind="mono" tone="accentText">{` ${p.slice(1, -1)} `}</Text> : p))}</Text>
      {sources.length ? sources.map((s) => <Pressed key={s.n} label={`Source ${s.n} : ${s.title}`} onPress={() => openHit(s)}><Text kind="mono" tone="accentText">{s.n}</Text><Text kind="small" numberOfLines={1} style={{ flex: 1 }}>{s.title || '(sans titre)'}</Text><Text kind="small" tone="faint">{providerName(s.provider)}</Text></Pressed>) : <Text kind="small" tone="muted">Aucune source citée : à vérifier avant usage.</Text>}
    </View>
  );
}
/** Dit pourquoi l'assistant est indisponible. Null quand il est prêt. */
export function useAiBlock() {
  const { can } = useSession(), { data } = useGet<AiStatus>('/ai/status');
  const consent = useAct(() => api('/auth/me', { method: 'PATCH', body: { aiConsent: true } }), { refresh: ['ai', 'me'], done: 'Assistant activé' });
  if (!data) return { ready: false, block: null, status: data };
  const why = !can('ai:use') ? 'Votre rôle ne donne pas accès à l’assistant.' : !data.configured ? 'L’assistant n’est pas configuré sur ce serveur.' : !data.orgEnabled ? 'Un administrateur a désactivé l’IA pour cette organisation.' : null;
  if (why) return { ready: false, block: <Note>{why}</Note>, status: data };
  if (!data.consent) return { ready: false, status: data, block: <View style={{ gap: 12 }}><Note>{`Pour répondre, des extraits de vos contenus sont envoyés au fournisseur d’IA (${data.model}). Vous pouvez retirer cet accord dans votre profil.`}</Note><Button variant="primary" title="Activer l’assistant" busy={consent.isPending} onPress={() => consent.mutate()} /></View> };
  return { ready: true, block: null, status: data };
}
export function AiSummary({ body, title }: { body: { type: 'email' | 'channel' | 'event' | 'day'; id?: string; integrationId?: string }; title: string }) {
  const ai = useAiBlock(), run = useAct(() => api<{ text: string; sources: AiSource[] }>('/ai/summarize', { body }), { refresh: ['ai'] });
  // Sur un écran de contenu, un assistant indisponible ne prend pas de place.
  if (!ai.ready) return body.type === 'day' ? ai.block : null;
  return run.data ? <Section title="Résumé"><View style={{ padding: 14 }}><Cited {...run.data} /></View></Section> : <Button title={title} busy={run.isPending} onPress={() => run.mutate()} />;
}
