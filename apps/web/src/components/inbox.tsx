'use client';
import { fmt, kindName, providerName, refLink, safeUrl, shortDate, type CalEvent, type ChatMessage, type Doc, type EventKind, type InboxItem, type Integration, type MailFull } from '@unira/client';
import { Badge, Button, Checkbox, Empty, Failure, IconButton, Input, ListSkeleton, Notice, Select, Tabs, cx, useToast } from '@unira/ui';
import { Archive, ArchiveRestore, ArrowLeft, ExternalLink, Flag, ListPlus, MailOpen, Mail as MailIcon, Star } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useEffect, useState } from 'react';
import { api, useAct, useGet, useList, useSession } from '@/lib/api';
import { useSubject } from './aside';
import { More, Page, Split, useUrl } from './page';
import { ProviderIcon } from './provider-icon';

type Set = Partial<Pick<InboxItem, 'read' | 'important' | 'starred' | 'archived'>>;
type View = 'all' | 'unread' | 'important' | 'starred' | 'archived';
const said: Record<string, string> = { archived: 'Archivé', 'archived-no': 'Remis dans la boîte', important: 'Marqué important', 'important-no': 'Marque retirée', starred: 'Ajouté aux favoris', 'starred-no': 'Retiré des favoris', read: 'Marqué lu', 'read-no': 'Marqué non lu' };

