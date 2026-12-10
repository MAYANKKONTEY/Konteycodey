/**
 * Isolated-world controller for one tab: detects question pages (URL only),
 * measures active time, reports heartbeats to the background worker and
 * hands page data to the capture form when the user clicks Save.
 *
 * It never reads keystrokes, form fields or page text: input listeners only
 * record that input happened. It never clicks, types or submits. The one
 * exception is NextWave's question header (title only), because its tab
 * title never names the question; see src/platforms/nextwave/dom.ts.
 */
import { newId } from '../core/identity';
import { pageKeyFor } from '../platforms/page-key';
export { pageKeyFor };
import type { ContentMessage, PageCapture, PageStatus, TrackerStatus } from '../core/messages';
import type { Settings } from '../core/settings';
import { ActiveTimer, looksLikeAssessment } from '../core/tracker';
import { detectFromUrl, type Detection } from '../platforms/registry';
import { suggestTitleFromTab } from '../platforms/tab-title';
import { readNextwaveHeader } from '../platforms/nextwave/dom';
import { BRIDGE_REQUEST, BRIDGE_RESPONSE, type EditorRead } from './editor-reader';

const HEARTBEAT_MS = 15_000;
const INPUT_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'scroll', 'touchstart'] as const;

interface Session {
  id: string;
  pageKey: string;
  detection: Detection;
  url: string;
  startedAt: string;
  trigger: 'auto' | 'manual';
  timer: ActiveTimer;
}

export interface PageTrackerHooks {
  send(message: ContentMessage): Promise<unknown>;
  onChange(): void;
}


export class PageTracker {
  private session: Session | null = null;
  private lastUrl: string | null = null;
  private dismissedUrl: string | null = null;
  saved: PageStatus['saved'] = null;

  constructor(
    private settings: Settings,
    private readonly hooks: PageTrackerHooks,
    private readonly win: Window = window,
  ) {}

  /** Wires DOM listeners; returns a cleanup function. */
  attach(): () => void {
    const doc = this.win.document;
    let lastMove = 0;
    const onInput = (e: Event) => {
      if (e.type === 'pointermove') {
        const t = Date.now();
        if (t - lastMove < 1000) return;
        lastMove = t;
      }
      this.session?.timer.input();
    };
    const onVisibility = () => {
      this.session?.timer.setVisible(doc.visibilityState === 'visible');
      if (doc.visibilityState === 'hidden') void this.heartbeat(false);
    };
    const onFocus = () => this.session?.timer.setFocused(true);
    const onBlur = () => this.session?.timer.setFocused(false);
    const onPageHide = () => void this.heartbeat(true);
    for (const t of INPUT_EVENTS) doc.addEventListener(t, onInput, { capture: true, passive: true });
    doc.addEventListener('visibilitychange', onVisibility);
    this.win.addEventListener('focus', onFocus);
    this.win.addEventListener('blur', onBlur);
    this.win.addEventListener('pagehide', onPageHide);
    const interval = this.win.setInterval(() => void this.heartbeat(false), HEARTBEAT_MS);
    return () => {
      for (const t of INPUT_EVENTS) doc.removeEventListener(t, onInput, { capture: true });
      doc.removeEventListener('visibilitychange', onVisibility);
      this.win.removeEventListener('focus', onFocus);
      this.win.removeEventListener('blur', onBlur);
      this.win.removeEventListener('pagehide', onPageHide);
      this.win.clearInterval(interval);
      void this.end();
    };
  }

  updateSettings(s: Settings): void {
    this.settings = s;
    if (!s.trackingEnabled && this.session?.trigger === 'auto') void this.end();
    if (s.trackingEnabled) void this.onUrlChange(true);
    this.hooks.onChange();
  }

  get detection(): Detection | null {
    return detectFromUrl(this.win.location.href);
  }

  get isAssessment(): boolean {
    return looksLikeAssessment(this.win.location.href);
  }

  get tracking(): boolean {
    return this.session !== null;
  }

  /** When the current session started (results before it, minus a margin, are history). */
  get sessionStartedAt(): string | null {
    return this.session?.startedAt ?? null;
  }

  get pillVisible(): boolean {
    return this.settings.showPagePill && this.session !== null && this.dismissedUrl !== this.win.location.href;
  }

  dismissPill(): void {
    this.dismissedUrl = this.win.location.href;
    this.hooks.onChange();
  }

  /** Called on load and on every SPA navigation. */
  async onUrlChange(force = false): Promise<void> {
    const href = this.win.location.href;
    if (!force && href === this.lastUrl) return;
    this.lastUrl = href;
    const d = this.detection;
    const key = d ? pageKeyFor(d) : null;
    if (this.session && this.session.pageKey === key) return; // same question, different tab of it
    if (this.session) await this.end();
    if (d && d.isQuestionPage && this.settings.trackingEnabled && !this.isAssessment) this.start(d, 'auto');
    await this.refreshSaved();
    this.hooks.onChange();
  }

