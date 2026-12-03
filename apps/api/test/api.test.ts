import { hmacSha256 } from '@unira/auth';
import { cleanup, promoteDuplicates, pushMailChange, revertMailChange, runAutomation, saveItem, syncIntegration, triggerTimed } from '@unira/engine';
import type { Llm } from '@unira/ai';
import Stripe from 'stripe';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, PASSWORD, signup, start, withDemo, type Env } from './setup';

let e: Env;
let google: (url: string, init?: RequestInit) => Response | undefined = () => undefined;
const llm: Llm & { prompt: string; reply: string } = { model: 'test', prompt: '', reply: 'Jeudi [1]. Faux [99].', async complete(p) { this.prompt = p.turns.at(-1)!.content; return { text: this.reply, inputTokens: 10, outputTokens: 5 }; } };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
beforeAll(async () => { e = await start({ llm, fetcher: async (u, i) => google(String(u), i) ?? json({ error: 'inattendu' }, 404) }); });
afterAll(() => e.stop());

describe('authentification', () => {
  it('bloque l’accès avant vérification, puis l’ouvre', async () => {
    const c = new Client(e.base);
    expect((await c.post('/auth/register', { name: 'Ana', email: ' Ana@Test.fr'.trim(), password: 'court' })).status).toBe(400);
    await c.post('/auth/register', { name: 'Ana', email: 'ana@test.fr', password: PASSWORD });
    expect((await c.post('/auth/login', { email: 'ana@test.fr', password: 'mauvais' })).status).toBe(401);
    await c.post('/auth/login', { email: 'ana@test.fr', password: PASSWORD });
    expect((await c.get('/inbox')).body.code).toBe('email_unverified');
    // Un autre compte connecté ne peut pas valider cette adresse.
    const other = await signup(e, 'tiers@test.fr');
    const token = e.tokenFor('ana@test.fr');
    await e.rt.db.user.update({ where: { email: 'tiers@test.fr' }, data: { emailVerifiedAt: null } });
    expect((await other.post('/auth/verify', { token })).status).toBe(400);
    expect((await c.post('/auth/verify', { token })).status).toBe(201);
    expect((await c.get('/inbox')).status).toBe(200);
  });
  it('n’expose pas l’existence d’un compte et ne stocke aucun jeton en clair', async () => {
    const c = await signup(e, 'bob@test.fr');
    const again = await new Client(e.base).post('/auth/register', { name: 'X', email: 'bob@test.fr', password: 'autre mot de passe' });
    const fresh = await new Client(e.base).post('/auth/register', { name: 'X', email: 'neuf@test.fr', password: 'autre mot de passe' });
    expect([again.status, again.body]).toEqual([fresh.status, fresh.body]);
    const raw = c.cookie.split('=')[1]!;
    expect((await e.rt.db.session.findMany()).some((s) => s.tokenHash === raw)).toBe(false);
  });
  it('refuse les requêtes intersites', async () => {
    const c = await signup(e, 'csrf@test.fr');
    expect((await c.call('POST', '/tasks', { title: 'x' }, { 'x-unira': '' })).status).toBe(403);
    expect((await c.call('POST', '/tasks', { title: 'x' }, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await c.call('POST', '/tasks', { title: 'x' }, { origin: 'http://web.test' })).status).toBe(201);
  });
  it('réinitialisation : lien à usage unique, sessions fermées', async () => {
    const c = await signup(e, 'reset@test.fr');
    await new Client(e.base).post('/auth/forgot', { email: 'reset@test.fr' });
    // L'envoi se fait après la réponse.
    await expect.poll(() => e.mails().filter((m) => m.to === 'reset@test.fr').length).toBe(2);
    const token = e.tokenFor('reset@test.fr');
    const n = new Client(e.base);
    const both = await Promise.all([n.post('/auth/reset', { token, password: 'nouveau mot de passe' }), n.post('/auth/reset', { token, password: 'nouveau mot de passe' })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await c.get('/auth/me')).status).toBe(401);
    expect((await n.post('/auth/login', { email: 'reset@test.fr', password: 'nouveau mot de passe' })).status).toBe(201);
  });
  it('limite les essais de connexion par adresse', async () => {
    const c = new Client(e.base);
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await c.post('/auth/login', { email: 'force@test.fr', password: 'x' })).status;
    expect(last).toBe(429);
  });
});

