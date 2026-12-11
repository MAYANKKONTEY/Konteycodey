import type { Heartbeat } from '../core/messages';
import type { ActivitySession, Question } from '../core/model';
import { db } from './database';
import { questionForKey } from './lookup';

/** Allowed slack between what a page reports and what wall-clock time allows. */
const SLACK_SECONDS = 60;

/**
 * Stores a tracker heartbeat. Heartbeats carry cumulative totals for one
 * page-load session, so applying the same or an older heartbeat twice never
 * adds time (no double counting after retries or reloads). Values a page
 * could not physically have measured are clamped.
 *
 * Time updates do not mark a question as pending for GitHub: the new total
 * goes out with the question's next real change.
 */
export async function recordHeartbeat(hb: Heartbeat, now = new Date()): Promise<ActivitySession> {
  const nowMs = now.getTime();
  const started = Math.min(new Date(hb.startedAt).getTime(), nowMs);
  const maxElapsed = Math.floor((nowMs - started) / 1000) + SLACK_SECONDS;
  const elapsed = Math.min(hb.elapsedSeconds, maxElapsed);
  const active = Math.min(hb.activeSeconds, elapsed);
  const ts = now.toISOString();

  return db.transaction('rw', db.activitySessions, db.questions, async () => {
    const existing = await db.activitySessions.get(hb.id);
    if (existing && existing.pageKey !== hb.pageKey) {
      throw new Error('Session id reused for a different page');
    }
    const question = await questionForKey(hb.pageKey);
    const session: ActivitySession = {
      id: hb.id,
      pageKey: hb.pageKey,
      questionId: question?.id ?? existing?.questionId ?? null,
      platformId: hb.platformId,
      url: hb.url ?? existing?.url ?? null,
      title: hb.title ?? existing?.title ?? null,
      startedAt: existing?.startedAt ?? new Date(started).toISOString(),
      lastSeenAt: ts,
      endedAt: hb.ended ? ts : (existing?.endedAt ?? null),
      activeSeconds: Math.max(existing?.activeSeconds ?? 0, active),
      elapsedSeconds: Math.max(existing?.elapsedSeconds ?? 0, elapsed),
      trigger: existing?.trigger ?? hb.trigger,
    };
    await db.activitySessions.put(session);
    if (question) await refreshQuestionTime(question);
    return session;
  });
}

/** Recomputes a question's tracked time unless the user entered it by hand. */
async function refreshQuestionTime(q: Question): Promise<void> {
  if (q.provenance.activeSeconds === 'manual') return;
  const sessions = await db.activitySessions.where('questionId').equals(q.id).toArray();
  const total = sessions.reduce((n, s) => n + s.activeSeconds, 0);
  if (total === q.activeSeconds) return;
  await db.questions.update(q.id, {
    activeSeconds: total,
    provenance: { ...q.provenance, activeSeconds: 'derived' },
  });
}

/** Total tracked seconds for a page (used to pre-fill the capture form). */
export async function trackedSecondsForPage(pageKey: string): Promise<number> {
  const sessions = await db.activitySessions.where('pageKey').equals(pageKey).toArray();
  return sessions.reduce((n, s) => n + s.activeSeconds, 0);
}

/** Closes sessions whose page stopped reporting (crash, killed tab). */
export async function closeStaleSessions(now = new Date(), staleAfterMs = 10 * 60 * 1000): Promise<number> {
  const cutoff = new Date(now.getTime() - staleAfterMs).toISOString();
  const stale = await db.activitySessions
    .where('lastSeenAt')
    .below(cutoff)
    .filter((s) => s.endedAt === null)
    .toArray();
  for (const s of stale) await db.activitySessions.update(s.id, { endedAt: s.lastSeenAt });
  return stale.length;
}
