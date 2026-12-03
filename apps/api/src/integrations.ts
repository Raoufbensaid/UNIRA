import { Controller, Delete, Get, Headers, Post, Query, Req as R, Res, SetMetadata } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { hmacSha256, newToken, pkceChallenge, safeEqual, sha256 } from '@unira/auth';
import { audit, enqueueSync, removeIntegration, report, sealTokens, type Runtime } from '@unira/engine';
import { AuthError, Http, authorizeUrl, connectors, credentialsFor, demo, demoEnabled, exchangeCode, getConnector, planned, type TokenSet } from '@unira/integrations';
import { effectivePlan, plans } from '@unira/permissions';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentAuth, Guarded, Id, InjectRt, Limit, Org, Perm, Public, ZBody, notFound, refuse, type Auth, type OrgCtx, type Req } from './http';

const startSchema = z.object({ provider: z.string().max(40) });
const completeSchema = z.object({ state: z.string().min(20).max(100), code: z.string().min(1).max(4000) });

const esc = (s: string) => s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
/**
 * Une autre application peut réclamer le schéma `unira://`, et un lien d'autorisation peut venir d'un tiers.
 * Avant de rendre le code, la personne voit donc quel compte UNIRA recevra l'accès. À remplacer par des liens HTTPS vérifiés.
 */
