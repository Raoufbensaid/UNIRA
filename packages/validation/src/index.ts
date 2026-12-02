import { z } from 'zod';

const email = z.email().max(254).transform((v) => v.trim().toLowerCase());
const password = z.string().min(10, '10 caractères minimum').max(200);
const line = (max = 200) => z.string().trim().min(1).max(max);
const id = z.uuid();
const iso = z.iso.datetime({ offset: true });
const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
export const timezone = z.string().refine((tz) => {
  try { new Intl.DateTimeFormat('fr', { timeZone: tz }); return true; } catch { return false; }
}, 'Fuseau horaire inconnu');

// ── Authentification ──
export const registerSchema = z.object({ name: line(100), email, password, organizationName: line(100).optional(), invitation: z.string().max(100).optional() });
export const loginSchema = z.object({ email, password: z.string().min(1).max(200), client: z.enum(['web', 'mobile']).default('web') });
export const emailSchema = z.object({ email });
export const tokenSchema = z.object({ token: z.string().min(20).max(100) });
export const resetSchema = tokenSchema.extend({ password });
export const changePasswordSchema = z.object({ current: z.string().min(1).max(200), password });
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(200) });

// ── Profil et préférences ──
export const widgetIds = ['summary', 'priorities', 'events', 'inbox', 'emails', 'messages', 'sources'] as const;
export type WidgetId = (typeof widgetIds)[number];
export const preferencesSchema = z.object({
  widgets: z.array(z.object({ id: z.enum(widgetIds), visible: z.boolean() })).max(widgetIds.length)
    .refine((w) => new Set(w.map((x) => x.id)).size === w.length, 'Widgets en double').default(widgetIds.map((id) => ({ id, visible: true }))),
  range: z.enum(['day', 'week']).default('day'),
  notifyMentions: z.boolean().default(true),
  notifyImportant: z.boolean().default(true),
  notifyPush: z.boolean().default(true),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const profileSchema = z.object({
  name: line(100), timezone, theme: z.enum(['system', 'light', 'dark']), preferences: preferencesSchema, aiConsent: z.boolean(),
}).partial();

// ── Organisations ──
export const roleSchema = z.enum(['OWNER', 'ADMIN', 'MEMBER', 'GUEST']);
export const orgCreateSchema = z.object({ name: line(100) });
export const orgUpdateSchema = z.object({ name: line(100), retentionDays: z.int().min(7).max(3650), aiEnabled: z.boolean() }).partial();
export const inviteSchema = z.object({ email, role: roleSchema.exclude(['OWNER']).default('MEMBER') });
export const memberRoleSchema = z.object({ role: roleSchema });

// ── Boîte unifiée ──
export const eventKinds = ['email', 'message', 'mention', 'calendar', 'document', 'pull_request', 'issue', 'comment'] as const;
const page = { cursor: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(40) };
export const inboxQuery = z.object({
  ...page, view: z.enum(['all', 'unread', 'important', 'starred', 'archived']).default('all'),
  provider: z.string().max(40).optional(), kind: z.enum(eventKinds).optional(), q: z.string().trim().max(200).optional(),
});
export const inboxUpdateSchema = z.object({
  ids: z.array(id).min(1).max(200),
  set: z.object({ read: z.boolean(), important: z.boolean(), starred: z.boolean(), archived: z.boolean() }).partial().refine((s) => Object.keys(s).length > 0),
});

// ── E-mail ──
export const mailQuery = z.object({ ...page, folder: z.enum(['inbox', 'starred', 'drafts', 'archived', 'all']).default('inbox'), integrationId: id.optional(), q: z.string().trim().max(200).optional(), unread: bool.optional() });
export const mailUpdateSchema = z.object({ read: z.boolean(), starred: z.boolean(), archived: z.boolean() }).partial().refine((s) => Object.keys(s).length === 1, 'Une seule modification à la fois');
export const mailComposeSchema = z.object({
  integrationId: id, to: z.array(email).max(50), cc: z.array(email).max(50).default([]),
  subject: z.string().max(500).regex(/^[^\r\n]*$/, 'Sujet sur une seule ligne').default(''), body: z.string().max(200_000),
  replyToId: id.optional(), asDraft: z.boolean().default(false),
}).refine((m) => m.asDraft || m.to.length > 0, { message: 'Au moins un destinataire', path: ['to'] });

// ── Messagerie ──
export const messageQuery = z.object({ ...page, integrationId: id, channelId: z.string().min(1).max(200), threadId: z.string().max(200).optional() });
export const messageSendSchema = z.object({ integrationId: id, channelId: z.string().min(1).max(200), threadId: z.string().max(200).optional(), text: line(10_000) });

// ── Calendrier ──
export const calendarQuery = z.object({ from: iso, to: iso }).refine((q) => {
  const d = Date.parse(q.to) - Date.parse(q.from);
  return d > 0 && d <= 100 * 864e5;
}, 'Période invalide (100 jours maximum)');
export const calendarWriteSchema = z.object({
  integrationId: id, title: line(300), description: z.string().max(8000).default(''), location: z.string().max(500).default(''),
  startsAt: iso, endsAt: iso, attendees: z.array(email).max(100).default([]), reminderMin: z.int().min(0).max(40320).nullable().default(10),
}).refine((e) => Date.parse(e.endsAt) > Date.parse(e.startsAt), { message: 'La fin doit suivre le début', path: ['endsAt'] });

// ── Documents, recherche ──
export const documentQuery = z.object({ ...page, provider: z.string().max(40).optional(), q: z.string().trim().max(200).optional() });
export const searchQuery = z.object({
  q: line(300), provider: z.string().max(40).optional(), author: z.string().trim().max(100).optional(),
  from: iso.optional(), to: iso.optional(), limit: z.coerce.number().int().min(1).max(100).default(40),
});

// ── Tâches ──
export const taskCreateSchema = z.object({
  title: line(300), notes: z.string().max(8000).default(''), priority: z.int().min(1).max(3).default(2),
  dueAt: iso.nullable().default(null), assigneeId: id.nullable().optional(), sourceUrl: z.url({ protocol: /^https?$/ }).max(2000).nullable().default(null), sourceLabel: z.string().max(200).nullable().default(null),
});
export const taskUpdateSchema = z.object({ title: line(300), notes: z.string().max(8000), priority: z.int().min(1).max(3), dueAt: iso.nullable(), assigneeId: id.nullable(), done: z.boolean() }).partial();
export const taskQuery = z.object({ scope: z.enum(['mine', 'all']).default('mine'), done: bool.optional() });

// ── Automatisations ──
export const conditionFields = ['title', 'snippet', 'actor', 'provider', 'important'] as const;
export const automationSchema = z.object({
  name: line(120), enabled: z.boolean().default(true),
  trigger: z.discriminatedUnion('type', [
    z.object({ type: z.literal('event'), kind: z.enum([...eventKinds, 'any']) }),
    z.object({ type: z.literal('before_meeting'), minutes: z.int().min(5).max(1440) }),
    z.object({ type: z.literal('schedule'), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), days: z.array(z.int().min(1).max(7)).min(1).max(7) }),
  ]),
  conditions: z.array(z.object({ field: z.enum(conditionFields), op: z.enum(['contains', 'not_contains', 'equals']), value: line(200) })).max(10).default([]),
  actions: z.array(z.discriminatedUnion('type', [
    z.object({ type: z.literal('create_task'), title: line(300), priority: z.int().min(1).max(3).default(2) }),
    z.object({ type: z.literal('notify'), title: line(200) }),
    z.object({ type: z.literal('mark_important') }),
    z.object({ type: z.literal('archive') }),
    z.object({ type: z.literal('prepare_brief') }),
  ])).min(1).max(5),
}).refine((a) => a.trigger.type === 'event' || a.actions.every((x) => !['mark_important', 'archive'].includes(x.type)), { message: 'Cette action demande un déclencheur « événement »', path: ['actions'] });
export type AutomationInput = z.infer<typeof automationSchema>;
/** Modèles : {{title}}, {{actor}}, {{provider}}. Simple substitution, aucune évaluation. */
export const renderTemplate = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => (Object.hasOwn(vars, k) ? vars[k]! : '')).slice(0, 300);

// ── IA, facturation, mobile ──
export const askSchema = z.object({ question: line(4000), conversationId: id.optional() });
export const summarizeSchema = z.object({ type: z.enum(['email', 'channel', 'event', 'day']), id: z.string().max(300).optional(), integrationId: id.optional() });
export const checkoutSchema = z.object({ plan: z.enum(['pro', 'team', 'business']) });
export const pushSchema = z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[.+\]$/).max(200), platform: z.enum(['ios', 'android']) });
