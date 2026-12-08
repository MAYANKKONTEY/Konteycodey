/**
 * Question history (append-only events). Pure functions: the DB layer
 * decides when to persist them.
 */
import { newId } from './identity';
import type { Question, QuestionEvent, QuestionEventKind } from './model';

export function event(
  questionId: string,
  kind: QuestionEventKind,
  at: string,
  from: string | null = null,
  to: string | null = null,
  via: QuestionEvent['via'] = null,
): QuestionEvent {
  return { id: newId(), questionId, at, kind, from, to, via };
}

const DETAIL_FIELDS = [
  'title',
  'url',
  'platformId',
  'platformLabel',
  'platformQuestionId',
  'description',
  'subject',
  'topics',
  'subtopic',
  'questionType',
  'companyTags',
  'platformDifficulty',
  'difficulty',
  'attemptCount',
  'activeSeconds',
  'timeComplexity',
  'spaceComplexity',
  'solvedAt',
] as const satisfies readonly (keyof Question)[];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Events describing what changed between two versions of a question. */
export function diffEvents(before: Question, after: Question, at: string, via: QuestionEvent['via'] = null): QuestionEvent[] {
  const out: QuestionEvent[] = [];
  if (before.status !== after.status) out.push(event(after.id, 'status_changed', at, before.status, after.status, via));
  if (before.revisionStatus !== after.revisionStatus) {
    out.push(event(after.id, 'revision_status_changed', at, before.revisionStatus, after.revisionStatus, via));
  }
  if (!same(before.notes, after.notes)) out.push(event(after.id, 'notes_updated', at, null, null, via));
  const changed = DETAIL_FIELDS.filter((f) => !same(before[f], after[f]));
  if (changed.length > 0) out.push(event(after.id, 'details_updated', at, null, changed.join(','), via));
  return out;
}

/** Human-readable label for an event, used in the UI and `history.json`. */
export function describeEvent(e: QuestionEvent): string {
  switch (e.kind) {
    case 'created':
      return 'Saved to konteyCodey';
    case 'imported':
      return `Imported${e.to ? ` from ${e.to}` : ''}`;
    case 'status_changed':
      return `Status: ${e.from ?? '?'} → ${e.to ?? '?'}`;
    case 'revision_status_changed':
      return `Revision status: ${e.from ?? '?'} → ${e.to ?? '?'}`;
    case 'solution_added':
      return `Added ${e.from ?? 'a'} solution${e.to ? ` (${e.to})` : ''}`;
    case 'notes_updated':
      return 'Updated learning notes';
    case 'details_updated':
      return `Updated details${e.to ? ` (${e.to.split(',').join(', ')})` : ''}`;
    case 'attempt_recorded':
      return `Attempt ${e.from ?? ''}: ${e.to ?? 'unknown'}`.replace('  ', ' ');
    case 'reviewed':
      return `Reviewed (${e.to ?? 'done'})`;
  }
}
