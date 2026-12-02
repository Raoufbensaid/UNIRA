'use client';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { createApi, type Me, type OrgRef, type Page } from '@unira/client';
import type { Permission } from '@unira/permissions';
import { useToast } from '@unira/ui';

const ORG = 'unira-org';
const stored = () => { try { return localStorage.getItem(ORG); } catch { return null; } };
export const api = createApi({
  base: '', org: stored,
  onUnauthorized: () => { if (!location.pathname.startsWith('/login')) location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}${location.hash}`); },
});
export const switchOrg = (id: string) => { localStorage.setItem(ORG, id); location.assign('/dashboard'); };
export const rememberOrg = (id: string) => localStorage.setItem(ORG, id);

/** Thème choisi dans le compte, gardé localement pour éviter un éclair au chargement. */
export function applyTheme(t: Me['theme']) {
  try { localStorage.setItem('unira-theme', t); } catch { /* stockage refusé */ }
  if (t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
}
export function useMe() { return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), staleTime: 60_000 }); }
/** Utilisateur et organisation courante. À utiliser sous la coque de l'application, où ils sont chargés. */
export function useSession() {
  const me = useMe().data!;
  const org: OrgRef | undefined = me.organizations.find((o) => o.id === stored()) ?? me.organizations[0];
  return { me, org: org!, tz: me.timezone, can: (p: Permission) => !!org?.permissions.includes(p) };
}
type Query = Record<string, string | number | boolean | null | undefined>;
export const useGet = <T>(path: string, query?: Query, o: { enabled?: boolean; refetchInterval?: number } = {}) =>
  useQuery({ queryKey: [path.split('/')[1], path, query], queryFn: ({ signal }) => api<T>(path, { query, signal }), ...o });
export const useList = <T>(path: string, query: Query, enabled = true) =>
  useInfiniteQuery({ queryKey: [path.split('/')[1], path, query], initialPageParam: null as string | null, queryFn: ({ pageParam, signal }) => api<Page<T> & { counts?: { unread: number; important: number } }>(path, { query: { ...query, cursor: pageParam }, signal }), getNextPageParam: (p) => p.nextCursor, enabled });
/** Mutation : affiche l'erreur, confirme, puis rafraîchit les familles de données citées. */
export function useAct<V = void, R = unknown>(fn: (v: V) => Promise<R>, o: { done?: string; refresh?: string[]; onSuccess?: (r: R, v: V) => void } = {}) {
  const toast = useToast(), client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => { if (o.done) toast(o.done); o.onSuccess?.(r, v); },
    onError: (e) => toast(e.message, { bad: true }),
    onSettled: () => Promise.all((o.refresh ?? []).map((k) => client.invalidateQueries({ queryKey: [k] as QueryKey }))),
  });
}
