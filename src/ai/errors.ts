/** Errors and answers shared by every AI provider client. */

export type AiErrorKind = 'no_key' | 'auth' | 'model' | 'rate_limit' | 'overloaded' | 'network' | 'refusal' | 'bad_request' | 'empty' | 'permission' | 'other';

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

export interface AiAnswer {
  text: string;
  /** The model that wrote the answer. */
  model: string;
  /** A server-side fallback model answered because the requested one declined (Anthropic only). */
  fellBack: boolean;
  truncated: boolean;
  inputTokens: number | null;
  outputTokens: number | null;
}
