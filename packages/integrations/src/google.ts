import { DAY, ProviderError, addressList, buildMime, cut, htmlToText, httpUrl, mapLimit, parseAddress } from './core';
import type { Attachment, CalendarItem, Connector, Ctx, EmailItem, EventDraft, Item, OAuthConfig, SyncPage } from './core';

const oauth = (scopes: string[]): OAuthConfig => ({
  env: 'GOOGLE', authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token', pkce: true,
  scopes: ['openid', 'email', ...scopes], params: { access_type: 'offline', prompt: 'consent' },
});
const account: Connector['account'] = async (http) => {
  const me = await http.json('https://openidconnect.googleapis.com/v1/userinfo');
  return { id: me.sub, label: me.email };
};
const userinfo = 'openidconnect.googleapis.com';

// ── Gmail ──
const G = 'https://gmail.googleapis.com/gmail/v1/users/me';
type Part = { partId?: string; mimeType?: string; filename?: string; headers?: { name: string; value: string }[]; body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[] };

export function parseGmail(m: any): EmailItem {
  const h = (n: string) => m.payload?.headers?.find((x: any) => x.name.toLowerCase() === n)?.value as string | undefined;
  let text = '', html = '';
  const attachments: Attachment[] = [];
  const walk = (p?: Part) => {
    if (!p) return;
    if (p.filename && p.body?.attachmentId) attachments.push({ id: p.partId ?? '', name: cut(p.filename, 300), mime: p.mimeType ?? '', size: p.body.size ?? 0 });
    else if (p.body?.data) {
      const s = Buffer.from(p.body.data, 'base64url').toString('utf8');
      if (p.mimeType === 'text/plain') text += s;
      if (p.mimeType === 'text/html') html += s;
    }
    p.parts?.forEach(walk);
  };
  walk(m.payload);
  const from = parseAddress(h('from'));
  const labels: string[] = m.labelIds ?? [];
  const sentAt = new Date(Number(m.internalDate));
  const read = !labels.includes('UNREAD');
  const url = `https://mail.google.com/mail/u/0/#all/${m.threadId}`;
  const subject = cut(h('subject') ?? '', 500);
  const inbox = labels.includes('INBOX');
  return {
    type: 'email', externalId: m.id, threadId: m.threadId, messageId: h('message-id'), fromName: from.name, fromEmail: from.email,
    to: addressList(h('to')), cc: addressList(h('cc')), subject, snippet: cut(htmlToText(m.snippet ?? ''), 400),
    bodyText: cut(text || htmlToText(html), 200_000), bodyHtml: html ? cut(html, 500_000) : undefined, labels, attachments, url,
    read, starred: labels.includes('STARRED'), archived: !inbox, draft: labels.includes('DRAFT'), sentAt,
    event: inbox && !labels.includes('DRAFT') ? {
      kind: 'email', title: subject || '(sans objet)', snippet: cut(htmlToText(m.snippet ?? ''), 400), actor: from.name || from.email, url, occurredAt: sentAt,
      read, important: labels.includes('IMPORTANT') && !labels.includes('CATEGORY_PROMOTIONS'), dedupeKey: h('message-id'),
    } : undefined,
  };
}
async function fetchMails(ctx: Ctx, ids: string[]): Promise<Item[]> {
  return mapLimit(ids, 5, async (id): Promise<Item> => {
    try { return parseGmail(await ctx.http.json(`${G}/messages/${encodeURIComponent(id)}`, { query: { format: 'full' } })); }
    catch (e) { if (e instanceof ProviderError && e.status === 404) return { type: 'delete', of: 'email', externalId: id }; throw e; }
  });
}
/**
 * Quota Gmail : 6 000 unités par minute et par utilisateur, 60 par message complet, soit 100 messages.
 * Une relève en lit 80 au plus, puis rend la main : le reste sert aux actions de l'utilisateur.
 */
