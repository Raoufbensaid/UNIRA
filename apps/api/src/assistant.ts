import { Controller, Delete, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { answer, extractTasks, type Llm, type Passage } from '@unira/ai';
import { aiAllowed, search, type Runtime } from '@unira/engine';
import { effectivePlan, plans } from '@unira/permissions';
import { askSchema, summarizeSchema } from '@unira/validation';
import { z } from 'zod';
import { guide } from './guide';
import { CurrentAuth, Guarded, Id, InjectRt, Limit, Org, Perm, ZBody, notFound, refuse, type Auth, type OrgCtx } from './http';

export type Source = { n: number; title: string; provider: string; url: string | null; refType: string; refId: string; date: string };
type Found = { passage: Passage; source: Omit<Source, 'n'> };
const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); };

@ApiTags('Assistant')
@Controller('ai')
@Guarded()
export class AssistantController {
  constructor(@InjectRt() private rt: Runtime) {}

  private async usage(o: OrgCtx) {
    const [used, tokens, sub] = await Promise.all([
      this.rt.db.aIUsage.count({ where: { organizationId: o.organizationId, createdAt: { gte: monthStart() } } }),
      this.rt.db.aIUsage.aggregate({ where: { organizationId: o.organizationId, createdAt: { gte: monthStart() } }, _sum: { inputTokens: true, outputTokens: true } }),
      this.rt.db.subscription.findUnique({ where: { organizationId: o.organizationId } }),
    ]);
    return { used, limit: plans[effectivePlan(sub)].aiRequests, inputTokens: tokens._sum.inputTokens ?? 0, outputTokens: tokens._sum.outputTokens ?? 0 };
  }
  private async model(o: OrgCtx): Promise<Llm> {
    if (!this.rt.llm) throw refuse('Aucun fournisseur d’IA n’est configuré sur ce serveur.', 409, 'not_configured');
    if (!o.org.aiEnabled) throw refuse('L’IA est désactivée pour cette organisation.', 403, 'org_disabled');
    if (!(await aiAllowed(this.rt, o))) throw refuse('Activez d’abord l’assistant dans vos réglages de confidentialité.', 403, 'consent');
    const u = await this.usage(o);
    if (u.used >= u.limit) throw refuse(`Quota mensuel atteint (${u.limit} demandes).`, 402, 'plan_limit');
    return this.rt.llm;
  }
  private record = (o: OrgCtx, purpose: string, model: string, r: { inputTokens: number; outputTokens: number }) =>
    this.rt.db.aIUsage.create({ data: { organizationId: o.organizationId, userId: o.userId, purpose, model, inputTokens: r.inputTokens, outputTokens: r.outputTokens } });

  /** Lit des éléments indexés de l'utilisateur, et de lui seul. */
  private async load(o: OrgCtx, refs: { refType: string; refId: string }[]): Promise<Found[]> {
    if (!refs.length) return [];
    const docs = await this.rt.db.searchDocument.findMany({ where: { organizationId: o.organizationId, userId: o.userId, OR: refs.map(({ refType, refId }) => ({ refType, refId })) } });
    const by = new Map(docs.map((d) => [`${d.refType}:${d.refId}`, d]));
    return refs.flatMap((r) => {
      const d = by.get(`${r.refType}:${r.refId}`);
      by.delete(`${r.refType}:${r.refId}`);
      return d ? [{ passage: { title: d.title, text: d.body, provider: d.provider, author: d.author, date: d.occurredAt.toISOString() }, source: { title: d.title, provider: d.provider, url: d.url, refType: d.refType, refId: d.refId, date: d.occurredAt.toISOString() } }] : [];
    });
  }
  /** Contexte permanent : agenda proche et éléments importants non lus. */
  private async around(o: OrgCtx) {
    const who = { organizationId: o.organizationId, userId: o.userId }, now = Date.now();
    const [events, important] = await Promise.all([
      this.rt.db.calendarEvent.findMany({ where: { ...who, endsAt: { gt: new Date(now - 36e5 * 12) }, startsAt: { lt: new Date(now + 864e5 * 7) } }, orderBy: { startsAt: 'asc' }, take: 10, select: { id: true } }),
      this.rt.db.unifiedEvent.findMany({ where: { ...who, read: false, archived: false, duplicate: false, refId: { not: null }, OR: [{ important: true }, { kind: 'mention' }, { starred: true }] }, orderBy: { occurredAt: 'desc' }, take: 8, select: { refType: true, refId: true } }),
    ]);
    return [...events.map((e) => ({ refType: 'calendar', refId: e.id })), ...important.map((e) => ({ refType: e.refType!, refId: e.refId! }))];
  }
  private async subject(o: OrgCtx, b: z.infer<typeof summarizeSchema>): Promise<Found[]> {
    const who = { organizationId: o.organizationId, userId: o.userId };
    if (b.type === 'day') return this.load(o, await this.around(o));
    if (!b.id) throw refuse('Identifiant manquant');
    if (b.type === 'channel') {
      const rows = await this.rt.db.message.findMany({ where: { ...who, channelId: b.id, ...(b.integrationId ? { integrationId: b.integrationId } : {}) }, orderBy: { sentAt: 'desc' }, take: 60, select: { id: true } });
      return this.load(o, rows.reverse().map((r) => ({ refType: 'message', refId: r.id })));
    }
    const id = z.uuid().safeParse(b.id).data;
    if (!id) throw notFound();
    if (b.type === 'email') {
      const mail = await this.rt.db.email.findFirst({ where: { id, ...who } });
      if (!mail) throw notFound();
      const rows = await this.rt.db.email.findMany({ where: { ...who, integrationId: mail.integrationId, threadId: mail.threadId }, orderBy: { sentAt: 'asc' }, take: 30, select: { id: true } });
      return this.load(o, rows.map((r) => ({ refType: 'email', refId: r.id })));
    }
    const event = await this.rt.db.calendarEvent.findFirst({ where: { id, ...who } });
    if (!event) throw notFound();
    const { hits } = await search(this.rt, who, { q: event.title, limit: 8, anyWord: true });
    return this.load(o, [{ refType: 'calendar', refId: id }, ...hits]);
  }