  /** Starts tracking the current page on the user's request (popup). */
  async startManual(): Promise<TrackerStatus> {
    const d = this.detection;
    if (d && !this.session && !this.isAssessment) {
      this.start(d, 'manual');
      await this.refreshSaved();
      this.hooks.onChange();
    }
    return this.status();
  }

  async stopManual(): Promise<TrackerStatus> {
    await this.end();
    this.hooks.onChange();
    return this.status();
  }

  private start(d: Detection, trigger: Session['trigger']): void {
    const doc = this.win.document;
    this.session = {
      id: newId(),
      pageKey: pageKeyFor(d),
      detection: d,
      url: this.win.location.href,
      startedAt: new Date().toISOString(),
      trigger,
      timer: new ActiveTimer({
        inactivityMs: this.settings.inactivityMinutes * 60_000,
        visible: doc.visibilityState === 'visible',
        focused: doc.hasFocus(),
      }),
    };
  }

  private async end(): Promise<void> {
    if (!this.session) return;
    await this.heartbeat(true);
    this.session = null;
  }

  private pageTitle(d: Detection): string | null {
    // NextWave's tab title is the same on every page; the question header is the only place that names it.
    if (d.platformId === 'nextwave') return d.isQuestionPage ? readNextwaveHeader(this.win.document).title : null;
    const raw = this.win.document.title.trim();
    return suggestTitleFromTab(d.platformId, raw) ?? (raw || null);
  }

  private async heartbeat(ended: boolean): Promise<void> {
    const s = this.session;
    if (!s) return;
    if (ended) s.timer.stop();
    const snap = s.timer.snapshot();
    try {
      await this.hooks.send({
        type: 'session.heartbeat',
        session: {
          id: s.id,
          pageKey: s.pageKey,
          platformId: s.detection.platformId,
          url: s.detection.canonicalUrl,
          title: this.pageTitle(s.detection),
          startedAt: s.startedAt,
          activeSeconds: snap.activeSeconds,
          elapsedSeconds: snap.elapsedSeconds,
          ended,
          trigger: s.trigger,
        },
      });
    } catch {
      // Background asleep or extension reloaded; the next heartbeat carries the full total.
    }
  }

  async refreshSaved(): Promise<void> {
    const d = this.detection;
    if (!d) return;
    try {
      const res = (await this.hooks.send({ type: 'page.status', pageKey: pageKeyFor(d) })) as PageStatus | undefined;
      this.saved = res?.saved ?? null;
    } catch {
      this.saved = null;
    }
  }

  status(): TrackerStatus {
    const d = this.detection;
    const snap = this.session?.timer.snapshot();
    let blockedReason: string | null = null;
    if (this.isAssessment) blockedReason = 'This looks like an exam or assessment page, so konteyCodey stays off.';
    else if (!this.settings.trackingEnabled && !this.session) blockedReason = 'Time tracking is turned off in Settings.';
    return {
      tracking: this.session !== null,
      trigger: this.session?.trigger ?? null,
      activeSeconds: snap?.activeSeconds ?? 0,
      elapsedSeconds: snap?.elapsedSeconds ?? 0,
      isActive: snap?.isActive ?? false,
      pausedReason: snap?.pausedReason ?? null,
      blockedReason,
      isQuestionPage: d?.isQuestionPage ?? false,
    };
  }

  /** Asks the MAIN-world bridge for the editor's code (500 ms budget). */
  readEditor(timeoutMs = 500): Promise<EditorRead> {
    const nonce = newId();
    return new Promise((resolve) => {
      const done = (r: EditorRead) => {
        this.win.removeEventListener('message', onMessage);
        this.win.clearTimeout(timer);
        resolve(r);
      };
      const onMessage = (e: MessageEvent) => {
        const data = e.data as Partial<EditorRead> & { type?: unknown; nonce?: unknown };
        if (e.source !== this.win || !data || data.type !== BRIDGE_RESPONSE || data.nonce !== nonce) return;
        done({
          code: typeof data.code === 'string' ? data.code : null,
          language: typeof data.language === 'string' ? data.language : null,
          editor: data.editor === 'monaco' || data.editor === 'codemirror5' || data.editor === 'ace' ? data.editor : null,
        });
      };
      const timer = this.win.setTimeout(() => done({ code: null, language: null, editor: null }), timeoutMs);
      this.win.addEventListener('message', onMessage);
      this.win.postMessage({ type: BRIDGE_REQUEST, nonce }, this.win.location.origin);
    });
  }

  /** Collects what the capture form should be pre-filled with. */
  async collectCapture(): Promise<PageCapture> {
    const d = this.detection;
    const editor = this.isAssessment ? { code: null, language: null, editor: null } : await this.readEditor();
    return {
      url: this.win.location.href,
      title: d ? this.pageTitle(d) : this.win.document.title || null,
      code: editor.code,
      language: editor.language,
      editor: editor.editor,
    };
  }
}
