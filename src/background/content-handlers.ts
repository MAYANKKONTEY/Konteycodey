/**
 * Handles messages from content scripts. Content scripts run inside web
 * pages, so every message is validated and the sender is checked before
 * anything is written.
 */
import { ContentMessageSchema, type PageStatus } from '../core/messages';
import { db } from '../db/database';
import { createDraft } from '../db/drafts';
import { recordHeartbeat } from '../db/sessions';
import { platformForHost } from '../platforms/registry';

export interface SenderInfo {
  id?: string;
  url?: string;
  tabId?: number;
}

export interface HandlerDeps {
  extensionId: string;
  openDashboard(hash: string): Promise<void>;
}

/** True when the sender is our own content script on a supported platform tab. */
export function isTrustedContentSender(sender: SenderInfo, extensionId: string): boolean {
  if (sender.id !== extensionId || sender.tabId === undefined || !sender.url) return false;
  try {
    const url = new URL(sender.url);
    return url.protocol === 'https:' && platformForHost(url.hostname) !== null;
  } catch {
    return false;
  }
}

export async function handleContentMessage(raw: unknown, sender: SenderInfo, deps: HandlerDeps): Promise<unknown> {
  if (!isTrustedContentSender(sender, deps.extensionId)) return undefined;
  const parsed = ContentMessageSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const msg = parsed.data;
  switch (msg.type) {
    case 'session.heartbeat': {
      await recordHeartbeat(msg.session);
      return { ok: true };
    }
    case 'page.status': {
      const q = await db.questions.where('dedupeKey').equals(msg.pageKey).first();
      return { saved: q ? { id: q.id, title: q.title } : null } satisfies PageStatus;
    }
    case 'capture.page': {
      // The page URL in the capture must belong to the tab that sent it.
      const capture = { ...msg.capture, url: sender.url ?? msg.capture.url };
      const draft = await createDraft(capture);
      await deps.openDashboard(`#/capture?draft=${encodeURIComponent(draft.id)}`);
      return { draftId: draft.id };
    }
    case 'open.question': {
      const q = await db.questions.get(msg.questionId);
      if (q) await deps.openDashboard(`#/q/${encodeURIComponent(q.id)}`);
      return { ok: !!q };
    }
  }
}
