import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

const TWO_SUM_CODE = 'class Solution:\n    def twoSum(self, nums, target):\n        seen = {}\n        for i, n in enumerate(nums):\n            if target - n in seen:\n                return [seen[target - n], i]\n            seen[n] = i\n    \n';

const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: false, animations: 'disabled' });
};

test('manifest requests only the minimum permissions', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/manifest.json`);
  const manifest = JSON.parse(await page.locator('body').innerText());
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.permissions.sort()).toEqual(['alarms', 'storage', 'unlimitedStorage']);
  expect(manifest.host_permissions).not.toContain('<all_urls>');
  expect(manifest.host_permissions.every((h: string) => h.startsWith('https://'))).toBe(true);
  // GitHub access is optional: requested only when the user connects.
  expect(manifest.host_permissions.some((h: string) => h.includes('github'))).toBe(false);
  // AI addresses: requested one host at a time, from a click, only for a local server or a custom address.
  expect(manifest.optional_host_permissions).toEqual(['https://api.github.com/*', 'https://github.com/*', 'http://localhost/*', 'http://127.0.0.1/*', 'https://*/*']);
  // Notifications only when the user turns on revision reminders.
  expect(manifest.optional_permissions).toEqual(['notifications']);
  // The built-in AI providers need no permission: their APIs allow extension origins.
  for (const host of ['anthropic', 'groq', 'googleapis', 'openrouter']) expect(JSON.stringify(manifest)).not.toContain(host);
  // Content scripts run only on the supported platforms.
  for (const cs of manifest.content_scripts) {
    expect(cs.matches.every((m: string) => manifest.host_permissions.includes(m))).toBe(true);
  }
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
  await page.getByLabel('What did I get wrong?').fill('Returned values instead of indices on the first try.');
  await page.getByLabel('What is the correct approach?').fill('One pass with a **hash map**:\n\n- store each value\n- look up `target - x`');
  await page.getByLabel('Which concepts did I use?').fill('Complement lookup');
  await page.getByLabel('Which concepts did I use?').press('Enter');
  await page.getByLabel('Can I solve this again without help?').selectOption('yes');
  await shot(page, '02-capture-form');
  await page.getByRole('button', { name: 'Save question' }).first().click();

  // Detail page.
  await expect(page.getByRole('heading', { name: 'Two Sum', level: 1 })).toBeVisible();
  await expect(page.getByText('Question saved to your library.')).toBeVisible();
  await expect(page.getByText('25m')).toBeVisible();
  await expect(page.locator('pre code')).toHaveText(TWO_SUM_CODE, { useInnerText: false });
  // Code is shown character for character: no font ligatures turning "!=" into "≠".
  expect(await page.locator('pre code').evaluate((el) => getComputedStyle(el).fontVariantLigatures)).toBe('none');
  await expect(page.getByText('Written by you')).toBeVisible();
  // Notes render as Markdown (text nodes only), in the order of the prompts.
  await expect(page.locator('strong', { hasText: 'hash map' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'store each value' })).toBeVisible();
  await expect(page.getByText('Yes, on my own', { exact: true })).toBeVisible();
  await expect(page.getByText('Complement lookup').first()).toBeVisible();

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
  await expect(page.getByRole('heading', { name: 'All questions', level: 1 })).toBeVisible();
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

test('popup detects a supported platform, talks to the page tracker and pre-fills capture', async ({ context, extensionId }) => {
  // Serve a stand-in LeetCode page and its public GraphQL so the test never touches the real site.
  const graphql = readFileSync('tests/fixtures/leetcode-question-two-sum.json', 'utf8');
  await context.route('https://leetcode.com/**', (route) =>
    route.request().url().startsWith('https://leetcode.com/graphql')
      ? route.fulfill({ contentType: 'application/json', body: graphql })
      : route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Two Sum - LeetCode</title><h1>fixture</h1>' }),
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
  await expect(popup.getByText('LeetCode', { exact: true })).toBeVisible();
  await expect(popup.getByText(/Add your LeetCode username/)).toBeVisible();
  // Title from the card's page info (public question API or tab title); the slug before it loads.
  await expect(popup.getByText(/^(Two Sum|two-sum)$/)).toBeVisible();
  await expect(popup.getByText('Coding today')).toBeVisible();
  // The content script answers: the timer row shows a state instead of "not available".
  await expect(popup.getByRole('button', { name: /^(Stop|Start timer)$/ })).toBeVisible();
  await expect(popup.getByText('Timer not available')).toHaveCount(0);
  await popup.setViewportSize({ width: 360, height: 560 });
  await shot(popup, '06-popup');
  // The in-page card lives in a closed shadow root (the page cannot reach it), so it is checked by screenshot.
  await site.bringToFront();
  await site.setViewportSize({ width: 900, height: 520 });
  await site.waitForTimeout(1500);
  await shot(site, '10-page-card');

  const [capture] = await Promise.all([context.waitForEvent('page'), popup.getByRole('button', { name: 'Save this question' }).click()]);
  await capture.waitForLoadState();
  // Opened from a page draft (the content script captured URL and title), then filled from the public question API.
  await expect(capture).toHaveURL(/#\/capture\?draft=/);
  await expect(capture.getByLabel('Title')).toHaveValue('Two Sum');
  await expect(capture.getByLabel('Platform question ID')).toHaveValue('two-sum');
  await expect(capture.getByText(/^Filled .* from LeetCode/)).toBeVisible();
  await expect(capture.getByLabel('Platform difficulty')).toHaveValue('Easy');
  await expect(capture.getByLabel('Normalized difficulty')).toHaveValue('easy');
  await expect(capture.getByText('from platform').first()).toBeVisible();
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

test('dashboard pages show real data only, with chart and table views', async ({ dashboard }) => {
  const page = await dashboard('#/overview');
  await expect(page.getByRole('heading', { name: 'Nothing tracked yet' })).toBeVisible();

  await page.goto(page.url().split('#')[0] + '#/capture');
  await page.getByLabel('Title').fill('Binary Search');
  await page.getByLabel('Platform', { exact: true }).selectOption('nextwave');
  await page.getByLabel('Subject').selectOption('dsa');
  await page.getByLabel('Topics').fill('Binary Search');
  await page.getByLabel('Topics').press('Enter');
  await page.getByLabel('Submission status').selectOption('accepted');
  await page.getByRole('button', { name: 'Now' }).click();
  await page.getByLabel('Revision status').selectOption('needs_revision');
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByRole('heading', { name: 'Binary Search', level: 1 })).toBeVisible();

  // Revision card: due today, rate a review.
  await expect(page.getByText('Next review today')).toBeVisible();
  await page.getByRole('button', { name: 'Good' }).click();
  await expect(page.getByText('1 review so far')).toBeVisible();
  await expect(page.getByText('Reviewed (good)')).toBeVisible();

  await page.goto(page.url().split('#')[0] + '#/overview');
  await expect(page.getByText('Accepted submissions')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Time by subject' })).toBeVisible();
  const calendar = page.getByRole('group', { name: /Practice calendar\. 1 active day/ });
  await expect(calendar).toBeVisible();
  await page.getByRole('radio', { name: 'konteyCodey commits' }).click();
  await expect(page.getByText('GitHub is not connected.')).toBeVisible();
  await page.getByRole('radio', { name: 'Practice' }).click();
  await calendar.focus(); // keyboard reading shows the tooltip for today
  await shot(page, '07-overview');
  await page.getByRole('button', { name: 'Show table' }).first().click();
  await expect(page.getByRole('columnheader', { name: 'Questions practised' })).toBeVisible();
  await page.getByRole('radio', { name: 'Solved' }).click();
  await expect(page.getByRole('columnheader', { name: 'Questions solved' })).toBeVisible();
  await page.getByRole('radio', { name: 'Active minutes' }).click();
  await expect(page.getByText('No data yet.')).toBeVisible(); // nothing was timed: no invented minutes

  await page.goto(page.url().split('#')[0] + '#/platforms');
  await expect(page.getByRole('heading', { name: 'Platforms', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'NextWave' }).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Success rate' }).click();
  await expect(page.getByText('100%').first()).toBeVisible();

  // Drill-down page for one platform.
  await page.getByRole('link', { name: 'NextWave' }).first().click();
  await expect(page.getByRole('heading', { name: 'NextWave', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Outcomes' })).toBeVisible();
  await expect(page.getByRole('group', { name: /Solved per month for NextWave\. 12 periods, 1 in total/ })).toBeVisible();
  await shot(page, '11-platform-detail');
  await page.getByRole('link', { name: /Show the 1 question/ }).click();
  await expect(page).toHaveURL(/#\/questions\?platform=nextwave$/);
  await expect(page.getByRole('heading', { name: 'All questions', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Binary Search' })).toBeVisible();

  // Date range: tomorrow onwards matches nothing saved today.
  const tomorrow = new Date(Date.now() + 86_400_000);
  const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  await page.getByLabel('From date').fill(day);
  await expect(page.getByText('No questions match')).toBeVisible();
  await page.getByRole('button', { name: 'Clear date range' }).click();
  await expect(page.getByRole('link', { name: 'Binary Search' })).toBeVisible();

  await page.goto(page.url().split('#')[0] + '#/activity');
  await expect(page.getByRole('group', { name: /Solved per day/ })).toBeVisible();
  await page.getByRole('radio', { name: 'Monthly' }).click();
  await expect(page.getByRole('group', { name: /Solved per month\. 12 periods, 1 in total/ })).toBeVisible();
  await shot(page, '08-activity');

  await page.goto(page.url().split('#')[0] + '#/analytics');
  await expect(page.getByRole('heading', { name: 'Revision queue' })).toBeVisible();
  await expect(page.getByText('No weak topics detected')).toBeVisible();

  await page.goto(page.url().split('#')[0] + '#/github');
  await expect(page.getByRole('button', { name: 'Allow GitHub access' })).toBeVisible();
  await shot(page, '09-github-connect');

  await page.goto(page.url().split('#')[0] + '#/import');
  await expect(page.getByRole('heading', { name: 'Codeforces' })).toBeVisible();
});

test('multi-select exports CSV without formula injection', async ({ dashboard }) => {
  const page = await dashboard('#/capture');
  await page.getByLabel('Title').fill('=cmd|calc');
  await page.getByLabel('Subject').selectOption('dsa');
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByRole('heading', { name: '=cmd|calc', level: 1 })).toBeVisible();

  await page.goto(page.url().split('#')[0] + '#/questions');
  await page.getByLabel('Select =cmd|calc').check();
  await expect(page.getByText('1 selected')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = readFileSync(await (await downloadPromise).path(), 'utf8');
  expect(csv.split('\r\n')[1]!.startsWith("'=cmd|calc,")).toBe(true);
});

test('optional AI assistant: off by default, previews the request, labels the answer, saves code as AI-written', async ({ context, dashboard }) => {
  const requests: Array<{ url: string; auth: string | null; body: Record<string, unknown> }> = [];
  await context.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    requests.push({ url: req.url(), auth: req.headers()['authorization'] ?? null, body: req.postDataJSON() });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'request-id': 'req_e2e' },
      body: JSON.stringify({
        id: 'msg_e2e',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [{ type: 'text', text: 'Your solution is already **O(n)**. A tidier version:\n\n```python\ndef two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n```' }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        stop_details: null,
        usage: { input_tokens: 200, output_tokens: 80 },
      }),
    });
  });

  // A question with code.
  const page = await dashboard('#/capture');
  await page.getByLabel('Title').fill('Two Sum');
  await page.getByLabel('Subject').selectOption('dsa');
  await page.getByLabel('Language').selectOption('python');
  await page.getByLabel('Code').fill(TWO_SUM_CODE);
  await page.getByLabel('What did I get wrong?').fill('PRIVATE NOTE');
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByRole('heading', { name: 'Two Sum', level: 1 })).toBeVisible();
  const questionUrl = page.url().split('?')[0]!;
  // Off by default: no assistant on the page.
  await expect(page.getByRole('heading', { name: 'AI assistant' })).toHaveCount(0);

  // Turn it on and save a key.
  await page.goto(page.url().split('#')[0] + '#/settings');
  await page.getByLabel(/Turn on the AI assistant/).check();
  await expect(page.getByLabel('Provider')).toHaveValue('groq');
  await page.getByLabel('Provider').selectOption('anthropic');
  await page.getByLabel('Anthropic API key').fill('sk-ant-e2e-0000');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('API key saved (ends in')).toBeVisible();
  await expect(page.getByLabel('Anthropic API key')).toHaveCount(0);
  await page.getByLabel('Model').selectOption('claude-opus-5-5');
  await expect(page.getByText(/opt into Anthropic’s server-side fallback/)).toBeVisible();
  await shot(page, '12-ai-settings');

  // Question page: pick a task, preview, send.
  await page.goto(questionUrl);
  await expect(page.getByRole('heading', { name: 'AI assistant' })).toBeVisible();
  await page.getByRole('radio', { name: 'Suggest an optimized version' }).click();
  await page.getByText('Preview exactly what will be sent').click();
  const preview = page.locator('details pre').nth(1);
  await expect(preview).toContainText('<solution language="Python">');
  await expect(preview).toContainText('Title: Two Sum');
  await expect(preview).not.toContainText('PRIVATE NOTE');
  await page.getByLabel('Include my learning notes').check();
  await expect(preview).toContainText('PRIVATE NOTE');
  await page.getByLabel('Include my learning notes').uncheck();
  expect(requests).toHaveLength(0);

  await page.getByRole('button', { name: 'Send to Claude' }).click();
  const answer = page.getByRole('article', { name: 'AI-generated: Suggest an optimized version' });
  await expect(answer).toBeVisible();
  await expect(answer.getByText('AI-generated', { exact: true })).toBeVisible();
  await expect(answer.getByText(/Claude Opus 5\.5 ·/)).toBeVisible();
  await expect(answer.locator('strong', { hasText: 'O(n)' })).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]!.url).pathname).toBe('/v1/messages');
  expect(requests[0]!.auth).toBe('Bearer sk-ant-e2e-0000');
  expect(requests[0]!.body).toMatchObject({ model: 'claude-opus-5-5', fallbacks: 'default', output_config: { effort: 'medium' } });
  expect(JSON.stringify(requests[0]!.body)).not.toContain('PRIVATE NOTE');
  await shot(page, '13-ai-answer');

  // Suggested code is stored only as an AI-written solution.
  await answer.getByRole('button', { name: 'Save code as AI-generated solution' }).click();
  await expect(answer.getByText('Saved as an AI-generated solution.')).toBeVisible();
  await page.getByRole('tab', { name: /AI-generated/ }).click();
  await expect(page.getByText('AI-generated', { exact: true }).first()).toBeVisible();
  await expect(page.locator('pre code').first()).toContainText('def two_sum(nums, target):');

  // Analytics: the weekly review sends aggregates only.
  await page.goto(page.url().split('#')[0] + '#/analytics');
  await page.getByText('Preview exactly what will be sent').click();
  await expect(page.locator('details pre').nth(1)).toContainText('"thisWeek"');
  await expect(page.locator('details pre').nth(1)).not.toContainText('Two Sum');
});

test('free AI provider (Groq): lists models, sends the previewed request with the user’s key, names provider and model', async ({ context, dashboard }) => {
  const requests: Array<{ method: string; path: string; auth: string | null; body: Record<string, unknown> | null }> = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await context.route('https://api.groq.com/openai/v1/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    requests.push({ method: req.method(), path, auth: req.headers()['authorization'] ?? null, body: req.method() === 'POST' ? req.postDataJSON() : null });
    if (path.endsWith('/models')) {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ object: 'list', data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'llama-3.1-8b-instant' }] }) });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: cors,
      body: JSON.stringify({
        id: 'chatcmpl-e2e',
        model: 'llama-3.3-70b-versatile',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Use a **hash map** of values you have seen.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 150, completion_tokens: 12 },
      }),
    });
  });

  const page = await dashboard('#/capture');
  await page.getByLabel('Title').fill('Two Sum');
  await page.getByLabel('Subject').selectOption('dsa');
  await page.getByLabel('Language').selectOption('python');
  await page.getByLabel('Code').fill(TWO_SUM_CODE);
  await page.getByLabel('What did I get wrong?').fill('PRIVATE NOTE');
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByRole('heading', { name: 'Two Sum', level: 1 })).toBeVisible();
  const questionUrl = page.url().split('?')[0]!;

  // Works without AI: the checklist is built from the user's own records.
  const review = page.getByRole('region', { name: 'Review without AI' });
  await expect(review).toContainText('Not AI: nothing is sent anywhere.');
  await expect(review).toContainText('Your code is saved (Python).');
  await expect(review).toContainText('Write down the time and space complexity.');
  expect(requests).toHaveLength(0);
  await review.scrollIntoViewIfNeeded();
  await shot(page, '21-review-without-ai');

  // Groq is the default provider; saving the key checks it by listing models (no text is generated).
  await page.goto(page.url().split('#')[0] + '#/settings');
  await page.getByLabel(/Turn on the AI assistant/).check();
  await expect(page.getByLabel('Provider')).toHaveValue('groq');
  await expect(page.getByRole('link', { name: 'Get a free key ↗' })).toHaveAttribute('href', 'https://console.groq.com/keys');
  await page.getByLabel('Groq API key').fill('gsk_e2e_0000');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('Groq answered: 2 models available. Choose one below.')).toBeVisible();
  expect(requests).toMatchObject([{ method: 'GET', path: '/openai/v1/models', auth: 'Bearer gsk_e2e_0000' }]);
  await page.getByLabel('Model', { exact: true }).fill('llama-3.3-70b-versatile');
  await page.getByLabel('Model', { exact: true }).blur();
  const savedModel = () =>
    page.evaluate(async () => {
      const ext = (globalThis as unknown as { chrome: { storage: { local: { get(k: string): Promise<Record<string, { aiModels?: Record<string, string> }>> } } } }).chrome;
      return (await ext.storage.local.get('konteycodey.settings'))['konteycodey.settings']?.aiModels?.groq ?? null;
    });
  await expect.poll(savedModel).toBe('llama-3.3-70b-versatile');

  await page.goto(questionUrl);
  await page.getByText('Preview exactly what will be sent').click();
  await expect(page.locator('details pre').nth(1)).not.toContainText('PRIVATE NOTE');
  await page.getByRole('button', { name: 'Send to Groq' }).click();
  const answer = page.getByRole('article', { name: /^AI-generated:/ });
  await expect(answer).toBeVisible();
  await expect(answer.getByText(/Groq · llama-3\.3-70b-versatile/)).toBeVisible();
  await expect(answer.locator('strong', { hasText: 'hash map' })).toBeVisible();

  const chat = requests.filter((r) => r.method === 'POST');
  expect(chat).toHaveLength(1);
  expect(chat[0]).toMatchObject({ path: '/openai/v1/chat/completions', auth: 'Bearer gsk_e2e_0000' });
  expect(chat[0]!.body).toMatchObject({ model: 'llama-3.3-70b-versatile', stream: false });
  expect((chat[0]!.body!.messages as unknown[]).length).toBe(2);
  expect(JSON.stringify(chat[0]!.body)).toContain('Title: Two Sum');
  expect(JSON.stringify(chat[0]!.body)).not.toContain('PRIVATE NOTE');
  await answer.scrollIntoViewIfNeeded();
  await shot(page, '20-free-ai-answer');
});

test('page sample: saves a cleaned copy of a supported page and refuses assessment pages', async ({ context, extensionId }) => {
  // A stand-in page (not NextWave's real structure) holding everything the cleaner must remove.
  const page = `<!doctype html><html><head><title>Two Sum | Ravi Kumar</title>
    <meta name="csrf-token" content="s3cr3tvalue"><meta name="viewport" content="width=device-width">
    <link rel="stylesheet" href="/app.css?v=1"><style>.q{color:red}</style>
    <script>window.__SESSION__ = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8";</script></head>
    <body><!-- build abc -->
      <header data-testid="profile">Hi Ravi Kumar · ravi@example.com · 9876543210 <img src="/avatar/ravi.png?sig=xyz" alt="Ravi"></header>
      <main class="question-page" data-question-id="0d4c6a2e-6c6b-4f0e-9a7d-3c2b1a0f9e8d">
        <h1 class="q">Two Sum</h1><p>Return indices. Answer modulo 1000000007.</p>
        <a href="/practice/next?q_id=42&token=abc">Next</a>
        <select id="lang"><option value="PYTHON" selected>Python</option><option value="CPP">C++</option></select>
        <textarea id="notes">my private draft</textarea>
        <input id="search" value="typed text"><input type="hidden" name="csrf" value="csrf-123">
        <button onclick="steal()">Submit</button>
        <div id="host"></div>
        <iframe src="/editor?session=abc"></iframe>
      </main>
      <script>document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<b>inside</b>';</script>
    </body></html>`;
  await context.route('https://learning.ccbp.in/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: page }));
  const site = await context.newPage();
  await site.goto('https://learning.ccbp.in/practice/question?q_id=42&s_id=a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8');

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await site.bringToFront();
  await popup.reload();
  await expect(popup.getByText('NextWave', { exact: true })).toBeVisible();
  // Open by default on NextWave, the platform that needs samples most.
  await expect(popup.getByText('Help add NextWave support: save a page sample')).toBeVisible();
  await popup.getByLabel('What is on screen?').selectOption('after_accepted');
  await popup.getByLabel(/Words to hide/).fill('Ravi Kumar, Ravi');
  await popup.setViewportSize({ width: 360, height: 760 });
  await shot(popup, '14-page-sample');
  const [download] = await Promise.all([popup.waitForEvent('download'), popup.getByRole('button', { name: 'Save cleaned sample' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^konteycodey-sample-nextwave-after-accepted-\d{8}-\d{6}\.html$/);
  await expect(popup.getByText(/Saved konteycodey-sample-nextwave.*Open it and search for your name/)).toBeVisible();
  const html = readFileSync(await download.path(), 'utf8');

  // Kept: page structure, question text, ids, option values, a note of what is missing.
  expect(html).toContain('class="question-page"');
  expect(html).toContain('data-question-id="0d4c6a2e-6c6b-4f0e-9a7d-3c2b1a0f9e8d"');
  expect(html).toContain('Answer modulo 1000000007');
  expect(html).toContain('<option value="PYTHON"');
  expect(html).toContain('href="https://learning.ccbp.in/practice/next?q_id=42&amp;token=[hidden]"');
  expect(html).toContain('Page: https://learning.ccbp.in/practice/question?q_id=42&s_id=[token]');
  expect(html).toContain('Scenario: After an accepted (passed) submission');
  expect(html).toContain('Open shadow roots not copied: 1');
  expect(html).toContain('Frames not copied: https://learning.ccbp.in/editor?session=[hidden]');
  // Removed: personal data, secrets, scripts, styles, images, typed values, handlers, comments.
  for (const gone of ['Ravi', 'ravi@example.com', '9876543210', 's3cr3tvalue', 'csrf-123', 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8', '<script', '<style', '<link', '<iframe', 'avatar', 'typed text', 'my private draft', 'onclick', 'steal()', 'build abc', 'konteycodey-pill']) {
    expect(html, `sample should not contain ${gone}`).not.toContain(gone);
  }
  expect(html).toContain('Hi [hidden] · [email] · [phone]');
  expect(html).toContain('data-kc-removed="image"');
  expect(html).toMatch(/<head><meta charset="utf-8">/);

  // Exam and assessment pages are never copied.
  await site.goto('https://learning.ccbp.in/assessment/123');
  await popup.reload();
  await popup.getByRole('button', { name: 'Save cleaned sample' }).click();
  await expect(popup.getByText('This looks like an exam or assessment page, so konteyCodey will not copy it.')).toBeVisible();
});

test('study tools: a daily goal shows real progress in the popup and on the Overview', async ({ context, extensionId, dashboard }) => {
  const settings = await dashboard('#/settings');
  await expect(settings.getByRole('heading', { name: 'Daily goal and reminders' })).toBeVisible();
  // Reminders are off until the user turns them on (and Chrome grants notifications).
  await expect(settings.getByLabel(/Remind me once a day/)).not.toBeChecked();
  await settings.getByLabel('Questions a day').fill('2');
  await settings.getByLabel('Questions a day').press('Tab');
  // Text the number field cannot read is a typo: it shows the error and keeps the goal of 2.
  await settings.getByLabel('Questions a day').pressSequentially('e');
  await settings.getByLabel('Questions a day').press('Tab');
  await expect(settings.getByText(/A whole number from 1 to 50/)).toBeVisible();
  await settings.reload();
  await expect(settings.getByLabel('Questions a day')).toHaveValue('2');
  await settings.getByLabel('Active minutes a day').fill('3');
  await settings.getByLabel('Active minutes a day').press('Tab');
  await expect(settings.getByText(/A whole number from 5 to 600/)).toBeVisible();
  await settings.getByLabel('Active minutes a day').fill('');
  await settings.getByLabel('Active minutes a day').press('Tab');

  const add = async (title: string) => {
    const page = await dashboard('#/capture');
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Subject').selectOption('dsa');
    await page.getByRole('button', { name: 'Save question' }).first().click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.close();
  };
  await add('Valid Anagram');

  const overview = await dashboard('#/overview');
  const card = overview.getByRole('region', { name: 'Daily goal' });
  await expect(card.getByText('2 questions a day', { exact: false })).toBeVisible();
  await expect(card.getByRole('progressbar', { name: 'Questions today' })).toHaveAttribute('aria-valuenow', '1');
  await expect(card.getByText('Not met yet today.', { exact: false })).toBeVisible();
  await expect(card.getByText('Met on 0 of the last 7 days')).toBeVisible();

  await add('Group Anagrams');
  await overview.reload();
  await expect(card.getByText('Met today.', { exact: false })).toBeVisible();
  await expect(card.getByText('Met on 1 of the last 7 days')).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await shot(overview, '15-daily-goal');

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 360, height: 600 });
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const strip = popup.getByRole('region', { name: 'Daily goal' });
  await expect(strip.getByText('Daily goal met')).toBeVisible();
  await expect(strip.getByRole('progressbar', { name: 'Questions' })).toHaveAttribute('aria-valuenow', '2');
  await expect(strip.getByText('Practice streak:')).toContainText('1 day');
  await shot(popup, '16-popup-goal');
});

test('first-run setup: opens on install, saves each choice, then a checklist tracks what is left', async ({ context, dashboard }) => {
  // Installing the extension opens the setup page.
  await expect.poll(() => context.pages().some((p) => p.url().endsWith('/dashboard.html#/welcome'))).toBe(true);

  const page = await dashboard('#/welcome');
  await expect(page.getByRole('heading', { name: 'Welcome to konteyCodey' })).toBeVisible();
  await expect(page.getByText('never submits code', { exact: false })).toBeVisible();
  await expect(page.getByText('No analytics and no tracking', { exact: false })).toBeVisible();
  await shot(page, '17-welcome');
  await page.getByRole('button', { name: 'Start setup' }).click();

  await expect(page.getByRole('heading', { name: 'On question pages' })).toBeVisible();
  await expect(page.getByLabel(/Time my practice automatically/)).toBeChecked();
  await expect(page.getByLabel(/Ask me/)).toBeChecked();
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.getByRole('heading', { name: 'Your platform handles' })).toBeVisible();
  await page.getByLabel('LeetCode username').fill('ravi kumar');
  await expect(page.getByText('Handles have no spaces.')).toBeVisible();
  await page.getByLabel('LeetCode username').fill('ravi_codes');
  await page.getByLabel('LeetCode username').press('Tab');
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.getByRole('heading', { name: 'Daily goal' })).toBeVisible();
  await page.getByLabel('Questions a day').fill('3');
  await page.getByLabel('Questions a day').press('Tab');
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.getByRole('heading', { name: 'Last steps' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pin konteyCodey to the toolbar' })).toBeVisible();
  await page.getByRole('button', { name: 'Go to my dashboard' }).click();
  await expect(page).toHaveURL(/#\/overview$/);

  const checklist = page.getByRole('region', { name: 'Getting started' });
  await expect(checklist).toBeVisible();
  await expect(checklist.getByText('Add your LeetCode or Codeforces handle (done)')).toBeAttached();
  await expect(checklist.getByText('Set a daily goal (done)')).toBeAttached();
  await expect(checklist.getByText('Save your first question (to do)')).toBeAttached();
  await expect(checklist.getByText('Run the one-minute setup')).toHaveCount(0);
  await shot(page, '18-getting-started');

  await checklist.getByRole('button', { name: 'Hide' }).click();
  await expect(checklist).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Getting started' })).toHaveCount(0);

  // The handle chosen during setup is the one the Import page uses.
  const imports = await dashboard('#/import');
  await expect(imports.getByLabel('Username')).toHaveValue('ravi_codes');
});

test('platform stats: shows what LeetCode and Codeforces report, with source and fetch time', async ({ context, dashboard }) => {
  // Recorded responses (tests/fixtures), so the test never reaches the real platforms.
  const fx = (name: string) => readFileSync(`tests/fixtures/${name}`, 'utf8');
  await context.route('https://leetcode.com/graphql', (route) =>
    route.request().postData()?.includes('konteyCodeyProfile')
      ? route.fulfill({ contentType: 'application/json', body: fx('leetcode-profile.json') })
      : route.fulfill({ status: 503, body: 'blocked in tests' }),
  );
  await context.route('https://codeforces.com/api/**', (route) => {
    const url = route.request().url();
    if (url.includes('/user.info?handles=tourist')) return route.fulfill({ contentType: 'application/json', body: fx('codeforces-user-info.json') });
    if (url.includes('/user.rating?handle=tourist')) return route.fulfill({ contentType: 'application/json', body: fx('codeforces-user-rating.json') });
    return route.fulfill({ status: 503, body: 'blocked in tests' });
  });

  const page = await dashboard('#/stats');
  await expect(page.getByRole('region', { name: 'LeetCode' })).toContainText('Add your LeetCode username');
  await page.evaluate(() =>
    (globalThis as unknown as { chrome: { storage: { local: { set: (v: object) => Promise<void> } } } }).chrome.storage.local.set({
      'konteycodey.settings': { leetcodeUsername: 'example_user', codeforcesHandle: 'tourist' },
    }),
  );
  await page.reload();

  const lc = page.getByRole('region', { name: 'LeetCode' });
  await expect(lc.getByRole('heading', { name: 'LeetCode · example_user' })).toBeVisible();
  await expect(lc.getByText(/From LeetCode's public profile data .* fetched/)).toBeVisible();
  await expect(lc.getByText('716', { exact: true })).toBeVisible();
  await expect(lc.getByText('of 4,138 questions on LeetCode')).toBeVisible();
  await expect(lc.getByRole('progressbar', { name: 'Hard' })).toHaveAttribute('aria-valuenow', '157');
  await expect(lc.getByText('Top 0.9%')).toBeVisible();
  await expect(lc.getByText('In your konteyCodey library: 0 LeetCode questions, 0 solved.')).toBeVisible();

  const cf = page.getByRole('region', { name: 'Codeforces' });
  await expect(cf.getByText('3,408')).toBeVisible({ timeout: 10_000 });
  await expect(cf.getByText('legendary grandmaster')).toBeVisible();
  await expect(cf.getByText('4,009')).toBeVisible();
  // Personal fields Codeforces also returns are never shown or stored.
  await expect(page.getByText('Example City')).toHaveCount(0);
  await shot(page, '19-platform-stats');
  await cf.getByRole('button', { name: 'Show table' }).click();
  await expect(cf.getByRole('row')).toHaveCount(312);
  await expect(cf.getByRole('cell', { name: 'Codeforces Beta Round 2', exact: true })).toBeVisible();
});
