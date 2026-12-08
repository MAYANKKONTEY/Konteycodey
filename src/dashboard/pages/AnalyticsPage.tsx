import { useMemo, useState } from 'react';
import { addDays, dailyActivity, weekStart, weekSummary } from '../../core/analytics';
import { todayKey } from '../../core/heatmap';
import { DEFAULT_REVISION_INTERVALS } from '../../core/settings';
import { useSettings } from '../../ui/useSettings';
import { MIN_MISTAKE_EVIDENCE, MIN_TOPIC_QUESTIONS, recurringMistakes, revisionQueue, strongTopics, weakTopics, type TopicInsight } from '../../core/insights';
import { REVIEW_OUTCOMES, type ReviewOutcome } from '../../core/model';
import { addReview } from '../../db/questions';
import { formatDay } from '../../ui/charts';
import { Button, Card, SectionTitle } from '../../ui/components';
import { href } from '../../ui/router';
import { useLibrary } from '../../ui/useLibrary';
import { WeeklyReport } from './OverviewPage';
import { WeeklyAiCard } from '../ai';
import type { WeeklyStats } from '../../core/ai';
import type { WeekSummary } from '../../core/analytics';

function weekTotals(w: WeekSummary): WeeklyStats['thisWeek'] {
  return { saved: w.saved, solved: w.solved, attempts: w.attempts, activeMinutes: Math.round(w.activeSeconds / 60), activeDays: w.activeDays, reviews: w.reviews };
}

export const OUTCOME_LABELS: Record<ReviewOutcome, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };
export const OUTCOME_HINTS: Record<ReviewOutcome, string> = {
  again: 'Could not solve it — start the schedule over',
  hard: 'Solved with difficulty — repeat the same interval',
  good: 'Solved — move to the next interval',
  easy: 'Solved easily — skip an interval',
};

