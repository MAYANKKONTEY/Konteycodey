import { test as base, chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const EXTENSION_PATH = path.resolve(import.meta.dirname, '../../.output/chrome-mv3');

/** Loads the built extension into a fresh Chromium profile (run `npm run build` first). */
export const test = base.extend<{ context: BrowserContext; extensionId: string; dashboard: (hash?: string) => Promise<Page> }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'kc-e2e-')), {
      channel: 'chromium',
      headless: !process.env.HEADED,
      deviceScaleFactor: process.env.SCREENSHOTS ? 2 : 1,
      viewport: { width: 1360, height: 900 },
      args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    });
    // No test may reach a real platform, GitHub or an AI provider: anything not routed by the test itself fails fast.
    await context.route(/^https:\/\/([a-z0-9-]+\.)*(leetcode\.com|hackerrank\.com|codechef\.com|codeforces\.com|ccbp\.in|github\.com|anthropic\.com|groq\.com|googleapis\.com|openrouter\.ai)\//, (route) =>
      route.fulfill({ status: 503, contentType: 'text/plain', body: 'blocked in tests' }),
    );
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent('serviceworker');
    await use(new URL(worker.url()).host);
  },
  dashboard: async ({ context, extensionId }, use) => {
    await use(async (hash = '#/questions') => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/dashboard.html${hash}`);
      return page;
    });
  },
});

export const expect = test.expect;
