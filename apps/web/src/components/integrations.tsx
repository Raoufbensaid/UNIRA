'use client';
import { ago, categoryName, fmt, type Catalog, type CatalogEntry, type Integration } from '@unira/client';
import { Badge, Button, Dialog, Failure, Input, ListSkeleton, Notice, Panel, Select, Status, useToast } from '@unira/ui';
import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { Page, useUrl } from './page';
import { ProviderIcon } from './provider-icon';

type Job = { id: string; status: string; reason?: string; itemsSynced: number; startedAt: string; finishedAt: string | null; error: string | null };
const problems: Record<string, string> = { state: 'La demande de connexion a expiré. Recommencez.', denied: 'L’autorisation a été refusée chez le fournisseur.', session: 'Votre session a changé pendant la connexion. Recommencez.', limit: 'Votre offre ne permet pas de source supplémentaire.', exchange: 'Le fournisseur a refusé la connexion. Vérifiez les identifiants de l’application OAuth.' };

export function IntegrationsView() {
  const url = useUrl(), toast = useToast(), { can, org } = useSession();
  const mine = useGet<Integration[]>('/integrations', undefined, { refetchInterval: 30_000 }), catalog = useGet<Catalog>('/integrations/catalog');
  const [text, setText] = useState(''), [category, setCategory] = useState(''), [chosen, setChosen] = useState<CatalogEntry | null>(null), [detail, setDetail] = useState<Integration | null>(null);
  const connect = useAct((provider: string) => api<{ url?: string; connected?: string }>('/integrations/connect', { body: { provider } }), { refresh: ['integrations', 'dashboard', 'inbox'], onSuccess: (r) => { if (r.url) location.assign(r.url); else { toast('Source connectée, synchronisation en cours'); setChosen(null); } } });
  const sync = useAct((id: string) => api(`/integrations/${id}/sync`, { body: {} }), { refresh: ['integrations'], done: 'Synchronisation demandée' });
  const connected = url.get('connected'), failed = url.get('error');
  useEffect(() => { if (connected) { toast('Source connectée, synchronisation en cours'); url.set({ connected: null }); } }, [connected]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = catalog.data?.connectors ?? [], match = (c: { name: string; description: string; category: string }) => (!category || c.category === category) && `${c.name} ${c.description}`.toLowerCase().includes(text.toLowerCase());
  const categories = [...new Set([...all, ...(catalog.data?.planned ?? [])].map((c) => c.category))].sort();
  const entry = (id: string) => all.find((c) => c.id === id);
  return (
    <Page title="Intégrations" sub={<span>Vos connexions sont personnelles : les administrateurs n’en voient pas le contenu. <span className="font-mono text-xs">{mine.data?.length ?? 0}/{org.limits.integrations}</span></span>}>
      {failed ? <div className="mb-4"><Notice tone="bad">{problems[failed] ?? 'La connexion a échoué.'}</Notice></div> : null}
      <Panel title="Sources connectées">
        {mine.error ? <Failure error={mine.error} retry={() => void mine.refetch()} /> : !mine.data ? <ListSkeleton rows={2} /> : !mine.data.length ? <p className="p-4 text-sm text-muted">Aucune source pour le moment. Choisissez-en une ci-dessous.</p> : <ul className="divide-y divide-line">{mine.data.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3"><ProviderIcon id={i.provider} /><div className="min-w-0 flex-1 basis-40"><p className="text-sm font-medium">{i.name}</p><p className="truncate text-[13px] text-muted">{i.accountLabel}</p>{i.status !== 'CONNECTED' && i.lastError ? <p className="text-[13px] text-danger">{i.lastError}</p> : null}</div>
            <div className="text-right max-sm:text-left"><Status tone={i.status === 'CONNECTED' ? 'ok' : 'bad'}>{i.status === 'CONNECTED' ? 'Connectée' : i.status === 'NEEDS_REAUTH' ? 'À reconnecter' : 'En erreur'}</Status><p className="font-mono text-[11px] text-faint">{i.lastJob?.status === 'running' ? 'synchronisation' : ago(i.lastSyncAt)}</p></div>
            <div className="flex gap-2">{i.status === 'NEEDS_REAUTH' ? <Button size="sm" variant="primary" busy={connect.isPending} onClick={() => connect.mutate(i.provider)}>Reconnecter</Button> : <Button size="sm" onClick={() => sync.mutate(i.id)}><RefreshCw className="size-3.5" />Synchroniser</Button>}<Button size="sm" variant="ghost" onClick={() => setDetail(i)}>Configurer</Button></div>
          </li>))}</ul>}
      </Panel>
      <div className="mt-8 mb-4 flex flex-wrap items-center gap-3"><h2 className="u-title mr-auto text-lg">Catalogue</h2><Input type="search" aria-label="Filtrer le catalogue" placeholder="Filtrer…" className="w-44" value={text} onChange={(e) => setText(e.target.value)} /><Select aria-label="Catégorie" className="w-48" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Toutes catégories</option>{categories.map((c) => <option key={c} value={c}>{categoryName(c)}</option>)}</Select></div>
      {catalog.error ? <Failure error={catalog.error} /> : !catalog.data ? <ListSkeleton /> : <>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{all.filter(match).map((c) => (
          <li key={c.id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"><div className="flex items-center gap-3"><ProviderIcon id={c.id} className="size-10" /><div className="min-w-0"><h3 className="u-title text-[15px]">{c.name}</h3><p className="text-[13px] text-faint">{categoryName(c.category)}</p></div></div><p className="flex-1 text-sm text-muted">{c.description}</p><div className="flex items-center justify-between gap-2">{c.configured ? <span className="text-[13px] text-muted">{mine.data?.some((i) => i.provider === c.id) ? 'Connectée' : 'Disponible'}</span> : <Status tone="warn">Configuration serveur requise</Status>}<Button size="sm" disabled={c.id === 'demo' && mine.data?.some((i) => i.provider === 'demo')} onClick={() => setChosen(c)}>{c.configured ? 'Connecter' : 'Détails'}</Button></div></li>))}</ul>
        {catalog.data.planned.some(match) ? <><h3 className="u-title mt-8 mb-3 text-base">Pas encore disponibles</h3><ul className="divide-y divide-line rounded-xl border border-line">{catalog.data.planned.filter(match).map((c) => <li key={c.id} className="flex items-center gap-3 px-4 py-3"><ProviderIcon id={c.id} /><div className="min-w-0 flex-1"><p className="text-sm font-medium">{c.name}</p><p className="text-[13px] text-muted">{c.description}</p></div><Badge>Non développé</Badge></li>)}</ul></> : null}
      </>}
      {chosen ? (
        <Dialog open onOpenChange={() => setChosen(null)} title={`Connecter ${chosen.name}`} description={chosen.description}><div className="grid gap-4 text-sm">
          <div><h3 className="font-medium">Ce que UNIRA pourra faire</h3><ul className="mt-2 grid list-disc gap-1 pl-5 text-muted">{chosen.permissions.map((p) => <li key={p}>{p}</li>)}</ul></div>
          {chosen.configured ? null : <Notice tone="warn">L’application OAuth n’est pas renseignée sur ce serveur. Variables attendues : <span className="font-mono text-xs break-all">{chosen.env.join(', ')}</span></Notice>}
          {chosen.id === 'demo' ? <Notice>Données fictives, préfixées « [Démo] ». Elles ne proviennent d’aucun service réel.</Notice> : chosen.configured ? <p className="text-muted">Vous serez redirigé vers {chosen.name} pour donner votre accord. Les jetons sont chiffrés et restent sur le serveur.</p> : null}
          <div className="flex justify-end gap-2"><Button onClick={() => setChosen(null)}>Fermer</Button>{chosen.configured && can('integrations:use') ? <Button variant="primary" busy={connect.isPending} onClick={() => connect.mutate(chosen.id)}>Continuer</Button> : null}</div>
        </div></Dialog>) : null}
      {detail ? <Configure i={detail} permissions={entry(detail.provider)?.permissions ?? []} close={() => setDetail(null)} /> : null}
    </Page>
  );
}

function Configure({ i, permissions, close }: { i: Integration; permissions: string[]; close: () => void }) {
  const { tz } = useSession(), toast = useToast(), { data } = useGet<Job[]>(`/integrations/${i.id}/jobs`), [sure, setSure] = useState(false);
  const remove = useAct(() => api<{ note: string }>(`/integrations/${i.id}`, { method: 'DELETE' }), { refresh: ['integrations', 'inbox', 'mail', 'chat', 'calendar', 'documents', 'dashboard'], onSuccess: (r) => { toast(`Source déconnectée. ${r.note}`); close(); } });
  return (
    <Dialog wide open onOpenChange={(v) => !v && close()} title={i.name} description={i.accountLabel}><div className="grid gap-6 text-sm">
      <div><h3 className="font-medium">Autorisations</h3><ul className="mt-2 grid list-disc gap-1 pl-5 text-muted">{permissions.map((p) => <li key={p}>{p}</li>)}</ul>{i.scopes.length ? <p className="mt-2 font-mono text-[11px] break-all text-faint">{i.scopes.join(' ')}</p> : null}</div>
      <div><h3 className="font-medium">Synchronisations récentes</h3>{!data ? <ListSkeleton rows={2} /> : !data.length ? <p className="mt-2 text-muted">Aucune pour le moment.</p> : <ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">{data.map((j) => <li key={j.id} className="flex flex-wrap items-center justify-between gap-x-4 px-3 py-2"><time className="font-mono text-xs text-muted">{fmt(j.startedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, tz)}</time><span className="text-[13px] text-muted">{j.itemsSynced} élément{j.itemsSynced > 1 ? 's' : ''}</span><Status tone={j.status === 'done' ? 'ok' : j.status === 'failed' ? 'bad' : 'idle'}>{j.status === 'done' ? 'Réussie' : j.status === 'failed' ? 'Échouée' : 'En cours'}</Status>{j.error ? <span className="basis-full text-[13px] text-danger">{j.error}</span> : null}</li>)}</ul>}</div>
      <div className="border-t border-line pt-4">{sure ? <div className="grid gap-3"><Notice tone="warn">Tout le contenu synchronisé depuis ce compte sera effacé d’UNIRA. Rien n’est supprimé chez le fournisseur.</Notice><div className="flex gap-2"><Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>Déconnecter et effacer</Button><Button onClick={() => setSure(false)}>Garder</Button></div></div> : <Button variant="danger" onClick={() => setSure(true)}>Déconnecter</Button>}</div>
    </div></Dialog>
  );
}
