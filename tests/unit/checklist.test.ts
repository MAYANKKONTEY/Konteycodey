import { describe, expect, it } from 'vitest';
import { checklistItems, type ChecklistState } from '../../src/core/checklist';

const fresh: ChecklistState = { pinned: false, questions: 0, hasHandle: false, hasGoal: false, githubConnected: false, backedUp: false };
const doneIds = (s: ChecklistState) => checklistItems(s).filter((i) => i.done).map((i) => i.id);

describe('getting-started checklist', () => {
  it('starts with nothing done and every item pointing somewhere useful', () => {
    const items = checklistItems(fresh);
    expect(items.map((i) => i.id)).toEqual(['pin', 'first', 'handles', 'goal', 'github', 'backup']);
    expect(doneIds(fresh)).toEqual([]);
    expect(items.filter((i) => i.id !== 'pin').every((i) => i.to?.startsWith('/'))).toBe(true);
  });

  it('ticks items only from real state', () => {
    expect(doneIds({ ...fresh, pinned: true, questions: 1, hasGoal: true })).toEqual(['pin', 'first', 'goal']);
    // A GitHub connection also counts as a backup.
    expect(doneIds({ ...fresh, githubConnected: true })).toEqual(['github', 'backup']);
    expect(doneIds({ ...fresh, backedUp: true })).toEqual(['backup']);
  });

  it('leaves out the pin item when Chrome cannot report it', () => {
    expect(checklistItems({ ...fresh, pinned: null }).some((i) => i.id === 'pin')).toBe(false);
  });
});
