'use client';
import { ago, fmt, money, type AiStatus, type Billing, type Me, type SessionRow } from '@unira/client';
import { Badge, Button, Dialog, Failure, Field, Input, ListSkeleton, Notice, Panel, Select, Status, Switch, Table, cx } from '@unira/ui';
import type { Preferences } from '@unira/validation';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api, applyTheme, useAct, useGet, useSession } from '@/lib/api';
import { Page, useUrl } from './page';

const sections = [['/settings', 'Profil'], ['/settings/notifications', 'Notifications'], ['/settings/security', 'Sécurité'], ['/settings/privacy', 'Confidentialité'], ['/settings/organization', 'Organisation'], ['/settings/billing', 'Facturation']] as const;
const reveal = (el: HTMLElement | null) => { el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
export function SettingsFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  return <Page title="Réglages" toolbar={<nav aria-label="Réglages" className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">{sections.map(([href, label]) => <Link key={href} href={href} ref={path === href ? reveal : undefined} aria-current={path === href ? 'page' : undefined} className={cx('u-tap flex h-9 shrink-0 items-center rounded-lg px-3 text-sm', path === href ? 'bg-hover font-medium' : 'text-muted hover:text-text')}>{label}</Link>)}</nav>}><div className="grid max-w-3xl gap-5">{children}</div></Page>;
}
const useSave = (done = 'Modifications enregistrées') => useAct((b: object) => api('/auth/me', { method: 'PATCH', body: b }), { refresh: ['me', 'ai'], done });

export function ProfileSettings() {
  const { me } = useSession(), save = useSave(), [name, setName] = useState(me.name), [tz, setTz] = useState(me.timezone);
  const zones = [...new Set(['UTC', me.timezone, ...Intl.supportedValuesOf('timeZone')])];
  const theme = (t: Me['theme']) => { applyTheme(t); save.mutate({ theme: t }); };
  return <>
    <Panel title="Profil"><form className="grid gap-4 p-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ name, timezone: tz }); }}>
      <Field label="Nom">{(p) => <Input {...p} required maxLength={100} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Adresse e-mail" hint="L’adresse sert d’identifiant et ne peut pas encore être changée ici.">{(p) => <Input {...p} readOnly value={me.email} />}</Field>
      <Field label="Fuseau horaire" hint="Utilisé pour le calendrier, les rappels et les automatisations.">{(p) => <Select {...p} value={tz} onChange={(e) => setTz(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</Select>}</Field>
      <Button type="submit" variant="primary" className="justify-self-start" busy={save.isPending}>Enregistrer</Button>
    </form></Panel>
    <Panel title="Apparence"><div className="grid gap-4 p-4"><Field label="Thème">{(p) => <Select {...p} value={me.theme} onChange={(e) => theme(e.target.value as Me['theme'])}><option value="system">Comme le système</option><option value="light">Clair</option><option value="dark">Sombre</option></Select>}</Field><p className="text-[13px] text-muted">UNIRA est disponible en français. D’autres langues ne sont pas encore traduites.</p></div></Panel>
  </>;
}
export function NotificationSettings() {
  const { me } = useSession(), save = useSave(), p = me.preferences, set = (x: Partial<Preferences>) => save.mutate({ preferences: { ...p, ...x } });
  return <Panel title="Notifications"><div className="divide-y divide-line px-4">
    <Switch label="Mentions" hint="Quand quelqu’un vous mentionne dans une conversation." checked={p.notifyMentions} disabled={save.isPending} onCheckedChange={(v) => set({ notifyMentions: v })} />
    <Switch label="Éléments importants" hint="Quand un élément important arrive." checked={p.notifyImportant} disabled={save.isPending} onCheckedChange={(v) => set({ notifyImportant: v })} />
    <Switch label="Notifications sur le téléphone" hint="Nécessite l’application mobile et votre accord sur l’appareil." checked={p.notifyPush} disabled={save.isPending} onCheckedChange={(v) => set({ notifyPush: v })} />
  </div></Panel>;
}

export function SecuritySettings() {
  const { me } = useSession(), { data, error } = useGet<SessionRow[]>('/auth/sessions'), [f, setF] = useState({ current: '', password: '' });
  const change = useAct(() => api('/auth/password', { body: f }), { refresh: ['auth'], done: 'Mot de passe changé, autres appareils déconnectés', onSuccess: () => setF({ current: '', password: '' }) });
  const revoke = useAct((id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }), { refresh: ['auth'], done: 'Appareil déconnecté' });
  const device = (s: SessionRow) => { if (s.client === 'mobile') return 'Application mobile'; const u = s.userAgent ?? ''; return `${/Edg\//.test(u) ? 'Edge' : /Firefox/.test(u) ? 'Firefox' : /Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Navigateur'}${/iPhone|iPad/.test(u) ? ' sur iOS' : /Android/.test(u) ? ' sur Android' : /Windows/.test(u) ? ' sur Windows' : /Mac/.test(u) ? ' sur macOS' : /Linux/.test(u) ? ' sur Linux' : ''}`; };
  return <>
    <Panel title="Mot de passe"><form className="grid gap-4 p-4" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
      <input type="text" name="username" autoComplete="username" defaultValue={me.email} hidden />
      <Field label="Mot de passe actuel">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />}</Field>
      <Field label="Nouveau mot de passe" hint="10 caractères au minimum.">{(p) => <Input {...p} type="password" required minLength={10} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />}</Field>
      <Button type="submit" variant="primary" className="justify-self-start" busy={change.isPending}>Changer le mot de passe</Button>
    </form></Panel>
    <Panel title="Appareils connectés">{error ? <Failure error={error} /> : !data ? <ListSkeleton rows={2} /> : <ul className="divide-y divide-line">{data.map((s) => <li key={s.id} className="flex items-center justify-between gap-4 px-4 py-3"><div className="min-w-0"><p className="text-sm font-medium">{device(s)}</p><p className="truncate font-mono text-[11px] text-faint">{s.ip ?? 'adresse inconnue'}, {ago(s.lastSeenAt)}</p></div>{s.id === me.sessionId ? <Badge>Cet appareil</Badge> : <Button size="sm" onClick={() => revoke.mutate(s.id)}>Déconnecter</Button>}</li>)}</ul>}</Panel>
  </>;
}

export function PrivacySettings() {
  const { me } = useSession(), save = useSave(), ai = useGet<AiStatus>('/ai/status').data, [open, setOpen] = useState(false), [password, setPassword] = useState('');
  const remove = useAct(() => api('/auth/me', { method: 'DELETE', body: { password } }), { onSuccess: () => location.assign('/login') });
  return <>
    <Panel title="Assistant"><div className="px-4"><Switch label="Autoriser l’assistant à lire mes contenus" hint="Les extraits utiles à chaque demande partent chez le fournisseur d’IA configuré. Retirer l’accord efface les vecteurs de recherche calculés." checked={me.aiConsent} disabled={save.isPending} onCheckedChange={(v) => save.mutate({ aiConsent: v })} /></div>
      {ai ? <dl className="grid grid-cols-2 gap-3 border-t border-line p-4 text-sm sm:grid-cols-4">{[['Modèle', ai.model ?? 'non configuré'], ['Demandes ce mois-ci', `${ai.usage.used}/${ai.usage.limit}`], ['Jetons lus', ai.usage.inputTokens.toLocaleString('fr-FR')], ['Jetons produits', ai.usage.outputTokens.toLocaleString('fr-FR')]].map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="font-mono text-xs break-all">{v}</dd></div>)}</dl> : null}</Panel>
    <Panel title="Vos données"><div className="grid gap-4 p-4 text-sm"><p className="text-muted">L’export contient votre compte, vos contenus synchronisés, vos tâches, vos conversations et votre activité, au format JSON. Les jetons d’accès n’y figurent pas.</p><a href="/api/auth/export" download className="u-tap inline-flex h-10 items-center justify-self-start rounded-lg border border-line-strong/60 px-4 font-medium hover:bg-hover">Télécharger mes données</a></div></Panel>
    <Panel title="Supprimer le compte"><div className="grid gap-4 p-4 text-sm"><p className="text-muted">Votre compte, vos connexions et vos contenus sont effacés définitivement.</p><Button variant="danger" className="justify-self-start" onClick={() => setOpen(true)}>Supprimer mon compte</Button></div></Panel>
    <Dialog open={open} onOpenChange={setOpen} title="Supprimer mon compte" description="Cette action est définitive. Exportez vos données avant si vous en avez besoin."><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); remove.mutate(); }}><Field label="Mot de passe">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field><div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Annuler</Button><Button type="submit" variant="danger" busy={remove.isPending}>Supprimer définitivement</Button></div></form></Dialog>
  </>;
}

