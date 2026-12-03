import type { Integration, Prisma } from '@unira/database';
import { AuthError, ProviderError, RateLimitError, getConnector, type CalendarItem, type DocumentItem, type EmailItem, type InboxEntry, type Item, type MessageItem } from '@unira/integrations';
import { triggerEvents } from './automations';
import { withConnection } from './connection';
import { notify, readPreferences } from './notify';
import { publish, type Runtime } from './runtime';
import { span } from './telemetry';

const DAY = 864e5;
type Owner = { organizationId: string; userId: string; integrationId: string };
type Saved = { refType: string; refId: string; title: string; body: string; author: string; url?: string; at: Date };
const json = (v: unknown) => v as Prisma.InputJsonValue;

async function saveDetail(rt: Runtime, o: Owner, item: EmailItem | MessageItem | CalendarItem | DocumentItem): Promise<Saved> {
  const key = { integrationId_externalId: { integrationId: o.integrationId, externalId: item.externalId } };
  if (item.type === 'email') {
    const { type, event: _, ...rest } = item;
    const d = { ...rest, attachments: json(item.attachments) };
    const r = await rt.db.email.upsert({ where: key, create: { ...o, ...d }, update: d, select: { id: true } });
    return { refType: type, refId: r.id, title: item.subject, body: `${item.bodyText || item.snippet}\n${item.to.join(' ')}`, author: `${item.fromName} ${item.fromEmail}`.trim(), url: item.url, at: item.sentAt };
  }
  if (item.type === 'message') {
    const { type, event: _, ...rest } = item;
    const d = { ...rest, files: json(item.files) };
    const r = await rt.db.message.upsert({ where: key, create: { ...o, ...d }, update: d, select: { id: true } });
    return { refType: type, refId: r.id, title: item.channelKind === 'direct' ? item.channelName : `#${item.channelName}`, body: `${item.text}\n${item.files.map((f) => f.name).join(' ')}`, author: item.author, url: item.url, at: item.sentAt };
  }
  if (item.type === 'calendar') {
    const { type, event: _, ...rest } = item;
    const d = { ...rest, reminderMin: item.reminderMin ?? null, attendees: json(item.attendees) };
    const r = await rt.db.calendarEvent.upsert({ where: key, create: { ...o, ...d }, update: d, select: { id: true } });
    return { refType: type, refId: r.id, title: item.title, body: `${item.description}\n${item.location}\n${item.attendees.map((a) => a.name ?? a.email).join(' ')}`, author: '', url: item.url, at: item.startsAt };
  }
  const { type, event: _, ...d } = item;
  const r = await rt.db.documentReference.upsert({ where: key, create: { ...o, ...d }, update: d, select: { id: true } });
  return { refType: type, refId: r.id, title: item.title, body: `${item.excerpt}\n${item.container} ${item.status ?? ''}`, author: item.author, url: item.url, at: item.updatedAt };
}

async function saveEvent(rt: Runtime, i: Integration, externalId: string, e: InboxEntry, ref: Saved | undefined, archived: boolean) {
  const key = { integrationId_externalId: { integrationId: i.id, externalId } };
  const base = { title: e.title, snippet: e.snippet ?? '', actor: e.actor ?? '', url: e.url ?? null, occurredAt: e.occurredAt };
  const old = await rt.db.unifiedEvent.findUnique({ where: key });
  if (old) {
    // L'e-mail suit son fournisseur ; ailleurs, l'état choisi dans UNIRA est conservé sauf activité nouvelle.
    const revived = e.occurredAt > old.occurredAt && !e.read;
    await rt.db.unifiedEvent.update({ where: key, data: { ...base, ...(ref?.refType === 'email' ? { read: !!e.read, archived } : revived ? { read: false, archived: false } : {}) } });
    return null;
  }
  const duplicate = !!e.dedupeKey && !!(await rt.db.unifiedEvent.findFirst({ where: { organizationId: i.organizationId, userId: i.userId, dedupeKey: e.dedupeKey }, select: { id: true } }));
  return rt.db.unifiedEvent.create({
    data: {
      ...base, organizationId: i.organizationId, userId: i.userId, integrationId: i.id, provider: i.provider, externalId, kind: e.kind,
      read: !!e.read, important: !!e.important, dedupeKey: e.dedupeKey ?? null, duplicate, archived, refType: ref?.refType ?? null, refId: ref?.refId ?? null,
    },
  });
}

