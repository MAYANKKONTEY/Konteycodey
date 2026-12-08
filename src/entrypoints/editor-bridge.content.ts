import { PLATFORM_HOST_PERMISSIONS } from '../platforms/hosts';
import { BRIDGE_REQUEST, BRIDGE_RESPONSE, readEditor } from '../content/editor-reader';

/**
 * MAIN-world bridge: answers a read request from konteyCodey's isolated
 * content script with the editor's current code. It has no other behaviour
 * and never modifies the page.
 */
export default defineContentScript({
  matches: PLATFORM_HOST_PERMISSIONS,
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    window.addEventListener('message', (e: MessageEvent) => {
      if (e.source !== window) return;
      const data = e.data as { type?: unknown; nonce?: unknown } | null;
      if (!data || data.type !== BRIDGE_REQUEST || typeof data.nonce !== 'string') return;
      const result = readEditor(window as unknown as Record<string, unknown>, document);
      window.postMessage({ type: BRIDGE_RESPONSE, nonce: data.nonce, ...result }, window.location.origin);
    });
  },
});
