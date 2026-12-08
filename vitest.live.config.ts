import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

/**
 * Live tests against real services. They write to GitHub, so they only run
 * when KC_LIVE_REPO is set: `KC_LIVE_REPO=owner/repo KC_LIVE_TOKEN=… npm run test:live`.
 */
export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/live/**/*.live.test.ts'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
