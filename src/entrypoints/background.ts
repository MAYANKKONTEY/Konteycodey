import { handleContentMessage } from '../background/content-handlers';
import { cachingFetch } from '../background/page-intel';
import { makeClient, refreshContributions, runSync } from '../background/sync-runner';
import { ExtensionMessageSchema } from '../core/messages';
import { loadSettings, onSettingsChanged } from '../core/settings';
import { catchUpReminder, REMINDER_ALARM, REMINDER_NOTIFICATION, runReminder, scheduleReminder } from '../background/reminders';
import { keepClaudeForEarlierUsers } from '../background/migrate';
import { pruneDrafts } from '../db/drafts';
import { closeStaleSessions } from '../db/sessions';
import { getConfig } from '../github/store';

/**
 * Background service worker: the single writer for content-script data,
 * and the GitHub sync scheduler.
 */
const SYNC_ALARM = 'konteycodey-sync';
const MAINTENANCE_ALARM = 'konteycodey-maintenance';
/** Edits made within this window become one sync run (docs/04-github.md, coalescing). */
const COALESCE_MS = 30_000;

export default defineBackground(() => {
  const dashboardUrl = (hash: string) => browser.runtime.getURL('/dashboard.html') + hash;
  const openDashboard = async (hash: string) => {
    await browser.tabs.create({ url: dashboardUrl(hash) });
  };

  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void openDashboard('#/welcome');
    if (reason === 'update') void keepClaudeForEarlierUsers().catch((e) => console.warn('konteyCodey settings update:', e));
    void browser.alarms.create(SYNC_ALARM, { periodInMinutes: 15 });
    void browser.alarms.create(MAINTENANCE_ALARM, { periodInMinutes: 60 });
    void loadSettings().then((s) => scheduleReminder(s));
  });
  browser.runtime.onStartup.addListener(() => {
    void catchUpReminder().catch((e) => console.warn('konteyCodey reminder:', e));
  });

  // Optional revision reminder: rescheduled whenever its settings or the
  // notifications permission change.
  onSettingsChanged((s) => void scheduleReminder(s));
  let notificationClicks = false;
  const listenForNotificationClicks = () => {
    // chrome.notifications exists only while the optional permission is granted.
    if (notificationClicks || !browser.notifications) return;
    notificationClicks = true;
    browser.notifications.onClicked.addListener((id) => {
      if (id !== REMINDER_NOTIFICATION) return;
      void browser.notifications.clear(id);
      void openDashboard('#/overview');
    });
  };
  listenForNotificationClicks();
  const onPermissionsChanged = () => {
    listenForNotificationClicks();
    void loadSettings().then((s) => scheduleReminder(s));
  };
  browser.permissions.onAdded.addListener(onPermissionsChanged);
  browser.permissions.onRemoved.addListener(onPermissionsChanged);

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === SYNC_ALARM) {
      void loadSettings().then((s) => (s.autoSync ? runSync({ manual: false }) : undefined));
    } else if (alarm.name === MAINTENANCE_ALARM) {
      void closeStaleSessions();
      void pruneDrafts();
    } else if (alarm.name === REMINDER_ALARM) {
      void runReminder()
        .catch(() => undefined)
        .finally(() => loadSettings().then((s) => scheduleReminder(s)));
    }
  });

  /** Several edits within COALESCE_MS become one sync run. */
  const scheduleSync = async () => {
    const s = await loadSettings();
    if (s.autoSync) await browser.alarms.create(`${SYNC_ALARM}-soon`, { when: Date.now() + COALESCE_MS });
    return { scheduled: s.autoSync };
  };
  // Public platform data, shared by all tabs and limited to one request per endpoint every 20 s.
  const platformFetch = cachingFetch((input, init) => fetch(input, { ...init, credentials: 'omit' }));

  const isExtensionPage = (sender: { id?: string; url?: string; tab?: unknown }) =>
    sender.id === browser.runtime.id && !!sender.url && sender.url.startsWith(browser.runtime.getURL('/'));

  browser.runtime.onMessage.addListener((raw: unknown, sender, sendResponse: (r: unknown) => void) => {
    const respond = (p: Promise<unknown>) => {
      p.then(sendResponse, (e: unknown) => sendResponse({ error: e instanceof Error ? e.message : String(e) }));
      return true;
    };
    if (isExtensionPage(sender)) {
      const parsed = ExtensionMessageSchema.safeParse(raw);
      if (!parsed.success) return false;
      const msg = parsed.data;
      if (msg.type === 'sync.run') {
        if (msg.reason === 'manual') return respond(runSync({ manual: true }));
        // A change: let more edits arrive, then sync once.
        return respond(scheduleSync());
      }
      if (msg.type === 'reminder.test') return respond(runReminder({ test: true }));
      if (msg.type === 'contributions.refresh') {
        return respond(
          getConfig().then((config) =>
            config ? refreshContributions(makeClient((i, init) => fetch(i, init)), config, new Date(), true) : null,
          ),
        );
      }
      return false;
    }
    return respond(
      handleContentMessage(
        raw,
        { id: sender.id, url: sender.url, tabId: sender.tab?.id },
        {
          extensionId: browser.runtime.id,
          openDashboard,
          fetchImpl: platformFetch,
          onChange: async () => {
            await scheduleSync();
          },
        },
      ),
    );
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === `${SYNC_ALARM}-soon`) void runSync({ manual: false });
  });
});