export function OrganizationSettings() {
  const { org, can } = useSession(), [name, setName] = useState(org.name), [days, setDays] = useState(String(org.retentionDays)), [open, setOpen] = useState(false), [typed, setTyped] = useState(''), writable = can('org:update');
  const save = useAct((b: object) => api('/org', { method: 'PATCH', body: b }), { refresh: ['me', 'ai'], done: 'Modifications enregistrées' });
  const remove = useAct(() => api('/org', { method: 'DELETE', body: { name: typed } }), { onSuccess: () => location.assign('/dashboard') });
  return <>
    {writable ? null : <Notice>Seuls un propriétaire ou un administrateur peuvent modifier ces réglages.</Notice>}
    <Panel title="Organisation"><form className="grid gap-4 p-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ name, retentionDays: Number(days) }); }}>
      <Field label="Nom">{(p) => <Input {...p} required maxLength={100} disabled={!writable} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Conservation des contenus synchronisés (jours)" hint="Passé ce délai, UNIRA efface sa copie. L’original reste chez le fournisseur.">{(p) => <Input {...p} type="number" min={7} max={3650} required disabled={!writable} value={days} onChange={(e) => setDays(e.target.value)} />}</Field>
      {writable ? <Button type="submit" variant="primary" className="justify-self-start" busy={save.isPending}>Enregistrer</Button> : null}
    </form></Panel>
    <Panel title="Intelligence artificielle"><div className="px-4"><Switch label="Autoriser l’assistant dans l’organisation" hint="Chaque membre doit ensuite donner son propre accord." checked={org.aiEnabled} disabled={!writable || save.isPending} onCheckedChange={(v) => save.mutate({ aiEnabled: v })} /></div></Panel>
    {can('org:delete') ? <Panel title="Supprimer l’organisation"><div className="grid gap-4 p-4 text-sm"><p className="text-muted">Efface définitivement les membres, tâches, connexions et contenus de « {org.name} ».</p><Button variant="danger" className="justify-self-start" onClick={() => setOpen(true)}>Supprimer l’organisation</Button></div></Panel> : null}
    <Dialog open={open} onOpenChange={setOpen} title="Supprimer l’organisation" description={`Saisissez « ${org.name} » pour confirmer.`}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); remove.mutate(); }}><Field label="Nom de l’organisation">{(p) => <Input {...p} required autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />}</Field><div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Annuler</Button><Button type="submit" variant="danger" disabled={typed !== org.name} busy={remove.isPending}>Supprimer définitivement</Button></div></form></Dialog>
  </>;
}