describe('isolation des locataires', () => {
  it('aucune lecture ni écriture croisée, même avec un identifiant connu', async () => {
    const a = await signup(e, 'loc-a@test.fr'), b = await signup(e, 'loc-b@test.fr');
    const source = await withDemo(e.rt, a);
    const event = (await a.get('/inbox')).body.items[0], mail = (await a.get('/mail')).body.items[0], meeting = await e.rt.db.calendarEvent.findFirstOrThrow({ where: { integrationId: source } });
    const task = (await a.post('/tasks', { title: 'privé' })).body;
    for (const p of [`/inbox/${event.id}`, `/mail/${mail.id}`, `/calendar/${meeting.id}/brief`, `/integrations/${source}/jobs`]) expect([p, (await b.get(p)).status]).toEqual([p, 404]);
    expect((await b.patch('/inbox', { ids: [event.id], set: { archived: true } })).body.updated).toBe(0);
    expect((await b.patch(`/mail/${mail.id}`, { read: true })).status).toBe(404);
    expect((await b.patch(`/tasks/${task.id}`, { done: true })).status).toBe(404);
    expect((await b.del(`/integrations/${source}`)).status).toBe(404);
    expect((await b.get('/search?q=lancement')).body.hits).toEqual([]);
    b.org = a.org;
    expect((await b.get('/inbox')).status).toBe(403);
    expect((await b.get('/org/members')).status).toBe(403);
  });
  it('un administrateur ne lit pas les contenus d’un membre', async () => {
    const owner = await signup(e, 'patron@test.fr'), m = await signup(e, 'membre@test.fr');
    await owner.post('/org/invitations', { email: m.email, role: 'MEMBER' });
    const token = e.tokenFor(m.email);
    expect((await owner.post('/org/invitations/accept', { token })).status).toBe(403);
    expect((await m.post('/org/invitations/accept', { token })).body.organizationId).toBe(owner.org);
    m.org = owner.org;
    await withDemo(e.rt, m);
    expect((await m.get('/inbox')).body.items.length).toBeGreaterThan(3);
    expect((await owner.get('/inbox')).body.items).toEqual([]);
    expect((await owner.get('/search?q=lancement')).body.hits).toEqual([]);
    // Rôles : un membre ne gère rien, le dernier propriétaire reste en place.
    expect((await m.patch('/org', { name: 'piraté' })).status).toBe(403);
    expect((await m.patch(`/org/members/${owner.id}`, { role: 'GUEST' })).status).toBe(403);
    expect((await m.post('/billing/checkout', { plan: 'pro' })).status).toBe(403);
    expect((await owner.patch(`/org/members/${owner.id}`, { role: 'MEMBER' })).status).toBe(409);
    expect((await owner.post('/org/invitations', { email: 'trop@test.fr' })).body.code).toBe('plan_limit');
    // Le départ efface les contenus du membre dans cette organisation.
    expect((await owner.del(`/org/members/${m.id}`)).status).toBe(200);
    expect(await e.rt.db.email.count({ where: { organizationId: owner.org } })).toBe(0);
  });
});

