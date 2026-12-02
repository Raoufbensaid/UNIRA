import { Controller, Get, Param, Patch, Post, Delete, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Integration, Prisma } from '@unira/database';
import { enqueueSync, meetingBrief, publish, saveItem, search, updateEmails, updateEvents, withConnection, type Runtime } from '@unira/engine';
import { getConnector, type Attachment, type Connector } from '@unira/integrations';
import * as v from '@unira/validation';
import type { Response } from 'express';
import { z } from 'zod';
import { Guarded, Id, InjectRt, Limit, Org, Perm, ZBody, ZQuery, cursorOf, notFound, paged, refuse, type OrgCtx } from './http';

/** Les contenus synchronisés appartiennent à la personne qui a connecté la source, jamais à toute l'organisation. */
const mine = (o: OrgCtx) => ({ organizationId: o.organizationId, userId: o.userId });
const like = (q: string) => ({ contains: q, mode: 'insensitive' as const });
const order = <K extends string>(k: K) => [{ [k]: 'desc' as const }, { id: 'desc' as const }] as [{ [P in K]: 'desc' }, { id: 'desc' }];
async function source<K extends 'mail' | 'chat' | 'calendar'>(rt: Runtime, o: OrgCtx, id: string, ability: K) {
  const i = await rt.db.integration.findFirst({ where: { id, ...mine(o) } });
  if (!i) throw notFound('Source introuvable');
  const c = getConnector(i.provider);
  if (!c?.[ability]) throw refuse('Cette source est en lecture seule : l’action n’est pas disponible.', 409, 'read_only');
  return { i, c: c as Connector & Required<Pick<Connector, K>> };
}
const act = <T>(rt: Runtime, i: Integration, fn: Parameters<typeof withConnection<T>>[2]) => withConnection(rt, i, fn);

@ApiTags('Tableau de bord')
@Controller('dashboard')
@Guarded()
export class DashboardController {
  constructor(@InjectRt() private rt: Runtime) {}
  /** Bornes fournies par le client, dans le fuseau de l'utilisateur. */
  @Get() @Perm('org:read')
  async get(@Org() o: OrgCtx, @ZQuery(v.calendarQuery) q: z.infer<typeof v.calendarQuery>) {
    const db = this.rt.db, from = new Date(q.from), to = new Date(q.to);
    const inbox = { ...mine(o), archived: false, duplicate: false };
    const [priorities, events, recent, emails, messages, unread, important, tasks, sources] = await Promise.all([
      db.unifiedEvent.findMany({ where: { ...inbox, read: false, OR: [{ important: true }, { starred: true }, { kind: 'mention' }] }, orderBy: order('occurredAt'), take: 6 }),
      db.calendarEvent.findMany({ where: { ...mine(o), startsAt: { lt: to }, endsAt: { gt: from } }, orderBy: { startsAt: 'asc' }, take: 40, include: { integration: { select: { provider: true } } } }),
      db.unifiedEvent.findMany({ where: inbox, orderBy: order('occurredAt'), take: 8 }),
      db.email.findMany({ where: { ...mine(o), archived: false, draft: false, read: false }, orderBy: order('sentAt'), take: 5, select: { id: true, fromName: true, fromEmail: true, subject: true, snippet: true, sentAt: true, integration: { select: { provider: true } } } }),
      db.message.findMany({ where: { ...mine(o), mentionsMe: true }, orderBy: order('sentAt'), take: 5, select: { id: true, integrationId: true, channelId: true, channelName: true, channelKind: true, author: true, text: true, sentAt: true, integration: { select: { provider: true } } } }),
      db.unifiedEvent.count({ where: { ...inbox, read: false } }), db.unifiedEvent.count({ where: { ...inbox, read: false, important: true } }),
      db.task.findMany({ where: { organizationId: o.organizationId, assigneeId: o.userId, doneAt: null, deletedAt: null, OR: [{ dueAt: null }, { dueAt: { lt: to } }] }, orderBy: [{ priority: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }], take: 8 }),
      db.integration.findMany({ where: mine(o), select: { id: true, provider: true, accountLabel: true, status: true, lastSyncAt: true, lastError: true } }),
    ]);
    return { priorities, events, recent, emails, messages, tasks, sources, counts: { unread, important } };
  }
}

