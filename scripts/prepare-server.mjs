// Crée deploy/production.env et deploy/.env pour un domaine. Ne remplace jamais un fichier existant, n'affiche aucun secret.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const domain = process.argv[2] ?? '';
if (!/^(localhost|([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})$/.test(domain)) { console.error('Usage : node scripts/prepare-server.mjs app.exemple.fr'); process.exit(1); }
const files = ['deploy/production.env', 'deploy/.env'], present = files.filter((f) => existsSync(f));
// Un seul des deux recréé donnerait un mot de passe de base différent, ou une clé de chiffrement perdue.
if (present.length) { console.error(`Déjà présent, rien n'a été changé : ${present.join(', ')}`); process.exit(1); }

const password = randomBytes(24).toString('hex'), url = `https://${domain}`;
const values = {
  NODE_ENV: 'production', DATABASE_URL: `postgresql://unira:${password}@postgres:5432/unira`, REDIS_URL: 'redis://redis:6379', WEB_URL: url, API_PUBLIC_URL: url,
  TOKEN_ENCRYPTION_KEYS: `1:${randomBytes(32).toString('base64')}`, TRUST_PROXY: '1', MAIL_FROM: `UNIRA <no-reply@${domain}>`, DEMO_CONNECTOR: '0',
};
const missing = new Set(Object.keys(values));
const env = readFileSync('.env.example', 'utf8').replace(/\r\n/g, '\n').replace(/^([A-Z_]+)=.*$/gm, (line, key) => {
  if (!(key in values)) return line;
  missing.delete(key);
  return `${key}=${values[key]}`;
});
if (missing.size) throw new Error(`Absent de .env.example : ${[...missing].join(', ')}`);
writeFileSync(files[0], env, { mode: 0o600, flag: 'wx' });
writeFileSync(files[1], `POSTGRES_PASSWORD=${password}\nUNIRA_DOMAIN=${domain}\n`, { mode: 0o600, flag: 'wx' });
console.log(`Créés : ${files.join(' et ')}.\nReste à remplir dans ${files[0]} : SMTP_URL et MAIL_FROM (obligatoires), puis les services voulus.\nGardez une copie de TOKEN_ENCRYPTION_KEYS hors du serveur.`);
