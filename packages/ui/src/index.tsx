'use client';
import { ACCENT_BLADE, WORDMARK_STROKE, layouts, symbolPaths, wordmarkPaths } from '@unira/brand';
import { Check, X } from 'lucide-react';
import { Dialog as D, DropdownMenu as M, Switch as S, Tooltip as Tip } from 'radix-ui';
import { createContext, useCallback, useContext, useId, useMemo, useState, type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ── Marque : tracés officiels uniquement ──
export const Mark = ({ className, title }: { className?: string; title?: string }) => (
  <svg viewBox="0 0 120 120" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
    {symbolPaths.map((d, i) => <path key={d} d={d} fill={i === ACCENT_BLADE ? 'var(--u-accent)' : 'currentColor'} />)}
  </svg>
);
export const Logo = ({ className }: { className?: string }) => {
  const { width, height, symbol, wordmark } = layouts.horizontal;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} role="img" aria-label="UNIRA" fill="none">
      <g transform={`translate(${symbol.x}, ${symbol.y}) scale(${symbol.scale})`}>{symbolPaths.map((d, i) => <path key={d} d={d} fill={i === ACCENT_BLADE ? 'var(--u-accent)' : 'currentColor'} />)}</g>
      <g transform={`translate(${wordmark.x}, ${wordmark.y}) scale(${wordmark.scale})`}>{wordmarkPaths.map((d) => <path key={d} d={d} stroke="currentColor" strokeWidth={WORDMARK_STROKE} strokeLinecap="square" strokeLinejoin="miter" />)}</g>
    </svg>
  );
};
/** Attente : les quatre lames s'allument tour à tour. */
export const Loader = ({ label = 'Chargement', className }: { label?: string; className?: string }) => (
  <span role="status" className={cx('inline-flex', className)}>
    <svg viewBox="0 0 120 120" className="size-full" aria-hidden>{symbolPaths.map((d, i) => <path key={d} d={d} fill="currentColor" className="u-blade" style={{ animationDelay: `${i * 160}ms` }} />)}</svg>
    <span className="sr-only">{label}</span>
  </span>
);

// ── Actions ──
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const look: Record<Variant, string> = {
  primary: 'bg-inverse text-inverse-text hover:opacity-85', secondary: 'border border-line-strong/60 bg-surface hover:bg-hover',
  ghost: 'hover:bg-hover', danger: 'border border-danger/40 text-danger hover:bg-danger/10',
};
export function Button({ variant = 'secondary', size = 'md', busy, className, children, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={disabled || busy} aria-busy={busy || undefined} className={cx('u-tap inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap disabled:pointer-events-none disabled:opacity-50', size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm', look[variant], className)}>
      {busy ? <Loader className="size-4" /> : null}{children}
    </button>
  );
}
export function IconButton({ label, className, children, active, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <Tooltip label={label}>
      <button type="button" {...p} aria-label={label} aria-pressed={active} className={cx('u-tap inline-grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-text disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[18px]', active && 'text-accent-text', className)}>{children}</button>
    </Tooltip>
  );
}
export const Tooltip = ({ label, children }: { label: string; children: ReactNode }) => (
  <Tip.Root delayDuration={400}>
    <Tip.Trigger asChild>{children}</Tip.Trigger>
    <Tip.Portal><Tip.Content sideOffset={6} className="z-50 rounded-md bg-inverse px-2 py-1 text-xs text-inverse-text">{label}</Tip.Content></Tip.Portal>
  </Tip.Root>
);
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[11px] text-faint">{children}</kbd>;

// ── Champs ──
const width = (c?: string) => (/(^|\s)w-/.test(c ?? '') ? null : 'w-full');
const field = 'rounded-lg border border-line-strong/60 bg-surface px-3 text-[15px] placeholder:text-faint md:text-sm aria-invalid:border-danger';
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(field, width(className), 'h-10', className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(field, width(className), /min-h-/.test(className ?? '') ? 'py-2 leading-relaxed' : 'min-h-24 py-2 leading-relaxed', className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(field, width(className), 'u-select h-10 pr-9', className)} />;
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
      {children({ id, ...(hint || error ? { 'aria-describedby': `${id}-d` } : {}), ...(error ? { 'aria-invalid': true as const } : {}) })}
      {hint || error ? <p id={`${id}-d`} role={error ? 'alert' : undefined} className={cx('text-[13px]', error ? 'text-danger' : 'text-muted')}>{error ?? hint}</p> : null}
    </div>
  );
}
export function Switch({ label, hint, ...p }: ComponentProps<typeof S.Root> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <label htmlFor={id} className="text-sm"><span className="font-medium">{label}</span>{hint ? <span className="mt-0.5 block text-[13px] text-muted">{hint}</span> : null}</label>
      <S.Root id={id} {...p} className="u-tap mt-0.5 h-6 w-10 shrink-0 rounded-full bg-line-strong data-[state=checked]:bg-accent disabled:opacity-50"><S.Thumb className="u-tap block size-5 translate-x-0.5 rounded-full bg-white data-[state=checked]:translate-x-[18px]" /></S.Root>
    </div>
  );
}
export function Checkbox({ checked, onChange, label, className }: { checked: boolean; onChange: (v: boolean) => void; label: string; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} onClick={(e) => { e.stopPropagation(); onChange(!checked); }} className={cx('u-hit u-tap grid size-[18px] shrink-0 place-items-center rounded-[5px] border', checked ? 'border-inverse bg-inverse text-inverse-text' : 'border-line-strong hover:border-text', className)}>
      {checked ? <Check className="size-3" strokeWidth={3} /> : null}
    </button>
  );
}

