import { DAY, ProviderError, cut, htmlToText, httpUrl } from './core';
import type { CalendarItem, Connector, Ctx, EmailItem, EventDraft, Item, OAuthConfig } from './core';

const M = 'https://graph.microsoft.com/v1.0/me';
const hosts = ['graph.microsoft.com'];
const oauth = (scopes: string[]): OAuthConfig => ({
  env: 'MICROSOFT', authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  pkce: true, scopes: ['offline_access', 'User.Read', ...scopes],
});
const account: Connector['account'] = async (http) => {
  const me = await http.json(M);
  return { id: me.id, label: me.mail ?? me.userPrincipalName };
};
const prefer = { prefer: 'outlook.timezone="UTC", odata.maxpagesize=50' };
const addr = (r: any): string => (r?.emailAddress?.address ?? '').toLowerCase();

/** Parcourt un flux delta Graph. Un jeton expiré (410) relance une relève complète. */
async function* delta(ctx: Ctx, stream: string, first: string, map: (x: any) => Item) {
  let url = ctx.cursors[stream] ?? first;
  for (let pages = 0; pages < 100; pages++) {
    let r: any;
    try { r = await ctx.http.json(url, { headers: prefer }); }
    catch (e) { if (url !== first && e instanceof ProviderError && e.status === 410) { url = first; continue; } throw e; }
    const next: string | undefined = r['@odata.nextLink'];
    // nextLink est lui-même un point de reprise valable.
    yield { items: (r.value ?? []).map(map) as Item[], cursors: { [stream]: r['@odata.deltaLink'] ?? next ?? url } };
    if (!next) return;
    url = next;
  }
}

export function parseOutlook(m: any): EmailItem {
  const html = m.body?.contentType === 'html' ? (m.body.content as string) : undefined;
  const sentAt = new Date(m.receivedDateTime ?? m.sentDateTime ?? 0);
  const url = httpUrl(m.webLink);
  const subject = cut(m.subject, 500);
  return {
    type: 'email', externalId: m.id, threadId: m.conversationId ?? m.id, messageId: m.internetMessageId, fromName: m.from?.emailAddress?.name ?? '', fromEmail: addr(m.from),
    to: (m.toRecipients ?? []).map(addr), cc: (m.ccRecipients ?? []).map(addr), subject, snippet: cut(m.bodyPreview, 400),
    bodyText: cut(html ? htmlToText(html) : m.body?.content, 200_000), bodyHtml: html && cut(html, 500_000), labels: m.categories ?? [],
    attachments: m.hasAttachments ? [{ id: '*', name: 'Pièces jointes', mime: '', size: 0 }] : [], url, read: !!m.isRead, starred: m.flag?.flagStatus === 'flagged',
    archived: false, draft: !!m.isDraft, sentAt,
    event: m.isDraft ? undefined : {
      kind: 'email', title: subject || '(sans objet)', snippet: cut(m.bodyPreview, 400), actor: m.from?.emailAddress?.name ?? addr(m.from), url, occurredAt: sentAt,
      read: !!m.isRead, important: m.importance === 'high', dedupeKey: m.internetMessageId,
    },
  };
}
const fields = 'id,conversationId,internetMessageId,from,toRecipients,ccRecipients,subject,bodyPreview,body,categories,hasAttachments,webLink,isRead,flag,isDraft,receivedDateTime,sentDateTime,importance';
export const outlook: Connector = {
  id: 'outlook', name: 'Outlook', category: 'mail', pollMinutes: 3, hosts, description: 'Lire, répondre, classer et rechercher vos e-mails Microsoft.',
  permissions: ['Lire et modifier vos e-mails', 'Envoyer des e-mails à votre demande'], oauth: oauth(['Mail.ReadWrite', 'Mail.Send']), account,
  async *sync(ctx) {
    const since = new Date(ctx.now.getTime() - 30 * DAY).toISOString();
    yield* delta(ctx, 'inbox', `${M}/mailFolders/inbox/messages/delta?$select=${fields}&$filter=receivedDateTime+ge+${since}`, (m) =>
      m['@removed'] ? { type: 'delete', of: 'email', externalId: m.id } : parseOutlook(m));
  },
  mail: {
    async update(ctx, id, c) {
      const url = `${M}/messages/${encodeURIComponent(id)}`;
      if (c.archived !== undefined) await ctx.http.json(`${url}/move`, { json: { destinationId: c.archived ? 'archive' : 'inbox' } });
      else await ctx.http.json(url, { method: 'PATCH', json: c.read !== undefined ? { isRead: c.read } : { flag: { flagStatus: c.starred ? 'flagged' : 'notFlagged' } } });
    },
    async send(ctx, d) {
      const list = (xs: string[]) => xs.map((address) => ({ emailAddress: { address } }));
      const message = { subject: d.subject, body: { contentType: 'text', content: d.body }, toRecipients: list(d.to), ccRecipients: list(d.cc) };
      if (d.replyToExternalId) {
        // createReply conserve le fil ; le brouillon est ensuite complété puis envoyé.
        const draft = await ctx.http.json(`${M}/messages/${encodeURIComponent(d.replyToExternalId)}/createReply`, { json: {} });
        await ctx.http.json(`${M}/messages/${encodeURIComponent(draft.id)}`, { method: 'PATCH', json: message });
        if (!d.asDraft) await ctx.http.raw(`${M}/messages/${encodeURIComponent(draft.id)}/send`, { method: 'POST' });
      } else if (d.asDraft) await ctx.http.json(`${M}/messages`, { json: message });
      else await ctx.http.raw(`${M}/sendMail`, { json: { message } });
    },
    async attachment(ctx, id, attachmentId) {
      const base = `${M}/messages/${encodeURIComponent(id)}/attachments`;
      let target = attachmentId;
      if (target === '*') target = (await ctx.http.json(base, { query: { $select: 'id,name', $top: 1 } })).value?.[0]?.id;
      if (!target) throw new ProviderError(404, 'Pièce jointe introuvable');
      return Buffer.from(await (await ctx.http.raw(`${base}/${encodeURIComponent(target)}/$value`)).arrayBuffer());
    },
  },
};

