import { blankDraft, validateDraft, type QuestionDraft, type QuestionDraftInput } from '../../src/core/draft';

export function draft(overrides: Partial<QuestionDraftInput> = {}): QuestionDraft {
  const result = validateDraft({
    ...blankDraft(),
    title: 'Two Sum',
    subject: 'dsa',
    ...overrides,
  });
  if (!result.ok) throw new Error(`invalid test draft: ${JSON.stringify(result.errors)}`);
  return result.draft;
}
