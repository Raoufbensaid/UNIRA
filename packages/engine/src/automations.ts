import type { Automation, Integration, UnifiedEvent } from '@unira/database';
import { automationSchema, renderTemplate, type AutomationInput } from '@unira/validation';
import { notify } from './notify';
import { publish, type AutomationSubject, type Runtime } from './runtime';
import { lexicalSearch } from './search';
import { updateEvents } from './sync';

export function matches(conditions: AutomationInput['conditions'], s: AutomationSubject) {
  return conditions.every((c) => {
    const value = String(s[c.field] ?? '').toLowerCase();
    const want = c.value.toLowerCase();
    return c.op === 'equals' ? value === want : c.op === 'contains' ? value.includes(want) : !value.includes(want);
  });
}
const parse = (a: Automation) => automationSchema.safeParse({ name: a.name, enabled: a.enabled, trigger: a.trigger, conditions: a.conditions, actions: a.actions }).data;
const enqueue = (rt: Runtime, automationId: string, triggerKey: string, subject: AutomationSubject) =>
  // BullMQ refuse « : » dans un identifiant choisi.
  rt.actions.add('automation', { type: 'automation', automationId, triggerKey, subject }, { jobId: `auto-${automationId}-${triggerKey.replace(/:/g, '_')}` });

export async function triggerEvents(rt: Runtime, i: Integration, events: UnifiedEvent[]) {
  if (!events.length) return;
  const list = await rt.db.automation.findMany({ where: { organizationId: i.organizationId, userId: i.userId, enabled: true } });
  for (const a of list) {
    const def = parse(a);
    if (def?.trigger.type !== 'event') continue;
    const kind = def.trigger.kind;
    for (const e of events) {
      if (e.occurredAt < a.createdAt || (kind !== 'any' && kind !== e.kind)) continue;
      const subject = { title: e.title, snippet: e.snippet, actor: e.actor, provider: e.provider, important: e.important, url: e.url ?? undefined, eventId: e.id };
      if (matches(def.conditions, subject)) await enqueue(rt, a.id, `event:${e.id}`, subject);
    }
  }
}

/** Heure, date et jour ISO dans le fuseau donné. */
export function localTime(now: Date, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { time: `${p.hour}:${p.minute}`, date: `${p.year}-${p.month}-${p.day}`, day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday!) + 1 };
}
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Appelé chaque minute : planifications et déclencheurs « avant une réunion ». */
export async function triggerTimed(rt: Runtime, now = new Date()) {
  const list = await rt.db.automation.findMany({ where: { enabled: true, OR: [{ trigger: { path: ['type'], equals: 'schedule' } }, { trigger: { path: ['type'], equals: 'before_meeting' } }] }, include: { user: { select: { timezone: true } } } });
  for (const a of list) {
    const def = parse(a);
    if (def?.trigger.type === 'schedule') {
      const t = localTime(now, a.user.timezone);
      const late = minutes(t.time) - minutes(def.trigger.time);
      // Quinze minutes de rattrapage si le worker a redémarré.
      if (def.trigger.days.includes(t.day) && late >= 0 && late < 15) await enqueue(rt, a.id, `schedule:${t.date}`, { title: a.name });
    } else if (def?.trigger.type === 'before_meeting') {
      const soon = await rt.db.calendarEvent.findMany({ where: { organizationId: a.organizationId, userId: a.userId, allDay: false, startsAt: { gt: now, lte: new Date(now.getTime() + def.trigger.minutes * 60_000) } }, include: { integration: { select: { provider: true } } } });
      for (const m of soon) {
        const subject = { title: m.title, snippet: m.description, provider: m.integration.provider, url: m.url ?? undefined, calendarId: m.id };
        if (matches(def.conditions, subject)) await enqueue(rt, a.id, `meeting:${m.id}:${m.startsAt.getTime()}`, subject);
      }
    }
  }
}

/** Dossier de réunion : éléments réellement présents dans les sources, sans génération de texte. */
export async function meetingBrief(rt: Pick<Runtime, 'db'>, o: { organizationId: string; userId: string }, title: string, excludeRef?: string) {
  return (await lexicalSearch(rt, o, { q: title, limit: 6, anyWord: true })).filter((f) => f.refId !== excludeRef).slice(0, 5);
}

export async function runAutomation(rt: Runtime, automationId: string, triggerKey: string, s: AutomationSubject) {
  const a = await rt.db.automation.findUnique({ where: { id: automationId } });
  const def = a?.enabled ? parse(a) : undefined;
  if (!a || !def) return;
  const o = { organizationId: a.organizationId, userId: a.userId };
  // Un membre retiré de l'organisation ne déclenche plus rien.
  if (!(await rt.db.organizationMember.findUnique({ where: { organizationId_userId: o } }))) return;
  const key = { automationId_triggerKey: { automationId, triggerKey } };
  if ((await rt.db.automationExecution.findUnique({ where: key }))?.status === 'done') return;
  const run = await rt.db.automationExecution.upsert({ where: key, create: { automationId, triggerKey, status: 'running', subject: s.title.slice(0, 300), attempts: 1 }, update: { status: 'running', attempts: { increment: 1 }, error: null } });
  const log: { at: string; action: string; result: string }[] = [];
  const vars = { title: s.title, actor: s.actor ?? '', provider: s.provider ?? '' };
  try {
    for (const [n, x] of def.actions.entries()) {
      let result = 'Fait';
      // Une reprise après échec ne recrée ni tâche ni notification.
      const dedupeKey = `auto:${run.id}:${n}`;
      if (x.type === 'create_task') {
        const title = renderTemplate(x.title, vars).trim() || s.title.slice(0, 300);
        await rt.db.task.createMany({ data: [{ organizationId: a.organizationId, creatorId: a.userId, assigneeId: a.userId, title, priority: x.priority, sourceUrl: s.url ?? null, sourceLabel: s.title.slice(0, 200), dedupeKey }], skipDuplicates: true });
        await publish(rt, { userId: a.userId, orgId: a.organizationId, type: 'tasks' });
        result = `Tâche créée : ${title}`;
      } else if (x.type === 'notify') {
        await notify(rt, { ...o, title: renderTemplate(x.title, vars) || a.name, link: s.eventId ? `/inbox?event=${s.eventId}` : '/automations', dedupeKey });
      } else if (x.type === 'prepare_brief') {
        const found = await meetingBrief(rt, o, s.title, s.calendarId);
        await notify(rt, { ...o, title: `À relire avant : ${s.title}`, body: found.map((f) => `${f.title} (${f.provider})`).join('\n') || 'Aucun élément lié dans vos sources.', link: s.calendarId ? `/calendar?event=${s.calendarId}` : '/search', dedupeKey });
        result = `${found.length} élément(s) lié(s)`;
      } else {
        const e = s.eventId ? await rt.db.unifiedEvent.findFirst({ where: { id: s.eventId, ...o } }) : null;
        if (e) await updateEvents(rt, [e], x.type === 'archive' ? { archived: true } : { important: true });
        else result = 'Élément introuvable';
      }
      log.push({ at: new Date().toISOString(), action: x.type, result });
    }
    await rt.db.automationExecution.update({ where: { id: run.id }, data: { status: 'done', log, finishedAt: new Date() } });
  } catch (e) {
    await rt.db.automationExecution.updateMany({ where: { id: run.id }, data: { status: 'failed', log, error: (e as Error).message.slice(0, 500), finishedAt: new Date() } });
    throw e;
  }
}
