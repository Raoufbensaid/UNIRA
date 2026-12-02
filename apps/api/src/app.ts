import 'reflect-metadata';
import { Controller, Get, Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiExcludeController, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { sha256 } from '@unira/auth';
import { channel, span, type Live, type Runtime } from '@unira/engine';
import helmet from 'helmet';
import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { AccountsController } from './accounts';
import { AssistantController } from './assistant';
import { AutomationsController } from './automations';
import { BillingController } from './billing';
import { CalendarController, ChatController, DashboardController, InboxController, LibraryController, MailController, WorkController } from './content';
import { ErrorFilter, InjectRt, RT } from './http';
import { IntegrationsController, WebhooksController } from './integrations';
import { OrganizationsController } from './organizations';

@ApiExcludeController()
@Controller('health')
class HealthController {
  constructor(@InjectRt() private rt: Runtime) {}
  @Get() async get() { await this.rt.db.$queryRaw`SELECT 1 AS ok`; await this.rt.redis.ping(); return { ok: true }; }
}
@Module({})
class AppModule {
  static with(rt: Runtime) {
    return {
      module: AppModule, providers: [{ provide: RT, useValue: rt }],
      controllers: [HealthController, AccountsController, OrganizationsController, IntegrationsController, WebhooksController, DashboardController, InboxController, MailController, ChatController, CalendarController, LibraryController, WorkController, AssistantController, AutomationsController, BillingController],
    };
  }
}

/** Un ticket à usage unique ouvre la connexion ; chaque client ne reçoit que ses propres signaux. */
function realtime(server: Server, rt: Runtime) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const clients = new Map<string, Set<WebSocket>>();
  const sub = rt.redis.duplicate();
  void sub.subscribe(channel(rt));
  sub.on('message', (_, raw) => { const m = JSON.parse(raw) as Live; for (const ws of clients.get(m.userId) ?? []) if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: m.type, orgId: m.orgId, data: m.data })); });
  wss.on('connection', async (ws, req) => {
    ws.on('error', () => ws.terminate());
    const ticket = new URL(req.url ?? '/', 'http://x').searchParams.get('ticket') ?? '';
    const raw = await rt.redis.getdel(`${rt.prefix}:ws:${sha256(ticket)}`).catch(() => null);
    if (!raw) return ws.close(4401, 'ticket');
    const { userId, sessionId } = JSON.parse(raw) as { userId: string; sessionId: string };
    const set = clients.get(userId) ?? new Set();
    clients.set(userId, set.add(ws));
    // Une session révoquée perd aussi le temps réel.
    const beat = setInterval(async () => { if (await rt.db.session.findUnique({ where: { id: sessionId }, select: { id: true } }).catch(() => true)) ws.ping(); else ws.close(4401, 'session'); }, 30_000);
    ws.on('close', () => { clearInterval(beat); set.delete(ws); if (!set.size) clients.delete(userId); });
    ws.send(JSON.stringify({ type: 'ready' }));
  });
  return async () => { for (const ws of wss.clients) ws.terminate(); wss.close(); sub.disconnect(); };
}

export const openapi = (app: INestApplication) => SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('API UNIRA').setVersion('0.1').addBearerAuth().build());
export async function createApp(rt: Runtime) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(rt), new ExpressAdapter(), { rawBody: true, logger: ['error', 'warn'] });
  app.set('trust proxy', rt.config.TRUST_PROXY);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }));
  app.use((req: { method: string; path: string }, res: { setHeader(k: string, v: string): void; on(e: string, f: () => void): void }, next: () => void) => {
    res.setHeader('cache-control', 'no-store');
    void span(`HTTP ${req.method}`, { 'url.path': req.path.replace(/[0-9a-f-]{36}/g, ':id') }, () => new Promise<void>((done) => { res.on('close', done); next(); }));
  });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ErrorFilter());
  // La documentation interactive n'est pas exposée en production.
  if (!rt.config.production) SwaggerModule.setup('api/docs', app, () => openapi(app), { jsonDocumentUrl: 'api/openapi.json' });
  const stop = realtime(app.getHttpServer() as Server, rt);
  return { app, close: async () => { await stop(); await app.close(); } };
}
