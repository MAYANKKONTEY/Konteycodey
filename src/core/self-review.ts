/**
 * "Review without AI": a checklist for one question built only from what
 * the user recorded (result, attempts, code, notes, complexity, revision
 * dates, time). No AI, no network, no guessing: when something is not
 * recorded, the item asks the user to record it instead of assuming.
 */
import { parseDayKey } from './analytics';
import { formatDuration } from './format';
import { reviewPlan } from './insights';
import type { Attempt, Question, Review, Solution } from './model';
import { DIFFICULTY_LABELS, STATUS_LABELS, languageName, type SubmissionStatus } from './taxonomy';
import { SOLVE_AGAIN_LABELS } from './vocab';

export type SelfReviewTone = 'done' | 'todo' | 'info';

export interface SelfReviewItem {
  id: string;
  tone: SelfReviewTone;
  text: string;
  /** Where the user can act on it. */
  action: 'edit' | 'revision' | null;
}

export interface SelfReviewInput {
  question: Question;
  attempts: readonly Attempt[];
  solutions: readonly Solution[];
  reviews: readonly Review[];
  /** Every question in the library, for "your own average" comparisons. */
  library: readonly Question[];
  today: string;
  intervals?: readonly number[];
}

export interface SelfReview {
  items: SelfReviewItem[];
  /** How many "todo" items are left. */
  todo: number;
  /** General questions to ask yourself (the same for every question). */
  prompts: readonly string[];
}

/** Fewest timed questions of the same difficulty before an average is shown. */
export const MIN_PEERS_FOR_AVERAGE = 3;

export const SELF_CHECK_PROMPTS: readonly string[] = [
  'Can I explain the idea in two sentences without looking at the code?',
  'Which input makes this solution slowest, and is that fast enough for the limits?',
  'Which edge cases did I test: empty input, one element, duplicates, negative numbers, the largest size?',
  'Is there a simpler or faster approach, and what would it trade off?',
  'Could I write it again from a blank editor tomorrow?',
];

const filled = (v: string | null | undefined) => typeof v === 'string' && v.trim().length > 0;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const FAILED = (s: SubmissionStatus) => s !== 'accepted' && s !== 'unknown';

function verdictSummary(attempts: readonly Attempt[]): string {
  const counts = new Map<string, number>();
  for (const a of attempts) {
    const label = STATUS_LABELS[a.status];
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label, n]) => (n > 1 ? `${label} ×${n}` : label))
    .join(', ');
}

