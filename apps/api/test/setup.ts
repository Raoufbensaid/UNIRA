import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRuntime, syncIntegration, type Runtime } from '@unira/engine';
import { createApp } from '../src/app';

const root = resolve(import.meta.dirname, '../../..');
try { process.loadEnvFile(join(root, '.env')); } catch { /* la CI fournit l'environnement */ }

/** Base `_test` dédiée : jamais celle de développement. */
export async function start(over: Parameters<typeof createRuntime>[1] = {}) {
  const url = process.env.DATABASE_URL!.replace(/\/unira(_test)?$/, '/unira_test');
  if (!url.endsWith('/unira_test')) throw new Error('Les tests exigent une base unira_test');
  execFileSync(process.execPath, [join(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], { cwd: join(root, 'packages/database'), env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore' });
  const outbox = mkdtempSync(join(tmpdir(), 'unira-'));
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' });
  const rt = createRuntime({ ...process.env, NODE_ENV: 'test', DATABASE_URL: url, REDIS_PREFIX: 'unira-test', OUTBOX_DIR: outbox, SMTP_URL: '', WEB_URL: 'http://web.test', API_PUBLIC_URL: 'http://web.test', SLACK_SIGNING_SECRET: 'slack-secret', DEMO_CONNECTOR: '1', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', SENTRY_DSN: '' }, over);
  process.env.DEMO_CONNECTOR = '1';
  await rt.db.$executeRawUnsafe('TRUNCATE "User", "Organization", "AuditLog", "OAuthState", "WebhookDelivery" CASCADE');
  await rt.sync.obliterate({ force: true }); await rt.actions.obliterate({ force: true });
  for (const k of await rt.redis.keys('unira-test:limit:*')) await rt.redis.del(k);
  const { app, close } = await createApp(rt);
  await app.listen(0, '127.0.0.1');
  const base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  const mails = () => readdirSync(outbox).sort().map((f) => JSON.parse(readFileSync(join(outbox, f), 'utf8')) as { to: string; text: string });
  const tokenFor = (to: string) => /#([\w-]+)/.exec(mails().filter((m) => m.to === to).at(-1)!.text)![1]!;
  return { rt, base, mails, tokenFor, stop: async () => { await close(); await rt.close(); } };
}
export type Env = Awaited<ReturnType<typeof start>>;

export class Client {
  cookie = ''; org = '';
  constructor(private base: string) {}
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`${this.base}/api${path}`, { method, redirect: 'manual', headers: { 'x-unira': '1', ...(this.cookie ? { cookie: this.cookie } : {}), ...(this.org ? { 'x-org-id': this.org } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!;
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  }
  get = (p: string) => this.call('GET', p);
  post = (p: string, b: unknown = {}) => this.call('POST', p, b);
  patch = (p: string, b: unknown) => this.call('PATCH', p, b);
  del = (p: string, b?: unknown) => this.call('DELETE', p, b);
}
export const PASSWORD = 'correct horse battery';
export async function signup(e: Env, email: string) {
  for (const k of await e.rt.redis.keys('unira-test:limit:*')) await e.rt.redis.del(k);
  const c = new Client(e.base);
  await c.post('/auth/register', { name: email.split('@')[0], email, password: PASSWORD });
  await c.post('/auth/login', { email, password: PASSWORD });
  await c.post('/auth/verify', { token: e.tokenFor(email) });
  const me = (await c.get('/auth/me')).body;
  c.org = me.organizations[0].id;
  return Object.assign(c, { id: me.id as string, email });
}
export async function withDemo(rt: Runtime, c: Client) {
  const id = (await c.post('/integrations/connect', { provider: 'demo' })).body.connected as string;
  await syncIntegration(rt, id, 'test');
  return id;
}
