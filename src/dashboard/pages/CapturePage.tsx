import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { blankDraft, draftFromQuestion, validateDraft, type FieldErrors, type QuestionDraftInput } from '../../core/draft';
import { fromDateTimeLocalValue, toDateTimeLocalValue } from '../../core/format';
import { PLATFORM_IDS, type PlatformId, type Provenance, type Question, type TrackedField } from '../../core/model';
import {
  DIFFICULTY_LABELS,
  LANGUAGES,
  normalizeDifficulty,
  NORMALIZED_DIFFICULTIES,
  REVISION_LABELS,
  REVISION_STATUSES,
  STATUS_LABELS,
  SUBJECTS,
  SUBMISSION_STATUSES,
  topicsForSubject,
} from '../../core/taxonomy';
import { createQuestion, DuplicateQuestionError, findDuplicate, getQuestion, updateQuestion } from '../../db/questions';
import { detectFromUrl, PLATFORM_NAMES } from '../../platforms/registry';
import { suggestTitleFromTab } from '../../platforms/tab-title';
import { Button, Card, Field, Input, SectionTitle, Select, TagInput, Textarea } from '../../ui/components';
import { href, navigate } from '../../ui/router';

const CUSTOM_SUBJECT = '__custom__';

/** Form keys that map onto a tracked provenance field. */
const PROVENANCE_OF: Partial<Record<keyof QuestionDraftInput, TrackedField>> = {
  title: 'title',
  url: 'url',
  platformQuestionId: 'platformQuestionId',
  description: 'description',
  subject: 'subject',
  topics: 'topics',
  difficulty: 'difficulty',
  platformDifficulty: 'difficulty',
  status: 'status',
  attemptCount: 'attemptCount',
  activeMinutes: 'activeSeconds',
  solvedAt: 'solvedAt',
  timeComplexity: 'timeComplexity',
  spaceComplexity: 'spaceComplexity',
  companyTags: 'companyTags',
};

/** Pre-fills a new draft from popup parameters; everything inferred is marked `derived`. */
function initialDraft(params: URLSearchParams): QuestionDraftInput {
  const d = blankDraft();
  const provenance: Partial<Record<TrackedField, Provenance>> = {};
  const url = params.get('url');
  const detection = detectFromUrl(url);
  if (url && detection) {
    d.url = url;
    d.platformId = detection.platformId;
    provenance.url = 'derived';
    if (detection.platformQuestionId) {
      d.platformQuestionId = detection.platformQuestionId;
      provenance.platformQuestionId = 'derived';
    }
    const title = detection.isQuestionPage ? suggestTitleFromTab(detection.platformId, params.get('title')) : null;
    if (title) {
      d.title = title;
      provenance.title = 'derived';
    }
  }
  const platform = params.get('platform');
  if (!url && platform && (PLATFORM_IDS as readonly string[]).includes(platform)) d.platformId = platform as PlatformId;
  return { ...d, provenance };
}

