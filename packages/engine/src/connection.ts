import type { Integration } from '@unira/database';
import { AuthError, Http, credentialsFor, getConnector, refreshTokens, type Connector, type Ctx, type TokenSet } from '@unira/integrations';
import { notify } from './notify';
import { publish, type Runtime } from './runtime';

export const sealTokens = (rt: Pick<Runtime, 'cipher'>, integrationId: string, t: TokenSet, previousRefresh?: string | null) => ({
  accessToken: rt.cipher.encrypt(t.accessToken, integrationId),
  // Certains fournisseurs ne renvoient pas de nouveau jeton d'actualisation : on garde l'ancien.
  refreshToken: t.refreshToken ? rt.cipher.encrypt(t.refreshToken, integrationId) : (previousRefresh ?? null),
  expiresAt: t.expiresAt ?? null,
});

/** Jeton valide. La ligne est verrouillée pendant l'actualisation : un jeton tournant ne sert qu'une fois. */
async function accessToken(rt: Runtime, integration: Integration, connector: Connector) {
  const oauth = connector.oauth;
  if (!oauth) return '';
  return rt.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS ok FROM "EncryptedToken" WHERE "integrationId" = ${integration.id}::uuid FOR UPDATE`;
    const row = await tx.encryptedToken.findUnique({ where: { integrationId: integration.id } });
    if (!row) throw new AuthError('Aucun jeton enregistré');
    if (!row.expiresAt || row.expiresAt.getTime() > Date.now() + 120_000) return rt.cipher.decrypt(row.accessToken, integration.id);
    const credentials = credentialsFor(connector);
    if (!row.refreshToken || !credentials) throw new AuthError('Accès expiré');
    const fresh = await refreshTokens(oauth, credentials, rt.cipher.decrypt(row.refreshToken, integration.id), rt.fetcher);
    await tx.encryptedToken.update({ where: { integrationId: integration.id }, data: sealTokens(rt, integration.id, fresh, row.refreshToken) });
    return fresh.accessToken;
  }, { timeout: 45_000, maxWait: 45_000 });
}

async function needsReauth(rt: Runtime, i: Integration, message: string) {
  await rt.db.integration.updateMany({ where: { id: i.id }, data: { status: 'NEEDS_REAUTH', lastError: message.slice(0, 500) } });
  await notify(rt, { organizationId: i.organizationId, userId: i.userId, title: `Reconnexion nécessaire : ${i.accountLabel}`, link: '/integrations', dedupeKey: `reauth:${i.id}:${new Date().toISOString().slice(0, 10)}` });
  await publish(rt, { userId: i.userId, orgId: i.organizationId, type: 'sync' });
}
/** Ouvre une intégration pour une action ou une relève. L'appelant a déjà vérifié la propriété. */
export async function withConnection<T>(rt: Runtime, integration: Integration, fn: (connector: Connector, ctx: Ctx) => Promise<T>): Promise<T> {
  const connector = getConnector(integration.provider);
  if (!connector) throw new Error(`Connecteur indisponible : ${integration.provider}`);
  try {
    const http = new Http(await accessToken(rt, integration, connector), connector.hosts, rt.fetcher);
    const cursors = Object.fromEntries((await rt.db.syncCursor.findMany({ where: { integrationId: integration.id } })).map((c) => [c.stream, c.cursor]));
    return await fn(connector, { http, meta: integration.metadata as Record<string, string>, cursors, now: new Date() });
  } catch (e) {
    if (e instanceof AuthError) await needsReauth(rt, integration, e.message);
    throw e;
  }
}
