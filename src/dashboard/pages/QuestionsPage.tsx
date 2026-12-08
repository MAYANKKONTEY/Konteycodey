import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef } from 'react';
import { formatDuration, formatLocalDate } from '../../core/format';
import type { Question } from '../../core/model';
import { PLATFORM_IDS } from '../../core/model';
import { paginate, searchQuestions, SORT_KEYS, type QuestionFilters, type SortKey } from '../../core/search';
import {
  DIFFICULTY_LABELS,
  languageName,
  NORMALIZED_DIFFICULTIES,
  STATUS_LABELS,
  SUBMISSION_STATUSES,
  subjectName,
  type NormalizedDifficulty,
  type SubmissionStatus,
} from '../../core/taxonomy';
import { db } from '../../db/database';
import { PLATFORM_NAMES } from '../../platforms/registry';
import { Badge, Button, Card, DifficultyBadge, EmptyState, Input, Select, Stat, StatusBadge } from '../../ui/components';
import { href, navigate } from '../../ui/router';

const PAGE_SIZE = 25;

const SORT_LABELS: Record<SortKey, string> = {
  relevance: 'Best match',
  updated: 'Recently updated',
  created: 'Recently saved',
  solved: 'Solved date',
  title: 'Title (A–Z)',
  difficulty: 'Difficulty',
  time: 'Active time',
};

const SYNC_LABELS: Record<Question['sync']['state'], string> = {
  local_only: 'Local only',
  pending: 'Pending',
  synced: 'Synced',
  error: 'Sync error',
};

function platformLabel(q: Question): string {
  return q.platformId === 'other' && q.platformLabel ? q.platformLabel : PLATFORM_NAMES[q.platformId];
}

