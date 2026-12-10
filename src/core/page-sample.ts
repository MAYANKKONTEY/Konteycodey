/**
 * Page samples: a cleaned copy of a supported platform page that the user
 * saves on purpose, checks, and shares with whoever builds support for that
 * platform. Building an integration from real page structure (instead of
 * guessed selectors) needs these, and they must not carry the user's
 * personal data or session secrets.
 *
 * This file holds the pure text and URL rules; the DOM walk lives in
 * src/content/page-sample.ts. Nothing here sends anything anywhere: the
 * sample is downloaded to the user's computer and they decide what to do
 * with it.
 */

export const SAMPLE_SCENARIOS = [
  'question_before_submit',
  'after_accepted',
  'after_failed',
  'submission_details',
  'question_list',
  'other',
] as const;
export type SampleScenario = (typeof SAMPLE_SCENARIOS)[number];

export const SAMPLE_SCENARIO_LABELS: Record<SampleScenario, string> = {
  question_before_submit: 'Question page, before submitting',
  after_accepted: 'After an accepted (passed) submission',
  after_failed: 'After a failed submission',
  submission_details: 'Submission details or history',
  question_list: 'List of questions (course or topic)',
  other: 'Something else',
};

/** Limits on the user's "words to hide" list (their name, roll number, phone…). */
export const MAX_HIDE_WORDS = 20;
export const MAX_HIDE_WORD_LENGTH = 100;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
/** Indian mobile numbers, optionally with +91 / 0 and separators; other long digit runs are left alone (10^9+7 etc.). */
const PHONE = /(?<![\d.])(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![\d.])/g;
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g;
/**
 * Long opaque strings (session ids, API keys, signed values). Hyphens are not
 * part of the class, so UUIDs (8-4-4-4-12) survive: platforms use them as
 * question ids, which a sample needs to keep.
 */
const LONG_TOKEN = /(?<![A-Za-z0-9_])[A-Za-z0-9_]{32,}(?![A-Za-z0-9_])/g;
const BASE64_BLOB = /[A-Za-z0-9+/]{48,}={0,2}/g;

/** Query or hash parameter names whose values are always hidden. */
const SECRET_PARAM = /token|key|auth|session|sess|sig|signature|secret|password|passwd|pwd|code|jwt|access|refresh|credential|email|phone|mobile|otp/i;

export function normalizeHideWords(words: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of words) {
    const w = raw.trim().slice(0, MAX_HIDE_WORD_LENGTH);
    // Very short words would wreck the sample ("a", "in"): require 3 characters.
    if (w.length < 3 || seen.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase());
    out.push(w);
    if (out.length >= MAX_HIDE_WORDS) break;
  }
  // Longest first, so "Mayank Kontey" is hidden before "Mayank".
  return out.sort((a, b) => b.length - a.length);
}

