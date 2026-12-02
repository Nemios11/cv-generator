import { test, expect, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

// LinkedIn import into the fictional profile (/demo/import): no login, in
// memory. The archive is a fictional LinkedIn export built here.
let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/demo/import');
});

test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

/** A LinkedIn export of the fictional "Alex Example", partly overlapping the demo profile. */
const EXPORT: Record<string, string> = {
  'Profile.csv':
    'First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers\r\n' +
    'Alex,Example,,,,Senior backend developer,,Software,,"Sample City, Italy",,[PERSONAL:https://example.org],\r\n',
  'Email Addresses.csv':
    'Email Address,Confirmed,Primary,Updated On\r\nalex@example.com,Yes,Yes,1/1/24\r\n',
  'Positions.csv':
    'Company Name,Title,Description,Location,Started On,Finished On\r\n' +
    'Acme Software,Backend developer,"• Built microservices for a sales portal.\n• Led the migration to Java 25.",Sample City,Jan 2023,\r\n' +
    'Example Consulting,Software developer,,Remote,Mar 2019,Dec 2022\r\n' +
    'Sample Startup,Junior developer,"Worked on the ""first"" release, in a small team.",,Sep 2017,Feb 2019\r\n',
  'Education.csv':
    'School Name,Start Date,End Date,Notes,Degree Name,Activities\r\nUniversity of Example,2014,2017,,BSc Computer Science,\r\n',
  'Skills.csv': 'Name\r\nJava\r\nDocker\r\nKubernetes\r\n',
  'Languages.csv':
    'Name,Proficiency\r\nEnglish,Full professional proficiency\r\nItalian,Native or bilingual proficiency\r\n',
  'Certifications.csv':
    'Name,Url,Authority,Started On,Finished On,License Number\r\nSample Cloud Certified,https://example.org/cert,Example Cloud,May 2024,,\r\n',
  // Not read by the import.
  'messages.csv': 'CONVERSATION ID,FROM,TO,CONTENT\r\n1,Someone,Alex,Hello\r\n',
};

function zip(files: Record<string, string>, folder = 'Basic_LinkedInDataExport_01-01-2026/'): Buffer {
  const entries = Object.fromEntries(Object.entries(files).map(([name, text]) => [folder + name, strToU8(text)]));
  return Buffer.from(zipSync(entries));
}

async function upload(page: Page, name: string, buffer: Buffer) {
  await page.getByTestId('linkedin-file').setInputFiles({ name, mimeType: 'application/zip', buffer });
}

/** The radio of a change: `source` is "Profile" or "LinkedIn". */
const option = (page: Page, scope: string, field: string, source: 'Profile' | 'LinkedIn') =>
  page.locator(scope).getByRole('group', { name: new RegExp(`^${field}`) }).getByRole('radio', { name: new RegExp(`^${source}`) });

