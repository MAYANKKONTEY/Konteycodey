import type { ExtensionMessage } from '../core/messages';

/**
 * Asks the background worker to sync. "change" is coalesced (several edits
 * become one run); "manual" runs now. Never throws: sync is best-effort and
 * local data is already saved.
 */
export async function requestSync(reason: 'change' | 'manual' = 'change'): Promise<unknown> {
  const msg: ExtensionMessage = { type: 'sync.run', reason };
  try {
    return await browser.runtime.sendMessage(msg);
  } catch {
    return null;
  }
}

export async function refreshContributionsNow(): Promise<unknown> {
  const msg: ExtensionMessage = { type: 'contributions.refresh' };
  try {
    return await browser.runtime.sendMessage(msg);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
