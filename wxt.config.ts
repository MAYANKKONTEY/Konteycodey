import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

/**
 * Host permissions are limited to the platforms konteyCodey supports.
 * They let the popup read the active tab's URL/title on those sites only
 * (no `tabs` permission, so unrelated browsing is never visible), and they
 * are the same origins the Phase 2+ content scripts will run on.
 */
export const PLATFORM_HOST_PERMISSIONS = [
  'https://learning.ccbp.in/*',
  'https://leetcode.com/*',
  'https://www.hackerrank.com/*',
  'https://www.codechef.com/*',
  'https://codeforces.com/*',
];

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'konteyCodey',
    short_name: 'konteyCodey',
    description: 'Solve. Track. Learn. Prove. Your personal coding practice tracker.',
    // unlimitedStorage: keeps the local-first IndexedDB library from being
    // evicted under storage pressure. It shows no install warning.
    permissions: ['unlimitedStorage'],
    host_permissions: PLATFORM_HOST_PERMISSIONS,
    action: { default_title: 'konteyCodey' },
  },
});
