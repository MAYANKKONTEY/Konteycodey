import type { ContentMessage, TrackerStatus } from '../core/messages';
import { TabMessageSchema } from '../core/messages';
import { loadSettings, onSettingsChanged } from '../core/settings';
import { languageName, STATUS_LABELS, type SubmissionStatus } from '../core/taxonomy';
import { PageTracker } from '../content/page-tracker';
import { Pill, type PillResult } from '../content/pill';
import type { PageInfo, SaveResult, SubmissionCheck } from '../background/page-intel';
import { PLATFORM_HOST_PERMISSIONS } from '../platforms/hosts';
import { detectFromUrl } from '../platforms/registry';
import { buildPageSample } from '../content/page-sample';

/** How often results are checked while the tab is visible (the background caches for 20 s). */
const CHECK_MS = 30_000;
const GOOD: readonly SubmissionStatus[] = ['accepted'];
const NEUTRAL: readonly SubmissionStatus[] = ['unknown', 'attempted', 'partially_accepted'];

/**
 * Isolated-world content script on the supported platforms only.
 * See src/content/page-tracker.ts for what it does and does not do. It
 * never clicks, types or submits anything on the page.
 */
export default defineContentScript({
  matches: PLATFORM_HOST_PERMISSIONS,
  runAt: 'document_idle',
  async main(ctx) {
    const settings = await loadSettings();
    let busy = false;
    let message: string | null = null;
    let info: PageInfo | null = null;
    let check: SubmissionCheck | null = null;
    let expanded = true;
    let autoSaveTried = false;

    const send = (m: ContentMessage) => browser.runtime.sendMessage(m);
    const tracker = new PageTracker(settings, { send, onChange: () => render() });

    const pill = new Pill(document, {
      onReview: () => void review(),
      onSave: () => void save(false),
      onOpen: (questionId) => void send({ type: 'open.question', questionId }),
      onDismiss: () => tracker.dismissPill(),
      onToggle: () => {
        expanded = !expanded;
        render();
      },
    });

    function resultView(): PillResult | null {
      if (check?.judging) return { text: 'Judging your submission…', tone: 'neutral' };
      const l = check?.latest;
      if (!l) {
        if (check?.supported && check.coverage === 'accepted_only') return { text: 'Waiting for an Accepted submission (LeetCode shows only accepted ones)', tone: 'neutral' };
        return null;
      }
      const bits = [STATUS_LABELS[l.status], l.language ? languageName(l.language) : null, l.runtimeMs !== null ? `${l.runtimeMs} ms` : null];
      if (check!.count > 1) bits.push(`${check!.count} submissions`);
      return { text: bits.filter(Boolean).join(' · '), tone: GOOD.includes(l.status) ? 'good' : NEUTRAL.includes(l.status) ? 'neutral' : 'bad' };
    }

    function captureStatus(): string {
      if (tracker.saved) return 'Saved in your library' + (check?.recorded ? ` · ${check.recorded} result${check.recorded === 1 ? '' : 's'} added` : '');
      if (info?.captureMode === 'automatic' && info.detection.supported) return 'Not saved yet · saves automatically when Accepted is detected';
      if (info && !info.detection.supported && info.detection.reason) return `Not saved yet · ${info.detection.reason}`;
      return 'Not saved yet';
    }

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
        info: info ? { title: info.title, platform: info.platform, difficulty: info.difficulty, subject: info.subject } : null,
        result: resultView(),
        language: check?.latest?.language ? languageName(check.latest.language) : null,
        captureStatus: captureStatus(),
        expanded,
      });
    }

    async function loadInfo() {
      try {
        info = ((await send({ type: 'page.info', tabTitle: document.title || null })) as PageInfo | null) ?? null;
        if (info?.saved) tracker.saved = info.saved;
      } catch {
        info = null;
      }
      render();
    }

    async function runCheck() {
      const startedAt = tracker.sessionStartedAt;
      if (!startedAt || !info?.detection.supported || document.visibilityState !== 'visible') return;
      try {
        const res = (await send({ type: 'submission.check', startedAt })) as SubmissionCheck | null;
        if (!res) return;
        check = res;
        if (res.saved) tracker.saved = res.saved;
        if (res.shouldAutoSave && !autoSaveTried) {
          autoSaveTried = true;
          await save(true);
        }
      } catch {
        // The platform did not answer; the next check tries again.
      }
      render();
    }

    async function review(): Promise<{ draftId: string | null }> {
      if (busy) return { draftId: null };
      busy = true;
      message = null;
      render();
      try {
        const res = (await send({ type: 'capture.page', capture: await tracker.collectCapture(), startedAt: tracker.sessionStartedAt })) as
          | { draftId?: string }
          | undefined;
        return { draftId: res?.draftId ?? null };
      } catch {
        message = 'konteyCodey was updated. Reload this page.';
        return { draftId: null };
      } finally {
        busy = false;
        render();
      }
    }

    async function save(auto: boolean) {
      if (busy) return;
      busy = true;
      message = null;
      render();
      try {
        const res = (await send({ type: 'capture.save', capture: await tracker.collectCapture(), startedAt: tracker.sessionStartedAt, auto })) as
          | SaveResult
          | undefined;
        if (!res) message = 'Could not save. Try Review.';
        else if ('saved' in res) {
          tracker.saved = res.saved;
          message = res.created ? (auto ? 'Saved automatically after an Accepted result.' : 'Saved.') : null;
        } else {
          message = res.draftId ? `Finish in the form: ${res.needsReview}` : `Not saved automatically: ${res.needsReview} Use Review.`;
        }
      } catch {
        message = 'konteyCodey was updated. Reload this page.';
      } finally {
        busy = false;
        render();
      }
    }

    async function onPageChange() {
      const before = tracker.sessionStartedAt;
      await tracker.onUrlChange();
      // Same question, another tab of it (e.g. /description → /submissions): keep the card as it is.
      if (before !== null && tracker.sessionStartedAt === before) return;
      info = null;
      check = null;
      message = null;
      expanded = true;
      autoSaveTried = false;
      render();
      if (tracker.tracking) {
        await loadInfo();
        void runCheck();
      }
    }

    const detach = tracker.attach();
    ctx.onInvalidated(() => {
      detach();
      pill.destroy();
    });
    const offSettings = onSettingsChanged((s) => {
      tracker.updateSettings(s);
      void loadInfo();
    });
    ctx.onInvalidated(offSettings);
    ctx.addEventListener(window, 'wxt:locationchange', () => void onPageChange());
    ctx.setInterval(render, 1000);
    ctx.setInterval(() => void runCheck(), CHECK_MS);
    // Back on the tab: the question may have been saved meanwhile, or a result may be in.
    ctx.addEventListener(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible') void tracker.refreshSaved().then(() => runCheck()).then(render);
    });

    browser.runtime.onMessage.addListener((raw: unknown, _sender, sendResponse: (r: unknown) => void) => {
      const parsed = TabMessageSchema.safeParse(raw);
      if (!parsed.success) return false;
      const reply = (p: Promise<unknown> | unknown) => {
        void Promise.resolve(p).then(sendResponse, () => sendResponse(null));
        return true;
      };
      const status = (): TrackerStatus => {
        const l = check?.latest ?? null;
        return {
          ...tracker.status(),
          page: info ? { title: info.title, platform: info.platform, difficulty: info.difficulty, subject: info.subject } : null,
          result: l ? { status: l.status, verdict: l.verdict, language: l.language, runtimeMs: l.runtimeMs } : null,
          judging: check?.judging ?? false,
          detectionNote: info && !info.detection.supported ? info.detection.reason : null,
          captureMode: info?.captureMode,
          saved: tracker.saved,
        };
      };
      switch (parsed.data.type) {
        case 'tracker.get':
          return reply(status());
        case 'tracker.start':
          return reply(
            tracker.startManual().then(async () => {
              await loadInfo();
              void runCheck();
              return status();
            }),
          );
        case 'tracker.stop':
          return reply(tracker.stopManual().then(status));
        case 'capture.request':
          return reply(review());
        case 'sample.build':
          return reply(
            buildPageSample(document, {
              platformId: detectFromUrl(location.href)?.platformId ?? 'other',
              scenario: parsed.data.scenario,
              hideWords: parsed.data.hideWords,
              extensionVersion: browser.runtime.getManifest().version,
            }),
          );
      }
    });

    await tracker.onUrlChange(true);
    if (tracker.tracking) {
      await loadInfo();
      void runCheck();
    }
  },
});
