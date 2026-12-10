import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

// Every dashboard page, with real-shaped data, in both themes at desktop and phone width:
// no console errors, no uncaught errors, and nothing wider than the window.
test('every page renders cleanly in both themes, wide and narrow', async ({ context, dashboard }) => {
  test.setTimeout(240_000);
  const fx = (n: string) => readFileSync(`tests/fixtures/${n}`, 'utf8');
  await context.route('https://codeforces.com/api/**', (route) => {
    const url = route.request().url();
    if (url.includes('/user.status')) return route.fulfill({ contentType: 'application/json', body: fx('codeforces-user-status.json') });
    if (url.includes('/user.info')) return route.fulfill({ contentType: 'application/json', body: fx('codeforces-user-info.json') });
    if (url.includes('/user.rating')) return route.fulfill({ contentType: 'application/json', body: fx('codeforces-user-rating.json') });
    return route.fulfill({ status: 503, body: 'x' });
  });
  const problems: string[] = [];
  const page = await dashboard('#/import');
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()} @ ${page.url().split('#')[1]}: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => problems.push(`pageerror @ ${page.url().split('#')[1]}: ${e.message}`));
  await page.getByLabel('Handle', { exact: true }).fill('tourist');
  await page.getByRole('button', { name: 'Import all submissions' }).click();
  await expect(page.getByText(/imported|added|new question/i).first()).toBeVisible({ timeout: 30_000 });
  // A manual one with notes.
  await page.goto(page.url().split('#')[0] + '#/capture');
  await page.getByLabel('Title').fill('Binary Search on a very long title that keeps going to test wrapping across narrow layouts and cards');
  await page.getByLabel('Subject').selectOption('dsa');
  await page.getByRole('button', { name: 'Save question' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const detail = page.url().split('#')[1]!;
  await page.evaluate(() => (globalThis as unknown as { chrome: { storage: { local: { set: (v: object) => Promise<void> } } } }).chrome.storage.local.set({ 'konteycodey.settings': { codeforcesHandle: 'tourist', dailyGoalQuestions: 2, dailyGoalMinutes: 30, setupDone: true } }));

  const routes = ['/overview', '/questions', detail, '/capture', '/platforms', '/platforms/codeforces', '/subjects', '/topics', '/topics/dp', '/languages', '/difficulty', '/activity', '/analytics', '/stats', '/github', '/import', '/settings', '/welcome'];
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => localStorage.setItem('konteycodey.theme', t), theme);
    for (const width of [1360, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const r of routes) {
        await page.goto(page.url().split('#')[0] + '#' + r);
        await page.waitForTimeout(r === '/stats' ? 2600 : 500);
        const over = await page.evaluate(() => {
          const out: string[] = [];
          const vw = document.documentElement.clientWidth;
          if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrollWidth ${document.documentElement.scrollWidth} > ${vw}`);
          for (const el of Array.from(document.querySelectorAll('body *'))) {
            const b = el.getBoundingClientRect();
            if (b.width && b.right > vw + 1) {
              // skip things inside a horizontally scrollable container
              let p: Element | null = el.parentElement; let clipped = false;
              while (p) { const cs = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(cs.overflowX)) { clipped = true; break; } p = p.parentElement; }
              if (!clipped) out.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().slice(0, 60)} right=${Math.round(b.right)} text="${(el.textContent || '').trim().slice(0, 40)}"`);
            }
          }
          return out.slice(0, 4);
        });
        for (const o of over) problems.push(`overflow ${theme} ${width} ${r}: ${o}`);
      }
    }
  }
  // Narrow windows: the navigation sits behind a Menu button.
  await page.goto(page.url().split('#')[0] + '#/overview');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();

  expect([...new Set(problems)]).toEqual([]);
});
