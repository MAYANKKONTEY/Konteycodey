/**
 * User preferences (PRD §15). Non-secret, so they live in
 * `chrome.storage.local`, where content scripts can read them (tracking
 * on/off, inactivity threshold). Tokens are never stored here.
 */
import { z } from 'zod';
import { AI_EFFORTS, AI_MODEL_IDS, DEFAULT_AI_MODEL } from './ai';
import { NORMALIZED_DIFFICULTIES } from './taxonomy';

export const CAPTURE_MODES = ['manual', 'automatic'] as const;
export type CaptureMode = (typeof CAPTURE_MODES)[number];

/** Days between reviews after each successful review (PRD §10 feature 4). */
export const DEFAULT_REVISION_INTERVALS = [1, 3, 7, 14, 30, 60, 120];

export const ANALYTICS_CADENCES = ['every_sync', '6h', 'daily', 'manual'] as const;

export const SettingsSchema = z.object({
  /** Measure active time on detected question pages. */
  trackingEnabled: z.boolean().default(true),
  /** Minutes without keyboard/mouse input before time stops counting (PRD §6.2). */
  inactivityMinutes: z.number().min(0.5).max(30).default(2),
  /** Show the small konteyCodey card on question pages ("Question detected"). */
  showPagePill: z.boolean().default(true),
  /**
   * `manual`: the card offers Save/Review. `automatic`: after a submission
   * result konteyCodey verified on the platform says Accepted, the question
   * is saved without asking. Nothing is ever submitted or typed for you.
   */
  captureMode: z.enum(CAPTURE_MODES).default('manual'),
  /** Check the platform's public data for your submission results while you are on a question page. */
  detectSubmissions: z.boolean().default(true),
  /** Pre-selected difficulty when the platform gives none. */
  defaultDifficulty: z.enum(NORMALIZED_DIFFICULTIES).nullable().default(null),
  /** Spaced-repetition intervals in days, shortest first. */
  revisionIntervals: z
    .array(z.number().int().min(1).max(3650))
    .min(1)
    .max(12)
    .refine((xs) => xs.every((x, i) => i === 0 || x > xs[i - 1]!), 'Intervals must increase')
    .default(DEFAULT_REVISION_INTERVALS),
  /** Pre-selected language in the capture form. */
  defaultLanguage: z.string().nullable().default(null),
  /** Pre-selected subject in the capture form. */
  defaultSubject: z.string().nullable().default(null),
  /** Sync to GitHub automatically after each change (otherwise only on "Sync now"). */
  autoSync: z.boolean().default(true),
  /** How often the Analytics/ files and README are refreshed on GitHub. */
  analyticsCadence: z.enum(ANALYTICS_CADENCES).default('6h'),
  /** Usernames for platform imports (public data only). */
  leetcodeUsername: z.string().nullable().default(null),
  codeforcesHandle: z.string().nullable().default(null),
  /**
   * Optional AI assistant (off by default). Uses the user's own Anthropic
   * API key, stored separately as a secret; nothing is sent unless the user
   * presses a button and confirms the preview.
   */
  aiEnabled: z.boolean().default(false),
  aiModel: z.enum(AI_MODEL_IDS).default(DEFAULT_AI_MODEL),
  aiEffort: z.enum(AI_EFFORTS).default('medium'),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const SETTINGS_KEY = 'konteycodey.settings';

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({});

/** Parses stored settings, falling back to defaults field by field. */
export function parseSettings(raw: unknown): Settings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(SettingsSchema.shape)) {
    const r = (field as z.ZodType).safeParse(obj[key]);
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