const confirmPage = (provider: string, email: string, href: string) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connecter ${esc(provider)} à UNIRA</title><style>:root{color-scheme:light dark}body{font:16px/1.5 Inter,system-ui,sans-serif;background:#F4F2ED;color:#111318;max-width:26rem;margin:0 auto;padding:4rem 1.5rem}h1{font-size:1.6rem;line-height:1.2;letter-spacing:-.025em}strong{overflow-wrap:anywhere}a{display:block;margin-top:2rem;padding:.9rem;border-radius:.6rem;text-align:center;text-decoration:none;font-weight:500;background:#111318;color:#F4F2ED}@media(prefers-color-scheme:dark){body{background:#111318;color:#F4F2ED}a{background:#F4F2ED;color:#111318}}</style></head><body><main><h1>Connecter ${esc(provider)} à UNIRA</h1><p>Le compte UNIRA <strong>${esc(email)}</strong> aura accès à vos données ${esc(provider)}.</p><p>Si ce n’est pas votre compte, ou si vous n’avez rien demandé depuis l’application, fermez cette page.</p><a href="${esc(href)}">Continuer vers UNIRA</a></main></body></html>`;

@ApiTags('Intégrations')
@Controller('integrations')
@Guarded()
export class IntegrationsController {
  constructor(@InjectRt() private rt: Runtime) {}
  private redirectUri = () => `${this.rt.config.API_PUBLIC_URL}/api/integrations/callback`;

  @Get('catalog') @Perm('org:read')
  catalog() {
    return {
      connectors: [...(demoEnabled() ? [demo] : []), ...connectors].map((c) => ({
        id: c.id, name: c.name, description: c.description, category: c.category, permissions: c.permissions, configured: !c.oauth || !!credentialsFor(c),
        can: { mail: !!c.mail, chat: !!c.chat, calendar: !!c.calendar }, env: c.oauth ? [`${c.oauth.env}_CLIENT_ID`, `${c.oauth.env}_CLIENT_SECRET`] : [],
      })),
      planned,
    };
  }
  @Get() @Perm('org:read')
  async list(@Org() o: OrgCtx) {
    const rows = await this.rt.db.integration.findMany({ where: { organizationId: o.organizationId, userId: o.userId }, orderBy: { createdAt: 'asc' }, include: { jobs: { orderBy: { startedAt: 'desc' }, take: 1, select: { status: true, itemsSynced: true, startedAt: true, finishedAt: true, error: true } } } });
    return rows.map((r) => ({ id: r.id, provider: r.provider, name: getConnector(r.provider)?.name ?? r.provider, accountLabel: r.accountLabel, scopes: r.scopes, status: r.status, lastError: r.lastError, lastSyncAt: r.lastSyncAt, nextSyncAt: r.nextSyncAt, createdAt: r.createdAt, lastJob: r.jobs[0] ?? null }));
  }
  @Get(':id/jobs') @Perm('org:read')
  async jobs(@Org() o: OrgCtx, @Id() id: string) {
    return this.rt.db.syncJob.findMany({ where: { integrationId: (await this.mine(o, id)).id }, orderBy: { startedAt: 'desc' }, take: 20 });
  }
  private async mine(o: OrgCtx, id: string) {
    const i = await this.rt.db.integration.findFirst({ where: { id, organizationId: o.organizationId, userId: o.userId } });
    if (!i) throw notFound();
    return i;
  }
  private async checkLimit(o: { organizationId: string; userId: string }) {
    const max = plans[effectivePlan(await this.rt.db.subscription.findUnique({ where: { organizationId: o.organizationId } }))].integrations;
    if ((await this.rt.db.integration.count({ where: { ...o } })) >= max) throw refuse(`Votre offre permet ${max} sources par personne.`, 402, 'plan_limit');
  }

  @Post('connect') @Perm('integrations:use') @Limit(60, 600)
  async connect(@Org() o: OrgCtx, @CurrentAuth() a: Auth, @ZBody(startSchema) b: z.infer<typeof startSchema>) {
    const c = getConnector(b.provider);
    if (!c) throw notFound('Connecteur inconnu');
    const owner = { organizationId: o.organizationId, userId: o.userId };
    if (!c.oauth) {
      if (!(await this.rt.db.integration.findFirst({ where: { ...owner, provider: c.id } }))) await this.checkLimit(owner);
      const me = await c.account(new Http('', [], this.rt.fetcher));
      const i = await this.save(owner, c.id, me, null);
      return { connected: i.id };
    }
    const credentials = credentialsFor(c);
    if (!credentials) throw refuse(`${c.name} n’est pas encore configuré sur ce serveur.`, 409, 'not_configured');
    const state = newToken(), verifier = newToken();
    await this.rt.db.oAuthState.create({ data: { ...owner, stateHash: sha256(state), provider: c.id, sessionId: a.session.id, codeVerifier: this.rt.cipher.encrypt(verifier, sha256(state)), expiresAt: new Date(Date.now() + 600_000) } });
    return { url: authorizeUrl(c.oauth, { clientId: credentials.clientId, redirectUri: this.redirectUri(), state, challenge: pkceChallenge(verifier) }) };
  }

  /** Retour du fournisseur. Web : terminé ici si la session est la même. Mobile : l'application termine avec sa propre session. */
  @Get('callback') @Public() @Limit(60, 600)
  async callback(@R() req: Req, @Res() res: Response, @Query('state') state?: string, @Query('code') code?: string, @Query('error') error?: string) {
    const back = (q: string) => res.redirect(`${this.rt.config.WEB_URL}/integrations?${q}`);
    const row = typeof state === 'string' ? await this.rt.db.oAuthState.findUnique({ where: { stateHash: sha256(state) } }) : null;
    if (!row || row.expiresAt < new Date()) return back('error=state');
    const session = await this.rt.db.session.findUnique({ where: { id: row.sessionId }, select: { client: true, user: { select: { email: true } } } });
    if (session?.client === 'mobile') {
      if (error || typeof code !== 'string') return res.redirect('unira://integrations?error=denied');
      return res.type('html').send(confirmPage(getConnector(row.provider)?.name ?? row.provider, session.user.email, `unira://integrations?${new URLSearchParams({ state: state!, code })}`));
    }
    if (error || typeof code !== 'string') return back('error=denied');
    if (req.auth?.session.id !== row.sessionId) return back('error=session');
    try { const i = await this.finish(req.auth, state!, code); return back(`connected=${i.provider}`); }
    catch (e) { report(e, { area: 'oauth', provider: row.provider }); return back(`error=${(e as { getStatus?: () => number }).getStatus?.() === 402 ? 'limit' : 'exchange'}`); }
  }
  @Post('complete') @Perm('integrations:use') @Limit(60, 600)
  async complete(@CurrentAuth() a: Auth, @ZBody(completeSchema) b: z.infer<typeof completeSchema>) {
    return { connected: (await this.finish(a, b.state, b.code)).id };
  }
  private async finish(a: Auth, state: string, code: string) {
    const stateHash = sha256(state);
    const row = await this.rt.db.oAuthState.findUnique({ where: { stateHash } });
    if (!row || row.expiresAt < new Date() || row.sessionId !== a.session.id || row.userId !== a.user.id) throw refuse('Demande de connexion invalide ou expirée.');
    // Usage unique, même en cas de double appel.
    if (!(await this.rt.db.oAuthState.deleteMany({ where: { stateHash } })).count) throw refuse('Demande de connexion déjà utilisée.');
    const owner = { organizationId: row.organizationId, userId: row.userId };
    const member = await this.rt.db.organizationMember.findUnique({ where: { organizationId_userId: owner } });
    const c = getConnector(row.provider), credentials = c && credentialsFor(c);
    if (!member || member.role === 'GUEST' || !c?.oauth || !credentials) throw refuse('Connexion impossible.', 403);
    const tokens = await exchangeCode(c.oauth, credentials, { code, redirectUri: this.redirectUri(), verifier: this.rt.cipher.decrypt(row.codeVerifier, stateHash) }, this.rt.fetcher);
    const me = await c.account(new Http(tokens.accessToken, c.hosts, this.rt.fetcher));
    const known = await this.rt.db.integration.findFirst({ where: { ...owner, provider: c.id, externalAccountId: me.id } });
    if (!known) await this.checkLimit(owner);
    return this.save(owner, c.id, me, tokens);
  }
  private async save(owner: { organizationId: string; userId: string }, provider: string, me: { id: string; label: string; meta?: Record<string, string> }, tokens: TokenSet | null) {
    const data = { accountLabel: me.label, metadata: me.meta ?? {}, scopes: tokens?.scopes ?? [], status: 'CONNECTED' as const, lastError: null, nextSyncAt: new Date() };
    const i = await this.rt.db.$transaction(async (tx) => {
      const saved = await tx.integration.upsert({ where: { organizationId_userId_provider_externalAccountId: { ...owner, provider, externalAccountId: me.id } }, create: { ...owner, provider, externalAccountId: me.id, ...data }, update: data });
      if (tokens) {
        const old = await tx.encryptedToken.findUnique({ where: { integrationId: saved.id } });
        const sealed = sealTokens(this.rt, saved.id, tokens, old?.refreshToken);
        await tx.encryptedToken.upsert({ where: { integrationId: saved.id }, create: { integrationId: saved.id, ...sealed }, update: sealed });
      }
      return saved;
    });
    await audit(this.rt, { organizationId: owner.organizationId, actorId: owner.userId, action: 'integration.connected', target: provider });
    await enqueueSync(this.rt, i.id, 'connexion');
    return i;
  }
  @Post(':id/sync') @Perm('integrations:use') @Limit(30, 60)
  async sync(@Org() o: OrgCtx, @Id() id: string) {
    const i = await this.mine(o, id);
    if (i.status === 'NEEDS_REAUTH') throw new AuthError();
    await enqueueSync(this.rt, i.id, 'manuelle');
    return { ok: true };
  }
  @Delete(':id') @Perm('org:read')
  async remove(@Org() o: OrgCtx, @Id() id: string) {
    const i = await this.mine(o, id);
    await removeIntegration(this.rt, i);
    await audit(this.rt, { organizationId: o.organizationId, actorId: o.userId, action: 'integration.disconnected', target: i.provider });
    return { ok: true, note: 'Pour retirer aussi l’autorisation côté fournisseur, révoquez UNIRA dans les réglages de votre compte.' };
  }
}

/** Les webhooks ne font qu'accélérer la relève : leur contenu n'est jamais enregistré tel quel. */
@Controller('webhooks')
@Guarded()
export class WebhooksController {
  constructor(@InjectRt() private rt: Runtime) {}
  @Post('slack') @Public() @SetMetadata('webhook', true) @Limit(600, 60) @ApiExcludeEndpoint()
  async slack(@R() req: Req, @Headers('x-slack-signature') signature = '', @Headers('x-slack-request-timestamp') ts = '') {
    const secret = this.rt.config.SLACK_SIGNING_SECRET;
    if (!secret || !req.rawBody) throw notFound();
    const fresh = Math.abs(Date.now() / 1000 - Number(ts)) < 300;
    if (!fresh || !safeEqual(`v0=${hmacSha256(secret, `v0:${ts}:${req.rawBody.toString('utf8')}`)}`, signature)) throw refuse('Signature invalide', 401);
    const body = req.body as { type?: string; challenge?: string; team_id?: string; event_id?: string; authorizations?: { user_id?: string }[] };
    if (body.type === 'url_verification') return { challenge: body.challenge };
    if (body.type !== 'event_callback' || !body.event_id || !body.team_id) return { ok: true };
    const first = await this.rt.db.webhookDelivery.createMany({ data: [{ id: `slack:${body.event_id}` }], skipDuplicates: true });
    if (first.count) for (const i of await this.rt.db.integration.findMany({ where: { provider: 'slack', externalAccountId: { startsWith: `${body.team_id}:` }, status: { not: 'NEEDS_REAUTH' } }, select: { id: true } })) await enqueueSync(this.rt, i.id, 'webhook');
    return { ok: true };
  }
}
