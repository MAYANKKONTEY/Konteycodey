/**
 * Just the provider IDs and the default, for Settings. Kept apart from the
 * provider descriptions (ai-providers.ts) so the script on question pages,
 * which reads Settings, does not carry them.
 */
export const AI_PROVIDER_IDS = ['groq', 'gemini', 'openrouter', 'ollama', 'lmstudio', 'custom', 'anthropic'] as const;
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

export const DEFAULT_AI_PROVIDER: AiProviderId = 'groq';
