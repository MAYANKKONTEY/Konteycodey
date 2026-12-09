import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { REMINDER_ALARM, runReminder, scheduleReminder } from '../../src/background/reminders';
import { saveSettings, loadSettings } from '../../src/core/settings';
import { loadRecentActivity } from '../../src/db/activity';
import { db } from '../../src/db/database';
import { createQuestion } from '../../src/db/questions';
import { draft } from './helpers';

const NOW = new Date(2026, 11, 9, 19, 0, 5);
let granted = true;

beforeEach(async () => {
  fakeBrowser.reset();
  await Promise.all(db.tables.map((t) => t.clear()));
  granted = true;
  // The fake browser has no permissions API; the reminder only asks whether it holds "notifications".
  (fakeBrowser as unknown as { permissions: object }).permissions = { contains: vi.fn(async () => granted) };
});

afterEach(() => vi.restoreAllMocks());

async function dueQuestion() {
  await createQuestion(draft({ title: 'Kadane', platformId: 'leetcode', status: 'accepted', revisionStatus: 'needs_revision' }), new Date(2026, 11, 1, 12));
}

describe('revision reminder', () => {
  it('stays off until the user turns it on and grants the permission', async () => {
    await dueQuestion();
    const create = vi.spyOn(fakeBrowser.notifications, 'create');
    expect(await runReminder({ now: NOW })).toBe('off');
    expect(await scheduleReminder(await loadSettings(), NOW)).toBeNull();

    await saveSettings({ revisionReminders: true });
    granted = false;
    expect(await runReminder({ now: NOW })).toBe('off');
    expect(await scheduleReminder(await loadSettings(), NOW)).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('schedules the next reminder at the chosen hour', async () => {
    await saveSettings({ revisionReminders: true, reminderHour: 8 });
    const when = await scheduleReminder(await loadSettings(), NOW);
    expect(when).toBe(new Date(2026, 11, 10, 8, 0).getTime());
    expect((await fakeBrowser.alarms.get(REMINDER_ALARM))?.scheduledTime).toBe(when);
  });

  it('shows one notification a day naming what is due', async () => {
    await dueQuestion();
    await saveSettings({ revisionReminders: true, dailyGoalQuestions: 2 });
    const create = vi.spyOn(fakeBrowser.notifications, 'create');

    expect(await runReminder({ now: NOW })).toBe('shown');
    expect(create).toHaveBeenCalledTimes(1);
    const [id, options] = create.mock.calls[0] as unknown as [string, { title: string; message: string }];
    expect(id).toBe('konteycodey-reminder');
    expect(options.title).toBe('1 question due for revision');
    expect(options.message).toBe("Today's goal: 0 of 2 questions. Open konteyCodey to see the list.");

    expect(await runReminder({ now: new Date(2026, 11, 9, 21) })).toBe('already_shown_today');
    // The Settings test button ignores the once-a-day rule.
    expect(await runReminder({ now: NOW, test: true })).toBe('shown');
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('stays quiet when nothing is due and there is no goal', async () => {
    await saveSettings({ revisionReminders: true });
    expect(await runReminder({ now: NOW })).toBe('nothing_to_remind');
  });
});

describe('recent activity window', () => {
  it('reads every question but only recent sessions', async () => {
    await createQuestion(draft({ title: 'Old', platformId: 'leetcode' }), new Date(2025, 0, 1, 12));
    await db.activitySessions.bulkAdd([
      { id: 'old', pageKey: 'p1', questionId: null, platformId: 'leetcode', url: null, title: null, startedAt: new Date(2026, 10, 1, 12).toISOString(), lastSeenAt: new Date(2026, 10, 1, 12).toISOString(), endedAt: null, activeSeconds: 60, elapsedSeconds: 60, trigger: 'auto' },
      { id: 'new', pageKey: 'p2', questionId: null, platformId: 'leetcode', url: null, title: null, startedAt: new Date(2026, 11, 8, 12).toISOString(), lastSeenAt: new Date(2026, 11, 8, 12).toISOString(), endedAt: null, activeSeconds: 60, elapsedSeconds: 60, trigger: 'auto' },
    ]);
    const { input } = await loadRecentActivity('2026-12-09', 7);
    expect(input.questions.map((q) => q.title)).toEqual(['Old']);
    expect(input.sessions.map((s) => s.id)).toEqual(['new']);
  });
});
