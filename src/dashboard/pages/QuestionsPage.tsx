import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDuration, formatLocalDate } from '../../core/format';
import type { Question } from '../../core/model';
import { PLATFORM_IDS } from '../../core/model';
import { DATE_FIELD_LABELS, DATE_FIELDS, paginate, searchQuestions, SORT_KEYS, type DateField, type QuestionFilters, type SortKey } from '../../core/search';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayParam = (v: string | null) => (v && DAY_RE.test(v) ? v : undefined);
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
import { libraryToMarkdown, questionsToCsv } from '../../core/export';
import { exportBackup } from '../../db/backup';
import { db } from '../../db/database';
import { PLATFORM_NAMES } from '../../platforms/registry';
import { Badge, Button, Card, DifficultyBadge, EmptyState, Input, Select, Stat, StatusBadge } from '../../ui/components';
import { downloadJson, downloadText, timestampForFilename } from '../../ui/download';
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
  const from = dayParam(params.get('from'));
  const to = dayParam(params.get('to'));
  const dateParam = params.get('date');
  const dateField: DateField = DATE_FIELDS.includes(dateParam as DateField) ? (dateParam as DateField) : 'saved';
  const filters: QuestionFilters = {
    platformId: params.get('platform') ?? undefined,
    subject: params.get('subject') ?? undefined,
    difficulty: (params.get('difficulty') as NormalizedDifficulty | null) ?? undefined,
    language: params.get('language') ?? undefined,
    status: (params.get('status') as SubmissionStatus | null) ?? undefined,
    topic: params.get('topic') ?? undefined,
    syncState: (params.get('sync') as Question['sync']['state'] | null) ?? undefined,
    dateField: from || to ? dateField : undefined,
    from,
    to,
  };
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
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
  useEffect(() => {
    if (!all) return;
    const ids = new Set(all.map((q) => q.id));
    setSelected((sel) => (([...sel].every((id) => ids.has(id))) ? sel : new Set([...sel].filter((id) => ids.has(id)))));
  }, [all]);

  const pageIds = paged.items.map((q) => q.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const toggle = (id: string) =>
    setSelected((sel) => {
      const next = new Set(sel);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function exportSelected(kind: 'json' | 'csv' | 'md') {
    setExporting(true);
    try {
      const ids = [...selected];
      const stamp = timestampForFilename();
      if (kind === 'json') return downloadJson(`konteycodey-selection-${stamp}.json`, await exportBackup(ids));
      const qs = (await db.questions.bulkGet(ids)).filter((q): q is Question => !!q);
      if (kind === 'csv') {
        const attempts = await db.attempts.where('questionId').anyOf(ids).toArray();
        return downloadText(`konteycodey-questions-${stamp}.csv`, questionsToCsv(qs, attempts), 'text/csv;charset=utf-8');
      }
      const solutions = await db.solutions.where('questionId').anyOf(ids).toArray();
      downloadText(`konteycodey-questions-${stamp}.md`, libraryToMarkdown(qs, solutions), 'text/markdown;charset=utf-8');
    } finally {
      setExporting(false);
    }
  }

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
              <FilterSelect label="GitHub" value={filters.syncState} onChange={(v) => update({ sync: v })}
                options={(Object.keys(SYNC_LABELS) as Array<Question['sync']['state']>).map((k) => [k, SYNC_LABELS[k]])} />
              <fieldset className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <legend className="sr-only">Date range</legend>
                <Select
                  aria-label="Date to filter by"
                  value={dateField}
                  onChange={(e) => update({ date: e.target.value === 'saved' ? undefined : e.target.value })}
                  className="w-auto"
                >
                  {DATE_FIELDS.map((f) => (
                    <option key={f} value={f}>
                      {DATE_FIELD_LABELS[f]}
                    </option>
                  ))}
                </Select>
                <Input
                  type="date"
                  aria-label="From date"
                  value={from ?? ''}
                  max={to}
                  onChange={(e) => update({ from: e.target.value || undefined })}
                  className="w-auto"
                />
                <span aria-hidden="true">–</span>
                <Input
                  type="date"
                  aria-label="To date"
                  value={to ?? ''}
                  min={from}
                  onChange={(e) => update({ to: e.target.value || undefined })}
                  className="w-auto"
                />
                {(from || to) && (
                  <Button size="sm" onClick={() => update({ from: undefined, to: undefined, date: undefined })} aria-label="Clear date range">
                    ×
                  </Button>
                )}
              </fieldset>
              {filters.topic && (
                <Button size="sm" onClick={() => update({ topic: undefined })} aria-label={`Remove topic filter ${filters.topic}`}>
                  Topic: {filters.topic} ×
                </Button>
              )}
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

            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-border bg-accent-soft px-3 py-2 text-sm" role="region" aria-label="Selection">
                <span className="font-medium">{selected.size} selected</span>
                {selected.size < results.length && (
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(results.map((q) => q.id)))}>
                    Select all {results.length} results
                  </Button>
                )}
                <span className="ml-auto flex gap-2">
                  <Button size="sm" disabled={exporting} onClick={() => void exportSelected('csv')}>Export CSV</Button>
                  <Button size="sm" disabled={exporting} onClick={() => void exportSelected('md')}>Export Markdown</Button>
                  <Button size="sm" disabled={exporting} onClick={() => void exportSelected('json')}>Export backup (JSON)</Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
                </span>
              </div>
            )}

            {results.length === 0 ? (
              <EmptyState title="No questions match">Try a different search or clear the filters.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-muted">
                    <tr className="border-b border-border">
                      <th scope="col" className="w-8 px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label="Select all on this page"
                          checked={allOnPage}
                          onChange={() =>
                            setSelected((sel) => {
                              const next = new Set(sel);
                              for (const id of pageIds) {
                                if (allOnPage) next.delete(id);
                                else next.add(id);
                              }
                              return next;
                            })
                          }
                        />
                      </th>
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
                        <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={`Select ${q.title}`} checked={selected.has(q.id)} onChange={() => toggle(q.id)} />
                        </td>
                        <td className="max-w-72 px-3 py-2.5">
                          <a href={href(`/q/${q.id}`)} className="block truncate font-medium text-text" onClick={(e) => e.stopPropagation()}>
                            {q.title}
                          </a>
                          {q.platformQuestionId && !isOpaqueId(q.platformQuestionId) && <div className="truncate font-mono text-[11px] text-subtle">{q.platformQuestionId}</div>}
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

/** IDs such as NextWave's UUIDs mean nothing to read in a list; they stay on the question's own page and in search. */
const isOpaqueId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
