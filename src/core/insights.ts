/**
 * Learning intelligence (PRD §10), rule-based and explainable. Every
 * insight carries the evidence it rests on, and nothing is reported below a
 * minimum amount of evidence: with too little data the answer is "not
 * enough data yet", never a guess. No AI is involved.
 */
import { addDays, dayKey } from './analytics';
import type { Attempt, Question, Review, ReviewOutcome } from './model';

export const MIN_TOPIC_QUESTIONS = 3;
export const MIN_MISTAKE_EVIDENCE = 2;

export interface TopicInsight {
  topic: string;
  questions: number;
  solved: number;
  successRate: number;
  avgAttempts: number | null;
  reason: string;
}

function topicStats(questions: readonly Question[], attempts: readonly Attempt[]) {
  const attemptsByQ = new Map<string, number>();
  for (const a of attempts) attemptsByQ.set(a.questionId, (attemptsByQ.get(a.questionId) ?? 0) + 1);
  const by = new Map<string, Question[]>();
  for (const q of questions) {
    if (q.status === 'unknown') continue;
    for (const t of q.topics) by.set(t, [...(by.get(t) ?? []), q]);
  }
  return [...by.entries()]
    .filter(([, qs]) => qs.length >= MIN_TOPIC_QUESTIONS)
    .map(([topic, qs]) => {
      const solved = qs.filter((q) => q.status === 'accepted').length;
      const counts = qs.map((q) => attemptsByQ.get(q.id) ?? q.attemptCount).filter((n): n is number => typeof n === 'number' && n > 0);
      return {
        topic,
        questions: qs.length,
        solved,
        successRate: (solved / qs.length) * 100,
        avgAttempts: counts.length >= MIN_TOPIC_QUESTIONS ? counts.reduce((a, b) => a + b, 0) / counts.length : null,
      };
    });
}

const fmtRate = (r: number) => `${Math.round(r)}%`;

/** Topics with ≥ 3 questions of known outcome where under half are solved, or solving takes ≥ 3 attempts on average. */
export function weakTopics(questions: readonly Question[], attempts: readonly Attempt[]): TopicInsight[] {
  return topicStats(questions, attempts)
    .filter((t) => t.successRate < 50 || (t.avgAttempts !== null && t.avgAttempts >= 3))
    .map((t) => ({
      ...t,
      reason:
        `${t.solved} of ${t.questions} solved (${fmtRate(t.successRate)})` +
        (t.avgAttempts !== null ? `, ${t.avgAttempts.toFixed(1)} attempts on average` : ''),
    }))
    .sort((a, b) => a.successRate - b.successRate || b.questions - a.questions);
}

/** Topics with ≥ 3 questions, ≥ 80% solved and (when known) under 2 attempts on average. */
export function strongTopics(questions: readonly Question[], attempts: readonly Attempt[]): TopicInsight[] {
  return topicStats(questions, attempts)
    .filter((t) => t.successRate >= 80 && (t.avgAttempts === null || t.avgAttempts < 2))
    .map((t) => ({ ...t, reason: `${t.solved} of ${t.questions} solved (${fmtRate(t.successRate)})` }))
    .sort((a, b) => b.questions - a.questions);
}

// ---------------------------------------------------------------------------
// Recurring mistakes: keyword families found in the "Mistakes" notes
// ---------------------------------------------------------------------------

export const MISTAKE_PATTERNS: ReadonlyArray<{ id: string; label: string; re: RegExp }> = [
  { id: 'off-by-one', label: 'Off-by-one / boundary errors', re: /\boff[- ]by[- ]one\b|\bboundar(y|ies)\b|\bindex out of (range|bounds)\b|<=\s*vs\s*</i },
  { id: 'edge-cases', label: 'Missed edge cases', re: /\bedge[- ]?cases?\b|\bcorner[- ]?cases?\b|\bempty (input|array|string|list)\b|\bsingle element\b/i },
  { id: 'overflow', label: 'Integer overflow', re: /\boverflow\b|\blong long\b|\bint64\b/i },
  { id: 'complexity', label: 'Too slow (time limit)', re: /\btle\b|\btime limit\b|\btoo slow\b|\bo\(n\^?2\)|\bquadratic\b|\bcomplexity\b/i },
  { id: 'null', label: 'Null / undefined handling', re: /\bnull\b|\bnone\b|\bundefined\b|\bnil\b/i },
  { id: 'recursion', label: 'Recursion base case / stack depth', re: /\bbase case\b|\bstack overflow\b|\brecursion (depth|limit)\b/i },
  { id: 'misread', label: 'Misread the problem', re: /\bmisread\b|\bmisunderst(ood|and)\b|\bread the (question|problem) wrong\b|\bwrong assumption\b/i },
  { id: 'data-structure', label: 'Wrong data structure choice', re: /\bwrong data structure\b|\bshould have used (a |an )?(map|set|heap|stack|queue|hash)/i },
  { id: 'sql-joins', label: 'SQL join / grouping mistakes', re: /\b(left|inner|outer) join\b|\bgroup by\b|\bhaving\b/i },
  { id: 'syntax', label: 'Syntax / typo errors', re: /\bsyntax\b|\btypo\b|\bsemicolon\b|\bindentation\b/i },
];

export interface MistakeInsight {
  id: string;
  label: string;
  questionIds: string[];
  reason: string;
}

export function recurringMistakes(questions: readonly Question[]): MistakeInsight[] {
  const out: MistakeInsight[] = [];
  for (const p of MISTAKE_PATTERNS) {
    // "What did I get wrong?" and "Why did my first approach fail?" are both mistake notes.
    const ids = questions.filter((q) => p.re.test(`${q.notes.mistakes ?? ''}\n${q.notes.whyFailed ?? ''}`)).map((q) => q.id);
    if (ids.length >= MIN_MISTAKE_EVIDENCE) {
      out.push({ id: p.id, label: p.label, questionIds: ids, reason: `Mentioned in your mistake notes on ${ids.length} questions` });
    }
  }
  return out.sort((a, b) => b.questionIds.length - a.questionIds.length);
}

