import { expect, test } from '@playwright/test';
import { accessible } from './helpers';

test('page d’accueil publique', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await accessible(page);
  await page.getByRole('link', { name: 'Créer un compte' }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.goto('/mail');
  await expect(page).toHaveURL(/\/login\?next=%2Fmail$/);
});
