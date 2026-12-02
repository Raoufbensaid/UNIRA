'use client';
import { addDays, fmt, mondayOf, providerName, refLink, safeUrl, shortDate, startOfDay, today, wallOf, zoned, type CalEvent, type Hit } from '@unira/client';
import { Button, Dialog, Drawer, Empty, Failure, Field, IconButton, Input, ListSkeleton, Notice, Select, Tabs, Textarea, cx, useToast } from '@unira/ui';
import { ChevronLeft, ChevronRight, ExternalLink, Pencil, Plus, Trash2, TriangleAlert, Video } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { useSubject } from './aside';
import { useWritable } from './mail';
import { Page, useUrl } from './page';

type View = 'day' | 'week' | 'month';
const HOUR = 48, noon = (d: string) => new Date(`${d}T12:00:00Z`);
const step = (v: View, d: string, n: number) => {
  if (v !== 'month') return addDays(d, v === 'day' ? n : n * 7);
  const x = noon(`${d.slice(0, 7)}-01`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10);
};
/** Jours couverts par un événement. La fin est exclue : un événement terminé à minuit ne déborde pas. */
const covers = (e: CalEvent, d: string, tz: string) => {
  const zone = e.allDay ? 'UTC' : tz;
  return wallOf(e.startsAt, zone).day <= d && wallOf(new Date(Math.max(Date.parse(e.startsAt), Date.parse(e.endsAt) - 1)), zone).day >= d;
};
/** Place côte à côte les événements qui se chevauchent. */
function lanes(list: CalEvent[]) {
  const out: { e: CalEvent; lane: number; of: number }[] = [];
  let group: typeof out = [], ends: number[] = [], until = 0;
  const close = () => { for (const g of group) g.of = ends.length; out.push(...group); group = []; ends = []; };
  for (const e of list) {
    const s = Date.parse(e.startsAt);
    if (s >= until) close();
    let lane = ends.findIndex((x) => x <= s);
    if (lane < 0) lane = ends.length;
    ends[lane] = Date.parse(e.endsAt); until = Math.max(until, ends[lane]!);
    group.push({ e, lane, of: 1 });
  }
  close();
  return out;
}

export function CalendarView() {
  const url = useUrl(), { tz, can } = useSession(), now = today(tz), accounts = useWritable('calendar');
  const [small, setSmall] = useState(false);
  useEffect(() => setSmall(matchMedia('(max-width: 767px)').matches), []);
  const view = (url.get('view') ?? (small ? 'day' : 'week')) as View, asked = url.get('date'), day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(noon(asked).getTime()) ? asked : now;
  const first = view === 'day' ? day : view === 'week' ? mondayOf(day) : mondayOf(`${day.slice(0, 7)}-01`);
  const days = useMemo(() => Array.from({ length: view === 'day' ? 1 : view === 'week' ? 7 : 42 }, (_, i) => addDays(first, i)), [first, view]);
  const { data, error, refetch } = useGet<CalEvent[]>('/calendar', { from: startOfDay(addDays(first, -1), tz).toISOString(), to: startOfDay(addDays(days.at(-1)!, 2), tz).toISOString() });
  const [form, setForm] = useState<{ event?: CalEvent; start?: string } | null>(null);
  const open = url.get('event'), editing = form ?? (url.get('new') ? {} : null), writable = can('content:write') && accounts.list.length > 0;
  useSubject(open ? { type: 'event', id: open, label: 'Cette réunion' } : null);
  const title = fmt(noon(day), view === 'day' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { month: 'long', year: 'numeric' }, 'UTC');
  const props: ViewProps = { days, events: data ?? [], tz, now, month: day.slice(0, 7), show: (id) => url.set({ event: id }), create: writable ? (start) => setForm({ start }) : undefined, goto: (d) => url.set({ view: 'day', date: d }) };
  return (
    <Page flush title={title[0]!.toUpperCase() + title.slice(1)} sub={<span>Fuseau horaire : <span className="font-mono text-xs">{tz}</span></span>} actions={<>
      <div className="flex items-center"><IconButton label="Période précédente" onClick={() => url.set({ date: step(view, day, -1) })}><ChevronLeft /></IconButton><Button size="sm" variant="ghost" onClick={() => url.set({ date: null })}>Aujourd’hui</Button><IconButton label="Période suivante" onClick={() => url.set({ date: step(view, day, 1) })}><ChevronRight /></IconButton></div>
      <Tabs<View> label="Affichage" value={view} onChange={(v) => url.set({ view: v })} items={[{ id: 'day', label: 'Jour' }, { id: 'week', label: 'Semaine' }, { id: 'month', label: 'Mois' }]} />
      {can('content:write') ? <Button variant="primary" disabled={!writable} onClick={() => setForm({})}><Plus className="size-4" />Événement</Button> : null}</>}>
      {accounts.ready && !accounts.list.length ? <div className="px-4 pb-4 sm:px-6"><Notice>Aucun calendrier modifiable. <Link href="/integrations" className="underline underline-offset-4">Connectez Google Calendar ou Microsoft Calendar</Link> pour créer des événements.</Notice></div> : null}
      {error ? <Failure error={error} retry={() => void refetch()} /> : view === 'month' ? <Month {...props} /> : <Grid {...props} />}
      {open ? <Details id={open} close={() => url.set({ event: null })} edit={(event) => { url.set({ event: null }); setForm({ event }); }} list={data} /> : null}
      {editing && accounts.ready ? <EventForm {...editing} day={day} accounts={accounts.list} close={() => { setForm(null); url.set({ new: null }); }} /> : null}
    </Page>
  );
}

