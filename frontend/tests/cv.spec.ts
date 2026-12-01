import { test, expect } from '@playwright/test';

// The CV view with fictional sample data, available without signing in.
test.beforeEach(async ({ page }) => {
  await page.goto('/demo');
});

test('renders the main sections from sample data', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alex Example');
  await expect(page.getByRole('heading', { name: 'Experience' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Technical skills' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Education' })).toBeVisible();
});

test('switching language updates content and <html lang>', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Switch to Italian' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
  await expect(page.getByRole('heading', { name: 'Esperienze' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Competenze tecniche' })).toBeVisible();
});

test('ATS view shows every experience without tabs', async ({ page }) => {
  await page.getByRole('button', { name: 'ATS view' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-template', 'ats');
  await expect(page.getByRole('tablist')).toBeHidden();
  await expect(page.getByRole('tabpanel')).toHaveCount(2);
  for (const panel of await page.getByRole('tabpanel').all()) {
    await expect(panel).toBeVisible();
  }
});

test('the PDF button prints the template on screen', async ({ page }) => {
  // Record what would be printed instead of opening the print dialog.
  await page.evaluate('window.printed = []; window.print = () => window.printed.push(document.body.dataset.template)');
  await page.getByRole('button', { name: 'Portfolio PDF' }).click();
  await page.getByRole('button', { name: 'ATS view' }).click();
  await page.getByRole('button', { name: 'ATS PDF' }).click();
  expect(await page.evaluate('window.printed')).toEqual(['portfolio', 'ats']);
});

test('ATS print layout is plain, ordered text', async ({ page }) => {
  await page.getByRole('button', { name: 'ATS view' }).click();
  // Links are written out, so the address survives in the PDF text.
  await expect(page.locator('.contact a[href="https://example.com"]')).toHaveText('example.com');

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.section-head > span').first()).toBeHidden();
  // Chrome writes positioned elements last in the PDF text, and letter
  // spacing splits words: both would confuse ATS parsers.
  await expect(page.locator('.hero')).toHaveCSS('position', 'static');
  await expect(page.locator('.hero-copy')).toHaveCSS('position', 'static');
  await expect(page.locator('.entry li').first()).toHaveCSS('position', 'static');
  await expect(page.getByRole('heading', { name: 'Experience' })).toHaveCSS('letter-spacing', 'normal');
});
