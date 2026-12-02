'use client';
import { providerName, refLink, safeUrl, shortDate, type AiSource, type AiStatus } from '@unira/client';
import { Button, Drawer, IconButton, Loader, Notice, useToast } from '@unira/ui';
import { ListChecks, Plus, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { api, useAct, useGet, useSession } from '@/lib/api';

export type Subject = { type: 'email' | 'channel' | 'event' | 'day'; id?: string; integrationId?: string; label: string };
const Ctx = createContext<{ visible: boolean; toggle: () => void; open: () => void; focus: (s: Subject | null) => void }>({ visible: false, toggle() {}, open() {}, focus() {} });
export const useAside = () => useContext(Ctx);
/** La page annonce ce que l'utilisateur regarde : le panneau s'y adapte. */
export function useSubject(s: Subject | null) {
  const { focus } = useAside();
  const key = s ? JSON.stringify(s) : '';
  useEffect(() => { focus(key ? (JSON.parse(key) as Subject) : null); return () => focus(null); }, [key, focus]);
}
const wide = '(min-width: 1280px)';
const useWide = () => useSyncExternalStore((f) => { const m = matchMedia(wide); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(wide).matches, () => false);

export function AsideProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false), [subject, focus] = useState<Subject | null>(null), big = useWide(), path = usePathname();
  const value = useMemo(() => ({ visible, toggle: () => setVisible((v) => !v), open: () => setVisible(true), focus }), [visible]);
  const current = useMemo<Subject>(() => subject ?? { type: 'day', label: 'Votre journée' }, [subject]);
  useEffect(() => { if (!matchMedia(wide).matches) setVisible(false); }, [path]);
  const panel = <AsidePanel key={JSON.stringify(current)} subject={current} close={() => setVisible(false)} />;
  return (
    <Ctx value={value}>
      <div className="flex">
        <div className="min-w-0 flex-1">{children}</div>
        {visible && big ? <aside aria-label="Assistant contextuel" className="h-dvh w-88 shrink-0 border-l border-line">{panel}</aside> : null}
      </div>
      {big ? null : <Drawer open={visible} onOpenChange={setVisible} title="Assistant contextuel">{panel}</Drawer>}
    </Ctx>
  );
}

