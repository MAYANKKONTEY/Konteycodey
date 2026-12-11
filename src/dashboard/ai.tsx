/**
 * Dashboard surfaces of the optional AI assistant. Every answer is shown
 * under an "AI-generated" label with the model that wrote it, and nothing is
 * sent until the user presses Send after seeing the exact request.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AI_TASK_LABELS,
  QUESTION_AI_TASKS,
  answerSource,
  buildQuestionPrompt,
  buildWeeklyPrompt,
  firstCodeBlock,
  modelDisplayName,
  taskNeedsSolution,
  type AiPrompt,
  type AiResult,
  type AiTask,
  type QuestionAiTask,
  type WeeklyStats,
} from '../core/ai';
import { formatLocalDateTime } from '../core/format';
import { NOTE_FIELDS, SOLUTION_ORIGIN_LABELS, type Attempt, type Question, type Solution } from '../core/model';
import { languageName } from '../core/taxonomy';
import { getAiKey } from '../ai/client';
import { aiTarget, hostOf, runPrompt, type AiTarget } from '../ai/run';
import { deleteAiResult, listAiResults, saveAiResult } from '../db/ai';
import { addAiSolution } from '../db/questions';
import { Markdown } from '../ui/Markdown';
import { Badge, Button, Card, Field, SectionTitle, Segmented, Select } from '../ui/components';
import { href } from '../ui/router';
import { requestSync } from '../ui/sync';
import { useSettings } from '../ui/useSettings';

/** Whether the chosen provider has what it needs (a key, when it needs one, and a model). */
function useReady(target: AiTarget | null): { ready: boolean; missing: string } | null {
  return useLiveQuery(
    async () => {
      if (!target) return null;
      const p = target.provider;
      if (p.key === 'required' && (await getAiKey(p.id)) === null) return { ready: false, missing: `your ${p.name} API key` };
      if (!target.baseUrl) return { ready: false, missing: `the API address for ${p.name}` };
      if (!target.model) return { ready: false, missing: `a ${p.name} model` };
      return { ready: true, missing: '' };
    },
    [target?.provider.id, target?.baseUrl, target?.model],
    null,
  );
}

/** Short name for buttons: "Send to Groq", "Send to Claude". */
function shortName(target: AiTarget): string {
  if (target.provider.id === 'anthropic') return 'Claude';
  if (target.provider.id === 'custom') return hostOf(target.baseUrl) || 'the API';
  return target.provider.name.replace(/ \(on this computer\)$/, '');
}