const PAGE = 40, PAGES = 2, PAUSE = 60_000, MAX_PAGES = 15;
export const gmail: Connector = {
  id: 'gmail', name: 'Gmail', category: 'mail', pollMinutes: 3, hosts: ['gmail.googleapis.com', userinfo],
  description: 'Lire, répondre, classer et rechercher vos e-mails.',
  permissions: ['Lire vos e-mails et pièces jointes', 'Envoyer des e-mails et créer des brouillons à votre demande', 'Modifier les libellés (lu, favori, archivé)'],
  oauth: oauth(['https://www.googleapis.com/auth/gmail.modify']), account,
  async *sync(ctx): AsyncGenerator<SyncPage> {
    let [historyId, done, pageToken] = (ctx.cursors.backfill ?? '').split('|') as (string | undefined)[];
    const start = ctx.cursors.history;
    if (start && !historyId) {
      try {
        let next: string | undefined, read = 0;
        do {
          const r = await ctx.http.json(`${G}/history`, { query: { startHistoryId: start, pageToken: next, maxResults: PAGE } });
          const changed = new Set<string>(), gone = new Set<string>();
          for (const h of r.history ?? []) {
            for (const m of h.messages ?? []) changed.add(m.id);
            for (const d of h.messagesDeleted ?? []) gone.add(d.message.id);
          }
          gone.forEach((id) => changed.delete(id));
          const items = await fetchMails(ctx, [...changed]);
          next = r.nextPageToken;
          const last = r.history?.at(-1)?.id, pauseMs = next && last && ++read >= PAGES ? PAUSE : undefined;
          yield { items: [...items, ...[...gone].map((externalId): Item => ({ type: 'delete', of: 'email', externalId }))], cursors: !next ? { history: String(r.historyId) } : last ? { history: String(last) } : undefined, pauseMs };
          if (pauseMs) return;
        } while (next);
        return;
      } catch (e) { if (!(e instanceof ProviderError && e.status === 404)) throw e; } // historique expiré : relève complète
    }
    // Lu avant la liste : un message arrivé pendant la relève sera revu au prochain passage.
    historyId ||= String((await ctx.http.json(`${G}/profile`)).historyId);
    let pages = Number(done ?? 0), resumed = !!pageToken;
    for (let read = 1; ; read++) {
      let r: any;
      try { r = await ctx.http.json(`${G}/messages`, { query: { q: 'newer_than:30d -in:chats', maxResults: PAGE, pageToken } }); }
      catch (e) {
        // Jeton de page périmé après une longue interruption : on repart du début.
        if (!(resumed && e instanceof ProviderError && e.status === 400)) throw e;
        resumed = false; pageToken = undefined; pages = 0; read--; continue;
      }
      resumed = false;
      const items = await fetchMails(ctx, (r.messages ?? []).map((m: any) => m.id));
      pageToken = ++pages < MAX_PAGES ? r.nextPageToken : undefined;
      const pauseMs = pageToken && read >= PAGES ? PAUSE : undefined;
      yield { items, cursors: pageToken ? { backfill: `${historyId}|${pages}|${pageToken}` } : { history: historyId, ...(pages > 1 || ctx.cursors.backfill ? { backfill: '' } : {}) }, pauseMs };
      if (!pageToken || pauseMs) return;
    }
  },
  mail: {
    async update(ctx, id, c) {
      const add: string[] = [], remove: string[] = [];
      if (c.read !== undefined) (c.read ? remove : add).push('UNREAD');
      if (c.starred !== undefined) (c.starred ? add : remove).push('STARRED');
      if (c.archived !== undefined) (c.archived ? remove : add).push('INBOX');
      await ctx.http.json(`${G}/messages/${encodeURIComponent(id)}/modify`, { json: { addLabelIds: add, removeLabelIds: remove } });
    },
    async send(ctx, d) {
      const message = { raw: Buffer.from(buildMime(d)).toString('base64url'), threadId: d.threadId };
      if (d.asDraft) await ctx.http.json(`${G}/drafts`, { json: { message } });
      else await ctx.http.json(`${G}/messages/send`, { json: message });
    },
    async attachment(ctx, id, partId) {
      // Les attachmentId Gmail changent à chaque lecture : on repart du partId, stable.
      const m = await ctx.http.json(`${G}/messages/${encodeURIComponent(id)}`, { query: { format: 'full' } });
      const find = (p: Part): Part | undefined => (p.partId === partId && p.body?.attachmentId ? p : p.parts?.map(find).find(Boolean));
      const part = find(m.payload);
      if (!part) throw new ProviderError(404, 'Pièce jointe introuvable');
      const a = await ctx.http.json(`${G}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(part.body!.attachmentId!)}`);
      return Buffer.from(a.data, 'base64url');
    },
  },
};