/** "Sun, 20 Dec 2026" in the user's locale. */
function formatDueDay(key: string): string {
  return parseDayKey(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function selfReview(input: SelfReviewInput): SelfReview {
  const { question: q, attempts, solutions, reviews, library, today, intervals } = input;
  const items: SelfReviewItem[] = [];
  const add = (id: string, tone: SelfReviewTone, text: string, action: SelfReviewItem['action'] = null) => items.push({ id, tone, text, action });

  // 1. Result.
  // Recorded attempts, or the platform's own count when it is higher (imports can hold only some attempts).
  const tries = Math.max(attempts.length, q.attemptCount ?? 0);
  if (q.status === 'accepted') {
    add('result', 'done', tries > 1 ? `Accepted after ${plural(tries, 'attempt')}.` : 'Accepted.');
  } else if (q.status === 'unknown') {
    add('result', 'todo', 'No result recorded yet. Record whether it was accepted.', 'edit');
  } else {
    add('result', 'todo', `Not accepted yet (latest result: ${STATUS_LABELS[q.status]}). Try again, then record the result.`, 'edit');
  }

  // 2. Failed attempts and what went wrong.
  const failed = attempts.filter((a) => FAILED(a.status));
  if (failed.length) {
    const noted = filled(q.notes.mistakes) || filled(q.notes.whyFailed);
    add(
      'mistakes',
      noted ? 'done' : 'todo',
      noted
        ? `${plural(failed.length, 'failed attempt')} (${verdictSummary(failed)}), and you wrote down what went wrong.`
        : `${plural(failed.length, 'failed attempt')} (${verdictSummary(failed)}). Write down what went wrong in “What did I get wrong?”.`,
      noted ? null : 'edit',
    );
  }

  // 3. Code.
  const own = [
    ...solutions.filter((s) => s.author === 'user' && s.code.trim()).map((s) => s.language),
    ...attempts.filter((a) => filled(a.code)).map((a) => a.language ?? ''),
  ];
  if (own.length) {
    const langs = [...new Set(own.filter(Boolean).map(languageName))].join(', ');
    add('code', 'done', langs ? `Your code is saved (${langs}).` : 'Your code is saved.');
  } else {
    add('code', 'todo', 'Save your final code, so you can compare it when you revise.', 'edit');
  }

  // 4. Complexity.
  const time = filled(q.timeComplexity);
  const space = filled(q.spaceComplexity);
  if (time && space) add('complexity', 'done', `Complexity written down: time ${q.timeComplexity!.trim()}, space ${q.spaceComplexity!.trim()}.`);
  else add('complexity', 'todo', `Write down the ${!time && !space ? 'time and space' : !time ? 'time' : 'space'} complexity.`, 'edit');

  // 5. Approach and lesson, in the user's own words.
  if (filled(q.notes.approach) || filled(q.notes.explanation)) add('approach', 'done', 'You explained the approach in your own words.');
  else add('approach', 'todo', 'Explain the correct approach in your own words (“What is the correct approach?”).', 'edit');
  if (filled(q.notes.learned)) add('learned', 'done', 'You noted what you learned.');
  else add('learned', 'todo', 'Note one thing you learned from this question.', 'edit');

  // 6. Could you solve it again?
  const again = q.notes.canSolveAgain;
  if (again === 'yes') add('again', 'done', `Can you solve it again without help? You said: ${SOLVE_AGAIN_LABELS.yes}.`);
  else if (again) add('again', 'todo', `Can you solve it again without help? You said: ${SOLVE_AGAIN_LABELS[again]}. Try it again from a blank editor.`, 'revision');
  else add('again', 'todo', 'Answer “Can I solve this again without help?”.', 'edit');

  // 7. Revision schedule.
  const plan = reviewPlan(q, reviews, today, intervals);
  if (plan) {
    if (plan.due <= today) {
      add('revision', 'todo', plan.overdueDays > 0 ? `Revision is ${plural(plan.overdueDays, 'day')} overdue. Solve it again, then record the review.` : 'Revision is due today. Solve it again, then record the review.', 'revision');
    } else {
      add('revision', 'info', `Next revision on ${formatDueDay(plan.due)}.`);
    }
  } else if (q.revisionStatus === 'mastered') {
    add('revision', 'done', 'Marked as mastered.');
  } else {
    add('revision', 'info', 'Not in the revision queue. Set Revision to “Needs revision” to get review dates.', 'revision');
  }

  // 8. Time, against the user's own average for the same difficulty.
  if (q.activeSeconds && q.difficulty !== 'unknown' && q.difficulty !== 'custom') {
    const peers = library.filter((p) => p.id !== q.id && p.difficulty === q.difficulty && p.activeSeconds && p.activeSeconds > 0);
    if (peers.length >= MIN_PEERS_FOR_AVERAGE) {
      const avg = Math.round(peers.reduce((n, p) => n + p.activeSeconds!, 0) / peers.length);
      add(
        'time',
        'info',
        `You spent ${formatDuration(q.activeSeconds)}. Your average for ${DIFFICULTY_LABELS[q.difficulty]} questions is ${formatDuration(avg)} (from ${plural(peers.length, 'other question')}).`,
      );
    }
  }

  return { items, todo: items.filter((i) => i.tone === 'todo').length, prompts: SELF_CHECK_PROMPTS };
}
