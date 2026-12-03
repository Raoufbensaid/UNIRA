/** Client typé de l'API, partagé par le web et le mobile. Aucune dépendance à React. */
import type { Permission, PlanId, Role } from '@unira/permissions';
import type { AutomationInput, Preferences } from '@unira/validation';

// ── Objets renvoyés par l'API (dates en ISO) ──
export type Limits = { name: string; seats: number; integrations: number; aiRequests: number; automations: number; summary: string };
export type OrgRef = { id: string; name: string; role: Role; plan: PlanId; limits: Limits; aiEnabled: boolean; retentionDays: number; permissions: Permission[] };
export type Me = { id: string; email: string; name: string; verified: boolean; timezone: string; theme: 'system' | 'light' | 'dark'; aiConsent: boolean; sessionId: string; preferences: Preferences; organizations: OrgRef[] };
export type Page<T> = { items: T[]; nextCursor: string | null };
export type EventKind = 'email' | 'message' | 'mention' | 'calendar' | 'document' | 'pull_request' | 'issue' | 'comment';
export type InboxItem = { id: string; provider: string; kind: EventKind; title: string; snippet: string; actor: string; url: string | null; occurredAt: string; read: boolean; important: boolean; starred: boolean; archived: boolean; refType: 'email' | 'message' | 'calendar' | 'document' | null; refId: string | null; dedupeKey: string | null };
type Source = { integration: { provider: string; accountLabel: string } };
export type MailFlags = { read: boolean; starred: boolean; archived: boolean };
export type MailRow = MailFlags & Source & { id: string; integrationId: string; threadId: string; fromName: string; fromEmail: string; to: string[]; cc: string[]; subject: string; snippet: string; labels: string[]; attachments: { name: string; size: number }[]; url: string | null; draft: boolean; sentAt: string };
export type MailFull = MailRow & { bodyText: string; bodyHtml: string | null };
export type MailThread = { id: string; subject: string; integrationId: string; provider: string; accountLabel: string; canWrite: boolean; messages: MailFull[] };
export type Channel = { integrationId: string; channelId: string; channelName: string; channelKind: 'channel' | 'direct'; text: string; author: string; sentAt: string; provider: string; accountLabel: string; mentions: number; canWrite: boolean };
export type ChatMessage = { id: string; integrationId: string; externalId: string; channelId: string; channelName: string; channelKind: 'channel' | 'direct'; threadId: string | null; author: string; text: string; mentionsMe: boolean; files: { name: string; url: string }[]; url: string | null; sentAt: string };
export type CalEvent = Source & { id: string; integrationId: string; title: string; description: string; location: string; startsAt: string; endsAt: string; allDay: boolean; attendees: { email: string; name?: string; status?: string }[]; meetingUrl: string | null; url: string | null; reminderMin: number | null; canEdit: boolean; conflict: boolean };
export type Doc = Source & { id: string; kind: string; title: string; excerpt: string; container: string; status: string | null; author: string; url: string; updatedAt: string };
export type Hit = { id: string; provider: string; refType: string; refId: string; title: string; excerpt: string; author: string; url: string | null; occurredAt: string };
export type Task = { id: string; title: string; notes: string; priority: number; dueAt: string | null; doneAt: string | null; sourceUrl: string | null; sourceLabel: string | null; assigneeId: string | null; assignee?: { id: string; name: string } | null };
export type Notice = { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };
export type Integration = { id: string; provider: string; name: string; accountLabel: string; scopes: string[]; status: 'CONNECTED' | 'NEEDS_REAUTH' | 'ERROR'; lastError: string | null; lastSyncAt: string | null; nextSyncAt: string; createdAt: string; lastJob: { status: string; itemsSynced: number; startedAt: string } | null };
export type CatalogEntry = { id: string; name: string; description: string; category: string; permissions: string[]; configured: boolean; can: { mail: boolean; chat: boolean; calendar: boolean }; env: string[] };
export type Catalog = { connectors: CatalogEntry[]; planned: { id: string; name: string; category: string; description: string }[] };
export type Dashboard = { priorities: InboxItem[]; events: CalEvent[]; recent: InboxItem[]; emails: (Pick<MailRow, 'id' | 'fromName' | 'fromEmail' | 'subject' | 'snippet' | 'sentAt'> & { integration: { provider: string } })[]; messages: (ChatMessage & { integration: { provider: string } })[]; tasks: Task[]; sources: Pick<Integration, 'id' | 'provider' | 'accountLabel' | 'status' | 'lastSyncAt' | 'lastError'>[]; counts: { unread: number; important: number } };
export type AiSource = { n: number; title: string; provider: string; url: string | null; refType: string; refId: string; date: string };
export type AiMessage = { id: string; role: 'user' | 'assistant'; content: string; sources: AiSource[]; createdAt: string };
export type AiStatus = { configured: boolean; model: string | null; semanticSearch: boolean; orgEnabled: boolean; consent: boolean; usage: { used: number; limit: number; inputTokens: number; outputTokens: number } };
export type Execution = { id: string; status: 'running' | 'done' | 'failed'; subject: string; log: { at: string; action: string; result: string }[]; attempts: number; error: string | null; startedAt: string };
export type Automation = AutomationInput & { id: string; lastExecution: Execution | null; runs: number };
export type Member = { id: string; name: string; email: string; role: Role; joinedAt: string };
export type Billing = { configured: boolean; plan: PlanId; status: string; seats: number; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; hasCustomer: boolean; plans: (Limits & { id: PlanId; available: boolean; price: { amount: number | null; currency: string; interval?: string } | null })[]; invoices: { id: string; number: string | null; amountDue: number; currency: string; status: string; hostedUrl: string | null; issuedAt: string }[] };
export type SessionRow = { id: string; userAgent: string | null; ip: string | null; client: string; createdAt: string; lastSeenAt: string };

