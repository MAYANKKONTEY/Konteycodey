import type { PageCapture } from '../core/messages';
import { newId } from '../core/identity';
import type { CaptureDraft } from '../core/model';
import type { DetectedSubmission } from '../platforms/submissions';
import { db } from './database';

const DRAFT_TTL_MS = 7 * 24 * 3600 * 1000;

/** Stores page data for the user to review in the capture form. */
export async function createDraft(c: PageCapture, now = new Date(), submissions: readonly DetectedSubmission[] = []): Promise<CaptureDraft> {
  const draft: CaptureDraft = {
    id: newId(),
    createdAt: now.toISOString(),
    url: c.url,
    title: c.title,
    code: c.code,
    language: c.language,
    editor: c.editor,
    submissions: [...submissions],
  };
  await db.drafts.add(draft);
  return draft;
}

export function getDraft(id: string): Promise<CaptureDraft | undefined> {
  return db.drafts.get(id);
}

export async function deleteDraft(id: string): Promise<void> {
  await db.drafts.delete(id);
}

/** Drafts nobody reviewed within a week are discarded. */
export async function pruneDrafts(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - DRAFT_TTL_MS).toISOString();
  return db.drafts.where('createdAt').below(cutoff).delete();
}
