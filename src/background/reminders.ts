/**
 * Optional daily revision reminder. Off by default. When the user turns it
 * on, Settings asks Chrome for the optional "notifications" permission; the
 * reminder runs only while both the setting and the permission are on.
 *
 * At most one notification a day, at the chosen local hour, and only when
 * revisions are due or the daily goal is not met. Everything is computed
 * from local records; nothing leaves the browser.
 */
import { dayKey } from '../core/analytics';
import { revisionQueue } from '../core/insights';
import { loadSettings, type Settings } from '../core/settings';
import { goalFromSettings, nextReminderAt, REMINDER_ALARM, reminderText, studySummary } from '../core/study';
import { loadRecentActivity } from '../db/activity';

export { REMINDER_ALARM };
export const REMINDER_NOTIFICATION = REMINDER_ALARM;
const LAST_SHOWN_KEY = 'konteycodey.reminder.lastShown';

export const hasNotificationPermission = () => browser.permissions.contains({ permissions: ['notifications'] });

/** Sets the next reminder alarm, or clears it when reminders are off. */
export async function scheduleReminder(settings: Settings, now = new Date()): Promise<number | null> {
  if (!settings.revisionReminders || !(await hasNotificationPermission())) {
    await browser.alarms.clear(REMINDER_ALARM);
    return null;
  }
  const when = nextReminderAt(now, settings.reminderHour).getTime();
  await browser.alarms.create(REMINDER_ALARM, { when });
  return when;
}

export type ReminderOutcome = 'shown' | 'nothing_to_remind' | 'already_shown_today' | 'off';

/**
 * Shows today's reminder if there is something to remind about.
 * `test`: from the Settings button; ignores the once-a-day rule and shows a
 * note even when nothing is due.
 */
export async function runReminder({ test = false, now = new Date() } = {}): Promise<ReminderOutcome> {
  const settings = await loadSettings();
  if (!(await hasNotificationPermission()) || (!test && !settings.revisionReminders)) return 'off';
  const today = dayKey(now);
  if (!test) {
    const stored = await browser.storage.local.get(LAST_SHOWN_KEY);
    if (stored[LAST_SHOWN_KEY] === today) return 'already_shown_today';
  }
  const { input, allReviews } = await loadRecentActivity(today, 2);
  const goal = goalFromSettings(settings);
  const summary = studySummary(input, goal, today, 2);
  const due = revisionQueue(input.questions, allReviews, today, settings.revisionIntervals).filter((p) => p.due <= today).length;
  const text = reminderText({ due, goal, today: summary.today }) ??
    (test ? { title: 'konteyCodey reminders are on', message: 'Nothing is due right now. This is how a reminder will look.' } : null);
  if (!text) return 'nothing_to_remind';
  await browser.notifications.create(REMINDER_NOTIFICATION, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title: text.title,
    message: text.message,
    priority: 0,
  });
  if (!test) await browser.storage.local.set({ [LAST_SHOWN_KEY]: today });
  return 'shown';
}

/**
 * On browser start: Chrome may drop alarms across restarts, and rescheduling
 * moves the alarm to the next occurrence. If today's hour has already passed
 * (the browser was closed then), show today's reminder now, at most once a
 * day as always, then schedule the next one.
 */
export async function catchUpReminder(now = new Date()): Promise<ReminderOutcome | null> {
  const settings = await loadSettings();
  let outcome: ReminderOutcome | null = null;
  if (settings.revisionReminders && now.getHours() >= settings.reminderHour) outcome = await runReminder({ now });
  await scheduleReminder(settings, now);
  return outcome;
}