/** Réponse de l'IA : texte brut, renvois [n] reliés aux sources vérifiées par le serveur. */
export function Cited({ text, sources }: { text: string; sources: AiSource[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 text-sm leading-relaxed">
      <p className="whitespace-pre-wrap break-words">{text.split(/(\[\d+\])/g).map((part, i) => { const n = /^\[(\d+)\]$/.exec(part)?.[1]; return n ? <sup key={i} className="px-0.5 font-mono text-[11px] text-accent-text">{n}</sup> : part; })}</p>
      {sources.length ? <ul className="grid grid-cols-1 gap-1 border-t border-line pt-3">{sources.map((s) => <SourceLink key={s.n} s={s} />)}</ul> : <p className="border-t border-line pt-3 text-[13px] text-muted">Aucune source citée : à vérifier avant usage.</p>}
    </div>
  );
}
function SourceLink({ s }: { s: AiSource }) {
  const { tz } = useSession(), inner = refLink(s.refType, s.refId), url = safeUrl(s.url);
  const body = <><span className="font-mono text-[11px] text-accent-text">{s.n}</span><span className="min-w-0 flex-1 truncate">{s.title || '(sans titre)'}</span><span className="text-xs text-faint">{providerName(s.provider)}</span><span className="font-mono text-[11px] text-faint">{shortDate(s.date, tz)}</span></>;
  const c = 'u-tap -mx-2 flex items-baseline gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-hover';
  return <li>{inner ? <Link className={c} href={inner}>{body}</Link> : url ? <a className={c} href={url} target="_blank" rel="noopener noreferrer">{body}</a> : <span className={c}>{body}</span>}</li>;
}

/** Dit précisément pourquoi l'assistant est indisponible, et comment y remédier. */
export function AiGate({ children }: { children: ReactNode }) {
  const { can } = useSession(), { data, error } = useGet<AiStatus>('/ai/status');
  const consent = useAct(() => api('/auth/me', { method: 'PATCH', body: { aiConsent: true } }), { refresh: ['ai', 'me'], done: 'Assistant activé' });
  if (error) return <Notice tone="bad">{error.message}</Notice>;
  if (!data) return <Loader className="size-7" />;
  if (!can('ai:use')) return <Notice>Votre rôle ne donne pas accès à l’assistant.</Notice>;
  if (!data.configured) return <Notice>L’assistant n’est pas configuré : aucune clé de fournisseur d’IA n’est renseignée sur ce serveur. La recherche reste disponible.</Notice>;
  if (!data.orgEnabled) return <Notice>Un administrateur a désactivé l’IA pour cette organisation.</Notice>;
  if (!data.consent) return <div className="grid gap-3 text-sm"><p>Pour répondre, l’assistant envoie à son fournisseur d’IA (<span className="font-mono text-xs">{data.model}</span>) des extraits de vos messages, réunions et documents liés à votre demande.</p><p className="text-muted">Vous pouvez revenir sur ce choix dans les réglages de confidentialité.</p><Button variant="primary" busy={consent.isPending} onClick={() => consent.mutate()}>Activer l’assistant</Button></div>;
  return children;
}

type Suggested = { title: string; dueAt: string | null; source: AiSource };
function AsidePanel({ subject, close }: { subject: Subject; close: () => void }) {
  const toast = useToast(), { tz } = useSession();
  const { label: _, ...body } = subject;
  const summary = useAct(() => api<{ text: string; sources: AiSource[] }>('/ai/summarize', { body }), { refresh: ['ai'] });
  const found = useAct(() => api<{ tasks: Suggested[] }>('/ai/tasks', { body }), { refresh: ['ai'] });
  const [added, setAdded] = useState<number[]>([]);
  const add = useAct(({ t }: { t: Suggested; n: number }) => api('/tasks', { body: { title: t.title, dueAt: t.dueAt, sourceUrl: safeUrl(t.source.url) ?? null, sourceLabel: t.source.title.slice(0, 200) } }), { refresh: ['tasks', 'dashboard'], onSuccess: (_r, { n }) => { setAdded((a) => [...a, n]); toast('Tâche ajoutée'); } });
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-2 pl-4"><h2 className="u-title min-w-0 truncate text-[15px]">{subject.label}</h2><IconButton label="Fermer le panneau" onClick={close}><X /></IconButton></header>
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <AiGate>
          <div className="grid gap-2">
            <Button busy={summary.isPending} onClick={() => summary.mutate()}><Sparkles className="size-4" />{subject.type === 'event' ? 'Préparer la réunion' : subject.type === 'day' ? 'Résumer ma journée' : 'Résumer'}</Button>
            <Button busy={found.isPending} onClick={() => { setAdded([]); found.mutate(); }}><ListChecks className="size-4" />Proposer des tâches</Button>
          </div>
          {summary.data ? <Cited {...summary.data} /> : null}
          {found.data ? (found.data.tasks.length ? <ul className="divide-y divide-line border-y border-line">{found.data.tasks.map((t, n) => (
            <li key={n} className="flex items-start gap-2 py-2.5 text-sm"><span className="flex-1">{t.title}<span className="mt-0.5 block text-xs text-faint">{t.source.title}{t.dueAt ? `, échéance ${shortDate(t.dueAt, tz)}` : ''}</span></span>
              <Button size="sm" disabled={added.includes(n)} onClick={() => add.mutate({ t, n })}>{added.includes(n) ? 'Ajoutée' : <><Plus className="size-3.5" />Ajouter</>}</Button></li>))}</ul> : <p className="text-sm text-muted">Aucune action trouvée dans ces contenus.</p>) : null}
        </AiGate>
        <p className="text-[13px]"><Link href="/assistant" className="text-muted underline decoration-line-strong underline-offset-4 hover:text-text">Poser une question à l’assistant</Link></p>
      </div>
    </div>
  );
}
