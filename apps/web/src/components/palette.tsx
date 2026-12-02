'use client';
import { providerName, refLink, safeUrl, shortDate, type Hit } from '@unira/client';
import { Loader } from '@unira/ui';
import { Command } from 'cmdk';
import { CalendarPlus, ListPlus, PenLine, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { useGet, useSession } from '@/lib/api';
import { ProviderIcon } from './provider-icon';
import { nav } from './shell';

const item = 'flex h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm outline-none data-[selected=true]:bg-hover [&_svg]:size-4';
const group = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-faint';
export function Palette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [text, setText] = useState(''), q = useDeferredValue(text.trim()), router = useRouter(), { tz } = useSession();
  const found = useGet<{ hits: Hit[] }>('/search', { q, limit: 8 }, { enabled: open && q.length > 1 });
  const go = (href: string) => { onOpenChange(false); setText(''); router.push(href); };
  const pick = (h: Hit) => { const inner = refLink(h.refType, h.refId), url = safeUrl(h.url); if (inner) go(inner); else if (url) { window.open(url, '_blank', 'noopener,noreferrer'); onOpenChange(false); } else go(`/search?q=${encodeURIComponent(q)}`); };
  const has = (label: string) => label.toLowerCase().includes(text.toLowerCase());
  const actions = [{ href: '/mail?compose=new', label: 'Écrire un e-mail', icon: PenLine }, { href: '/calendar?new=1', label: 'Créer un événement', icon: CalendarPlus }, { href: '/workspace?tab=tasks&new=1', label: 'Ajouter une tâche', icon: ListPlus }].filter((a) => has(a.label));
  const pages = nav.filter((n) => has(n.label));
  return (
    <Command.Dialog open={open} onOpenChange={onOpenChange} label="Recherche et commandes" shouldFilter={false} overlayClassName="u-fade fixed inset-0 z-40 bg-[#111318]/45" contentClassName="u-pop fixed inset-x-3 top-[10dvh] z-50 mx-auto max-w-xl overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-3 border-b border-line px-4"><Search className="size-4 text-faint" /><Command.Input value={text} onValueChange={setText} placeholder="Rechercher un message, un document, une page…" className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-faint" />{found.isFetching ? <Loader className="size-5 text-faint" /> : null}</div>
      <Command.List className="max-h-[60dvh] overflow-y-auto overscroll-contain p-2">
        <Command.Empty className="px-3 py-8 text-sm text-muted">Aucun résultat pour « {text} ».</Command.Empty>
        {q.length > 1 ? <Command.Item value="tout" className={item} onSelect={() => go(`/search?q=${encodeURIComponent(q)}`)}><Search /><span className="truncate">Rechercher « {q} » partout</span></Command.Item> : null}
        {found.data?.hits.length ? <Command.Group heading="Dans vos sources" className={group}>{found.data.hits.map((h) => <Command.Item key={h.id} value={h.id} className={item} onSelect={() => pick(h)}><ProviderIcon id={h.provider} className="size-7" /><span className="min-w-0 flex-1 truncate">{h.title || h.excerpt}</span><span className="sr-only">{providerName(h.provider)}</span><span className="font-mono text-[11px] text-faint">{shortDate(h.occurredAt, tz)}</span></Command.Item>)}</Command.Group> : null}
        {actions.length ? <Command.Group heading="Actions" className={group}>{actions.map((a) => <Command.Item key={a.href} value={a.href} className={item} onSelect={() => go(a.href)}><a.icon />{a.label}</Command.Item>)}</Command.Group> : null}
        {pages.length ? <Command.Group heading="Pages" className={group}>{pages.map((n) => <Command.Item key={n.href} value={n.href} className={item} onSelect={() => go(n.href)}><n.icon />{n.label}</Command.Item>)}</Command.Group> : null}
      </Command.List>
    </Command.Dialog>
  );
}