  @Get('status') @Perm('org:read')
  async status(@Org() o: OrgCtx) {
    return { configured: !!this.rt.llm, model: this.rt.llm?.model ?? null, semanticSearch: !!this.rt.embedder, orgEnabled: o.org.aiEnabled, consent: await aiAllowed(this.rt, { ...o }), usage: await this.usage(o) };
  }
  @Post('ask') @Perm('ai:use') @Limit(20, 60)
  async ask(@Org() o: OrgCtx, @CurrentAuth() a: Auth, @ZBody(askSchema) b: z.infer<typeof askSchema>) {
    const llm = await this.model(o);
    const who = { organizationId: o.organizationId, userId: o.userId };
    const conversation = b.conversationId ? await this.rt.db.aIConversation.findFirst({ where: { id: b.conversationId, ...who }, include: { messages: { orderBy: { createdAt: 'desc' }, take: 6 } } }) : null;
    if (b.conversationId && !conversation) throw notFound();
    const { hits } = await search(this.rt, who, { q: b.question, limit: 12, anyWord: true });
    const found = [...(await this.load(o, [...hits, ...(await this.around(o))])).slice(0, 24), guide()];
    // L'historique est rappelé sans ses numéros : ils désignaient d'autres sources.
    const history = (conversation?.messages ?? []).reverse().map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content.replace(/\[\d+\]/g, '') }));
    const now = new Date().toLocaleString('fr-FR', { timeZone: a.user.timezone, dateStyle: 'full', timeStyle: 'short' });
    const r = await answer(llm, { question: b.question, passages: found.map((f) => f.passage), history, now: `${now} (${a.user.timezone})` });
    await this.record(o, 'ask', llm.model, r);
    const sources: Source[] = r.cited.map((n) => ({ n, ...found[n - 1]!.source }));
    const saved = conversation ?? (await this.rt.db.aIConversation.create({ data: { ...who, title: b.question.slice(0, 120) } }));
    const q = await this.rt.db.aIMessage.create({ data: { conversationId: saved.id, role: 'user', content: b.question } });
    const m = await this.rt.db.aIMessage.create({ data: { conversationId: saved.id, role: 'assistant', content: r.text, sources, createdAt: new Date(q.createdAt.getTime() + 1) } });
    await this.rt.db.aIConversation.update({ where: { id: saved.id }, data: { updatedAt: new Date() } });
    return { conversationId: saved.id, message: m };
  }
  @Post('summarize') @Perm('ai:use') @Limit(20, 60)
  async summarize(@Org() o: OrgCtx, @CurrentAuth() a: Auth, @ZBody(summarizeSchema) b: z.infer<typeof summarizeSchema>) {
    const llm = await this.model(o), found = await this.subject(o, b);
    if (!found.length) return { text: 'Rien à résumer : aucune donnée trouvée dans vos sources.', sources: [] };
    const question = b.type === 'event' ? 'Prépare cette réunion : contexte, points à connaître, questions ouvertes.' : b.type === 'day' ? 'Résume ma journée : réunions, priorités, échéances. Cinq phrases au plus.' : 'Résume cet échange en quelques phrases : décisions, demandes, échéances.';
    const r = await answer(llm, { question, passages: found.map((f) => f.passage), now: new Date().toLocaleString('fr-FR', { timeZone: a.user.timezone }) });
    await this.record(o, `summarize:${b.type}`, llm.model, r);
    return { text: r.text, sources: r.cited.map((n) => ({ n, ...found[n - 1]!.source })) };
  }
  /** Renvoie des propositions. La création passe par POST /tasks, après confirmation. */
  @Post('tasks') @Perm('ai:use') @Limit(20, 60)
  async suggest(@Org() o: OrgCtx, @ZBody(summarizeSchema) b: z.infer<typeof summarizeSchema>) {
    const llm = await this.model(o), found = await this.subject(o, b);
    if (!found.length) return { tasks: [] };
    const r = await extractTasks(llm, found.map((f) => f.passage), new Date().toISOString());
    await this.record(o, `tasks:${b.type}`, llm.model, r);
    return { tasks: r.tasks.map((t) => ({ title: t.title, dueAt: t.dueAt, source: { n: t.source, ...found[t.source - 1]!.source } })) };
  }
  @Get('conversations') @Perm('org:read')
  conversations(@Org() o: OrgCtx) {
    return this.rt.db.aIConversation.findMany({ where: { organizationId: o.organizationId, userId: o.userId }, orderBy: { updatedAt: 'desc' }, take: 50 });
  }
  @Get('conversations/:id') @Perm('org:read')
  async conversation(@Org() o: OrgCtx, @Id() id: string) {
    const c = await this.rt.db.aIConversation.findFirst({ where: { id, organizationId: o.organizationId, userId: o.userId }, include: { messages: { orderBy: { createdAt: 'asc' } } } });
    if (!c) throw notFound();
    return c;
  }
  @Delete('conversations/:id') @Perm('org:read')
  async forget(@Org() o: OrgCtx, @Id() id: string) {
    await this.rt.db.aIConversation.deleteMany({ where: { id, organizationId: o.organizationId, userId: o.userId } });
    return { ok: true };
  }
}
