'use client';
import { fmt, kindName, priorityName, providerName, type Automation, type EventKind, type Execution, type Integration } from '@unira/client';
import { Badge, Button, Dialog, Drawer, Empty, Failure, Field, IconButton, Input, ListSkeleton, Notice, Select, Status, Switch } from '@unira/ui';
import type { AutomationInput } from '@unira/validation';
import { History, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { Page } from './page';

type Trigger = AutomationInput['trigger']; type Condition = AutomationInput['conditions'][number]; type Action = AutomationInput['actions'][number];
const fields: Record<Condition['field'], string> = { title: 'Le titre', snippet: 'Le texte', actor: 'L’auteur', provider: 'La source', important: 'L’importance' };
const ops: Record<Condition['op'], string> = { contains: 'contient', not_contains: 'ne contient pas', equals: 'est exactement' };
const acts: Record<Action['type'], string> = { create_task: 'Créer une tâche', notify: 'M’envoyer une notification', mark_important: 'Marquer important', archive: 'Archiver', prepare_brief: 'Préparer un dossier de lecture' };
const dayNames = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const when = (t: Trigger) => (t.type === 'event' ? (t.kind === 'any' ? 'À chaque nouvel élément' : `Nouvel élément : ${kindName[t.kind]}`) : t.type === 'before_meeting' ? `${t.minutes} min avant une réunion` : `${t.time}, ${t.days.length === 7 ? 'tous les jours' : t.days.map((d) => dayNames[d - 1]).join(', ')}`);
const models: { label: string; value: AutomationInput }[] = [
  { label: 'Une tâche pour chaque e-mail contenant « facture »', value: { name: 'Factures à traiter', enabled: true, trigger: { type: 'event', kind: 'email' }, conditions: [{ field: 'title', op: 'contains', value: 'facture' }], actions: [{ type: 'create_task', title: 'Traiter : {{title}}', priority: 2 }] } },
  { label: 'Un dossier de lecture avant chaque réunion', value: { name: 'Préparer mes réunions', enabled: true, trigger: { type: 'before_meeting', minutes: 30 }, conditions: [], actions: [{ type: 'prepare_brief' }] } },
  { label: 'Un rappel de revue le vendredi', value: { name: 'Revue de la semaine', enabled: true, trigger: { type: 'schedule', time: '16:00', days: [5] }, conditions: [], actions: [{ type: 'notify', title: 'Faites le point sur votre semaine' }] } },
];
const blank: AutomationInput = { name: '', enabled: true, trigger: { type: 'event', kind: 'email' }, conditions: [], actions: [{ type: 'create_task', title: '{{title}}', priority: 2 }] };
const pure = ({ name, enabled, trigger, conditions, actions }: AutomationInput): AutomationInput => ({ name, enabled, trigger, conditions, actions });
const state = { done: ['ok', 'Réussie'], failed: ['bad', 'Échouée'], running: ['idle', 'En cours'] } as const;

export function AutomationsView() {
  const { can, org } = useSession(), { data, error, refetch } = useGet<Automation[]>('/automations'), writable = can('automations:write');
  const [form, setForm] = useState<{ id?: string; value: AutomationInput } | null>(null), [log, setLog] = useState<Automation | null>(null), [doomed, setDoomed] = useState<Automation | null>(null);
  const toggle = useAct((a: Automation) => api(`/automations/${a.id}`, { method: 'PUT', body: { ...pure(a), enabled: !a.enabled } }), { refresh: ['automations'] });
  const remove = useAct((id: string) => api(`/automations/${id}`, { method: 'DELETE' }), { refresh: ['automations'], done: 'Automatisation supprimée', onSuccess: () => setDoomed(null) });
  return (
    <Page title="Automatisations" sub={<span>Elles n’agissent que dans UNIRA, jamais chez un tiers en votre nom. <span className="font-mono text-xs">{data?.length ?? 0}/{org.limits.automations}</span></span>} actions={writable ? <Button variant="primary" onClick={() => setForm({ value: blank })}><Plus className="size-4" />Automatisation</Button> : null}>
      <div className="rounded-xl border border-line bg-surface">{error ? <Failure error={error} retry={() => void refetch()} /> : !data ? <ListSkeleton rows={3} /> : !data.length ? (
        <Empty title="Aucune automatisation">Partez d’un exemple ou créez la vôtre.{writable ? <ul className="mt-4 grid gap-1">{models.map((m) => <li key={m.label}><button type="button" className="u-tap -mx-2 rounded-lg px-2 py-1.5 text-left text-text hover:bg-hover" onClick={() => setForm({ value: m.value })}>{m.label}</button></li>)}</ul> : null}</Empty>
      ) : <ul className="divide-y divide-line">{data.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-4 px-4 py-2">
          <div className="min-w-0 flex-1 basis-64 py-1"><p className="truncate text-sm font-medium">{a.name}</p><p className="text-[13px] text-muted">{when(a.trigger)}. {a.actions.map((x) => acts[x.type]).join(', ')}.</p></div>
          {a.lastExecution ? <Status tone={state[a.lastExecution.status][0]}>{state[a.lastExecution.status][1]}</Status> : <span className="text-[13px] text-faint">Jamais exécutée</span>}
          <div className="[&>div]:py-0"><Switch label={a.enabled ? 'Active' : 'En pause'} aria-label={`${a.name} : active`} checked={a.enabled} disabled={!writable} onCheckedChange={() => toggle.mutate(a)} /></div>
          <span className="flex"><IconButton label={`Exécutions : ${a.name}`} onClick={() => setLog(a)}><History /></IconButton>{writable ? <><IconButton label={`Modifier : ${a.name}`} onClick={() => setForm({ id: a.id, value: pure(a) })}><Pencil /></IconButton><IconButton label={`Supprimer : ${a.name}`} onClick={() => setDoomed(a)}><Trash2 /></IconButton></> : null}</span>
        </li>))}</ul>}</div>
      {form ? <Editor {...form} close={() => setForm(null)} /> : null}
      {log ? <Log a={log} close={() => setLog(null)} /> : null}
      {doomed ? <Dialog open onOpenChange={() => setDoomed(null)} title="Supprimer l’automatisation" description={`« ${doomed.name} » et son historique seront supprimés définitivement. Les tâches déjà créées restent.`}><div className="flex justify-end gap-2"><Button onClick={() => setDoomed(null)}>Garder</Button><Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate(doomed.id)}>Supprimer</Button></div></Dialog> : null}
    </Page>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => <fieldset className="grid gap-3 border-t border-line pt-4"><legend className="sr-only">{title}</legend><p aria-hidden className="text-sm font-medium">{title}</p>{children}</fieldset>;
