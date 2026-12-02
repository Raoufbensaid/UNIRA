'use client';
import { useQueryClient } from '@tanstack/react-query';
import { SLOGAN } from '@unira/brand';
import { connectLive, ago, type Integration, type Notice } from '@unira/client';
import { Avatar, Button, Drawer, Empty, Failure, IconButton, Input, Kbd, Loader, Logo, Mark, Menu, MenuItem, MenuLabel, MenuSeparator, Tooltip, cx, useToast, initials } from '@unira/ui';
import { Bell, Calendar, Check, FolderOpen, Inbox, LayoutDashboard, LogOut, Mail, Menu as MenuIcon, MessageSquare, PanelLeft, Plug, RefreshCw, Search, Settings, Sparkles, Users, Workflow, type LucideIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api, applyTheme, switchOrg, useAct, useGet, useMe, useSession } from '@/lib/api';
import { AsideProvider, useAside } from './aside';

const Palette = dynamic(() => import('./palette').then((m) => m.Palette), { ssr: false });
export const nav: { href: string; label: string; icon: LucideIcon; group: number }[] = [
  { href: '/dashboard', label: 'Tableau de bord', icon: LayoutDashboard, group: 0 }, { href: '/inbox', label: 'Boîte unifiée', icon: Inbox, group: 0 },
  { href: '/mail', label: 'E-mail', icon: Mail, group: 1 }, { href: '/chat', label: 'Messagerie', icon: MessageSquare, group: 1 }, { href: '/calendar', label: 'Calendrier', icon: Calendar, group: 1 }, { href: '/workspace', label: 'Espace de travail', icon: FolderOpen, group: 1 },
  { href: '/search', label: 'Recherche', icon: Search, group: 2 }, { href: '/assistant', label: 'Assistant', icon: Sparkles, group: 2 }, { href: '/automations', label: 'Automatisations', icon: Workflow, group: 2 },
  { href: '/integrations', label: 'Intégrations', icon: Plug, group: 3 }, { href: '/team', label: 'Équipe', icon: Users, group: 3 }, { href: '/settings', label: 'Réglages', icon: Settings, group: 3 },
];

/** Signaux en direct : chaque type rafraîchit les données concernées. */
function useRealtime(enabled: boolean) {
  const client = useQueryClient(), toast = useToast();
  useEffect(() => {
    if (!enabled) return;
    return connectLive({ ticket: () => api('/auth/ws-ticket', { body: {} }), fallbackUrl: location.hostname === 'localhost' ? 'ws://localhost:4000/ws' : `wss://${location.host}/ws`, refresh: (k) => void client.invalidateQueries({ queryKey: [k] }), notice: toast });
  }, [enabled, client, toast]);
}

function NavList({ compact, onGo }: { compact?: boolean; onGo?: () => void }) {
  const path = usePathname();
  const unread = useGet<{ counts: { unread: number } }>('/inbox', { limit: 1 }).data?.counts.unread;
  return (
    <nav aria-label="Navigation principale" className="grid gap-0.5 px-2">
      {nav.map((n, i) => {
        const on = path === n.href || path.startsWith(`${n.href}/`);
        const item = (
          <Link href={n.href} onClick={onGo} aria-current={on ? 'page' : undefined} aria-label={compact ? n.label : undefined} className={cx('u-tap relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm max-lg:h-11', on ? 'bg-hover font-medium' : 'text-muted hover:bg-hover hover:text-text', compact && 'justify-center px-0')}>
            {/* Lame d'accent du symbole : repère de la page active. */}
            {on ? <svg aria-hidden viewBox="72 18 30 48" className="absolute top-1/2 -left-0.5 h-4 w-2.5 -translate-y-1/2"><path d="M72 18H102V66L72 52V18Z" fill="var(--u-accent)" /></svg> : null}
            <n.icon className="size-[18px] shrink-0" strokeWidth={1.75} />
            {compact ? null : <span className="truncate">{n.label}</span>}
            {!compact && n.href === '/inbox' && unread ? <span className="ml-auto font-mono text-[11px] text-faint">{unread > 999 ? '999+' : unread}</span> : null}
          </Link>
        );
        return <div key={n.href} className={i && nav[i - 1]!.group !== n.group ? 'mt-4' : undefined}>{compact ? <Tooltip label={n.label}><span className="block">{item}</span></Tooltip> : item}</div>;
      })}
    </nav>
  );
}

