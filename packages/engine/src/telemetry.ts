import { SpanStatusCode, trace } from '@opentelemetry/api';
import * as Sentry from '@sentry/node';
import type { Config } from './config';

/** Journal JSON. Ne jamais y passer de contenu de message, de jeton ni d'adresse e-mail. */
export function log(level: 'info' | 'warn' | 'error', msg: string, fields: Record<string, unknown> = {}) {
  if (process.env.VITEST) return;
  console[level](JSON.stringify({ at: new Date().toISOString(), level, msg, ...fields }));
}
export function report(e: unknown, fields: Record<string, unknown> = {}) {
  const err = e instanceof Error ? e : new Error(String(e));
  log('error', err.message.slice(0, 500), { ...fields, name: err.name, stack: err.stack?.split('\n').slice(1, 6).map((l) => l.trim()) });
  Sentry.captureException(err, { tags: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, String(v)])) });
}
export async function startTelemetry(config: Config, service: string) {
  if (config.SENTRY_DSN) Sentry.init({ dsn: config.SENTRY_DSN, environment: config.NODE_ENV });
  if (config.OTEL_EXPORTER_OTLP_ENDPOINT) {
    const { NodeSDK } = await import('@opentelemetry/sdk-node');
    new NodeSDK({ serviceName: `unira-${service}` }).start();
  }
}
/** Sans exportateur configuré, l'API OpenTelemetry ne fait rien. */
export const span = <T>(name: string, attributes: Record<string, string | number>, fn: () => Promise<T>) =>
  trace.getTracer('unira').startActiveSpan(name, { attributes }, async (s) => {
    try { return await fn(); } catch (e) { s.setStatus({ code: SpanStatusCode.ERROR }); throw e; } finally { s.end(); }
  });