function Editor({ id, value, close }: { id?: string; value: AutomationInput; close: () => void }) {
  const { tz } = useSession(), [f, setF] = useState(value), sources = useGet<Integration[]>('/integrations').data ?? [];
  const save = useAct(() => api(id ? `/automations/${id}` : '/automations', { method: id ? 'PUT' : 'POST', body: f }), { refresh: ['automations'], done: id ? 'Automatisation modifiée' : 'Automatisation créée', onSuccess: close });
  const t = f.trigger, trigger = (x: Trigger) => setF({ ...f, trigger: x });
  const cond = (i: number, p: Partial<Condition>) => setF({ ...f, conditions: f.conditions.map((c, n) => (n === i ? { ...c, ...p } : c)) });
  const action = (i: number, a: Action | null) => setF({ ...f, actions: a ? f.actions.map((x, n) => (n === i ? a : x)) : f.actions.filter((_, n) => n !== i) });
  const make = (type: Action['type']): Action => (type === 'create_task' ? { type, title: '{{title}}', priority: 2 } : type === 'notify' ? { type, title: '{{title}}' } : { type });
  const orphan = t.type !== 'event' && f.actions.some((a) => a.type === 'archive' || a.type === 'mark_important');
  return (
    <Dialog wide open onOpenChange={(v) => !v && close()} title={id ? 'Modifier l’automatisation' : 'Nouvelle automatisation'}>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nom">{(p) => <Input {...p} required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Section title="Quand">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select aria-label="Déclencheur" value={t.type} onChange={(e) => trigger(e.target.value === 'event' ? { type: 'event', kind: 'email' } : e.target.value === 'schedule' ? { type: 'schedule', time: '09:00', days: [1, 2, 3, 4, 5] } : { type: 'before_meeting', minutes: 30 })}><option value="event">Un nouvel élément arrive</option><option value="before_meeting">Avant une réunion</option><option value="schedule">À heure fixe</option></Select>
            {t.type === 'event' ? <Select aria-label="Type d’élément" value={t.kind} onChange={(e) => trigger({ type: 'event', kind: e.target.value as EventKind | 'any' })}><option value="any">Tous types</option>{(Object.keys(kindName) as EventKind[]).map((k) => <option key={k} value={k}>{kindName[k]}</option>)}</Select>
              : t.type === 'before_meeting' ? <Select aria-label="Délai" value={t.minutes} onChange={(e) => trigger({ type: 'before_meeting', minutes: Number(e.target.value) })}>{[...new Set([5, 10, 15, 30, 60, 1440, t.minutes])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1440 ? '1 jour avant' : `${n} min avant`}</option>)}</Select>
              : <Input aria-label="Heure" type="time" required value={t.time} onChange={(e) => trigger({ ...t, time: e.target.value })} />}
          </div>
          {t.type === 'schedule' ? <><div className="flex flex-wrap gap-1" role="group" aria-label="Jours">{dayNames.map((d, i) => { const on = t.days.includes(i + 1); return <Button key={d} size="sm" variant={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={() => trigger({ ...t, days: on ? t.days.filter((x) => x !== i + 1) : [...t.days, i + 1].sort() })}>{d}</Button>; })}</div><p className="text-[13px] text-muted">Dans votre fuseau horaire : <span className="font-mono text-xs">{tz}</span></p></> : null}
        </Section>
        {t.type === 'schedule' ? null : <Section title="Si (toutes les conditions)">
          {f.conditions.map((c, i) => <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]"><Select aria-label="Champ" value={c.field} onChange={(e) => { const field = e.target.value as Condition['field']; cond(i, { field, ...(field === 'important' ? { op: 'equals', value: 'true' } : field === 'provider' ? { op: 'equals', value: sources[0]?.provider ?? 'gmail' } : { value: '' }) }); }}>{Object.entries(fields).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Select aria-label="Comparaison" value={c.op} onChange={(e) => cond(i, { op: e.target.value as Condition['op'] })}>{Object.entries(ops).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <div className="max-sm:order-last max-sm:col-span-3">{c.field === 'important' ? <Select aria-label="Valeur" value={c.value} onChange={(e) => cond(i, { value: e.target.value })}><option value="true">Important</option><option value="false">Non important</option></Select> : c.field === 'provider' ? <Select aria-label="Valeur" value={c.value} onChange={(e) => cond(i, { value: e.target.value })}>{[...new Set([...sources.map((s) => s.provider), c.value])].map((p) => <option key={p} value={p}>{providerName(p)}</option>)}</Select> : <Input aria-label="Valeur" required maxLength={200} value={c.value} onChange={(e) => cond(i, { value: e.target.value })} />}</div>
            <IconButton label="Retirer la condition" onClick={() => setF({ ...f, conditions: f.conditions.filter((_, n) => n !== i) })}><X /></IconButton></div>)}
          {f.conditions.length < 10 ? <Button size="sm" className="justify-self-start" onClick={() => setF({ ...f, conditions: [...f.conditions, { field: 'title', op: 'contains', value: '' }] })}><Plus className="size-3.5" />Condition</Button> : null}
        </Section>}
        <Section title="Alors">
          {f.actions.map((a, i) => <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1.6fr_auto]"><Select aria-label="Action" value={a.type} onChange={(e) => action(i, make(e.target.value as Action['type']))}>{Object.entries(acts).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <div className="flex gap-2 max-sm:order-last max-sm:col-span-2">{'title' in a ? <Input aria-label="Texte" required maxLength={200} value={a.title} onChange={(e) => action(i, { ...a, title: e.target.value })} /> : null}{a.type === 'create_task' ? <Select aria-label="Priorité" className="w-32" value={a.priority} onChange={(e) => action(i, { ...a, priority: Number(e.target.value) })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{priorityName[n]}</option>)}</Select> : null}</div>
            <IconButton label="Retirer l’action" disabled={f.actions.length === 1} onClick={() => action(i, null)}><X /></IconButton></div>)}
          <p className="text-[13px] text-muted">Variables disponibles : <span className="font-mono text-xs">{'{{title}} {{actor}} {{provider}}'}</span></p>
          {f.actions.length < 5 ? <Button size="sm" className="justify-self-start" onClick={() => setF({ ...f, actions: [...f.actions, make('notify')] })}><Plus className="size-3.5" />Action</Button> : null}
          {orphan ? <Notice tone="warn">« Archiver » et « Marquer important » demandent un nouvel élément comme déclencheur.</Notice> : null}
        </Section>
        <div className="flex justify-end gap-2"><Button onClick={close}>Annuler</Button><Button type="submit" variant="primary" busy={save.isPending} disabled={orphan || (t.type === 'schedule' && !t.days.length)}>{id ? 'Enregistrer' : 'Créer l’automatisation'}</Button></div>
      </form>
    </Dialog>
  );
}