export function AnalyticsPage() {
  const lib = useLibrary();
  const today = todayKey();
  const [busy, setBusy] = useState<string | null>(null);
  const [settings] = useSettings();
  const intervals = settings?.revisionIntervals ?? DEFAULT_REVISION_INTERVALS;

  const data = useMemo(() => {
    if (!lib) return null;
    const days = dailyActivity(lib);
    const start = weekStart(today);
    return {
      weak: weakTopics(lib.questions, lib.attempts),
      strong: strongTopics(lib.questions, lib.attempts),
      mistakes: recurringMistakes(lib.questions),
      queue: revisionQueue(lib.questions, lib.reviews, today, intervals),
      week: weekSummary(days, start),
      lastWeek: weekSummary(days, addDays(start, -7)),
    };
  }, [lib, today, intervals]);

  const aiStats = useMemo((): WeeklyStats | null => {
    if (!lib || !data) return null;
    return {
      weekStart: data.week.start,
      weekEnd: data.week.end,
      thisWeek: weekTotals(data.week),
      lastWeek: weekTotals(data.lastWeek),
      libraryQuestions: lib.questions.length,
      revisionsDue: data.queue.filter((p) => p.due <= today).length,
      weakTopics: data.weak.slice(0, 5).map((t) => ({ topic: t.topic, evidence: t.reason })),
      strongTopics: data.strong.slice(0, 5).map((t) => ({ topic: t.topic, evidence: t.reason })),
      recurringMistakes: data.mistakes.map((m) => ({ pattern: m.label, questions: m.questionIds.length })),
    };
  }, [lib, data, today]);

  if (!lib || !data) return <p className="text-sm text-muted">Loading…</p>;
  const qById = new Map(lib.questions.map((q) => [q.id, q]));
  const due = data.queue.filter((p) => p.due <= today);
  const upcoming = data.queue.filter((p) => p.due > today && p.due <= addDays(today, 14));

  async function review(questionId: string, outcome: ReviewOutcome) {
    setBusy(questionId);
    try {
      await addReview(questionId, outcome);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-muted">
          Explainable, rule-based insights from your own records. Nothing is reported without enough evidence, and no AI is involved in them.
          {settings?.aiEnabled && ' The optional AI weekly review at the bottom is separate and labelled as AI-generated.'}
        </p>
      </header>

      <Card className="p-5">
        <SectionTitle description={`Intervals: ${intervals.join(', ')} days (change them in Settings). Rate each review honestly; the next date follows from it.`}>
          Revision queue
        </SectionTitle>
        {data.queue.length === 0 ? (
          <p className="text-sm text-muted">
            The queue is empty. Questions marked “Needs revision”, “Learning” or “Understood” are scheduled here.
          </p>
        ) : due.length === 0 ? (
          <p className="text-sm text-muted">Nothing due today. {upcoming.length ? `${upcoming.length} due in the next two weeks.` : ''}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {due.map((p) => {
              const q = qById.get(p.questionId)!;
              return (
                <li key={p.questionId} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <a href={href(`/q/${q.id}`)} className="block truncate text-sm font-medium text-text hover:underline">
                      {q.title}
                    </a>
                    <div className="text-xs text-muted">
                      {p.overdueDays > 0 ? `${p.overdueDays} day${p.overdueDays === 1 ? '' : 's'} overdue` : 'Due today'}
                      {p.lastReviewed ? ` · last reviewed ${formatDay(p.lastReviewed.slice(0, 10))}` : ' · never reviewed'}
                    </div>
                  </div>
                  <div className="flex gap-1" role="group" aria-label={`Rate your review of ${q.title}`}>
                    {REVIEW_OUTCOMES.map((o) => (
                      <Button key={o} size="sm" title={OUTCOME_HINTS[o]} disabled={busy === q.id} onClick={() => review(q.id, o)}>
                        {OUTCOME_LABELS[o]}
                      </Button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {upcoming.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-xs text-muted">Upcoming in the next 14 days ({upcoming.length})</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {upcoming.map((p) => (
                <li key={p.questionId} className="flex justify-between gap-3 text-xs">
                  <a href={href(`/q/${p.questionId}`)} className="truncate text-text hover:underline">
                    {qById.get(p.questionId)?.title}
                  </a>
                  <span className="shrink-0 text-muted">{formatDay(p.due)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <TopicCard
          title="Weak topics"
          description={`Topics with at least ${MIN_TOPIC_QUESTIONS} questions of known outcome where under half are solved, or solving takes 3+ attempts on average.`}
          topics={data.weak}
          empty="No weak topics detected — or not enough data yet."
        />
        <TopicCard
          title="Strong topics"
          description={`Topics with at least ${MIN_TOPIC_QUESTIONS} questions, 80%+ solved and (when known) under 2 attempts on average.`}
          topics={data.strong}
          empty="Not enough data yet."
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle description={`Patterns found in your “What I got wrong” notes on at least ${MIN_MISTAKE_EVIDENCE} questions.`}>
            Recurring mistakes
          </SectionTitle>
          {data.mistakes.length === 0 ? (
            <p className="text-sm text-muted">None found. Writing down what went wrong after each question makes this useful.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.mistakes.map((m) => (
                <li key={m.id} className="text-sm">
                  <div className="font-medium">{m.label}</div>
                  <div className="text-xs text-muted">{m.reason}</div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {m.questionIds.slice(0, 5).map((id) => (
                      <a key={id} href={href(`/q/${id}`)} className="text-accent hover:underline">
                        {qById.get(id)?.title}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <WeeklyReport week={data.week} lastWeek={data.lastWeek} />
      </div>
      {aiStats && <WeeklyAiCard stats={aiStats} />}
    </div>
  );
}

function TopicCard({ title, description, topics, empty }: { title: string; description: string; topics: TopicInsight[]; empty: string }) {
  return (
    <Card className="p-5">
      <SectionTitle description={description}>{title}</SectionTitle>
      {topics.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {topics.slice(0, 8).map((t) => (
            <li key={t.topic} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <a href={href('/questions', { topic: t.topic })} className="font-medium text-text hover:underline">
                {t.topic}
              </a>
              <span className="text-right text-xs text-muted">{t.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
