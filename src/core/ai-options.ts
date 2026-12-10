/**
 * AI model and effort choices shown in Settings. Kept free of schema code so
 * the settings module (read by the page script) stays small.
 *
 * `serverFallback`: the request opts into Anthropic's server-side fallback,
 * so a request declined by a safety classifier is retried on Anthropic's
 * recommended fallback model instead of failing. Haiku 5.5 has no
 * server-side fallback.
 */
export const AI_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 — most capable', serverFallback: true },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 — faster, lower cost', serverFallback: true },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 — fastest, lowest cost', serverFallback: false },
] as const;
export type AiModelId = (typeof AI_MODELS)[number]['id'];
export const AI_MODEL_IDS = AI_MODELS.map((m) => m.id) as [AiModelId, ...AiModelId[]];
export const DEFAULT_AI_MODEL: AiModelId = 'claude-opus-5-5';

export const AI_EFFORTS = ['low', 'medium', 'high'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];
export const AI_EFFORT_LABELS: Record<AiEffort, string> = {
  low: 'Low — quickest, cheapest',
  medium: 'Medium — balanced (default)',
  high: 'High — most thorough, slowest',
};

export function aiModel(id: string) {
  return AI_MODELS.find((m) => m.id === id) ?? null;
}
