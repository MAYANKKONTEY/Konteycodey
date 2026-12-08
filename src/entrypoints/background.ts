/**
 * Background service worker.
 *
 * Phase 1 keeps this minimal: it opens the dashboard on first install.
 * From Phase 2 it becomes the single writer for content-script captures
 * (content scripts run in the page's origin and cannot open the
 * extension's IndexedDB), and from Phase 3 it runs the GitHub sync queue.
 */
export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html#/questions') });
    }
  });
});
