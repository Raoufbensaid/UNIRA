'use client';
import { useQueryClient } from '@tanstack/react-query';
import { addDays, ago, fmt, mondayOf, providerName, shortDate, startOfDay, today, type AiSource, type Dashboard, type Me } from '@unira/client';
import { Badge, Button, Checkbox, Empty, Failure, IconButton, ListSkeleton, Panel, Status, Tabs, cx } from '@unira/ui';
import type { Preferences, WidgetId } from '@unira/validation';
import { ArrowDown, ArrowUp, Eye, EyeOff, SlidersHorizontal, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { AiGate, Cited, useSubject } from './aside';
import { Page } from './page';
import { ProviderIcon } from './provider-icon';

const titles: Record<WidgetId, string> = { summary: 'Résumé de la journée', priorities: 'À traiter', events: 'Agenda', inbox: 'Activité récente', emails: 'E-mails non lus', messages: 'Mentions', sources: 'Sources connectées' };
const wideWidgets = new Set<WidgetId>(['summary', 'priorities', 'inbox', 'emails']);
const row = 'u-tap flex items-start gap-3 px-4 py-3 hover:bg-hover';
const None = ({ children }: { children: ReactNode }) => <p className="px-4 py-6 text-sm text-muted">{children}</p>;
const See = ({ href }: { href: string }) => <Link href={href} className="rounded-md px-2 py-1 text-[13px] text-muted hover:bg-hover hover:text-text">Tout voir</Link>;
const Line = ({ href, provider, title, sub, at, strong }: { href: string; provider: string; title: string; sub?: string; at: string; strong?: boolean }) => {
  const { tz } = useSession();
  return <li><Link href={href} className={row}><ProviderIcon id={provider} /><span className="min-w-0 flex-1"><span className={cx('block truncate text-sm', strong && 'font-medium')}>{title}</span>{sub ? <span className="block truncate text-[13px] text-muted">{sub}</span> : null}</span><time dateTime={at} className="pt-0.5 font-mono text-[11px] text-faint">{shortDate(at, tz)}</time></Link></li>;
};

function Summary() {
  const run = useAct(() => api<{ text: string; sources: AiSource[] }>('/ai/summarize', { body: { type: 'day' } }), { refresh: ['ai'] });
  return <div className="p-4"><AiGate>{run.data ? <Cited {...run.data} /> : <Button busy={run.isPending} onClick={() => run.mutate()}><Sparkles className="size-4" />Résumer ma journée</Button>}</AiGate></div>;
}
function Tasks({ data }: { data: Dashboard }) {
  const { tz } = useSession();
  const done = useAct((id: string) => api(`/tasks/${id}`, { method: 'PATCH', body: { done: true } }), { refresh: ['dashboard', 'tasks'], done: 'Tâche terminée' });
  if (!data.priorities.length && !data.tasks.length) return <None>Aucun élément important ni tâche en attente.</None>;
  return (
    <ul className="divide-y divide-line">
      {data.priorities.map((p) => <Line key={p.id} href={`/inbox?event=${p.id}`} provider={p.provider} title={p.title} sub={p.snippet || p.actor} at={p.occurredAt} strong />)}
      {data.tasks.map((t) => <li key={t.id} className="flex items-center gap-3 px-4 py-3"><span className="grid size-8 place-items-center"><Checkbox checked={false} label={`Terminer : ${t.title}`} onChange={() => done.mutate(t.id)} /></span><span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>{t.priority === 1 ? <Badge accent>Haute</Badge> : null}{t.dueAt ? <time dateTime={t.dueAt} className={cx('font-mono text-[11px]', Date.parse(t.dueAt) < Date.now() ? 'text-danger' : 'text-faint')}>{shortDate(t.dueAt, tz)}</time> : null}</li>)}
    </ul>
  );
}
function Events({ data, week }: { data: Dashboard; week: boolean }) {
  const { tz } = useSession();
  if (!data.events.length) return <None>{week ? 'Aucun événement cette semaine.' : 'Aucun événement aujourd’hui.'}</None>;
  return (
    <ol className="divide-y divide-line">{data.events.map((e) => {
      const past = Date.parse(e.endsAt) < Date.now(), now = !past && Date.parse(e.startsAt) <= Date.now();
      return <li key={e.id}><Link href={`/calendar?event=${e.id}`} className={cx(row, past && 'opacity-55')}><span className="w-16 shrink-0 pt-0.5 font-mono text-xs text-muted">{week ? <span className="block capitalize">{fmt(e.startsAt, { weekday: 'short' }, tz)}</span> : null}{e.allDay ? 'Journée' : fmt(e.startsAt, { hour: '2-digit', minute: '2-digit' }, tz)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{e.title}</span>{e.location ? <span className="block truncate text-[13px] text-muted">{e.location}</span> : null}</span>{now && !e.allDay ? <Badge accent>En cours</Badge> : null}</Link></li>;
    })}</ol>
  );
}

export function DashboardView() {
  const { me, tz } = useSession(), client = useQueryClient(), [edit, setEdit] = useState(false);
  const prefs = me.preferences, week = prefs.range === 'week', day = today(tz), first = week ? mondayOf(day) : day;
  const { data, error, refetch } = useGet<Dashboard>('/dashboard', { from: startOfDay(first, tz).toISOString(), to: startOfDay(addDays(first, week ? 7 : 1), tz).toISOString() });
  const save = useAct((p: Preferences) => { client.setQueryData<Me>(['me'], (m) => m && { ...m, preferences: p }); return api('/auth/me', { method: 'PATCH', body: { preferences: p } }); }, { refresh: ['me'] });
  useSubject(null);
  const known = new Set(prefs.widgets.map((w) => w.id));
  // Un widget ajouté par une nouvelle version apparaît à la fin.
  const widgets = [...prefs.widgets, ...(Object.keys(titles) as WidgetId[]).filter((id) => !known.has(id)).map((id) => ({ id, visible: true }))];
  const update = (w: typeof widgets) => save.mutate({ ...prefs, widgets: w });
  const move = (i: number, d: number) => { const w = [...widgets]; [w[i], w[i + d]] = [w[i + d]!, w[i]!]; update(w); };
  const hour = Number(fmt(new Date(), { hour: 'numeric', hourCycle: 'h23' }, tz).replace(/\D/g, ''));

  const body = (id: WidgetId): { node: ReactNode; href?: string } => {
    if (id === 'summary') return { node: <Summary /> };
    if (!data) return { node: <ListSkeleton rows={3} /> };
    if (id === 'priorities') return { node: <Tasks data={data} />, href: '/inbox?view=important' };
    if (id === 'events') return { node: <Events data={data} week={week} />, href: '/calendar' };
    if (id === 'inbox') return { href: '/inbox', node: data.recent.length ? <ul className="divide-y divide-line">{data.recent.map((e) => <Line key={e.id} href={`/inbox?event=${e.id}`} provider={e.provider} title={e.title} sub={e.snippet || e.actor} at={e.occurredAt} strong={!e.read} />)}</ul> : <None>Aucune activité récente.</None> };
    if (id === 'emails') return { href: '/mail', node: data.emails.length ? <ul className="divide-y divide-line">{data.emails.map((e) => <Line key={e.id} href={`/mail?id=${e.id}`} provider={e.integration.provider} title={e.subject || '(sans objet)'} sub={e.fromName || e.fromEmail} at={e.sentAt} strong />)}</ul> : <None>Tous vos e-mails sont lus.</None> };
    if (id === 'messages') return { href: '/chat', node: data.messages.length ? <ul className="divide-y divide-line">{data.messages.map((m) => <Line key={m.id} href={`/chat?source=${m.integrationId}&channel=${encodeURIComponent(m.channelId)}`} provider={m.integration.provider} title={m.text} sub={`${m.author}, ${m.channelKind === 'channel' ? '#' : ''}${m.channelName}`} at={m.sentAt} />)}</ul> : <None>Aucune mention récente.</None> };
    return { href: '/integrations', node: <ul className="divide-y divide-line">{data.sources.map((s) => <li key={s.id} className="flex items-center gap-3 px-4 py-3"><ProviderIcon id={s.provider} /><span className="min-w-0 flex-1"><span className="block truncate text-sm">{providerName(s.provider)}</span><span className="block truncate text-[13px] text-muted">{s.accountLabel}</span></span>{s.status === 'CONNECTED' ? <span className="font-mono text-[11px] text-faint">{ago(s.lastSyncAt)}</span> : <Status tone="bad">{s.status === 'NEEDS_REAUTH' ? 'À reconnecter' : 'Erreur'}</Status>}</li>)}</ul> };
  };
  return (
    <Page title={`${hour < 18 ? 'Bonjour' : 'Bonsoir'} ${me.name.split(' ')[0]}`} sub={<span className="first-letter:uppercase inline-block">{fmt(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }, tz)}{data ? `, ${data.counts.unread} élément${data.counts.unread > 1 ? 's' : ''} non lu${data.counts.unread > 1 ? 's' : ''}` : ''}</span>}
      actions={<><Tabs label="Période" value={prefs.range} onChange={(range) => save.mutate({ ...prefs, range })} items={[{ id: 'day', label: 'Jour' }, { id: 'week', label: 'Semaine' }]} /><IconButton label={edit ? 'Terminer la personnalisation' : 'Personnaliser le tableau de bord'} active={edit} onClick={() => setEdit(!edit)}><SlidersHorizontal /></IconButton></>}>
      {edit ? <Panel title="Organiser les blocs" className="mb-5" action={<Button size="sm" variant="primary" onClick={() => setEdit(false)}>Terminer</Button>}><ul className="divide-y divide-line">{widgets.map((w, i) => (
        <li key={w.id} className="flex items-center gap-1 py-1 pr-2 pl-4"><span className={cx('flex-1 text-sm', !w.visible && 'text-faint')}>{titles[w.id]}</span><IconButton label={`Monter : ${titles[w.id]}`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></IconButton><IconButton label={`Descendre : ${titles[w.id]}`} disabled={i === widgets.length - 1} onClick={() => move(i, 1)}><ArrowDown /></IconButton><IconButton label={`${w.visible ? 'Masquer' : 'Afficher'} : ${titles[w.id]}`} onClick={() => update(widgets.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)))}>{w.visible ? <Eye /> : <EyeOff />}</IconButton></li>))}</ul></Panel> : null}
      {error ? <Failure error={error} retry={() => void refetch()} /> : data && !data.sources.length ? (
        <Panel><Empty title="Connectez votre première source" action={<Link href="/integrations" className="u-tap inline-flex h-10 items-center rounded-lg bg-inverse px-4 text-sm font-medium text-inverse-text hover:opacity-85">Choisir une source</Link>}>UNIRA rassemble vos e-mails, messages, réunions et documents dès qu’un compte est relié.</Empty></Panel>
      ) : <div className="grid items-start gap-4 lg:grid-flow-row-dense lg:grid-cols-5">{widgets.filter((w) => w.visible).map((w) => { const b = body(w.id); return <Panel key={w.id} title={titles[w.id]} action={b.href ? <See href={b.href} /> : null} className={cx('min-w-0 overflow-hidden', wideWidgets.has(w.id) ? 'lg:col-span-3' : 'lg:col-span-2')}>{b.node}</Panel>; })}</div>}
    </Page>
  );
}
