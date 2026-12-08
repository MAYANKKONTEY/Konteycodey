import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

const TWO_SUM_CODE = 'class Solution:\n    def twoSum(self, nums, target):\n        seen = {}\n        for i, n in enumerate(nums):\n            if target - n in seen:\n                return [seen[target - n], i]\n            seen[n] = i\n    \n';

const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: false });
};

test('manifest requests only the minimum permissions', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/manifest.json`);
  const manifest = JSON.parse(await page.locator('body').innerText());
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.permissions).toEqual(['unlimitedStorage']);
  expect(manifest.host_permissions).not.toContain('<all_urls>');
  expect(manifest.host_permissions.every((h: string) => h.startsWith('https://'))).toBe(true);
});

test('first run shows an empty library', async ({ dashboard }) => {
  const page = await dashboard();
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
  await shot(page, '01-empty-library');
});

test('manual capture → detail → duplicate detection → search → persistence', async ({ dashboard }) => {
  const page = await dashboard('#/capture');

  // URL detection fills platform + ID and marks them auto-filled.
  await page.getByLabel('Question URL').fill('https://leetcode.com/problems/two-sum/description/');
  await expect(page.getByLabel('Platform', { exact: true })).toHaveValue('leetcode');
  await expect(page.getByLabel('Platform question ID')).toHaveValue('two-sum');

  // Validation: saving without title/subject shows errors and nothing is stored.
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByText('Title is required')).toBeVisible();
  await expect(page.getByText('Choose a subject', { exact: true })).toBeVisible();

  await page.getByLabel('Title').fill('Two Sum');
  await page.getByLabel('Subject').selectOption('dsa');
  await page.getByLabel('Topics').fill('Arrays');
  await page.getByLabel('Topics').press('Enter');
  await page.getByLabel('Topics').fill('Hash Maps');
  await page.getByLabel('Topics').press('Enter');
  await page.getByLabel('Platform difficulty').fill('Easy');
  await expect(page.getByLabel('Normalized difficulty')).toHaveValue('easy');
  await page.getByLabel('Language').selectOption('python');
  await page.getByLabel('Code').fill(TWO_SUM_CODE);
  await page.getByLabel('Submission status').selectOption('accepted');
  await page.getByRole('button', { name: 'Now' }).click();
  await page.getByLabel('Attempts').fill('3');
  await page.getByLabel('Time spent (minutes)').fill('25');
  await page.getByLabel('Time complexity').fill('O(n)');
  await page.getByLabel('What I got wrong').fill('Returned values instead of indices on the first try.');
  await shot(page, '02-capture-form');
  await page.getByRole('button', { name: 'Save question' }).first().click();

  // Detail page.
  await expect(page.getByRole('heading', { name: 'Two Sum', level: 1 })).toBeVisible();
  await expect(page.getByText('Question saved to your library.')).toBeVisible();
  await expect(page.getByText('25m')).toBeVisible();
  await expect(page.locator('pre code')).toHaveText(TWO_SUM_CODE, { useInnerText: false });
  await expect(page.getByText('Written by you')).toBeVisible();

  // Add a revision; the original submission must stay unchanged and first.
  await page.getByRole('button', { name: 'Add solution' }).click();
  await page.getByLabel('Kind').selectOption('revision');
  await page.locator('#s-code').fill('# cleaner version\n');
  await page.getByRole('button', { name: 'Save solution' }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await page.getByRole('tab').first().click();
  await expect(page.locator('pre code')).toHaveText(TWO_SUM_CODE, { useInnerText: false });
  await shot(page, '03-question-detail');

  // Same problem via a different LeetCode URL is flagged as a duplicate.
  await page.goto(page.url().split('#')[0] + '#/capture');
  await page.getByLabel('Question URL').fill('https://leetcode.com/problems/two-sum/submissions/12345/');
  await expect(page.getByText('Already in your library')).toBeVisible();

  // Switching platform drops the ID that was auto-filled for LeetCode.
  await page.getByLabel('Platform', { exact: true }).selectOption('hackerrank');
  await expect(page.getByLabel('Platform question ID')).toHaveValue('');
  await expect(page.getByText('Already in your library')).toHaveCount(0);

  // A second question (fresh form via the sidebar), then search and filters.
  await page.goto(page.url().split('#')[0] + '#/questions');
  await page.getByRole('link', { name: 'New question' }).click();
  await expect(page.getByLabel('Question URL')).toHaveValue('');
  await page.getByLabel('Title').fill('Employee Salaries');
  await page.getByLabel('Platform', { exact: true }).selectOption('hackerrank');
  await page.getByLabel('Subject').selectOption('dbms');
  await page.getByLabel('Language').selectOption('sql');
  await page.getByLabel('Code').fill('SELECT name FROM Employee WHERE salary > 2000 ORDER BY employee_id;');
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByRole('heading', { name: 'Employee Salaries', level: 1 })).toBeVisible();

  await page.goto(page.url().split('#')[0] + '#/questions');
  await expect(page.getByRole('row')).toHaveCount(3); // header + 2
  await page.getByLabel('Search questions').fill('two');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Two Sum' })).toBeVisible();
  await page.getByLabel('Search questions').fill('');
  await page.getByLabel('Language').selectOption('sql');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Employee Salaries' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
  await shot(page, '04-all-questions');

  // Survives a reload (IndexedDB persistence).
  await page.reload();
  await expect(page.getByRole('row')).toHaveCount(3);
});

test('backup export → delete everything → import restores the library', async ({ dashboard }) => {
  const page = await dashboard('#/capture');
  await page.getByLabel('Title').fill('Reverse a String');
  await page.getByLabel('Platform', { exact: true }).selectOption('nextwave');
  await page.getByLabel('Subject').selectOption('programming');
  await page.getByLabel('Language').selectOption('python');
  await page.getByLabel('Code').fill('print(input()[::-1])');
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByRole('heading', { name: 'Reverse a String', level: 1 })).toBeVisible();

  await page.goto(page.url().split('#')[0] + '#/settings');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup (JSON)' }).click();
  const download = await downloadPromise;
  const file = await download.path();
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  expect(backup.format).toBe('konteycodey-backup');
  expect(backup.data.questions).toHaveLength(1);
  expect(backup.data.solutions[0].code).toBe('print(input()[::-1])');
  await shot(page, '05-settings');

  await page.getByLabel('Type "DELETE" to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByText('All local data was deleted.')).toBeVisible();
  await expect(page.getByText('0 questions · 0 solutions')).toBeVisible();

  await page.getByLabel('Backup file').setInputFiles(file);
  await expect(page.getByText('Imported 1 question.')).toBeVisible();
  await page.getByLabel('Backup file').setInputFiles(file);
  await expect(page.getByText('1 already existed and were left unchanged.')).toBeVisible();
});

test('popup detects a supported platform and pre-fills capture', async ({ context, extensionId }) => {
  // Serve a stand-in LeetCode page so the test never touches the real site.
  await context.route('https://leetcode.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Two Sum - LeetCode</title><h1>fixture</h1>' }),
  );
  const site = await context.newPage();
  await site.goto('https://leetcode.com/problems/two-sum/description/');

  // Open the popup document in the same window, then make the LeetCode tab active again
  // so the popup's "active tab" query sees it, as it would when opened from the toolbar.
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await site.bringToFront();
  await popup.reload();
  await expect(popup.getByText('Current platform')).toBeVisible();
  await expect(popup.getByText('LeetCode')).toBeVisible();
  await expect(popup.getByText('two-sum')).toBeVisible();
  await popup.setViewportSize({ width: 340, height: 420 });
  await shot(popup, '06-popup');

  const [capture] = await Promise.all([context.waitForEvent('page'), popup.getByRole('button', { name: 'Capture this question' }).click()]);
  await capture.waitForLoadState();
  await expect(capture.getByLabel('Title')).toHaveValue('Two Sum');
  await expect(capture.getByLabel('Platform question ID')).toHaveValue('two-sum');
  await expect(capture.getByText('auto-filled').first()).toBeVisible();
});

test('popup on an unsupported site cannot see the page', async ({ context, extensionId }) => {
  await context.route('https://example.org/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Secret page</title>' }));
  const site = await context.newPage();
  await site.goto('https://example.org/private');
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await site.bringToFront();
  await popup.reload();
  await expect(popup.getByText('not a supported platform')).toBeVisible();
  await expect(popup.getByText('Secret page')).toHaveCount(0);
});
