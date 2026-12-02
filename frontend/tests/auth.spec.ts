import { test, expect } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

/**
 * End-to-end login against the real stack: Keycloak (compose.yaml), the backend
 * on :8080 and this frontend. Runs only when E2E_AUTH=1 (CI "stack" job).
 * With E2E_BASE_URL it runs against a deployed environment instead
 * (deploy/README.md), where Keycloak is behind the same origin as the app.
 * Uses the fictional development user of the local realm.
 */
test.skip(!process.env.E2E_AUTH, 'requires the full stack (set E2E_AUTH=1)');

const USER = { username: 'demo', password: 'demo-local-only-password' };

test('sign in with PKCE, create, edit, read and delete the own profile', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();

  // Keycloak login page: :8180 in local development, same origin when deployed.
  await expect(page).toHaveURL(/localhost:(8180|\d+)\/realms\/cv-generator\/protocol\/openid-connect\/auth/);
  await page.locator('#username').fill(USER.username);
  await page.locator('#password').fill(USER.password);
  await page.locator('#kc-login').click();

  // Back in the app, authenticated: identity comes from /api/me.
  await expect(page.getByText('Hi, Demo User')).toBeVisible();
  await expect(page).not.toHaveURL(/code=/);

  // Start from a clean state if a previous run left a profile behind.
  const deleteButton = page.getByRole('button', { name: 'Delete profile' });
  if (await deleteButton.isEnabled()) {
    page.once('dialog', (d) => void d.accept());
    await deleteButton.click();
    await expect(page.getByText('Profile deleted.')).toBeVisible();
  }

  await expect(page.getByRole('heading', { name: "You don't have a profile yet" })).toBeVisible();
  await page.getByLabel('Full name').fill('Demo Example');
  await page.getByRole('button', { name: 'Create profile' }).click();

  // A new profile opens in the editor: complete it and save through the API.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit your profile');
  await page.getByLabel('Professional title (EN)').fill('Test engineer');
  await page.getByRole('button', { name: 'Add an experience' }).click();
  const job = page.locator('#section-experiences .entry-card').last();
  await job.getByLabel('Company').fill('Example Labs');
  await job.getByLabel('Role (EN)').fill('QA engineer');
  await job.getByLabel('Start').fill('2021-04');
  await job.getByLabel('Current').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('All changes saved')).toBeVisible();

  await page.getByRole('button', { name: 'View CV' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo Example');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Test engineer');

  // The profile is persisted: still there after a reload.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo Example');
  await expect(page.getByRole('tab', { name: 'Example Labs' })).toBeVisible();

  // Edits keep the version check (ETag): a second save goes through too.
  await page.getByRole('button', { name: 'Edit profile' }).click();
  await page.getByLabel('Professional title (EN)').fill('Senior test engineer');
  if (process.env.E2E_TRANSLATOR) {
    // Machine translation fills the empty Italian fields, marked for review.
    await page.getByRole('button', { name: 'English → Italian' }).click();
    await expect(page.getByText(/texts? translated: review/)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByLabel('Professional title (IT)')).not.toHaveValue('');
    await expect(page.getByLabel('Role (IT)')).not.toHaveValue('');
    await expect(page.getByText('IT machine-translated: please review.').first()).toBeVisible();
    // Hand-written texts are never overwritten: nothing left to translate.
    await page.getByRole('button', { name: 'English → Italian' }).click();
    await expect(page.getByText('Nothing to translate')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('All changes saved')).toBeVisible();
  await page.getByRole('button', { name: 'View CV' }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Senior test engineer');

  // A targeted CV in Italian, downloaded as PDF and DOCX built by the backend.
  await page.getByRole('button', { name: 'Targeted CVs' }).click();
  await page.getByRole('button', { name: 'New CV' }).click();
  await page.getByLabel('Name').fill('QA');
  await page.getByLabel('CV language').selectOption('it');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('CV saved.')).toBeVisible();
  for (const format of ['PDF', 'DOCX']) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: format, exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`CV Demo Example - QA.${format.toLowerCase()}`);
    const path = await file.path();
    const { size } = await import('node:fs').then((fs) => fs.promises.stat(path));
    expect(size).toBeGreaterThan(1000);
  }
  // The same CV in the Portfolio template, built by the backend too.
  await page.getByLabel('Template').selectOption('portfolio');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('CV saved.')).toBeVisible();
  const portfolio = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  expect((await portfolio).suggestedFilename()).toBe('CV Demo Example - QA.pdf');
  await page.getByRole('button', { name: 'View CV' }).click();

  // Deleting the profile also erases the targeted CVs.
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete profile' }).click();
  await expect(page.getByRole('heading', { name: "You don't have a profile yet" })).toBeVisible();

  // Without a profile, start from a (fictional) LinkedIn export: the first save creates it.
  const linkedIn = zipSync({
    'Profile.csv': strToU8('First Name,Last Name,Headline\r\nDemo,Example,Test engineer\r\n'),
    'Positions.csv': strToU8('Company Name,Title,Description,Location,Started On,Finished On\r\nExample Labs,QA engineer,,,Apr 2021,\r\n'),
  });
  await page.getByRole('button', { name: 'Import from LinkedIn' }).click();
  await page.getByTestId('linkedin-file').setInputFiles({ name: 'linkedin.zip', mimeType: 'application/zip', buffer: Buffer.from(linkedIn) });
  await expect(page.getByRole('checkbox', { name: 'Add “QA engineer · Example Labs”' })).toBeChecked();
  await page.getByRole('button', { name: 'Open in the editor' }).click();
  await expect(page.getByLabel('Full name')).toHaveValue('Demo Example');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('All changes saved')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo Example');
  await expect(page.getByRole('tab', { name: 'Example Labs' })).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete profile' }).click();
  await expect(page.getByRole('heading', { name: "You don't have a profile yet" })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});