test('review proposes changes field by field and the editor gets the chosen ones', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Import from LinkedIn');
  await expect(page.getByText('read only in your browser')).toBeVisible();
  await upload(page, 'linkedin.zip', zip(EXPORT));

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Review the LinkedIn import');
  // Already identical: email, location, the Java skill.
  await expect(page.getByText(/already in the profile, identical/)).toBeVisible();

  // Header: conflicts keep the profile by default.
  await expect(option(page, '#import-header', 'Professional title', 'Profile')).toBeChecked();
  await expect(page.locator('#import-header')).not.toContainText('alex@example.com');
  await option(page, '#import-header', 'Professional title', 'LinkedIn').check();
  await expect(option(page, '#import-header', 'Website or portfolio', 'Profile')).toBeChecked();

  // Acme: only the description differs; take LinkedIn's.
  const acme = page.locator('#import-experiences .entry-card', { hasText: 'Backend developer · Acme Software' });
  await expect(acme.getByRole('group')).toHaveCount(1);
  await acme.getByRole('radio', { name: /^LinkedIn/ }).check();
  // Example Consulting: an empty profile field is filled by default.
  const consulting = page.locator('#import-experiences .entry-card', { hasText: 'Example Consulting' });
  await expect(consulting.getByRole('radio', { name: /^LinkedIn.*Remote/ })).toBeChecked();
  // A new position, with quotes and commas from the CSV.
  await expect(page.getByRole('checkbox', { name: 'Add “Junior developer · Sample Startup”' })).toBeChecked();
  await expect(page.getByText('Worked on the "first" release, in a small team.')).toBeVisible();

  // Education with only years: flagged.
  await expect(page.locator('#import-education')).toContainText('LinkedIn gives only the year');
  // Languages: English differs (C1 vs C2), Italian is new.
  await expect(option(page, '#import-languages', 'Level', 'Profile')).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Add “Italian”' })).toBeChecked();
  // Certification: leave it out.
  await page.getByRole('checkbox', { name: 'Add “Sample Cloud Certified · Example Cloud”' }).uncheck();

  // Skills: Java is already there; Kubernetes left out; Docker into "Languages".
  const skills = page.locator('#import-skills');
  await expect(skills.getByRole('checkbox')).toHaveCount(2);
  await skills.getByRole('checkbox', { name: 'Kubernetes' }).uncheck();
  await skills.getByLabel('Add them to the category').selectOption({ label: 'Languages' });

  await page.getByRole('button', { name: 'Open in the editor' }).click();

  // The editor starts with the import, not saved yet.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit your profile');
  await expect(page.getByText('LinkedIn data applied: check it and save.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await expect(page.getByLabel('Professional title (EN)')).toHaveValue('Senior backend developer');
  await expect(page.getByLabel('Professional title (IT)')).toHaveValue('Sviluppatore backend');
  await expect(page.getByLabel('Website or portfolio')).toHaveValue('https://example.com');

  const cards = page.locator('#section-experiences .entry-card');
  // The new position goes in date order (the profile is newest first).
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(2).getByLabel('Company')).toHaveValue('Sample Startup');
  await expect(cards.nth(2).getByRole('textbox', { name: 'Start', exact: true })).toHaveValue('2017-09');
  await expect(cards.nth(0).getByLabel('Responsibilities and achievements 2 (EN)')).toHaveValue('Led the migration to Java 25.');
  await expect(cards.nth(1).getByLabel('Location (EN)')).toHaveValue('Remote');

  const education = page.locator('#section-education .entry-card');
  await expect(education.getByLabel('Institution')).toHaveValue('University of Example');
  await expect(education.getByRole('textbox', { name: 'Start', exact: true })).toHaveValue('2014-01');
  await expect(page.locator('#section-certifications .entry-card')).toHaveCount(0);
  await expect(page.locator('#section-languages .entry-card')).toHaveCount(2);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('All changes saved')).toBeVisible();
  await page.getByRole('button', { name: 'View CV' }).click();
  await expect(page.getByText('Senior backend developer').first()).toBeVisible();
  await expect(page.getByText('Docker')).toBeVisible();
  await expect(page.getByText('Kubernetes')).toHaveCount(0);
});

test('leaving the editor after an import asks before discarding it', async ({ page }) => {
  await upload(page, 'linkedin.zip', zip(EXPORT));
  await page.getByRole('button', { name: 'Open in the editor' }).click();
  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('button', { name: 'View CV' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit your profile');
});

test('an export already in the profile has nothing to propose', async ({ page }) => {
  const files = {
    'Profile.csv': 'First Name,Last Name,Headline\r\nAlex,Example,Backend developer\r\n',
    'Skills.csv': 'Name\r\njava\r\n',
  };
  await upload(page, 'linkedin.zip', zip(files, ''));
  await expect(page.getByText('The profile already has everything in the LinkedIn export.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open in the editor' })).toBeDisabled();
});

test('files that are not a LinkedIn export are rejected', async ({ page }) => {
  await upload(page, 'notes.zip', Buffer.from('not a zip'));
  await expect(page.getByRole('alert')).toHaveText('The file is not a readable ZIP archive.');

  await upload(page, 'other.zip', zip({ 'readme.txt': 'hello' }));
  await expect(page.getByRole('alert')).toContainText('does not contain the LinkedIn profile files');
});
