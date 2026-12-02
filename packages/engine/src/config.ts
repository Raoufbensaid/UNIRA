import { z } from 'zod';

const blank = z.string().optional().transform((v) => v || undefined);
const schema = z.object({
  // Absent ou mal orthographié, l'environnement n'ouvre jamais le mode développement.
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  DATABASE_URL: z.string().min(1), REDIS_URL: z.string().min(1), TOKEN_ENCRYPTION_KEYS: z.string().min(1),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000), TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  WEB_URL: z.url().transform((u) => u.replace(/\/$/, '')), API_PUBLIC_URL: z.url().transform((u) => u.replace(/\/$/, '')), WS_URL: blank,
  SMTP_URL: blank, MAIL_FROM: z.string().default('UNIRA <no-reply@unira.local>'), OUTBOX_DIR: z.string().optional().transform((v) => v || '.data/outbox'),
  SLACK_SIGNING_SECRET: blank,
  STRIPE_SECRET_KEY: blank, STRIPE_WEBHOOK_SECRET: blank, STRIPE_PRICE_PRO: blank, STRIPE_PRICE_TEAM: blank, STRIPE_PRICE_BUSINESS: blank,
  SENTRY_DSN: blank, OTEL_EXPORTER_OTLP_ENDPOINT: blank,
});
export type Config = z.infer<typeof schema> & { production: boolean };

/** Échoue au démarrage plutôt que de tourner avec une configuration dangereuse. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const r = schema.safeParse(env);
  if (!r.success) throw new Error(`Configuration invalide : ${r.error.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ')}`);
  const production = r.data.NODE_ENV === 'production';
  if (production) {
    const wrong = [
      !r.data.WEB_URL.startsWith('https://') && 'WEB_URL doit être en https', !r.data.API_PUBLIC_URL.startsWith('https://') && 'API_PUBLIC_URL doit être en https',
      !r.data.SMTP_URL && 'SMTP_URL est obligatoire', env.DEMO_CONNECTOR === '1' && 'DEMO_CONNECTOR doit être désactivé',
      r.data.STRIPE_SECRET_KEY && !r.data.STRIPE_WEBHOOK_SECRET && 'STRIPE_WEBHOOK_SECRET manque',
    ].filter(Boolean);
    if (wrong.length) throw new Error(`Configuration de production refusée : ${wrong.join(', ')}`);
  }
  return { ...r.data, production };
}
