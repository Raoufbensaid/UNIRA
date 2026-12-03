// Essai de la pile complète, sur https://localhost uniquement : inscription, e-mail, connexion, données, temps réel.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

// Le certificat racine local de Caddy est fourni par NODE_EXTRA_CA_CERTS : TLS reste vérifié.
const site = 'https://localhost', email = 'essai@example.test', password = randomBytes(16).toString('hex');
let cookie = '';
const call = async (path, body) => {
  const r = await fetch(`${site}/api${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-unira': '1', origin: site, cookie }, body: body && JSON.stringify(body) });
  const text = await r.text(), set = r.headers.get('set-cookie');
  assert.ok(r.ok, `${path} : ${r.status} ${text}`);
  if (set) { assert.match(set, /HttpOnly/i); assert.match(set, /Secure/i); cookie = set.split(';')[0]; }
  return JSON.parse(text);
};
const until = async (what, fn) => {
  for (let i = 0; i < 90; i++) { const v = await fn().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error(`Délai dépassé : ${what}`);
};

await until('API', async () => (await fetch(`${site}/api/health`)).ok);
const login = await until('site', async () => { const r = await fetch(`${site}/login`); return r.ok && r; });
assert.match(login.headers.get('content-security-policy') ?? '', /wss:\/\/localhost/);
assert.equal((await fetch(`${site}/api/docs`)).status, 404, 'documentation de l’API exposée');

await call('/auth/register', { name: 'Essai', email, password });
const mail = 'http://127.0.0.1:8025/api/v1';
const id = await until('e-mail', async () => (await (await fetch(`${mail}/messages`)).json()).messages[0]?.ID);
const token = (await (await fetch(`${mail}/message/${id}`)).json()).Text.match(/\/verify#([\w-]+)/)?.[1];
assert.ok(token, 'lien de confirmation absent');
await call('/auth/login', { email, password });
await call('/auth/verify', { token });
const day = (n) => encodeURIComponent(new Date(Date.now() + n * 864e5).toISOString());
await call(`/dashboard?from=${day(0)}&to=${day(1)}`);

const { ticket } = await call('/auth/ws-ticket', {});
await new Promise((ok, ko) => {
  const ws = new WebSocket(`wss://localhost/ws?ticket=${encodeURIComponent(ticket)}`), timer = setTimeout(() => ko(new Error('temps réel muet')), 15_000);
  ws.onmessage = (m) => { if (JSON.parse(m.data).type === 'ready') { clearTimeout(timer); ws.close(); ok(); } };
  ws.onerror = () => { clearTimeout(timer); ko(new Error('temps réel refusé')); };
});
console.log('Pile complète : réussi.');
