'use client';
import { cx } from '@unira/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '@unira/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, type ReactNode } from 'react';

export const Page = ({ title, sub, actions, toolbar, children, flush }: { title: string; sub?: ReactNode; actions?: ReactNode; toolbar?: ReactNode; children: ReactNode; flush?: boolean }) => (
  <main id="contenu" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
    <div className={cx('min-h-0 flex-1', flush ? 'flex flex-col' : 'overflow-y-auto')}>
      <header className={cx('px-4 pt-5 pb-4 sm:px-6', !flush && 'mx-auto max-w-6xl')}>
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="u-title text-2xl">{title}</h1>{sub ? <p className="mt-1 text-sm text-muted">{sub}</p> : null}</div>{actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}</div>
        {toolbar ? <div className="mt-4">{toolbar}</div> : null}
      </header>
      {flush ? children : <div className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">{children}</div>}
    </div>
  </main>
);
/** Liste et détail : côte à côte sur grand écran, l'un après l'autre sur petit écran. */
export const Split = ({ list, detail, showDetail, label }: { list: ReactNode; detail: ReactNode; showDetail: boolean; label: string }) => (
  <div className="flex min-h-0 flex-1 border-t border-line">
    <section aria-label={label} className={cx('w-full flex-col overflow-y-auto md:flex md:w-[38%] md:max-w-md md:min-w-72 md:border-r md:border-line', showDetail ? 'hidden' : 'flex')}>{list}</section>
    <section aria-label="Détail" className={cx('min-w-0 flex-1 flex-col overflow-y-auto bg-surface md:flex', showDetail ? 'flex' : 'hidden')}>{detail}</section>
  </div>
);
/** Filtres et sélection vivent dans l'URL : partageables et compatibles avec le bouton Retour. */
export function useUrl() {
  const params = useSearchParams(), path = usePathname(), router = useRouter();
  const set = useCallback((patch: Record<string, string | null>, push = false) => {
    const q = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v) q.set(k, v); else q.delete(k); }
    router[push ? 'push' : 'replace'](`${path}${q.size ? `?${q}` : ''}`, { scroll: false });
  }, [params, path, router]);
  return { get: (k: string) => params.get(k), set };
}
export const More = ({ query }: { query: Pick<ReturnType<typeof useInfiniteQuery>, 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'> }) =>
  query.hasNextPage ? <div className="grid place-items-center p-4"><Button size="sm" variant="ghost" busy={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>Afficher la suite</Button></div> : null;
