import { Prisma } from '@unira/database';
import type { Runtime } from './runtime';

export type SearchHit = { id: string; provider: string; refType: string; refId: string; title: string; excerpt: string; author: string; url: string | null; occurredAt: Date; score: number };
type Owner = { organizationId: string; userId: string };
export type SearchFilter = { q: string; limit: number; provider?: string; author?: string; from?: string; to?: string; anyWord?: boolean };

/** Toute recherche est bornée à l'organisation ET à l'utilisateur propriétaire des sources. */
const scope = (o: Owner, f: SearchFilter) => Prisma.join([
  Prisma.sql`"organizationId" = ${o.organizationId}::uuid AND "userId" = ${o.userId}::uuid`,
  ...(f.provider ? [Prisma.sql`provider = ${f.provider}`] : []),
  ...(f.author ? [Prisma.sql`author ILIKE ${`%${f.author.replace(/[\\%_]/g, '\\$&')}%`}`] : []),
  ...(f.from ? [Prisma.sql`"occurredAt" >= ${new Date(f.from)}`] : []),
  ...(f.to ? [Prisma.sql`"occurredAt" <= ${new Date(f.to)}`] : []),
], ' AND ');

export async function lexicalSearch(rt: Pick<Runtime, 'db'>, o: Owner, f: SearchFilter): Promise<SearchHit[]> {
  // Question en langage naturel : un seul mot commun suffit, le classement fait le tri.
  const query = f.anyWord ? Prisma.sql`replace(plainto_tsquery('unira', ${f.q})::text, '&', '|')::tsquery` : Prisma.sql`websearch_to_tsquery('unira', ${f.q})`;
  return rt.db.$queryRaw<SearchHit[]>`
    WITH q AS (SELECT ${query} AS query), hits AS (
      SELECT d.*, ts_rank_cd(d.tsv, q.query) * (1 + 1 / (1 + abs(extract(epoch FROM now() - d."occurredAt")) / 2592000)) AS score FROM "SearchDocument" d, q
      WHERE ${scope(o, f)} AND d.tsv @@ q.query ORDER BY score DESC, d."occurredAt" DESC LIMIT ${f.limit})
    SELECT id, provider, "refType", "refId", title, author, url, "occurredAt", score::float8 AS score,
      ts_headline('unira', left(body, 5000), q.query, 'StartSel=⟦, StopSel=⟧, MaxWords=32, MinWords=14') AS excerpt FROM hits, q ORDER BY score DESC, "occurredAt" DESC`;
}

/** Similarité calculée dans PostgreSQL sur les 3 000 éléments les plus récents. Au-delà, passer à pgvector. */
async function semanticSearch(rt: Runtime, o: Owner, f: SearchFilter): Promise<SearchHit[]> {
  const vector = (await rt.embedder?.embed([f.q]))?.[0];
  if (!rt.embedder || !vector) return [];
  return rt.db.$queryRaw<SearchHit[]>`
    SELECT * FROM (SELECT id, provider, "refType", "refId", title, author, url, "occurredAt", left(body, 240) AS excerpt,
      (SELECT sum(a * b) FROM unnest(embedding, ${vector}::real[]) AS t(a, b))::float8 AS score
      FROM (SELECT * FROM "SearchDocument" WHERE ${scope(o, f)} AND "embeddingModel" = ${rt.embedder.model} ORDER BY "occurredAt" DESC LIMIT 3000) d) s
    WHERE score > 0.25 ORDER BY score DESC LIMIT ${f.limit}`;
}

/** Le contenu ne part vers un fournisseur d'IA qu'avec l'accord de l'utilisateur et de l'organisation. */
export const aiAllowed = async (rt: Pick<Runtime, 'db'>, o: Owner) => {
  const [user, org] = await Promise.all([rt.db.user.findUnique({ where: { id: o.userId }, select: { aiConsentAt: true } }), rt.db.organization.findUnique({ where: { id: o.organizationId }, select: { aiEnabled: true } })]);
  return !!user?.aiConsentAt && !!org?.aiEnabled;
};

/** Fusion par rang réciproque des résultats textuels et sémantiques. */
export function fuse(lists: SearchHit[][], limit: number) {
  const by = new Map<string, SearchHit>();
  for (const list of lists) for (const [rank, h] of list.entries()) {
    const known = by.get(h.id);
    by.set(h.id, { ...(known ?? h), score: (known?.score ?? 0) + 1 / (60 + rank) });
  }
  return [...by.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}
export async function search(rt: Runtime, o: Owner, f: SearchFilter) {
  const semantic = !!rt.embedder && (await aiAllowed(rt, o));
  const [a, b] = await Promise.all([lexicalSearch(rt, o, f), semantic ? semanticSearch(rt, o, f).catch(() => []) : []]);
  return { semantic, hits: semantic ? fuse([a, b], f.limit) : a };
}

export async function embedPending(rt: Runtime) {
  if (!rt.embedder) return 0;
  const { model } = rt.embedder;
  const docs = await rt.db.searchDocument.findMany({
    where: { OR: [{ embeddingModel: null }, { embeddingModel: { not: model } }], integration: { user: { aiConsentAt: { not: null } }, organization: { aiEnabled: true } } },
    take: 64, orderBy: { occurredAt: 'desc' }, select: { id: true, title: true, body: true },
  });
  if (!docs.length) return 0;
  const vectors = await rt.embedder.embed(docs.map((d) => `${d.title}\n${d.body}`.slice(0, 6000)));
  for (const [n, d] of docs.entries()) {
    const v = vectors[n] ?? [];
    const norm = Math.hypot(...v) || 1;
    await rt.db.searchDocument.updateMany({ where: { id: d.id }, data: { embedding: v.map((x) => x / norm), embeddingModel: model } });
  }
  return docs.length;
}
