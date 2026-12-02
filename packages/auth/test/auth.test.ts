import { randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';
import { TokenCipher, hashPassword, safeEqual, verifyPassword } from '../src/index';
const key = () => randomBytes(32).toString('base64');

test('mot de passe', async () => {
  const h = await hashPassword('correct horse');
  expect(await verifyPassword('correct horse', h)).toBe(true);
  expect(await verifyPassword('autre', h)).toBe(false);
  expect(await verifyPassword('x', 'n/importe')).toBe(false);
});
test('chiffrement lié au propriétaire, rotation, altération', () => {
  const k1 = `1:${key()}`;
  const old = new TokenCipher(k1).encrypt('secret', 'int-a');
  const rotated = new TokenCipher(`2:${key()},${k1}`);
  expect(rotated.decrypt(old, 'int-a')).toBe('secret');
  expect(rotated.encrypt('x', 'a')).toMatch(/^v2\./);
  expect(() => rotated.decrypt(old, 'int-b')).toThrow();
  const raw = Buffer.from(old.slice(3), 'base64url');
  raw[raw.length - 1]! ^= 1;
  expect(() => rotated.decrypt(`v1.${raw.toString('base64url')}`, 'int-a')).toThrow();
  expect(() => new TokenCipher('')).toThrow();
  expect(() => new TokenCipher('1:court')).toThrow();
});
test('comparaison de longueurs différentes', () => expect(safeEqual('a', 'ab')).toBe(false));
