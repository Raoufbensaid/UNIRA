'use client';
import { priorityName, providerName, safeUrl, shortDate, startOfDay, wallOf, zoned, type Doc, type Integration, type Member, type Task } from '@unira/client';
import { Badge, Button, Checkbox, Dialog, Empty, Failure, Field, IconButton, Input, ListSkeleton, Select, Tabs, Textarea, cx, useToast } from '@unira/ui';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { api, useAct, useGet, useList, useSession } from '@/lib/api';
import { More, Page, useUrl } from './page';
import { ProviderIcon } from './provider-icon';

type Tab = 'documents' | 'tasks';
export function WorkspaceView() {
  const url = useUrl(), tab = (url.get('tab') === 'tasks' ? 'tasks' : 'documents') as Tab, { can } = useSession(), [form, setForm] = useState<Task | 'new' | null>(null);
  const editing = form ?? (url.get('new') ? 'new' : null);
  return (
    <Page title="Espace de travail" sub="Documents, tickets et tâches de vos outils, au même endroit."
      actions={tab === 'tasks' && can('tasks:write') ? <Button variant="primary" onClick={() => setForm('new')}><Plus className="size-4" />Tâche</Button> : null}
      toolbar={<Tabs<Tab> label="Contenu" value={tab} onChange={(t) => url.set({ tab: t === 'documents' ? null : t })} items={[{ id: 'documents', label: 'Documents' }, { id: 'tasks', label: 'Tâches' }]} />}>
      {tab === 'documents' ? <Documents /> : <Tasks edit={setForm} />}
      {editing ? <TaskForm key={editing === 'new' ? 'new' : editing.id} task={editing === 'new' ? null : editing} close={() => { setForm(null); url.set({ new: null }); }} /> : null}
    </Page>
  );
}

function Documents() {
  const { tz } = useSession(), [text, setText] = useState(''), q = useDeferredValue(text.trim()), [provider, setProvider] = useState('');
  const list = useList<Doc>('/documents', { q, provider }), sources = useGet<Integration[]>('/integrations').data ?? [], rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  return <>
    <div className="mb-3 flex gap-2"><Input type="search" aria-label="Filtrer les documents" placeholder="Filtrer les documents…" value={text} onChange={(e) => setText(e.target.value)} className="max-w-sm" /><Select aria-label="Source" value={provider} onChange={(e) => setProvider(e.target.value)} className="w-40"><option value="">Toutes sources</option>{[...new Set(sources.map((s) => s.provider))].map((p) => <option key={p} value={p}>{providerName(p)}</option>)}</Select></div>
    <div className="rounded-xl border border-line bg-surface">
      {list.error ? <Failure error={list.error} retry={() => void list.refetch()} /> : list.isPending ? <ListSkeleton /> : !rows.length ? <Empty title={q || provider ? 'Aucun document ne correspond' : 'Aucun document'} action={q || provider ? null : <Link href="/integrations" className="text-sm font-medium underline underline-offset-4">Voir les intégrations</Link>}>{q || provider ? 'Modifiez le filtre.' : 'Connectez Notion, Google Drive, GitHub, Jira ou un autre outil de travail.'}</Empty> : (
        <ul className="divide-y divide-line">{rows.map((d) => { const u = safeUrl(d.url); const body = <><ProviderIcon id={d.integration.provider} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{d.title || '(sans titre)'}</span><span className="block truncate text-[13px] text-muted">{[d.container, d.excerpt || d.author].filter(Boolean).join(' : ')}</span></span>{d.status ? <Badge>{d.status}</Badge> : null}<time dateTime={d.updatedAt} className="font-mono text-[11px] text-faint">{shortDate(d.updatedAt, tz)}</time>{u ? <ExternalLink aria-label="S’ouvre dans un nouvel onglet" className="size-3.5 text-faint" /> : null}</>; return <li key={d.id} className="[contain-intrinsic-size:auto_64px] [content-visibility:auto]">{u ? <a href={u} target="_blank" rel="noopener noreferrer" className="u-tap flex items-center gap-3 px-4 py-3 hover:bg-hover">{body}</a> : <span className="flex items-center gap-3 px-4 py-3">{body}</span>}</li>; })}</ul>)}
      <More query={list} />
    </div>
  </>;
}

