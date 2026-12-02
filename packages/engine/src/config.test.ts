import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

const base = { DATABASE_URL: 'postgres://x', REDIS_URL: 'redis://x', TOKEN_ENCRYPTION_KEYS: '1:x', WEB_URL: 'https://app.test', API_PUBLIC_URL: 'https://app.test', SMTP_URL: 'smtp://x' };
describe('configuration', () => {
  it('sans NODE_ENV, applique les règles de production', () => {
    expect(loadConfig(base).production).toBe(true);
    expect(() => loadConfig({ ...base, WEB_URL: 'http://app.test' })).toThrow(/https/);
  });
  it('refuse un environnement mal orthographié', () => expect(() => loadConfig({ ...base, NODE_ENV: 'prod' })).toThrow(/NODE_ENV/));
  it('refuse en production la démonstration, l’absence de SMTP et Stripe sans secret de webhook', () => {
    expect(() => loadConfig({ ...base, DEMO_CONNECTOR: '1' })).toThrow(/DEMO_CONNECTOR/);
    expect(() => loadConfig({ ...base, SMTP_URL: '' })).toThrow(/SMTP_URL/);
    expect(() => loadConfig({ ...base, STRIPE_SECRET_KEY: 'sk' })).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });
});