export function QuestionsPage({ params }: { params: URLSearchParams }) {
  const all = useLiveQuery(() => db.questions.toArray(), []);
  const searchRef = useRef<HTMLInputElement>(null);

  const query = params.get('q') ?? '';
  const filters: QuestionFilters = {
    platformId: params.get('platform') ?? undefined,
    subject: params.get('subject') ?? undefined,
    difficulty: (params.get('difficulty') as NormalizedDifficulty | null) ?? undefined,
    language: params.get('language') ?? undefined,
    status: (params.get('status') as SubmissionStatus | null) ?? undefined,
  };
  const sortParam = params.get('sort');
  const sort = SORT_KEYS.includes(sortParam as SortKey) ? (sortParam as SortKey) : undefined;
  const page = Number(params.get('page') ?? '1') || 1;
  const hasFilters = Boolean(query || Object.values(filters).some(Boolean));

  const update = (patch: Record<string, string | undefined>) => {
    const next: Record<string, string | undefined> = Object.fromEntries(params.entries());
    Object.assign(next, patch);
    if (!('page' in patch)) delete next.page;
    navigate(href('/questions', next), { replace: true });
  };

  // "/" focuses search, like GitHub and Linear.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const results = useMemo(() => (all ? searchQuestions(all, { query, filters, sort }) : []), [all, query, sort, ...Object.values(filters)]);
  const paged = paginate(results, page, PAGE_SIZE);

  // Facet options come from the records that exist, so every option returns results.
  const facets = useMemo(() => {
    const subjects = new Set<string>();
    const languages = new Set<string>();
    for (const q of all ?? []) {
      subjects.add(q.subject);
      q.languages.forEach((l) => languages.add(l));
    }
    return { subjects: [...subjects].sort(), languages: [...languages].sort() };
  }, [all]);

  const stats = useMemo(() => {
    const qs = all ?? [];
    return {
      total: qs.length,
      accepted: qs.filter((q) => q.status === 'accepted').length,
      platforms: new Set(qs.map((q) => (q.platformId === 'other' ? `other:${q.platformLabel ?? ''}` : q.platformId))).size,
      languages: new Set(qs.flatMap((q) => q.languages)).size,
    };
  }, [all]);

  if (all === undefined) return <p className="text-sm text-muted">Loading your library…</p>;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">All questions</h1>
          <p className="mt-1 text-sm text-muted">Every question you have captured, searchable and filterable.</p>
        </div>
        <Button variant="primary" onClick={() => navigate(href('/capture'))}>
          New question
        </Button>
      </header>

      {all.length === 0 ? (
        <Card>
          <EmptyState
            title="Your library is empty"
            action={
              <Button variant="primary" onClick={() => navigate(href('/capture'))}>
                Capture your first question
              </Button>
            }
          >
            Open a question on NextWave, LeetCode, HackerRank, CodeChef or Codeforces and click the konteyCodey icon, or add any
            question by hand. Everything is stored locally in this browser.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Questions" value={stats.total} hint="Unique questions in your library" />
            <Stat label="Accepted" value={stats.accepted} hint="Questions whose recorded outcome is Accepted" />
            <Stat label="Platforms" value={stats.platforms} />
            <Stat label="Languages" value={stats.languages} hint="Distinct languages across stored solutions" />
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
              <Input
                ref={searchRef}
                type="search"
                aria-label="Search questions"
                placeholder="Search title, topic, notes, ID…  ( / )"
                value={query}
                onChange={(e) => update({ q: e.target.value || undefined })}
                className="w-72"
              />
              <FilterSelect label="Platform" value={filters.platformId} onChange={(v) => update({ platform: v })}
                options={PLATFORM_IDS.map((p) => [p, PLATFORM_NAMES[p]])} />
              <FilterSelect label="Subject" value={filters.subject} onChange={(v) => update({ subject: v })}
                options={facets.subjects.map((s) => [s, subjectName(s)])} />
              <FilterSelect label="Difficulty" value={filters.difficulty} onChange={(v) => update({ difficulty: v })}
                options={NORMALIZED_DIFFICULTIES.map((d) => [d, DIFFICULTY_LABELS[d]])} />
              <FilterSelect label="Language" value={filters.language} onChange={(v) => update({ language: v })}
                options={facets.languages.map((l) => [l, languageName(l)])} />
              <FilterSelect label="Status" value={filters.status} onChange={(v) => update({ status: v })}
                options={SUBMISSION_STATUSES.map((s) => [s, STATUS_LABELS[s]])} />
              <Select aria-label="Sort" value={sort ?? ''} onChange={(e) => update({ sort: e.target.value || undefined })} className="w-auto">
                <option value="">Sort: {query ? 'Best match' : 'Recently updated'}</option>
                {SORT_KEYS.map((k) => (
                  <option key={k} value={k}>
                    Sort: {SORT_LABELS[k]}
                  </option>
                ))}
              </Select>
              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={() => navigate(href('/questions'), { replace: true })}>
                  Clear
                </Button>
              )}
              <span className="ml-auto text-xs tabular-nums text-muted" aria-live="polite">
                {results.length} {results.length === 1 ? 'result' : 'results'}
              </span>
            </div>

            {results.length === 0 ? (
              <EmptyState title="No questions match">Try a different search or clear the filters.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-muted">
                    <tr className="border-b border-border">
                      {['Question', 'Platform', 'Subject', 'Topic', 'Difficulty', 'Language', 'Attempts', 'Active time', 'Solved', 'Status', 'GitHub'].map((h) => (
                        <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {paged.items.map((q) => (
                      <tr
                        key={q.id}
                        className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-2"
                        onClick={() => navigate(href(`/q/${q.id}`))}
                      >
                        <td className="max-w-72 px-3 py-2.5">
                          <a href={href(`/q/${q.id}`)} className="block truncate font-medium text-text" onClick={(e) => e.stopPropagation()}>
                            {q.title}
                          </a>
                          {q.platformQuestionId && <div className="truncate font-mono text-[11px] text-subtle">{q.platformQuestionId}</div>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-muted">{platformLabel(q)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-muted">{subjectName(q.subject)}</td>
                        <td className="max-w-40 truncate px-3 py-2.5 text-muted" title={q.topics.join(', ')}>
                          {q.topics[0] ?? '—'}
                          {q.topics.length > 1 && <span className="text-subtle"> +{q.topics.length - 1}</span>}
                        </td>
                        <td className="px-3 py-2.5">
                          <DifficultyBadge difficulty={q.difficulty} label={q.platformDifficulty} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-muted">{q.languages.map(languageName).join(', ') || '—'}</td>
                        <td className="px-3 py-2.5 tabular-nums text-muted">{q.attemptCount ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-muted">{formatDuration(q.activeSeconds)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-muted">{formatLocalDate(q.solvedAt)}</td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={q.status} />
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge>{SYNC_LABELS[q.sync.state]}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {paged.pageCount > 1 && (
              <div className="flex items-center justify-end gap-2 border-t border-border p-3 text-xs text-muted">
                <span className="tabular-nums">
                  Page {paged.page} of {paged.pageCount}
                </span>
                <Button size="sm" disabled={paged.page <= 1} onClick={() => update({ page: String(paged.page - 1) })}>
                  Previous
                </Button>
                <Button size="sm" disabled={paged.page >= paged.pageCount} onClick={() => update({ page: String(paged.page + 1) })}>
                  Next
                </Button>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: Array<[string, string]>;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <Select aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} className="w-auto">
      <option value="">{label}: All</option>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {label}: {l}
        </option>
      ))}
    </Select>
  );
}