describe('synchronisation', () => {
  it('rejouer une relève ne duplique rien et préserve l’état choisi', async () => {
    const c = await signup(e, 'sync@test.fr');
    const id = await withDemo(e.rt, c);
    const before = (await c.get('/inbox')).body;
    const i = await e.rt.db.integration.findUniqueOrThrow({ where: { id } });
    const item = { type: 'event' as const, externalId: 'fixe', event: { kind: 'issue' as const, title: 'Fixe', occurredAt: new Date() } };
    const target = (await saveItem(e.rt, i, item))!;
    await c.patch('/inbox', { ids: [target.id], set: { archived: true, starred: true } });
    await saveItem(e.rt, i, item);
    await e.rt.db.syncCursor.deleteMany({ where: { integrationId: id } });
    await syncIntegration(e.rt, id, 'rejeu');
    const after = await e.rt.db.unifiedEvent.findMany({ where: { integrationId: id } });
    expect(after).toHaveLength(before.items.length + 1);
    expect(after.find((x) => x.id === target.id)).toMatchObject({ archived: true, starred: true });
    // Une activité nouvelle le ramène dans la boîte.
    await saveItem(e.rt, i, { ...item, event: { ...item.event, occurredAt: new Date(Date.now() + 1000) } });
    expect((await c.get('/inbox')).body.items[0].title).toBe('Fixe');
  });
  it('déduplique un même fait vu par deux sources et réaffiche la copie si l’original part', async () => {
    const c = await signup(e, 'dedupe@test.fr');
    const mk = (n: string) => e.rt.db.integration.create({ data: { organizationId: c.org, userId: c.id, provider: 'gmail', externalAccountId: n, accountLabel: n, scopes: [] } });
    const [x, y] = [await mk('1'), await mk('2')];
    const item = { type: 'event' as const, externalId: 'z', event: { kind: 'email' as const, title: 'Même message', occurredAt: new Date(), dedupeKey: '<m@x>' } };
    await saveItem(e.rt, x, item); await saveItem(e.rt, y, item);
    expect((await c.get('/inbox')).body.items).toHaveLength(1);
    await c.del(`/integrations/${x.id}`);
    expect((await c.get('/inbox')).body.items).toHaveLength(1);
    expect(await promoteDuplicates(e.rt, c.org, c.id)).toBe(0);
  });
  it('les limites de l’offre s’appliquent aux sources', async () => {
    const c = await signup(e, 'limite@test.fr');
    for (const n of ['1', '2', '3']) await e.rt.db.integration.create({ data: { organizationId: c.org, userId: c.id, provider: 'gmail', externalAccountId: n, accountLabel: n, scopes: [] } });
    expect((await c.post('/integrations/connect', { provider: 'demo' })).status).toBe(402);
  });
  it('la conservation efface les contenus anciens', async () => {
    const c = await signup(e, 'retention@test.fr');
    await withDemo(e.rt, c);
    await cleanup(e.rt, new Date(Date.now() + 400 * 864e5));
    expect(await e.rt.db.email.count({ where: { userId: c.id } })).toBe(0);
  });
});

