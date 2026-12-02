import { QueryClient, dehydrate, hydrate, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, connectLive, createApi, type Me, type OrgRef, type Page } from '@unira/client';
import type { Permission } from '@unira/permissions';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { toast } from './feedback';
import { clearCache, readCache, secrets, writeCache } from './vault';

const base = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';
export const webUrl = process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3000';
if (!__DEV__ && !base.startsWith('https://') && process.env.EXPO_OS !== 'web') throw new Error('EXPO_PUBLIC_API_URL doit être en https dans une version publiée.');

const TOKEN = 'unira-token', ORG = 'unira-org', PUSH = 'unira-push';
let token = secrets.get(TOKEN), org = secrets.get(ORG);
const listeners = new Set<() => void>(), changed = () => listeners.forEach((f) => f());
export const client = new QueryClient({ defaultOptions: { queries: { staleTime: 20_000, gcTime: 864e5, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } });

/** Efface tout ce que l'appareil garde du compte. */
async function forget() {
  token = null; org = null;
  client.clear();
  await Promise.all([secrets.set(TOKEN, null), secrets.set(ORG, null), secrets.set(PUSH, null), clearCache()]);
  changed();
}
export const api = createApi({ base, token: () => token, org: () => org, onUnauthorized: () => { if (token) void forget(); } });
export const useSignedIn = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => !!token, () => !!token);
export async function signIn(email: string, password: string) {
  const r = await api<{ token: string }>('/auth/login', { body: { email, password, client: 'mobile' } });
  await secrets.set(TOKEN, r.token);
  token = r.token; changed();
}
export async function signOut() {
  const push = secrets.get(PUSH);
  // Sans réseau, la session locale est effacée quand même ; elle reste révocable depuis le web.
  if (push) await api('/auth/push', { method: 'DELETE', body: { token: push } }).catch(() => {});
  await api('/auth/logout', { body: {} }).catch(() => {});
  await forget();
}
export const rememberPush = (t: string | null) => secrets.set(PUSH, t);
export const pushToken = () => secrets.get(PUSH);
export async function chooseOrg(id: string) { org = id; await secrets.set(ORG, id); client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' }); changed(); }

// ── Hors ligne ──
/** Une requête qui échoue hors ligne garde ses dernières données : elles restent dans le cache. */
function snapshot() {
  const s = dehydrate(client, { shouldDehydrateQuery: (q) => q.state.data !== undefined, shouldDehydrateMutation: () => false });
  return { ...s, queries: s.queries.map((q) => ({ ...q, state: { ...q.state, status: 'success' as const, error: null, fetchStatus: 'idle' as const } })) };
}
export async function restoreCache() {
  const saved = token ? await readCache().catch(() => null) : null;
  if (saved) hydrate(client, saved);
  let timer: ReturnType<typeof setTimeout> | undefined;
  client.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || timer || !token) return;
    timer = setTimeout(() => { timer = undefined; if (token) void writeCache(snapshot()).catch(() => {}); }, 4000);
  });
}

// ── Données ──
export const useMe = (enabled = true) => useQuery({ enabled, queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), staleTime: 60_000 });
export function useSession() {
  const me = useMe().data!, current: OrgRef = me.organizations.find((o) => o.id === org) ?? me.organizations[0]!;
  return { me, org: current, tz: me.timezone, can: (p: Permission) => !!current?.permissions.includes(p) };
}
type Query = Record<string, string | number | boolean | null | undefined>;
export const useGet = <T>(path: string, query?: Query, enabled = true) => useQuery({ queryKey: [path.split('/')[1], path, query], queryFn: ({ signal }) => api<T>(path, { query, signal }), enabled });
export const useList = <T>(path: string, query: Query) =>
  useInfiniteQuery({ queryKey: [path.split('/')[1], path, query], initialPageParam: null as string | null, queryFn: ({ pageParam, signal }) => api<Page<T> & { counts?: { unread: number; important: number } }>(path, { query: { ...query, cursor: pageParam }, signal }), getNextPageParam: (p) => p.nextCursor });
export function useAct<V = void, R = unknown>(fn: (v: V) => Promise<R>, o: { done?: string; refresh?: string[]; onSuccess?: (r: R, v: V) => void } = {}) {
  const c = useQueryClient();
  return useMutation({
    mutationFn: fn, onSuccess: (r, v) => { if (o.done) toast(o.done); o.onSuccess?.(r, v); }, onError: (e) => toast(e.message, true),
    onSettled: () => Promise.all((o.refresh ?? []).map((k) => c.invalidateQueries({ queryKey: [k] }))),
  });
}
/** Signaux en direct, seulement quand l'application est au premier plan. */
export function useLive(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const start = () => connectLive({ ticket: () => api('/auth/ws-ticket', { body: {} }), fallbackUrl: `${base.replace(/^http/, 'ws')}/ws`, refresh: (k) => void client.invalidateQueries({ queryKey: [k] }), notice: toast });
    let stop: (() => void) | null = start();
    const s = AppState.addEventListener('change', (v) => {
      if (v === 'background') { stop?.(); stop = null; }
      else if (v === 'active' && !stop) { stop = start(); void client.invalidateQueries(); }
    });
    return () => { s.remove(); stop?.(); };
  }, [on]);
}
