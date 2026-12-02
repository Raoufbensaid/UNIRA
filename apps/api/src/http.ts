import 'reflect-metadata';
import { BadRequestException, Body, HttpException, Inject, Param, ParseUUIDPipe, Query, SetMetadata, UseGuards, applyDecorators, createParamDecorator, type ArgumentsHost, type CanActivate, type ExceptionFilter, type ExecutionContext, type PipeTransform } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { AiError } from '@unira/ai';
import { sha256 } from '@unira/auth';
import type { Organization, Session, User } from '@unira/database';
import { report, type Runtime } from '@unira/engine';
import { AuthError, ProviderError, RateLimitError } from '@unira/integrations';
import { can, type Permission, type Role } from '@unira/permissions';
import type { Request, Response } from 'express';
import { z, type ZodType } from 'zod';

export const RT = Symbol('runtime');
export const InjectRt = () => Inject(RT);

// ── Validation zod, réutilisée pour la documentation OpenAPI ──
const pipe = (schema: ZodType): PipeTransform => ({
  transform(v: unknown) {
    const r = schema.safeParse(v ?? {});
    if (r.success) return r.data;
    throw new BadRequestException({ message: r.error.issues[0]?.message ?? 'Demande invalide', issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  },
});
const jsonSchema = (s: ZodType) => { const { $schema: _, ...rest } = z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as Record<string, any>; return rest; };
export const ZBody = (schema: ZodType): ParameterDecorator => (target, key, index) => {
  Body(pipe(schema))(target, key, index);
  ApiBody({ schema: jsonSchema(schema) })(target, key!, Object.getOwnPropertyDescriptor(target, key!)!);
};
export const ZQuery = (schema: ZodType): ParameterDecorator => (target, key, index) => {
  Query(pipe(schema))(target, key, index);
  const s = jsonSchema(schema);
  for (const [name, prop] of Object.entries<any>(s.properties ?? {})) ApiQuery({ name, required: !!s.required?.includes(name), schema: prop })(target, key!, Object.getOwnPropertyDescriptor(target, key!)!);
};
export const Id = (name = 'id') => Param(name, new ParseUUIDPipe());

// ── Session, organisation, permissions ──
export type Auth = { user: User; session: Session; viaCookie: boolean };
export type Scope = { organizationId: string; userId: string };
export type OrgCtx = Scope & { org: Organization; role: Role };
export type Req = Request & { auth?: Auth; org?: OrgCtx; rawBody?: Buffer };
export const COOKIE = 'unira_session';

export const Public = () => SetMetadata('public', true);
/** Session exigée, sans organisation ni e-mail vérifié. */
export const AccountOnly = () => SetMetadata('account', true);
export const Perm = (p: Permission) => SetMetadata('perm', p);
export const Limit = (max: number, seconds = 60) => SetMetadata('limit', { max, seconds });
export const CurrentAuth = createParamDecorator((_: unknown, c: ExecutionContext) => c.switchToHttp().getRequest<Req>().auth!);
export const Org = createParamDecorator((_: unknown, c: ExecutionContext) => c.switchToHttp().getRequest<Req>().org!);

export const readCookie = (req: Request, name: string) => {
  const found = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`));
  return found?.slice(name.length + 1);
};
/** IPv4 sans le préfixe IPv6 que Node ajoute. */
export const ipOf = (req: Request) => req.ip?.replace(/^::ffff:/, '');
export async function hit(rt: Runtime, key: string, max: number, seconds: number) {
  const k = `${rt.prefix}:limit:${key}:${Math.floor(Date.now() / 1000 / seconds)}`;
  const [[, n]] = (await rt.redis.multi().incr(k).expire(k, seconds).exec()) as [[null, number]];
  if (n > max) throw new HttpException('Trop de demandes. Réessayez dans un instant.', 429);
}
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export class AccessGuard implements CanActivate {
  constructor(@InjectRt() private rt: Runtime, @Inject(Reflector) private reflector: Reflector) {}
  async canActivate(c: ExecutionContext) {
    const req = c.switchToHttp().getRequest<Req>();
    const meta = <T>(k: string) => this.reflector.getAllAndOverride<T | undefined>(k, [c.getHandler(), c.getClass()]);
    const isPublic = meta<boolean>('public');
    const limit = meta<{ max: number; seconds: number }>('limit');
    if (limit) await hit(this.rt, `${c.getClass().name}.${c.getHandler().name}:${req.ip}`, limit.max, limit.seconds);

    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const token = bearer ?? readCookie(req, COOKIE);
    const session = token ? await this.rt.db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } }) : null;
    // CSRF : en-tête non standard (impossible depuis un formulaire tiers) et origine connue.
    if (!bearer && UNSAFE.has(req.method) && !meta<boolean>('webhook')) {
      const origin = req.headers.origin;
      if (req.headers['x-unira'] !== '1' || (origin && origin !== this.rt.config.WEB_URL)) throw new HttpException('Origine refusée', 403);
    }
    if (session && session.expiresAt > new Date()) {
      const { user, ...s } = session;
      req.auth = { user, session: s, viaCookie: !bearer };
      if (Date.now() - s.lastSeenAt.getTime() > 300_000) await this.rt.db.session.updateMany({ where: { id: s.id }, data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_MS), ip: ipOf(req) } });
    }
    if (isPublic) return true;
    if (!req.auth) throw new HttpException('Connexion requise', 401);
    await hit(this.rt, `user:${req.auth.user.id}`, 900, 60);
    if (meta<boolean>('account')) return true;
    if (!req.auth.user.emailVerifiedAt) throw new HttpException({ message: 'Vérifiez votre adresse e-mail pour continuer.', code: 'email_unverified' }, 403);

    const wanted = req.headers['x-org-id'] ?? (req.method === 'GET' ? req.query.org : undefined);
    if (wanted !== undefined && !z.uuid().safeParse(wanted).success) throw new HttpException('Organisation invalide', 400);
    const m = await this.rt.db.organizationMember.findFirst({ where: { userId: req.auth.user.id, ...(wanted ? { organizationId: wanted as string } : {}) }, include: { organization: true }, orderBy: { createdAt: 'asc' } });
    if (!m) throw new HttpException({ message: 'Aucune organisation accessible', code: 'no_org' }, 403);
    const perm = meta<Permission>('perm');
    if (perm && !can(m.role, perm)) throw new HttpException('Votre rôle ne permet pas cette action.', 403);
    req.org = { organizationId: m.organizationId, userId: m.userId, org: m.organization, role: m.role };
    return true;
  }
}
export const SESSION_MS = 30 * 864e5;
export const Guarded = () => applyDecorators(UseGuards(AccessGuard));

// ── Erreurs : aucun détail interne ne sort ──
export class ErrorFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return;
    if (e instanceof HttpException) {
      const r = e.getResponse();
      const o = typeof r === 'string' ? { message: r } : (r as Record<string, unknown>);
      return res.status(e.getStatus()).json({ ...o, statusCode: e.getStatus() });
    }
    const status = (e as { status?: number })?.status;
    if (e instanceof AuthError) return res.status(409).json({ statusCode: 409, code: 'reauth', message: 'Reconnectez cette source : le fournisseur a refusé l’accès.' });
    if (e instanceof RateLimitError) return res.status(503).json({ statusCode: 503, message: 'Le fournisseur limite les requêtes. Réessayez plus tard.' });
    if (e instanceof ProviderError) { report(e, { area: 'provider' }); return res.status(502).json({ statusCode: 502, message: `Le fournisseur a refusé l’action (${e.status || 'réseau'}).` }); }
    if (e instanceof AiError) return res.status(502).json({ statusCode: 502, message: e.message });
    if ((e as { code?: string })?.code === 'P2025') return res.status(404).json({ statusCode: 404, message: 'Introuvable' });
    // Erreurs du lecteur de corps HTTP (JSON invalide, trop volumineux).
    if (status && status >= 400 && status < 500) return res.status(status).json({ statusCode: status, message: 'Demande illisible' });
    report(e, { area: 'api' });
    return res.status(500).json({ statusCode: 500, message: 'Erreur interne' });
  }
}
export const notFound = (what = 'Introuvable') => new HttpException(what, 404);
export const refuse = (message: string, status = 400, code?: string) => new HttpException(code ? { message, code } : message, status);
/** Pagination par curseur : on lit une ligne de plus pour savoir s'il en reste. */
export const paged = <T extends { id: string }>(rows: T[], limit: number) => ({ items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null });
export const cursorOf = (q: { cursor?: string; limit: number }) => ({ take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) });