// ── Appels ──
export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export type Transport = { base: string; token?: () => string | null; org: () => string | null; onUnauthorized?: () => void };
export function createApi(t: Transport) {
  return async function api<T = unknown>(path: string, o: { method?: string; body?: unknown; query?: Record<string, string | number | boolean | null | undefined>; signal?: AbortSignal } = {}): Promise<T> {
    const q = new URLSearchParams(Object.entries(o.query ?? {}).flatMap(([k, v]) => (v === undefined || v === null || v === '' ? [] : [[k, String(v)]]))).toString();
    const token = t.token?.(), org = t.org();
    let res: Response;
    try {
      res = await fetch(`${t.base}/api${path}${q ? `?${q}` : ''}`, {
        method: o.method ?? (o.body === undefined ? 'GET' : 'POST'), signal: o.signal, credentials: token === undefined ? 'same-origin' : 'omit',
        headers: { 'x-unira': '1', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(org ? { 'x-org-id': org } : {}), ...(o.body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
      });
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      throw new ApiError(0, 'Connexion impossible. Vérifiez votre réseau.');
    }
    const data = await res.json().catch(() => ({})) as { message?: string; code?: string };
    if (res.ok) return data as T;
    if (res.status === 401 && !path.startsWith('/auth/login')) t.onUnauthorized?.();
    throw new ApiError(res.status, data.message ?? 'Le service ne répond pas correctement.', data.code);
  };
}
export type Api = ReturnType<typeof createApi>;

// ── Présentation commune ──
const names: Record<string, string> = { gmail: 'Gmail', 'google-calendar': 'Google Calendar', 'google-drive': 'Google Drive', outlook: 'Outlook', 'microsoft-calendar': 'Microsoft Calendar', slack: 'Slack', notion: 'Notion', github: 'GitHub', gitlab: 'GitLab', jira: 'Jira', linear: 'Linear', dropbox: 'Dropbox', asana: 'Asana', demo: 'Démo', unira: 'UNIRA' };
export const providerName = (id: string) => names[id] ?? id;
export const kindName: Record<EventKind, string> = { email: 'E-mails', message: 'Messages', mention: 'Mentions', calendar: 'Invitations', document: 'Documents', pull_request: 'Pull requests', issue: 'Tickets', comment: 'Commentaires' };
const categories: Record<string, string> = { demo: 'Démonstration', mail: 'E-mail', chat: 'Messagerie', calendar: 'Calendrier', docs: 'Documents', files: 'Fichiers', dev: 'Développement', tasks: 'Gestion de projet', project: 'Gestion de projet', design: 'Design', crm: 'Relation client', storage: 'Fichiers' };
export const categoryName = (c: string) => categories[c] ?? c;
export const roleName: Record<Role, string> = { OWNER: 'Propriétaire', ADMIN: 'Administrateur', MEMBER: 'Membre', GUEST: 'Invité' };
export const priorityName: Record<number, string> = { 1: 'Haute', 2: 'Normale', 3: 'Basse' };
export const refLink = (type: string, id: string) => ({ email: `/mail?id=${id}`, calendar: `/calendar?event=${id}` })[type] ?? null;
/** Un lien venu d'une source externe n'est ouvert que s'il est en http(s). */
/** Chemin interne, sinon l'accueil. Le navigateur ignore tabulations et retours à la ligne : c'est l'URL résolue qui fait foi. */
export function innerPath(p: string | null | undefined) {
  const base = 'https://unira.invalid';
  return p?.startsWith('/') && URL.canParse(p, base) && new URL(p, base).origin === base ? p : '/dashboard';
}
export const safeUrl = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : undefined);

const cache = new Map<string, Intl.DateTimeFormat>();
export function fmt(date: string | Date, o: Intl.DateTimeFormatOptions, timeZone?: string) {
  const key = JSON.stringify([o, timeZone]);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat('fr-FR', { ...o, timeZone })));
  return f.format(new Date(date));
}
/** Aujourd'hui : heure. Cette année : jour et mois. Sinon : date complète. */
export function shortDate(date: string, timeZone?: string) {
  const day = { year: 'numeric', month: '2-digit', day: '2-digit' } as const, now = new Date();
  if (fmt(date, day, timeZone) === fmt(now, day, timeZone)) return fmt(date, { hour: '2-digit', minute: '2-digit' }, timeZone);
  return new Date(date).getFullYear() === now.getFullYear() ? fmt(date, { day: 'numeric', month: 'short' }, timeZone) : fmt(date, day, timeZone);
}
export function ago(date: string | null) {
  if (!date) return 'jamais';
  const s = Math.max(0, (Date.now() - Date.parse(date)) / 1000);
  return s < 60 ? 'à l’instant' : s < 3600 ? `il y a ${Math.floor(s / 60)} min` : s < 86400 ? `il y a ${Math.floor(s / 3600)} h` : `il y a ${Math.floor(s / 86400)} j`;
}
export const money = (cents: number, currency: string) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
/** Découpe un extrait de recherche : les termes trouvés sont encadrés par ⟦ ⟧. */
export const highlights = (s: string) => s.split(/⟦(.*?)⟧/g).map((text, i) => ({ text, hit: i % 2 === 1 }));

// ── Fuseaux : bornes de jour dans le fuseau de l'utilisateur ──
/** Instant correspondant à une heure murale « YYYY-MM-DDTHH:MM » dans un fuseau. */
export function zoned(wall: string, timeZone: string) {
  const asUtc = Date.parse(`${wall}Z`);
  const offset = (t: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(t / 1000) * 1000;
  };
  // Deux passes : l'écart peut changer autour d'un passage à l'heure d'été.
  return new Date(asUtc - offset(asUtc - offset(asUtc)));
}
export function wallOf(date: string | Date, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(date)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const startOfDay = (day: string, timeZone: string) => zoned(`${day}T00:00`, timeZone);
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
export const today = (timeZone: string) => wallOf(new Date(), timeZone).day;
export * from './live';