type ViewProps = { days: string[]; events: CalEvent[]; tz: string; now: string; month: string; show: (id: string) => void; create?: (start: string) => void; goto: (d: string) => void };
const Chip = ({ e, tz, show }: { e: CalEvent; tz: string; show: (id: string) => void }) => (
  <button type="button" onClick={() => show(e.id)} className={cx('u-tap flex w-full items-center gap-1.5 truncate rounded px-1.5 py-0.5 text-left text-xs hover:bg-line', e.allDay ? 'bg-hover' : '')}>{e.conflict ? <TriangleAlert aria-label="Conflit" className="size-3 shrink-0 text-warning" /> : null}{e.allDay ? null : <span className="font-mono text-[11px] text-faint">{fmt(e.startsAt, { hour: '2-digit', minute: '2-digit' }, tz)}</span>}<span className="truncate">{e.title}</span></button>
);
function Month({ days, events, tz, now, month, show, goto }: ViewProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto border-t border-line"><div className="grid min-h-[36rem] min-w-[42rem] flex-1 grid-cols-7 [grid-template-rows:auto_repeat(6,minmax(0,1fr))]">
      {days.slice(0, 7).map((d) => <div key={d} className="border-b border-line px-2 py-1.5 text-xs text-muted capitalize">{fmt(noon(d), { weekday: 'short' }, 'UTC')}</div>)}
      {days.map((d) => { const list = events.filter((e) => covers(e, d, tz)); return (
        <div key={d} className={cx('min-w-0 overflow-hidden border-r border-b border-line p-1 nth-[7n]:border-r-0', !d.startsWith(month) && 'bg-raised')}>
          <button type="button" onClick={() => goto(d)} aria-label={fmt(noon(d), { dateStyle: 'full' }, 'UTC')} className={cx('u-tap mb-0.5 grid size-6 place-items-center rounded-full font-mono text-xs hover:bg-hover', d === now ? 'bg-inverse text-inverse-text hover:bg-inverse' : !d.startsWith(month) && 'text-faint')}>{Number(d.slice(8))}</button>
          {list.slice(0, 3).map((e) => <Chip key={e.id} e={e} tz={tz} show={show} />)}
          {list.length > 3 ? <button type="button" onClick={() => goto(d)} className="px-1.5 text-xs text-muted hover:text-text">{list.length - 3} de plus</button> : null}
        </div>); })}
    </div></div>
  );
}
function Grid({ days, events, tz, now, show, create, goto }: ViewProps) {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setTick(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const allDay = events.filter((e) => e.allDay), cols = { gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))` };
  // La grille s'ouvre sur les heures de travail.
  const scroll = (el: HTMLDivElement | null) => { if (el && !el.dataset.set) { el.dataset.set = '1'; el.scrollTop = HOUR * 7.5; } };
  const mins = (iso: string | number, d: string) => (new Date(iso).getTime() - startOfDay(d, tz).getTime()) / 60_000;
  return (
    <div ref={scroll} className="min-h-0 flex-1 overflow-auto border-t border-line"><div className={days.length > 1 ? 'min-w-[44rem]' : undefined}>
      <div className="sticky top-0 z-20 grid border-b border-line bg-canvas" style={cols}>
        <span />{days.map((d) => <div key={d} className="min-w-0 border-l border-line px-1 py-1.5"><button type="button" onClick={() => goto(d)} className={cx('u-tap flex items-center gap-1.5 rounded px-1 text-sm hover:bg-hover', d === now ? 'font-semibold' : 'text-muted')}><span className="capitalize">{fmt(noon(d), { weekday: 'short' }, 'UTC')}</span><span className={cx('grid size-6 place-items-center rounded-full font-mono text-xs', d === now && 'bg-inverse text-inverse-text')}>{Number(d.slice(8))}</span></button>{allDay.filter((e) => covers(e, d, tz)).map((e) => <Chip key={e.id} e={e} tz={tz} show={show} />)}</div>)}
      </div>
      <div className="grid" style={cols}>
        <div className="relative" style={{ height: HOUR * 24 }}>{Array.from({ length: 23 }, (_, h) => <span key={h} className="absolute right-2 -translate-y-1/2 font-mono text-[11px] text-faint" style={{ top: (h + 1) * HOUR }}>{String(h + 1).padStart(2, '0')}:00</span>)}</div>
        {days.map((d) => (
          <div key={d} className="relative border-l border-line" style={{ height: HOUR * 24, backgroundImage: 'linear-gradient(var(--u-line) 1px, transparent 1px)', backgroundSize: `100% ${HOUR}px` }} onDoubleClick={(ev) => { if (ev.target !== ev.currentTarget) return; const h = Math.floor(ev.nativeEvent.offsetY / HOUR); create?.(`${d}T${String(h).padStart(2, '0')}:00`); }}>
            {lanes(events.filter((e) => !e.allDay && covers(e, d, tz))).map(({ e, lane, of }) => {
              const top = Math.max(0, mins(e.startsAt, d)), end = Math.min(1440, mins(e.endsAt, d)), h = Math.max(22, ((end - top) / 60) * HOUR - 2);
              return <button key={e.id} type="button" onClick={() => show(e.id)} className={cx('u-tap absolute overflow-hidden rounded-md border bg-surface px-2 py-0.5 text-left hover:z-10 hover:bg-hover', e.conflict ? 'border-warning/60' : 'border-line-strong/60', Date.parse(e.endsAt) < tick && 'opacity-60')} style={{ top: (top / 60) * HOUR + 1, height: h, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 5px)` }}>
                <span className="flex items-center gap-1 truncate text-xs font-medium">{e.conflict ? <TriangleAlert aria-label="Conflit" className="size-3 shrink-0 text-warning" /> : null}<span className="truncate">{e.title}</span></span>{h > 36 ? <span className="block truncate font-mono text-[11px] text-muted">{fmt(e.startsAt, { hour: '2-digit', minute: '2-digit' }, tz)}–{fmt(e.endsAt, { hour: '2-digit', minute: '2-digit' }, tz)}</span> : null}</button>;
            })}
            {d === now ? <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-accent" style={{ top: (mins(tick, d) / 60) * HOUR }} /> : null}
          </div>))}
      </div>
    </div></div>
  );
}