describe('OAuth', () => {
  it('lie l’état à la session, chiffre les jetons, actualise puis signale la révocation', async () => {
    const c = await signup(e, 'oauth@test.fr'), evil = await signup(e, 'oauth2@test.fr');
    const { url } = (await c.post('/integrations/connect', { provider: 'gmail' })).body;
    const q = new URL(url).searchParams, state = q.get('state')!;
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(q.get('redirect_uri')).toBe('http://web.test/api/integrations/callback');
    const calls: string[] = [];
    google = (u, i) => {
      calls.push(u);
      if (u.includes('/token')) { const p = new URLSearchParams(String(i?.body)); return json({ access_token: p.get('grant_type') === 'refresh_token' ? 'acces-2' : 'acces-1', refresh_token: p.get('grant_type') === 'refresh_token' ? undefined : 'refresh-1', expires_in: 3600, scope: 'a b' }); }
      if (u.includes('/userinfo')) return json({ sub: '42', email: 'oauth@gmail.com' });
      return undefined;
    };
    const cb = `/integrations/callback?state=${state}&code=abc`;
    expect((await evil.get(cb)).headers.get('location')).toContain('error=session');
    expect((await c.get(cb)).headers.get('location')).toBe('http://web.test/integrations?connected=gmail');
    expect((await c.get(cb)).headers.get('location')).toContain('error=state');
    const i = await e.rt.db.integration.findFirstOrThrow({ where: { userId: c.id }, include: { token: true } });
    expect(JSON.stringify(i.token)).not.toContain('acces-1');
    expect(JSON.stringify((await c.get('/integrations')).body)).not.toMatch(/token|acces/i);

    // Jeton expiré : deux relèves simultanées ne l'actualisent qu'une fois.
    await e.rt.db.encryptedToken.update({ where: { integrationId: i.id }, data: { expiresAt: new Date(0) } });
    calls.length = 0;
    const was = google;
    google = (u, x) => was(u, x) ?? json({ messages: [], history: [], historyId: '2' });
    await Promise.all([syncIntegration(e.rt, i.id, 'a'), syncIntegration(e.rt, i.id, 'b')]);
    expect(calls.filter((u) => u.includes('/token'))).toHaveLength(1);

    google = () => json({ error: 'révoqué' }, 401);
    await syncIntegration(e.rt, i.id, 'c');
    expect((await c.get('/integrations')).body[0].status).toBe('NEEDS_REAUTH');
    expect((await c.get('/notifications')).body.items[0].title).toContain('Reconnexion');
    google = () => undefined;
  });
  it('mobile : demande confirmation avant de rendre le code, et refuse une autre session', async () => {
    const c = await signup(e, 'mobile@test.fr'), evil = await signup(e, 'mobile2@test.fr');
    await e.rt.db.session.updateMany({ where: { userId: c.id }, data: { client: 'mobile' } });
    const { url } = (await c.post('/integrations/connect', { provider: 'gmail' })).body, state = new URL(url).searchParams.get('state')!;
    const anyone = new Client(e.base), cb = `/integrations/callback?state=${state}`;
    const page = await anyone.get(`${cb}&code=${encodeURIComponent('a"><script>')}`);
    expect([page.status, page.headers.get('location')]).toEqual([200, null]);
    expect(page.body).toContain('mobile@test.fr');
    expect(page.body).toContain('unira://integrations?state=');
    expect(page.body).not.toContain('<script>');
    expect((await anyone.get(`${cb}&error=access_denied`)).headers.get('location')).toBe('unira://integrations?error=denied');
    expect((await evil.post('/integrations/complete', { state, code: 'abc' })).status).toBe(400);
    await e.rt.db.oAuthState.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await anyone.get(`${cb}&code=abc`)).headers.get('location')).toContain('error=state');
  });
  it('limite du fournisseur : la source reste connectée et la relève est repoussée', async () => {
    const c = await signup(e, 'debit@test.fr');
    const { url } = (await c.post('/integrations/connect', { provider: 'gmail' })).body;
    google = (u) => (u.includes('/token') ? json({ access_token: 'x', expires_in: 3600 }) : u.includes('/userinfo') ? json({ sub: '7', email: 'l@gmail.com' }) : new Response('', { status: 429, headers: { 'retry-after': '600' } }));
    await c.get(`/integrations/callback?state=${new URL(url).searchParams.get('state')}&code=abc`);
    const { id } = await e.rt.db.integration.findFirstOrThrow({ where: { userId: c.id } });
    await syncIntegration(e.rt, id, 'test');
    const i = await e.rt.db.integration.findUniqueOrThrow({ where: { id }, include: { jobs: true } });
    expect([i.status, i.jobs[0]!.status]).toEqual(['CONNECTED', 'failed']);
    expect(i.nextSyncAt!.getTime() - Date.now()).toBeGreaterThan(500_000);
    google = () => undefined;
  });
  it('un refus de la messagerie rétablit l’état local et prévient l’utilisateur', async () => {
    const c = await signup(e, 'refus@test.fr');
    const { url } = (await c.post('/integrations/connect', { provider: 'gmail' })).body;
    google = (u) => (u.includes('/token') ? json({ access_token: 'x', expires_in: 3600 }) : u.includes('/userinfo') ? json({ sub: '8', email: 'r@gmail.com' }) : json({ error: 'non' }, 400));
    await c.get(`/integrations/callback?state=${new URL(url).searchParams.get('state')}&code=abc`);
    const i = await e.rt.db.integration.findFirstOrThrow({ where: { userId: c.id } });
    await saveItem(e.rt, i, { type: 'email', externalId: 'm1', threadId: 't1', fromName: 'P', fromEmail: 'p@test.fr', to: [], cc: [], subject: 'Contrat', snippet: '', bodyText: '', labels: [], attachments: [], read: false, starred: false, archived: false, draft: false, sentAt: new Date() });
    const mail = await e.rt.db.email.findFirstOrThrow({ where: { userId: c.id } });
    expect((await c.patch(`/mail/${mail.id}`, { archived: true })).status).toBe(200);
    expect((await e.rt.actions.getJobs(['waiting'])).some((j) => j.data.type === 'mail-update' && j.data.emailId === mail.id)).toBe(true);
    await expect(pushMailChange(e.rt, mail.id, { archived: true })).rejects.toThrow();
    await revertMailChange(e.rt, mail.id, { archived: true });
    expect((await e.rt.db.email.findUniqueOrThrow({ where: { id: mail.id } })).archived).toBe(false);
    expect((await c.get('/notifications')).body.items[0].title).toContain('Contrat');
    google = () => undefined;
  });
  it('annonce un connecteur non configuré sans rien simuler', async () => {
    const c = await signup(e, 'nc@test.fr');
    expect((await c.post('/integrations/connect', { provider: 'linear' })).body.code).toBe('not_configured');
  });
});