function SyncState() {
  const { data } = useGet<Integration[]>('/integrations');
  if (!data) return null;
  const broken = data.filter((i) => i.status !== 'CONNECTED').length, last = data.flatMap((i) => i.lastSyncAt ?? []).sort().at(-1) ?? null;
  return (
    <Link href="/integrations" className={cx('u-tap hidden h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[13px] whitespace-nowrap hover:bg-hover sm:flex', broken ? 'text-danger' : 'text-muted')}>
      <RefreshCw className="size-4" />{!data.length ? 'Aucune source' : broken ? `${broken} source${broken > 1 ? 's' : ''} à vérifier` : <span className="font-mono text-xs">{ago(last)}</span>}
    </Link>
  );
}
function Notifications() {
  const [open, setOpen] = useState(false), router = useRouter();
  const { data, error } = useGet<{ items: Notice[]; unread: number }>('/notifications');
  const read = useAct((id?: string) => api('/notifications/read', { body: id ? { id } : {} }), { refresh: ['notifications'] });
  return (
    <>
      <span className="relative">
        <IconButton label={data?.unread ? `Notifications, ${data.unread} non lues` : 'Notifications'} onClick={() => setOpen(true)}><Bell /></IconButton>
        {data?.unread ? <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent ring-2 ring-canvas" /> : null}
      </span>
      <Drawer open={open} onOpenChange={setOpen} title="Notifications">
        <header className="flex h-14 items-center justify-between border-b border-line px-4"><h2 className="u-title">Notifications</h2>{data?.unread ? <Button size="sm" variant="ghost" onClick={() => read.mutate(undefined)}><Check className="size-4" />Tout marquer lu</Button> : null}</header>
        <div className="flex-1 overflow-y-auto">
          {error ? <Failure error={error} /> : !data?.items.length ? <Empty title="Rien à signaler">Les mentions, rappels et automatisations apparaîtront ici.</Empty> : (
            <ul className="divide-y divide-line">{data.items.map((n) => (
              <li key={n.id}><button type="button" className="u-tap grid w-full gap-1 px-4 py-3 text-left hover:bg-hover" onClick={() => { if (!n.readAt) read.mutate(n.id); setOpen(false); if (n.link?.startsWith('/')) router.push(n.link); }}>
                <span className={cx('text-sm break-words', !n.readAt && 'font-medium')}>{n.readAt ? null : <span className="mr-2 inline-block size-1.5 rounded-full bg-accent align-middle"><span className="sr-only">Non lue</span></span>}{n.title}</span>
                {n.body ? <span className="text-[13px] whitespace-pre-line text-muted">{n.body}</span> : null}<span className="font-mono text-[11px] text-faint">{ago(n.createdAt)}</span>
              </button></li>))}</ul>
          )}
        </div>
      </Drawer>
    </>
  );
}
function Account() {
  const { me, org } = useSession(), router = useRouter();
  return (
    <Menu trigger={<button type="button" aria-label={`${initials(me.name)}, Compte et organisation`} className="u-tap rounded-full"><Avatar name={me.name} /></button>}>
      <MenuLabel>{me.name}<br />{me.email}</MenuLabel>
      <MenuItem onSelect={() => router.push('/settings')}><Settings />Réglages</MenuItem>
      <MenuSeparator />
      <MenuLabel>Organisation</MenuLabel>
      {me.organizations.map((o) => <MenuItem key={o.id} onSelect={() => o.id !== org.id && switchOrg(o.id)}><span className="size-4">{o.id === org.id ? <Check /> : null}</span><span className="truncate">{o.name}</span></MenuItem>)}
      <MenuSeparator />
      <MenuItem onSelect={() => void api('/auth/logout', { body: {} }).finally(() => location.assign('/login'))}><LogOut />Se déconnecter</MenuItem>
    </Menu>
  );
}
function AsideToggle() {
  const { toggle, visible } = useAside();
  return <IconButton label="Assistant contextuel" active={visible} onClick={toggle}><Sparkles /></IconButton>;
}

function Frame({ children }: { children: ReactNode }) {
  const [compact, setCompact] = useState(false), [menu, setMenu] = useState(false), [palette, setPalette] = useState<boolean | null>(null);
  useEffect(() => { setCompact(localStorage.getItem('unira-nav') === 'compact'); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); } };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  useRealtime(true);
  return (
    <div className="flex h-dvh overflow-hidden">
      <a href="#contenu" className="sr-only z-50 rounded-lg bg-inverse px-4 py-2 text-inverse-text focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Aller au contenu</a>
      <aside className={cx('hidden shrink-0 flex-col overflow-y-auto border-r border-line pb-3 lg:flex', compact ? 'w-16' : 'w-60')}>
        <Link href="/dashboard" aria-label="UNIRA, tableau de bord" className={cx('flex h-14 shrink-0 items-center', compact ? 'justify-center' : 'px-4')}>{compact ? <Mark className="size-6" /> : <Logo className="h-7 w-auto" />}</Link>
        <div className="mt-2 flex-1"><NavList compact={compact} /></div>
        <IconButton className="mt-3 ml-3.5" label={compact ? 'Déplier la navigation' : 'Replier la navigation'} aria-expanded={!compact} onClick={() => { setCompact(!compact); localStorage.setItem('unira-nav', compact ? 'full' : 'compact'); }}><PanelLeft /></IconButton>
      </aside>
      <Drawer open={menu} onOpenChange={setMenu} title="Navigation" side="left"><Logo className="m-4 h-7 w-auto self-start" /><div className="overflow-y-auto pb-6"><NavList onGo={() => setMenu(false)} /></div></Drawer>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line px-3 sm:px-4">
          <IconButton label="Ouvrir la navigation" className="lg:hidden" onClick={() => setMenu(true)}><MenuIcon /></IconButton>
          <button type="button" onClick={() => setPalette(true)} className="u-tap mr-auto flex h-9 w-full max-w-md items-center gap-2.5 rounded-lg border border-line bg-surface px-3 text-sm text-faint hover:border-line-strong">
            <Search className="size-4" /><span className="truncate">Rechercher partout</span><span className="ml-auto hidden gap-1 sm:flex"><Kbd>Ctrl K</Kbd></span>
          </button>
          <SyncState /><AsideToggle /><Notifications /><span className="ml-1 flex"><Account /></span>
        </header>
        <div className="flex min-h-0 flex-1">{children}</div>
      </div>
      {palette !== null ? <Palette open={palette} onOpenChange={setPalette} /> : null}
    </div>
  );
}