function Log({ a, close }: { a: Automation; close: () => void }) {
  const { tz, can } = useSession(), { data, error } = useGet<Execution[]>(`/automations/${a.id}/executions`);
  const retry = useAct((run: string) => api(`/automations/${a.id}/executions/${run}/retry`, { body: {} }), { refresh: ['automations'], done: 'Exécution relancée' });
  return (
    <Drawer open onOpenChange={(v) => !v && close()} title="Exécutions"><header className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-2 pl-4"><h2 className="u-title truncate">{a.name}</h2><IconButton label="Fermer" onClick={close}><X /></IconButton></header>
      <div className="flex-1 overflow-y-auto">{error ? <Failure error={error} /> : !data ? <ListSkeleton rows={4} /> : !data.length ? <Empty title="Jamais exécutée">Le journal se remplira au premier déclenchement.</Empty> : <ol className="divide-y divide-line">{data.map((x) => (
        <li key={x.id} className="grid gap-1.5 px-4 py-3 text-sm"><div className="flex items-center justify-between gap-2"><Status tone={state[x.status][0]}>{state[x.status][1]}</Status><time dateTime={x.startedAt} className="font-mono text-[11px] text-faint">{fmt(x.startedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, tz)}</time></div><p className="break-words">{x.subject}</p>{x.log.map((l, i) => <p key={i} className="text-[13px] text-muted">{acts[l.action as Action['type']] ?? l.action} : {l.result}</p>)}{x.error ? <p className="text-[13px] break-words text-danger">{x.error}</p> : null}{x.attempts > 1 ? <Badge>{x.attempts} tentatives</Badge> : null}{x.status === 'failed' && can('automations:write') ? <Button size="sm" className="justify-self-start" onClick={() => retry.mutate(x.id)}><RotateCcw className="size-3.5" />Relancer</Button> : null}</li>))}</ol>}</div>
    </Drawer>
  );
}
