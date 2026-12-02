import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

// Jamais copié vers un autre appareil ni dans une sauvegarde.
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const secrets = {
  get: (k: string) => SecureStore.getItem(k, options),
  set: (k: string, v: string | null) => (v === null ? SecureStore.deleteItemAsync(k, options) : SecureStore.setItemAsync(k, v, options)),
};

const KEY = 'unira-cache-key';
const file = () => new File(Paths.cache, 'unira-cache.bin');
/** Cache hors ligne chiffré en AES-GCM ; la clé reste dans le trousseau du téléphone. */
export async function readCache(): Promise<unknown> {
  const hex = secrets.get(KEY), f = file();
  if (!hex || !f.exists) return null;
  const key = await AESEncryptionKey.import(hex, 'hex');
  const plain = await aesDecryptAsync(AESSealedData.fromCombined(await f.bytes()), key);
  return JSON.parse(new TextDecoder().decode(plain as Uint8Array));
}
export async function writeCache(data: unknown) {
  let hex = secrets.get(KEY);
  if (!hex) { hex = await (await AESEncryptionKey.generate()).encoded('hex'); await secrets.set(KEY, hex); }
  const sealed = await aesEncryptAsync(new TextEncoder().encode(JSON.stringify(data)), await AESEncryptionKey.import(hex, 'hex'));
  const f = file();
  if (!f.exists) f.create();
  f.write((await sealed.combined()) as Uint8Array);
}
export async function clearCache() {
  if (file().exists) file().delete();
  await secrets.set(KEY, null);
}
