// Crée .env depuis .env.example avec des secrets aléatoires. Ne remplace jamais un .env existant.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
if (existsSync('.env')) { console.log('.env existe déjà, inchangé.'); process.exit(0); }
const pw = randomBytes(18).toString('hex');
const env = readFileSync('.env.example', 'utf8')
  .replaceAll('__DB_PASSWORD__', pw)
  .replaceAll('__KEY__', () => randomBytes(32).toString('base64'));
writeFileSync('.env', env, { mode: 0o600 });
console.log('.env créé avec des secrets locaux aléatoires.');
