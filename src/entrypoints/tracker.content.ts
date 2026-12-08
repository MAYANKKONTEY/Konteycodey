import type { ContentMessage, TrackerStatus } from '../core/messages';
import { TabMessageSchema } from '../core/messages';
import { loadSettings, onSettingsChanged } from '../core/settings';
import { PageTracker } from '../content/page-tracker';
import { Pill } from '../content/pill';
import { PLATFORM_HOST_PERMISSIONS } from '../platforms/hosts';

/**
 * Isolated-world content script on the supported platforms only.
 * See src/content/page-tracker.ts for what it does and does not do.
 */
export default defineContentScript({
  matches: PLATFORM_HOST_PERMISSIONS,
  runAt: 'document_idle',
  async main(ctx) {
    const settings = await loadSettings();
    let busy = false;
    let message: string | null = null;

    const send = (m: ContentMessage) => browser.runtime.sendMessage(m);
    const tracker = new PageTracker(settings, { send, onChange: () => render() });

    const pill = new Pill(document, {
      onSave: () => void capture(),
      onOpen: (questionId) => void send({ type: 'open.question', questionId }),
      onDismiss: () => tracker.dismissPill(),
    });

    function render() {
      const st = tracker.status();
      pill.render({
        visible: tracker.pillVisible,
        activeSeconds: st.activeSeconds,
        isActive: st.isActive,
        pausedReason: st.pausedReason,
        saved: tracker.saved,
        busy,
        message,
      });
    }

    async function capture(): Promise<{ draftId: string | null }> {
      if (busy) return { draftId: null };
      busy = true;
      message = null;
      render();
      try {
        const res = (await send({ type: 'capture.page', capture: await tracker.collectCapture() })) as { draftId?: string } | undefined;
        return { draftId: res?.draftId ?? null };
      } catch {
        message = 'konteyCodey was updated. Reload this page.';
        return { draftId: null };
      } finally {
        busy = false;
        render();
      }
    }

    const detach = tracker.attach();
    ctx.onInvalidated(() => {
      detach();
      pill.destroy();
    });
    const offSettings = onSettingsChanged((s) => tracker.updateSettings(s));
    ctx.onInvalidated(offSettings);
    ctx.addEventListener(window, 'wxt:locationchange', () => void tracker.onUrlChange());
    ctx.setInterval(render, 1000);
    // Re-check "saved" state when the user returns to the tab (they may have saved it meanwhile).
    ctx.addEventListener(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible') void tracker.refreshSaved().then(render);
    });

    browser.runtime.onMessage.addListener((raw: unknown, _sender, sendResponse: (r: unknown) => void) => {
      const parsed = TabMessageSchema.safeParse(raw);
      if (!parsed.success) return false;
      const reply = (p: Promise<unknown> | unknown) => {
        void Promise.resolve(p).then(sendResponse, () => sendResponse(null));
        return true;
      };
      switch (parsed.data.type) {
        case 'tracker.get':
          return reply(tracker.status() satisfies TrackerStatus);
        case 'tracker.start':
          return reply(tracker.startManual());
        case 'tracker.stop':
          return reply(tracker.stopManual());
        case 'capture.request':
          return reply(capture());
      }
    });

    await tracker.onUrlChange(true);
  },
});
