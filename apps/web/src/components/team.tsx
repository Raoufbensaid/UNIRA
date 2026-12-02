'use client';
import { fmt, roleName, type Limits, type Member } from '@unira/client';
import { canAssign, roles, type Role } from '@unira/permissions';
import { Avatar, Badge, Button, Dialog, Empty, Failure, Field, Input, ListSkeleton, Notice, Panel, Select, Table, Tabs } from '@unira/ui';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { Page } from './page';

type Data = { members: Member[]; invitations: { id: string; email: string; role: Role; expiresAt: string }[]; limits: Limits };
type Log = { id: string; action: string; actor: string; target: string | null; metadata: Record<string, unknown> | null; createdAt: string };
const what: Record<string, string> = { 'org.updated': 'a modifié les réglages', 'member.invited': 'a invité', 'member.joined': 'a rejoint l’organisation', 'member.role_changed': 'a changé le rôle de', 'member.left': 'a quitté l’organisation', 'member.removed': 'a retiré', 'integration.connected': 'a connecté', 'integration.disconnected': 'a déconnecté', 'billing.checkout_opened': 'a ouvert un paiement', 'billing.updated': 'Abonnement mis à jour' };

export function TeamView() {
  const { me, org, can } = useSession(), { data, error, refetch } = useGet<Data>('/org/members');
  const [tab, setTab] = useState<'members' | 'audit'>('members'), [inviting, setInviting] = useState(false), [leaving, setLeaving] = useState<Member | null>(null);
  const role = useAct((v: { id: string; role: Role }) => api(`/org/members/${v.id}`, { method: 'PATCH', body: { role: v.role } }), { refresh: ['org', 'me'], done: 'Rôle modifié' });
  const remove = useAct((m: Member) => api(`/org/members/${m.id}`, { method: 'DELETE' }), { refresh: ['org'], done: 'Membre retiré', onSuccess: (_r, m) => { setLeaving(null); if (m.id === me.id) location.assign('/dashboard'); } });
  const cancel = useAct((id: string) => api(`/org/invitations/${id}`, { method: 'DELETE' }), { refresh: ['org'], done: 'Invitation annulée' });
  const full = !!data && data.members.length + data.invitations.length >= data.limits.seats;
  return (
    <Page title="Équipe" sub={<span>{org.name}. {data ? <span className="font-mono text-xs">{data.members.length + data.invitations.length}/{data.limits.seats} places</span> : null}</span>} actions={can('members:invite') ? <Button variant="primary" disabled={full} onClick={() => setInviting(true)}><UserPlus className="size-4" />Inviter</Button> : null}
      toolbar={can('audit:read') ? <Tabs label="Équipe" value={tab} onChange={setTab} items={[{ id: 'members', label: 'Membres' }, { id: 'audit', label: 'Journal d’audit' }]} /> : null}>
      {error ? <Failure error={error} retry={() => void refetch()} /> : !data ? <Panel><ListSkeleton /></Panel> : tab === 'audit' ? <Audit members={data.members} /> : <div className="grid gap-5">
        {full && can('members:invite') ? <Notice>Toutes les places de l’offre {data.limits.name} sont prises. Changez d’offre dans les réglages de facturation pour inviter d’autres personnes.</Notice> : null}
        <Panel title="Membres"><Table head={['Nom', 'Rôle', 'Depuis', '']}>{data.members.map((m) => { const choices = roles.filter((r) => r !== m.role && canAssign(org.role, m.role, r)); return (
          <tr key={m.id}><td><span className="flex items-center gap-3"><Avatar name={m.name} /><span className="min-w-0"><span className="block font-medium">{m.name}{m.id === me.id ? ' (vous)' : ''}</span><span className="block text-[13px] text-muted">{m.email}</span></span></span></td>
            <td>{choices.length ? <Select aria-label={`Rôle de ${m.name}`} className="w-40" value={m.role} disabled={role.isPending} onChange={(e) => role.mutate({ id: m.id, role: e.target.value as Role })}>{roles.filter((r) => r === m.role || choices.includes(r)).map((r) => <option key={r} value={r}>{roleName[r]}</option>)}</Select> : roleName[m.role]}</td>
            <td className="font-mono text-xs text-muted">{fmt(m.joinedAt, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
            <td className="text-right">{m.id === me.id ? <Button size="sm" variant="ghost" onClick={() => setLeaving(m)}>Quitter</Button> : canAssign(org.role, m.role, 'GUEST') ? <Button size="sm" variant="ghost" onClick={() => setLeaving(m)}>Retirer</Button> : null}</td></tr>); })}</Table></Panel>
        {data.invitations.length ? <Panel title="Invitations en attente"><Table head={['Adresse', 'Rôle', 'Expire le', '']}>{data.invitations.map((i) => <tr key={i.id}><td>{i.email}</td><td><Badge>{roleName[i.role]}</Badge></td><td className="font-mono text-xs text-muted">{fmt(i.expiresAt, { day: 'numeric', month: 'short' })}</td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => cancel.mutate(i.id)}>Annuler l’invitation</Button></td></tr>)}</Table></Panel> : null}
        <Panel title="Rôles"><dl className="grid gap-3 p-4 text-sm sm:grid-cols-[9rem_1fr]">{([['OWNER', 'Tout, y compris la facturation et la suppression de l’organisation.'], ['ADMIN', 'Réglages, membres et journal d’audit. Pas d’accès au contenu des autres.'], ['MEMBER', 'Ses propres sources, les tâches de l’équipe, l’assistant, les automatisations.'], ['GUEST', 'Uniquement les tâches qui lui sont attribuées.']] as const).map(([r, d]) => <div key={r} className="contents"><dt className="font-medium">{roleName[r]}</dt><dd className="text-muted">{d}</dd></div>)}</dl></Panel>
      </div>}
      {inviting ? <Invite close={() => setInviting(false)} /> : null}
      {leaving ? <Dialog open onOpenChange={() => setLeaving(null)} title={leaving.id === me.id ? 'Quitter l’organisation' : `Retirer ${leaving.name}`} description="Ses sources connectées, contenus synchronisés, automatisations et conversations dans cette organisation seront effacés. Les tâches restent, sans responsable."><div className="flex justify-end gap-2"><Button onClick={() => setLeaving(null)}>Annuler</Button><Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate(leaving)}>{leaving.id === me.id ? 'Quitter' : 'Retirer'}</Button></div></Dialog> : null}
    </Page>
  );
}
function Invite({ close }: { close: () => void }) {
  const { org } = useSession(), [email, setEmail] = useState(''), [role, setRole] = useState<Role>('MEMBER');
  const send = useAct(() => api('/org/invitations', { body: { email, role } }), { refresh: ['org'], done: 'Invitation envoyée', onSuccess: close });
  return <Dialog open onOpenChange={(v) => !v && close()} title="Inviter une personne" description="Elle reçoit un lien valable sept jours, utilisable avec cette adresse uniquement."><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
    <Field label="Adresse e-mail">{(p) => <Input {...p} type="email" required autoFocus autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
    <Field label="Rôle">{(p) => <Select {...p} value={role} onChange={(e) => setRole(e.target.value as Role)}>{roles.filter((r) => r !== 'OWNER' && (r === 'GUEST' || canAssign(org.role, 'GUEST', r))).map((r) => <option key={r} value={r}>{roleName[r]}</option>)}</Select>}</Field>
    <div className="flex justify-end gap-2"><Button onClick={close}>Annuler</Button><Button type="submit" variant="primary" busy={send.isPending}>Envoyer l’invitation</Button></div>
  </form></Dialog>;
}
function Audit({ members }: { members: Member[] }) {
  const { tz } = useSession(), { data, error } = useGet<Log[]>('/org/audit'), name = new Map(members.map((m) => [m.id, m.name]));
  if (error) return <Failure error={error} />;
  if (!data) return <Panel><ListSkeleton /></Panel>;
  return <Panel title="Cent dernières actions">{data.length ? <ol className="divide-y divide-line">{data.map((l) => <li key={l.id} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm"><span className="min-w-0 break-words"><span className="font-medium">{l.actor}</span> {what[l.action] ?? l.action} {l.target ? name.get(l.target) ?? l.target : ''}</span><time dateTime={l.createdAt} className="shrink-0 font-mono text-[11px] text-faint">{fmt(l.createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, tz)}</time></li>)}</ol> : <Empty title="Journal vide" />}</Panel>;
}
