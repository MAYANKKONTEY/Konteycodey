import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { blankDraft, draftFromQuestion, validateDraft, type FieldErrors, type QuestionDraftInput } from '../../core/draft';
import { formatDuration, fromDateTimeLocalValue, toDateTimeLocalValue } from '../../core/format';
import {
  NOTE_FIELDS,
  NOTE_PROMPTS,
  PLATFORM_IDS,
  SOLVE_AGAIN,
  SOLVE_AGAIN_LABELS,
  type PlatformId,
  type Provenance,
  type Question,
  type SolveAgain,
  type TrackedField,
} from '../../core/model';
import {
  DIFFICULTY_LABELS,
  guessLanguage,
  languageById,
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
import { loadSettings } from '../../core/settings';
import { db } from '../../db/database';
import { deleteDraft, getDraft } from '../../db/drafts';
import { createQuestion, DuplicateQuestionError, findDuplicate, getQuestion, recordAttempts, updateQuestion } from '../../db/questions';
import type { DetectedSubmission } from '../../platforms/submissions';
import { trackedSecondsForPage } from '../../db/sessions';
import type { ExtractedQuestion } from '../../platforms/types';
import { fetchMetadata, suggestClassification, supportsMetadata } from '../../platforms/metadata';
import { pageKeyFor } from '../../platforms/page-key';
import { detectFromUrl, PLATFORM_NAMES } from '../../platforms/registry';
import { suggestTitleFromTab } from '../../platforms/tab-title';
import { Button, Card, Field, Input, SectionTitle, Select, TagInput, Textarea } from '../../ui/components';
import { href, navigate } from '../../ui/router';
import { requestSync } from '../../ui/sync';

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
  concepts: 'concepts',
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

/** Fills only fields that are still empty (or merely guessed from the tab title) with the platform's own data. */
function applyMetadata(f: QuestionDraftInput, m: ExtractedQuestion): { next: QuestionDraftInput; filled: string[] } {
  const next: QuestionDraftInput = { ...f, provenance: { ...f.provenance } };
  const prov = next.provenance!;
  const filled: string[] = [];
  if (m.title && (!f.title.trim() || prov.title === 'derived')) {
    next.title = m.title;
    prov.title = 'extracted';
    filled.push('title');
  }
  if (m.platformQuestionId && !f.platformQuestionId?.trim()) {
    next.platformQuestionId = m.platformQuestionId;
    prov.platformQuestionId = 'extracted';
    filled.push('question ID');
  }
  if (m.description && !f.description?.trim()) {
    next.description = m.description;
    prov.description = 'extracted';
    filled.push('description');
  }
  if (m.platformDifficulty && !f.platformDifficulty?.trim()) {
    next.platformDifficulty = m.platformDifficulty;
    if (prov.difficulty !== 'manual') {
      next.difficulty = normalizeDifficulty(m.platformDifficulty);
      prov.difficulty = 'extracted';
    }
    filled.push('difficulty');
  }
  if (m.tags.length && f.topics.length === 0) {
    next.topics = m.tags;
    prov.topics = 'extracted';
    filled.push('topics');
  }
  if (!f.subject) {
    const s = suggestClassification(f.platformId, m).subject;
    if (s) {
      next.subject = s;
      prov.subject = 'suggested';
      filled.push('subject (suggested)');
    }
  }
  return { next, filled };
}

export function CapturePage({ params, editId }: { params: URLSearchParams; editId?: string }) {
  const draftId = editId ? null : params.get('draft');
  const [form, setForm] = useState<QuestionDraftInput | null>(() => (editId || draftId ? null : initialDraft(params)));
  const [notice, setNotice] = useState<string | null>(null);
  const [tracked, setTracked] = useState<number | null>(null);
  const metadataFor = useRef<string | null>(null);
  const latestForm = useRef(form);
  latestForm.current = form;
  const [existing, setExisting] = useState<Question | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [duplicate, setDuplicate] = useState<Pick<Question, 'id' | 'title'> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Assignment titles already used, so parts of one assignment link up by picking the same title.
  const library = useLiveQuery(() => db.questions.filter((q) => q.assignment != null).toArray(), []);
  const [customSubject, setCustomSubject] = useState(false);
  /** Results verified on the platform for this page; added as attempts on save. */
  const [verified, setVerified] = useState<DetectedSubmission[]>([]);
  const [askedResult, setAskedResult] = useState(false);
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

  // New question: page draft (from the in-page Save button) and the user's defaults.
  useEffect(() => {
    if (editId) return;
    let cancelled = false;
    void (async () => {
      const [settings, draft] = await Promise.all([loadSettings(), draftId ? getDraft(draftId) : Promise.resolve(undefined)]);
      if (cancelled) return;
      if (draftId && !draft) setNotice('That page capture has expired. Fill in the question below.');
      const fromDraft = draft ? initialDraft(new URLSearchParams({ url: draft.url ?? '', title: draft.title ?? '' })) : null;
      setForm((f) => {
        const base = f ?? fromDraft ?? initialDraft(params);
        const next = { ...base };
        if (draft?.code) {
          next.code = draft.code;
          next.language = guessLanguage(draft.language) ?? next.language;
        }
        const subs = draft?.submissions ?? [];
        if (subs.length) {
          const accepted = subs.find((s) => s.status === 'accepted');
          next.status = accepted ? 'accepted' : subs[subs.length - 1]!.status;
          next.solvedAt = accepted?.submittedAt ?? null;
          next.provenance = { ...next.provenance, status: 'extracted', ...(accepted ? { solvedAt: 'extracted' as const } : {}) };
          const lang = subs[subs.length - 1]!.language;
          if (!next.language && lang && languageById(lang)) next.language = lang;
        }
        if (!next.language && settings.defaultLanguage) next.language = settings.defaultLanguage;
        if (!next.subject && settings.defaultSubject) next.subject = settings.defaultSubject;
        if (next.difficulty === 'unknown' && settings.defaultDifficulty) next.difficulty = settings.defaultDifficulty;
        return next;
      });
      setVerified(draft?.submissions ?? []);
      const notes: string[] = [];
      if (draft?.code) notes.push(`Code read from the page's ${draft.editor ?? 'editor'} (read-only, nothing was submitted). Check it before saving.`);
      if (draft?.submissions.length) {
        const n = draft.submissions.length;
        notes.push(`${n} result${n === 1 ? '' : 's'} verified on the platform since you opened the page; ${n === 1 ? 'it is' : 'they are'} added as attempts when you save.`);
      }
      if (notes.length) setNotice(notes.join(' '));
    })();
    return () => {
      cancelled = true;
    };
  }, [editId, draftId]);

  // Platform metadata from public endpoints; fills only empty fields.
  const formUrl = form?.url ?? '';
  useEffect(() => {
    if (editId || !formUrl) return;
    const detection = detectFromUrl(formUrl);
    if (!detection || !supportsMetadata(detection) || metadataFor.current === detection.canonicalUrl) return;
    const handle = setTimeout(() => {
      metadataFor.current = detection.canonicalUrl;
      void fetchMetadata(detection, formUrl, (i, init) => fetch(i, init))
        .then((m) => {
          if (!m || !latestForm.current) return;
          const { filled } = applyMetadata(latestForm.current, m);
          setForm((f) => (f ? applyMetadata(f, m).next : f));
          setNotice(
            (filled.length ? `Filled ${filled.join(', ')} from ${m.source}.` : `Checked ${m.source}; nothing to fill.`) +
              (m.locked ? ' The platform marks this question as premium.' : ''),
          );
        })
        .catch(() => setNotice(`Could not reach ${PLATFORM_NAMES[detection.platformId]} for question details. Fill them in by hand.`));
    }, 400);
    return () => clearTimeout(handle);
  }, [formUrl, editId]);

  // Time the tracker recorded on this question page before it was saved.
  useEffect(() => {
    if (editId) return;
    const detection = detectFromUrl(formUrl);
    if (!detection || detection.platformId === 'other') return setTracked(null);
    void trackedSecondsForPage(pageKeyFor(detection)).then((s) => setTracked(s > 0 ? s : null));
  }, [formUrl, editId]);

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
      const saved = editId
        ? await updateQuestion(editId, result.draft)
        : await createQuestion(result.draft, new Date(), draftId && result.draft.code.trim() ? { solutionProvenance: 'extracted' } : {});
      if (!editId && verified.length) {
        await recordAttempts(
          saved.id,
          verified.map((s) => ({
            status: s.status,
            language: s.language,
            submittedAt: s.submittedAt,
            externalId: s.externalId,
            platformVerdict: s.verdict,
            runtimeMs: s.runtimeMs,
            memoryKb: s.memoryKb,
            provenance: 'extracted' as const,
          })),
          new Date(),
          { via: null },
        );
      }
      if (draftId) await deleteDraft(draftId);
      void requestSync('change');
      navigate(href(`/q/${saved.id}`, { saved: isEdit ? 'updated' : 'created' }));
    } catch (err) {
      if (err instanceof DuplicateQuestionError) setDuplicate(err.existing);
      else setSaveError(err instanceof Error ? err.message : 'Could not save the question.');
    } finally {
      setSaving(false);
    }
  }

  const err = (k: string) => errors[k];
  const assignmentTitles = [
    ...new Set((library ?? []).filter((q) => q.assignment && q.platformId === form.platformId).map((q) => q.assignment!.title)),
  ].sort();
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
      {notice && (
        <div role="status" className="rounded-lg border border-accent/40 bg-accent-soft px-4 py-2.5 text-sm text-text">
          {notice}
        </div>
      )}
      {!isEdit && draftId && !verified.length && !askedResult && form.status === 'unknown' && (
        <div role="group" aria-label="Submission result" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm">
          <span className="mr-2">
            konteyCodey cannot see submission results on this page. <strong className="font-medium">Did your submission pass?</strong>
          </span>
          <Button
            onClick={() => {
              setForm((f) => (f ? { ...f, status: 'accepted', solvedAt: new Date().toISOString(), provenance: { ...f.provenance, status: 'manual', solvedAt: 'manual' } } : f));
              setAskedResult(true);
            }}
          >
            Yes, accepted
          </Button>
          <Button
            onClick={() => {
              setForm((f) => (f ? { ...f, status: 'attempted', provenance: { ...f.provenance, status: 'manual' } } : f));
              setAskedResult(true);
            }}
          >
            Not yet
          </Button>
          <Button variant="ghost" onClick={() => setAskedResult(true)}>
            I did not submit
          </Button>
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
        <Field label="Assignment" htmlFor="f-assignment" error={err('assignmentTitle')}
          hint="For a question with several parts or subtasks: give every part the same assignment title to link them.">
          <Input id="f-assignment" list="f-assignment-titles" value={form.assignmentTitle ?? ''} aria-invalid={invalid('assignmentTitle')}
            placeholder="e.g. Assignment 3 — Flexbox" onChange={(e) => set('assignmentTitle', e.target.value)} />
          <datalist id="f-assignment-titles">
            {assignmentTitles.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Field label="Part" htmlFor="f-part" hint="Which part this question is, e.g. Part 2 or Section B.">
          <Input id="f-part" value={form.assignmentPart ?? ''} placeholder="Part 1" onChange={(e) => set('assignmentPart', e.target.value)} />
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
          hint={
            tracked && form.activeMinutes == null
              ? `The tracker recorded ${formatDuration(tracked)} of active time on this page. Leave empty to use it.`
              : 'Leave empty to use tracked time; a value you enter is kept as your own estimate.'
          }>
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

      <FormSection title="Learning notes" description="All optional. Kept exactly as written; Markdown welcome.">
        {NOTE_FIELDS.filter((f) => f !== 'general').map((f) => (
          <Field key={f} label={NOTE_PROMPTS[f].label} htmlFor={`f-note-${f}`} hint={NOTE_PROMPTS[f].hint ?? undefined}>
            <Textarea id={`f-note-${f}`} rows={3} value={form.notes[f] ?? ''}
              onChange={(e) => set('notes', { ...form.notes, [f]: e.target.value })} />
          </Field>
        ))}
        <Field label="Which concepts did I use?" htmlFor="f-concepts" provenance={prov.concepts}
          hint="Techniques or ideas, e.g. Kadane's algorithm, memoization. Press Enter to add.">
          <TagInput id="f-concepts" value={form.concepts ?? []} placeholder="Two pointers, memoization…" onChange={(v) => set('concepts', v)} />
        </Field>
        <Field label="Can I solve this again without help?" htmlFor="f-again">
          <Select id="f-again" value={form.notes.canSolveAgain ?? ''}
            onChange={(e) => set('notes', { ...form.notes, canSolveAgain: (e.target.value || null) as SolveAgain | null })}>
            <option value="">Not answered</option>
            {SOLVE_AGAIN.map((v) => (
              <option key={v} value={v}>{SOLVE_AGAIN_LABELS[v]}</option>
            ))}
          </Select>
        </Field>
        <Field label={NOTE_PROMPTS.general.label} htmlFor="f-note-general" className="md:col-span-2">
          <Textarea id="f-note-general" rows={3} value={form.notes.general ?? ''} onChange={(e) => set('notes', { ...form.notes, general: e.target.value })} />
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
