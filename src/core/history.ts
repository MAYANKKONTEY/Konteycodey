/**
 * Question history (append-only events). Pure functions: the DB layer
 * decides when to persist them.
 */
import { newId } from './identity';
import { SOLUTION_ORIGIN_LABELS, type Question, type QuestionEvent, type QuestionEventKind } from './model';
import { languageName, REVISION_LABELS, STATUS_LABELS } from './taxonomy';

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

/** Plain names for the fields in a "details updated" event. */
const FIELD_LABELS: Record<string, string> = {
  title: 'title',
  url: 'link',
  platformId: 'platform',
  platformLabel: 'platform name',
  platformQuestionId: 'question ID',
  description: 'description',
  subject: 'subject',
  topics: 'topics',
  subtopic: 'subtopic',
  questionType: 'question type',
  companyTags: 'company tags',
  platformDifficulty: 'platform difficulty',
  difficulty: 'difficulty',
  attemptCount: 'attempt count',
  activeSeconds: 'time spent',
  timeComplexity: 'time complexity',
  spaceComplexity: 'space complexity',
  solvedAt: 'solved date',
};

/** A label from `labels`, or the stored value itself when it is not a known key (older or hand-made records). */
const label = (labels: Record<string, string>, value: string | null, fallback: string) => (value === null ? fallback : (labels[value] ?? value));

/** Human-readable label for an event, used in the UI and `history.json`. */
export function describeEvent(e: QuestionEvent): string {
  switch (e.kind) {
    case 'created':
      return 'Saved to konteyCodey';
    case 'imported':
      return `Imported${e.to ? ` from ${e.to}` : ''}`;
    case 'status_changed':
      return `Status: ${label(STATUS_LABELS, e.from, '?')} → ${label(STATUS_LABELS, e.to, '?')}`;
    case 'revision_status_changed':
      return `Revision: ${label(REVISION_LABELS, e.from, '?')} → ${label(REVISION_LABELS, e.to, '?')}`;
    case 'solution_added': {
      const lang = e.from ? `${languageName(e.from)} solution` : 'a solution';
      return `Added ${lang}${e.to ? ` (${label(SOLUTION_ORIGIN_LABELS, e.to, '').toLowerCase()})` : ''}`;
    }
    case 'notes_updated':
      return 'Updated learning notes';
    case 'details_updated':
      return `Updated details${e.to ? ` (${e.to.split(',').map((f) => FIELD_LABELS[f] ?? f).join(', ')})` : ''}`;
    case 'attempt_recorded':
      return `Attempt${e.from ? ` ${e.from}` : ''}: ${label(STATUS_LABELS, e.to, 'Unknown')}`;
    case 'reviewed':
      return `Reviewed${e.to ? ` (${e.to})` : ''}`;
  }
}