async function indexDocument(rt: Runtime, i: Integration, s: Saved) {
  const d = { title: s.title.slice(0, 500), body: s.body.slice(0, 20_000), author: s.author.slice(0, 300), url: s.url ?? null, occurredAt: s.at };
  const where = { refType_refId: { refType: s.refType, refId: s.refId } };
  const old = await rt.db.searchDocument.findUnique({ where, select: { title: true, body: true } });
  const stale = old && (old.title !== d.title || old.body !== d.body);
  await rt.db.searchDocument.upsert({
    where, create: { ...d, organizationId: i.organizationId, userId: i.userId, integrationId: i.id, provider: i.provider, refType: s.refType, refId: s.refId },
    update: { ...d, ...(stale ? { embedding: [], embeddingModel: null } : {}) }, select: { id: true },
  });
}

async function removeItem(rt: Runtime, i: Integration, of: 'email' | 'message' | 'calendar' | 'document', externalId: string) {
  const where = { integrationId: i.id, externalId };
  const table = { email: rt.db.email, message: rt.db.message, calendar: rt.db.calendarEvent, document: rt.db.documentReference }[of] as typeof rt.db.email;
  const found = await table.findFirst({ where, select: { id: true } });
  if (found) await rt.db.searchDocument.deleteMany({ where: { refType: of, refId: found.id } });
  await rt.db.unifiedEvent.deleteMany({ where });
  await table.deleteMany({ where });
}

/** Enregistre un élément. Rejouer le même élément ne crée aucun doublon. */
export async function saveItem(rt: Runtime, i: Integration, item: Item) {
  if (item.type === 'delete') { await removeItem(rt, i, item.of, item.externalId); return null; }
  const saved = item.type === 'event' ? undefined : await saveDetail(rt, { organizationId: i.organizationId, userId: i.userId, integrationId: i.id }, item);
  if (saved) await indexDocument(rt, i, saved);
  return item.event ? saveEvent(rt, i, item.externalId, item.event, saved, item.type === 'email' && item.archived) : null;
}
const itemDate = (x: Item) => (x.type === 'email' || x.type === 'message' ? x.sentAt : x.type === 'event' ? x.event.occurredAt : x.type === 'calendar' ? x.endsAt : null);

/** Réaffiche un doublon dont l'original a disparu. */
export const promoteDuplicates = (rt: Runtime, organizationId: string, userId: string) => rt.db.$executeRaw`
  UPDATE "UnifiedEvent" e SET duplicate = false FROM (
    SELECT DISTINCT ON ("dedupeKey") id FROM "UnifiedEvent" d WHERE d."organizationId" = ${organizationId}::uuid AND d."userId" = ${userId}::uuid AND d."dedupeKey" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "UnifiedEvent" o WHERE o."organizationId" = d."organizationId" AND o."userId" = d."userId" AND o."dedupeKey" = d."dedupeKey" AND NOT o.duplicate)
    ORDER BY "dedupeKey", "occurredAt") x WHERE e.id = x.id`;