type Brief = { event: Omit<CalEvent, 'integration' | 'conflict'>; related: Hit[]; conflicts: { id: string; title: string; startsAt: string; endsAt: string }[] };
const answers: Record<string, string> = { accepted: 'accepte', declined: 'décline', tentative: 'peut-être', tentativelyAccepted: 'peut-être', organizer: 'organise' };
function Details({ id, close, edit, list }: { id: string; close: () => void; edit: (e: CalEvent) => void; list?: CalEvent[] }) {
  const { tz, can } = useSession(), { data, error } = useGet<Brief>(`/calendar/${id}/brief`), e = data?.event, full = list?.find((x) => x.id === id);
  const [sure, setSure] = useState(false);
  const remove = useAct(() => api(`/calendar/${id}`, { method: 'DELETE' }), { refresh: ['calendar', 'dashboard'], done: 'Événement supprimé', onSuccess: close });
  const zone = e?.allDay ? 'UTC' : tz, video = safeUrl(e?.meetingUrl), link = safeUrl(e?.url);
  return (
    <Drawer open onOpenChange={(v) => !v && close()} title="Détail de l’événement"><div className="flex-1 overflow-y-auto p-5">
      {error ? <Failure error={error} /> : !e ? <ListSkeleton rows={3} /> : <>
        <h2 className="u-title text-xl break-words">{e.title}</h2>
        <p className="mt-2 text-sm">{fmt(e.startsAt, { weekday: 'long', day: 'numeric', month: 'long' }, zone)}{e.allDay ? ', toute la journée' : <span className="ml-2 font-mono text-[13px]">{fmt(e.startsAt, { hour: '2-digit', minute: '2-digit' }, tz)}–{fmt(e.endsAt, { hour: '2-digit', minute: '2-digit' }, tz)}</span>}</p>
        {full ? <p className="mt-1 text-[13px] text-muted">{providerName(full.integration.provider)}, {full.integration.accountLabel}</p> : null}
        {e.location ? <p className="mt-1 text-sm text-muted">{e.location}</p> : null}
        {e.reminderMin !== null ? <p className="mt-1 text-[13px] text-muted">Rappel {e.reminderMin} min avant</p> : null}
        {data.conflicts.length ? <div className="mt-4"><Notice tone="warn">En conflit avec {data.conflicts.map((c) => c.title).join(', ')}.</Notice></div> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {video ? <a href={video} target="_blank" rel="noopener noreferrer" className="u-tap inline-flex h-8 items-center gap-2 rounded-lg bg-inverse px-3 text-[13px] font-medium text-inverse-text hover:opacity-85"><Video className="size-4" />Rejoindre</a> : null}
          {e.canEdit && can('content:write') && full ? <>{e.allDay ? null : <Button size="sm" onClick={() => edit(full)}><Pencil className="size-3.5" />Modifier</Button>}<Button size="sm" variant="danger" onClick={() => setSure(true)}><Trash2 className="size-3.5" />Supprimer</Button></> : null}
        </div>
        {sure ? <div className="mt-3 grid gap-2"><Notice tone="warn">L’événement sera supprimé de votre calendrier et les participants peuvent être prévenus.</Notice><div className="flex gap-2"><Button size="sm" variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>Supprimer l’événement</Button><Button size="sm" variant="ghost" onClick={() => setSure(false)}>Garder</Button></div></div> : null}
        {e.attendees.length ? <section className="mt-6"><h3 className="text-sm font-medium">Participants</h3><ul className="mt-2 grid gap-1 text-sm">{e.attendees.map((a) => <li key={a.email} className="flex items-baseline justify-between gap-2"><span className="min-w-0 truncate">{a.name || a.email}</span><span className="text-[13px] text-faint">{answers[a.status ?? ''] ?? 'sans réponse'}</span></li>)}</ul></section> : null}
        {e.description ? <section className="mt-6"><h3 className="text-sm font-medium">Description</h3><p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap break-words text-muted">{e.description}</p></section> : null}
        <section className="mt-6"><h3 className="text-sm font-medium">À relire avant</h3>{data.related.length ? <ul className="mt-2 grid grid-cols-1 gap-1">{data.related.map((h) => { const inner = refLink(h.refType, h.refId), out = safeUrl(h.url), c = 'flex items-baseline gap-2 rounded-md py-1 text-sm hover:underline', body = <><span className="min-w-0 flex-1 truncate">{h.title || h.excerpt}</span><span className="text-xs text-faint">{providerName(h.provider)}</span><span className="font-mono text-[11px] text-faint">{shortDate(h.occurredAt, tz)}</span></>; return <li key={h.id}>{inner ? <Link href={inner} className={c}>{body}</Link> : out ? <a href={out} target="_blank" rel="noopener noreferrer" className={c}>{body}</a> : <span className={c}>{body}</span>}</li>; })}</ul> : <p className="mt-1 text-sm text-muted">Aucun élément lié dans vos sources.</p>}</section>
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-1.5 text-sm text-muted underline decoration-line-strong underline-offset-4 hover:text-text">{e.canEdit ? 'Ouvrir' : 'Répondre à l’invitation'} dans le calendrier d’origine<ExternalLink className="size-3.5" /></a> : null}
      </>}
    </div><div className="border-t border-line p-3"><Button variant="ghost" className="w-full" onClick={close}>Fermer</Button></div></Drawer>
  );
}

function EventForm({ event, start, day, accounts, close }: { event?: CalEvent; start?: string; day: string; accounts: { id: string; provider: string; accountLabel: string }[]; close: () => void }) {
  const { tz } = useSession(), toast = useToast();
  const [f, setF] = useState(() => {
    const s = event ? Object.values(wallOf(event.startsAt, tz)).join('T') : start ?? `${day}T09:00`, e = event ? Object.values(wallOf(event.endsAt, tz)).join('T') : Object.values(wallOf(new Date(zoned(s, tz).getTime() + 18e5), tz)).join('T');
    return { integrationId: event?.integrationId ?? accounts[0]?.id ?? '', title: event?.title ?? '', start: s, end: e, location: event?.location ?? '', attendees: event?.attendees.map((a) => a.email).join(', ') ?? '', description: event?.description ?? '', reminder: String(event ? event.reminderMin ?? '' : 10) };
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => {
    const n = { ...x, [k]: e.target.value };
    // Décaler le début garde la durée.
    if (k === 'start' && n.start && x.start && x.end) n.end = Object.values(wallOf(new Date(zoned(n.start, tz).getTime() + zoned(x.end, tz).getTime() - zoned(x.start, tz).getTime()), tz)).join('T');
    return n;
  });
  const save = useAct(() => api<{ conflicts?: { title: string }[] }>(event ? `/calendar/${event.id}` : '/calendar', { method: event ? 'PATCH' : 'POST', body: { integrationId: f.integrationId, title: f.title, description: f.description, location: f.location, startsAt: zoned(f.start, tz).toISOString(), endsAt: zoned(f.end, tz).toISOString(), attendees: f.attendees.split(/[,;\s]+/).filter(Boolean), reminderMin: f.reminder === '' ? null : Number(f.reminder) } }), {
    refresh: ['calendar', 'dashboard'], onSuccess: (r) => { toast(r.conflicts?.length ? `Enregistré, en conflit avec ${r.conflicts.map((c) => c.title).join(', ')}` : event ? 'Événement modifié' : 'Événement créé'); close(); },
  });
  const bad = !!f.start && !!f.end && f.end <= f.start;
  if (!accounts.length) return <Dialog open onOpenChange={close} title="Nouvel événement"><Empty title="Aucun calendrier modifiable">Connectez Google Calendar ou Microsoft Calendar dans les intégrations.</Empty></Dialog>;
  return (
    <Dialog wide open onOpenChange={(v) => !v && close()} title={event ? 'Modifier l’événement' : 'Nouvel événement'} description={`Heures exprimées en ${tz}.`}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!bad) save.mutate(); }}>
        <div className="sm:col-span-2"><Field label="Titre">{(p) => <Input {...p} required maxLength={300} autoFocus value={f.title} onChange={set('title')} />}</Field></div>
        <Field label="Début">{(p) => <Input {...p} required type="datetime-local" value={f.start} onChange={set('start')} />}</Field>
        <Field label="Fin" error={bad ? 'La fin doit suivre le début.' : null}>{(p) => <Input {...p} required type="datetime-local" value={f.end} onChange={set('end')} />}</Field>
        <Field label="Calendrier">{(p) => <Select {...p} disabled={!!event} value={f.integrationId} onChange={set('integrationId')}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.accountLabel} ({providerName(a.provider)})</option>)}</Select>}</Field>
        <Field label="Rappel">{(p) => <Select {...p} value={f.reminder} onChange={set('reminder')}><option value="">Aucun</option>{[...new Set([0, 5, 10, 30, 60, 1440, ...(event?.reminderMin != null ? [event.reminderMin] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 0 ? 'Au début' : n === 1440 ? '1 jour avant' : n % 60 === 0 ? `${n / 60} h avant` : `${n} min avant`}</option>)}</Select>}</Field>
        <div className="grid gap-4 sm:col-span-2">
          <Field label="Participants" hint="Adresses séparées par une virgule. Votre fournisseur leur envoie l’invitation.">{(p) => <Input {...p} autoComplete="off" spellCheck={false} value={f.attendees} onChange={set('attendees')} />}</Field>
          <Field label="Lieu">{(p) => <Input {...p} value={f.location} onChange={set('location')} />}</Field>
          <Field label="Description">{(p) => <Textarea {...p} value={f.description} onChange={set('description')} />}</Field>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2"><Button onClick={close}>Annuler</Button><Button type="submit" variant="primary" busy={save.isPending}>{event ? 'Enregistrer' : 'Créer l’événement'}</Button></div>
      </form>
    </Dialog>
  );
}
