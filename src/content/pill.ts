/**
 * The in-page card (PRD §12 "Capture confirmation"): "Question detected:
 * Two Sum" with platform, subject, difficulty, language and capture status,
 * plus Review / Save / Dismiss. It collapses to a small timer pill.
 *
 * Rendered in a closed shadow root with inline styles so it cannot affect
 * the page's layout or styles, and the page cannot restyle it. Built with
 * DOM APIs only (no innerHTML), so no page text is ever parsed as HTML.
 */
import { clock } from '../core/tracker';

export interface PillInfo {
  title: string | null;
  platform: string;
  difficulty: string | null;
  subject: string | null;
}

export interface PillResult {
  /** e.g. "Accepted · Python · 218 ms" */
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

export interface PillState {
  visible: boolean;
  activeSeconds: number;
  isActive: boolean;
  pausedReason: string | null;
  saved: { id: string; title: string } | null;
  busy: boolean;
  message: string | null;
  info: PillInfo | null;
  result: PillResult | null;
  language: string | null;
  /** One line about capture: "Not saved yet", "Saved", "Saves automatically when Accepted is detected"… */
  captureStatus: string | null;
  expanded: boolean;
}

export interface PillActions {
  onReview(): void;
  onSave(): void;
  onOpen(id: string): void;
  onDismiss(): void;
  onToggle(): void;
}

const CSS = `
  :host { all: initial; }
  .wrap { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
    font: 500 12px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; color: #ffedd8; }
  .card, .pill { background: #24170a; border: 1px solid #3d2914; box-shadow: 0 10px 30px -10px rgba(0,0,0,.55), 0 0 0 1px rgba(255,123,0,.06); }
  .card { width: 288px; border-radius: 18px; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
  .head { display: flex; align-items: flex-start; gap: 8px; }
  .title { flex: 1; font-weight: 600; font-size: 13px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .meta { color: #bc8a5f; }
  .row { display: flex; align-items: center; gap: 6px; color: #e7bc91; }
  .tag { width: 8px; height: 8px; border-radius: 50%; flex: none; background: #6f4518; }
  .tag.good { background: #7bd88f; }
  .tag.bad { background: #ff7a6b; }
  .actions { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
  .spacer { flex: 1; }
  .pill { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 10px; border-radius: 999px; }
  .brand { font-weight: 700; color: #ffa200; letter-spacing: -.01em; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #6f4518; }
  .dot.on { background: #7bd88f; box-shadow: 0 0 0 3px rgba(123,216,143,.18); }
  .time { font-variant-numeric: tabular-nums; min-width: 34px; }
  button { all: unset; cursor: pointer; border-radius: 999px; padding: 4px 10px; font: 600 12px/1.2 system-ui, sans-serif; }
  .primary { background: linear-gradient(100deg, #ff7b00, #ffaa00); color: #2a1603; }
  .primary:hover { filter: brightness(1.06); }
  .secondary { border: 1px solid #5a3b1a; color: #ffedd8; padding: 3px 9px; }
  .secondary:hover { border-color: #ffa200; }
  .ghost { color: #bc8a5f; padding: 4px 7px; }
  .ghost:hover { color: #ffedd8; }
  .msg { color: #bc8a5f; }
  button:focus-visible { outline: 2px solid #ffa200; outline-offset: 2px; }
  button[disabled] { opacity: .6; cursor: default; }
`;

const PAUSE_LABELS: Record<string, string> = {
  hidden: 'Paused: tab hidden',
  unfocused: 'Paused: window not focused',
  inactive: 'Paused: no activity',
  stopped: 'Stopped',
};

export class Pill {
  private readonly host: HTMLElement;
  private readonly root: ShadowRoot;
  private readonly box: HTMLDivElement;

  constructor(
    private readonly doc: Document,
    private readonly actions: PillActions,
  ) {
    this.host = doc.createElement('konteycodey-pill');
    this.root = this.host.attachShadow({ mode: 'closed' });
    const style = doc.createElement('style');
    style.textContent = CSS;
    this.box = doc.createElement('div');
    this.box.className = 'wrap';
    this.box.setAttribute('role', 'status');
    this.box.setAttribute('aria-label', 'konteyCodey');
    this.root.append(style, this.box);
  }

