/** Aperçu web de développement seulement : rien n'est écrit sur disque. */
const memory = new Map<string, string>();
export const secrets = { get: (k: string) => memory.get(k) ?? null, set: async (k: string, v: string | null) => { if (v === null) memory.delete(k); else memory.set(k, v); } };
export const readCache = async (): Promise<unknown> => null;
export const writeCache = async (_: unknown) => {};
export const clearCache = async () => {};
