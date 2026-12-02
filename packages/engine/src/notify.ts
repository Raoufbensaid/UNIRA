import { preferencesSchema } from '@unira/validation';
import { publish, type Runtime } from './runtime';
import { report } from './telemetry';

export const readPreferences = (v: unknown) => preferencesSchema.safeParse(v).data ?? preferencesSchema.parse({});
export type NotifyInput = { organizationId: string; userId: string; title: string; body?: string; link?: string; dedupeKey?: string };
/** Crée une notification une seule fois par clé, puis la pousse en direct et sur mobile. */
export async function notify(rt: Runtime, n: NotifyInput) {
  const [created] = await rt.db.notification.createManyAndReturn({ data: [{ ...n, title: n.title.slice(0, 300) }], skipDuplicates: true });
  if (!created) return null;
  await publish(rt, { userId: n.userId, orgId: n.organizationId, type: 'notification', data: { title: n.title } });
  const user = await rt.db.user.findUnique({ where: { id: n.userId }, select: { preferences: true, pushTokens: true } });
  if (user?.pushTokens.length && readPreferences(user.preferences).notifyPush) {
    // Seul le titre passe par le service de notification tiers.
    const messages = user.pushTokens.map((t) => ({ to: t.token, title: 'UNIRA', body: n.title.slice(0, 180), data: { link: n.link ?? '/' }, sound: 'default' }));
    try {
      const res = await rt.fetcher('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(messages), signal: AbortSignal.timeout(10_000) });
      const tickets = ((await res.json()) as { data?: { details?: { error?: string } }[] }).data ?? [];
      const dead = user.pushTokens.filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered').map((t) => t.token);
      if (dead.length) await rt.db.pushToken.deleteMany({ where: { token: { in: dead } } });
    } catch (e) { report(e, { area: 'push' }); }
  }
  return created;
}
