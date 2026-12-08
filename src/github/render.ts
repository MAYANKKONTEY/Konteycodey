/**
 * Renders a question into the files konteyCodey keeps in the repository
 * (docs/04-github.md §1). Output is deterministic (fixed key order, no
 * timestamps of the render itself), so re-rendering an unchanged question
 * yields byte-identical files and therefore no commit.
 */
import { timeToFirstSolve } from '../core/analytics';
import { describeEvent } from '../core/history';
import { noteSections } from '../core/notes';
import type { Attempt, Question, QuestionEvent, Solution } from '../core/model';
import { PLATFORM_NAMES } from '../platforms/registry';
import { languageExtension, languageName, STATUS_LABELS, subjectName } from '../core/taxonomy';
import { slugSegment } from './paths';

export interface RenderOptions {
  /** Include learning notes (notes.md). Off when the user chose not to publish notes. */
  includeNotes: boolean;
  /** Include the platform's problem statement in metadata.json (off by default: it is the platform's content). */
  includeDescription: boolean;
}

export interface QuestionBundle {
  question: Question;
  solutions: readonly Solution[];
  attempts: readonly Attempt[];
  events: readonly QuestionEvent[];
}

/** Files a question folder may contain that konteyCodey manages (and may delete). */
export function isManagedFile(rel: string): boolean {
  return (
    rel === 'metadata.json' ||
    rel === 'notes.md' ||
    rel === 'history.json' ||
    /^solutions\/[^/]+$/.test(rel) ||
    /^attempts\/attempt-\d+\.json$/.test(rel)
  );
}

export function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

function languageFileStem(lang: string): string {
  return slugSegment(lang, 30).toLowerCase() || 'code';
}

export interface SolutionFile {
  path: string;
  solution: Solution;
}

/**
 * File name per solution: the first one per language is `<lang>.<ext>`,
 * later ones `<lang>.revision-<n>.<ext>`; AI-generated code is always
 * labelled `<lang>.ai-<n>.<ext>` (PRD §5.1).
 */
export function solutionFiles(solutions: readonly Solution[]): SolutionFile[] {
  const sorted = [...solutions].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const userCount = new Map<string, number>();
  const aiCount = new Map<string, number>();
  return sorted.map((s) => {
    const stem = languageFileStem(s.language);
    const ext = languageExtension(s.language);
    let name: string;
    if (s.author === 'ai' || s.origin === 'ai_generated') {
      const n = (aiCount.get(stem) ?? 0) + 1;
      aiCount.set(stem, n);
      name = `${stem}.ai-${n}.${ext}`;
    } else {
      const n = userCount.get(stem) ?? 0;
      userCount.set(stem, n + 1);
      name = n === 0 ? `${stem}.${ext}` : `${stem}.revision-${n}.${ext}`;
    }
    return { path: `solutions/${name}`, solution: s };
  });
}

function notesMarkdown(q: Question): string | null {
  const filled = noteSections(q);
  if (filled.length === 0) return null;
  const lines = [`# ${q.title}`, ''];
  if (q.url) lines.push(`Question: ${q.url}`, '');
  for (const s of filled) lines.push(`## ${s.heading}`, '', s.body, '');
  if (q.timeComplexity || q.spaceComplexity) {
    lines.push('## Complexity', '');
    if (q.timeComplexity) lines.push(`- Time: ${q.timeComplexity}`);
    if (q.spaceComplexity) lines.push(`- Space: ${q.spaceComplexity}`);
    lines.push('');
  }
  return lines.join('\n').replace(/\n+$/, '\n');
}

export function renderQuestionFiles(b: QuestionBundle, opts: RenderOptions): Map<string, string> {
  const q = b.question;
  const files = new Map<string, string>();
  const sols = solutionFiles(b.solutions);
  const notes = opts.includeNotes ? notesMarkdown(q) : null;
  const attempts = [...b.attempts].sort((a, c) => a.attemptNumber - c.attemptNumber);
  // Tracker sessions are not part of the bundle, so active time is left out here.
  const firstSolve = timeToFirstSolve(q, attempts, []);

  files.set(
    'metadata.json',
    json({
      schema: 'konteycodey/question@1',
      id: q.id,
      title: q.title,
      platform: {
        id: q.platformId,
        name: q.platformId === 'other' ? (q.platformLabel ?? 'Other') : PLATFORM_NAMES[q.platformId],
        questionId: q.platformQuestionId,
        url: q.canonicalUrl ?? q.url,
      },
      ...(opts.includeDescription && q.description ? { description: q.description } : {}),
      subject: { id: q.subject, name: subjectName(q.subject) },
      topics: q.topics,
      subtopic: q.subtopic,
      questionType: q.questionType,
      companyTags: q.companyTags,
      // Newer fields are written only when set, so existing files do not change (and commit) for nothing.
      ...(q.concepts?.length ? { concepts: q.concepts } : {}),
      ...(q.assignment ? { assignment: { title: q.assignment.title, part: q.assignment.part } } : {}),
      difficulty: { platform: q.platformDifficulty, normalized: q.difficulty },
      status: { id: q.status, label: STATUS_LABELS[q.status] },
      languages: q.languages.map((l) => ({ id: l, name: languageName(l) })),
      attempts: { count: q.attemptCount, recorded: attempts.length },
      time: { activeSeconds: q.activeSeconds, source: q.provenance.activeSeconds ?? null },
      ...(firstSolve
        ? {
            firstSolve: {
              startedAt: firstSolve.startedAt,
              solvedAt: firstSolve.solvedAt,
              elapsedSeconds: firstSolve.elapsedSeconds,
              attempts: firstSolve.attempts,
              source: 'derived',
            },
          }
        : {}),
      complexity: { time: q.timeComplexity, space: q.spaceComplexity },
      revisionStatus: q.revisionStatus,
      dates: { created: q.createdAt, attempted: q.attemptedAt, solved: q.solvedAt, updated: q.updatedAt },
      solutions: sols.map(({ path, solution: s }) => ({
        file: path,
        language: s.language,
        origin: s.origin,
        author: s.author,
        submittedAt: s.submittedAt,
        createdAt: s.createdAt,
      })),
      notes: notes ? 'notes.md' : null,
      fieldSources: q.provenance,
    }),
  );
  // Code is stored byte-for-byte as captured.
  for (const { path, solution } of sols) files.set(path, solution.code);
  for (const a of attempts) {
    files.set(
      `attempts/attempt-${String(a.attemptNumber).padStart(3, '0')}.json`,
      json({
        attempt: a.attemptNumber,
        status: a.status,
        platformVerdict: a.platformVerdict,
        language: a.language,
        submittedAt: a.submittedAt,
        activeSeconds: a.activeSeconds,
        runtimeMs: a.runtimeMs ?? null,
        memoryKb: a.memoryKb ?? null,
        platformSubmissionId: a.externalId,
        source: a.provenance,
        ...(a.code ? { code: a.code } : {}),
      }),
    );
  }
  if (notes) files.set('notes.md', notes);
  const events = [...b.events].sort((a, c) => a.at.localeCompare(c.at) || a.id.localeCompare(c.id));
  if (events.length) {
    files.set(
      'history.json',
      json(events.map((e) => ({ at: e.at, event: e.kind, from: e.from, to: e.to, description: describeEvent(e) }))),
    );
  }
  return files;
}
