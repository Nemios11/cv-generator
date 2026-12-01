import { test, expect } from '@playwright/test';

// The profile editor on fictional data (/demo/editor): no login, no backend.
test.beforeEach(async ({ page }) => {
  await page.goto('/demo/editor');
});

test('shows the profile in the form', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit your profile');
  await expect(page.getByLabel('Full name')).toHaveValue('Alex Example');
  await expect(page.getByRole('article', { name: 'Backend developer @ Acme Software' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('a new experience appears in the CV after saving', async ({ page }) => {
  await page.getByRole('button', { name: 'Add an experience' }).click();
  // The card title follows the role and company, so locate it by position.
  const card = page.locator('#section-experiences .entry-card').last();
  await expect(card.getByRole('heading', { name: 'New experience' })).toBeVisible();
  await card.getByLabel('Company').fill('Example Labs');
  await card.getByLabel('Role (EN)').fill('Software engineer');
  await card.getByLabel('Role (IT)').fill('Ingegnere del software');
  await card.getByLabel('Start').fill('2020-03');
  await card.getByLabel('End', { exact: true }).fill('2022-12');
  await card.getByRole('button', { name: 'Add a point' }).click();
  await card.getByLabel('Responsibilities and achievements 1 (EN)').fill('Built a sample service.');
  await card.getByLabel('Technologies').fill('Kotlin, kotlin, Ktor, ');

  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('All changes saved')).toBeVisible();

  await page.getByRole('button', { name: 'View CV' }).click();
  await page.getByRole('tab', { name: 'Example Labs' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Example Labs' });
  await expect(panel.getByRole('heading', { name: /Software engineer/ })).toBeVisible();
  await expect(panel.getByText('03/2020 — 12/2022')).toBeVisible();
  await expect(panel.getByText('Built a sample service.')).toBeVisible();
  // Duplicate tags (ignoring case) and empty ones are dropped.
  await expect(panel.locator('.tags span')).toHaveText(['Kotlin', 'Ktor']);
});

test('invalid fields block the save and are explained', async ({ page }) => {
  await page.getByLabel('Full name').fill('');
  await page.getByLabel('E-mail').fill('not-an-address');
  await page.getByRole('button', { name: 'Add a language' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('4 fields need fixing')).toBeVisible();
  await expect(page.getByLabel('Full name')).toBeFocused();
  await expect(page.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Invalid e-mail address.')).toBeVisible();
  const language = page.locator('#section-languages .entry-card').last();
  await expect(language.getByText('Fill in at least one language.')).toBeVisible();
  await expect(language.getByText('Required.')).toBeVisible();

  // Errors update while typing once a save was attempted.
  await page.getByLabel('Full name').fill('Alex Example');
  await page.getByLabel('E-mail').fill('alex@example.com');
  await language.getByLabel('Language (EN)').fill('German');
  await expect(page.getByText('One field needs fixing')).toBeVisible();
  await language.getByLabel('Level').selectOption('B1');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('All changes saved')).toBeVisible();
});

test('an ongoing job needs no end date, otherwise the end must follow the start', async ({ page }) => {
  const card = page.getByRole('article', { name: 'Backend developer @ Acme Software' });
  await expect(card.getByLabel('Current')).toBeChecked();
  await expect(card.getByLabel('End', { exact: true })).toBeDisabled();

  await card.getByLabel('Current').uncheck();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByText('Enter the end or select “Current”.')).toBeVisible();

  await card.getByLabel('End', { exact: true }).fill('2022-01');
  await expect(card.getByText('The end cannot be before the start.')).toBeVisible();
});

test('entries can be reordered and removed', async ({ page }) => {
  await page.getByRole('button', { name: 'Add a category' }).click();
  await page.getByRole('article', { name: 'New category' }).getByLabel('Category (EN)').fill('Cloud');
  const titles = page.locator('#section-skillGroups .entry-card h3');
  await expect(titles).toHaveText(['Languages', 'Cloud']);

  await page.getByRole('button', { name: 'Move up: Cloud' }).click();
  await expect(titles).toHaveText(['Cloud', 'Languages']);

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete: Languages' }).click();
  await expect(titles).toHaveText(['Cloud']);
});

test('the editor is translated', async ({ page }) => {
  await page.getByRole('button', { name: 'View CV' }).click();
  await page.getByRole('button', { name: 'Switch to Italian' }).click();
  await page.getByRole('button', { name: 'Modifica profilo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Modifica il profilo');
  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
});