  private el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
    const e = this.doc.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  private button(label: string, cls: string, title: string, onClick: () => void, disabled = false): HTMLButtonElement {
    const b = this.el('button', cls, label);
    b.title = title;
    if (disabled) b.setAttribute('disabled', '');
    b.addEventListener('click', () => {
      if (!disabled) onClick();
    });
    return b;
  }

  render(s: PillState): void {
    if (!s.visible) {
      this.host.remove();
      return;
    }
    if (!this.host.isConnected) this.doc.documentElement.append(this.host);
    const parts: HTMLElement[] = [];
    if (s.expanded) parts.push(this.card(s));
    parts.push(this.pill(s));
    this.box.replaceChildren(...parts);
  }

  private card(s: PillState): HTMLElement {
    const card = this.el('div', 'card');
    card.setAttribute('aria-label', 'Question detected');
    const head = this.el('div', 'head');
    head.append(this.el('div', 'title', s.info?.title ? `Question detected: ${s.info.title}` : 'Question detected'));
    head.append(this.button('–', 'ghost', 'Collapse', () => this.actions.onToggle()));
    card.append(head);

    const meta = [s.info?.platform, s.info?.subject, s.info?.difficulty, s.language].filter(Boolean).join(' · ');
    if (meta) card.append(this.el('div', 'meta', meta));

    if (s.result) {
      const row = this.el('div', 'row');
      const tag = this.el('span', `tag ${s.result.tone}`);
      tag.setAttribute('aria-hidden', 'true');
      row.append(tag, this.el('span', '', `${s.result.tone === 'good' ? '✓ ' : s.result.tone === 'bad' ? '✕ ' : ''}${s.result.text}`));
      card.append(row);
    }
    if (s.captureStatus) card.append(this.el('div', 'meta', s.captureStatus));
    if (s.message) card.append(this.el('div', 'msg', s.message));

    const actions = this.el('div', 'actions');
    if (s.saved) {
      const id = s.saved.id;
      actions.append(this.button('Open', 'primary', `Open “${s.saved.title}” in konteyCodey`, () => this.actions.onOpen(id)));
    } else {
      actions.append(this.button('Review', 'secondary', 'Review and edit in the capture form before saving', () => this.actions.onReview(), s.busy));
      actions.append(this.button(s.busy ? 'Saving…' : 'Save', 'primary', 'Save this question now', () => this.actions.onSave(), s.busy));
    }
    actions.append(this.el('span', 'spacer'));
    const dismiss = this.button('Dismiss', 'ghost', 'Hide konteyCodey on this page', () => this.actions.onDismiss());
    dismiss.setAttribute('aria-label', 'Hide konteyCodey on this page');
    actions.append(dismiss);
    card.append(actions);
    return card;
  }

  private pill(s: PillState): HTMLElement {
    const pill = this.el('div', 'pill');
    const brand = this.el('span', 'brand', 'kC');
    brand.title = 'konteyCodey';
    const dot = this.el('span', s.isActive ? 'dot on' : 'dot');
    dot.title = s.isActive ? 'Counting active time' : (PAUSE_LABELS[s.pausedReason ?? ''] ?? 'Paused');
    const time = this.el('span', 'time', clock(s.activeSeconds));
    time.title = 'Active time on this question (an estimate)';
    pill.append(brand, dot, time);
    if (!s.expanded) {
      if (s.saved) {
        const id = s.saved.id;
        pill.append(this.button('Saved ✓ Open', 'primary', `Open “${s.saved.title}” in konteyCodey`, () => this.actions.onOpen(id)));
      } else {
        pill.append(this.button(s.busy ? 'Saving…' : 'Save', 'primary', 'Save this question now', () => this.actions.onSave(), s.busy));
      }
      pill.append(this.button('Details', 'ghost', 'Show details', () => this.actions.onToggle()));
    }
    const close = this.button('×', 'ghost', 'Hide on this page', () => this.actions.onDismiss());
    close.setAttribute('aria-label', 'Hide konteyCodey on this page');
    pill.append(close);
    return pill;
  }

  destroy(): void {
    this.host.remove();
  }
}