// ── Surfaces ──
const overlay = 'u-fade fixed inset-0 z-40 bg-[#111318]/45';
export function Dialog({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className={overlay} />
        <D.Content aria-describedby={description ? undefined : ''} className={cx('u-pop fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-surface p-5 sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100vw-3rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-6', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
          <div className="mb-5 flex items-start justify-between gap-4">
            <div><D.Title className="u-title text-lg">{title}</D.Title>{description ? <D.Description className="mt-1 text-sm text-muted">{description}</D.Description> : null}</div>
            <D.Close asChild><button type="button" aria-label="Fermer" className="u-tap -m-1 grid size-9 place-items-center rounded-lg text-muted hover:bg-hover"><X className="size-[18px]" /></button></D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
export const Drawer = ({ open, onOpenChange, title, children, side = 'right' }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; children: ReactNode; side?: 'left' | 'right' }) => (
  <D.Root open={open} onOpenChange={onOpenChange}>
    <D.Portal>
      <D.Overlay className={overlay} />
      <D.Content aria-describedby="" className={cx('fixed inset-y-0 z-50 flex w-[min(24rem,calc(100vw-3rem))] flex-col overscroll-contain border-line bg-canvas', side === 'left' ? 'u-from-left left-0 border-r' : 'u-from-right right-0 border-l')}>
        <D.Title className="sr-only">{title}</D.Title>{children}
      </D.Content>
    </D.Portal>
  </D.Root>
);
export const Menu = ({ trigger, children, align = 'end' }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end' }) => (
  <M.Root><M.Trigger asChild>{trigger}</M.Trigger><M.Portal><M.Content align={align} sideOffset={6} className="u-fade z-50 min-w-52 rounded-xl border border-line bg-surface p-1.5 shadow-[0_8px_24px_-12px_rgb(17_19_24/0.35)]">{children}</M.Content></M.Portal></M.Root>
);
export const MenuItem = ({ children, danger, ...p }: ComponentProps<typeof M.Item> & { danger?: boolean }) => <M.Item {...p} className={cx('flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-[disabled]:opacity-45 data-[highlighted]:bg-hover [&_svg]:size-4', danger && 'text-danger')}>{children}</M.Item>;
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2.5 py-1.5 text-xs text-faint">{children}</M.Label>;
export const MenuSeparator = () => <M.Separator className="my-1.5 h-px bg-line" />;

/** Choix d'une vue : ces onglets filtrent la page, ils n'ont pas de panneau associé. */
export function Tabs<V extends string>({ value, onChange, items, label }: { value: V; onChange: (v: V) => void; items: { id: V; label: string; count?: number }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
      {items.map((i) => (
        <button key={i.id} type="button" aria-pressed={i.id === value} onClick={() => onChange(i.id)} className="u-tap flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:text-text aria-pressed:bg-hover aria-pressed:font-medium aria-pressed:text-text">
          {i.label}{i.count ? <span className="font-mono text-[11px] text-faint">{i.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
export const Panel = ({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('min-w-0 rounded-xl border border-line bg-surface', className)}>
    {title ? <header className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-1.5"><h2 className="u-title text-[15px]">{title}</h2>{action}</header> : null}
    {children}
  </section>
);
export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div tabIndex={0} role="group" aria-label="Tableau, défilement horizontal" className="relative overflow-x-auto"><table className="w-full min-w-[34rem] text-left text-sm"><thead><tr className="border-b border-line text-[13px] text-muted">{head.map((h, i) => <th key={h || i} scope="col" className="px-4 py-2.5 font-medium">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead><tbody className="divide-y divide-line [&_td]:px-4 [&_td]:py-3">{children}</tbody></table></div>
);

// ── Informations ──
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
export const Avatar = ({ name, className }: { name: string; className?: string }) => <span aria-hidden className={cx('grid size-8 shrink-0 place-items-center rounded-full bg-hover text-xs font-semibold text-muted select-none', className)}>{initials(name)}</span>;
const tones = { ok: 'text-success', warn: 'text-warning', bad: 'text-danger', idle: 'text-faint' };
export const Status = ({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) => <span className={cx('inline-flex items-center gap-1.5 text-[13px]', tones[tone])}><span aria-hidden className="size-1.5 rounded-full bg-current" />{children}</span>;
export const Badge = ({ children, accent }: { children: ReactNode; accent?: boolean }) => <span className={cx('inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', accent ? 'bg-accent-soft text-accent-text' : 'bg-hover text-muted')}>{children}</span>;
export const Skeleton = ({ className }: { className?: string }) => <span aria-hidden className={cx('u-skeleton block rounded-md bg-hover', className)} />;
export const ListSkeleton = ({ rows = 6 }: { rows?: number }) => <div role="status" aria-label="Chargement" className="divide-y divide-line">{Array.from({ length: rows }, (_, i) => <div key={i} className="flex gap-3 px-4 py-3.5"><Skeleton className="size-8 rounded-lg" /><div className="grid flex-1 gap-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-4/5" /></div></div>)}</div>;
export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="mx-auto flex max-w-sm flex-col items-start gap-3 px-6 py-14"><Mark className="size-9 text-line-strong" /><h3 className="u-title mt-2 text-base">{title}</h3>{children ? <div className="text-sm text-pretty text-muted">{children}</div> : null}{action ? <div className="mt-2">{action}</div> : null}</div>
);
export const Failure = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div role="alert" className="mx-auto flex max-w-sm flex-col items-start gap-3 px-6 py-14"><h3 className="u-title text-base">Impossible d’afficher ces données</h3><p className="text-sm text-muted">{error instanceof Error ? error.message : 'Erreur inconnue.'}</p>{retry ? <Button onClick={retry}>Réessayer</Button> : null}</div>
);
export const Notice = ({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'bad' }) => <div role={tone === 'bad' ? 'alert' : undefined} className={cx('rounded-lg border px-4 py-3 text-sm', tone === 'info' ? 'border-line bg-raised text-muted' : tone === 'warn' ? 'border-warning/40 text-warning' : 'border-danger/40 text-danger')}>{children}</div>;

// ── Messages éphémères ──
type Toast = { id: number; text: string; bad?: boolean; undo?: () => void };
const ToastContext = createContext<(text: string, o?: { bad?: boolean; undo?: () => void }) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function UiProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const drop = useCallback((id: number) => setList((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback((text: string, o: { bad?: boolean; undo?: () => void } = {}) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l.slice(-2), { id, text, ...o }]);
    setTimeout(() => drop(id), o.undo || o.bad ? 8000 : 4000);
  }, [drop]);
  return (
    <ToastContext value={useMemo(() => push, [push])}>
      <Tip.Provider>{children}</Tip.Provider>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex flex-col items-center gap-2 md:bottom-6">
        {list.map((t) => (
          <div key={t.id} role={t.bad ? 'alert' : undefined} className="u-pop pointer-events-auto flex max-w-md items-center gap-3 rounded-lg bg-inverse py-2 pr-2 pl-4 text-sm text-inverse-text">
            <span>{t.text}</span>
            {t.undo ? <button type="button" className="rounded px-2 py-1 font-medium underline underline-offset-2" onClick={() => { t.undo!(); drop(t.id); }}>Annuler</button> : null}
            <button type="button" aria-label="Fermer le message" className="grid size-7 place-items-center rounded opacity-70 hover:opacity-100" onClick={() => drop(t.id)}><X className="size-4" /></button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
