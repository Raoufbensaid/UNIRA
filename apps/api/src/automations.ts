import { Controller, Delete, Get, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Runtime } from '@unira/engine';
import { effectivePlan, plans } from '@unira/permissions';
import { automationSchema, type AutomationInput } from '@unira/validation';
import { Guarded, Id, InjectRt, Limit, Org, Perm, ZBody, notFound, refuse, type OrgCtx } from './http';

@ApiTags('Automatisations')
@Controller('automations')
@Guarded()
export class AutomationsController {
  constructor(@InjectRt() private rt: Runtime) {}
  private async mine(o: OrgCtx, id: string) {
    const a = await this.rt.db.automation.findFirst({ where: { id, organizationId: o.organizationId, userId: o.userId } });
    if (!a) throw notFound();
    return a;
  }
  @Get() @Perm('org:read')
  async list(@Org() o: OrgCtx) {
    const rows = await this.rt.db.automation.findMany({ where: { organizationId: o.organizationId, userId: o.userId }, orderBy: { createdAt: 'desc' }, include: { executions: { orderBy: { startedAt: 'desc' }, take: 1 }, _count: { select: { executions: true } } } });
    return rows.map(({ executions, _count, ...a }) => ({ ...a, lastExecution: executions[0] ?? null, runs: _count.executions }));
  }
  @Post() @Perm('automations:write') @Limit(60, 60)
  async create(@Org() o: OrgCtx, @ZBody(automationSchema) b: AutomationInput) {
    const max = plans[effectivePlan(await this.rt.db.subscription.findUnique({ where: { organizationId: o.organizationId } }))].automations;
    if ((await this.rt.db.automation.count({ where: { organizationId: o.organizationId, userId: o.userId } })) >= max) throw refuse(`Votre offre permet ${max} automatisations par personne.`, 402, 'plan_limit');
    return this.rt.db.automation.create({ data: { ...b, organizationId: o.organizationId, userId: o.userId } });
  }
  @Put(':id') @Perm('automations:write')
  async update(@Org() o: OrgCtx, @Id() id: string, @ZBody(automationSchema) b: AutomationInput) {
    await this.mine(o, id);
    return this.rt.db.automation.update({ where: { id }, data: b });
  }
  @Delete(':id') @Perm('automations:write')
  async remove(@Org() o: OrgCtx, @Id() id: string) {
    await this.mine(o, id);
    await this.rt.db.automation.delete({ where: { id } });
    return { ok: true };
  }
  @Get(':id/executions') @Perm('org:read')
  async executions(@Org() o: OrgCtx, @Id() id: string) {
    await this.mine(o, id);
    return this.rt.db.automationExecution.findMany({ where: { automationId: id }, orderBy: { startedAt: 'desc' }, take: 50 });
  }
  /** Relance une exécution échouée ; les actions déjà faites ne sont pas refaites. */
  @Post(':id/executions/:run/retry') @Perm('automations:write') @Limit(30, 60)
  async retry(@Org() o: OrgCtx, @Id() id: string, @Id('run') run: string) {
    await this.mine(o, id);
    const x = await this.rt.db.automationExecution.findFirst({ where: { id: run, automationId: id } });
    if (!x) throw notFound();
    if (x.status !== 'failed') throw refuse('Seule une exécution échouée peut être relancée.', 409);
    const [kind, ref] = x.triggerKey.split(':');
    const event = kind === 'event' ? await this.rt.db.unifiedEvent.findFirst({ where: { id: ref, userId: o.userId } }) : null;
    await this.rt.actions.add('automation', { type: 'automation', automationId: id, triggerKey: x.triggerKey, subject: { title: x.subject, ...(event ? { snippet: event.snippet, actor: event.actor, provider: event.provider, important: event.important, url: event.url ?? undefined, eventId: event.id } : kind === 'meeting' ? { calendarId: ref } : {}) } });
    return { ok: true };
  }
}
