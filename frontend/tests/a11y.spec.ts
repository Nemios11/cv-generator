import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { strToU8, zipSync } from 'fflate';

// Automated WCAG 2.2 AA checks (axe-core) on every page of the app, in the
// states a user reaches (ADR 0011). Automated checks find about a third of the
// problems: keyboard use is tested in the specs of each page as well.
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
  }));
  expect(summary).toEqual([]);
}

test('landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expectNoViolations(page);
});

test('CV, Portfolio and ATS views', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'ATS view' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-template', 'ats');
  await expectNoViolations(page);
});

test('profile editor, also with validation errors', async ({ page }) => {
  await page.goto('/demo/editor');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit your profile');
  await expectNoViolations(page);
  await page.getByLabel('Full name').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Required.').first()).toBeVisible();
  await expectNoViolations(page);
});

test('targeted CVs, with the suggestions by role and the preview', async ({ page }) => {
  await page.goto('/demo/variants');
  await page.getByRole('navigation', { name: 'Targeted CVs' }).getByRole('link', { name: /Backend Java/ }).click();
  await page.locator('#variant-role').getByLabel('Role').selectOption({ label: 'Backend' });
  await expectNoViolations(page);
  await page.getByLabel('Template').selectOption('portfolio');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-template', 'portfolio');
  await expectNoViolations(page);
});

test('LinkedIn import, choice and review', async ({ page }) => {
  await page.goto('/demo/import');
  await expectNoViolations(page);
  const archive = zipSync({
    'Profile.csv': strToU8('First Name,Last Name,Headline\r\nAlex,Example,Senior backend developer\r\n'),
    'Positions.csv': strToU8(
      'Company Name,Title,Description,Location,Started On,Finished On\r\nSample Startup,Junior developer,,,Sep 2017,Feb 2019\r\n',
    ),
    'Skills.csv': strToU8('Name\r\nDocker\r\n'),
  });
  await page.getByTestId('linkedin-file').setInputFiles({
    name: 'linkedin.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(archive),
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Review the LinkedIn import');
  await expectNoViolations(page);
});

test('the experience tabs follow the keyboard pattern of tabs', async ({ page }) => {
  await page.goto('/demo');
  const tabs = page.getByRole('tablist').getByRole('tab');
  const count = await tabs.count();
  expect(count).toBeGreaterThan(1);
  // Only the selected tab is in the Tab order.
  await expect(tabs.nth(0)).toHaveAttribute('tabindex', '0');
  await expect(tabs.nth(1)).toHaveAttribute('tabindex', '-1');

  await tabs.nth(0).focus();
  await page.keyboard.press('ArrowDown');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(tabs.nth(count - 1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tabs.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(tabs.nth(count - 1)).toHaveAttribute('aria-selected', 'true');
});
