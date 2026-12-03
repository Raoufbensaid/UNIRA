/** Contrat commun à tous les connecteurs. Aucun connecteur ne connaît la base de données. */

// ── Éléments normalisés ──
export type InboxEntry = {
  kind: 'email' | 'message' | 'mention' | 'calendar' | 'document' | 'pull_request' | 'issue' | 'comment';
  title: string; snippet?: string; actor?: string; url?: string; occurredAt: Date;
  read?: boolean; important?: boolean;
  /** Identifiant partagé entre sources (Message-ID, iCalUID, URL de PR) pour dédupliquer. */
  dedupeKey?: string;
};
type Base = { externalId: string; event?: InboxEntry };
export type Attachment = { id: string; name: string; mime: string; size: number };
export type EmailItem = Base & {
  type: 'email'; threadId: string; messageId?: string; fromName: string; fromEmail: string; to: string[]; cc: string[];
  subject: string; snippet: string; bodyText: string; bodyHtml?: string; labels: string[]; attachments: Attachment[];
  url?: string; read: boolean; starred: boolean; archived: boolean; draft: boolean; sentAt: Date;
};
export type MessageItem = Base & {
  type: 'message'; channelId: string; channelName: string; channelKind: 'channel' | 'direct'; threadId?: string; author: string;
  text: string; mentionsMe: boolean; files: { name: string; url: string }[]; url?: string; sentAt: Date;
};
export type Attendee = { email: string; name?: string; status?: string };
export type CalendarItem = Base & {
  type: 'calendar'; calendarId: string; iCalUid?: string; title: string; description: string; location: string;
  startsAt: Date; endsAt: Date; allDay: boolean; timezone?: string; attendees: Attendee[]; meetingUrl?: string; url?: string;
  reminderMin?: number; canEdit: boolean;
};
export type DocumentItem = Base & {
  type: 'document'; kind: 'page' | 'database' | 'file' | 'pull_request' | 'issue' | 'card'; title: string; excerpt: string;
  container: string; status?: string; author: string; url: string; updatedAt: Date;
};
/** Notification sans contenu détaillé associé. */
export type EventItem = { type: 'event'; externalId: string; event: InboxEntry };
export type DeleteItem = { type: 'delete'; of: 'email' | 'message' | 'calendar' | 'document'; externalId: string };
export type Item = EmailItem | MessageItem | CalendarItem | DocumentItem | EventItem | DeleteItem;

/** Les curseurs d'une page ne sont enregistrés qu'après ses éléments : une interruption reprend sans perte. */
export type SyncPage = { items: Item[]; cursors?: Record<string, string>; /** Relève inachevée : délai avant la suite. */ pauseMs?: number };
export type Ctx = { http: Http; meta: Record<string, string>; cursors: Record<string, string>; now: Date };

// ── Actions ──
export type MailDraft = { to: string[]; cc: string[]; subject: string; body: string; inReplyTo?: string; threadId?: string; replyToExternalId?: string; asDraft: boolean };
export type EventDraft = { title: string; description: string; location: string; startsAt: Date; endsAt: Date; attendees: string[]; reminderMin: number | null };
export type MailChange = { read?: boolean; starred?: boolean; archived?: boolean };

export type OAuthConfig = {
  env: string; authorizeUrl: string; tokenUrl: string; scopes: string[]; scopeParam?: string; scopeSeparator?: string;
  params?: Record<string, string>; pkce?: boolean; clientAuth?: 'body' | 'basic'; json?: boolean;
  /** Emplacement non standard du jeton (Slack). */
  pick?: (response: any) => any;
};
export type Category = 'mail' | 'calendar' | 'chat' | 'docs' | 'dev' | 'project' | 'files' | 'demo';
export interface Connector {
  id: string; name: string; description: string; category: Category; hosts: string[]; oauth?: OAuthConfig;
  /** Intervalle de relève en minutes. */
  pollMinutes: number;
  /** Explication en langage clair des droits demandés. */
  permissions: string[];
  account(http: Http): Promise<{ id: string; label: string; meta?: Record<string, string> }>;
  sync(ctx: Ctx): AsyncGenerator<SyncPage>;
  mail?: {
    update(ctx: Ctx, externalId: string, change: MailChange): Promise<void>;
    send(ctx: Ctx, draft: MailDraft): Promise<void>;
    attachment(ctx: Ctx, externalId: string, attachmentId: string): Promise<Buffer>;
  };
  chat?: { send(ctx: Ctx, m: { channelId: string; threadId?: string; text: string }): Promise<void> };
  calendar?: {
    create(ctx: Ctx, e: EventDraft): Promise<CalendarItem>;
    update(ctx: Ctx, externalId: string, e: EventDraft): Promise<CalendarItem>;
    remove(ctx: Ctx, externalId: string): Promise<void>;
  };
}