const utc = (d: any) => new Date(`${String(d?.dateTime).replace(/Z$/, '')}Z`);
export function parseGraphEvent(e: any, now = new Date()): CalendarItem {
  const title = cut(e.subject || '(sans titre)', 300);
  const startsAt = utc(e.start);
  return {
    type: 'calendar', externalId: e.id, calendarId: 'primary', iCalUid: e.iCalUId, title, description: cut(e.bodyPreview, 8000), location: cut(e.location?.displayName, 500),
    startsAt, endsAt: utc(e.end), allDay: !!e.isAllDay, timezone: e.originalStartTimeZone,
    attendees: (e.attendees ?? []).map((a: any) => ({ email: addr(a), name: a.emailAddress?.name, status: a.status?.response })),
    meetingUrl: httpUrl(e.onlineMeeting?.joinUrl), url: httpUrl(e.webLink), reminderMin: e.isReminderOn ? e.reminderMinutesBeforeStart : undefined, canEdit: !!e.isOrganizer,
    event: e.responseStatus?.response === 'notResponded' && startsAt > now ? {
      kind: 'calendar', title: `Invitation : ${title}`, actor: e.organizer?.emailAddress?.name ?? '', url: httpUrl(e.webLink), occurredAt: new Date(e.createdDateTime ?? now),
      dedupeKey: e.iCalUId && `ical:${e.iCalUId}`,
    } : undefined,
  };
}
const graphBody = (d: EventDraft) => ({
  subject: d.title, body: { contentType: 'text', content: d.description }, location: { displayName: d.location },
  start: { dateTime: d.startsAt.toISOString().slice(0, 19), timeZone: 'UTC' }, end: { dateTime: d.endsAt.toISOString().slice(0, 19), timeZone: 'UTC' },
  attendees: d.attendees.map((address) => ({ emailAddress: { address }, type: 'required' })), isReminderOn: d.reminderMin !== null, reminderMinutesBeforeStart: d.reminderMin ?? 0,
});
export const microsoftCalendar: Connector = {
  id: 'microsoft-calendar', name: 'Microsoft Calendar', category: 'calendar', pollMinutes: 5, hosts, description: 'Afficher, créer et modifier vos événements Microsoft 365.',
  permissions: ['Lire, créer, modifier et supprimer les événements de votre agenda'], oauth: oauth(['Calendars.ReadWrite']), account,
  async *sync(ctx) {
    const day = (n: number) => new Date(ctx.now.getTime() + n * DAY).toISOString();
    const first = `${M}/calendarView/delta?startDateTime=${day(-30)}&endDateTime=${day(180)}`;
    const started = Number(ctx.cursors.started ?? 0);
    const fresh = ctx.now.getTime() - started < 7 * DAY;
    const scoped: Ctx = fresh ? ctx : { ...ctx, cursors: {} };
    if (!fresh) yield { items: [], cursors: { started: String(ctx.now.getTime()), view: first } };
    yield* delta(scoped, 'view', first, (e) => (e['@removed'] || e.isCancelled ? { type: 'delete', of: 'calendar', externalId: e.id } : parseGraphEvent(e, ctx.now)));
  },
  calendar: {
    create: async (ctx, d) => parseGraphEvent(await ctx.http.json(`${M}/events`, { json: graphBody(d), headers: prefer }), ctx.now),
    update: async (ctx, id, d) => parseGraphEvent(await ctx.http.json(`${M}/events/${encodeURIComponent(id)}`, { method: 'PATCH', json: graphBody(d), headers: prefer }), ctx.now),
    remove: async (ctx, id) => void (await ctx.http.raw(`${M}/events/${encodeURIComponent(id)}`, { method: 'DELETE' })),
  },
};
