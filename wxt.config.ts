import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

import { thirdPartyNotices } from './build-tools/notices';

import { GITHUB_HOST_PERMISSIONS, PLATFORM_HOST_PERMISSIONS } from './src/platforms/hosts';
import { AI_OPTIONAL_HOST_PERMISSIONS } from './src/core/ai-providers';

export { PLATFORM_HOST_PERMISSIONS };

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
    // KC_SOURCEMAP=1 adds source maps, to see what a built file contains (never in releases).
    build: { sourcemap: process.env.KC_SOURCEMAP === '1' },
  }),
  hooks: {
    // Every copy of the extension carries its license and the bundled libraries' licenses.
    'build:publicAssets': (wxt, files) => {
      files.push({ absoluteSrc: path.join(wxt.config.root, 'LICENSE'), relativeDest: 'LICENSE.txt' });
      files.push({ contents: thirdPartyNotices(wxt.config.root), relativeDest: 'THIRD_PARTY_NOTICES.txt' });
    },
  },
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
    // AI: only for a local server (Ollama, LM Studio) or a custom address,
    // asked for one origin at a time when the user saves that address. The
    // free cloud providers and Anthropic allow extension origins and need
    // no permission.
    optional_host_permissions: [...GITHUB_HOST_PERMISSIONS, ...AI_OPTIONAL_HOST_PERMISSIONS],
    // Asked for only when the user turns on revision reminders in Settings.
    optional_permissions: ['notifications'],
    action: { default_title: 'konteyCodey' },
  },
});
