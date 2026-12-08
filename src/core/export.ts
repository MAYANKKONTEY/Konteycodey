/**
 * CSV and Markdown exports (PRD §15). Pure functions: the caller loads the
 * records and downloads the result.
 *
 * CSV cells that a spreadsheet would treat as a formula (=, +, -, @, tab,
 * carriage return) are prefixed with an apostrophe so opening an export
 * can never run anything (OWASP "CSV injection").
 */
import type { Attempt, Question, Solution } from './model';
import { noteSections } from './notes';
import { PLATFORM_NAMES } from '../platforms/registry';
import { DIFFICULTY_LABELS, languageName, REVISION_LABELS, STATUS_LABELS, subjectName } from './taxonomy';

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const platformOf = (q: Question) => (q.platformId === 'other' && q.platformLabel ? q.platformLabel : PLATFORM_NAMES[q.platformId]);

export const CSV_COLUMNS = [
  'Title',
  'Platform',
  'Question ID',
  'URL',
  'Subject',
  'Topics',
  'Difficulty',
  'Platform difficulty',
  'Status',
  'Languages',
  'Attempts',
  'Active minutes',
  'Solved at',
  'Saved at',
  'Revision',
  'Company tags',
  'Concepts',
  'Assignment',
  'Assignment part',
  'GitHub path',
] as const;

export function questionsToCsv(questions: readonly Question[], attempts: readonly Attempt[] = []): string {
  const recorded = new Map<string, number>();
  for (const a of attempts) recorded.set(a.questionId, (recorded.get(a.questionId) ?? 0) + 1);
  const rows = questions.map((q) => [
    q.title,
    platformOf(q),
    q.platformQuestionId,
    q.url,
    subjectName(q.subject),
    q.topics.join('; '),
    DIFFICULTY_LABELS[q.difficulty],
    q.platformDifficulty,
    STATUS_LABELS[q.status],
    q.languages.map(languageName).join('; '),
    recorded.get(q.id) ?? q.attemptCount,
    q.activeSeconds === null ? null : Math.round(q.activeSeconds / 60),
    q.solvedAt,
    q.createdAt,
    REVISION_LABELS[q.revisionStatus],
    q.companyTags.join('; '),
    (q.concepts ?? []).join('; '),
    q.assignment?.title ?? null,
    q.assignment?.part ?? null,
    q.sync.remotePath,
  ]);
  return [CSV_COLUMNS, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** A code fence longer than any backtick run inside the code. */
export function fenceFor(code: string): string {
  const longest = Math.max(0, ...[...code.matchAll(/`+/g)].map((m) => m[0].length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/** Escapes characters that would start Markdown structure in a single line of text. */
function mdInline(s: string): string {
  return s.replace(/([\\`*_[\]<>#|])/g, '\\$1');
}

export function questionToMarkdown(q: Question, solutions: readonly Solution[]): string {
  const lines: string[] = [`## ${mdInline(q.title)}`, ''];
  const meta: Array<[string, string | null]> = [
    ['Platform', platformOf(q)],
    ['Question ID', q.platformQuestionId],
    ['Link', q.url],
    ['Subject', subjectName(q.subject)],
    ['Topics', q.topics.join(', ') || null],
    ['Assignment', q.assignment ? `${q.assignment.title}${q.assignment.part ? ` — ${q.assignment.part}` : ''}` : null],
    ['Difficulty', q.platformDifficulty ? `${DIFFICULTY_LABELS[q.difficulty]} (platform: ${q.platformDifficulty})` : DIFFICULTY_LABELS[q.difficulty]],
    ['Status', STATUS_LABELS[q.status]],
    ['Solved', q.solvedAt],
    ['Time complexity', q.timeComplexity],
    ['Space complexity', q.spaceComplexity],
  ];
  for (const [k, v] of meta) if (v) lines.push(`- **${k}:** ${k === 'Link' ? `<${v}>` : mdInline(v)}`);
  for (const s of noteSections(q)) lines.push('', `### ${s.heading}`, '', s.body);
  for (const s of [...solutions].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const fence = fenceFor(s.code);
    const who = s.author === 'ai' ? ' — AI-generated' : '';
    lines.push('', `### ${languageName(s.language)} (${s.origin}${who})`, '', `${fence}${s.language}`, s.code.replace(/\n$/, ''), fence);
  }
  return lines.join('\n') + '\n';
}

export function libraryToMarkdown(questions: readonly Question[], solutions: readonly Solution[], now = new Date()): string {
  const byQ = new Map<string, Solution[]>();
  for (const s of solutions) byQ.set(s.questionId, [...(byQ.get(s.questionId) ?? []), s]);
  const head = `# konteyCodey export\n\n${questions.length} question${questions.length === 1 ? '' : 's'} · exported ${now.toISOString().slice(0, 10)}\n`;
  return [head, ...questions.map((q) => questionToMarkdown(q, byQ.get(q.id) ?? []))].join('\n');
}
