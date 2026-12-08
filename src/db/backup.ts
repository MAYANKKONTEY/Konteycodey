/**
 * Versioned backup format (PRD §15). A backup is plain JSON the user owns;
 * it can be read without the extension.
 */
import { z } from 'zod';
import {
  ActivitySessionSchema,
  AttemptSchema,
  QuestionSchema,
  SCHEMA_VERSION,
  SolutionSchema,
} from '../core/model';
import { db } from './database';

export const BACKUP_FORMAT = 'konteycodey-backup';
export const BACKUP_FORMAT_VERSION = 1;

export const BackupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  schemaVersion: z.literal(SCHEMA_VERSION),
  exportedAt: z.iso.datetime({ offset: false }),
  data: z.object({
    questions: z.array(QuestionSchema),
    solutions: z.array(SolutionSchema),
    attempts: z.array(AttemptSchema),
    activitySessions: z.array(ActivitySessionSchema),
  }),
});
export type Backup = z.infer<typeof BackupSchema>;

/** Exports everything, or only the given question IDs (and their children). */
export async function exportBackup(questionIds?: readonly string[], now = new Date()): Promise<Backup> {
  return db.transaction('r', [db.questions, db.solutions, db.attempts, db.activitySessions], async () => {
    const ids = questionIds ? new Set(questionIds) : null;
    const keep = <T extends { questionId: string }>(rows: T[]) => (ids ? rows.filter((r) => ids.has(r.questionId)) : rows);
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

/**
 * Merges a backup into the local library without overwriting anything:
 * - a question whose ID already exists is skipped;
 * - a question whose identity (dedupe key) matches a different local
 *   question is skipped and reported;
 * - child records are imported only for questions that were added.
 */
export async function importBackup(raw: unknown): Promise<ImportResult> {
  const parsed = BackupSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: `Not a valid konteyCodey backup (${first?.path.join('.') || 'root'}: ${first?.message ?? 'invalid'})` };
  }
  const { data } = parsed.data;
  const report: ImportReport = { added: 0, skippedExisting: 0, skippedDuplicates: [] };
  await db.transaction('rw', [db.questions, db.solutions, db.attempts, db.activitySessions], async () => {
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
      await db.questions.add(q);
      added.add(q.id);
      report.added++;
    }
    const children = <T extends { questionId: string }>(rows: T[]) => rows.filter((r) => added.has(r.questionId));
    await db.solutions.bulkPut(children(data.solutions));
    await db.attempts.bulkPut(children(data.attempts));
    await db.activitySessions.bulkPut(children(data.activitySessions));
  });
  return { ok: true, report };
}

/** Irreversibly deletes every local record. */
export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', [db.questions, db.solutions, db.attempts, db.activitySessions, db.syncJobs, db.settings], async () => {
    await Promise.all([
      db.questions.clear(),
      db.solutions.clear(),
      db.attempts.clear(),
      db.activitySessions.clear(),
      db.syncJobs.clear(),
      db.settings.clear(),
    ]);
  });
}