// ── Google Calendar ──
const C = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
export function parseGoogleEvent(e: any, now = new Date()): CalendarItem {
  const allDay = !e.start?.dateTime;
  const startsAt = new Date(e.start?.dateTime ?? `${e.start?.date}T00:00:00Z`);
  const me = e.attendees?.find((a: any) => a.self);
  const title = cut(e.summary || '(sans titre)', 300);
  return {
    type: 'calendar', externalId: e.id, calendarId: 'primary', iCalUid: e.iCalUID, title, description: cut(htmlToText(e.description ?? ''), 8000),
    location: cut(e.location, 500), startsAt, endsAt: new Date(e.end?.dateTime ?? `${e.end?.date}T00:00:00Z`), allDay, timezone: e.start?.timeZone,
    attendees: (e.attendees ?? []).slice(0, 200).map((a: any) => ({ email: a.email ?? '', name: a.displayName, status: a.responseStatus })),
    meetingUrl: httpUrl(e.hangoutLink ?? e.conferenceData?.entryPoints?.find((p: any) => p.entryPointType === 'video')?.uri), url: httpUrl(e.htmlLink),
    reminderMin: e.reminders?.overrides?.[0]?.minutes ?? (e.reminders?.useDefault ? 10 : undefined),
    canEdit: e.organizer?.self === true || e.guestsCanModify === true,
    event: me?.responseStatus === 'needsAction' && startsAt > now ? {
      kind: 'calendar', title: `Invitation : ${title}`, snippet: cut(e.location, 300), actor: e.organizer?.displayName ?? e.organizer?.email ?? '',
      url: httpUrl(e.htmlLink), occurredAt: new Date(e.created ?? now), dedupeKey: e.iCalUID && `ical:${e.iCalUID}`,
    } : undefined,
  };
}
const googleBody = (d: EventDraft) => ({
  summary: d.title, description: d.description, location: d.location, start: { dateTime: d.startsAt.toISOString() }, end: { dateTime: d.endsAt.toISOString() },
  attendees: d.attendees.map((email) => ({ email })),
  reminders: d.reminderMin === null ? { useDefault: false, overrides: [] } : { useDefault: false, overrides: [{ method: 'popup', minutes: d.reminderMin }] },
});
export const googleCalendar: Connector = {
  id: 'google-calendar', name: 'Google Calendar', category: 'calendar', pollMinutes: 5, hosts: ['www.googleapis.com', userinfo],
  description: 'Afficher, créer et modifier vos événements.', permissions: ['Lire, créer, modifier et supprimer les événements de votre agenda principal'],
  oauth: oauth(['https://www.googleapis.com/auth/calendar.events']), account,
  async *sync(ctx) {
    // Un jeton de synchronisation garde sa fenêtre d'origine : relève complète chaque semaine pour l'étendre.
    const [token, since] = (ctx.cursors.events ?? '').split('|');
    let syncToken = token && ctx.now.getTime() - Number(since) < 7 * DAY ? token : undefined;
    let pageToken: string | undefined;
    for (;;) {
      let r: any;
      try {
        r = await ctx.http.json(C, {
          query: syncToken ? { syncToken, pageToken, singleEvents: true, maxResults: 250 } : {
            singleEvents: true, maxResults: 250, pageToken, timeMin: new Date(ctx.now.getTime() - 30 * DAY).toISOString(), timeMax: new Date(ctx.now.getTime() + 180 * DAY).toISOString(),
          },
        });
      } catch (e) {
        if (syncToken && e instanceof ProviderError && e.status === 410) { syncToken = pageToken = undefined; continue; }
        throw e;
      }
      const started = syncToken ? since : ctx.now.getTime();
      yield {
        items: (r.items ?? []).map((e: any): Item => (e.status === 'cancelled' ? { type: 'delete', of: 'calendar', externalId: e.id } : parseGoogleEvent(e, ctx.now))),
        cursors: r.nextSyncToken ? { events: `${r.nextSyncToken}|${started}` } : undefined,
      };
      pageToken = r.nextPageToken;
      if (!pageToken) return;
    }
  },
  calendar: {
    create: async (ctx, d) => parseGoogleEvent(await ctx.http.json(C, { query: { sendUpdates: 'all' }, json: googleBody(d) }), ctx.now),
    update: async (ctx, id, d) => parseGoogleEvent(await ctx.http.json(`${C}/${encodeURIComponent(id)}`, { method: 'PATCH', query: { sendUpdates: 'all' }, json: googleBody(d) }), ctx.now),
    remove: async (ctx, id) => void (await ctx.http.raw(`${C}/${encodeURIComponent(id)}`, { method: 'DELETE', query: { sendUpdates: 'all' } })),
  },
};

// ── Google Drive (métadonnées) ──
export const googleDrive: Connector = {
  id: 'google-drive', name: 'Google Drive', category: 'files', pollMinutes: 15, hosts: ['www.googleapis.com', userinfo],
  description: 'Retrouver vos fichiers récents et les ouvrir dans Drive.', permissions: ['Lire les noms et métadonnées de vos fichiers, pas leur contenu'],
  oauth: oauth(['https://www.googleapis.com/auth/drive.metadata.readonly']), account,
  async *sync(ctx) {
    const since = ctx.cursors.files ?? new Date(ctx.now.getTime() - 90 * DAY).toISOString();
    let pageToken: string | undefined, pages = 0;
    do {
      const r = await ctx.http.json('https://www.googleapis.com/drive/v3/files', {
        query: { q: `modifiedTime > '${since}'`, orderBy: 'modifiedTime', pageSize: 100, pageToken, fields: 'nextPageToken,files(id,name,mimeType,trashed,modifiedTime,webViewLink,lastModifyingUser(displayName))' },
      });
      const items = (r.files ?? []).map((f: any): Item => (f.trashed ? { type: 'delete', of: 'document', externalId: f.id } : {
        type: 'document', externalId: f.id, kind: 'file', title: cut(f.name, 500), excerpt: '', container: 'Drive', author: f.lastModifyingUser?.displayName ?? '',
        url: httpUrl(f.webViewLink) ?? `https://drive.google.com/open?id=${f.id}`, updatedAt: new Date(f.modifiedTime),
      }));
      pageToken = ++pages < 10 ? r.nextPageToken : undefined;
      yield { items, cursors: r.files?.length ? { files: r.files.at(-1).modifiedTime } : undefined };
    } while (pageToken);
  },
};