// ── Erreurs ──
export class AuthError extends Error { name = 'AuthError'; }
export class RateLimitError extends Error { name = 'RateLimitError'; constructor(public retryAfterMs: number) { super('Limite de requêtes du fournisseur atteinte'); } }
export class ProviderError extends Error { name = 'ProviderError'; constructor(public status: number, message: string) { super(message); } }

// ── Client HTTP : hôtes autorisés, délais, reprises avec attente ──
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
type Options = { method?: string; query?: Record<string, string | number | boolean | undefined>; json?: unknown; headers?: Record<string, string> };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const IDEMPOTENT = new Set(['GET', 'PUT', 'DELETE']);

export class Http {
  constructor(private token: string, private hosts: string[], private fetcher: FetchLike = fetch, private wait: (ms: number) => Promise<unknown> = sleep) {}

  async raw(url: string, o: Options = {}): Promise<Response> {
    const u = new URL(url);
    // Le jeton ne quitte jamais les hôtes déclarés, même si une réponse fournit un lien de pagination.
    if (u.protocol !== 'https:' || !this.hosts.includes(u.hostname)) throw new Error(`Hôte non autorisé : ${u.hostname}`);
    for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined) u.searchParams.set(k, String(v));
    const method = o.method ?? (o.json === undefined ? 'GET' : 'POST');
    for (let attempt = 0; ; attempt++) {
      let res: Response | undefined;
      try {
        res = await this.fetcher(u.toString(), {
          method, redirect: 'error', signal: AbortSignal.timeout(30_000),
          headers: { authorization: `Bearer ${this.token}`, accept: 'application/json', 'user-agent': 'UNIRA', ...(o.json === undefined ? {} : { 'content-type': 'application/json' }), ...o.headers },
          body: o.json === undefined ? undefined : JSON.stringify(o.json),
        });
      } catch (e) {
        if (attempt >= 3 || !IDEMPOTENT.has(method)) throw new ProviderError(0, `Fournisseur injoignable : ${(e as Error).message}`);
      }
      if (res?.ok) return res;
      if (res?.status === 401) throw new AuthError('Accès expiré ou révoqué');
      if (res && (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0'))) {
        const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000 - Date.now();
        const ms = Number(res.headers.get('retry-after')) * 1000 || (reset > 0 ? reset : 2 ** attempt * 1000);
        if (ms > 20_000 || attempt >= 3) throw new RateLimitError(Math.min(Math.max(ms, 30_000), 3_600_000));
        await this.wait(ms);
        continue;
      }
      if (res?.status === 403) {
        // Google et GitHub signalent aussi leurs quotas par un 403 : seul le corps le distingue d'un refus de droits.
        const text = await res.text(), after = Number(res.headers.get('retry-after')) * 1000;
        if (/dailyLimitExceeded/.test(text)) throw new RateLimitError(3_600_000);
        if (after > 0 || /rateLimitExceeded|RATE_LIMIT_EXCEEDED|quotaExceeded|secondary rate limit/i.test(text)) throw new RateLimitError(Math.min(Math.max(after, 60_000), 3_600_000));
        throw new ProviderError(403, `Erreur 403 du fournisseur : ${text.slice(0, 300)}`);
      }
      if (res && (res.status < 500 || attempt >= 3 || !IDEMPOTENT.has(method))) throw new ProviderError(res.status, `Erreur ${res.status} du fournisseur : ${(await res.text()).slice(0, 300)}`);
      await this.wait(2 ** attempt * 500 + Math.random() * 250);
    }
  }
  async json<T = any>(url: string, o?: Options): Promise<T> {
    const res = await this.raw(url, o);
    const text = await res.text();
    return (text ? JSON.parse(text) : {}) as T;
  }
}

// ── OAuth 2.0 ──
export type TokenSet = { accessToken: string; refreshToken?: string; expiresAt?: Date; scopes: string[] };
export type Credentials = { clientId: string; clientSecret: string };

