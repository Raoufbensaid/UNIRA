import { expect, test } from 'vitest';
import { AuthError, Http, RateLimitError, addressList, authorizeUrl, buildMime, connectors, exchangeCode } from '../src/index';
import type { Connector, Ctx, Item } from '../src/index';
import { gmail, googleCalendar } from '../src/google';
import { outlook } from '../src/microsoft';
import { github, notion, slackConnector } from '../src/work';

type Route = (url: URL, init?: RequestInit) => unknown;
const reply = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const http = (c: Connector, route: Route) => new Http('tok', c.hosts, async (u, i) => { const r = await route(new URL(u), i); return r instanceof Response ? r : reply(r); }, async () => {});
async function run(c: Connector, route: Route, cursors: Record<string, string> = {}, meta: Record<string, string> = {}) {
  const ctx: Ctx = { http: http(c, route), cursors, meta, now: new Date('2026-12-02T12:00:00Z') };
  const items: Item[] = []; let saved = { ...cursors }, pause: number | undefined;
  for await (const p of c.sync(ctx)) { items.push(...p.items); saved = { ...saved, ...p.cursors }; pause = p.pauseMs; }
  return { items, cursors: saved, pause };
}
const b64 = (s: string) => Buffer.from(s).toString('base64url');

test('le jeton ne part jamais vers un hôte non déclaré', async () => {
  const h = http(gmail, () => ({}));
  await expect(h.raw('https://evil.example/x')).rejects.toThrow('Hôte non autorisé');
  await expect(h.raw('http://gmail.googleapis.com/x')).rejects.toThrow('Hôte non autorisé');
});
test('401, limite longue, reprise sur 500, pas de double envoi', async () => {
  await expect(http(gmail, () => reply({}, 401)).raw('https://gmail.googleapis.com/')).rejects.toBeInstanceOf(AuthError);
  await expect(http(gmail, () => reply({}, 429, { 'retry-after': '120' })).raw('https://gmail.googleapis.com/')).rejects.toMatchObject({ retryAfterMs: 120_000 } satisfies Partial<RateLimitError>);
  let n = 0;
  await http(gmail, () => (++n < 3 ? reply({}, 503) : {})).raw('https://gmail.googleapis.com/');
  expect(n).toBe(3);
  n = 0;
  await expect(http(gmail, () => (n++, reply({}, 503))).raw('https://gmail.googleapis.com/', { json: {} })).rejects.toThrow();
  expect(n).toBe(1);
});
test('un 403 de quota est une limite, un 403 de droits une erreur', async () => {
  const quota = (reason: string) => reply({ error: { code: 403, message: 'Quota exceeded', errors: [{ reason }] } }, 403);
  let n = 0;
  await expect(http(gmail, () => (n++, quota('rateLimitExceeded'))).raw('https://gmail.googleapis.com/')).rejects.toMatchObject({ name: 'RateLimitError', retryAfterMs: 60_000 });
  expect(n).toBe(1);
  await expect(http(gmail, () => quota('dailyLimitExceeded')).raw('https://gmail.googleapis.com/')).rejects.toMatchObject({ retryAfterMs: 3_600_000 });
  await expect(http(gmail, () => quota('insufficientPermissions')).raw('https://gmail.googleapis.com/')).rejects.toMatchObject({ name: 'ProviderError', status: 403 });
});
const gm = (id: string, labelIds: string[]) => ({
  id, threadId: 't', labelIds, internalDate: '1764670000000', snippet: 'Bonjour',
  payload: { headers: [{ name: 'From', value: '"Martin, Paul" <Paul@X.fr>' }, { name: 'To', value: '"A, B" <a@b.c>, d@e.f' }, { name: 'Subject', value: 'Lancement' }, { name: 'Message-ID', value: '<1@x>' }], parts: [{ mimeType: 'text/html', body: { data: b64('<p>Salut</p><script>x</script>') } }, { partId: '2', filename: 'a.pdf', mimeType: 'application/pdf', body: { attachmentId: 'z', size: 9 } }] },
});
test('Gmail : relève complète, puis incrémentale, puis historique expiré', async () => {
  const full: Route = (u) => (u.pathname.endsWith('/profile') ? { historyId: '10' } : u.pathname.endsWith('/messages') ? { messages: [{ id: 'a' }] } : u.pathname.endsWith('/history') ? reply({}, 404) : gm('a', ['INBOX', 'UNREAD']));
  const r = await run(gmail, full);
  expect(r.cursors).toEqual({ history: '10' });
  expect(r.items[0]).toMatchObject({ fromName: 'Martin, Paul', fromEmail: 'paul@x.fr', to: ['a@b.c', 'd@e.f'], bodyText: 'Salut', read: false, archived: false, attachments: [{ id: '2' }], event: { kind: 'email', dedupeKey: '<1@x>' } });
  expect((await run(gmail, full, { history: '1' })).cursors).toEqual({ history: '10' });
  const inc = await run(gmail, (u) => (u.pathname.endsWith('/history') ? { historyId: '12', history: [{ messages: [{ id: 'a' }, { id: 'b' }], messagesDeleted: [{ message: { id: 'b' } }] }] } : gm('a', [])), { history: '10' });
  expect(inc.items.map((i) => i.type)).toEqual(['email', 'delete']);
  expect(inc.items[0]).toMatchObject({ archived: true, event: undefined });
  expect(inc.cursors.history).toBe('12');
});
test('Gmail : première relève par étapes, reprise au curseur, jeton de page périmé', async () => {
  const reads: string[] = [];
  const route: Route = (u) => {
    if (u.pathname.endsWith('/profile')) return { historyId: '10' };
    if (!u.pathname.endsWith('/messages')) { const id = u.pathname.split('/').pop()!; reads.push(id); return gm(id, []); }
    const n = Number(u.searchParams.get('pageToken') ?? 0);
    return n === 99 ? reply({}, 400) : { messages: [{ id: `m${n}` }], nextPageToken: n < 4 ? String(n + 1) : undefined };
  };
  const a = await run(gmail, route);
  expect(a.cursors.history).toBeUndefined();
  expect(a.pause).toBe(60_000);
  const b = await run(gmail, route, a.cursors), c = await run(gmail, route, b.cursors);
  expect(reads).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
  expect([c.cursors, c.pause]).toEqual([{ history: '10', backfill: '' }, undefined]);
  expect((await run(gmail, route, { backfill: '10|3|99' })).items).toHaveLength(2);
});
test('Gmail : un long historique avance page par page', async () => {
  const r = await run(gmail, (u) => {
    if (!u.pathname.endsWith('/history')) return gm(u.pathname.split('/').pop()!, []);
    const n = Number(u.searchParams.get('pageToken') ?? 0);
    return { historyId: '99', nextPageToken: String(n + 1), history: [{ id: `${20 + n}`, messages: [{ id: `h${n}` }] }] };
  }, { history: '10' });
  expect([r.cursors.history, r.pause]).toEqual(['21', 60_000]);
});
test('Google Calendar : annulation et jeton expiré', async () => {
  let calls = 0;
  const r = await run(googleCalendar, (u) => (calls++, u.searchParams.has('syncToken') ? reply({}, 410) : { nextSyncToken: 'n', items: [{ id: 'x', status: 'cancelled' }, { id: 'y', summary: 'Point', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } }] }), { events: `old|${Date.parse('2026-12-01')}` });
  expect(calls).toBe(2);
  expect(r.items).toMatchObject([{ type: 'delete' }, { allDay: true, title: 'Point' }]);
  expect(r.cursors.events).toMatch(/^n\|/);
});
test('Outlook : pagination et suppression ; lien de pagination étranger refusé', async () => {
  const r = await run(outlook, (u) => (u.searchParams.has('p2') ? { value: [{ id: 'b', '@removed': {} }], '@odata.deltaLink': 'https://graph.microsoft.com/d' } : { value: [{ id: 'a', subject: 'S', receivedDateTime: '2026-12-01T00:00:00Z' }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/x?p2=1' }));
  expect(r.items.map((i) => i.type)).toEqual(['email', 'delete']);
  expect(r.cursors.inbox).toBe('https://graph.microsoft.com/d');
  await expect(run(outlook, () => ({ value: [], '@odata.nextLink': 'https://evil.example/' }))).rejects.toThrow('Hôte non autorisé');
});
test('Slack : mention, fil, curseur', async () => {
  const r = await run(slackConnector, (u) => {
    const m = u.pathname.split('/').pop();
    if (m === 'users.list') return { ok: true, members: [{ id: 'U1', name: 'moi' }, { id: 'U2', name: 'paul' }] };
    if (m === 'users.conversations') return { ok: true, channels: [{ id: 'C1', name: 'general' }] };
    if (m === 'conversations.history') return { ok: true, messages: [{ type: 'message', ts: '1796200000.1', user: 'U2', text: 'Salut <@U1>', reply_count: 1, thread_ts: '1796200000.1' }] };
    return { ok: true, messages: [{ ts: '1796200000.1', thread_ts: '1796200000.1' }, { ts: '1796200001.0', thread_ts: '1796200000.1', user: 'U1', text: 'ok' }] };
  }, {}, { userId: 'U1', baseUrl: 'https://x.slack.com/' });
  expect(r.items).toMatchObject([{ text: 'Salut @moi', mentionsMe: true, event: { kind: 'mention' } }, { threadId: '1796200000.1', event: undefined }]);
  expect(r.cursors.C1).toBe('1796200000.1');
  await expect(run(slackConnector, () => ({ ok: false, error: 'token_revoked' }))).rejects.toBeInstanceOf(AuthError);
});
test('Notion s’arrête au curseur ; GitHub construit les liens', async () => {
  const p = (id: string, d: string) => ({ object: 'page', id, last_edited_time: d, url: 'https://notion.so/x', properties: { N: { type: 'title', title: [{ plain_text: id }] } } });
  const r = await run(notion, (u) => (u.pathname.endsWith('/search') ? { has_more: true, next_cursor: 'c', results: [p('neuf', '2026-12-02T10:00:00.000Z'), p('vieux', '2020-01-01T00:00:00.000Z')] } : { results: [{ type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'corps' }] } }] }), { edited: '2026-12-01T00:00:00.000Z' });
  expect(r.items).toMatchObject([{ title: 'neuf', excerpt: 'corps' }]);
  const g = await run(github, (u) => (u.pathname === '/notifications' ? [{ id: '1', reason: 'review_requested', unread: true, updated_at: '2026-12-01T00:00:00Z', repository: { full_name: 'o/r', html_url: 'https://github.com/o/r' }, subject: { type: 'PullRequest', title: 'PR', url: 'https://api.github.com/repos/o/r/pulls/5' } }] : { items: [] }));
  expect(g.items[0]).toMatchObject({ event: { url: 'https://github.com/o/r/pull/5', important: true } });
});
test('OAuth : PKCE dans l’URL et à l’échange, refus explicite', async () => {
  const u = new URL(authorizeUrl(gmail.oauth!, { clientId: 'id', redirectUri: 'https://a/cb', state: 's', challenge: 'ch' }));
  expect([u.searchParams.get('code_challenge'), u.searchParams.get('state')]).toEqual(['ch', 's']);
  let body = '';
  const t = await exchangeCode(gmail.oauth!, { clientId: 'i', clientSecret: 's' }, { code: 'c', redirectUri: 'r', verifier: 'v' }, async (_, i) => { body = String(i?.body); return reply({ access_token: 'a', expires_in: 3600, scope: 'x y' }); });
  expect(body).toContain('code_verifier=v');
  expect(t.scopes).toEqual(['x', 'y']);
  await expect(exchangeCode(gmail.oauth!, { clientId: 'i', clientSecret: 's' }, { code: 'c', redirectUri: 'r', verifier: 'v' }, async () => reply({ error: 'invalid_grant' }, 400))).rejects.toBeInstanceOf(AuthError);
});
test('MIME sans injection d’en-tête ; adresses ; identifiants uniques', () => {
  const m = buildMime({ to: ['a@b.c'], cc: [], subject: 'x\r\nBcc: z@z', body: 'é', asDraft: false });
  expect(m.split('\r\n\r\n')[0]).not.toMatch(/^Bcc/m);
  expect(addressList('')).toEqual([]);
  expect(new Set(connectors.map((c) => c.id)).size).toBe(connectors.length);
});
