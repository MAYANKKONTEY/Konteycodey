import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { formatDuration, formatLocalDate, formatLocalDateTime } from '../../core/format';
import { todayKey } from '../../core/heatmap';
import { describeEvent } from '../../core/history';
import { timeToFirstSolve } from '../../core/analytics';
import { assignmentKey } from '../../core/identity';
import { reviewPlan } from '../../core/insights';
import { noteSections } from '../../core/notes';
import { Markdown } from '../../ui/Markdown';
import { REVIEW_OUTCOMES, SOLUTION_ORIGIN_LABELS, type Attempt, type Provenance, type Question, type Solution, type TrackedField } from '../../core/model';
import { LANGUAGES, languageName, REVISION_LABELS, REVISION_STATUSES, STATUS_LABELS, subjectName, type RevisionStatus } from '../../core/taxonomy';
import { db } from '../../db/database';
import { addReview, addSolution, deleteQuestion, patchQuestion, type NewSolution } from '../../db/questions';
import { formatDay } from '../../ui/charts';
import { requestSync } from '../../ui/sync';
import { repoUrl, useGithub } from '../../ui/useGithub';
import { useSettings } from '../../ui/useSettings';
import { OUTCOME_HINTS, OUTCOME_LABELS } from './AnalyticsPage';
import { PLATFORM_NAMES } from '../../platforms/registry';
import { QuestionAiCard } from '../ai';
import { REVISION_CARD_ID, SelfReviewCard } from '../SelfReviewCard';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  DifficultyBadge,
  EmptyState,
  ExternalLink,
  Field,
  ProvenanceTag,
  SectionTitle,
  Select,
  StatusBadge,
  Textarea,
} from '../../ui/components';
import { href, navigate, useRoute } from '../../ui/router';