describe('webhooks signés', () => {
  it('Slack : signature, horodatage et rejeu', async () => {
    const send = (body: string, ts: number, secret = 'slack-secret') => fetch(`${e.base}/api/webhooks/slack`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-slack-request-timestamp': String(ts), 'x-slack-signature': `v0=${hmacSha256(secret, `v0:${ts}:${body}`)}` } });
    const now = Math.floor(Date.now() / 1000), body = JSON.stringify({ type: 'event_callback', event_id: 'Ev1', team_id: 'T1' });
    expect((await send(body, now, 'faux')).status).toBe(401);
    expect((await send(body, now - 900)).status).toBe(401);
    expect((await send(body, now)).status).toBe(201);
    expect((await send(body, now)).status).toBe(201);
    expect(await e.rt.db.webhookDelivery.count()).toBe(1);
  });
  it('Stripe : refuse une signature fausse et enregistre une facture signée', async () => {
    const c = await signup(e, 'stripe@test.fr');
    await e.rt.db.subscription.update({ where: { organizationId: c.org }, data: { stripeCustomerId: 'cus_1' } });
    const payload = JSON.stringify({ id: 'evt_1', object: 'event', type: 'invoice.paid', data: { object: { id: 'in_1', object: 'invoice', customer: 'cus_1', number: 'A-1', amount_due: 1200, currency: 'eur', status: 'paid', created: 1796000000, hosted_invoice_url: null } } });
    const signature = await new Stripe('sk_test_x').webhooks.generateTestHeaderStringAsync({ payload, secret: 'whsec_test' });
    const send = (s: string) => fetch(`${e.base}/api/billing/webhook`, { method: 'POST', body: payload, headers: { 'content-type': 'application/json', 'stripe-signature': s } });
    expect((await send('t=1,v1=00')).status).toBe(400);
    expect((await send(signature)).status).toBe(201);
    expect((await c.get('/billing')).body.invoices[0].number).toBe('A-1');
    expect((await c.get('/billing')).body.plan).toBe('free');
  });
});

describe('recherche et IA', () => {
  it('trouve sans accents ni pluriel et filtre', async () => {
    const c = await signup(e, 'cherche@test.fr');
    await withDemo(e.rt, c);
    const hits = (await c.get('/search?q=decisions%20comites')).body.hits;
    expect(hits[0].title).toContain('comité produit');
    expect((await c.get('/search?q=lancement&provider=slack')).body.hits).toEqual([]);
    expect((await c.get(`/search?q=${encodeURIComponent("'; DROP TABLE \"User\" --")}`)).status).toBe(200);
  });
  it('exige le consentement, cite de vraies sources et respecte le quota', async () => {
    const c = await signup(e, 'ia@test.fr');
    await withDemo(e.rt, c);
    expect((await c.post('/ai/ask', { question: 'Quand est le lancement ?' })).body.code).toBe('consent');
    await c.patch('/auth/me', { aiConsent: true });
    const r = (await c.post('/ai/ask', { question: 'Quand est le lancement du projet ?' })).body;
    expect(r.message.content).toBe('Jeudi [1]. Faux.');
    expect(r.message.sources).toHaveLength(1);
    expect(llm.prompt).toContain('<source n="1"');
    expect(await e.rt.db.task.count({ where: { creatorId: c.id } })).toBe(0);
    // Le guide de l'application est la dernière source, et peut être cité.
    const n = Number([...llm.prompt.matchAll(/<source n="([0-9]+)"/g)].at(-1)![1]), was = llm.reply;
    expect(llm.prompt).toMatch(new RegExp(`<source n="${n}" app="unira"[^]*Connecter Gmail[^]*Enterprise sur mesure`));
    llm.reply = `Espace unifié [${n}].`;
    expect((await c.post('/ai/ask', { question: 'À quoi sert UNIRA ?' })).body.message.sources).toMatchObject([{ n, title: 'Guide d’UNIRA', provider: 'unira' }]);
    llm.reply = was;
    await e.rt.db.aIUsage.createMany({ data: Array.from({ length: 30 }, () => ({ organizationId: c.org, userId: c.id, purpose: 'x', model: 'x', inputTokens: 0, outputTokens: 0 })) });
    expect((await c.post('/ai/ask', { question: 'Encore ?' })).body.code).toBe('plan_limit');
  });
});

describe('automatisations', () => {
  it('s’exécute une seule fois par fait, même après reprise', async () => {
    const c = await signup(e, 'auto@test.fr');
    const a = (await c.post('/automations', { name: 'Suivi', trigger: { type: 'event', kind: 'any' }, conditions: [{ field: 'title', op: 'contains', value: 'urgent' }], actions: [{ type: 'create_task', title: 'Traiter : {{title}}' }, { type: 'mark_important' }] })).body;
    const i = await e.rt.db.integration.create({ data: { organizationId: c.org, userId: c.id, provider: 'demo', externalAccountId: 'd', accountLabel: 'd', scopes: [] } });
    const ev = (await saveItem(e.rt, i, { type: 'event', externalId: 'u', event: { kind: 'email', title: 'Urgent', occurredAt: new Date() } }))!;
    const go = () => runAutomation(e.rt, a.id, `event:${ev.id}`, { title: 'Urgent', eventId: ev.id });
    await go(); await go();
    expect((await c.get('/tasks')).body.map((t: any) => t.title)).toEqual(['Traiter : Urgent']);
    expect((await c.get('/inbox')).body.items[0].important).toBe(true);
    expect((await c.get(`/automations/${a.id}/executions`)).body).toHaveLength(1);
    expect((await c.post('/automations', { name: 'x', trigger: { type: 'schedule', time: '09:00', days: [1] }, actions: [{ type: 'archive' }] })).status).toBe(400);
  });
  it('planifie dans le fuseau de l’utilisateur', async () => {
    const c = await signup(e, 'heure@test.fr');
    await c.patch('/auth/me', { timezone: 'Asia/Tokyo' });
    const a = (await c.post('/automations', { name: 'Matin', trigger: { type: 'schedule', time: '09:00', days: [1, 2, 3, 4, 5, 6, 7] }, actions: [{ type: 'notify', title: 'Bonjour' }] })).body;
    const jobs = async () => (await e.rt.actions.getJobs()).filter((j) => j.data.type === 'automation' && j.data.automationId === a.id).length;
    await triggerTimed(e.rt, new Date('2026-12-03T09:00:00Z')); expect(await jobs()).toBe(0);
    await triggerTimed(e.rt, new Date('2026-12-03T00:01:00Z')); await triggerTimed(e.rt, new Date('2026-12-03T00:02:00Z')); expect(await jobs()).toBe(1);
  });
});

describe('RGPD', () => {
  it('exporte puis efface le compte et ses contenus', async () => {
    const c = await signup(e, 'adieu@test.fr');
    await withDemo(e.rt, c);
    const x = (await c.get('/auth/export')).body;
    expect(x.emails.length).toBeGreaterThan(0);
    expect(JSON.stringify(x)).not.toMatch(/passwordHash|tokenHash|argon2id/);
    expect((await c.del('/auth/me', { password: 'faux' })).status).toBe(400);
    expect((await c.del('/auth/me', { password: PASSWORD })).status).toBe(200);
    expect(await e.rt.db.email.count({ where: { userId: c.id } })).toBe(0);
    expect(await e.rt.db.organization.count({ where: { id: c.org } })).toBe(0);
  });
});
