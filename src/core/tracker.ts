/**
 * Active-time measurement (PRD §6). Pure and clock-injected so every rule is
 * unit-tested without a browser.
 *
 * Time counts as active only while ALL of these hold:
 * - the page is visible (not a background tab, not minimised);
 * - the window has focus;
 * - the user gave input (key, pointer, scroll) within the inactivity window.
 *
 * Reading without input still counts until the inactivity window runs out,
 * then stops exactly at `lastInput + inactivityMs`, so a long pause (or a
 * laptop sleeping with the tab open) never inflates the total.
 */
export interface TimerSnapshot {
  activeSeconds: number;
  elapsedSeconds: number;
  /** True when time is accruing right now. */
  isActive: boolean;
  /** Why time is not accruing, for the UI. */
  pausedReason: 'hidden' | 'unfocused' | 'inactive' | 'stopped' | null;
}

export class ActiveTimer {
  private activeMs = 0;
  private readonly startedAt: number;
  private lastTick: number;
  private lastInput: number;
  private visible: boolean;
  private focused: boolean;
  private stopped = false;
  private stoppedAt: number | null = null;

  constructor(
    private readonly opts: { inactivityMs: number; now?: () => number; visible?: boolean; focused?: boolean },
  ) {
    const t = this.now();
    this.startedAt = t;
    this.lastTick = t;
    this.lastInput = t;
    this.visible = opts.visible ?? true;
    this.focused = opts.focused ?? true;
  }

  private now(): number {
    return this.opts.now ? this.opts.now() : Date.now();
  }

  /** Credits time since the last tick, applying the rules above. */
  private advance(): void {
    const t = this.now();
    if (!this.stopped && this.visible && this.focused) {
      const until = Math.min(t, this.lastInput + this.opts.inactivityMs);
      if (until > this.lastTick) this.activeMs += until - this.lastTick;
    }
    this.lastTick = t;
  }

  setVisible(visible: boolean): void {
    this.advance();
    this.visible = visible;
    // Coming back to a tab counts as interaction.
    if (visible) this.lastInput = this.now();
  }

  setFocused(focused: boolean): void {
    this.advance();
    this.focused = focused;
    if (focused) this.lastInput = this.now();
  }

  /** Records user input (keydown, pointer, scroll, wheel). */
  input(): void {
    this.advance();
    this.lastInput = this.now();
  }

  stop(): void {
    this.advance();
    this.stopped = true;
    this.stoppedAt = this.now();
  }

  snapshot(): TimerSnapshot {
    this.advance();
    const t = this.stoppedAt ?? this.now();
    const inactive = t - this.lastInput >= this.opts.inactivityMs;
    const pausedReason = this.stopped
      ? 'stopped'
      : !this.visible
        ? 'hidden'
        : !this.focused
          ? 'unfocused'
          : inactive
            ? 'inactive'
            : null;
    return {
      activeSeconds: Math.floor(this.activeMs / 1000),
      elapsedSeconds: Math.max(0, Math.floor((t - this.startedAt) / 1000)),
      isActive: pausedReason === null,
      pausedReason,
    };
  }
}

/** Format seconds as m:ss or h:mm:ss for a live clock. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * Conservative guard: never track or show UI on pages that look like
 * exams, assessments or proctored tests. Matches whole path/query words
 * only. This is a safety default, not knowledge of any platform's routes.
 */
export function looksLikeAssessment(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const text = `${url.pathname} ${url.search}`.toLowerCase();
  return /(^|[^a-z])(exam|exams|assessment|assessments|proctor|proctored|proctoring|mock-test|placement-test|online-test)([^a-z]|$)/.test(
    text,
  );
}