/** Runs one request and stores the answer. */
function useAiRun() {
  const [settings] = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const target = useMemo(() => (settings ? aiTarget(settings) : null), [settings]);

  async function run(prompt: AiPrompt, meta: { task: AiTask; questionId: string | null; solutionId: string | null }): Promise<AiResult | null> {
    if (!settings || !target) return null;
    setBusy(true);
    setError(null);
    try {
      const apiKey = target.provider.key === 'none' ? null : await getAiKey(target.provider.id);
      const answer = await runPrompt(target, prompt, { apiKey });
      return await saveAiResult({
        ...meta,
        provider: target.provider.id,
        requestedModel: target.model,
        model: answer.model,
        fellBack: answer.fellBack,
        effort: target.effort,
        text: answer.text,
        truncated: answer.truncated,
        inputTokens: answer.inputTokens,
        outputTokens: answer.outputTokens,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request failed.');
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { settings, target, busy, error, run };
}

function destination(target: AiTarget): string {
  const p = target.provider;
  const where = `To ${hostOf(target.baseUrl)}`;
  const model = p.id === 'anthropic' ? modelDisplayName(target.model) : target.model || 'no model chosen';
  const cost =
    p.group === 'local'
      ? 'runs on your computer; nothing leaves it'
      : p.id === 'anthropic'
        ? 'billed to your Anthropic account'
        : p.group === 'free'
          ? `uses your ${p.name} account (free tier limits apply)`
          : 'uses your account with this service';
  return [where, model, target.effort ? `effort ${target.effort}` : null, cost].filter(Boolean).join(' · ');
}

function RequestPreview({ prompt, target }: { prompt: AiPrompt; target: AiTarget }) {
  return (
    <details className="rounded-xl border border-border text-xs">
      <summary className="cursor-pointer px-3 py-2 text-muted">Preview exactly what will be sent</summary>
      <div className="flex flex-col gap-2 border-t border-border px-3 py-2">
        <p className="text-muted">{destination(target)}</p>
        <div>
          <div className="mb-1 font-medium text-muted">Instructions</div>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-2 font-mono text-[11px] text-text">{prompt.system}</pre>
        </div>
        <div>
          <div className="mb-1 font-medium text-muted">Message</div>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-2 font-mono text-[11px] text-text">{prompt.user}</pre>
        </div>
      </div>
    </details>
  );
}

export function AiAnswer({ result, children }: { result: AiResult; children?: ReactNode }) {
  return (
    <article className="rounded-xl border border-warning/40 p-4" aria-label={`AI-generated: ${AI_TASK_LABELS[result.task]}`}>
      <header className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        <Badge tone="warning">AI-generated</Badge>
        <span className="font-medium text-text">{AI_TASK_LABELS[result.task]}</span>
        <span>
          {answerSource(result)} · {formatLocalDateTime(result.createdAt)}
        </span>
        {result.fellBack && (
          <span title={`${modelDisplayName(result.requestedModel)} declined; Anthropic's fallback model answered.`}>
            (answered by a fallback model)
          </span>
        )}
      </header>
      <Markdown source={result.text} />
      {result.truncated && <p className="mt-2 text-xs text-warning">The answer reached the length limit and may be cut off.</p>}
      <p className="mt-3 text-xs text-subtle">Written by AI, not by you. It can be wrong: check it against the problem before relying on it.</p>
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </article>
  );
}

function NeedsSetup({ missing }: { missing: string }) {
  return (
    <p className="text-sm text-muted">
      Add {missing} in{' '}
      <a href={href('/settings')} className="text-accent hover:underline">
        Settings
      </a>{' '}
      to use the assistant.
    </p>
  );
}

const TASK_OPTIONS = Object.fromEntries(QUESTION_AI_TASKS.map((t) => [t, { label: AI_TASK_LABELS[t] }])) as Record<QuestionAiTask, { label: string }>;

/** Question page: explain, review or optimize the user's own solution. */
export function QuestionAiCard({
  question,
  solutions,
  attempts,
  platformName,
}: {
  question: Question;
  solutions: readonly Solution[];
  attempts: readonly Attempt[];
  platformName: string;
}) {
  const { settings, target, busy, error, run } = useAiRun();
  const ready = useReady(target);
  const results = useLiveQuery(() => listAiResults(question.id), [question.id]);
  const own = useMemo(() => solutions.filter((s) => s.author === 'user').slice().reverse(), [solutions]);
  const [task, setTask] = useState<QuestionAiTask>('explain');
  const [solutionId, setSolutionId] = useState<string>('');
  const [includeNotes, setIncludeNotes] = useState(false);
  const [savedCode, setSavedCode] = useState<string | null>(null);

  useEffect(() => {
    if (!own.some((s) => s.id === solutionId)) setSolutionId(own[0]?.id ?? '');
  }, [own, solutionId]);

  const solution = own.find((s) => s.id === solutionId) ?? null;
  const hasNotes = NOTE_FIELDS.some((f) => typeof question.notes[f] === 'string' && question.notes[f]!.trim());
  const prompt = useMemo(
    () => buildQuestionPrompt(task, { question, solution, attempts, includeNotes: includeNotes && hasNotes, platformName }),
    [task, question, solution, attempts, includeNotes, hasNotes, platformName],
  );
  const blocked = taskNeedsSolution(task) && !solution;
  const aiCodes = useMemo(() => new Set(solutions.filter((s) => s.author === 'ai').map((s) => s.code.trim())), [solutions]);

  if (!settings?.aiEnabled || !target) return null;

  async function saveCode(r: AiResult) {
    const block = firstCodeBlock(r.text);
    const source = own.find((s) => s.id === r.solutionId) ?? solution;
    if (!block || !source) return;
    await addAiSolution(question.id, source.language, block.code);
    setSavedCode(block.code.trim());
    void requestSync('change');
  }

  return (
    <Card className="p-5">
      <SectionTitle
        description={`Optional. Answers come from ${target.provider.name}, the provider you chose in Settings, are labelled AI-generated and stay in this browser. They are never written into your notes or synced to GitHub.`}
      >
        AI assistant
      </SectionTitle>
      {ready && !ready.ready ? (
        <NeedsSetup missing={ready.missing} />
      ) : (
        <div className="flex flex-col gap-3">
          <Segmented label="What should the assistant do?" value={task} options={TASK_OPTIONS} onChange={setTask} />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Solution to send" htmlFor="ai-solution" hint={own.length === 0 ? 'No code of yours is stored for this question.' : undefined}>
              <Select id="ai-solution" value={solutionId} onChange={(e) => setSolutionId(e.target.value)} disabled={own.length === 0}>
                {own.length === 0 && <option value="">None</option>}
                {own.map((s) => (
                  <option key={s.id} value={s.id}>
                    {languageName(s.language)} · {SOLUTION_ORIGIN_LABELS[s.origin]} · {formatLocalDateTime(s.createdAt)}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={includeNotes && hasNotes} disabled={!hasNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
              Include my learning notes{!hasNotes && ' (none yet)'}
            </label>
          </div>
          <RequestPreview prompt={prompt} target={target} />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={busy || blocked}
              onClick={() => void run(prompt, { task, questionId: question.id, solutionId: solution?.id ?? null })}
            >
              {busy ? `Waiting for ${shortName(target)}…` : `Send to ${shortName(target)}`}
            </Button>
            {blocked && <span className="text-xs text-muted">Add a solution first: this needs your code.</span>}
            {busy && <span className="text-xs text-muted">This can take up to a minute.</span>}
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </div>
          )}
        </div>
      )}
      {results && results.length > 0 && (
        <div className="mt-4 flex flex-col gap-3">
          {results.map((r) => {
            const block = r.task === 'optimize' ? firstCodeBlock(r.text) : null;
            const saved = block ? aiCodes.has(block.code.trim()) || savedCode === block.code.trim() : false;
            return (
              <AiAnswer key={r.id} result={r}>
                {block &&
                  (saved ? (
                    <span className="text-xs text-muted">Saved as an AI-generated solution.</span>
                  ) : (
                    <Button size="sm" onClick={() => void saveCode(r)}>
                      Save code as AI-generated solution
                    </Button>
                  ))}
                <Button size="sm" variant="ghost" onClick={() => void deleteAiResult(r.id)}>
                  Delete answer
                </Button>
              </AiAnswer>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/** Analytics page: a weekly review written from aggregate numbers only. */
export function WeeklyAiCard({ stats }: { stats: WeeklyStats }) {
  const { settings, target, busy, error, run } = useAiRun();
  const ready = useReady(target);
  const results = useLiveQuery(() => listAiResults(null), []);
  const prompt = useMemo(() => buildWeeklyPrompt(stats), [stats]);
  if (!settings?.aiEnabled || !target) return null;
  const latest = results?.slice(0, 3) ?? [];

  return (
    <Card className="p-5">
      <SectionTitle description="Optional. Sends only this week's totals, topic names and mistake patterns — no question titles, code or notes. Written by AI and labelled as such.">
        AI weekly review
      </SectionTitle>
      {ready && !ready.ready ? (
        <NeedsSetup missing={ready.missing} />
      ) : (
        <div className="flex flex-col gap-3">
          <RequestPreview prompt={prompt} target={target} />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={busy} onClick={() => void run(prompt, { task: 'weekly', questionId: null, solutionId: null })}>
              {busy ? `Waiting for ${shortName(target)}…` : 'Write my weekly review'}
            </Button>
            {busy && <span className="text-xs text-muted">This can take up to a minute.</span>}
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </div>
          )}
        </div>
      )}
      {latest.length > 0 && (
        <div className="mt-4 flex flex-col gap-3">
          {latest.map((r) => (
            <AiAnswer key={r.id} result={r}>
              <Button size="sm" variant="ghost" onClick={() => void deleteAiResult(r.id)}>
                Delete answer
              </Button>
            </AiAnswer>
          ))}
        </div>
      )}
    </Card>
  );
}

