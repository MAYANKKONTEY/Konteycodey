import { describe, expect, it } from 'vitest';
import { describeEvent, event } from '../../src/core/history';

const at = '2026-12-10T10:41:00.000Z';
const say = (...args: Parameters<typeof event> extends [string, ...infer R] ? R : never) => describeEvent(event('q1', ...args));

describe('history wording', () => {
  it('uses the names shown elsewhere in the app, not stored codes', () => {
    expect(say('attempt_recorded', at, '1', 'accepted')).toBe('Attempt 1: Accepted');
    expect(say('attempt_recorded', at, '2', 'time_limit_exceeded')).toBe('Attempt 2: Time limit exceeded');
    expect(say('solution_added', at, 'cpp', 'submitted')).toBe('Added C++ solution (original submission)');
    expect(say('status_changed', at, 'attempted', 'accepted')).toBe('Status: Attempted (not solved) → Accepted');
    expect(say('revision_status_changed', at, 'none', 'needs_revision')).toBe('Revision: Not set → Needs revision');
    expect(say('details_updated', at, null, 'platformQuestionId,timeComplexity')).toBe('Updated details (question ID, time complexity)');
  });

  it('keeps unknown values from older or hand-made records as they are', () => {
    expect(say('attempt_recorded', at, '3', 'judge_busy')).toBe('Attempt 3: judge_busy');
    expect(say('solution_added', at, 'brainfuck', null)).toBe('Added brainfuck solution');
    expect(say('attempt_recorded', at, null, null)).toBe('Attempt: Unknown');
    expect(say('details_updated', at, null, 'someNewField')).toBe('Updated details (someNewField)');
  });
});
