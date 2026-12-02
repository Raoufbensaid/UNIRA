import { expect, test } from 'vitest';
import { automationSchema, mailComposeSchema, preferencesSchema, renderTemplate, taskCreateSchema, timezone } from '../src/index';
const integrationId = '019376a0-0000-7000-8000-000000000000';
test('injection d’en-tête e-mail refusée', () => {
  expect(mailComposeSchema.safeParse({ integrationId, to: ['a@b.co'], subject: 'x\r\nBcc: z@z.z', body: '' }).success).toBe(false);
  expect(mailComposeSchema.safeParse({ integrationId, to: [], body: '' }).success).toBe(false);
  expect(mailComposeSchema.safeParse({ integrationId, to: [], body: '', asDraft: true }).success).toBe(true);
});
test('URL javascript: refusée', () => expect(taskCreateSchema.safeParse({ title: 'a', sourceUrl: 'javascript:alert(1)' }).success).toBe(false));
test('action d’événement sans événement refusée', () =>
  expect(automationSchema.safeParse({ name: 'a', trigger: { type: 'before_meeting', minutes: 10 }, actions: [{ type: 'archive' }] }).success).toBe(false));
test('modèle sans accès au prototype', () => expect(renderTemplate('{{title}} {{constructor}}', { title: 'ok' })).toBe('ok '));
test('préférences par défaut et fuseau', () => {
  expect(preferencesSchema.parse({}).widgets).toHaveLength(7);
  expect(timezone.safeParse('Mars/Base').success).toBe(false);
});
