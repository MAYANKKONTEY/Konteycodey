/**
 * The in-page pill: a small, dismissible status chip on tracked question
 * pages. Rendered in a closed shadow root with inline styles so it cannot
 * affect the page's layout or styles, and the page cannot restyle it.
 * Built with DOM APIs only (no innerHTML), so no page text is ever parsed.
 */
import { clock } from '../core/tracker';

export interface PillState {
  visible: boolean;
  activeSeconds: number;
  isActive: boolean;
  pausedReason: string | null;
  saved: { id: string; title: string } | null;
  busy: boolean;
  message: string | null;
}

export interface PillActions {
  onSave(): void;
  onOpen(id: string): void;
  onDismiss(): void;
}

const CSS = `
  :host { all: initial; }
  .pill { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; display: flex; align-items: center; gap: 8px;
    padding: 6px 6px 6px 10px; border-radius: 999px; background: #14151c; color: #e8e8f0; border: 1px solid #2a2c38;
    box-shadow: 0 6px 24px rgba(0,0,0,.35); font: 500 12px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif; }
  .brand { font-weight: 700; color: #a79cff; letter-spacing: -.01em; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #5b5e6e; }
  .dot.on { background: #3ecf8e; }
  .time { font-variant-numeric: tabular-nums; min-width: 34px; }
  button { all: unset; cursor: pointer; border-radius: 999px; padding: 4px 10px; font: 600 12px/1.2 system-ui, sans-serif; }
  .primary { background: #8f80ff; color: #0b0c11; }
  .primary:hover { background: #a79cff; }
  .ghost { color: #9a9cab; padding: 4px 7px; }
  .ghost:hover { color: #e8e8f0; }
  .msg { color: #9a9cab; max-width: 220px; }
  button:focus-visible { outline: 2px solid #a79cff; outline-offset: 2px; }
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
    this.box.className = 'pill';
    this.box.setAttribute('role', 'status');
    this.box.setAttribute('aria-label', 'konteyCodey');
    this.root.append(style, this.box);
  }

  render(s: PillState): void {
    if (!s.visible) {
      this.host.remove();
      return;
    }
    if (!this.host.isConnected) this.doc.documentElement.append(this.host);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
      const e = this.doc.createElement(tag);
      e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const brand = el('span', 'brand', 'kC');
    brand.title = 'konteyCodey';
    const dot = el('span', s.isActive ? 'dot on' : 'dot');
    dot.title = s.isActive ? 'Counting active time' : (PAUSE_LABELS[s.pausedReason ?? ''] ?? 'Paused');
    const time = el('span', 'time', clock(s.activeSeconds));
    time.title = 'Active time on this question (estimate)';
    const children: HTMLElement[] = [brand, dot, time];
    if (s.message) children.push(el('span', 'msg', s.message));
    if (s.saved) {
      const open = el('button', 'primary', 'Saved ✓ Open');
      open.title = `Open “${s.saved.title}” in konteyCodey`;
      const id = s.saved.id;
      open.addEventListener('click', () => this.actions.onOpen(id));
      children.push(open);
    } else {
      const save = el('button', 'primary', s.busy ? 'Opening…' : 'Save');
      save.title = 'Review and save this question in konteyCodey';
      save.addEventListener('click', () => this.actions.onSave());
      children.push(save);
    }
    const close = el('button', 'ghost', '×');
    close.title = 'Hide on this page';
    close.setAttribute('aria-label', 'Hide konteyCodey on this page');
    close.addEventListener('click', () => this.actions.onDismiss());
    children.push(close);
    this.box.replaceChildren(...children);
  }

  destroy(): void {
    this.host.remove();
  }
}
