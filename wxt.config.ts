import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

import { GITHUB_HOST_PERMISSIONS, PLATFORM_HOST_PERMISSIONS } from './src/platforms/hosts';

export { PLATFORM_HOST_PERMISSIONS };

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
    // - unlimitedStorage: keeps the local-first library from being evicted.
    // - storage: non-secret preferences that content scripts must read.
    // - alarms: retries the GitHub sync queue after a failure or offline spell.
    // None of these shows an install warning.
    permissions: ['unlimitedStorage', 'storage', 'alarms'],
    // Only the supported platforms: the popup can read the URL/title of
    // these tabs only, and content scripts run only there.
    host_permissions: PLATFORM_HOST_PERMISSIONS,
    // GitHub access is requested when the user connects, not at install.
    optional_host_permissions: GITHUB_HOST_PERMISSIONS,
    action: { default_title: 'konteyCodey' },
  },
});
