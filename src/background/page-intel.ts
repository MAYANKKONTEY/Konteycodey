/**
 * Background side of the "Question detected" card: what the page is, whether
 * the platform reports a result for it, and saving it without the form.
 *
 * Everything here starts from the sender tab's URL (checked by the caller),
 * never from text the page could influence, and only calls the public
 * endpoints listed in docs/01-feasibility.md.
 */
import { validateDraft, blankDraft, type QuestionDraftInput } from '../core/draft';
import { DIFFICULTY_LABELS, guessLanguage, languageById, normalizeDifficulty, subjectName } from '../core/taxonomy';
import type { PageCapture } from '../core/messages';
import type { Provenance, Question, TrackedField } from '../core/model';
import { loadSettings, type CaptureMode, type Settings } from '../core/settings';
import { db } from '../db/database';
import { questionForKey } from '../db/lookup';
import { createDraft } from '../db/drafts';
import { createQuestion, DuplicateQuestionError, patchQuestion, recordAttempts, type NewAttempt } from '../db/questions';
import type { FetchLike } from '../platforms/api/http';
import { fetchMetadata, suggestClassification, supportsMetadata } from '../platforms/metadata';
import { pageKeyFor } from '../platforms/page-key';
import { detectFromUrl, PLATFORM_NAMES, type Detection } from '../platforms/registry';
import { suggestTitleFromTab } from '../platforms/tab-title';
import type { ExtractedQuestion } from '../platforms/types';
import {
  detectionSupport,
  detectSubmissions,
  firstAcceptedAt,
  latestResult,
  type DetectedSubmission,
  type DetectionResult,
} from '../platforms/submissions';

/** Platforms are asked at most this often per endpoint (Codeforces asks for ≤ 1 request / 2 s). */
const MIN_FETCH_INTERVAL_MS = 20_000;
const METADATA_TTL_MS = 30 * 60_000;

export interface IntelDeps {
  fetchImpl: FetchLike;
  now?: () => Date;
  /** Called after local data changed (schedules a GitHub sync). */
  onChange?: () => Promise<void> | void;
  /** Opens the capture form for a draft. */
  openDashboard?: (hash: string) => Promise<void>;
}

