/**
 * Versioned backup format (PRD §15). A backup is plain JSON the user owns;
 * it can be read without the extension. Secrets (GitHub tokens) are never
 * included.
 *
 * formatVersion 2 adds history events, reviews, tracker sessions with page
 * keys, and the GitHub commit log / contribution snapshots. Version 1 files
 * still import (their session list was always empty). Answers from the
 * optional AI assistant were added later as an optional list, so older
 * version 2 files still import unchanged.
 */
import { REMINDER_ALARM } from '../core/study';
import { GITHUB_HOST_PERMISSIONS, PLATFORM_HOST_PERMISSIONS } from '../platforms/hosts';
import { z } from 'zod';
import { AiResultSchema } from '../core/ai';
import {
  ActivitySessionSchema,
  AttemptSchema,
  ContributionSnapshotSchema,
  GithubCommitSchema,
  QuestionEventSchema,
  QuestionSchema,
  ReviewSchema,
  SCHEMA_VERSION,
  SolutionSchema,
} from '../core/model';
import { db } from './database';

export const BACKUP_FORMAT = 'konteycodey-backup';
export const BACKUP_FORMAT_VERSION = 2;

const common = {
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.literal(SCHEMA_VERSION),
  exportedAt: z.iso.datetime({ offset: false }),
};

const BackupV1Schema = z.object({
  ...common,
  formatVersion: z.literal(1),
  data: z.object({
    questions: z.array(QuestionSchema),
    solutions: z.array(SolutionSchema),
    attempts: z.array(AttemptSchema),
    activitySessions: z.array(z.unknown()),
  }),
});

export const BackupSchema = z.object({
  ...common,
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  data: z.object({
    questions: z.array(QuestionSchema),
    solutions: z.array(SolutionSchema),
    attempts: z.array(AttemptSchema),
    activitySessions: z.array(ActivitySessionSchema),
    events: z.array(QuestionEventSchema),
    reviews: z.array(ReviewSchema),
    githubCommits: z.array(GithubCommitSchema),
    contributionSnapshots: z.array(ContributionSnapshotSchema),
    aiResults: z.array(AiResultSchema).default([]),
  }),
});
export type Backup = z.infer<typeof BackupSchema>;

const TABLES = () => [
  db.questions,
  db.solutions,
  db.attempts,
  db.activitySessions,
  db.events,
  db.reviews,
  db.githubCommits,
  db.contributionSnapshots,
  db.aiResults,
];

/**
 * Exports everything, or only the given question IDs (and their children).
 * A selective export leaves out the GitHub commit log and snapshots.
 */
export async function exportBackup(questionIds?: readonly string[], now = new Date()): Promise<Backup> {
  return db.transaction('r', TABLES(), async () => {
    const ids = questionIds ? new Set(questionIds) : null;
    const keep = <T extends { questionId: string | null }>(rows: T[]) =>
      ids ? rows.filter((r) => r.questionId !== null && ids.has(r.questionId)) : rows;
    const questions = await db.questions.toArray();
    return {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: now.toISOString(),
      data: {
        questions: ids ? questions.filter((q) => ids.has(q.id)) : questions,
        solutions: keep(await db.solutions.toArray()),
        attempts: keep(await db.attempts.toArray()),
        activitySessions: keep(await db.activitySessions.toArray()),
        events: keep(await db.events.toArray()),
        reviews: keep(await db.reviews.toArray()),
        githubCommits: ids ? [] : await db.githubCommits.toArray(),
        contributionSnapshots: ids ? [] : await db.contributionSnapshots.toArray(),
        // The weekly review (no question) is kept only in a full export.
        aiResults: ids ? keep(await db.aiResults.toArray()) : await db.aiResults.toArray(),
      },
    };
  });
}

export interface ImportReport {
  added: number;
  skippedExisting: number;
  skippedDuplicates: Array<{ title: string; existingTitle: string }>;
}

export type ImportResult = { ok: true; report: ImportReport } | { ok: false; error: string };

