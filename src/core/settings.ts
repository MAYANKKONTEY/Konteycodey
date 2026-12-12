/**
 * User preferences (PRD §15). Non-secret, so they live in
 * `chrome.storage.local`, where content scripts can read them (tracking
 * on/off, inactivity threshold). Tokens are never stored here.
 */
import * as z from 'zod/mini';
import { AI_EFFORTS, AI_MODEL_IDS, DEFAULT_AI_MODEL } from './ai-options';
import { AI_PROVIDER_IDS, DEFAULT_AI_PROVIDER, type AiProviderId } from './ai-provider-ids';
import { GOAL_MINUTE_RANGE, GOAL_QUESTION_RANGE } from './study-limits';
import { NORMALIZED_DIFFICULTIES } from './taxonomy';

// zod/mini (same rules as the full library, a fraction of the size): this
// module is loaded by the page script on every supported page.

/**
 * Text per AI provider (model ID, address). Only known provider IDs as keys,
 * only short strings as values. Checked by hand: z.record would add about
 * 2.5 kB to the page script.
 */
const perProvider = (maxChars: number) =>
  z.custom<Partial<Record<AiProviderId, string>>>(
    (v) =>
      !!v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      Object.entries(v).every(([k, s]) => (AI_PROVIDER_IDS as readonly string[]).includes(k) && typeof s === 'string' && s.length <= maxChars),
  );

export const CAPTURE_MODES = ['manual', 'automatic'] as const;
export type CaptureMode = (typeof CAPTURE_MODES)[number];

/** Days between reviews after each successful review (PRD §10 feature 4). */
export const DEFAULT_REVISION_INTERVALS = [1, 3, 7, 14, 30, 60, 120];

export const ANALYTICS_CADENCES = ['every_sync', '6h', 'daily', 'manual'] as const;

const nullableText = () => z._default(z.nullable(z.string()), null);

export const SettingsSchema = z.object({
  /** Measure active time on detected question pages. */
  trackingEnabled: z._default(z.boolean(), true),
  /** Minutes without keyboard/mouse input before time stops counting (PRD §6.2). */
  inactivityMinutes: z._default(z.number().check(z.gte(0.5), z.lte(30)), 2),
  /** Show the small konteyCodey card on question pages ("Question detected"). */
  showPagePill: z._default(z.boolean(), true),
  /**
   * `manual`: the card offers Save/Review. `automatic`: after a submission
   * result konteyCodey verified on the platform says Accepted, the question
   * is saved without asking. Nothing is ever submitted or typed for you.
   */
  captureMode: z._default(z.enum(CAPTURE_MODES), 'manual'),
  /** Check the platform's public data for your submission results while you are on a question page. */
  detectSubmissions: z._default(z.boolean(), true),
  /** Pre-selected difficulty when the platform gives none. */
  defaultDifficulty: z._default(z.nullable(z.enum(NORMALIZED_DIFFICULTIES)), null),
  /** Spaced-repetition intervals in days, shortest first. */
  revisionIntervals: z._default(
    z.array(z.int().check(z.gte(1), z.lte(3650))).check(
      z.minLength(1),
      z.maxLength(12),
      z.refine((xs: number[]) => xs.every((x, i) => i === 0 || x > xs[i - 1]!), 'Intervals must increase'),
    ),
    () => [...DEFAULT_REVISION_INTERVALS],
  ),
  /** Pre-selected language in the capture form. */
  defaultLanguage: nullableText(),
  /** Pre-selected subject in the capture form. */
  defaultSubject: nullableText(),
  /** Sync to GitHub automatically after each change (otherwise only on "Sync now"). */
  autoSync: z._default(z.boolean(), true),
  /** How often the Analytics/ files and README are refreshed on GitHub. */
  analyticsCadence: z._default(z.enum(ANALYTICS_CADENCES), '6h'),
  /** Usernames for platform imports (public data only). */
  leetcodeUsername: nullableText(),
  codeforcesHandle: nullableText(),
  /**
   * Optional AI assistant (off by default; everything else works without
   * it). The provider is the user's choice (src/core/ai-providers.ts); keys
   * are stored separately as secrets. Nothing is sent unless the user presses
   * a button after seeing the exact request.
   */
  aiEnabled: z._default(z.boolean(), false),
  aiProvider: z._default(z.enum(AI_PROVIDER_IDS), DEFAULT_AI_PROVIDER),
  /** Claude model and effort (provider "anthropic"). */
  aiModel: z._default(z.enum(AI_MODEL_IDS), DEFAULT_AI_MODEL),
  aiEffort: z._default(z.enum(AI_EFFORTS), 'medium'),
  /** Model ID per OpenAI-compatible provider, as listed by that provider. */
  aiModels: z._default(perProvider(200), {}),
  /** API address per provider whose address can be changed (local servers, custom). */
  aiUrls: z._default(perProvider(300), {}),
  /** Daily goal (src/core/study.ts). null = that target is not set. */
  dailyGoalQuestions: z._default(z.nullable(z.int().check(z.gte(GOAL_QUESTION_RANGE.min), z.lte(GOAL_QUESTION_RANGE.max))), null),
  dailyGoalMinutes: z._default(z.nullable(z.int().check(z.gte(GOAL_MINUTE_RANGE.min), z.lte(GOAL_MINUTE_RANGE.max))), null),
  /**
   * One browser notification a day, at `reminderHour` local time, when
   * revisions are due or the daily goal is not met. Off by default; turning
   * it on asks Chrome for the optional "notifications" permission.
   */
  revisionReminders: z._default(z.boolean(), false),
  reminderHour: z._default(z.int().check(z.gte(0), z.lte(23)), 19),
  /** Set when the first-run setup is finished or skipped. */
  setupDone: z._default(z.boolean(), false),
  /** The user hid the "Getting started" checklist on the Overview. */
  checklistDismissed: z._default(z.boolean(), false),
  /** When a backup file was last exported (for the checklist). */
  lastBackupAt: z._default(z.nullable(z.string().check(z.maxLength(40))), null),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const SETTINGS_KEY = 'konteycodey.settings';

export const DEFAULT_SETTINGS: Settings = z.parse(SettingsSchema, {});

/** Parses stored settings, falling back to defaults field by field. */
export function parseSettings(raw: unknown): Settings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(SettingsSchema.shape)) {
    const r = z.safeParse(field as z.ZodMiniType, obj[key]);
    out[key] = r.success ? r.data : DEFAULT_SETTINGS[key as keyof Settings];
  }
  return out as Settings;
}

export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  return parseSettings(stored[SETTINGS_KEY]);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = parseSettings({ ...(await loadSettings()), ...patch });
  await browser.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && changes[SETTINGS_KEY]) cb(parseSettings(changes[SETTINGS_KEY].newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