@ApiTags('Boîte unifiée')
@Controller('inbox')
@Guarded()
export class InboxController {
  constructor(@InjectRt() private rt: Runtime) {}
  @Get() @Perm('org:read')
  async list(@Org() o: OrgCtx, @ZQuery(v.inboxQuery) q: z.infer<typeof v.inboxQuery>) {
    const where: Prisma.UnifiedEventWhereInput = {
      ...mine(o), duplicate: false, archived: q.view === 'archived', ...(q.view === 'unread' ? { read: false } : {}), ...(q.view === 'important' ? { important: true } : {}), ...(q.view === 'starred' ? { starred: true } : {}),
      ...(q.provider ? { provider: q.provider } : {}), ...(q.kind ? { kind: q.kind } : {}), ...(q.q ? { OR: [{ title: like(q.q) }, { snippet: like(q.q) }, { actor: like(q.q) }] } : {}),
    };
    const base = { ...mine(o), duplicate: false };
    const [rows, unread, important] = await Promise.all([
      this.rt.db.unifiedEvent.findMany({ where, orderBy: order('occurredAt'), ...cursorOf(q) }),
      this.rt.db.unifiedEvent.count({ where: { ...base, archived: false, read: false } }), this.rt.db.unifiedEvent.count({ where: { ...base, archived: false, important: true, read: false } }),
    ]);
    return { ...paged(rows, q.limit), counts: { unread, important } };
  }
  /** Élément, contenu détaillé et copies vues par d'autres sources. */
  @Get(':id') @Perm('org:read')
  async one(@Org() o: OrgCtx, @Id() id: string) {
    const event = await this.rt.db.unifiedEvent.findFirst({ where: { id, ...mine(o) } });
    if (!event) throw notFound();
    const where = { id: event.refId ?? '', ...mine(o) };
    const detail = !event.refId ? null : event.refType === 'email' ? await this.rt.db.email.findFirst({ where }) : event.refType === 'message' ? await this.rt.db.message.findFirst({ where }) : event.refType === 'calendar' ? await this.rt.db.calendarEvent.findFirst({ where }) : await this.rt.db.documentReference.findFirst({ where });
    const alsoIn = event.dedupeKey ? await this.rt.db.unifiedEvent.findMany({ where: { ...mine(o), dedupeKey: event.dedupeKey, id: { not: id } }, select: { id: true, provider: true, url: true } }) : [];
    return { event, detail, alsoIn };
  }
  @Patch() @Perm('content:write')
  async update(@Org() o: OrgCtx, @ZBody(v.inboxUpdateSchema) b: z.infer<typeof v.inboxUpdateSchema>) {
    const events = await this.rt.db.unifiedEvent.findMany({ where: { id: { in: b.ids }, ...mine(o) }, select: { id: true, refType: true, refId: true } });
    await updateEvents(this.rt, events, b.set);
    await publish(this.rt, { userId: o.userId, orgId: o.organizationId, type: 'inbox' });
    return { updated: events.length };
  }
}

