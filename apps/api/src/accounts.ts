import { Controller, Delete, Get, Patch, Post, Req as R, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { hashPassword, newToken, sha256, verifyPassword } from '@unira/auth';
import type { Prisma, User } from '@unira/database';
import { audit, readPreferences, removeIntegration, report, sendMail, type Runtime } from '@unira/engine';
import { effectivePlan, permissions, can, plans } from '@unira/permissions';
import { changePasswordSchema, deleteAccountSchema, emailSchema, loginSchema, profileSchema, pushSchema, registerSchema, resetSchema, tokenSchema } from '@unira/validation';
import type { Response } from 'express';
import type { z } from 'zod';
import { AccountOnly, COOKIE, CurrentAuth, Guarded, Id, InjectRt, Limit, Public, SESSION_MS, ZBody, hit, ipOf, refuse, type Auth, type Req } from './http';

const HOUR = 36e5;
// Égalise le temps de réponse quand l'adresse est inconnue.
const decoy = hashPassword(newToken());

@ApiTags('Compte')
@Controller('auth')
@Guarded()
export class AccountsController {
  constructor(@InjectRt() private rt: Runtime) {}

  private async issue(user: User, purpose: 'verify-email' | 'reset-password') {
    const token = newToken();
    await this.rt.db.verificationToken.deleteMany({ where: { userId: user.id, purpose } });
    await this.rt.db.verificationToken.create({ data: { userId: user.id, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + (purpose === 'verify-email' ? 48 : 1) * HOUR) } });
    const web = this.rt.config.WEB_URL;
    await sendMail(this.rt.config, purpose === 'verify-email'
      ? { to: user.email, subject: 'Confirmez votre adresse e-mail', intro: `Bonjour ${user.name}, confirmez cette adresse pour ouvrir votre espace UNIRA.`, action: { label: 'Confirmer l’adresse', url: `${web}/verify#${token}` }, note: 'Ce lien expire dans 48 heures. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.' }
      : { to: user.email, subject: 'Réinitialisez votre mot de passe', intro: `Bonjour ${user.name}, vous pouvez choisir un nouveau mot de passe.`, action: { label: 'Choisir un mot de passe', url: `${web}/reset#${token}` }, note: 'Ce lien expire dans une heure. Si vous n’avez rien demandé, votre mot de passe reste inchangé.' });
  }
  private async consume(token: string, purpose: string, userId?: string) {
    const row = await this.rt.db.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
    // updateMany conditionnel : deux requêtes simultanées ne consomment pas le même jeton.
    const used = row && row.purpose === purpose && (!userId || userId === row.userId) ? await this.rt.db.verificationToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } }) : { count: 0 };
    if (!row || !used.count) throw refuse('Ce lien est invalide ou expiré.');
    return row.userId;
  }
  private async open(user: User, client: 'web' | 'mobile', req: Req, res: Response) {
    const token = newToken();
    await this.rt.db.session.create({ data: { userId: user.id, tokenHash: sha256(token), client, userAgent: req.headers['user-agent']?.slice(0, 300), ip: ipOf(req), expiresAt: new Date(Date.now() + SESSION_MS) } });
    if (client === 'mobile') return { token };
    res.cookie(COOKIE, token, { httpOnly: true, secure: this.rt.config.production, sameSite: 'lax', path: '/', maxAge: SESSION_MS });
    return { ok: true };
  }

  @Post('register') @Public() @Limit(20, 600)
  async register(@ZBody(registerSchema) b: z.infer<typeof registerSchema>) {
    const passwordHash = await hashPassword(b.password);
    const invitation = b.invitation ? await this.rt.db.invitation.findUnique({ where: { tokenHash: sha256(b.invitation) } }) : null;
    const invited = !!invitation && invitation.email === b.email && !invitation.acceptedAt && invitation.expiresAt > new Date();
    if (b.invitation && !invited) throw refuse('Cette invitation est invalide, expirée ou destinée à une autre adresse.');
    const existing = await this.rt.db.user.findUnique({ where: { email: b.email } });
    if (existing && !existing.emailVerifiedAt && !invited) {
      // Compte jamais confirmé : la dernière inscription remplace la précédente, dont les sessions sont fermées.
      await this.rt.db.session.deleteMany({ where: { userId: existing.id } });
      await this.issue(await this.rt.db.user.update({ where: { id: existing.id }, data: { name: b.name, passwordHash } }), 'verify-email');
      return { ok: true };
    }
    if (existing) {
      // Même réponse que pour une inscription : l'existence du compte n'est pas révélée.
      await sendMail(this.rt.config, { to: b.email, subject: 'Vous avez déjà un compte UNIRA', intro: 'Une inscription vient d’être demandée avec cette adresse, qui possède déjà un compte.', action: { label: 'Se connecter', url: `${this.rt.config.WEB_URL}/login` } });
      return { ok: true };
    }
    const user = await this.rt.db.user.create({
      data: { email: b.email, name: b.name, passwordHash, ...(invited ? {} : { memberships: { create: { role: 'OWNER', organization: { create: { name: b.organizationName ?? `Espace de ${b.name}`, subscription: { create: {} } } } } } }) },
    });
    await audit(this.rt, { actorId: user.id, action: 'account.created' });
    await this.issue(user, 'verify-email');
    return { ok: true };
  }
  @Post('login') @Public() @Limit(30, 60)
  async login(@ZBody(loginSchema) b: z.infer<typeof loginSchema>, @R() req: Req, @Res({ passthrough: true }) res: Response) {
    // Par adresse et IP, pour qu'un tiers ne bloque pas le compte ; le plafond global freine les attaques réparties.
    await hit(this.rt, `login:${sha256(b.email)}:${ipOf(req)}`, 10, 900);
    await hit(this.rt, `login:${sha256(b.email)}`, 100, 900);
    const user = await this.rt.db.user.findUnique({ where: { email: b.email } });
    const ok = await verifyPassword(b.password, user?.passwordHash ?? (await decoy));
    if (!user || !ok) {
      if (user) await audit(this.rt, { actorId: user.id, action: 'login.failed', ip: ipOf(req) });
      throw refuse('Adresse ou mot de passe incorrect.', 401);
    }
    await audit(this.rt, { actorId: user.id, action: 'login.success', ip: ipOf(req) });
    return this.open(user, b.client, req, res);
  }
  @Post('logout') @AccountOnly()
  async logout(@CurrentAuth() a: Auth, @Res({ passthrough: true }) res: Response) {
    await this.rt.db.session.deleteMany({ where: { id: a.session.id } });
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }
  /** Exige la session du compte visé : un tiers ne peut pas faire valider par sa victime un compte qu'il a ouvert à son nom. */
  @Post('verify') @AccountOnly() @Limit(30, 600)
  async verify(@CurrentAuth() a: Auth, @ZBody(tokenSchema) b: z.infer<typeof tokenSchema>) {
    if (a.user.emailVerifiedAt) return { ok: true };
    const id = await this.consume(b.token, 'verify-email', a.user.id);
    await this.rt.db.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
    return { ok: true };
  }
  @Post('resend') @AccountOnly() @Limit(5, 600)
  async resend(@CurrentAuth() a: Auth) {
    if (!a.user.emailVerifiedAt) await this.issue(a.user, 'verify-email');
    return { ok: true };
  }
  @Post('forgot') @Public() @Limit(10, 600)
  async forgot(@ZBody(emailSchema) b: z.infer<typeof emailSchema>) {
    await hit(this.rt, `forgot:${sha256(b.email)}`, 3, 900);
    const user = await this.rt.db.user.findUnique({ where: { email: b.email } });
    // Sans attendre l'envoi : le temps de réponse ne révèle pas si le compte existe.
    if (user) this.issue(user, 'reset-password').catch((e) => report(e, { area: 'mail' }));
    return { ok: true };
  }
  @Post('reset') @Public() @Limit(20, 600)
  async reset(@ZBody(resetSchema) b: z.infer<typeof resetSchema>) {
    const passwordHash = await hashPassword(b.password);
    const id = await this.consume(b.token, 'reset-password');
    // Le lien prouve aussi la possession de l'adresse. Toutes les sessions sont fermées.
    await this.rt.db.$transaction([
      this.rt.db.user.update({ where: { id }, data: { passwordHash } }),
      this.rt.db.user.updateMany({ where: { id, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } }),
      this.rt.db.session.deleteMany({ where: { userId: id } }),
    ]);
    await audit(this.rt, { actorId: id, action: 'password.reset' });
    return { ok: true };
  }

  @Get('me') @AccountOnly()
  async me(@CurrentAuth() { user, session }: Auth) {
    const memberships = await this.rt.db.organizationMember.findMany({ where: { userId: user.id }, include: { organization: { include: { subscription: true } } }, orderBy: { createdAt: 'asc' } });
    return {
      id: user.id, email: user.email, name: user.name, verified: !!user.emailVerifiedAt, timezone: user.timezone, theme: user.theme, aiConsent: !!user.aiConsentAt, sessionId: session.id,
      preferences: readPreferences(user.preferences),
      organizations: memberships.map((m) => {
        const plan = effectivePlan(m.organization.subscription);
        return { id: m.organizationId, name: m.organization.name, role: m.role, plan, limits: plans[plan], aiEnabled: m.organization.aiEnabled, retentionDays: m.organization.retentionDays, permissions: permissions.filter((p) => can(m.role, p)) };
      }),
    };
  }
  @Patch('me') @AccountOnly()
  async update(@CurrentAuth() a: Auth, @ZBody(profileSchema) b: z.infer<typeof profileSchema>) {
    const { aiConsent, preferences, ...rest } = b;
    await this.rt.db.user.update({ where: { id: a.user.id }, data: { ...rest, ...(preferences ? { preferences } : {}), ...(aiConsent === undefined ? {} : { aiConsentAt: aiConsent ? (a.user.aiConsentAt ?? new Date()) : null }) } });
    if (aiConsent !== undefined) {
      await audit(this.rt, { actorId: a.user.id, action: aiConsent ? 'ai.consent.given' : 'ai.consent.withdrawn' });
      // Retrait du consentement : les vecteurs dérivés sont effacés.
      if (!aiConsent) await this.rt.db.searchDocument.updateMany({ where: { userId: a.user.id }, data: { embedding: [], embeddingModel: null } });
    }
    return { ok: true };
  }
  @Post('password') @AccountOnly() @Limit(10, 600)
  async password(@CurrentAuth() a: Auth, @ZBody(changePasswordSchema) b: z.infer<typeof changePasswordSchema>) {
    if (!(await verifyPassword(b.current, a.user.passwordHash))) throw refuse('Mot de passe actuel incorrect.');
    await this.rt.db.user.update({ where: { id: a.user.id }, data: { passwordHash: await hashPassword(b.password) } });
    await this.rt.db.session.deleteMany({ where: { userId: a.user.id, id: { not: a.session.id } } });
    await audit(this.rt, { actorId: a.user.id, action: 'password.changed' });
    return { ok: true };
  }
  @Get('sessions') @AccountOnly()
  sessions(@CurrentAuth() a: Auth) {
    return this.rt.db.session.findMany({ where: { userId: a.user.id, expiresAt: { gt: new Date() } }, select: { id: true, userAgent: true, ip: true, client: true, createdAt: true, lastSeenAt: true }, orderBy: { lastSeenAt: 'desc' } });
  }
  @Delete('sessions/:id') @AccountOnly()
  async revoke(@CurrentAuth() a: Auth, @Id() id: string) {
    await this.rt.db.session.deleteMany({ where: { id, userId: a.user.id } });
    return { ok: true };
  }
  @Post('push') @AccountOnly()
  async push(@CurrentAuth() a: Auth, @ZBody(pushSchema) b: z.infer<typeof pushSchema>) {
    await this.rt.db.pushToken.upsert({ where: { token: b.token }, create: { ...b, userId: a.user.id }, update: { userId: a.user.id } });
    return { ok: true };
  }
  @Delete('push') @AccountOnly()
  async unpush(@CurrentAuth() a: Auth, @ZBody(pushSchema.pick({ token: true })) b: { token: string }) {
    await this.rt.db.pushToken.deleteMany({ where: { token: b.token, userId: a.user.id } });
    return { ok: true };
  }
  /** Ticket à usage unique pour ouvrir le WebSocket sans exposer la session dans l'URL. */
  @Post('ws-ticket') @AccountOnly()
  async ticket(@CurrentAuth() a: Auth) {
    const ticket = newToken();
    await this.rt.redis.set(`${this.rt.prefix}:ws:${sha256(ticket)}`, JSON.stringify({ userId: a.user.id, sessionId: a.session.id }), 'EX', 30);
    return { ticket, url: this.rt.config.WS_URL ?? null };
  }

  // ── RGPD ──
  @Get('export') @AccountOnly() @Limit(5, 3600)
  async export(@CurrentAuth() a: Auth, @Res({ passthrough: true }) res: Response) {
    const userId = a.user.id, where = { userId }, db = this.rt.db;
    const { passwordHash: _, ...account } = a.user;
    const [organizations, sessions, integrations, emails, messages, calendar, documents, inbox, tasks, notifications, automations, conversations, aiUsage, activity] = await Promise.all([
      db.organizationMember.findMany({ where, include: { organization: { select: { name: true } } } }), db.session.findMany({ where, omit: { tokenHash: true } }), db.integration.findMany({ where }),
      db.email.findMany({ where }), db.message.findMany({ where }), db.calendarEvent.findMany({ where }), db.documentReference.findMany({ where }), db.unifiedEvent.findMany({ where }),
      db.task.findMany({ where: { OR: [{ creatorId: userId }, { assigneeId: userId }] } }), db.notification.findMany({ where }), db.automation.findMany({ where }),
      db.aIConversation.findMany({ where, include: { messages: true } }), db.aIUsage.findMany({ where }), db.auditLog.findMany({ where: { actorId: userId } }),
    ]);
    await audit(this.rt, { actorId: userId, action: 'data.exported' });
    res.setHeader('content-disposition', `attachment; filename="unira-export-${new Date().toISOString().slice(0, 10)}.json"`);
    return { exportedAt: new Date(), account, organizations, sessions, integrations, emails, messages, calendar, documents, inbox, tasks, notifications, automations, conversations, aiUsage, activity };
  }
  @Delete('me') @AccountOnly() @Limit(5, 600)
  async remove(@CurrentAuth() a: Auth, @ZBody(deleteAccountSchema) b: z.infer<typeof deleteAccountSchema>, @Res({ passthrough: true }) res: Response) {
    if (!(await verifyPassword(b.password, a.user.passwordHash))) throw refuse('Mot de passe incorrect.');
    const owned = await this.rt.db.organizationMember.findMany({ where: { userId: a.user.id, role: 'OWNER' }, include: { organization: { include: { members: true, subscription: true } } } });
    const alone = owned.filter((m) => m.organization.members.length === 1);
    const blocking = owned.find((m) => m.organization.members.length > 1 && !m.organization.members.some((x) => x.role === 'OWNER' && x.userId !== a.user.id));
    if (blocking) throw refuse(`Nommez un autre propriétaire pour « ${blocking.organization.name} » avant de supprimer votre compte.`, 409);
    if (alone.some((m) => m.organization.subscription?.stripeSubscriptionId && effectivePlan(m.organization.subscription) !== 'free')) throw refuse('Résiliez d’abord l’abonnement payant de votre organisation.', 409);
    for (const i of await this.rt.db.integration.findMany({ where: { userId: a.user.id } })) await removeIntegration(this.rt, i);
    const ops: Prisma.PrismaPromise<unknown>[] = [
      this.rt.db.organization.deleteMany({ where: { id: { in: alone.map((m) => m.organizationId) } } }),
      // Le journal d'audit reste, sans lien avec la personne.
      this.rt.db.auditLog.updateMany({ where: { actorId: a.user.id }, data: { actorId: null, ip: null } }),
      this.rt.db.aIUsage.deleteMany({ where: { userId: a.user.id } }),
      this.rt.db.user.delete({ where: { id: a.user.id } }),
    ];
    await this.rt.db.$transaction(ops);
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }
}