// ---------------------------------------------------------------------------
// Spaced repetition (PRD §10 feature 4)
// ---------------------------------------------------------------------------

/** Default days until the next review after n successful steps (configurable in Settings). */
export const INTERVALS: readonly number[] = [1, 3, 7, 14, 30, 60, 120];

const STEP_CHANGE: Record<ReviewOutcome, number | 'reset'> = { again: 'reset', hard: 0, good: 1, easy: 2 };

export interface ReviewPlan {
  questionId: string;
  step: number;
  lastReviewed: string | null;
  /** Local date (YYYY-MM-DD) of the next review. */
  due: string;
  overdueDays: number;
}

/**
 * Questions marked "needs revision", "learning" or "understood" are in the
 * queue ("mastered" and "none" are not). The first review is due one day
 * after the question was solved (or saved); each review moves the next date
 * along the interval ladder.
 */
export function reviewPlan(
  q: Question,
  reviews: readonly Review[],
  today: string,
  intervals: readonly number[] = INTERVALS,
): ReviewPlan | null {
  const ladder = intervals.length ? intervals : INTERVALS;
  if (!['needs_revision', 'learning', 'understood'].includes(q.revisionStatus)) return null;
  const mine = reviews.filter((r) => r.questionId === q.id).sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  let step = q.revisionStatus === 'understood' ? 1 : 0;
  for (const r of mine) {
    const change = STEP_CHANGE[r.outcome];
    step = change === 'reset' ? 0 : Math.min(ladder.length - 1, step + change);
  }
  const last = mine[mine.length - 1];
  const anchor = dayKey(last?.reviewedAt ?? q.solvedAt ?? q.createdAt);
  const interval = last ? ladder[Math.min(step, ladder.length - 1)]! : ladder[0]!;
  // "Needs revision" means now, not tomorrow.
  const due = !last && q.revisionStatus === 'needs_revision' ? anchor : addDays(anchor, interval);
  const overdueDays = Math.round((new Date(today).getTime() - new Date(due).getTime()) / 86_400_000);
  return { questionId: q.id, step, lastReviewed: last?.reviewedAt ?? null, due, overdueDays };
}

export function revisionQueue(
  questions: readonly Question[],
  reviews: readonly Review[],
  today: string,
  intervals: readonly number[] = INTERVALS,
): ReviewPlan[] {
  return questions
    .map((q) => reviewPlan(q, reviews, today, intervals))
    .filter((p): p is ReviewPlan => p !== null)
    .sort((a, b) => a.due.localeCompare(b.due));
}

// ---------------------------------------------------------------------------
// Recommendations: each one says why
// ---------------------------------------------------------------------------

export interface Recommendation {
  id: string;
  title: string;
  reason: string;
  /** Questions the recommendation is about, if any. */
  questionIds: string[];
  /** Topic to filter the library by, if any. */
  topic?: string;
}

export function recommendations(
  questions: readonly Question[],
  attempts: readonly Attempt[],
  reviews: readonly Review[],
  today: string,
  intervals: readonly number[] = INTERVALS,
): Recommendation[] {
  const recs: Recommendation[] = [];
  const due = revisionQueue(questions, reviews, today, intervals).filter((p) => p.due <= today);
  if (due.length) {
    recs.push({
      id: 'revise-due',
      title: `Review ${due.length} question${due.length === 1 ? '' : 's'} due for revision`,
      reason: 'They are on your revision list and their next review date has arrived.',
      questionIds: due.map((p) => p.questionId),
    });
  }
  const weak = weakTopics(questions, attempts)[0];
  if (weak) {
    recs.push({
      id: `weak-${weak.topic}`,
      title: `Practise more ${weak.topic}`,
      reason: `Your weakest topic with enough data: ${weak.reason}.`,
      questionIds: [],
      topic: weak.topic,
    });
  }
  const cutoff = addDays(today, -3);
  const unsolved = questions.filter((q) => q.status !== 'accepted' && q.status !== 'unknown' && dayKey(q.updatedAt) <= cutoff);
  if (unsolved.length) {
    recs.push({
      id: 'retry-unsolved',
      title: `Retry ${unsolved.length} unsolved question${unsolved.length === 1 ? '' : 's'}`,
      reason: 'You attempted them but have not solved them, and they have been untouched for 3+ days.',
      questionIds: unsolved.map((q) => q.id),
    });
  }
  const noNotes = questions.filter((q) => q.status === 'accepted' && !Object.values(q.notes).some((v) => v && v.trim()));
  if (noNotes.length >= 3) {
    recs.push({
      id: 'add-notes',
      title: `Write notes for ${noNotes.length} solved questions`,
      reason: 'Solved questions without an approach or "what I learned" note are harder to revise later.',
      questionIds: noNotes.map((q) => q.id),
    });
  }
  const easy = questions.filter((q) => q.difficulty === 'easy' && q.status !== 'unknown');
  const easySolved = easy.filter((q) => q.status === 'accepted').length;
  const medium = questions.filter((q) => q.difficulty === 'medium').length;
  if (easy.length >= 10 && easySolved / easy.length >= 0.8 && medium < easy.length / 3) {
    recs.push({
      id: 'step-up',
      title: 'Move up to medium questions',
      reason: `You solved ${easySolved} of ${easy.length} easy questions, but only ${medium} of your questions are medium.`,
      questionIds: [],
    });
  }
  return recs;
}