export function CapturePage({ params, editId }: { params: URLSearchParams; editId?: string }) {
  const [form, setForm] = useState<QuestionDraftInput | null>(() => (editId ? null : initialDraft(params)));
  const [existing, setExisting] = useState<Question | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [duplicate, setDuplicate] = useState<Pick<Question, 'id' | 'title'> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [customSubject, setCustomSubject] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!editId) return;
    void getQuestion(editId).then((q) => {
      if (!q) return setSaveError('This question no longer exists.');
      setExisting(q);
      setForm(draftFromQuestion(q));
      setCustomSubject(!SUBJECTS.some((s) => s.id === q.subject));
    });
  }, [editId]);

  // Live duplicate check on identity fields.
  const identity = form && [form.url, form.platformId, form.platformLabel, form.platformQuestionId, form.title].join('\u0000');
  useEffect(() => {
    if (!form || (!form.title.trim() && !form.url?.trim())) return setDuplicate(null);
    const handle = setTimeout(() => {
      void findDuplicate(
        {
          url: form.url?.trim() || null,
          platformId: form.platformId,
          platformLabel: form.platformLabel?.trim() || null,
          platformQuestionId: form.platformQuestionId?.trim() || null,
          title: form.title.trim(),
        },
        editId,
      ).then((d) => setDuplicate(d ?? null));
    }, 200);
    return () => clearTimeout(handle);
  }, [identity, editId]);

  const topicSuggestions = useMemo(() => (form ? topicsForSubject(form.subject) : []), [form?.subject]);

  if (!form) return <p className="text-sm text-muted">{saveError ?? 'Loading…'}</p>;

  const isEdit = Boolean(editId);
  const prov = form.provenance ?? {};

  function set<K extends keyof QuestionDraftInput>(key: K, value: QuestionDraftInput[K], provenance: Provenance = 'manual') {
    setForm((f) => {
      if (!f) return f;
      const next = { ...f, [key]: value };
      const tracked = PROVENANCE_OF[key];
      if (tracked) next.provenance = { ...f.provenance, [tracked]: provenance };
      return next;
    });
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function onUrlChange(url: string) {
    setForm((f) => {
      if (!f) return f;
      const next: QuestionDraftInput = { ...f, url, provenance: { ...f.provenance, url: 'manual' } };
      const detection = detectFromUrl(url);
      // Re-derive platform/ID unless the user set them by hand.
      if (detection && detection.platformId !== 'other' && f.provenance?.platformQuestionId !== 'manual') {
        next.platformId = detection.platformId;
        next.platformQuestionId = detection.platformQuestionId ?? '';
        next.provenance = { ...next.provenance, platformQuestionId: detection.platformQuestionId ? 'derived' : 'manual' };
      }
      return next;
    });
    setErrors((e) => ({ ...e, url: undefined }));
  }

  function onPlatformChange(platformId: PlatformId) {
    setForm((f) => {
      if (!f) return f;
      const next: QuestionDraftInput = { ...f, platformId };
      // An auto-filled ID only belongs to the platform it was derived for.
      if (f.provenance?.platformQuestionId === 'derived') {
        const detection = detectFromUrl(f.url);
        const id = detection?.platformId === platformId ? (detection.platformQuestionId ?? '') : '';
        next.platformQuestionId = id;
        next.provenance = { ...f.provenance, platformQuestionId: id ? 'derived' : 'manual' };
      }
      return next;
    });
  }

  function onPlatformDifficultyChange(label: string) {
    setForm((f) => {
      if (!f) return f;
      const next = { ...f, platformDifficulty: label };
      // Keep the normalized level in step with the platform label unless set by hand.
      if (f.provenance?.difficulty !== 'manual') {
        next.difficulty = normalizeDifficulty(label);
        next.provenance = { ...f.provenance, difficulty: label.trim() ? 'derived' : 'manual' };
      }
      return next;
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaveError(null);
    const result = validateDraft(form);
    if (!result.ok) {
      setErrors(result.errors);
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setSaving(true);
    try {
      const saved = editId ? await updateQuestion(editId, result.draft) : await createQuestion(result.draft);
      navigate(href(`/q/${saved.id}`, { saved: isEdit ? 'updated' : 'created' }));
    } catch (err) {
      if (err instanceof DuplicateQuestionError) setDuplicate(err.existing);
      else setSaveError(err instanceof Error ? err.message : 'Could not save the question.');
    } finally {
      setSaving(false);
    }
  }

  const err = (k: string) => errors[k];
  const invalid = (k: string) => (errors[k] ? true : undefined);
  const subjectSelectValue = customSubject ? CUSTOM_SUBJECT : form.subject;

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <a href={isEdit ? href(`/q/${editId}`) : href('/questions')} className="text-xs text-muted hover:text-text">
            ← {isEdit ? 'Back to question' : 'All questions'}
          </a>
          <h1 className="mt-2 text-xl font-semibold tracking-tight">{isEdit ? 'Edit question' : 'New question'}</h1>
          <p className="mt-1 text-sm text-muted">
            {isEdit
              ? 'Update details and notes. Stored solutions are never changed here; add a revision from the question page.'
              : 'Capture a question by hand. Leave anything you do not know empty — unknown stays unknown.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => history.back()}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save question'}
          </Button>
        </div>
      </header>

      {duplicate && (
        <div role="status" className="flex items-center justify-between gap-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <span>
            <strong className="font-medium">Already in your library:</strong> “{duplicate.title}”. Saving would create a duplicate.
          </span>
          <a href={href(`/q/${duplicate.id}`)} className="shrink-0 font-medium text-accent hover:underline">
            Open it →
          </a>
        </div>
      )}
      {saveError && (
        <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {saveError}
        </div>
      )}

      <FormSection title="Question" description="Paste the URL first: the platform and question ID are detected from it.">
        <Field label="Question URL" htmlFor="f-url" error={err('url')} provenance={prov.url} className="md:col-span-2"
          hint="Optional. Used to detect duplicates and to link back to the platform.">
          <Input id="f-url" type="url" inputMode="url" placeholder="https://leetcode.com/problems/two-sum/" value={form.url ?? ''}
            aria-invalid={invalid('url')} onChange={(e) => onUrlChange(e.target.value)} />
        </Field>
        <Field label="Title" htmlFor="f-title" error={err('title')} provenance={prov.title} className="md:col-span-2">
          <Input id="f-title" required value={form.title} aria-invalid={invalid('title')} placeholder="Two Sum"
            onChange={(e) => set('title', e.target.value)} />
        </Field>
        <Field label="Platform" htmlFor="f-platform">
          <Select id="f-platform" value={form.platformId} onChange={(e) => onPlatformChange(e.target.value as PlatformId)}>
            {PLATFORM_IDS.map((p) => (
              <option key={p} value={p}>{PLATFORM_NAMES[p]}</option>
            ))}
          </Select>
        </Field>
        {form.platformId === 'other' ? (
          <Field label="Platform name" htmlFor="f-platform-label" hint="e.g. GeeksforGeeks, a college lab, a book">
            <Input id="f-platform-label" value={form.platformLabel ?? ''} onChange={(e) => set('platformLabel', e.target.value)} />
          </Field>
        ) : (
          <Field label="Platform question ID" htmlFor="f-qid" provenance={prov.platformQuestionId}
            hint="The platform's own identifier, if known.">
            <Input id="f-qid" value={form.platformQuestionId ?? ''} className="font-mono"
              onChange={(e) => set('platformQuestionId', e.target.value)} />
          </Field>
        )}
        <Field label="Description" htmlFor="f-desc" className="md:col-span-2" hint="Optional. Problem statement, samples, constraints.">
          <Textarea id="f-desc" rows={5} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </FormSection>

      <FormSection title="Classification">
        <Field label="Subject" htmlFor="f-subject" error={err('subject')} provenance={prov.subject}>
          <Select id="f-subject" value={subjectSelectValue} aria-invalid={invalid('subject')}
            onChange={(e) => {
              const v = e.target.value;
              setCustomSubject(v === CUSTOM_SUBJECT);
              set('subject', v === CUSTOM_SUBJECT ? '' : v);
            }}>
            <option value="">Choose a subject…</option>
            {SUBJECTS.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
            <option value={CUSTOM_SUBJECT}>Custom subject…</option>
          </Select>
          {customSubject && (
            <Input aria-label="Custom subject" placeholder="e.g. Operating Systems" value={form.subject}
              onChange={(e) => set('subject', e.target.value)} />
          )}
        </Field>
        <Field label="Topics" htmlFor="f-topics" provenance={prov.topics} hint="Press Enter to add. Suggestions follow the subject.">
          <TagInput id="f-topics" value={form.topics} suggestions={topicSuggestions} placeholder="Arrays, Hash Maps…"
            onChange={(v) => set('topics', v)} />
        </Field>
        <Field label="Platform difficulty" htmlFor="f-pdiff" hint="Exactly as the platform shows it (e.g. Easy, 1200, 3★).">
          <Input id="f-pdiff" value={form.platformDifficulty ?? ''} onChange={(e) => onPlatformDifficultyChange(e.target.value)} />
        </Field>
        <Field label="Normalized difficulty" htmlFor="f-diff" provenance={prov.difficulty}
          hint="Numeric ratings are not mapped to Easy/Medium/Hard automatically.">
          <Select id="f-diff" value={form.difficulty} onChange={(e) => set('difficulty', e.target.value as QuestionDraftInput['difficulty'])}>
            {NORMALIZED_DIFFICULTIES.map((d) => (
              <option key={d} value={d}>{DIFFICULTY_LABELS[d]}</option>
            ))}
          </Select>
        </Field>
        <Field label="Company tags" htmlFor="f-companies" provenance={prov.companyTags} className="md:col-span-2"
          hint="Only add a company when the platform states it or you know it was asked there.">
          <TagInput id="f-companies" value={form.companyTags} placeholder="Google, Amazon…"
            suggestions={['Google', 'Microsoft', 'Amazon', 'Meta', 'Apple', 'Adobe', 'Uber', 'Flipkart']}
            onChange={(v) => set('companyTags', v)} />
        </Field>
      </FormSection>

      {!isEdit && (
        <FormSection title="Your solution" description="Stored exactly as pasted — never reformatted or rewritten.">
          <Field label="Language" htmlFor="f-lang" error={err('language')}>
            <Select id="f-lang" value={form.language ?? ''} aria-invalid={invalid('language')} onChange={(e) => set('language', e.target.value)}>
              <option value="">Choose a language…</option>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </Select>
          </Field>
          <div className="hidden md:block" />
          <Field label="Code" htmlFor="f-code" className="md:col-span-2" hint="Optional. You can add more languages or revisions later.">
            <Textarea id="f-code" rows={12} spellCheck={false} autoCapitalize="off" autoCorrect="off" value={form.code}
              className="font-mono text-[13px]" onChange={(e) => set('code', e.target.value)} />
          </Field>
        </FormSection>
      )}

      <FormSection title="Outcome" description="Time and attempts you enter are marked as manual entries.">
        <Field label="Submission status" htmlFor="f-status" provenance={prov.status}>
          <Select id="f-status" value={form.status}
            onChange={(e) => {
              const status = e.target.value as QuestionDraftInput['status'];
              set('status', status);
              if (status !== 'accepted') set('solvedAt', null);
            }}>
            {SUBMISSION_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </Select>
        </Field>
        <Field label="Solved at" htmlFor="f-solved" error={err('solvedAt')} provenance={prov.solvedAt}
          hint={form.status === 'accepted' ? 'Local time. Leave empty if unknown.' : 'Only for accepted questions.'}>
          <div className="flex gap-2">
            <Input id="f-solved" type="datetime-local" disabled={form.status !== 'accepted'} value={toDateTimeLocalValue(form.solvedAt)}
              aria-invalid={invalid('solvedAt')} onChange={(e) => set('solvedAt', fromDateTimeLocalValue(e.target.value))} />
            <Button size="md" disabled={form.status !== 'accepted'} onClick={() => set('solvedAt', new Date().toISOString())}>
              Now
            </Button>
          </div>
        </Field>
        <Field label="Attempts" htmlFor="f-attempts" error={err('attemptCount')} provenance={prov.attemptCount} hint="Number of submissions, if you know it.">
          <Input id="f-attempts" type="number" min={0} step={1} value={form.attemptCount ?? ''} aria-invalid={invalid('attemptCount')}
            onChange={(e) => set('attemptCount', e.target.value === '' ? null : Number(e.target.value))} />
        </Field>
        <Field label="Time spent (minutes)" htmlFor="f-minutes" error={err('activeMinutes')} provenance={prov.activeSeconds}
          hint="Your estimate. Automatic tracking arrives with platform integration.">
          <Input id="f-minutes" type="number" min={0} step={1} value={form.activeMinutes ?? ''} aria-invalid={invalid('activeMinutes')}
            onChange={(e) => set('activeMinutes', e.target.value === '' ? null : Number(e.target.value))} />
        </Field>
        <Field label="Time complexity" htmlFor="f-tc" provenance={prov.timeComplexity}>
          <Input id="f-tc" placeholder="O(n)" className="font-mono" value={form.timeComplexity ?? ''} onChange={(e) => set('timeComplexity', e.target.value)} />
        </Field>
        <Field label="Space complexity" htmlFor="f-sc" provenance={prov.spaceComplexity}>
          <Input id="f-sc" placeholder="O(1)" className="font-mono" value={form.spaceComplexity ?? ''} onChange={(e) => set('spaceComplexity', e.target.value)} />
        </Field>
      </FormSection>

      <FormSection title="Learning notes" description="Kept exactly as written. Markdown welcome.">
        <Field label="My approach" htmlFor="f-approach">
          <Textarea id="f-approach" rows={3} value={form.notes.approach ?? ''} onChange={(e) => set('notes', { ...form.notes, approach: e.target.value })} />
        </Field>
        <Field label="What I got wrong" htmlFor="f-mistakes">
          <Textarea id="f-mistakes" rows={3} value={form.notes.mistakes ?? ''} onChange={(e) => set('notes', { ...form.notes, mistakes: e.target.value })} />
        </Field>
        <Field label="What I learned" htmlFor="f-learned">
          <Textarea id="f-learned" rows={3} value={form.notes.learned ?? ''} onChange={(e) => set('notes', { ...form.notes, learned: e.target.value })} />
        </Field>
        <Field label="Other notes" htmlFor="f-general">
          <Textarea id="f-general" rows={3} value={form.notes.general ?? ''} onChange={(e) => set('notes', { ...form.notes, general: e.target.value })} />
        </Field>
        <Field label="Revision status" htmlFor="f-revision">
          <Select id="f-revision" value={form.revisionStatus} onChange={(e) => set('revisionStatus', e.target.value as QuestionDraftInput['revisionStatus'])}>
            {REVISION_STATUSES.map((r) => (
              <option key={r} value={r}>{REVISION_LABELS[r]}</option>
            ))}
          </Select>
        </Field>
      </FormSection>

      <div className="flex justify-end gap-2 pb-8">
        {existing && <span className="mr-auto self-center text-xs text-subtle">Editing “{existing.title}”</span>}
        <Button onClick={() => history.back()}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save question'}
        </Button>
      </div>
    </form>
  );
}

function FormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <SectionTitle description={description}>{title}</SectionTitle>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </Card>
  );
}
