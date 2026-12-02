import { Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { newToken, sha256 } from '@unira/auth';
import { audit, removeIntegration, sendMail, type Runtime } from '@unira/engine';
import { canAssign, effectivePlan, plans } from '@unira/permissions';
import { inviteSchema, memberRoleSchema, orgCreateSchema, orgUpdateSchema, tokenSchema } from '@unira/validation';
import type { z } from 'zod';
import { CurrentAuth, Guarded, Id, InjectRt, Limit, Org, Perm, ZBody, notFound, refuse, AccountOnly, type Auth, type OrgCtx } from './http';

@ApiTags('Organisation')
@Controller('org')
@Guarded()
export class OrganizationsController {
  constructor(@InjectRt() private rt: Runtime) {}
  private log = (o: OrgCtx, action: string, target?: string, metadata?: object) => audit(this.rt, { organizationId: o.organizationId, actorId: o.userId, action, target, metadata });
  private async limits(organizationId: string) { return plans[effectivePlan(await this.rt.db.subscription.findUnique({ where: { organizationId } }))]; }
  private async seatsLeft(organizationId: string, countInvites: boolean) {
    const [members, invites, limit] = await Promise.all([
      this.rt.db.organizationMember.count({ where: { organizationId } }),
      countInvites ? this.rt.db.invitation.count({ where: { organizationId, acceptedAt: null, expiresAt: { gt: new Date() } } }) : 0, this.limits(organizationId),
    ]);
    return limit.seats - members - invites;
  }

  @Post() @AccountOnly() @Limit(10, 3600)
  async create(@CurrentAuth() a: Auth, @ZBody(orgCreateSchema) b: z.infer<typeof orgCreateSchema>) {
    if (!a.user.emailVerifiedAt) throw refuse('Vérifiez votre adresse e-mail pour continuer.', 403, 'email_unverified');
    if ((await this.rt.db.organizationMember.count({ where: { userId: a.user.id, role: 'OWNER' } })) >= 10) throw refuse('Vous possédez déjà dix organisations.');
    const org = await this.rt.db.organization.create({ data: { name: b.name, subscription: { create: {} }, members: { create: { userId: a.user.id, role: 'OWNER' } } } });
    return { id: org.id };
  }
  @Patch() @Perm('org:update')
  async update(@Org() o: OrgCtx, @ZBody(orgUpdateSchema) b: z.infer<typeof orgUpdateSchema>) {
    await this.rt.db.organization.update({ where: { id: o.organizationId }, data: b });
    if (b.aiEnabled === false) await this.rt.db.searchDocument.updateMany({ where: { organizationId: o.organizationId }, data: { embedding: [], embeddingModel: null } });
    await this.log(o, 'org.updated', undefined, b);
    return { ok: true };
  }
  @Delete() @Perm('org:delete')
  async remove(@Org() o: OrgCtx, @ZBody(orgCreateSchema) b: z.infer<typeof orgCreateSchema>) {
    if (b.name !== o.org.name) throw refuse('Le nom saisi ne correspond pas.');
    const sub = await this.rt.db.subscription.findUnique({ where: { organizationId: o.organizationId } });
    if (sub?.stripeSubscriptionId && effectivePlan(sub) !== 'free') throw refuse('Résiliez d’abord l’abonnement payant.', 409);
    await this.rt.db.organization.delete({ where: { id: o.organizationId } });
    await audit(this.rt, { actorId: o.userId, action: 'org.deleted' });
    return { ok: true };
  }
  @Get('members') @Perm('org:read')
  async members(@Org() o: OrgCtx) {
    const [members, invitations] = await Promise.all([
      this.rt.db.organizationMember.findMany({ where: { organizationId: o.organizationId }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'asc' } }),
      this.rt.db.invitation.findMany({ where: { organizationId: o.organizationId, acceptedAt: null }, select: { id: true, email: true, role: true, expiresAt: true }, orderBy: { createdAt: 'desc' } }),
    ]);
    return { members: members.map((m) => ({ ...m.user, role: m.role, joinedAt: m.createdAt })), invitations: o.role === 'OWNER' || o.role === 'ADMIN' ? invitations : [], limits: await this.limits(o.organizationId) };
  }
  @Post('invitations') @Perm('members:invite') @Limit(60, 3600)
  async invite(@Org() o: OrgCtx, @CurrentAuth() a: Auth, @ZBody(inviteSchema) b: z.infer<typeof inviteSchema>) {
    if (!canAssign(o.role, 'GUEST', b.role) && b.role !== 'GUEST') throw refuse('Vous ne pouvez pas attribuer ce rôle.', 403);
    if (await this.rt.db.organizationMember.findFirst({ where: { organizationId: o.organizationId, user: { email: b.email } } })) throw refuse('Cette personne est déjà membre.');
    const key = { organizationId_email: { organizationId: o.organizationId, email: b.email } };
    if (!(await this.rt.db.invitation.findUnique({ where: key })) && (await this.seatsLeft(o.organizationId, true)) < 1) throw refuse('Votre offre n’a plus de place disponible.', 402, 'plan_limit');
    const token = newToken();
    const data = { role: b.role, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 7 * 864e5), acceptedAt: null, invitedById: o.userId };
    await this.rt.db.invitation.upsert({ where: key, create: { ...data, organizationId: o.organizationId, email: b.email }, update: data });
    await sendMail(this.rt.config, { to: b.email, subject: `${a.user.name} vous invite sur UNIRA`, intro: `${a.user.name} vous invite à rejoindre « ${o.org.name} » sur UNIRA.`, action: { label: 'Rejoindre l’organisation', url: `${this.rt.config.WEB_URL}/invite#${token}` }, note: 'Cette invitation expire dans sept jours.' });
    await this.log(o, 'member.invited', b.email, { role: b.role });
    return { ok: true };
  }
  @Delete('invitations/:id') @Perm('members:invite')
  async uninvite(@Org() o: OrgCtx, @Id() id: string) {
    await this.rt.db.invitation.deleteMany({ where: { id, organizationId: o.organizationId } });
    return { ok: true };
  }
  @Post('invitations/accept') @AccountOnly() @Limit(30, 600)
  async accept(@CurrentAuth() a: Auth, @ZBody(tokenSchema) b: z.infer<typeof tokenSchema>) {
    const i = await this.rt.db.invitation.findUnique({ where: { tokenHash: sha256(b.token) } });
    if (!i || i.acceptedAt || i.expiresAt < new Date()) throw refuse('Cette invitation est invalide ou expirée.');
    if (i.email !== a.user.email) throw refuse('Cette invitation est destinée à une autre adresse e-mail.', 403);
    if ((await this.seatsLeft(i.organizationId, false)) < 1) throw refuse('Cette organisation n’a plus de place disponible.', 402);
    await this.rt.db.$transaction([
      this.rt.db.invitation.update({ where: { id: i.id, acceptedAt: null }, data: { acceptedAt: new Date() } }),
      this.rt.db.organizationMember.upsert({ where: { organizationId_userId: { organizationId: i.organizationId, userId: a.user.id } }, create: { organizationId: i.organizationId, userId: a.user.id, role: i.role }, update: {} }),
      // Le lien est arrivé dans cette boîte : l'adresse est vérifiée.
      this.rt.db.user.updateMany({ where: { id: a.user.id, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } }),
    ]);
    await audit(this.rt, { organizationId: i.organizationId, actorId: a.user.id, action: 'member.joined' });
    return { organizationId: i.organizationId };
  }
  private async target(o: OrgCtx, userId: string) {
    const m = await this.rt.db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: o.organizationId, userId } } });
    if (!m) throw notFound();
    return m;
  }
  /** Refuse de laisser une organisation sans propriétaire, même en cas de demandes simultanées. */
  private guardOwner<T>(o: OrgCtx, fn: (tx: Pick<Runtime['db'], 'organizationMember'>) => Promise<T>) {
    return this.rt.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS ok FROM "Organization" WHERE id = ${o.organizationId}::uuid FOR UPDATE`;
      const r = await fn(tx as unknown as Runtime['db']);
      if (!(await tx.organizationMember.count({ where: { organizationId: o.organizationId, role: 'OWNER' } }))) throw refuse('Une organisation doit garder au moins un propriétaire.', 409);
      return r;
    });
  }
  @Patch('members/:id') @Perm('members:manage')
  async role(@Org() o: OrgCtx, @Id() id: string, @ZBody(memberRoleSchema) b: z.infer<typeof memberRoleSchema>) {
    const m = await this.target(o, id);
    if (!canAssign(o.role, m.role, b.role)) throw refuse('Vous ne pouvez pas attribuer ce rôle.', 403);
    await this.guardOwner(o, (tx) => tx.organizationMember.update({ where: { organizationId_userId: { organizationId: o.organizationId, userId: id } }, data: { role: b.role } }));
    await this.log(o, 'member.role_changed', id, { from: m.role, to: b.role });
    return { ok: true };
  }
  /** Retirer un membre, ou quitter soi-même l'organisation. */
  @Delete('members/:id') @Perm('org:read')
  async kick(@Org() o: OrgCtx, @Id() id: string) {
    const m = await this.target(o, id);
    if (id !== o.userId && !canAssign(o.role, m.role, 'GUEST')) throw refuse('Vous ne pouvez pas retirer ce membre.', 403);
    await this.guardOwner(o, (tx) => tx.organizationMember.delete({ where: { organizationId_userId: { organizationId: o.organizationId, userId: id } } }));
    // Ses contenus lui appartiennent : ils quittent l'organisation avec ses connexions.
    const mine = { organizationId: o.organizationId, userId: id };
    for (const i of await this.rt.db.integration.findMany({ where: mine })) await removeIntegration(this.rt, i);
    await this.rt.db.$transaction([
      this.rt.db.automation.deleteMany({ where: mine }), this.rt.db.notification.deleteMany({ where: mine }), this.rt.db.aIConversation.deleteMany({ where: mine }),
      this.rt.db.task.updateMany({ where: { organizationId: o.organizationId, assigneeId: id }, data: { assigneeId: null } }),
    ]);
    await this.log(o, id === o.userId ? 'member.left' : 'member.removed', id);
    return { ok: true };
  }
  @Get('audit') @Perm('audit:read')
  async audit(@Org() o: OrgCtx) {
    const logs = await this.rt.db.auditLog.findMany({ where: { organizationId: o.organizationId }, orderBy: { createdAt: 'desc' }, take: 100 });
    const names = new Map((await this.rt.db.user.findMany({ where: { id: { in: logs.flatMap((l) => l.actorId ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return logs.map(({ ip: _, ...l }) => ({ ...l, actor: (l.actorId && names.get(l.actorId)) ?? 'Système' }));
  }
}
