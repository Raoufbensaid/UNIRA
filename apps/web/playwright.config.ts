import { defineConfig } from '@playwright/test';

// L'API, le worker et le web doivent tourner, avec DEMO_CONNECTOR=1 et sans SMTP (voir CONTRIBUTING.md).
export default defineConfig({
  testDir: 'e2e', timeout: 90_000, workers: 1, reporter: 'list', retries: process.env.CI ? 1 : 0,
  use: { actionTimeout: 15_000, navigationTimeout: 20_000, baseURL: process.env.E2E_URL ?? 'http://localhost:3000', channel: process.env.E2E_CHANNEL, locale: 'fr-FR', timezoneId: 'Europe/Paris', trace: 'retain-on-failure' },
});
