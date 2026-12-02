import { argon2, createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// ── Mots de passe : Argon2id, paramètres OWASP (19 Mio, 2 passes) ──
const argon = promisify(argon2) as unknown as (alg: 'argon2id', p: object) => Promise<Buffer>;
const PARAMS = { parallelism: 1, tagLength: 32, memory: 19456, passes: 2 };

export async function hashPassword(password: string) {
  const nonce = randomBytes(16);
  const tag = await argon('argon2id', { ...PARAMS, message: password, nonce });
  return `argon2id$${nonce.toString('base64')}$${tag.toString('base64')}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [alg, nonce, tag] = stored.split('$');
  if (alg !== 'argon2id' || !nonce || !tag) return false;
  const actual = await argon('argon2id', { ...PARAMS, message: password, nonce: Buffer.from(nonce, 'base64') });
  return safeEqual(actual, Buffer.from(tag, 'base64'));
}

// ── Jetons opaques : seule l'empreinte est stockée ──
export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export function safeEqual(a: Buffer | string, b: Buffer | string) {
  const x = typeof a === 'string' ? Buffer.from(a) : a;
  const y = typeof b === 'string' ? Buffer.from(b) : b;
  return x.length === y.length && timingSafeEqual(x, y);
}
export const hmacSha256 = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');

// ── Chiffrement des jetons OAuth au repos ──
/** `aad` lie le texte chiffré à son propriétaire : une ligne copiée ailleurs ne se déchiffre pas. */
export class TokenCipher {
  private keys = new Map<string, Buffer>();
  private current: string;
  /** Format "2:BASE64,1:BASE64" : la première clé chiffre, toutes déchiffrent. */
  constructor(spec: string | undefined) {
    for (const part of (spec ?? '').split(',').filter(Boolean)) {
      const i = part.indexOf(':');
      const key = Buffer.from(part.slice(i + 1), 'base64');
      if (i < 1 || key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEYS : chaque clé doit avoir la forme version:base64 de 32 octets');
      this.keys.set(part.slice(0, i), key);
    }
    const first = this.keys.keys().next().value;
    if (!first) throw new Error('TOKEN_ENCRYPTION_KEYS manquant');
    this.current = first;
  }
  encrypt(plain: string, aad: string) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.keys.get(this.current)!, iv).setAAD(Buffer.from(aad));
    const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return `v${this.current}.${Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url')}`;
  }
  decrypt(value: string, aad: string) {
    const dot = value.indexOf('.');
    const key = this.keys.get(value.slice(1, dot));
    if (!key) throw new Error('Clé de chiffrement inconnue');
    const raw = Buffer.from(value.slice(dot + 1), 'base64url');
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(aad));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
  }
}
