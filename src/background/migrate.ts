/**
 * One-off settings changes when the extension updates.
 */
import { SETTINGS_KEY, saveSettings } from '../core/settings';
import { db } from '../db/database';

/**
 * 0.4 added a choice of AI provider and made a free one the default. Anyone
 * who set up Claude before that (turned the assistant on or saved an
 * Anthropic key) stays on Claude, so nothing changes for them.
 */
export async function keepClaudeForEarlierUsers(): Promise<boolean> {
  const raw: unknown = (await browser.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
  if (!raw || typeof raw !== 'object' || 'aiProvider' in raw) return false;
  const usedClaude = (raw as { aiEnabled?: unknown }).aiEnabled === true || (await db.secrets.get('anthropic.apiKey')) !== undefined;
  if (!usedClaude) return false;
  await saveSettings({ aiProvider: 'anthropic' });
  return true;
}