type Scope = 'mine' | 'all' | 'done';
function Tasks({ edit }: { edit: (t: Task | 'new') => void }) {
  const { tz, can, org } = useSession(), toast = useToast(), [scope, setScope] = useState<Scope>('mine');
  const { data, error, refetch } = useGet<Task[]>('/tasks', scope === 'done' ? { scope: 'all', done: true } : { scope, done: false });
  const refresh = ['tasks', 'dashboard'], writable = can('tasks:write');
  const check = useAct((t: Task) => api(`/tasks/${t.id}`, { method: 'PATCH', body: { done: !t.doneAt } }), { refresh, onSuccess: (_r, t) => toast(t.doneAt ? 'Tâche rouverte' : 'Tâche terminée', t.doneAt ? {} : { undo: () => check.mutate({ ...t, doneAt: 'x' }) }) });
  const restore = useAct((id: string) => api(`/tasks/${id}/restore`, { body: {} }), { refresh });
  const remove = useAct((id: string) => api(`/tasks/${id}`, { method: 'DELETE' }), { refresh, onSuccess: (_r, id) => toast('Tâche supprimée', { undo: () => restore.mutate(id) }) });
  return <>
    <div className="mb-3"><Tabs<Scope> label="Tâches affichées" value={scope} onChange={setScope} items={[{ id: 'mine', label: 'Les miennes' }, ...(org.role === 'GUEST' ? [] : [{ id: 'all' as const, label: 'Toute l’équipe' }]), { id: 'done', label: 'Terminées' }]} /></div>
    <div className="rounded-xl border border-line bg-surface">
      {error ? <Failure error={error} retry={() => void refetch()} /> : !data ? <ListSkeleton /> : !data.length ? <Empty title={scope === 'done' ? 'Aucune tâche terminée' : 'Aucune tâche en attente'} action={scope !== 'done' && writable ? <Button onClick={() => edit('new')}>Ajouter une tâche</Button> : null}>Créez une tâche ici, ou depuis un e-mail, un message ou l’assistant.</Empty> : (
        <ul className="divide-y divide-line">{data.map((t) => { const u = safeUrl(t.sourceUrl), late = !t.doneAt && t.dueAt && Date.parse(t.dueAt) < Date.now(); return (
          <li key={t.id} className="flex items-center gap-3 py-1 pr-2 pl-4">
            {writable ? <Checkbox checked={!!t.doneAt} label={`${t.doneAt ? 'Rouvrir' : 'Terminer'} : ${t.title}`} onChange={() => check.mutate(t)} /> : null}
            <div className="min-w-0 flex-1 py-2"><p className={cx('text-sm break-words', t.doneAt && 'text-muted line-through')}>{t.title}</p><p className="flex flex-wrap gap-x-3 text-[13px] text-muted">{t.assignee ? <span>{t.assignee.name}</span> : <span>Non attribuée</span>}{u ? <a href={u} target="_blank" rel="noopener noreferrer" className="max-w-64 truncate underline decoration-line-strong underline-offset-4">{t.sourceLabel || 'Source'}</a> : t.sourceLabel ? <span className="max-w-64 truncate">{t.sourceLabel}</span> : null}</p></div>
            {t.priority !== 2 ? <Badge accent={t.priority === 1}>{priorityName[t.priority]}</Badge> : null}
            {t.dueAt ? <time dateTime={t.dueAt} className={cx('font-mono text-[11px]', late ? 'text-danger' : 'text-faint')}>{late ? <span className="sr-only">En retard, </span> : null}{shortDate(t.dueAt, tz)}</time> : null}
            {writable ? <span className="flex"><IconButton label={`Modifier : ${t.title}`} onClick={() => edit(t)}><Pencil /></IconButton><IconButton label={`Supprimer : ${t.title}`} onClick={() => remove.mutate(t.id)}><Trash2 /></IconButton></span> : null}
          </li>); })}</ul>)}
    </div>
  </>;
}

function TaskForm({ task, close }: { task: Task | null; close: () => void }) {
  const { tz, me, org } = useSession(), members = useGet<{ members: Member[] }>('/org/members').data?.members ?? [];
  const [f, setF] = useState({ title: task?.title ?? '', notes: task?.notes ?? '', priority: String(task?.priority ?? 2), due: task?.dueAt ? wallOf(task.dueAt, tz).day : '', assignee: task ? task.assigneeId ?? '' : me.id });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  // Une échéance sans heure vaut pour la journée entière.
  const save = useAct(() => api(task ? `/tasks/${task.id}` : '/tasks', { method: task ? 'PATCH' : 'POST', body: { title: f.title, notes: f.notes, priority: Number(f.priority), dueAt: f.due ? zoned(`${f.due}T23:59`, tz).toISOString() : null, assigneeId: f.assignee || null } }), { refresh: ['tasks', 'dashboard'], done: task ? 'Tâche modifiée' : 'Tâche ajoutée', onSuccess: close });
  return (
    <Dialog open onOpenChange={(v) => !v && close()} title={task ? 'Modifier la tâche' : 'Nouvelle tâche'}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Titre">{(p) => <Input {...p} required maxLength={300} autoFocus value={f.title} onChange={set('title')} />}</Field>
        <div className="grid grid-cols-2 gap-4"><Field label="Échéance">{(p) => <Input {...p} type="date" min={task ? undefined : wallOf(startOfDay(wallOf(new Date(), tz).day, tz), tz).day} value={f.due} onChange={set('due')} />}</Field><Field label="Priorité">{(p) => <Select {...p} value={f.priority} onChange={set('priority')}>{[1, 2, 3].map((n) => <option key={n} value={n}>{priorityName[n]}</option>)}</Select>}</Field></div>
        {org.role === 'GUEST' ? null : <Field label="Attribuée à">{(p) => <Select {...p} value={f.assignee} onChange={set('assignee')}><option value="">Personne</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}</Field>}
        <Field label="Notes">{(p) => <Textarea {...p} value={f.notes} onChange={set('notes')} />}</Field>
        <div className="flex justify-end gap-2"><Button onClick={close}>Annuler</Button><Button type="submit" variant="primary" busy={save.isPending}>{task ? 'Enregistrer' : 'Ajouter la tâche'}</Button></div>
      </form>
    </Dialog>
  );
}
