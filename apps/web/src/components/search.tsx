'use client';
import { addDays, highlights, providerName, refLink, safeUrl, shortDate, startOfDay, type Hit, type Integration } from '@unira/client';
import { Button, Empty, Failure, Field, Input, ListSkeleton, Panel, Select } from '@unira/ui';
import { ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useGet, useSession } from '@/lib/api';
import { Page, useUrl } from './page';
import { ProviderIcon } from './provider-icon';

export function SearchView() {
  const url = useUrl(), { tz } = useSession(), q = url.get('q') ?? '', [text, setText] = useState(q), [seen, setSeen] = useState(q);
  // La palette peut changer la requête alors que la page est ouverte.
  if (seen !== q) { setSeen(q); setText(q); }
  const sources = useGet<Integration[]>('/integrations').data ?? [];
  const from = url.get('from'), to = url.get('to');
  const { data, error, isFetching, refetch } = useGet<{ semantic: boolean; hits: Hit[] }>('/search', { q, provider: url.get('provider'), author: url.get('author'), from: from ? startOfDay(from, tz).toISOString() : null, to: to ? new Date(startOfDay(addDays(to, 1), tz).getTime() - 1).toISOString() : null, limit: 60 }, { enabled: !!q });
  const groups = [...new Set(data?.hits.map((h) => h.provider))].map((p) => [p, data!.hits.filter((h) => h.provider === p)] as const);
  return (
    <Page title="Recherche" sub="Dans tout ce que vos sources ont synchronisé, et seulement dans vos contenus.">
      <form role="search" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); url.set({ q: text.trim() || null }, true); }}>
        <div className="flex gap-2"><Input type="search" aria-label="Rechercher" autoFocus={!q} placeholder="Un sujet, une personne, une expression entre guillemets…" value={text} onChange={(e) => setText(e.target.value)} className="h-12 text-base md:text-base" /><Button type="submit" variant="primary" className="h-12" busy={isFetching} aria-label="Rechercher">{isFetching ? null : <Search className="size-4" />}</Button></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Source">{(p) => <Select {...p} value={url.get('provider') ?? ''} onChange={(e) => url.set({ provider: e.target.value })}><option value="">Toutes</option>{[...new Set(sources.map((s) => s.provider))].map((x) => <option key={x} value={x}>{providerName(x)}</option>)}</Select>}</Field>
          <Field label="Auteur">{(p) => <Input {...p} defaultValue={url.get('author') ?? ''} onBlur={(e) => url.set({ author: e.target.value.trim() })} />}</Field>
          <Field label="Depuis le">{(p) => <Input {...p} type="date" value={from ?? ''} max={to ?? undefined} onChange={(e) => url.set({ from: e.target.value })} />}</Field>
          <Field label="Jusqu’au">{(p) => <Input {...p} type="date" value={to ?? ''} min={from ?? undefined} onChange={(e) => url.set({ to: e.target.value })} />}</Field>
        </div>
      </form>
      <div className="mt-6 grid gap-4">
        {!q ? <Empty title="Que cherchez-vous ?">La recherche couvre e-mails, messages, réunions, documents et tickets. Ajoutez un signe moins devant un mot pour l’exclure.</Empty> : error ? <Failure error={error} retry={() => void refetch()} /> : !data ? <Panel><ListSkeleton /></Panel> : !data.hits.length ? <Empty title={`Aucun résultat pour « ${q} »`}>Vérifiez l’orthographe, retirez un filtre ou lancez une synchronisation depuis les intégrations.</Empty> : <>
          <p aria-live="polite" className="text-[13px] text-muted">{data.hits.length} résultat{data.hits.length > 1 ? 's' : ''}, recherche {data.semantic ? 'par mots et par sens' : 'par mots'}.</p>
          {groups.map(([provider, hits]) => (
            <Panel key={provider} title={providerName(provider)} action={<span className="font-mono text-xs text-faint">{hits.length}</span>}><ul className="divide-y divide-line">{hits.map((h) => {
              const inner = refLink(h.refType, h.refId), out = safeUrl(h.url), c = 'u-tap flex items-start gap-3 px-4 py-3 hover:bg-hover';
              const body = <><ProviderIcon id={h.provider} /><span className="min-w-0 flex-1"><span className="flex items-baseline gap-3"><span className="min-w-0 flex-1 truncate text-sm font-medium">{h.title || '(sans titre)'}</span><time dateTime={h.occurredAt} className="font-mono text-[11px] text-faint">{shortDate(h.occurredAt, tz)}</time></span><span className="line-clamp-2 text-[13px] text-muted">{h.author ? `${h.author} : ` : ''}{highlights(h.excerpt).map((x, i) => (x.hit ? <mark key={i} className="rounded-sm bg-accent-soft text-text">{x.text}</mark> : x.text))}</span></span>{!inner && out ? <ExternalLink aria-label="S’ouvre dans un nouvel onglet" className="mt-1 size-3.5 text-faint" /> : null}</>;
              return <li key={h.id}>{inner ? <Link href={inner} className={c}>{body}</Link> : out ? <a href={out} target="_blank" rel="noopener noreferrer" className={c}>{body}</a> : <span className={c}>{body}</span>}</li>;
            })}</ul></Panel>))}
        </>}
      </div>
    </Page>
  );
}