@ApiTags('E-mail')
@Controller('mail')
@Guarded()
export class MailController {
  constructor(@InjectRt() private rt: Runtime) {}
  @Get() @Perm('org:read')
  async list(@Org() o: OrgCtx, @ZQuery(v.mailQuery) q: z.infer<typeof v.mailQuery>) {
    const folder = { inbox: { archived: false, draft: false }, starred: { starred: true }, drafts: { draft: true }, archived: { archived: true, draft: false }, all: {} }[q.folder];
    const rows = await this.rt.db.email.findMany({
      where: { ...mine(o), ...folder, ...(q.integrationId ? { integrationId: q.integrationId } : {}), ...(q.unread ? { read: false } : {}), ...(q.q ? { OR: [{ subject: like(q.q) }, { fromName: like(q.q) }, { fromEmail: like(q.q) }, { bodyText: like(q.q) }] } : {}) },
      orderBy: order('sentAt'), ...cursorOf(q), omit: { bodyHtml: true, bodyText: true }, include: { integration: { select: { provider: true, accountLabel: true } } },
    });
    return paged(rows, q.limit);
  }
  @Get(':id') @Perm('org:read')
  async thread(@Org() o: OrgCtx, @Id() id: string) {
    const mail = await this.rt.db.email.findFirst({ where: { id, ...mine(o) } });
    if (!mail) throw notFound();
    const messages = await this.rt.db.email.findMany({ where: { integrationId: mail.integrationId, threadId: mail.threadId, ...mine(o) }, orderBy: { sentAt: 'asc' }, take: 100 });
    const i = await this.rt.db.integration.findUniqueOrThrow({ where: { id: mail.integrationId }, select: { provider: true, accountLabel: true } });
    return { id, subject: mail.subject, integrationId: mail.integrationId, ...i, canWrite: !!getConnector(i.provider)?.mail, messages };
  }
  @Patch(':id') @Perm('content:write')
  async update(@Org() o: OrgCtx, @Id() id: string, @ZBody(v.mailUpdateSchema) b: z.infer<typeof v.mailUpdateSchema>) {
    if (!(await this.rt.db.email.findFirst({ where: { id, ...mine(o) }, select: { id: true } }))) throw notFound();
    await updateEmails(this.rt, [id], b);
    await this.rt.db.unifiedEvent.updateMany({ where: { refType: 'email', refId: id, ...mine(o) }, data: b });
    return { ok: true };
  }
  @Post() @Perm('content:write') @Limit(60, 60)
  async send(@Org() o: OrgCtx, @ZBody(v.mailComposeSchema) b: z.infer<typeof v.mailComposeSchema>) {
    const { i, c } = await source(this.rt, o, b.integrationId, 'mail');
    const parent = b.replyToId ? await this.rt.db.email.findFirst({ where: { id: b.replyToId, integrationId: i.id, ...mine(o) } }) : null;
    if (b.replyToId && !parent) throw notFound('Message d’origine introuvable dans ce compte');
    await act(this.rt, i, (_, ctx) => c.mail.send(ctx, { to: b.to, cc: b.cc, subject: b.subject, body: b.body, asDraft: b.asDraft, inReplyTo: parent?.messageId ?? undefined, threadId: parent?.threadId, replyToExternalId: parent?.externalId }));
    await enqueueSync(this.rt, i.id, b.asDraft ? 'brouillon' : 'envoi');
    return { ok: true };
  }
  @Get(':id/attachments/:n') @Perm('org:read') @Limit(120, 60)
  async attachment(@Org() o: OrgCtx, @Id() id: string, @Param('n') n: string, @Res() res: Response) {
    const mail = await this.rt.db.email.findFirst({ where: { id, ...mine(o) } });
    const file = (mail?.attachments as Attachment[] | undefined)?.[Number(n)];
    if (!mail || !file) throw notFound();
    const { i, c } = await source(this.rt, o, mail.integrationId, 'mail');
    const data = await act(this.rt, i, (_, ctx) => c.mail.attachment(ctx, mail.externalId, file.id));
    // Toujours téléchargé, jamais affiché sur l'origine d'UNIRA.
    res.setHeader('content-type', 'application/octet-stream');
    res.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}`);
    res.send(data);
  }
}

@ApiTags('Messagerie')
@Controller('chat')
@Guarded()
export class ChatController {
  constructor(@InjectRt() private rt: Runtime) {}
  @Get('channels') @Perm('org:read')
  async channels(@Org() o: OrgCtx) {
    const rows = await this.rt.db.$queryRaw<{ integrationId: string; channelId: string; channelName: string; channelKind: string; text: string; author: string; sentAt: Date; provider: string; accountLabel: string; mentions: number }[]>`
      SELECT * FROM (SELECT DISTINCT ON (m."integrationId", m."channelId") m."integrationId", m."channelId", m."channelName", m."channelKind", m.text, m.author, m."sentAt", i.provider, i."accountLabel",
        (SELECT count(*)::int FROM "UnifiedEvent" e JOIN "Message" x ON x.id = e."refId" WHERE e."refType" = 'message' AND NOT e.read AND NOT e.archived AND x."integrationId" = m."integrationId" AND x."channelId" = m."channelId") AS mentions
        FROM "Message" m JOIN "Integration" i ON i.id = m."integrationId" WHERE m."organizationId" = ${o.organizationId}::uuid AND m."userId" = ${o.userId}::uuid
        ORDER BY m."integrationId", m."channelId", m."sentAt" DESC) c ORDER BY "sentAt" DESC LIMIT 300`;
    return rows.map((r) => ({ ...r, text: r.text.slice(0, 160), canWrite: !!getConnector(r.provider)?.chat }));
  }
  @Get('messages') @Perm('org:read')
  async messages(@Org() o: OrgCtx, @ZQuery(v.messageQuery) q: z.infer<typeof v.messageQuery>) {
    const rows = await this.rt.db.message.findMany({ where: { ...mine(o), integrationId: q.integrationId, channelId: q.channelId, ...(q.threadId ? { OR: [{ threadId: q.threadId }, { externalId: { endsWith: q.threadId } }] } : {}) }, orderBy: order('sentAt'), ...cursorOf(q) });
    return paged(rows, q.limit);
  }
  @Post('messages') @Perm('content:write') @Limit(60, 60)
  async send(@Org() o: OrgCtx, @ZBody(v.messageSendSchema) b: z.infer<typeof v.messageSendSchema>) {
    const { i, c } = await source(this.rt, o, b.integrationId, 'chat');
    if (!(await this.rt.db.message.findFirst({ where: { integrationId: i.id, channelId: b.channelId }, select: { id: true } }))) throw notFound('Conversation inconnue');
    await act(this.rt, i, (_, ctx) => c.chat.send(ctx, b));
    await enqueueSync(this.rt, i.id, 'envoi');
    return { ok: true };
  }
}

@ApiTags('Calendrier')
@Controller('calendar')
@Guarded()
export class CalendarController {
  constructor(@InjectRt() private rt: Runtime) {}
  private overlapping = (o: OrgCtx, from: Date, to: Date, except?: string) =>
    this.rt.db.calendarEvent.findMany({ where: { ...mine(o), allDay: false, startsAt: { lt: to }, endsAt: { gt: from }, ...(except ? { id: { not: except } } : {}) }, select: { id: true, title: true, startsAt: true, endsAt: true } });
  @Get() @Perm('org:read')
  async list(@Org() o: OrgCtx, @ZQuery(v.calendarQuery) q: z.infer<typeof v.calendarQuery>) {
    const rows = await this.rt.db.calendarEvent.findMany({ where: { ...mine(o), startsAt: { lt: new Date(q.to) }, endsAt: { gt: new Date(q.from) } }, orderBy: { startsAt: 'asc' }, take: 2000, include: { integration: { select: { provider: true, accountLabel: true } } } });
    const timed = rows.filter((e) => !e.allDay);
    const conflicts = new Set<string>();
    // Trié par début : on s'arrête dès que l'événement suivant commence après la fin du courant.
    for (const [n, a] of timed.entries()) for (const b of timed.slice(n + 1)) {
      if (b.startsAt >= a.endsAt) break;
      if (!(a.iCalUid && a.iCalUid === b.iCalUid)) conflicts.add(a.id).add(b.id);
    }
    return rows.map((e) => ({ ...e, conflict: conflicts.has(e.id) }));
  }
  @Get(':id/brief') @Perm('org:read')
  async brief(@Org() o: OrgCtx, @Id() id: string) {
    const e = await this.rt.db.calendarEvent.findFirst({ where: { id, ...mine(o) } });
    if (!e) throw notFound();
    return { event: e, related: await meetingBrief(this.rt, mine(o), e.title, e.id), conflicts: e.allDay ? [] : await this.overlapping(o, e.startsAt, e.endsAt, e.id) };
  }
  private draft = (b: z.infer<typeof v.calendarWriteSchema>) => ({ ...b, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt) });
  @Post() @Perm('content:write') @Limit(60, 60)
  async create(@Org() o: OrgCtx, @ZBody(v.calendarWriteSchema) b: z.infer<typeof v.calendarWriteSchema>) {
    const { i, c } = await source(this.rt, o, b.integrationId, 'calendar');
    const conflicts = await this.overlapping(o, new Date(b.startsAt), new Date(b.endsAt));
    await saveItem(this.rt, i, await act(this.rt, i, (_, ctx) => c.calendar.create(ctx, this.draft(b))));
    return { ok: true, conflicts };
  }
  private async editable(o: OrgCtx, id: string) {
    const e = await this.rt.db.calendarEvent.findFirst({ where: { id, ...mine(o) } });
    if (!e) throw notFound();
    const s = await source(this.rt, o, e.integrationId, 'calendar');
    if (!e.canEdit) throw refuse('Seul l’organisateur peut modifier cet événement.', 403);
    return { e, ...s };
  }
  @Patch(':id') @Perm('content:write') @Limit(60, 60)
  async update(@Org() o: OrgCtx, @Id() id: string, @ZBody(v.calendarWriteSchema) b: z.infer<typeof v.calendarWriteSchema>) {
    const { e, i, c } = await this.editable(o, id);
    if (b.integrationId !== i.id) throw refuse('Un événement ne peut pas changer de calendrier.');
    await saveItem(this.rt, i, await act(this.rt, i, (_, ctx) => c.calendar.update(ctx, e.externalId, this.draft(b))));
    return { ok: true, conflicts: await this.overlapping(o, new Date(b.startsAt), new Date(b.endsAt), id) };
  }
  @Delete(':id') @Perm('content:write') @Limit(60, 60)
  async remove(@Org() o: OrgCtx, @Id() id: string) {
    const { e, i, c } = await this.editable(o, id);
    await act(this.rt, i, (_, ctx) => c.calendar.remove(ctx, e.externalId));
    await saveItem(this.rt, i, { type: 'delete', of: 'calendar', externalId: e.externalId });
    return { ok: true };
  }
}

@ApiTags('Documents et recherche')
@Controller()
@Guarded()
export class LibraryController {
  constructor(@InjectRt() private rt: Runtime) {}
  @Get('documents') @Perm('org:read')
  async documents(@Org() o: OrgCtx, @ZQuery(v.documentQuery) q: z.infer<typeof v.documentQuery>) {
    const rows = await this.rt.db.documentReference.findMany({ where: { ...mine(o), ...(q.provider ? { integration: { provider: q.provider } } : {}), ...(q.q ? { OR: [{ title: like(q.q) }, { excerpt: like(q.q) }, { container: like(q.q) }] } : {}) }, orderBy: order('updatedAt'), ...cursorOf(q), include: { integration: { select: { provider: true, accountLabel: true } } } });
    return paged(rows, q.limit);
  }
  @Get('search') @Perm('org:read') @Limit(240, 60)
  find(@Org() o: OrgCtx, @ZQuery(v.searchQuery) q: z.infer<typeof v.searchQuery>) { return search(this.rt, mine(o), q); }
}

@ApiTags('Tâches et notifications')
@Controller()
@Guarded()
export class WorkController {
  constructor(@InjectRt() private rt: Runtime) {}
  private live = (o: OrgCtx) => publish(this.rt, { userId: o.userId, orgId: o.organizationId, type: 'tasks' });
  private async assignee(o: OrgCtx, id: string | null | undefined) {
    if (id && !(await this.rt.db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: o.organizationId, userId: id } } }))) throw refuse('Cette personne n’est pas membre de l’organisation.');
  }
  @Get('tasks') @Perm('org:read')
  tasks(@Org() o: OrgCtx, @ZQuery(v.taskQuery) q: z.infer<typeof v.taskQuery>) {
    // Un invité ne voit que ses propres tâches.
    const own = q.scope === 'mine' || o.role === 'GUEST';
    return this.rt.db.task.findMany({ where: { organizationId: o.organizationId, deletedAt: null, ...(own ? { OR: [{ assigneeId: o.userId }, { assigneeId: null, creatorId: o.userId }] } : {}), ...(q.done === undefined ? {} : { doneAt: q.done ? { not: null } : null }) }, orderBy: [{ doneAt: { sort: 'desc', nulls: 'first' } }, { priority: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }], take: 300, include: { assignee: { select: { id: true, name: true } } } });
  }
  @Post('tasks') @Perm('tasks:write')
  async addTask(@Org() o: OrgCtx, @ZBody(v.taskCreateSchema) b: z.infer<typeof v.taskCreateSchema>) {
    await this.assignee(o, b.assigneeId);
    const t = await this.rt.db.task.create({ data: { ...b, organizationId: o.organizationId, creatorId: o.userId, assigneeId: b.assigneeId === undefined ? o.userId : b.assigneeId } });
    await this.live(o);
    return t;
  }
  private async task(o: OrgCtx, id: string) {
    const t = await this.rt.db.task.findFirst({ where: { id, organizationId: o.organizationId, deletedAt: null, ...(o.role === 'GUEST' ? { OR: [{ assigneeId: o.userId }, { creatorId: o.userId }] } : {}) } });
    if (!t) throw notFound();
    return t;
  }
  @Patch('tasks/:id') @Perm('tasks:write')
  async editTask(@Org() o: OrgCtx, @Id() id: string, @ZBody(v.taskUpdateSchema) b: z.infer<typeof v.taskUpdateSchema>) {
    await this.task(o, id);
    await this.assignee(o, b.assigneeId);
    const { done, ...rest } = b;
    const t = await this.rt.db.task.update({ where: { id }, data: { ...rest, ...(done === undefined ? {} : { doneAt: done ? new Date() : null }) } });
    await this.live(o);
    return t;
  }
  @Delete('tasks/:id') @Perm('tasks:write')
  async dropTask(@Org() o: OrgCtx, @Id() id: string) {
    await this.task(o, id);
    await this.rt.db.task.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.live(o);
    return { ok: true };
  }
  @Post('tasks/:id/restore') @Perm('tasks:write')
  async restoreTask(@Org() o: OrgCtx, @Id() id: string) {
    await this.rt.db.task.updateMany({ where: { id, organizationId: o.organizationId, ...(o.role === 'GUEST' ? { creatorId: o.userId } : {}) }, data: { deletedAt: null } });
    await this.live(o);
    return { ok: true };
  }
  @Get('notifications') @Perm('org:read')
  async notifications(@Org() o: OrgCtx) {
    const [items, unread] = await Promise.all([this.rt.db.notification.findMany({ where: mine(o), orderBy: { createdAt: 'desc' }, take: 50 }), this.rt.db.notification.count({ where: { ...mine(o), readAt: null } })]);
    return { items, unread };
  }
  @Post('notifications/read') @Perm('org:read')
  async readNotifications(@Org() o: OrgCtx, @ZBody(z.object({ id: z.uuid().optional() })) b: { id?: string }) {
    await this.rt.db.notification.updateMany({ where: { ...mine(o), readAt: null, ...(b.id ? { id: b.id } : {}) }, data: { readAt: new Date() } });
    return { ok: true };
  }
}