function FirstOrg() {
  const [name, setName] = useState('');
  const create = useAct((n: string) => api<{ id: string }>('/org', { body: { name: n } }), { onSuccess: (r) => switchOrg(r.id) });
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 px-6">
      <Mark className="size-10" /><h1 className="u-title text-2xl">Créez votre organisation</h1><p className="text-muted">Vous n’appartenez à aucune organisation pour le moment. {SLOGAN}</p>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); create.mutate(name); }}><Input aria-label="Nom de l’organisation" placeholder="Nom de l’organisation" required value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" variant="primary" busy={create.isPending}>Créer l’organisation</Button></form>
    </main>
  );
}
export function Shell({ children }: { children: ReactNode }) {
  const me = useMe();
  useEffect(() => { if (me.data && !me.data.verified) location.assign('/verify'); }, [me.data]);
  const theme = me.data?.theme;
  useEffect(() => {
    if (!theme) return;
    const m = matchMedia('(prefers-color-scheme: dark)'), apply = () => applyTheme(theme);
    apply(); m.addEventListener('change', apply);
    return () => m.removeEventListener('change', apply);
  }, [theme]);
  if (me.error) return <Failure error={me.error} retry={() => void me.refetch()} />;
  if (!me.data?.verified) return <div className="grid h-dvh place-items-center"><Loader className="size-12" /></div>;
  if (!me.data.organizations.length) return <FirstOrg />;
  return <AsideProvider><Frame>{children}</Frame></AsideProvider>;
}