export function InboxView() {
  const url = useUrl(), toast = useToast(), { tz, can } = useSession();
  const [text, setText] = useState(url.get('q') ?? ''), q = useDeferredValue(text.trim()), [picked, setPicked] = useState<string[]>([]);
  const view = (url.get('view') ?? 'all') as View, open = url.get('event');
  const list = useList<InboxItem>('/inbox', { view, kind: url.get('kind'), provider: url.get('provider'), q });
  const sources = useGet<Integration[]>('/integrations').data ?? [];
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [], counts = list.data?.pages[0]?.counts, writable = can('content:write');
  const update = useAct((v: { ids: string[]; set: Set; quiet?: boolean }) => api('/inbox', { method: 'PATCH', body: { ids: v.ids, set: v.set } }), {
    refresh: ['inbox', 'mail', 'dashboard'],
    onSuccess: (_r, v) => {
      setPicked([]);
      const [k, on] = Object.entries(v.set)[0]!;
      if (!v.quiet) toast(said[on ? k : `${k}-no`]!, { undo: () => update.mutate({ ids: v.ids, set: { [k]: !on }, quiet: true }) });
    },
  });
  const filter = (patch: Record<string, string | null>) => { setPicked([]); url.set({ ...patch, event: null }); };
  const show = (r: InboxItem) => { url.set({ event: r.id }, !open); if (!r.read && writable) update.mutate({ ids: [r.id], set: { read: true }, quiet: true }); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return;
      const i = rows.findIndex((r) => r.id === open), next = e.key === 'j' ? rows[i + 1] : e.key === 'k' ? rows[Math.max(0, i - 1)] : undefined;
      if (next) show(next);
      else if (e.key === 'e' && open && writable) update.mutate({ ids: [open], set: { archived: view !== 'archived' } });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  const bulk = (set: Set) => update.mutate({ ids: picked, set });
  return (
    <Page flush title="Boîte unifiée" sub={<span className="max-lg:hidden">Raccourcis : J et K pour parcourir, E pour archiver.</span>} toolbar={
      <div className="flex flex-wrap items-center gap-2">
        <Tabs<View> label="Vue" value={view} onChange={(v) => filter({ view: v === 'all' ? null : v })} items={[{ id: 'all', label: 'Tout' }, { id: 'unread', label: 'Non lus', count: counts?.unread }, { id: 'important', label: 'Importants', count: counts?.important }, { id: 'starred', label: 'Favoris' }, { id: 'archived', label: 'Archives' }]} />
        <div className="flex w-full gap-2 lg:ml-auto lg:w-auto">
          <Input type="search" aria-label="Filtrer la boîte" placeholder="Filtrer…" value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 lg:w-44" />
          <Select aria-label="Type" value={url.get('kind') ?? ''} onChange={(e) => filter({ kind: e.target.value })} className="lg:w-40"><option value="">Tous types</option>{(Object.keys(kindName) as EventKind[]).map((k) => <option key={k} value={k}>{kindName[k]}</option>)}</Select>
          <Select aria-label="Source" value={url.get('provider') ?? ''} onChange={(e) => filter({ provider: e.target.value })} className="lg:w-40"><option value="">Toutes sources</option>{[...new Set(sources.map((s) => s.provider))].map((p) => <option key={p} value={p}>{providerName(p)}</option>)}</Select>
        </div>
      </div>}>
      <Split label="Éléments" showDetail={!!open} detail={open ? <Detail key={open} id={open} back={() => url.set({ event: null })} act={(set) => update.mutate({ ids: [open], set })} writable={writable} /> : <Empty title="Aucun élément ouvert">Choisissez un élément pour en lire le contenu sans quitter UNIRA.</Empty>} list={<>
        {writable && rows.length ? (
          <div className="sticky top-0 z-10 flex h-11 items-center gap-1 border-b border-line bg-canvas pr-2 pl-4">
            <Checkbox label="Tout sélectionner" checked={picked.length === rows.length} onChange={(v) => setPicked(v ? rows.slice(0, 200).map((r) => r.id) : [])} />
            <span className="ml-3 flex-1 text-[13px] text-muted">{picked.length ? `${picked.length} sélectionné${picked.length > 1 ? 's' : ''}` : 'Sélectionner'}</span>
            {picked.length ? <><IconButton label="Marquer lu" onClick={() => bulk({ read: true })}><MailOpen /></IconButton><IconButton label="Marquer non lu" onClick={() => bulk({ read: false })}><MailIcon /></IconButton><IconButton label="Marquer important" onClick={() => bulk({ important: true })}><Flag /></IconButton><IconButton label={view === 'archived' ? 'Remettre dans la boîte' : 'Archiver'} onClick={() => bulk({ archived: view !== 'archived' })}>{view === 'archived' ? <ArchiveRestore /> : <Archive />}</IconButton></> : null}
          </div>) : null}
        {list.error ? <Failure error={list.error} retry={() => void list.refetch()} /> : list.isPending ? <ListSkeleton /> : !rows.length ? (
          q || url.get('kind') || url.get('provider') ? <Empty title="Aucun élément ne correspond" action={<Button onClick={() => { setText(''); filter({ kind: null, provider: null }); }}>Effacer les filtres</Button>}>Essayez un autre mot, un autre type ou une autre source.</Empty>
            : !sources.length ? <Empty title="Aucune source connectée" action={<Link className="text-sm font-medium underline underline-offset-4" href="/integrations">Connecter une source</Link>}>E-mails, mentions et tickets arriveront ici.</Empty>
            : <Empty title="Rien ici">Les nouveaux éléments apparaissent dès qu’une source se synchronise.</Empty>
        ) : <ul className="divide-y divide-line">{rows.map((r) => (
          <li key={r.id} className={cx('relative flex items-start gap-3 pl-4 [contain-intrinsic-size:auto_76px] [content-visibility:auto]', open === r.id ? 'bg-hover' : 'hover:bg-hover/60')}>
            {writable ? <Checkbox className="mt-5" label={`Sélectionner : ${r.title}`} checked={picked.includes(r.id)} onChange={(v) => setPicked((p) => (v ? [...p, r.id] : p.filter((x) => x !== r.id)))} /> : null}
            <button type="button" aria-current={open === r.id || undefined} onClick={() => show(r)} className="flex min-w-0 flex-1 items-start gap-3 py-3 pr-4 text-left">
              <ProviderIcon id={r.provider} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2"><span className={cx('min-w-0 flex-1 truncate text-sm', !r.read && 'font-semibold')}>{r.read ? null : <span className="sr-only">Non lu. </span>}{r.title || '(sans titre)'}</span><time dateTime={r.occurredAt} className="font-mono text-[11px] text-faint">{shortDate(r.occurredAt, tz)}</time></span>
                <span className="flex items-center gap-2 text-[13px] text-muted"><span className="min-w-0 flex-1 truncate">{r.actor}{r.snippet ? `, ${r.snippet}` : ''}</span>{r.starred ? <Star aria-label="Favori" className="size-3.5 fill-current" /> : null}{r.important ? <Flag aria-label="Important" className="size-3.5 text-accent-text" /> : null}</span>
              </span>
            </button>
          </li>))}</ul>}
        <More query={list} />
      </>} />
    </Page>
  );
}

function Detail({ id, back, act, writable }: { id: string; back: () => void; act: (s: Set) => void; writable: boolean }) {
  const { tz, can } = useSession();
  const { data, error, refetch } = useGet<{ event: InboxItem; detail: (Partial<MailFull> & Partial<ChatMessage> & Partial<CalEvent> & Partial<Doc>) | null; alsoIn: { id: string; provider: string; url: string | null }[] }>(`/inbox/${id}`);
  const task = useAct(() => api('/tasks', { body: { title: (e?.title || 'À traiter').slice(0, 300), sourceUrl: safeUrl(e?.url)?.slice(0, 2000) ?? null, sourceLabel: e?.title.slice(0, 200) } }), { refresh: ['tasks', 'dashboard'], done: 'Tâche ajoutée' });
  const e = data?.event, d = data?.detail;
  useSubject(!e?.refId ? null : e.refType === 'email' ? { type: 'email', id: e.refId, label: 'Cet échange' } : e.refType === 'calendar' ? { type: 'event', id: e.refId, label: 'Cette réunion' } : e.refType === 'message' && d?.channelId ? { type: 'channel', id: d.channelId, integrationId: d.integrationId, label: 'Cette conversation' } : null);
  if (error) return <Failure error={error} retry={() => void refetch()} />;
  if (!e) return <ListSkeleton rows={3} />;
  const inner = e.refId && e.refType ? (e.refType === 'message' && d?.channelId ? `/chat?source=${d.integrationId}&channel=${encodeURIComponent(d.channelId)}` : refLink(e.refType, e.refId)) : null;
  const body = d?.bodyText ?? d?.text ?? d?.description ?? d?.excerpt ?? e.snippet, link = safeUrl(e.url);
  return (
    <article>
      <div className="sticky top-0 z-10 flex h-12 items-center gap-1 border-b border-line bg-surface px-2">
        <IconButton label="Retour à la liste" className="md:hidden" onClick={back}><ArrowLeft /></IconButton>
        {writable ? <>
          <IconButton label={e.archived ? 'Remettre dans la boîte' : 'Archiver'} onClick={() => act({ archived: !e.archived })}>{e.archived ? <ArchiveRestore /> : <Archive />}</IconButton>
          <IconButton label={e.read ? 'Marquer non lu' : 'Marquer lu'} onClick={() => act({ read: !e.read })}>{e.read ? <MailIcon /> : <MailOpen />}</IconButton>
          <IconButton label={e.important ? 'Retirer la marque important' : 'Marquer important'} active={e.important} onClick={() => act({ important: !e.important })}><Flag /></IconButton>
          <IconButton label={e.starred ? 'Retirer des favoris' : 'Ajouter aux favoris'} active={e.starred} onClick={() => act({ starred: !e.starred })}><Star /></IconButton></> : null}
        {can('tasks:write') ? <IconButton label="Créer une tâche" disabled={task.isPending} onClick={() => task.mutate()}><ListPlus /></IconButton> : null}
      </div>
      <div className="max-w-3xl p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted"><ProviderIcon id={e.provider} className="size-7" />{providerName(e.provider)}<Badge>{kindName[e.kind]}</Badge>{data.alsoIn.map((a) => <Badge key={a.id}>Aussi dans {providerName(a.provider)}</Badge>)}</div>
        <h2 className="u-title mt-4 text-xl break-words">{e.title || '(sans titre)'}</h2>
        <p className="mt-1 text-sm text-muted">{e.actor}<time dateTime={e.occurredAt} className="ml-3 font-mono text-xs">{fmt(e.occurredAt, { dateStyle: 'medium', timeStyle: 'short' }, tz)}</time></p>
        <div className="mt-6 text-[15px] leading-relaxed whitespace-pre-wrap break-words">{body || <Notice>Cette source ne fournit pas de texte pour cet élément.</Notice>}</div>
        <div className="mt-7 flex flex-wrap gap-4 text-sm">
          {inner ? <Link href={inner} className="font-medium underline decoration-line-strong underline-offset-4 hover:decoration-text">{e.refType === 'email' ? 'Ouvrir et répondre' : e.refType === 'message' ? 'Ouvrir la conversation' : 'Ouvrir dans le calendrier'}</Link> : null}
          {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-muted underline decoration-line-strong underline-offset-4 hover:text-text">Ouvrir dans {providerName(e.provider)}<ExternalLink className="size-3.5" /></a> : null}
        </div>
      </div>
    </article>
  );
}
