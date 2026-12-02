import { createEmbedder, createLlm, type Embedder, type Llm } from '@unira/ai';
import { TokenCipher } from '@unira/auth';
import { createDb, type Db } from '@unira/database';
import type { FetchLike } from '@unira/integrations';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { loadConfig, type Config } from './config';

export type SyncJobData = { integrationId: string; reason: string };
export type AutomationSubject = { title: string; snippet?: string; actor?: string; provider?: string; important?: boolean; url?: string; eventId?: string; calendarId?: string };
export type ActionJobData =
  | { type: 'automation'; automationId: string; triggerKey: string; subject: AutomationSubject }
  | { type: 'mail-update'; emailId: string; change: { read?: boolean; starred?: boolean; archived?: boolean } };

/** Dépendances communes à l'API et au worker. Les tests remplacent `fetcher` et `llm`. */
export type Runtime = {
  config: Config; db: Db; redis: Redis; cipher: TokenCipher; fetcher: FetchLike; llm: Llm | null; embedder: Embedder | null;
  sync: Queue<SyncJobData>; actions: Queue<ActionJobData>; prefix: string; close(): Promise<void>;
};
const keep = { removeOnComplete: true, removeOnFail: { count: 500 } };

export function createRuntime(env: Record<string, string | undefined> = process.env, over: Partial<Pick<Runtime, 'fetcher' | 'llm' | 'embedder'>> = {}): Runtime {
  const config = loadConfig(env);
  const db = createDb(config.DATABASE_URL);
  const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
  const prefix = env.REDIS_PREFIX || 'unira';
  const opts = { connection: redis, prefix };
  const sync = new Queue<SyncJobData>('sync', { ...opts, defaultJobOptions: { ...keep, attempts: 4, backoff: { type: 'exponential', delay: 15_000 } } });
  const actions = new Queue<ActionJobData>('actions', { ...opts, defaultJobOptions: { ...keep, attempts: 4, backoff: { type: 'exponential', delay: 5_000 } } });
  return {
    config, db, redis, prefix, cipher: new TokenCipher(config.TOKEN_ENCRYPTION_KEYS), fetcher: fetch, llm: createLlm(env), embedder: createEmbedder(env), sync, actions, ...over,
    async close() { await sync.close(); await actions.close(); await db.$disconnect(); redis.disconnect(); },
  };
}

/** Une seule relève en attente par intégration : l'identifiant de tâche sert de verrou. */
export async function enqueueSync(rt: Runtime, integrationId: string, reason: string) {
  const jobId = `sync-${integrationId}`;
  const old = await rt.sync.getJob(jobId);
  if (old && (await old.isFailed())) await old.remove().catch(() => {});
  await rt.sync.add('sync', { integrationId, reason }, { jobId });
}

// ── Temps réel : worker et API publient, l'API relaie aux WebSockets ──
export type Live = { userId: string; orgId: string; type: 'sync' | 'inbox' | 'notification' | 'tasks'; data?: unknown };
export const channel = (rt: Pick<Runtime, 'prefix'>) => `${rt.prefix}:realtime`;
export const publish = (rt: Runtime, m: Live) => rt.redis.publish(channel(rt), JSON.stringify(m));

export const audit = (rt: Pick<Runtime, 'db'>, a: { organizationId?: string; actorId?: string; action: string; target?: string; metadata?: object; ip?: string }) =>
  rt.db.auditLog.create({ data: { ...a, metadata: a.metadata ?? {} } });
