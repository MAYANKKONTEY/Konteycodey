/**
 * "Getting started" checklist on the Overview. Every item is worked out
 * from real state (the library, settings, GitHub connection, Chrome's
 * toolbar), never ticked by hand.
 */
export interface ChecklistState {
  /** From chrome.action.getUserSettings(); null when Chrome cannot say. */
  pinned: boolean | null;
  questions: number;
  hasHandle: boolean;
  hasGoal: boolean;
  githubConnected: boolean;
  backedUp: boolean;
}

export interface ChecklistItem {
  id: 'pin' | 'first' | 'handles' | 'goal' | 'github' | 'backup';
  label: string;
  done: boolean;
  /** Where to do it (dashboard hash path), or null when it happens in Chrome itself. */
  to: string | null;
  hint: string;
}

export function checklistItems(s: ChecklistState): ChecklistItem[] {
  const items: ChecklistItem[] = [
    {
      id: 'first',
      label: 'Save your first question',
      done: s.questions > 0,
      to: '/capture',
      hint: 'Open a question on NextWave or another supported platform and use the card on the page, or add one by hand.',
    },
    {
      id: 'handles',
      label: 'Add your LeetCode or Codeforces handle',
      done: s.hasHandle,
      to: '/import',
      hint: 'Imports your public history and lets konteyCodey see your submission results.',
    },
    {
      id: 'goal',
      label: 'Set a daily goal',
      done: s.hasGoal,
      to: '/settings',
      hint: 'Questions or active minutes per day, with an optional reminder.',
    },
    {
      id: 'github',
      label: 'Connect GitHub',
      done: s.githubConnected,
      to: '/github',
      hint: 'Publishes your solutions and notes to your own repository and keeps a copy off this computer.',
    },
    {
      id: 'backup',
      label: 'Keep a backup',
      done: s.backedUp || s.githubConnected,
      to: '/settings',
      hint: 'Uninstalling the extension deletes the library in this browser. Export a backup file, or connect GitHub.',
    },
  ];
  if (s.pinned !== null) {
    items.unshift({
      id: 'pin',
      label: 'Pin konteyCodey to the toolbar',
      done: s.pinned,
      to: null,
      hint: "Click Chrome's puzzle-piece Extensions button, then the pin next to konteyCodey.",
    });
  }
  return items;
}