export function credentialsFor(c: Connector, env: Record<string, string | undefined> = process.env): Credentials | null {
  const clientId = c.oauth && env[`${c.oauth.env}_CLIENT_ID`];
  const clientSecret = c.oauth && env[`${c.oauth.env}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
export function authorizeUrl(o: OAuthConfig, p: { clientId: string; redirectUri: string; state: string; challenge: string }) {
  const u = new URL(o.authorizeUrl);
  const q: Record<string, string> = { response_type: 'code', client_id: p.clientId, redirect_uri: p.redirectUri, state: p.state, ...o.params };
  if (o.scopes.length) q[o.scopeParam ?? 'scope'] = o.scopes.join(o.scopeSeparator ?? ' ');
  if (o.pkce) Object.assign(q, { code_challenge: p.challenge, code_challenge_method: 'S256' });
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return u.toString();
}
async function tokenRequest(o: OAuthConfig, c: Credentials, params: Record<string, string>, fetcher: FetchLike): Promise<TokenSet> {
  const basic = o.clientAuth === 'basic';
  const body = basic ? params : { ...params, client_id: c.clientId, client_secret: c.clientSecret };
  const res = await fetcher(o.tokenUrl, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: {
      accept: 'application/json', 'content-type': o.json ? 'application/json' : 'application/x-www-form-urlencoded',
      ...(basic ? { authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString('base64')}` } : {}),
    },
    body: o.json ? JSON.stringify(body) : new URLSearchParams(body).toString(),
  });
  const data: any = await res.json().catch(() => ({}));
  const t = o.pick ? o.pick(data) : data;
  if (!res.ok || !t?.access_token) {
    // Seul un refus explicite signifie que l'utilisateur doit se reconnecter.
    if (res.status < 500 && res.status !== 429) throw new AuthError(`Le fournisseur a refusé l'accès (${String(data.error ?? res.status).slice(0, 80)})`);
    throw new ProviderError(res.status, 'Serveur d’autorisation indisponible');
  }
  return {
    accessToken: t.access_token, refreshToken: t.refresh_token || undefined,
    expiresAt: t.expires_in ? new Date(Date.now() + Number(t.expires_in) * 1000) : undefined,
    scopes: typeof t.scope === 'string' ? t.scope.split(/[ ,]+/).filter(Boolean) : o.scopes,
  };
}
export const exchangeCode = (o: OAuthConfig, c: Credentials, p: { code: string; redirectUri: string; verifier: string }, f: FetchLike = fetch) =>
  tokenRequest(o, c, { grant_type: 'authorization_code', code: p.code, redirect_uri: p.redirectUri, ...(o.pkce ? { code_verifier: p.verifier } : {}) }, f);
export const refreshTokens = (o: OAuthConfig, c: Credentials, refreshToken: string, f: FetchLike = fetch) =>
  tokenRequest(o, c, { grant_type: 'refresh_token', refresh_token: refreshToken }, f);

// ── Utilitaires ──
export const DAY = 864e5;
export const cut = (s: unknown, n: number) => String(s ?? '').replace(/\u0000/g, '').slice(0, n);
export const httpUrl = (s: unknown) => (typeof s === 'string' && /^https?:\/\//i.test(s) ? s : undefined);
/** Conversion grossière, pour l'index et l'aperçu uniquement : le résultat n'est jamais réinterprété comme HTML. */
export const htmlToText = (h: string) =>
  h.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
export async function mapLimit<T, R>(list: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => { while (i < list.length) { const n = i++; out[n] = await fn(list[n]!); } }));
  return out;
}
export const parseAddress = (s = '') => {
  const m = /^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/.exec(s);
  return m ? { name: m[1]!.trim(), email: m[2]!.trim().toLowerCase() } : { name: '', email: s.trim().toLowerCase() };
};
/** Découpe une liste d'adresses en respectant les virgules entre guillemets. */
export const addressList = (s = '') => (s.match(/(?:"[^"]*"|[^,"])+/g) ?? []).map((a) => parseAddress(a).email).filter(Boolean);

const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`);
/** Message RFC 5322 en texte brut. Les retours à la ligne sont retirés de chaque en-tête. */
export function buildMime(d: MailDraft) {
  const clean = (s: string) => s.replace(/[\r\n]+/g, ' ');
  const headers = [
    d.to.length && `To: ${clean(d.to.join(', '))}`, d.cc.length && `Cc: ${clean(d.cc.join(', '))}`, `Subject: ${encodeHeader(clean(d.subject))}`,
    d.inReplyTo && `In-Reply-To: ${clean(d.inReplyTo)}`, d.inReplyTo && `References: ${clean(d.inReplyTo)}`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64',
  ].filter(Boolean);
  return `${headers.join('\r\n')}\r\n\r\n${Buffer.from(d.body).toString('base64').replace(/.{76}/g, '$&\r\n')}`;
}
