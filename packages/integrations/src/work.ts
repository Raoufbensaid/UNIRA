/** Slack, Notion, GitHub, GitLab, Jira, Linear, Dropbox, Asana. */
import { AuthError, DAY, ProviderError, RateLimitError, cut, httpUrl, mapLimit } from './core';
import type { Connector, Ctx, DocumentItem, Http, InboxEntry, Item, MessageItem } from './core';

const iso = (ctx: Ctx, days: number) => new Date(ctx.now.getTime() - days * DAY).toISOString();

// ── Slack ── jeton utilisateur : seules les conversations visibles par l'utilisateur sont lues
async function slack(http: Http, method: string, query: Record<string, string | number | undefined> = {}, json?: unknown) {
  const r = await http.json(`https://slack.com/api/${method}`, json ? { json, headers: { 'content-type': 'application/json; charset=utf-8' } } : { query });
  if (r.ok) return r;
  if (['invalid_auth', 'token_revoked', 'token_expired', 'account_inactive', 'not_authed'].includes(r.error)) throw new AuthError('Accès Slack révoqué');
  if (r.error === 'ratelimited') throw new RateLimitError(60_000);
  throw new ProviderError(400, `Slack : ${r.error}`);
}
export const slackText = (t: string, users: Map<string, string>) =>
  t.replace(/<@(\w+)(?:\|[^>]*)?>/g, (_, id) => `@${users.get(id) ?? id}`).replace(/<#\w+\|([^>]*)>/g, '#$1').replace(/<!(\w+)[^>]*>/g, '@$1')
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, '$2 ($1)').replace(/<(https?:[^>]+)>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export const slackConnector: Connector = {
  id: 'slack', name: 'Slack', category: 'chat', pollMinutes: 5, hosts: ['slack.com'], description: 'Suivre vos canaux, messages directs, fils et mentions.',
  permissions: ['Lire les conversations dont vous êtes membre', 'Envoyer des messages en votre nom, à votre demande'],
  oauth: {
    env: 'SLACK', authorizeUrl: 'https://slack.com/oauth/v2/authorize', tokenUrl: 'https://slack.com/api/oauth.v2.access', scopeParam: 'user_scope', scopeSeparator: ',',
    scopes: ['channels:read', 'channels:history', 'groups:read', 'groups:history', 'im:read', 'im:history', 'mpim:read', 'mpim:history', 'users:read', 'files:read', 'chat:write'],
    pick: (r) => (r.ok ? r.authed_user : null),
  },
  async account(http) {
    const a = await slack(http, 'auth.test');
    return { id: `${a.team_id}:${a.user_id}`, label: `${a.user} · ${a.team}`, meta: { userId: a.user_id, teamId: a.team_id, baseUrl: a.url } };
  },
  async *sync(ctx) {
    const users = new Map<string, string>();
    for (let cursor: string | undefined = '', n = 0; cursor !== undefined && n < 10; n++) {
      const r: any = await slack(ctx.http, 'users.list', { limit: 200, cursor: cursor || undefined });
      for (const u of r.members) users.set(u.id, u.profile?.display_name || u.real_name || u.name);
      cursor = r.response_metadata?.next_cursor || undefined;
    }
    const channels: any[] = [];
    for (let cursor: string | undefined = '', n = 0; cursor !== undefined && n < 10; n++) {
      const r: any = await slack(ctx.http, 'users.conversations', { types: 'public_channel,private_channel,mpim,im', exclude_archived: 'true', limit: 200, cursor: cursor || undefined });
      channels.push(...r.channels);
      cursor = r.response_metadata?.next_cursor || undefined;
    }
    const base = httpUrl(ctx.meta.baseUrl) ?? 'https://slack.com/';
    for (const c of channels) {
      const direct = !!(c.is_im || c.is_mpim);
      const name = c.is_im ? (users.get(c.user) ?? 'Message direct') : (c.name ?? c.id);
      const oldest = ctx.cursors[c.id] ?? String((ctx.now.getTime() - 14 * DAY) / 1000);
      const toItem = (m: any): MessageItem => {
        const text = cut(slackText(m.text ?? '', users), 20_000);
        const author = users.get(m.user) ?? m.username ?? 'Slack';
        const mine = m.user === ctx.meta.userId;
        const mentionsMe = !mine && (m.text ?? '').includes(`<@${ctx.meta.userId}>`);
        const sentAt = new Date(Number(m.ts) * 1000);
        const url = `${base}archives/${c.id}/p${String(m.ts).replace('.', '')}`;
        return {
          type: 'message', externalId: `${c.id}:${m.ts}`, channelId: c.id, channelName: name, channelKind: direct ? 'direct' : 'channel',
          threadId: m.thread_ts && m.thread_ts !== m.ts ? m.thread_ts : undefined, author, text, mentionsMe,
          files: (m.files ?? []).slice(0, 20).flatMap((f: any) => (httpUrl(f.permalink) ? [{ name: cut(f.name ?? 'Fichier', 200), url: f.permalink }] : [])), url, sentAt,
          event: (direct && !mine) || mentionsMe ? { kind: mentionsMe ? 'mention' : 'message', title: direct ? author : `${author} vous a mentionné dans #${name}`, snippet: cut(text, 400), actor: author, url, occurredAt: sentAt, important: mentionsMe } : undefined,
        };
      };
      // conversations.history renvoie du plus récent au plus ancien : on lit tout avant d'avancer le curseur.
      const batch: any[] = [];
      let cursor: string | undefined;
      do {
        const r: any = await slack(ctx.http, 'conversations.history', { channel: c.id, oldest, limit: 200, cursor });
        batch.push(...r.messages.filter((m: any) => m.type === 'message' && m.subtype !== 'channel_join' && m.subtype !== 'channel_leave'));
        cursor = r.response_metadata?.next_cursor || undefined;
      } while (cursor && batch.length < 1000);
      const threads = batch.filter((m) => m.reply_count > 0);
      const replies = (await mapLimit(threads, 2, (t) => slack(ctx.http, 'conversations.replies', { channel: c.id, ts: t.ts, oldest, limit: 200 }))).flatMap((r: any) => r.messages.filter((m: any) => m.ts !== m.thread_ts));
      const last = batch.reduce((x, m) => (Number(m.ts) > Number(x) ? m.ts : x), oldest);
      yield { items: [...batch, ...replies].map(toItem), cursors: { [c.id]: String(last) } };
    }
  },
  chat: { send: async (ctx, m) => void (await slack(ctx.http, 'chat.postMessage', {}, { channel: m.channelId, thread_ts: m.threadId, text: m.text })) },
};

// ── Notion ──
const N = 'https://api.notion.com/v1';
const nv = { 'notion-version': '2022-06-28' };
const plain = (rt: any[] | undefined) => (rt ?? []).map((t) => t.plain_text ?? '').join('');
export const notionTitle = (p: any) => cut(p.object === 'database' ? plain(p.title) : plain((Object.values(p.properties ?? {}) as any[]).find((x) => x.type === 'title')?.title), 500) || 'Sans titre';
export const notion: Connector = {
  id: 'notion', name: 'Notion', category: 'docs', pollMinutes: 10, hosts: ['api.notion.com'], description: 'Retrouver et parcourir les pages que vous partagez avec UNIRA.',
  permissions: ['Lire uniquement les pages et bases que vous sélectionnez chez Notion'],
  oauth: { env: 'NOTION', authorizeUrl: 'https://api.notion.com/v1/oauth/authorize', tokenUrl: 'https://api.notion.com/v1/oauth/token', scopes: [], params: { owner: 'user' }, clientAuth: 'basic', json: true },
  async account(http) {
    const me = await http.json(`${N}/users/me`, { headers: nv });
    return { id: me.id, label: me.bot?.workspace_name ?? me.name ?? 'Notion' };
  },
  async *sync(ctx) {
    const since = ctx.cursors.edited ?? iso(ctx, 365);
    let start_cursor: string | undefined, newest = since, pages = 0, done = false;
    do {
      const r = await ctx.http.json(`${N}/search`, { headers: nv, json: { page_size: 50, start_cursor, sort: { timestamp: 'last_edited_time', direction: 'descending' } } });
      // >= : la précision est d'une minute, un élément du même instant doit être relu.
      const fresh = r.results.filter((p: any) => p.last_edited_time >= since);
      done = fresh.length < r.results.length || !r.has_more || ++pages >= 20;
      const items = await mapLimit(fresh, 3, async (p: any): Promise<Item> => {
        if (p.archived || p.in_trash) return { type: 'delete', of: 'document', externalId: p.id };
        if (p.last_edited_time > newest) newest = p.last_edited_time;
        let excerpt = '';
        if (p.object === 'page') {
          const b = await ctx.http.json(`${N}/blocks/${p.id}/children`, { headers: nv, query: { page_size: 100 } });
          excerpt = b.results.map((x: any) => plain(x[x.type]?.rich_text)).filter(Boolean).join('\n');
        }
        return { type: 'document', externalId: p.id, kind: p.object === 'database' ? 'database' : 'page', title: notionTitle(p), excerpt: cut(excerpt, 50_000), container: 'Notion', author: '', url: httpUrl(p.url) ?? 'https://www.notion.so', updatedAt: new Date(p.last_edited_time) };
      });
      start_cursor = r.next_cursor ?? undefined;
      yield { items, cursors: done ? { edited: newest } : undefined };
    } while (!done);
  },
};

// ── GitHub ──
const H = 'https://api.github.com';
const reasons: Record<string, string> = { mention: 'Vous êtes mentionné', review_requested: 'Votre revue est demandée', assign: 'Vous êtes assigné', author: 'Activité sur votre contribution', comment: 'Nouveau commentaire', team_mention: 'Votre équipe est mentionnée', ci_activity: 'Intégration continue' };
export const github: Connector = {
  id: 'github', name: 'GitHub', category: 'dev', pollMinutes: 5, hosts: ['api.github.com'], description: 'Suivre vos pull requests, issues et notifications.',
  permissions: ['Lire vos notifications', 'Lire les dépôts auxquels vous avez accès (GitHub ne propose pas de portée privée en lecture seule pour ce type d’application)'],
  oauth: { env: 'GITHUB', authorizeUrl: 'https://github.com/login/oauth/authorize', tokenUrl: 'https://github.com/login/oauth/access_token', scopes: ['notifications', 'repo', 'read:user'], pkce: true },
  async account(http) { const me = await http.json(`${H}/user`); return { id: String(me.id), label: me.login }; },
  async *sync(ctx) {
    const since = ctx.cursors.since ?? iso(ctx, 30);
    const entries: Item[] = [];
    for (let page = 1; page <= 5; page++) {
      const list = await ctx.http.json<any[]>(`${H}/notifications`, { query: { all: true, since, per_page: 50, page } });
      for (const n of list) {
        const m = /\/repos\/([^/]+\/[^/]+)\/(pulls|issues)\/(\d+)$/.exec(n.subject.url ?? '');
        const pr = n.subject.type === 'PullRequest';
        const url = m ? `https://github.com/${m[1]}/${m[2] === 'pulls' ? 'pull' : 'issues'}/${m[3]}` : httpUrl(n.repository.html_url)!;
        const kind: InboxEntry['kind'] = pr ? 'pull_request' : n.subject.type === 'Issue' ? 'issue' : 'comment';
        entries.push({
          type: 'event', externalId: `n:${n.id}`,
          event: { kind, title: cut(n.subject.title, 500), snippet: `${n.repository.full_name} : ${reasons[n.reason] ?? n.reason}`, actor: n.repository.full_name, url, occurredAt: new Date(n.updated_at), read: !n.unread, important: ['review_requested', 'assign', 'mention'].includes(n.reason) },
        });
      }
      if (list.length < 50) break;
    }
    const found = await ctx.http.json(`${H}/search/issues`, { query: { q: `involves:@me updated:>=${since.slice(0, 19)}Z`, sort: 'updated', per_page: 100 } });
    const docs = found.items.map((i: any): DocumentItem => ({
      type: 'document', externalId: `i:${i.id}`, kind: i.pull_request ? 'pull_request' : 'issue', title: cut(i.title, 500), excerpt: cut(i.body, 20_000), container: String(i.repository_url).split('/repos/')[1] ?? '',
      status: i.pull_request?.merged_at ? 'fusionnée' : i.state === 'open' ? 'ouverte' : 'fermée', author: i.user?.login ?? '', url: i.html_url, updatedAt: new Date(i.updated_at),
    }));
    yield { items: [...entries, ...docs], cursors: { since: ctx.now.toISOString() } };
  },
};

// ── GitLab.com ──
const L = 'https://gitlab.com/api/v4';
export const gitlab: Connector = {
  id: 'gitlab', name: 'GitLab', category: 'dev', pollMinutes: 10, hosts: ['gitlab.com'], description: 'Suivre vos merge requests, tickets et tâches sur GitLab.com.', permissions: ['Lire vos projets, tickets et merge requests'],
  oauth: { env: 'GITLAB', authorizeUrl: 'https://gitlab.com/oauth/authorize', tokenUrl: 'https://gitlab.com/oauth/token', scopes: ['read_api'], pkce: true },
  async account(http) { const me = await http.json(`${L}/user`); return { id: String(me.id), label: me.username, meta: { username: me.username } }; },
  async *sync(ctx) {
    const since = ctx.cursors.since ?? iso(ctx, 60);
    const todos = await ctx.http.json<any[]>(`${L}/todos`, { query: { per_page: 100 } });
    const lists = await Promise.all((['merge_requests', 'issues'] as const).flatMap((k) => ['created_by_me', 'assigned_to_me'].map(async (scope) =>
      (await ctx.http.json<any[]>(`${L}/${k}`, { query: { scope, updated_after: since, per_page: 100, order_by: 'updated_at' } })).map((x) => ({ ...x, k })))));
    const docs = [...new Map(lists.flat().map((x) => [`${x.k}:${x.id}`, x])).entries()].map(([externalId, x]): DocumentItem => ({
      type: 'document', externalId, kind: x.k === 'issues' ? 'issue' : 'pull_request', title: cut(x.title, 500), excerpt: cut(x.description, 20_000), container: String(x.references?.full ?? '').replace(/[!#]\d+$/, ''),
      status: x.state === 'opened' ? 'ouverte' : x.state === 'merged' ? 'fusionnée' : 'fermée', author: x.author?.name ?? '', url: x.web_url, updatedAt: new Date(x.updated_at),
    }));
    const events = todos.map((t): Item => ({
      type: 'event', externalId: `todo:${t.id}`,
      event: { kind: t.target_type === 'MergeRequest' ? 'pull_request' : 'issue', title: cut(t.target?.title ?? t.body, 500), snippet: cut(t.body, 300), actor: t.author?.name ?? '', url: t.target_url, occurredAt: new Date(t.created_at), important: ['assigned', 'directly_addressed', 'review_requested'].includes(t.action_name) },
    }));
    yield { items: [...docs, ...events], cursors: { since: ctx.now.toISOString() } };
  },
};

// ── Jira Cloud ──
const adf = (n: any): string => (!n ? '' : n.type === 'text' ? n.text : (n.content ?? []).map(adf).join(n.type === 'doc' ? '\n' : ''));
export const jira: Connector = {
  id: 'jira', name: 'Jira', category: 'project', pollMinutes: 5, hosts: ['api.atlassian.com'], description: 'Suivre les tickets que vous gérez, créez ou observez.', permissions: ['Lire vos tickets Jira et votre profil'],
  oauth: { env: 'ATLASSIAN', authorizeUrl: 'https://auth.atlassian.com/authorize', tokenUrl: 'https://auth.atlassian.com/oauth/token', scopes: ['read:jira-work', 'read:jira-user', 'offline_access'], params: { audience: 'api.atlassian.com', prompt: 'consent' }, json: true },
  async account(http) {
    const [site] = await http.json<any[]>('https://api.atlassian.com/oauth/token/accessible-resources');
    if (!site) throw new ProviderError(404, 'Aucun site Jira accessible avec ce compte');
    return { id: site.id, label: site.name, meta: { cloudId: site.id, siteUrl: site.url } };
  },
  async *sync(ctx) {
    const api = `https://api.atlassian.com/ex/jira/${encodeURIComponent(ctx.meta.cloudId ?? '')}/rest/api/3`;
    const first = !ctx.cursors.since;
    const minutes = first ? 60 * 1440 : Math.ceil((ctx.now.getTime() - Number(ctx.cursors.since)) / 60_000) + 2;
    let nextPageToken: string | undefined, pages = 0;
    do {
      const r = await ctx.http.json(`${api}/search/jql`, {
        json: { jql: `(assignee = currentUser() OR reporter = currentUser() OR watcher = currentUser()) AND updated >= -${minutes}m ORDER BY updated ASC`, maxResults: 100, nextPageToken, fields: ['summary', 'status', 'updated', 'reporter', 'project', 'description', 'priority'] },
      });
      nextPageToken = ++pages < 10 ? r.nextPageToken : undefined;
      yield {
        items: (r.issues ?? []).map((i: any): Item => {
          const f = i.fields, title = cut(`${i.key} ${f.summary}`, 500), url = `${httpUrl(ctx.meta.siteUrl) ?? 'https://www.atlassian.com'}/browse/${i.key}`, updatedAt = new Date(f.updated);
          return {
            type: 'document', externalId: i.id, kind: 'issue', title, excerpt: cut(adf(f.description), 20_000), container: f.project?.name ?? '', status: f.status?.name, author: f.reporter?.displayName ?? '', url, updatedAt,
            event: { kind: 'issue', title, snippet: `${f.project?.name ?? 'Jira'} : ${f.status?.name ?? ''}`, actor: f.reporter?.displayName ?? '', url, occurredAt: updatedAt, read: first, important: /highest|high|critique|haute/i.test(f.priority?.name ?? '') },
          };
        }),
        cursors: nextPageToken ? undefined : { since: String(ctx.now.getTime()) },
      };
    } while (nextPageToken);
  },
};

// ── Linear ──
export const linear: Connector = {
  id: 'linear', name: 'Linear', category: 'project', pollMinutes: 5, hosts: ['api.linear.app'], description: 'Suivre vos tickets et notifications Linear.', permissions: ['Lire vos tickets et notifications'],
  oauth: { env: 'LINEAR', authorizeUrl: 'https://linear.app/oauth/authorize', tokenUrl: 'https://api.linear.app/oauth/token', scopes: ['read'], scopeSeparator: ',', pkce: true },
  async account(http) {
    const r = await http.json('https://api.linear.app/graphql', { json: { query: '{ viewer { id email } organization { name } }' } });
    return { id: r.data.viewer.id, label: `${r.data.viewer.email} · ${r.data.organization.name}` };
  },
  async *sync(ctx) {
    const since = ctx.cursors.since ?? iso(ctx, 60);
    let after: string | null = null, pages = 0;
    do {
      const r: any = await ctx.http.json('https://api.linear.app/graphql', {
        json: {
          query: `query($since: DateTimeOrDuration!, $after: String) { issues(first: 100, after: $after, filter: { updatedAt: { gte: $since }, subscribers: { isMe: { eq: true } } }) { pageInfo { hasNextPage endCursor } nodes { id identifier title description url updatedAt priority state { name } team { name } creator { name } } } }`,
          variables: { since, after },
        },
      });
      if (r.errors) throw new ProviderError(400, `Linear : ${cut(r.errors[0]?.message, 200)}`);
      const { nodes, pageInfo } = r.data.issues;
      after = pageInfo.hasNextPage && ++pages < 10 ? pageInfo.endCursor : null;
      yield {
        items: nodes.map((i: any): Item => {
          const title = cut(`${i.identifier} ${i.title}`, 500), updatedAt = new Date(i.updatedAt);
          return { type: 'document', externalId: i.id, kind: 'issue', title, excerpt: cut(i.description, 20_000), container: i.team?.name ?? '', status: i.state?.name, author: i.creator?.name ?? '', url: i.url, updatedAt, event: { kind: 'issue', title, snippet: `${i.team?.name ?? 'Linear'} : ${i.state?.name ?? ''}`, actor: i.creator?.name ?? '', url: i.url, occurredAt: updatedAt, read: !ctx.cursors.since, important: i.priority === 1 } };
        }),
        cursors: after ? undefined : { since: ctx.now.toISOString() },
      };
    } while (after);
  },
};

// ── Dropbox ──
export const dropbox: Connector = {
  id: 'dropbox', name: 'Dropbox', category: 'files', pollMinutes: 15, hosts: ['api.dropboxapi.com'], description: 'Retrouver vos fichiers et les ouvrir dans Dropbox.', permissions: ['Lire les noms et métadonnées de vos fichiers, pas leur contenu'],
  oauth: { env: 'DROPBOX', authorizeUrl: 'https://www.dropbox.com/oauth2/authorize', tokenUrl: 'https://api.dropboxapi.com/oauth2/token', scopes: ['account_info.read', 'files.metadata.read'], params: { token_access_type: 'offline' }, pkce: true },
  async account(http) { const a = await http.json('https://api.dropboxapi.com/2/users/get_current_account', { method: 'POST' }); return { id: a.account_id, label: a.email }; },
  async *sync(ctx) {
    const api = 'https://api.dropboxapi.com/2/files/list_folder';
    let cursor = ctx.cursors.files;
    for (let pages = 0; pages < 20; pages++) {
      let r: any;
      try { r = await ctx.http.json(cursor ? `${api}/continue` : api, { json: cursor ? { cursor } : { path: '', recursive: true, limit: 1000 } }); }
      catch (e) { if (cursor && e instanceof ProviderError && e.status === 409) { cursor = undefined as never; continue; } throw e; }
      cursor = r.cursor as string;
      yield {
        items: r.entries.filter((f: any) => f['.tag'] !== 'folder').map((f: any): Item => (f['.tag'] === 'deleted' ? { type: 'delete', of: 'document', externalId: f.path_lower } : {
          type: 'document', externalId: f.path_lower, kind: 'file', title: cut(f.name, 500), excerpt: '', container: cut(f.path_display.slice(0, -f.name.length), 500), author: '',
          url: `https://www.dropbox.com/home${f.path_display.split('/').slice(0, -1).map(encodeURIComponent).join('/')}?preview=${encodeURIComponent(f.name)}`, updatedAt: new Date(f.server_modified),
        })),
        cursors: { files: cursor },
      };
      if (!r.has_more) return;
    }
  },
};

// ── Asana ──
const A = 'https://app.asana.com/api/1.0';
export const asana: Connector = {
  id: 'asana', name: 'Asana', category: 'project', pollMinutes: 10, hosts: ['app.asana.com'], description: 'Suivre les tâches qui vous sont attribuées.', permissions: ['Lire vos espaces et vos tâches'],
  oauth: { env: 'ASANA', authorizeUrl: 'https://app.asana.com/-/oauth_authorize', tokenUrl: 'https://app.asana.com/-/oauth_token', scopes: ['tasks:read', 'workspaces:read', 'users:read', 'projects:read'], pkce: true },
  async account(http) { const { data } = await http.json(`${A}/users/me`); return { id: data.gid, label: data.email }; },
  async *sync(ctx) {
    const since = ctx.cursors.since ?? iso(ctx, 60);
    const { data: spaces } = await ctx.http.json(`${A}/workspaces`, { query: { limit: 100 } });
    for (const w of spaces) {
      let offset: string | undefined;
      do {
        const r: any = await ctx.http.json(`${A}/tasks`, { query: { assignee: 'me', workspace: w.gid, modified_since: since, limit: 100, offset, opt_fields: 'name,notes,completed,modified_at,permalink_url,created_by.name,memberships.project.name' } });
        yield {
          items: r.data.map((t: any): Item => {
            const title = cut(t.name || 'Sans titre', 500), updatedAt = new Date(t.modified_at), container = t.memberships?.[0]?.project?.name ?? w.name;
            return { type: 'document', externalId: t.gid, kind: 'issue', title, excerpt: cut(t.notes, 20_000), container, status: t.completed ? 'terminée' : 'à faire', author: t.created_by?.name ?? '', url: t.permalink_url, updatedAt, event: { kind: 'issue', title, snippet: container, actor: t.created_by?.name ?? '', url: t.permalink_url, occurredAt: updatedAt, read: !ctx.cursors.since || t.completed } };
          }),
        };
        offset = r.next_page?.offset;
      } while (offset);
    }
    yield { items: [], cursors: { since: ctx.now.toISOString() } };
  },
};
