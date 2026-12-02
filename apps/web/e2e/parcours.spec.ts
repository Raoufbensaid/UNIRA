import { expect, test } from '@playwright/test';
import { accessible, connectDemo, signUp } from './helpers';

const shots = process.env.E2E_SHOTS;
const pages = ['dashboard', 'inbox', 'mail', 'chat', 'calendar', 'workspace', 'search?q=lancement', 'assistant', 'automations', 'integrations', 'team', 'settings', 'settings/security', 'settings/privacy', 'settings/organization', 'settings/billing'];

test('parcours complet d’un compte neuf', async ({ page }) => {
  test.setTimeout(300_000);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`${page.url()} : ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${page.url()} : ${m.text()}`); });
  const a = await signUp(page);
  await expect(page.getByText('Connectez votre première source')).toBeVisible();
  await connectDemo(page);

  await test.step('boîte unifiée : ouvrir, archiver, annuler', async () => {
    const rows = page.getByRole('region', { name: 'Éléments' }).getByRole('button', { name: /Démo/ });
    const title = (await rows.first().locator('span.truncate').first().innerText()).replace(/^Non lu\.\s*/, '');
    await rows.first().click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('region', { name: 'Détail' }).getByRole('button', { name: 'Archiver' }).click();
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect(rows.filter({ hasText: title }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Créer une tâche' }).click();
    await expect(page.getByText('Tâche ajoutée')).toBeVisible();
  });
  await test.step('tâches', async () => {
    await page.goto('/workspace?tab=tasks&new=1');
    await page.getByLabel('Titre').fill('Relire le contrat');
    await page.getByRole('button', { name: 'Ajouter la tâche' }).click();
    await page.getByRole('checkbox', { name: 'Terminer : Relire le contrat' }).click();
    await expect(page.getByText('Tâche terminée')).toBeVisible();
    await page.getByRole('button', { name: 'Terminées' }).click();
    await expect(page.getByText('Relire le contrat')).toBeVisible();
  });
  await test.step('automatisation', async () => {
    await page.goto('/automations');
    await page.getByRole('button', { name: /dossier de lecture avant/ }).click();
    await page.getByRole('button', { name: 'Créer l’automatisation' }).click();
    await expect(page.getByText('Préparer mes réunions')).toBeVisible();
  });
  await test.step('palette et recherche', async () => {
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Rechercher un message, un document, une page').fill('lancement');
    await expect(page.getByRole('option').filter({ hasText: 'Démo' }).first()).toBeVisible();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/search?q=lancement');
    await expect(page.locator('mark').first()).toBeVisible();
  });
  await test.step('lire un e-mail, un canal, un événement', async () => {
    await page.getByRole('link', { name: /Point lancement/ }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: '[Démo] Point lancement' })).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/detail-evenement.png` });
    await page.goto('/calendar?view=month');
    await expect(page.getByRole('button', { name: /Point lancement/ })).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/detail-mois.png` });
    await page.goto('/mail');
    await page.getByRole('button', { name: /Compte rendu/ }).click();
    await expect(page.getByText(/lecture seule/)).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/detail-mail.png` });
    await page.goto('/chat');
    await page.getByRole('button', { name: /demo-lancement/ }).click();
    await expect(page.getByText('Vous mentionne')).toBeVisible();
    await page.getByRole('button', { name: 'Assistant contextuel' }).click();
    if (shots) await page.screenshot({ path: `${shots}/detail-chat.png` });
  });
  await test.step('invitation', async () => {
    await page.goto('/team');
    await page.getByRole('button', { name: 'Inviter' }).click();
    await page.getByLabel('Adresse e-mail').fill('invite@example.com');
    await page.getByRole('button', { name: 'Envoyer l’invitation' }).click();
    await expect(page.getByText('invite@example.com')).toBeVisible();
  });
  for (const [size, width, height] of [['large', 1440, 900], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const p of pages) await test.step(`${size} ${p}`, async () => {
      await page.goto(`/${p}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle').catch(() => {});
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'débordement horizontal').toBeLessThanOrEqual(0);
      await accessible(page);
      if (shots) await page.screenshot({ path: `${shots}/${size}-${p.replace(/\W+/g, '-')}.png` });
    });
  }
  await test.step('thème, sortie, retour', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/settings');
    await page.getByLabel('Thème').selectOption('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    for (const p of ['dashboard', 'inbox', 'calendar']) { await page.goto(`/${p}`); await page.waitForTimeout(1200); await accessible(page); if (shots) await page.screenshot({ path: `${shots}/sombre-${p}.png` }); }
    await page.getByRole('button', { name: 'Compte et organisation' }).click();
    await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
    await page.waitForURL('**/login');
    await page.goto('/mail');
    await page.waitForURL('**/login?next=*');
    await page.getByLabel('Adresse e-mail').fill(a.email);
    await page.getByLabel('Mot de passe').fill(a.password);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await page.waitForURL('**/mail');
  });
  expect(problems).toEqual([]);
});
