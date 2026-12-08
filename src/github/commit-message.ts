/**
 * Commit messages (docs/04-github.md §3). One message per learning-record
 * change, describing the most significant thing that changed, e.g.
 * `docs(leetcode): add Two Sum solution`.
 */
import type { Question } from '../core/model';
import { languageName } from '../core/taxonomy';

export const TRAILER = 'Generated-by: konteyCodey';

export interface FileChanges {
  added: string[];
  modified: string[];
  removed: string[];
}

export interface QuestionChangeContext {
  question: Pick<Question, 'title' | 'platformId' | 'platformLabel' | 'subject'>;
  /** Paths relative to the question folder. */
  changes: FileChanges;
  /** True when no files existed for this question before (new folder). */
  isNew: boolean;
  /** Previous folder when the question moved; null otherwise. */
  movedFrom: string | null;
  /** New folder, relative to the repository's base folder. */
  folder: string;
}

const MAX_SUBJECT = 72;

function clean(s: string): string {
  return s.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function scopeFor(q: Pick<Question, 'platformId' | 'platformLabel'>): string {
  if (q.platformId !== 'other') return q.platformId;
  const label = (q.platformLabel ?? 'other').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return label || 'other';
}

function subjectLine(scope: string, text: string): string {
  const prefix = `docs(${scope}): `;
  const line = prefix + text;
  return line.length <= MAX_SUBJECT ? line : line.slice(0, MAX_SUBJECT - 1).trimEnd() + '…';
}

function langOf(file: string): string {
  const name = file.split('/').pop() ?? file;
  return languageName(name.split('.')[0] ?? name);
}

/** Picks the headline for a question commit. */
export function questionCommitSubject(ctx: QuestionChangeContext): string {
  const q = ctx.question;
  const title = clean(q.title);
  const scope = scopeFor(q);
  const added = ctx.changes.added;
  const newSolutions = added.filter((f) => f.startsWith('solutions/'));
  const newAttempts = added.filter((f) => f.startsWith('attempts/'));
  const otherChanges = [...ctx.changes.modified, ...ctx.changes.removed, ...added].filter(
    (f) => f !== 'history.json' && f !== 'metadata.json',
  );

  if (ctx.isNew) {
    return newSolutions.length
      ? subjectLine(scope, `add ${title} solution`)
      : subjectLine(scope, `add practice question "${title}"`);
  }
  if (ctx.movedFrom) return subjectLine(scope, `move ${title} to ${ctx.folder.split('/').slice(1, 3).join('/')}`);
  if (newSolutions.length) {
    const revisions = newSolutions.filter((f) => /\.(revision|ai)-\d+\./.test(f));
    if (revisions.length === newSolutions.length) {
      return subjectLine(scope, `revise ${title} (${[...new Set(revisions.map(langOf))].join(', ')})`);
    }
    const langs = [...new Set(newSolutions.filter((f) => !revisions.includes(f)).map(langOf))].join(', ');
    return subjectLine(scope, `add ${langs} solution for ${title}`);
  }
  if (newAttempts.length) {
    const n = newAttempts.length;
    const num = Number(/attempt-(\d+)/.exec(newAttempts[0]!)?.[1] ?? '0');
    return subjectLine(scope, n === 1 ? `record attempt ${num} for ${title}` : `record ${n} attempts for ${title}`);
  }
  const notesOnly = otherChanges.length > 0 && otherChanges.every((f) => f === 'notes.md');
  if (notesOnly) return subjectLine(q.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-') || scope, `update ${title} notes`);
  return subjectLine(scope, `update ${title} details`);
}

export function commitBody(lines: readonly string[]): string {
  return [...lines, '', TRAILER].join('\n');
}

export function questionCommitMessage(ctx: QuestionChangeContext): string {
  const body: string[] = [];
  const list = (label: string, files: string[]) => {
    if (files.length) body.push(`${label}: ${files.join(', ')}`);
  };
  list('Added', ctx.changes.added);
  list('Updated', ctx.changes.modified);
  list('Removed', ctx.changes.removed);
  if (ctx.movedFrom) body.push(`Moved from ${ctx.movedFrom}`);
  return `${questionCommitSubject(ctx)}\n\n${commitBody(body)}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function analyticsCommitMessage(now: Date, changed: readonly string[], readmeOnly: boolean): string {
  const subject = readmeOnly
    ? 'docs: update portfolio README'
    : `analytics: update ${MONTHS[now.getMonth()]} ${now.getFullYear()} coding activity`;
  return `${subject}\n\n${commitBody([`Updated: ${changed.join(', ')}`])}`;
}

export function removalCommitMessage(q: Pick<Question, 'title' | 'platformId' | 'platformLabel'>, path: string): string {
  return `${subjectLine(scopeFor(q), `remove ${clean(q.title)}`)}\n\n${commitBody([`Removed folder ${path} at the owner's request`])}`;
}