export async function syncIntegration(rt: Runtime, integrationId: string, reason: string) {
  const i = await rt.db.integration.findUnique({ where: { id: integrationId }, include: { organization: true, user: true } });
  const connector = i && getConnector(i.provider);
  if (!i || !connector || i.status === 'NEEDS_REAUTH') return { items: 0 };
  return span('sync', { provider: i.provider }, async () => {
    const job = await rt.db.syncJob.create({ data: { integrationId, status: 'running', reason } });
    const oldest = Date.now() - i.organization.retentionDays * DAY;
    const prefs = readPreferences(i.user.preferences);
    let items = 0, removed = false, wait = connector.pollMinutes * 60_000;
    try {
      await withConnection(rt, i, async (c, ctx) => {
        for await (const page of c.sync(ctx)) {
          const fresh = [];
          wait = page.pauseMs ?? connector.pollMinutes * 60_000;
          for (const item of page.items) {
            removed ||= item.type === 'delete';
            const at = itemDate(item);
            if (at && at.getTime() < oldest) continue;
            const event = await saveItem(rt, i, item);
            if (event && !event.duplicate) fresh.push(event);
            items++;
          }
          // La première relève n'inonde pas l'utilisateur : seuls les faits postérieurs à la connexion notifient.
          const recent = fresh.filter((e) => e.occurredAt >= i.createdAt);
          for (const e of recent)
            if (!e.read && ((e.kind === 'mention' && prefs.notifyMentions) || (e.important && prefs.notifyImportant)))
              await notify(rt, { organizationId: i.organizationId, userId: i.userId, title: e.title, link: `/inbox?event=${e.id}`, dedupeKey: `event:${e.id}` });
          await triggerEvents(rt, i, recent);
          // Les curseurs n'avancent qu'une fois la page entièrement traitée.
          for (const [stream, cursor] of Object.entries(page.cursors ?? {}))
            await rt.db.syncCursor.upsert({ where: { integrationId_stream: { integrationId, stream } }, create: { integrationId, stream, cursor }, update: { cursor } });
          if (page.items.length) await publish(rt, { userId: i.userId, orgId: i.organizationId, type: 'inbox' });
        }
      });
      if (removed) await promoteDuplicates(rt, i.organizationId, i.userId);
      await rt.db.syncJob.updateMany({ where: { id: job.id }, data: { status: 'done', itemsSynced: items, finishedAt: new Date() } });
      await rt.db.integration.updateMany({ where: { id: integrationId }, data: { status: 'CONNECTED', lastError: null, lastSyncAt: new Date(), nextSyncAt: new Date(Date.now() + wait) } });
      return { items };
    } catch (e) {
      const known = e instanceof AuthError || e instanceof RateLimitError || e instanceof ProviderError;
      const message = known ? (e as Error).message.slice(0, 500) : 'Erreur interne pendant la synchronisation';
      // updateMany : l'intégration a pu être déconnectée pendant la relève.
      await rt.db.syncJob.updateMany({ where: { id: job.id }, data: { status: 'failed', itemsSynced: items, error: message, finishedAt: new Date() } });
      if (e instanceof AuthError) return { items };
      const retry = e instanceof RateLimitError ? e.retryAfterMs : Math.max(connector.pollMinutes, 5) * 60_000;
      await rt.db.integration.updateMany({ where: { id: integrationId }, data: { status: e instanceof RateLimitError ? 'CONNECTED' : 'ERROR', lastError: message, nextSyncAt: new Date(Date.now() + retry) } });
      if (e instanceof RateLimitError) return { items };
      throw e;
    } finally {
      await publish(rt, { userId: i.userId, orgId: i.organizationId, type: 'sync' });
    }
  });
}

export type MailFlags = { read?: boolean; starred?: boolean; archived?: boolean };
/** Répercute un changement d'e-mail chez le fournisseur. */
export async function pushMailChange(rt: Runtime, emailId: string, change: MailFlags) {
  const mail = await rt.db.email.findUnique({ where: { id: emailId }, include: { integration: true } });
  if (!mail) return;
  await withConnection(rt, mail.integration, async (c, ctx) => {
    for (const [k, v] of Object.entries(change)) await c.mail?.update(ctx, mail.externalId, { [k]: v });
  });
}
/** Échec définitif : l'état local redevient celui du fournisseur et l'utilisateur est prévenu. */
export async function revertMailChange(rt: Runtime, emailId: string, change: MailFlags) {
  const back: MailFlags = Object.fromEntries(Object.entries(change).map(([k, v]) => [k, !v]));
  const mail = await rt.db.email.findUnique({ where: { id: emailId } });
  if (!mail) return;
  await rt.db.email.update({ where: { id: emailId }, data: back });
  await rt.db.unifiedEvent.updateMany({ where: { refType: 'email', refId: emailId }, data: back });
  await notify(rt, { organizationId: mail.organizationId, userId: mail.userId, title: `Modification refusée par la messagerie : ${mail.subject || '(sans objet)'}`, link: '/mail' });
}

/** Modifie des éléments de la boîte, et répercute lecture, favori et archivage sur les e-mails liés. */
export async function updateEvents(rt: Runtime, events: { id: string; refType: string | null; refId: string | null }[], set: MailFlags & { important?: boolean }) {
  if (!events.length) return;
  await rt.db.unifiedEvent.updateMany({ where: { id: { in: events.map((e) => e.id) } }, data: set });
  const { important: _, ...mail } = set;
  await updateEmails(rt, events.filter((e) => e.refType === 'email' && e.refId).map((e) => e.refId!), mail);
}
export async function updateEmails(rt: Runtime, ids: string[], change: MailFlags) {
  if (!ids.length || !Object.keys(change).length) return;
  const emails = await rt.db.email.findMany({ where: { id: { in: ids } }, select: { id: true, read: true, starred: true, archived: true, integration: { select: { provider: true } } } });
  await rt.db.email.updateMany({ where: { id: { in: ids } }, data: change });
  for (const e of emails) {
    const real = Object.fromEntries(Object.entries(change).filter(([k, v]) => v !== undefined && e[k as keyof MailFlags] !== v)) as MailFlags;
    // Six essais, environ deux minutes et demie : un quota par minute ne doit pas annuler le geste.
    if (Object.keys(real).length && e.integration.provider !== 'demo') await rt.actions.add('mail-update', { type: 'mail-update', emailId: e.id, change: real }, { attempts: 6 });
  }
}
