import { triggerTimed } from './automations';
import { notify } from './notify';
import { enqueueSync, type Runtime } from './runtime';
import { embedPending } from './search';
import { promoteDuplicates } from './sync';

/** Battement d'une minute : relèves dues, automatisations, rappels, vecteurs. */
export async function tick(rt: Runtime, now = new Date()) {
  const due = await rt.db.integration.findMany({ where: { status: { not: 'NEEDS_REAUTH' }, nextSyncAt: { lte: now } }, select: { id: true }, orderBy: { nextSyncAt: 'asc' }, take: 500 });
  for (const i of due) await enqueueSync(rt, i.id, 'planifiée');
  await triggerTimed(rt, now);
  const soon = await rt.db.calendarEvent.findMany({ where: { reminderMin: { not: null }, allDay: false, startsAt: { gt: now, lte: new Date(now.getTime() + 864e5) } }, take: 5000 });
  for (const e of soon) if (e.startsAt.getTime() - e.reminderMin! * 60_000 <= now.getTime())
    await notify(rt, { organizationId: e.organizationId, userId: e.userId, title: `Bientôt : ${e.title}`, body: e.location, link: `/calendar?event=${e.id}`, dedupeKey: `reminder:${e.id}:${e.startsAt.getTime()}` });
  await embedPending(rt);
}

/** Nettoyage quotidien : conservation choisie par l'organisation et données techniques expirées. */
export async function cleanup(rt: Runtime, now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * 864e5);
  for (const org of await rt.db.organization.findMany({ select: { id: true, retentionDays: true } })) {
    const organizationId = org.id, before = ago(org.retentionDays);
    await rt.db.$transaction([
      rt.db.email.deleteMany({ where: { organizationId, sentAt: { lt: before } } }),
      rt.db.message.deleteMany({ where: { organizationId, sentAt: { lt: before } } }),
      rt.db.calendarEvent.deleteMany({ where: { organizationId, endsAt: { lt: before } } }),
      rt.db.unifiedEvent.deleteMany({ where: { organizationId, occurredAt: { lt: before } } }),
      rt.db.searchDocument.deleteMany({ where: { organizationId, refType: { not: 'document' }, occurredAt: { lt: before } } }),
      rt.db.notification.deleteMany({ where: { organizationId, createdAt: { lt: ago(90) } } }),
    ]);
  }
  await rt.db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await rt.db.verificationToken.deleteMany({ where: { expiresAt: { lt: ago(7) } } });
  await rt.db.oAuthState.deleteMany({ where: { expiresAt: { lt: now } } });
  await rt.db.webhookDelivery.deleteMany({ where: { receivedAt: { lt: ago(30) } } });
  await rt.db.syncJob.deleteMany({ where: { startedAt: { lt: ago(30) } } });
  await rt.db.automationExecution.deleteMany({ where: { startedAt: { lt: ago(90) } } });
  await rt.db.auditLog.deleteMany({ where: { createdAt: { lt: ago(365) } } });
}

/** Suppression d'une intégration et de tout ce qui en provient. */
export async function removeIntegration(rt: Runtime, i: { id: string; organizationId: string; userId: string }) {
  await (await rt.sync.getJob(`sync-${i.id}`))?.remove().catch(() => {});
  await rt.db.integration.delete({ where: { id: i.id } });
  await promoteDuplicates(rt, i.organizationId, i.userId);
}
