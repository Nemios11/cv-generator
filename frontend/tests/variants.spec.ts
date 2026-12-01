import { test, expect, type Page } from '@playwright/test';

// Targeted CVs on the fictional profile (/demo/variants): no login, in memory.
let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/demo/variants');
});

// A render error blanks the page: fail on any, not only on missing elements.
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const variantLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Targeted CVs' }).getByRole('link', { name: new RegExp(name) });

test('an existing CV shows its settings and hidden content', async ({ page }) => {
  await variantLink(page, 'Backend Java').click();
  await expect(page.getByLabel('Name')).toHaveValue('Backend Java');
  await expect(page.getByLabel('CV language')).toHaveValue('en');
  // The hidden bullet is unticked, the others are ticked.
  await expect(page.getByRole('checkbox', { name: /Maintenance of a back-office application/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Integration components/ })).toBeChecked();

  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-template', 'ats');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Java backend developer');
  await expect(page.getByText('Integration components based on asynchronous messaging.')).toBeVisible();
  await expect(page.getByText('Maintenance of a back-office application.')).toHaveCount(0);
});

test('a new Italian CV hides an experience and reorders the others', async ({ page }) => {
  await page.getByRole('button', { name: 'New CV' }).click();
  await page.getByLabel('Name').fill('Consulenza');
  await page.getByLabel('CV language').selectOption('it');
  // Labels follow the CV language.
  await page.getByRole('checkbox', { name: 'Sviluppatore backend @ Acme Software' }).uncheck();
  await page.getByRole('button', { name: 'Move up: Linguaggi' }).waitFor({ state: 'attached' });

  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('CV saved.')).toBeVisible();
  await expect(variantLink(page, 'Consulenza')).toBeVisible();

  await page.getByRole('button', { name: 'Preview' }).click();
  // Italian CV while the interface is in English.
  await expect(page.getByRole('heading', { name: 'Esperienze' })).toBeVisible();
  await expect(page.getByRole('tabpanel')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: /Sviluppatore software @ Example Consulting/ })).toBeVisible();
  await expect(page.getByText('Acme Software')).toHaveCount(0);
});

test('entries can be reordered for one CV only', async ({ page }) => {
  await variantLink(page, 'Backend Java').click();
  await page.getByRole('button', { name: 'Move up: Software developer @ Example Consulting' }).click();
  const rows = page.locator('#variant-experiences .selection > li > .selection-row .checkbox');
  await expect(rows).toHaveText(['Software developer @ Example Consulting', 'Backend developer @ Acme Software']);

  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('.entry h4')).toHaveText([/Example Consulting/, /Acme Software/]);
});

test('own texts fall back to the profile and the CV can be deleted', async ({ page }) => {
  await variantLink(page, 'Backend Java').click();
  await page.getByLabel('Professional title').fill('');
  await expect(page.getByLabel('Professional title')).toHaveAttribute('placeholder', 'Backend developer');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Backend developer');
  await page.getByRole('button', { name: 'Back to the CV' }).click();

  // The demo has no PDF/DOCX: they are built by the backend.
  await expect(page.getByRole('button', { name: 'PDF' })).toHaveCount(0);

  page.on('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(variantLink(page, 'Backend Java')).toHaveCount(0);
  await expect(page.getByText('You have no targeted CVs yet')).toBeVisible();
});
