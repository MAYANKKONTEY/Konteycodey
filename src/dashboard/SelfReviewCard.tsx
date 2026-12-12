import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import type { Attempt, Question, Review, Solution } from '../core/model';
import { selfReview, type SelfReviewTone } from '../core/self-review';
import { todayKey } from '../core/heatmap';
import { db } from '../db/database';
import { Card, SectionTitle, cx } from '../ui/components';
import { href } from '../ui/router';
import { useSettings } from '../ui/useSettings';

/** The Revision card on the question page; the checklist's revision items point to it. */
export const REVISION_CARD_ID = 'revision-card';

const MARK: Record<SelfReviewTone, { icon: string; label: string; className: string }> = {
  done: { icon: '✓', label: 'Done', className: 'bg-success/15 text-success' },
  todo: { icon: '○', label: 'To do', className: 'bg-accent-soft text-accent' },
  info: { icon: 'i', label: 'Note', className: 'bg-surface-2 text-subtle' },
};

/**
 * A checklist built only from what the user recorded. Works with the AI
 * assistant off; nothing here leaves the browser.
 */
export function SelfReviewCard({
  question,
  attempts,
  solutions,
  reviews,
}: {
  question: Question;
  attempts: readonly Attempt[];
  solutions: readonly Solution[];
  reviews: readonly Review[];
}) {
  const [settings] = useSettings();
  const peers = useLiveQuery(() => db.questions.where('difficulty').equals(question.difficulty).toArray(), [question.difficulty]);
  const review = useMemo(
    () =>
      selfReview({
        question,
        attempts,
        solutions,
        reviews,
        library: peers ?? [],
        today: todayKey(),
        intervals: settings?.revisionIntervals,
      }),
    [question, attempts, solutions, reviews, peers, settings?.revisionIntervals],
  );

  return (
    <Card className="p-5" label="Review without AI">
      <SectionTitle
        description={
          <>
            Built from what you recorded for this question. Not AI: nothing is sent anywhere.{' '}
            {review.todo ? `${review.todo} thing${review.todo === 1 ? '' : 's'} left to do.` : 'Nothing left to do.'}
          </>
        }
      >
        Review without AI
      </SectionTitle>
      <ul className="flex flex-col gap-2 text-sm">
        {review.items.map((item) => (
          <li key={item.id} className="flex items-start gap-2.5">
            <span
              aria-label={MARK[item.tone].label}
              className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold', MARK[item.tone].className)}
            >
              {MARK[item.tone].icon}
            </span>
            <span className={cx('min-w-0', item.tone === 'done' && 'text-muted')}>
              {item.text}
              {item.tone === 'todo' && item.action === 'edit' && (
                <a href={href(`/q/${question.id}/edit`)} className="ml-1.5 whitespace-nowrap text-accent hover:underline">
                  Edit →
                </a>
              )}
              {item.action === 'revision' && item.tone !== 'done' && (
                <button
                  type="button"
                  className="ml-1.5 whitespace-nowrap text-accent hover:underline"
                  onClick={() => {
                    const card = document.getElementById(REVISION_CARD_ID);
                    card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    card?.querySelector<HTMLElement>('select, button')?.focus({ preventScroll: true });
                  }}
                >
                  Revision →
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <details className="mt-4 rounded-xl border border-border bg-surface-2/50 px-3 py-2 text-sm">
        <summary className="cursor-pointer text-muted">Questions to ask yourself</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-text">
          {review.prompts.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </details>
    </Card>
  );
}
