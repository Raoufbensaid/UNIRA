import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const outbox = resolve(import.meta.dirname, '../../api/.data/outbox');
/** Dernier lien reçu par une adresse, lu dans le dossier de sortie des e-mails. */
export async function mailLink(to: string) {
  let link = '';
  await expect.poll(async () => {
    for (const f of (await readdir(outbox).catch(() => [])).sort().reverse()) {
      const m = JSON.parse(await readFile(join(outbox, f), 'utf8')) as { to: string; text: string };
      if (m.to === to) return (link = /https?:\S+/.exec(m.text)?.[0] ?? '');
    }
    return '';
  }, { timeout: 15_000 }).not.toBe('');
  return link;
}
export const account = () => ({ email: `e2e-${randomUUID().slice(0, 8)}@example.com`, password: randomUUID(), name: 'Camille Test' });
export async function signUp(page: Page, a = account()) {
  await page.goto('/register');
  await page.getByLabel('Nom').fill(a.name);
  await page.getByLabel('Adresse e-mail').fill(a.email);
  await page.getByLabel('Organisation').fill('Atelier Test');
  await page.getByLabel('Mot de passe').fill(a.password);
  await page.getByRole('button', { name: 'Créer le compte' }).click();
  await page.waitForURL('**/verify');
  const link = await mailLink(a.email);
  // Comme depuis une messagerie : nouvelle navigation, pas un changement de fragment.
  await page.goto('about:blank');
  await page.goto(link);
  await page.waitForURL('**/dashboard');
  return a;
}
export async function connectDemo(page: Page) {
  await page.goto('/integrations');
  await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: /Démo/i }) }).getByRole('button', { name: 'Connecter' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByText('Connectée', { exact: true }).first()).toBeVisible();
  await page.goto('/inbox');
  await expect(page.getByText(/\[Démo\]/).first()).toBeVisible({ timeout: 30_000 });
}
/** Règles WCAG 2.2 A et AA vérifiables automatiquement. */
export async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect.soft(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.failureSummary?.split(/\r?\n/)[1]?.trim() ?? ''}`).join(' | ')}`), page.url()).toEqual([]);
}