function parseBackup(raw: unknown): { ok: true; backup: Backup } | { ok: false; error: string } {
  const v2 = BackupSchema.safeParse(raw);
  if (v2.success) return { ok: true, backup: v2.data };
  const v1 = BackupV1Schema.safeParse(raw);
  if (v1.success) {
    const d = v1.data;
    return {
      ok: true,
      backup: {
        format: d.format,
        formatVersion: BACKUP_FORMAT_VERSION,
        schemaVersion: d.schemaVersion,
        exportedAt: d.exportedAt,
        data: {
          questions: d.data.questions,
          solutions: d.data.solutions,
          attempts: d.data.attempts,
          activitySessions: [],
          events: [],
          reviews: [],
          githubCommits: [],
          contributionSnapshots: [],
          aiResults: [],
        },
      },
    };
  }
  const first = v2.error.issues[0];
  return { ok: false, error: `Not a valid konteyCodey backup (${first?.path.join('.') || 'root'}: ${first?.message ?? 'invalid'})` };
}

/**
 * Merges a backup into the local library without overwriting anything:
 * - a question whose ID already exists is skipped;
 * - a question whose identity (dedupe key) matches a different local
 *   question is skipped and reported;
 * - child records are imported only for questions that were added;
 * - commit-log entries and snapshots are added when not already present.
 * Imported questions are marked local-only so they are re-checked against
 * the GitHub repository on the next sync.
 */
export async function importBackup(raw: unknown): Promise<ImportResult> {
  const parsed = parseBackup(raw);
  if (!parsed.ok) return parsed;
  const { data } = parsed.backup;
  const report: ImportReport = { added: 0, skippedExisting: 0, skippedDuplicates: [] };
  await db.transaction('rw', TABLES(), async () => {
    const added = new Set<string>();
    for (const q of data.questions) {
      if (await db.questions.get(q.id)) {
        report.skippedExisting++;
        continue;
      }
      const dup = await db.questions.where('dedupeKey').equals(q.dedupeKey).first();
      if (dup) {
        report.skippedDuplicates.push({ title: q.title, existingTitle: dup.title });
        continue;
      }
      await db.questions.add(q.sync.state === 'synced' ? { ...q, sync: { ...q.sync, state: 'pending' } } : q);
      added.add(q.id);
      report.added++;
    }
    const children = <T extends { questionId: string | null }>(rows: T[]) =>
      rows.filter((r) => r.questionId !== null && added.has(r.questionId));
    await db.solutions.bulkPut(children(data.solutions));
    await db.attempts.bulkPut(children(data.attempts));
    await db.events.bulkPut(children(data.events));
    await db.reviews.bulkPut(children(data.reviews));
    // Sessions not linked to any question are kept too (time is still history).
    const sessions = data.activitySessions.filter((s) => s.questionId === null || added.has(s.questionId));
    for (const s of sessions) if (!(await db.activitySessions.get(s.id))) await db.activitySessions.add(s);
    for (const c of data.githubCommits) if (!(await db.githubCommits.get(c.sha))) await db.githubCommits.add(c);
    for (const s of data.contributionSnapshots) if (!(await db.contributionSnapshots.get(s.id))) await db.contributionSnapshots.add(s);
    // AI answers follow their question; the weekly review has none.
    const ai = data.aiResults.filter((r) => r.questionId === null || added.has(r.questionId));
    for (const r of ai) if (!(await db.aiResults.get(r.id))) await db.aiResults.add(r);
  });
  return { ok: true, report };
}

/** Irreversibly deletes every IndexedDB record, including the GitHub connection and the AI key. */
export async function deleteAllData(): Promise<void> {
  await Promise.all(db.tables.map((t) => t.clear()));
}

/**
 * Settings → Delete everything: every IndexedDB record, plus what lives in
 * chrome.storage.local (settings with your platform handles, daily goal and
 * reminder choices, the reminder's last-shown date). Removing the settings
 * turns reminders off, which clears the reminder alarm; the optional
 * notifications permission is given back as well.
 */
export async function deleteEverything(): Promise<void> {
  await deleteAllData();
  await browser.storage.local.clear();
  await browser.alarms.clear(REMINDER_ALARM);
  try {
    if (await browser.permissions.contains({ permissions: ['notifications'] })) await browser.permissions.remove({ permissions: ['notifications'] });
  } catch {
    // Nothing to give back, or Chrome refused: the reminder stays off either way.
  }
  try {
    // Addresses granted for a local or custom AI server.
    const keep = new Set([...PLATFORM_HOST_PERMISSIONS, ...GITHUB_HOST_PERMISSIONS]);
    const origins = ((await browser.permissions.getAll()).origins ?? []).filter((o) => !keep.has(o));
    // One at a time: Chrome refuses the whole call if any one origin is required,
    // and that must not leave the others granted.
    await Promise.allSettled(origins.map((o) => browser.permissions.remove({ origins: [o] })));
  } catch {
    // Nothing to give back.
  }
}
