import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { formatDuration, formatLocalDate, formatLocalDateTime } from '../../core/format';
import { SOLUTION_ORIGIN_LABELS, type Provenance, type Question, type Solution, type TrackedField } from '../../core/model';
import { LANGUAGES, languageName, REVISION_LABELS, subjectName } from '../../core/taxonomy';
import { db } from '../../db/database';
import { addSolution, deleteQuestion, type NewSolution } from '../../db/questions';
import { PLATFORM_NAMES } from '../../platforms/registry';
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
  const solutions = useLiveQuery(
    async () => (await db.solutions.where('questionId').equals(id).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [id],
  );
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
    if (!confirm(`Delete “${q.title}” and all of its solutions from this browser? This cannot be undone.`)) return;
    await deleteQuestion(q.id);
    navigate(href('/questions'));
  }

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
          <h1 className="mt-2 text-xl font-semibold tracking-tight">{q.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone="accent">{platform}</Badge>
            <DifficultyBadge difficulty={q.difficulty} label={q.platformDifficulty} />
            <StatusBadge status={q.status} />
            {q.url && <ExternalLink href={q.url}>Open on {platform} ↗</ExternalLink>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate(href(`/q/${q.id}/edit`))}>Edit</Button>
          <Button variant="danger" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </header>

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
        </div>

        <Card className="h-fit p-5">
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
            <Meta label="Complexity" q={q}>
              {q.timeComplexity || q.spaceComplexity ? (
                <span className="font-mono text-xs">
                  time {q.timeComplexity ?? '?'} · space {q.spaceComplexity ?? '?'}
                </span>
              ) : '—'}
            </Meta>
            <Meta label="Company tags" field="companyTags" q={q}>{q.companyTags.length ? q.companyTags.join(', ') : '—'}</Meta>
            <Meta label="Revision" q={q}>{REVISION_LABELS[q.revisionStatus]}</Meta>
            <Meta label="GitHub" q={q}>
              <span className="text-muted">Not synced — GitHub sync arrives in Phase 3</span>
            </Meta>
            <Meta label="Saved" q={q}>{formatLocalDate(q.createdAt)}</Meta>
            <Meta label="Updated" q={q}>{formatLocalDateTime(q.updatedAt)}</Meta>
          </dl>
        </Card>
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
  const sections: Array<[string, string | null]> = [
    ['My approach', question.notes.approach],
    ['What I got wrong', question.notes.mistakes],
    ['What I learned', question.notes.learned],
    ['Other notes', question.notes.general],
  ];
  const filled = sections.filter(([, v]) => v);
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
          {filled.map(([label, value]) => (
            <div key={label}>
              <h3 className="mb-1 text-xs font-medium text-muted">{label}</h3>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{value}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