export function QuestionDetailPage({ id }: { id: string }) {
  const question = useLiveQuery(() => db.questions.get(id), [id], null);
  const [settings] = useSettings();
  const sessions = useLiveQuery(() => db.activitySessions.where('questionId').equals(id).toArray(), [id]);
  const parts = useLiveQuery(async () => {
    const q = await db.questions.get(id);
    const key = q ? assignmentKey(q) : null;
    if (!key) return [];
    const all = await db.questions.filter((x) => x.id !== id && x.assignment != null && assignmentKey(x) === key).toArray();
    return all.sort((a, b) => (a.assignment!.part ?? '').localeCompare(b.assignment!.part ?? '', undefined, { numeric: true }) || a.title.localeCompare(b.title));
  }, [id, question?.assignment?.title, question?.platformId]);
  const solutions = useLiveQuery(
    async () => (await db.solutions.where('questionId').equals(id).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [id],
  );
  const attempts = useLiveQuery(() => db.attempts.where('questionId').equals(id).sortBy('attemptNumber'), [id]);
  const events = useLiveQuery(async () => (await db.events.where('questionId').equals(id).toArray()).sort((a, b) => b.at.localeCompare(a.at)), [id]);
  const reviews = useLiveQuery(() => db.reviews.where('questionId').equals(id).toArray(), [id]);
  const gh = useGithub();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alsoRemote, setAlsoRemote] = useState(false);
  const { params } = useRoute();
  const saved = params.get('saved');

  if (question === null) return <p className="text-sm text-muted">Loading…</p>;
  if (question === undefined)
    return (
      <Card>
        <EmptyState title="Question not found" action={<Button onClick={() => navigate(href('/questions'))}>Back to all questions</Button>}>
          It may have been deleted.
        </EmptyState>
      </Card>
    );

  const q = question;
  const platform = q.platformId === 'other' && q.platformLabel ? q.platformLabel : PLATFORM_NAMES[q.platformId];

  async function onDelete() {
    await deleteQuestion(q.id, { removeFromGitHub: alsoRemote });
    if (alsoRemote) void requestSync('change');
    navigate(href('/questions'));
  }

  const plan = reviewPlan(q, reviews ?? [], todayKey(), settings?.revisionIntervals);
  const firstSolve = timeToFirstSolve(q, attempts ?? [], sessions ?? []);
  const syncLabel = { local_only: 'Not synced yet', pending: 'Waiting to sync', synced: 'Synced', error: 'Sync failed' }[q.sync.state];

  return (
    <div className="flex flex-col gap-6">
      {saved && (
        <div role="status" className="rounded-lg border border-success/40 bg-success/10 px-4 py-2.5 text-sm text-success">
          {saved === 'created' ? 'Question saved to your library.' : 'Changes saved.'}
        </div>
      )}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <a href={href('/questions')} className="text-xs text-muted hover:text-text">
            ← All questions
          </a>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">{q.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone="accent">{platform}</Badge>
            <DifficultyBadge difficulty={q.difficulty} label={q.platformDifficulty} />
            <StatusBadge status={q.status} />
            {q.url && <ExternalLink href={q.url}>Open on {platform} ↗</ExternalLink>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate(href(`/q/${q.id}/edit`))}>Edit</Button>
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        </div>
      </header>

      {confirmDelete && (
        <div role="alertdialog" aria-label="Delete question" className="flex flex-col gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
          <p>
            Delete “{q.title}”, its solutions, attempts, notes and history from this browser? This cannot be undone. Tracked time stays in your
            activity history.
          </p>
          {q.sync.remotePath && gh?.config && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={alsoRemote} onChange={(e) => setAlsoRemote(e.target.checked)} />
              Also remove its folder <span className="font-mono text-xs">{q.sync.remotePath}</span> from GitHub (a removal commit; git history keeps it)
            </label>
          )}
          <div className="flex gap-2">
            <Button variant="danger" onClick={onDelete}>
              Delete permanently
            </Button>
            <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        <div className="flex min-w-0 flex-col gap-6">
          {q.description && (
            <Card className="p-5">
              <SectionTitle>Description</SectionTitle>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-text">{q.description}</p>
            </Card>
          )}
          <SolutionsCard question={q} solutions={solutions ?? []} />
          <NotesCard question={q} />
          <SelfReviewCard question={q} attempts={attempts ?? []} solutions={solutions ?? []} reviews={reviews ?? []} />
          <QuestionAiCard question={q} solutions={solutions ?? []} attempts={attempts ?? []} platformName={platform} />
          <AttemptsCard attempts={attempts ?? []} />
          <Card className="p-5">
            <SectionTitle description="Append-only: every change to this question, oldest at the bottom.">History</SectionTitle>
            {!events?.length ? (
              <p className="text-sm text-muted">No history recorded.</p>
            ) : (
              <ol className="flex flex-col gap-1.5 text-sm">
                {events.map((e) => (
                  <li key={e.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      {describeEvent(e)}
                      {e.via === 'import' && <span className="ml-1 text-xs text-subtle">(import)</span>}
                    </span>
                    <span className="text-xs tabular-nums text-subtle">{formatLocalDateTime(e.at)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="flex h-fit flex-col gap-6">
        <div id={REVISION_CARD_ID} className="scroll-mt-6">
        <Card className="p-5">
          <SectionTitle description={plan ? `Next review ${plan.due <= todayKey() ? (plan.overdueDays > 0 ? `${plan.overdueDays}d overdue` : 'today') : formatDay(plan.due)}` : undefined}>
            Revision
          </SectionTitle>
          <Select
            aria-label="Revision status"
            value={q.revisionStatus}
            onChange={(e) => {
              void patchQuestion(q.id, { revisionStatus: e.target.value as RevisionStatus }).then(() => requestSync('change'));
            }}
          >
            {REVISION_STATUSES.map((r) => (
              <option key={r} value={r}>{REVISION_LABELS[r]}</option>
            ))}
          </Select>
          {plan && (
            <div className="mt-3">
              <div className="mb-1.5 text-xs text-muted">Reviewed it just now? Rate how it went:</div>
              <div className="flex flex-wrap gap-1">
                {REVIEW_OUTCOMES.map((o) => (
                  <Button key={o} size="sm" title={OUTCOME_HINTS[o]} onClick={() => void addReview(q.id, o)}>
                    {OUTCOME_LABELS[o]}
                  </Button>
                ))}
              </div>
              <div className="mt-2 text-xs text-subtle">{reviews?.length ?? 0} review{reviews?.length === 1 ? '' : 's'} so far</div>
            </div>
          )}
        </Card>
        </div>
        <Card className="p-5">
          <SectionTitle>Details</SectionTitle>
          <dl className="flex flex-col gap-3 text-sm">
            <Meta label="Question ID" field="platformQuestionId" q={q}>
              {q.platformQuestionId ? <span className="font-mono">{q.platformQuestionId}</span> : '—'}
            </Meta>
            <Meta label="Subject" field="subject" q={q}>{subjectName(q.subject)}</Meta>
            <Meta label="Topics" field="topics" q={q}>
              {q.topics.length ? (
                <div className="flex flex-wrap gap-1">
                  {q.topics.map((t) => <Badge key={t}>{t}</Badge>)}
                </div>
              ) : '—'}
            </Meta>
            <Meta label="Difficulty" field="difficulty" q={q}>
              <DifficultyBadge difficulty={q.difficulty} label={q.platformDifficulty} />
              {q.platformDifficulty && q.difficulty !== 'custom' && <span className="ml-2 text-xs text-subtle">platform: {q.platformDifficulty}</span>}
            </Meta>
            <Meta label="Attempts" field="attemptCount" q={q}>{q.attemptCount ?? 'Unknown'}</Meta>
            <Meta label="Time spent" field="activeSeconds" q={q}>{q.activeSeconds == null ? 'Unknown' : formatDuration(q.activeSeconds)}</Meta>
            <Meta label="Solved" field="solvedAt" q={q}>{q.solvedAt ? formatLocalDateTime(q.solvedAt) : '—'}</Meta>
            <Meta label="Time to first solve" q={q}>
              {firstSolve ? (
                <span title={`From ${formatLocalDateTime(firstSolve.startedAt)} (first recorded work) to ${formatLocalDateTime(firstSolve.solvedAt)}`}>
                  {formatDuration(firstSolve.elapsedSeconds)}
                  {firstSolve.activeSeconds !== null && <span className="text-muted"> · {formatDuration(firstSolve.activeSeconds)} active</span>}
                  {firstSolve.attempts !== null && (
                    <span className="text-muted"> · {firstSolve.attempts} attempt{firstSolve.attempts === 1 ? '' : 's'}</span>
                  )}
                  <span className="ml-1"><ProvenanceTag provenance="derived" /></span>
                </span>
              ) : (
                <span className="text-muted">{q.status === 'accepted' ? 'Not enough recorded to tell' : '—'}</span>
              )}
            </Meta>
            <Meta label="Complexity" q={q}>
              {q.timeComplexity || q.spaceComplexity ? (
                <span className="font-mono text-xs">
                  time {q.timeComplexity ?? '?'} · space {q.spaceComplexity ?? '?'}
                </span>
              ) : '—'}
            </Meta>
            <Meta label="Company tags" field="companyTags" q={q}>{q.companyTags.length ? q.companyTags.join(', ') : '—'}</Meta>
            <Meta label="Related concepts" field="concepts" q={q}>
              {q.concepts?.length ? (
                <div className="flex flex-wrap gap-1">
                  {q.concepts.map((c) => <Badge key={c}>{c}</Badge>)}
                </div>
              ) : '—'}
            </Meta>
            {q.assignment && (
              <Meta label="Assignment" q={q}>
                <div>
                  {q.assignment.title}
                  {q.assignment.part && <span className="text-muted"> · {q.assignment.part}</span>}
                </div>
                {parts && parts.length > 0 && (
                  <ul className="mt-1 flex flex-col gap-0.5 text-xs">
                    {parts.map((p) => (
                      <li key={p.id}>
                        <a href={href(`/q/${p.id}`)} className="text-accent hover:underline">
                          {p.assignment?.part ? `${p.assignment.part}: ` : ''}
                          {p.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </Meta>
            )}
            <Meta label="Revision" q={q}>{REVISION_LABELS[q.revisionStatus]}</Meta>
            <Meta label="GitHub" q={q}>
              {!gh?.config ? (
                <span className="text-muted">Not connected</span>
              ) : q.sync.state === 'synced' && q.sync.remotePath ? (
                <ExternalLink href={repoUrl(gh.config, q.sync.remotePath)}>{syncLabel} ↗</ExternalLink>
              ) : (
                <span className={q.sync.state === 'error' ? 'text-danger' : 'text-muted'} title={q.sync.lastError ?? undefined}>
                  {syncLabel}
                  {q.sync.state === 'error' && q.sync.lastError ? ` — ${q.sync.lastError}` : ''}
                </span>
              )}
            </Meta>
            <Meta label="Saved" q={q}>{formatLocalDate(q.createdAt)}</Meta>
            <Meta label="Updated" q={q}>{formatLocalDateTime(q.updatedAt)}</Meta>
          </dl>
        </Card>
        </div>
      </div>
    </div>
  );
}

function Meta({ label, field, q, children }: { label: string; field?: TrackedField; q: Question; children: ReactNode }) {
  const provenance: Provenance | undefined = field ? q.provenance[field] : undefined;
  return (
    <div>
      <dt className="mb-0.5 flex items-center gap-2 text-xs text-muted">
        {label}
        {provenance && <ProvenanceTag provenance={provenance} />}
      </dt>
      <dd className="text-text">{children}</dd>
    </div>
  );
}

function SolutionsCard({ question, solutions }: { question: Question; solutions: Solution[] }) {
  const [selected, setSelected] = useState(0);
  const [adding, setAdding] = useState(false);
  const current = solutions[Math.min(selected, solutions.length - 1)];

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <SectionTitle description="Your original submission is preserved; later changes are stored as separate revisions.">Solutions</SectionTitle>
        {!adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            Add solution
          </Button>
        )}
      </div>
      {adding && (
        <AddSolutionForm
          question={question}
          onDone={(added) => {
            setAdding(false);
            if (added) setSelected(solutions.length);
          }}
        />
      )}
      {solutions.length === 0 && !adding && <p className="text-sm text-muted">No code stored for this question yet.</p>}
      {solutions.length > 0 && current && (
        <>
          <div role="tablist" className="mb-3 flex flex-wrap gap-1">
            {solutions.map((s, i) => (
              <button
                key={s.id}
                role="tab"
                type="button"
                aria-selected={s.id === current.id}
                onClick={() => setSelected(i)}
                className={
                  'rounded-md border px-2.5 py-1 text-xs ' +
                  (s.id === current.id ? 'border-accent text-text' : 'border-border text-muted hover:text-text')
                }
              >
                {languageName(s.language)} · {SOLUTION_ORIGIN_LABELS[s.origin]}
              </button>
            ))}
          </div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <Badge tone={current.author === 'ai' ? 'warning' : 'accent'}>{current.author === 'ai' ? 'AI-generated' : 'Written by you'}</Badge>
            <span>Stored {formatLocalDateTime(current.createdAt)}</span>
          </div>
          <CodeBlock code={current.code} language={current.language} />
        </>
      )}
    </Card>
  );
}

function AddSolutionForm({ question, onDone }: { question: Question; onDone: (added: boolean) => void }) {
  const [language, setLanguage] = useState(question.languages[0] ?? '');
  const [origin, setOrigin] = useState<NewSolution['origin']>('submitted');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!language) return setError('Choose a language.');
    if (!code.trim()) return setError('Paste the code first.');
    try {
      await addSolution(question.id, { language, code, origin });
      void requestSync('change');
      onDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  }

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-md border border-border p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Language" htmlFor="s-lang">
          <Select id="s-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="">Choose…</option>
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Kind" htmlFor="s-origin">
          <Select id="s-origin" value={origin} onChange={(e) => setOrigin(e.target.value as NewSolution['origin'])}>
            <option value="submitted">Submitted solution</option>
            <option value="revision">Later revision</option>
            <option value="optimized">Optimized version</option>
          </Select>
        </Field>
      </div>
      <Field label="Code" htmlFor="s-code" error={error ?? undefined}>
        <Textarea id="s-code" rows={10} spellCheck={false} className="font-mono text-[13px]" value={code} onChange={(e) => setCode(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={() => onDone(false)}>Cancel</Button>
        <Button size="sm" variant="primary" onClick={save}>Save solution</Button>
      </div>
    </div>
  );
}

function NotesCard({ question }: { question: Question }) {
  const filled = noteSections(question);
  return (
    <Card className="p-5">
      <SectionTitle description="Private to you. Never included in a public portfolio unless you choose to.">Learning notes</SectionTitle>
      {filled.length === 0 ? (
        <p className="text-sm text-muted">
          No notes yet.{' '}
          <a href={href(`/q/${question.id}/edit`)} className="text-accent hover:underline">
            Add what you learned
          </a>
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {filled.map((sec) => (
            <div key={sec.key}>
              <h3 className="mb-1 text-xs font-medium text-muted">{sec.heading}</h3>
              <Markdown source={sec.body} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function AttemptsCard({ attempts }: { attempts: Attempt[] }) {
  // Runtime and memory as the platform reported them; columns appear only when some attempt has them.
  const showRuntime = attempts.some((a) => a.runtimeMs !== null);
  const showMemory = attempts.some((a) => a.memoryKb !== null);
  return (
    <Card className="p-5">
      <SectionTitle description="Every recorded submission, failed ones included. Verdicts are kept exactly as the platform reported them.">
        Attempts
      </SectionTitle>
      {attempts.length === 0 ? (
        <p className="text-sm text-muted">No attempts recorded. Imports from Codeforces record every submission; other platforms record what you enter.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-border">
                {['#', 'Result', 'Platform verdict', 'Language', ...(showRuntime ? ['Runtime'] : []), ...(showMemory ? ['Memory'] : []), 'Submitted'].map((h) => (
                  <th key={h} scope="col" className="px-2 py-1.5 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {attempts.map((a) => (
                <tr key={a.id} className="border-b border-border last:border-0">
                  <td className="px-2 py-1.5 tabular-nums text-muted">{a.attemptNumber}</td>
                  <td className="px-2 py-1.5">{STATUS_LABELS[a.status]}</td>
                  <td className="px-2 py-1.5 font-mono text-xs text-muted">{a.platformVerdict ?? '—'}</td>
                  <td className="px-2 py-1.5 text-muted">{a.language ? languageName(a.language) : '—'}</td>
                  {showRuntime && <td className="px-2 py-1.5 tabular-nums text-muted">{a.runtimeMs !== null ? `${a.runtimeMs.toLocaleString()} ms` : '—'}</td>}
                  {showMemory && <td className="px-2 py-1.5 tabular-nums text-muted">{a.memoryKb !== null ? formatMemory(a.memoryKb) : '—'}</td>}
                  <td className="px-2 py-1.5 text-muted">{formatLocalDateTime(a.submittedAt ?? a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

const formatMemory = (kb: number) => (kb >= 1024 ? `${(kb / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB` : `${kb.toLocaleString()} KB`);