/** Caches GET/POST answers for a short time so several tabs or checks share one request. */
export function cachingFetch(inner: FetchLike, ttlMs = MIN_FETCH_INTERVAL_MS, clock: () => number = Date.now): FetchLike {
  const cache = new Map<string, { at: number; status: number; body: string; type: string }>();
  return async (input, init) => {
    const key = `${init?.method ?? 'GET'} ${input} ${typeof init?.body === 'string' ? init.body : ''}`;
    const hit = cache.get(key);
    if (hit && clock() - hit.at < ttlMs) return new Response(hit.body, { status: hit.status, headers: { 'content-type': hit.type } });
    const res = await inner(input, init);
    const body = await res.text();
    if (res.ok) cache.set(key, { at: clock(), status: res.status, body, type: res.headers.get('content-type') ?? 'application/json' });
    return new Response(body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  };
}

const metadataCache = new Map<string, { at: number; meta: ExtractedQuestion | null }>();

async function metadataFor(d: Detection, url: string, deps: IntelDeps): Promise<ExtractedQuestion | null> {
  if (!supportsMetadata(d)) return null;
  const key = pageKeyFor(d);
  const now = (deps.now?.() ?? new Date()).getTime();
  const hit = metadataCache.get(key);
  if (hit && now - hit.at < METADATA_TTL_MS) return hit.meta;
  try {
    const meta = await fetchMetadata(d, url, deps.fetchImpl);
    metadataCache.set(key, { at: now, meta });
    return meta;
  } catch {
    return null; // the card still works without metadata
  }
}

function savedFor(d: Detection): Promise<Question | undefined> {
  return questionForKey(pageKeyFor(d));
}

// ---------------------------------------------------------------------------
// Page info for the card
// ---------------------------------------------------------------------------

export interface PageInfo {
  saved: { id: string; title: string } | null;
  title: string | null;
  platform: string;
  /** Platform label (e.g. "Easy", "1500") or the saved difficulty. */
  difficulty: string | null;
  subject: string | null;
  captureMode: CaptureMode;
  detection: { supported: boolean; reason: string | null; coverage: DetectionResult['coverage'] | null };
}

export async function pageInfo(url: string, tabTitle: string | null, deps: IntelDeps): Promise<PageInfo | null> {
  const d = detectFromUrl(url);
  if (!d || !d.platform) return null;
  const settings = await loadSettings();
  const support = settings.detectSubmissions ? detectionSupport(d, settings) : ({ ok: false, reason: 'Result detection is off in Settings.' } as const);
  const detection = support.ok
    ? { supported: true, reason: null, coverage: support.coverage }
    : { supported: false, reason: support.reason, coverage: null };
  const q = await savedFor(d);
  if (q) {
    return {
      saved: { id: q.id, title: q.title },
      title: q.title,
      platform: PLATFORM_NAMES[d.platformId],
      difficulty: q.platformDifficulty ?? (q.difficulty === 'unknown' ? null : DIFFICULTY_LABELS[q.difficulty]),
      subject: subjectName(q.subject),
      captureMode: settings.captureMode,
      detection,
    };
  }
  const meta = await metadataFor(d, url, deps);
  const suggestion = meta ? suggestClassification(d.platformId, meta) : null;
  const fallbackTitle = tabTitle ? (suggestTitleFromTab(d.platformId, tabTitle) ?? tabTitle) : null;
  return {
    saved: null,
    title: meta?.title ?? fallbackTitle,
    platform: PLATFORM_NAMES[d.platformId],
    difficulty: meta?.platformDifficulty ?? null,
    subject: suggestion?.subject ? subjectName(suggestion.subject) : settings.defaultSubject ? subjectName(settings.defaultSubject) : null,
    captureMode: settings.captureMode,
    detection,
  };
}

// ---------------------------------------------------------------------------
// Result checks
// ---------------------------------------------------------------------------

export interface SubmissionCheck {
  supported: boolean;
  reason: string | null;
  coverage: DetectionResult['coverage'] | null;
  latest: DetectedSubmission | null;
  /** Judged submissions for this question since the page was opened. */
  count: number;
  judging: boolean;
  /** Attempts newly added to the saved question by this check. */
  recorded: number;
  saved: { id: string; title: string } | null;
  /** True when automatic mode should save this page now (accepted, not saved yet). */
  shouldAutoSave: boolean;
}

function toAttempts(subs: readonly DetectedSubmission[]): NewAttempt[] {
  return subs.map((s) => ({
    status: s.status,
    language: s.language,
    submittedAt: s.submittedAt,
    externalId: s.externalId,
    platformVerdict: s.verdict,
    runtimeMs: s.runtimeMs,
    memoryKb: s.memoryKb,
    provenance: 'extracted' as const,
  }));
}

/** Adds verified attempts (and an accepted status) to a question already in the library. */
async function applyToSaved(q: Question, r: DetectionResult, now: Date): Promise<number> {
  const added = await recordAttempts(q.id, toAttempts(r.submissions), now, { via: null });
  const solvedAt = firstAcceptedAt(r);
  const patch: Parameters<typeof patchQuestion>[1] = {};
  if (solvedAt && q.status !== 'accepted') Object.assign(patch, { status: 'accepted', solvedAt });
  else if (!solvedAt && added.length && (q.status === 'unknown' || q.status === 'attempted')) patch.status = latestResult(r)!.status;
  if (r.coverage === 'all_verdicts' && added.length) {
    const stored = await db.attempts.where('questionId').equals(q.id).count();
    if (q.attemptCount === null || q.attemptCount < stored) patch.attemptCount = stored;
  }
  if (Object.keys(patch).length) await patchQuestion(q.id, patch, now);
  return added.length;
}

async function detect(d: Detection, settings: Settings, since: Date, deps: IntelDeps): Promise<DetectionResult | null> {
  if (!settings.detectSubmissions || !detectionSupport(d, settings).ok) return null;
  return detectSubmissions(d, settings, since, deps.fetchImpl);
}

export async function checkSubmissions(url: string, sinceIso: string, deps: IntelDeps): Promise<SubmissionCheck> {
  const d = detectFromUrl(url);
  const settings = await loadSettings();
  const support = !settings.detectSubmissions
    ? ({ ok: false, reason: 'Result detection is off in Settings.' } as const)
    : detectionSupport(d, settings);
  const base: SubmissionCheck = {
    supported: support.ok,
    reason: support.ok ? null : support.reason,
    coverage: support.ok ? support.coverage : null,
    latest: null,
    count: 0,
    judging: false,
    recorded: 0,
    saved: null,
    shouldAutoSave: false,
  };
  if (!support.ok || !d) return base;
  const now = deps.now?.() ?? new Date();
  const since = new Date(sinceIso);
  const r = await detectSubmissions(d, settings, Number.isNaN(since.getTime()) ? now : since, deps.fetchImpl);
  const q = await savedFor(d);
  let recorded = 0;
  if (q && r.submissions.length) {
    recorded = await applyToSaved(q, r, now);
    if (recorded) await deps.onChange?.();
  }
  const latest = latestResult(r);
  return {
    ...base,
    latest,
    count: r.submissions.length,
    judging: r.judging,
    recorded,
    saved: q ? { id: q.id, title: q.title } : null,
    shouldAutoSave: !q && settings.captureMode === 'automatic' && r.submissions.some((s) => s.status === 'accepted'),
  };
}

// ---------------------------------------------------------------------------
// Saving from the card
// ---------------------------------------------------------------------------

export type SaveResult =
  | { saved: { id: string; title: string }; created: boolean }
  | { needsReview: string; draftId: string | null };

/**
 * Saves the page as a question without the form, from what konteyCodey can
 * verify. When something required is missing (title, subject, the code's
 * language) a manual save opens the form instead; an automatic save never
 * opens anything and reports what is missing.
 */
export async function saveFromPage(capture: PageCapture, sinceIso: string | null, auto: boolean, deps: IntelDeps): Promise<SaveResult> {
  const url = capture.url ?? '';
  const d = detectFromUrl(url);
  if (!d || !d.platform) return { needsReview: 'This page is not on a supported platform.', draftId: null };
  const existing = await savedFor(d);
  if (existing) return { saved: { id: existing.id, title: existing.title }, created: false };

  const settings = await loadSettings();
  const now = deps.now?.() ?? new Date();
  let detection: DetectionResult | null = null;
  try {
    detection = await detect(d, settings, sinceIso ? new Date(sinceIso) : now, deps);
  } catch {
    detection = null; // saving still works; the result can be set later
  }
  const accepted = detection?.submissions.some((s) => s.status === 'accepted') ?? false;
  if (auto && (settings.captureMode !== 'automatic' || !accepted)) {
    return { needsReview: 'Automatic saving needs automatic mode and an accepted result.', draftId: null };
  }

  const meta = await metadataFor(d, url, deps);
  const problem = detection?.problem ?? null;
  const provenance: Partial<Record<TrackedField, Provenance>> = { url: 'extracted', platformQuestionId: 'extracted' };
  const input: QuestionDraftInput = { ...blankDraft(), url, platformId: d.platformId, platformQuestionId: d.platformQuestionId ?? '' };

  if (meta?.title) [input.title, provenance.title] = [meta.title, 'extracted'];
  else if (problem?.title) [input.title, provenance.title] = [problem.title, 'extracted'];
  else if (capture.title) [input.title, provenance.title] = [capture.title, 'derived'];

  if (meta?.description) [input.description, provenance.description] = [meta.description, 'extracted'];
  const tags = meta?.tags ?? problem?.tags ?? [];
  if (tags.length) [input.topics, provenance.topics] = [tags, 'extracted'];

  const suggestion = suggestClassification(d.platformId, {
    tags,
    category: meta?.category ?? null,
    platformDifficulty: meta?.platformDifficulty ?? problem?.platformDifficulty ?? null,
  });
  if (suggestion.subject) [input.subject, provenance.subject] = [suggestion.subject, 'suggested'];
  else if (settings.defaultSubject) [input.subject, provenance.subject] = [settings.defaultSubject, 'suggested'];

  const platformDifficulty = meta?.platformDifficulty ?? problem?.platformDifficulty ?? null;
  if (platformDifficulty) {
    input.platformDifficulty = platformDifficulty;
    input.difficulty = normalizeDifficulty(platformDifficulty);
    provenance.difficulty = 'extracted';
  } else if (settings.defaultDifficulty) [input.difficulty, provenance.difficulty] = [settings.defaultDifficulty, 'suggested'];

  if (detection?.submissions.length) {
    const solvedAt = firstAcceptedAt(detection);
    input.status = solvedAt ? 'accepted' : latestResult(detection)!.status;
    input.solvedAt = solvedAt;
    provenance.status = 'extracted';
    if (solvedAt) provenance.solvedAt = 'extracted';
  }

  // Code read from the editor when you clicked Save (or, in automatic mode, when the accepted result arrived).
  const code = capture.code ?? '';
  const detectedLanguage = detection ? latestResult(detection)?.language : null;
  const language =
    guessLanguage(capture.language) ??
    (detectedLanguage && languageById(detectedLanguage) ? detectedLanguage : null) ??
    settings.defaultLanguage;
  let codeDropped = false;
  if (code.trim()) {
    if (language) [input.code, input.language] = [code, language];
    else codeDropped = true;
  }

  input.provenance = provenance;
  const v = validateDraft(input);
  const missing = !v.ok ? Object.values(v.errors).join(' ') : codeDropped && !auto ? 'Choose the language of your solution.' : null;
  if (missing) {
    if (auto) return { needsReview: missing, draftId: null };
    const draft = await createDraft(capture, now, detection?.submissions ?? []);
    await deps.openDashboard?.(`#/capture?draft=${encodeURIComponent(draft.id)}`);
    return { needsReview: missing, draftId: draft.id };
  }
  if (!v.ok) throw new Error('unreachable');
  try {
    const q = await createQuestion(v.draft, now, { solutionProvenance: 'extracted' });
    if (detection?.submissions.length) await applyToSaved(q, detection, now);
    await deps.onChange?.();
    return { saved: { id: q.id, title: q.title }, created: true };
  } catch (e) {
    if (e instanceof DuplicateQuestionError) return { saved: { id: e.existing.id, title: e.existing.title }, created: false };
    throw e;
  }
}

/** Detection results to attach to a Review draft (empty when unavailable). */
export async function detectionForDraft(url: string, sinceIso: string | null, deps: IntelDeps): Promise<DetectedSubmission[]> {
  const d = detectFromUrl(url);
  if (!d) return [];
  try {
    const r = await detect(d, await loadSettings(), sinceIso ? new Date(sinceIso) : (deps.now?.() ?? new Date()), deps);
    return r?.submissions ?? [];
  } catch {
    return [];
  }
}
