import { expect, test, type Page } from '@playwright/test';
import { COLUMN_STORAGE_KEY } from '../../src/columnModel';
import { DEFAULT_COLUMNS } from '../../src/data/samples';
import { PALETTE_SEARCH_KEYS } from '../../src/utils/fuzzy';
import { fixtureApiUrl, setFixtureScenario } from './helpers';

async function openCommandPalette(page: Page): Promise<void> {
  await page.keyboard.press('Control+Shift+P');
}

async function runCommand(page: Page, name: string): Promise<void> {
  await openCommandPalette(page);
  await page.getByText(name).click();
}

test('shows the loading state while the startup boundary is pending', async ({ page, request }) => {
  await setFixtureScenario(request, 'startup-pending');

  await page.goto('/');

  await expect(page.getByRole('status', { name: /loading zotero database/i })).toBeVisible();
  await expect(page.getByText('Loading Zotero database')).toBeVisible();
});

test('renders library-load failures from the real API route as the App failure view', async ({ page, request }) => {
  await setFixtureScenario(request, 'library-failure');

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Zotero Library Load Failed' })).toBeVisible();
  await expect(page.getByText('Database query failed')).toBeVisible();
  await expect(page.getByRole('button', { name: /reload library/i })).toBeVisible();
});

test('boots with historical array-shaped persisted column state and rewrites it', async ({ page, request }) => {
  await setFixtureScenario(request, 'ready');
  const historicalColumnLayout = DEFAULT_COLUMNS.map(column => ({
    key: column.key,
    visible: column.visible,
    width: column.width,
  }));
  const expectedPersistedLayout = {
    version: 2,
    columnVisibility: Object.fromEntries(DEFAULT_COLUMNS.map(column => [column.key, column.visible])),
    columnOrder: DEFAULT_COLUMNS.map(column => column.key),
    columnSizing: Object.fromEntries(DEFAULT_COLUMNS.map(column => [column.key, column.width])),
  };
  await page.addInitScript(columns => {
    localStorage.setItem('zotero-gui:columns:v1', JSON.stringify(columns));
  }, historicalColumnLayout);

  await page.goto('/');

  await expect(page.getByText('Small gaps between primes')).toBeVisible();
  await expect(page.getByText('Maynard')).toBeVisible();
  await expect(page.getByText('Number theory')).toBeVisible();

  const rewrittenColumnLayout = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('zotero-gui:columns:v1') as string),
  );
  expect(rewrittenColumnLayout).toEqual(expectedPersistedLayout);
  await expect(page.getByText('Application Render Error')).toHaveCount(0);
});

test('surfaces corrupt persisted column state with a repair action', async ({ page, request }) => {
  await setFixtureScenario(request, 'ready');
  const expectedPersistedLayout = {
    version: 2,
    columnVisibility: Object.fromEntries(DEFAULT_COLUMNS.map(column => [column.key, column.visible])),
    columnOrder: DEFAULT_COLUMNS.map(column => column.key),
    columnSizing: Object.fromEntries(DEFAULT_COLUMNS.map(column => [column.key, column.width])),
  };
  await page.addInitScript(storageKey => {
    localStorage.setItem(storageKey, '{not valid json');
  }, COLUMN_STORAGE_KEY);

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Column Layout Storage Failed' })).toBeVisible();
  await expect(page.getByText('Layout state: invalid_json')).toBeVisible();
  await expect(page.getByText('Small gaps between primes')).toHaveCount(0);
  await expect(page.getByText('Application Render Error')).toHaveCount(0);

  await page.getByRole('button', { name: 'Reset Column Layout' }).click();

  await expect(page.getByText('Small gaps between primes')).toBeVisible();
  await expect(page.getByText('Maynard')).toBeVisible();
  await expect(page.getByText('Number theory')).toBeVisible();
  const repairedColumnLayout = await page.evaluate(storageKey =>
    JSON.parse(localStorage.getItem(storageKey) as string),
  COLUMN_STORAGE_KEY);
  expect(repairedColumnLayout).toEqual(expectedPersistedLayout);
});

test('reconciles a selected collection after reload drops it', async ({ page, request }) => {
  await setFixtureScenario(request, 'stale-collection-reload');

  await page.goto('/');
  await page.getByText('Soon Deleted').first().click();
  await expect(page.getByText('Selected Collection Paper')).toBeVisible();

  const reloadResponse = page.waitForResponse(response =>
    response.url().endsWith('/api/library') && response.request().method() === 'GET',
  );
  await page.getByTitle('Sync library now').click();
  const response = await reloadResponse;
  expect(response.status()).toBe(200);
  const payload = await response.json() as {
    items: Array<{ title: string }>;
    collections: Array<{ kind: string; id: string; name: string }>;
  };
  expect(payload.items.map(item => item.title)).toEqual(['Other Library Paper']);
  expect(payload.collections).toEqual([{ kind: 'library-root', id: 'all', name: 'My Library' }]);

  await expect(page.getByText('Other Library Paper')).toBeVisible();
  await expect(page.getByText('Selected Collection Paper')).toHaveCount(0);
  await expect(page.getByText('Soon Deleted')).toHaveCount(0);
  await expect(page.getByText('Library is empty or filter returned zero matches.')).toHaveCount(0);
  await expect(page.getByText('Application Render Error')).toHaveCount(0);
});

test('reloads the library after the startup check recovers', async ({ page, request }) => {
  await setFixtureScenario(request, 'startup-recovers');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Zotero is not running' })).toBeVisible();

  await page.getByRole('button', { name: /reload library/i }).click();

  await expect(page.getByText('Reloaded Zotero Item')).toBeVisible();
});

