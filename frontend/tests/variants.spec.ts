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

test('a Portfolio CV previews in the dark design of the site', async ({ page }) => {
  await variantLink(page, 'Backend Java').click();
  await expect(page.getByLabel('Template')).toHaveValue('ats');
  await page.getByLabel('Template').selectOption('portfolio');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-template', 'portfolio');
  await expect(page.locator('main.page')).toHaveClass(/portfolio/);
  await page.getByRole('button', { name: 'Back to the CV' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('CV saved.')).toBeVisible();
  await expect(page.getByLabel('Template')).toHaveValue('portfolio');
});

test('suggestions by role hide the entries without related technologies', async ({ page }) => {
  await page.getByRole('button', { name: 'New CV' }).click();
  const role = page.locator('#variant-role');
  await role.getByLabel('Role').selectOption({ label: 'Frontend' });
  // The demo profile has no frontend technology: nothing preselected, both jobs would go.
  await expect(role.getByRole('checkbox', { name: 'Java', exact: true })).not.toBeChecked();
  await expect(role.getByText('2 entries would be hidden:')).toBeVisible();

  // Backend preselects Java, Spring Boot, PostgreSQL and Kafka: nothing to hide.
  await role.getByLabel('Role').selectOption({ label: 'Backend' });
  await expect(role.getByRole('checkbox', { name: 'Kafka' })).toBeChecked();
  await expect(role.getByText('No entry to hide with these technologies.')).toBeVisible();

  // Only Kafka: the Acme job (Java, Spring Boot, PostgreSQL) goes.
  for (const tech of ['Java', 'Spring Boot', 'PostgreSQL']) {
    await role.getByRole('checkbox', { name: tech, exact: true }).uncheck();
  }
  await expect(role.getByText('1 entry would be hidden:')).toBeVisible();
  await expect(role.getByRole('listitem')).toHaveText(['Backend developer @ Acme Software']);
  await role.getByRole('button', { name: 'Apply to the selection' }).click();

  // Applied to the usual selection, still editable; the default name becomes the role.
  await expect(page.getByRole('checkbox', { name: 'Backend developer @ Acme Software' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Software developer @ Example Consulting' })).toBeChecked();
  await expect(page.getByLabel('Name')).toHaveValue('Backend');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
});