/** Splits the popup's comma/newline separated field into words to hide. */
export function parseHideWords(field: string): string[] {
  return normalizeHideWords(field.split(/[,\n]/));
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface Redactor {
  (text: string): string;
}

/**
 * Builds the text cleaner: hides e-mail addresses, Indian phone numbers,
 * JWTs, long opaque tokens and every word the user asked to hide
 * (case-insensitive). Ordinary question text and code are left as they are.
 */
export function makeRedactor(hideWords: readonly string[]): Redactor {
  const words = normalizeHideWords(hideWords);
  const custom = words.length ? new RegExp(words.map(escapeRegExp).join('|'), 'gi') : null;
  return (text: string) => {
    if (!text) return text;
    // Patterns first, so an e-mail containing the user's name goes whole (not "[hidden]@domain").
    const t = text
      .replace(JWT, '[token]')
      .replace(EMAIL, '[email]')
      .replace(PHONE, '[phone]')
      .replace(BASE64_BLOB, '[data]')
      .replace(LONG_TOKEN, '[token]');
    return custom ? t.replace(custom, '[hidden]') : t;
  };
}

/** URL-encodes, keeping the cleaner's markers readable. */
const enc = (s: string) => encodeURIComponent(s).replace(/%5B(hidden|token|email|phone|data)%5D/g, '[$1]');

function cleanParams(params: URLSearchParams, redact: Redactor): string {
  const parts: string[] = [];
  for (const [k, v] of params) {
    const value = SECRET_PARAM.test(k) ? '[hidden]' : redact(v);
    parts.push(`${enc(redact(k))}=${enc(value)}`);
  }
  return parts.join('&');
}

/** Hash routers (#/path?x=1) and fragment parameters (#access_token=…) both occur. */
function cleanHash(rawHash: string, redact: Redactor): string {
  const h = rawHash.replace(/^#/, '');
  if (!h) return '';
  const q = h.indexOf('?');
  if (q >= 0) return '#' + redact(h.slice(0, q)) + '?' + cleanParams(new URLSearchParams(h.slice(q + 1)), redact);
  if (h.includes('=')) return '#' + cleanParams(new URLSearchParams(h), redact);
  return '#' + redact(h);
}

/**
 * Cleans a URL from the page: keeps its shape (host, path, parameter names)
 * so routing can be understood, hides secret-looking parameter values, and
 * drops inline data and blob URLs. Returns '' for URLs that cannot be kept.
 */
export function cleanUrl(raw: string, base: string, redact: Redactor): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(data|blob|javascript|vbscript|file):/i.test(trimmed)) return '';
  if (trimmed.startsWith('#')) return cleanHash(trimmed, redact);
  let url: URL;
  try {
    url = new URL(trimmed, base);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:' && url.protocol !== 'mailto:') return '';
  if (url.protocol === 'mailto:') return 'mailto:[email]';
  const path = url.pathname
    .split('/')
    .map((seg) => {
      let decoded = seg;
      try {
        decoded = decodeURIComponent(seg);
      } catch {
        // keep the raw segment
      }
      return enc(redact(decoded));
    })
    .join('/');
  const query = url.search ? '?' + cleanParams(url.searchParams, redact) : '';
  return `${url.protocol}//${url.host}${path}${query}${cleanHash(url.hash, redact)}`;
}

export function sampleFileName(platformId: string, scenario: SampleScenario, now: Date): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  return `konteycodey-sample-${platformId}-${scenario.replace(/_/g, '-')}-${stamp}.html`;
}

export interface SampleStats {
  elements: number;
  textNodesChanged: number;
  removed: Record<string, number>;
  /** Open shadow roots and frames are not copied; their count tells the reader what is missing. */
  shadowRoots: number;
  frames: { src: string }[];
  bytes: number;
}

export interface SampleHeader {
  platformId: string;
  scenario: SampleScenario;
  pageUrl: string;
  title: string;
  extensionVersion: string;
  savedAt: Date;
  viewport: { width: number; height: number };
  stats: Omit<SampleStats, 'bytes'>;
  hiddenWordCount: number;
}

/** An HTML comment at the top of the file: what this is, what was removed, what is missing. */
export function sampleHeaderComment(h: SampleHeader): string {
  const removed = Object.entries(h.stats.removed)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k}: ${n}`)
    .join(', ');
  const lines = [
    'konteyCodey page sample — a cleaned copy of one page, saved by the user on purpose.',
    `Platform: ${h.platformId}`,
    `Scenario: ${SAMPLE_SCENARIO_LABELS[h.scenario]}`,
    `Page: ${h.pageUrl}`,
    `Title: ${h.title}`,
    `Saved: ${h.savedAt.toISOString()} with konteyCodey ${h.extensionVersion}`,
    `Viewport: ${h.viewport.width}×${h.viewport.height}`,
    `Elements kept: ${h.stats.elements}`,
    `Removed: ${removed || 'nothing'}`,
    `Text or attributes changed by the cleaner: ${h.stats.textNodesChanged}`,
    `Words the user asked to hide: ${h.hiddenWordCount} (shown as [hidden])`,
    `Open shadow roots not copied: ${h.stats.shadowRoots}`,
    `Frames not copied: ${h.stats.frames.length ? h.stats.frames.map((f) => f.src || '(no src)').join(' ; ') : 'none'}`,
    'Scripts, styles, images, form values, cookies and storage are not included.',
    'E-mail addresses, Indian phone numbers, tokens and long ids are replaced with [email], [phone], [token], [data].',
    'Check the file for your name, roll number or anything personal before you share it.',
  ];
  // "--" cannot appear inside an HTML comment.
  return '<!--\n' + lines.map((l) => '  ' + l.replace(/--/g, '—')).join('\n') + '\n-->';
}