test('surfaces attachment-open route errors in the App toast', async ({ page, request }) => {
  await setFixtureScenario(request, 'attachment-missing-path');

  await page.goto('/');
  await page.getByText('Paper With Attachment').click();
  const attachmentResponse = page.waitForResponse(response =>
    response.url().endsWith('/api/attachments/ATT_NOPATH/open'),
  );
  await page.getByRole('button', { name: /open/i }).click();
  const response = await attachmentResponse;
  expect(response.status()).toBe(400);
  const payload = await response.json() as { error: { kind: string; message: string } };
  expect(payload.error.kind).toBe('attachment_path_missing');

  await expect(page.getByText(payload.error.message)).toBeVisible();
});

test('routes Add Item through resolver metadata, resolver execution, and the import boundary', async ({ page, request }) => {
  await setFixtureScenario(request, 'add-item');

  await page.goto('/');
  await page.getByText('Number theory').first().click();
  await page.getByRole('button', { name: 'Add Item' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Journal Article')).toHaveCount(0);
  await expect(dialog.getByText('Conference Paper')).toHaveCount(0);
  await dialog.getByRole('combobox').selectOption('crossref-doi');
  await dialog.getByRole('textbox').fill('10.1090/noti1234');
  await dialog.getByRole('button', { name: 'Add Item' }).click();

  await expect(page.getByText('Successfully added item to Zotero.')).toBeVisible();

  const importResponse = await request.get(fixtureApiUrl('/__e2e/imports'));
  const importPayload = await importResponse.json() as { imports: Array<{ operation: string; collection_keys: string[] }> };
  expect(importPayload.imports).toHaveLength(1);
  expect(importPayload.imports[0]).toMatchObject({
    operation: 'import_bibtex',
    collection_keys: ['NTKEYAB12'],
  });
});

test('seeds the advanced-search default scope from the canonical palette key source', async ({ page, request }) => {
  await setFixtureScenario(request, 'ready');

  await page.goto('/');
  await expect(page.getByText('Small gaps between primes')).toBeVisible();
  await page.getByRole('button', { name: /advanced search scopes/i }).click();

  const canonical = new Set<string>(PALETTE_SEARCH_KEYS);
  for (const column of DEFAULT_COLUMNS) {
    const checkbox = page.getByRole('checkbox', { name: column.label, exact: true });
    if (canonical.has(column.key)) {
      await expect(checkbox).toBeChecked();
    } else {
      await expect(checkbox).not.toBeChecked();
    }
  }
});

test('copies APA citations for citable selections and rejects attachment selections', async ({ page, context, request }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setFixtureScenario(request, 'citation-items');

  await page.goto('/');
  await page.getByText('Citable Journal Paper').click();
  await runCommand(page, 'Copy Selected APA Citation');

  await expect(page.getByText('APA Citation copied to clipboard!')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Germain');
  expect(copied).toContain('1816');
  expect(copied).toContain('Citable Journal Paper');

  await page.getByText('Standalone Attachment File').click();
  await runCommand(page, 'Copy Selected APA Citation');

  await expect(page.getByText('This item type cannot be cited.')).toBeVisible();
  const rejectedClipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(rejectedClipboard).toBe(copied);
  expect(rejectedClipboard).not.toContain('Standalone Attachment File');
  await expect(page.getByText('Application Render Error')).toHaveCount(0);
});

test('keeps a second toast visible for its own full duration', async ({ page, context, request }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setFixtureScenario(request, 'toast-timing');

  await page.goto('/');
  await page.getByText('Citable Journal Paper').click();

  const download = page.waitForEvent('download');
  await runCommand(page, 'Export Stored Database Backup (JSON)');
  await download;
  await expect(page.getByText('Database backup exported to JSON!')).toBeVisible();

  await page.waitForTimeout(2000);
  await runCommand(page, 'Copy Selected APA Citation');
  await expect(page.getByText('APA Citation copied to clipboard!')).toBeVisible();

  await page.waitForTimeout(1000);
  await expect(page.getByText('APA Citation copied to clipboard!')).toBeVisible();

  await page.waitForTimeout(2200);
  await expect(page.getByText('APA Citation copied to clipboard!')).toHaveCount(0);
});


test('compares citation-key families without grouping unrelated prefixes or custom keys', async ({ page, request }) => {
  await setFixtureScenario(request, 'citation-key-families');
  await page.goto('/');
  await page.locator('table tbody tr').filter({ hasText: 'Custom assigned key' }).click();
  await expect(page.getByText('Item Inspector', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Citation Key Families/ }).click();
  await expect(page.getByText('Item Inspector', { exact: true })).toHaveCount(0);

  const family = page.getByLabel('Base citation key');
  const rows = page.locator('table tbody tr');
  await expect(family.locator('option')).toHaveText(['mo (2)', 'mor (2)', 'mor19 (7)']);
  await expect(family).toHaveValue('mo');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Mo first work' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Mo second work' })).toHaveCount(1);

  await family.selectOption('mor');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Mora first work' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Mora second work' })).toHaveCount(1);

  await family.selectOption('mor19');
  await expect(rows).toHaveCount(7);
  for (const title of ['Mori preprint', 'Mori publication', 'Mori distinct work',
    'Mori last single letter', 'Mori overflow suffix', 'Mori matching assignment', 'Mori Extra author']) {
    await expect(rows.filter({ hasText: title })).toHaveCount(1);
  }
  const search = page.getByPlaceholder('Search authors, titles, DOI, tags...');
  await search.fill('publication');
  await expect(rows).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Mori publication' })).toHaveCount(1);
  await search.clear();
  await expect(rows).toHaveCount(7);

  await page.getByRole('button', { name: 'Nonstandard Citation Key', exact: true }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: 'Custom assigned key' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Unrelated Extra author' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Mori invalid suffix' })).toHaveCount(1);
});