export function BillingSettings() {
  const { can } = useSession(), url = useUrl(), { data: b, error, refetch } = useGet<Billing>('/billing'), owner = can('billing:manage');
  const go = useAct((path: { plan?: string }) => api<{ url: string }>(path.plan ? '/billing/checkout' : '/billing/portal', { body: path.plan ? path : {} }), { onSuccess: (r) => location.assign(r.url) });
  const back = url.get('checkout') === 'done';
  // L'abonnement n'est actif qu'une fois confirmé par Stripe côté serveur.
  useEffect(() => { if (!back) return; const t = setInterval(() => void refetch(), 4000), stop = setTimeout(() => clearInterval(t), 40_000); return () => { clearInterval(t); clearTimeout(stop); }; }, [back, refetch]);
  if (error) return <Failure error={error} retry={() => void refetch()} />;
  if (!b) return <ListSkeleton />;
  return <>
    {b.configured ? null : <Notice tone="warn">La facturation n’est pas configurée sur ce serveur : aucun paiement n’est possible. L’organisation utilise l’offre Free.</Notice>}
    {back && b.plan === 'free' ? <Notice>En attente de la confirmation de Stripe.</Notice> : null}
    <Panel title="Offre actuelle" action={owner && b.hasCustomer ? <Button size="sm" busy={go.isPending} onClick={() => go.mutate({})}>Gérer la facturation</Button> : null}><div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 p-4"><span className="u-title text-xl">{b.plans.find((p) => p.id === b.plan)?.name}</span>{b.status === 'past_due' ? <Status tone="bad">Paiement en retard</Status> : null}{b.currentPeriodEnd ? <span className="text-sm text-muted">{b.cancelAtPeriodEnd ? 'Se termine' : 'Se renouvelle'} le {fmt(b.currentPeriodEnd, { dateStyle: 'long' })}, {b.seats} place{b.seats > 1 ? 's' : ''}</span> : null}</div></Panel>
    <Panel title="Offres"><Table head={['Offre', 'Places', 'Sources', 'IA par mois', 'Prix par place', '']}>{b.plans.map((p) => (
      <tr key={p.id}><td><span className="font-medium">{p.name}</span><span className="block max-w-48 text-[13px] text-muted">{p.summary}</span></td>{[p.seats, p.integrations, p.aiRequests].map((n, i) => <td key={i} className="font-mono text-xs">{p.id === 'enterprise' ? 'sur mesure' : n.toLocaleString('fr-FR')}</td>)}
        <td className="font-mono text-xs">{p.id === 'free' ? 'gratuit' : p.price?.amount != null ? `${money(p.price.amount, p.price.currency)}${p.price.interval === 'month' ? ' / mois' : p.price.interval === 'year' ? ' / an' : ''}` : p.id === 'enterprise' ? 'sur devis' : 'non défini'}</td>
        <td className="text-right">{p.id === b.plan ? <Badge accent>Actuelle</Badge> : owner && p.available && b.plan === 'free' ? <Button size="sm" busy={go.isPending && go.variables?.plan === p.id} onClick={() => go.mutate({ plan: p.id })}>Choisir {p.name}</Button> : null}</td></tr>))}</Table></Panel>
    {owner ? <Panel title="Factures">{b.invoices.length ? <Table head={['Date', 'Numéro', 'Montant', 'État', '']}>{b.invoices.map((i) => <tr key={i.id}><td className="font-mono text-xs">{fmt(i.issuedAt, { day: 'numeric', month: 'short', year: 'numeric' })}</td><td>{i.number ?? 'Sans numéro'}</td><td className="font-mono text-xs">{money(i.amountDue, i.currency)}</td><td>{({ paid: 'Payée', open: 'À payer', void: 'Annulée', uncollectible: 'Impayée' } as Record<string, string>)[i.status] ?? i.status}</td><td className="text-right">{i.hostedUrl?.startsWith('https://') ? <a className="underline underline-offset-4" href={i.hostedUrl} target="_blank" rel="noopener noreferrer">Voir la facture</a> : null}</td></tr>)}</Table> : <p className="p-4 text-sm text-muted">Aucune facture.</p>}</Panel> : null}
  </>;
}
