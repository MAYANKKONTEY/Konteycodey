import { describe, expect, it } from 'vitest';
import { dedupeKey, normalizeTitle } from '../../src/core/identity';

describe('normalizeTitle', () => {
  it('ignores case, punctuation and spacing', () => {
    expect(normalizeTitle('  Two   Sum! ')).toBe('two sum');
    expect(normalizeTitle('Two-Sum')).toBe(normalizeTitle('two sum'));
  });
  it('keeps distinguishing words and digits', () => {
    expect(normalizeTitle('Two Sum II')).not.toBe(normalizeTitle('Two Sum'));
    expect(normalizeTitle('3Sum')).toBe('3sum');
  });
  it('handles non-Latin titles', () => {
    expect(normalizeTitle('दो योग')).toBe('दो योग');
  });
});

describe('dedupeKey', () => {
  it('prefers the platform question ID', () => {
    const a = dedupeKey({ platformId: 'leetcode', platformQuestionId: 'two-sum', canonicalUrl: 'https://x/1', title: 'A' });
    const b = dedupeKey({ platformId: 'leetcode', platformQuestionId: 'Two-Sum', canonicalUrl: 'https://x/2', title: 'B' });
    expect(a).toBe(b);
  });
  it('same ID on different platforms is not a duplicate', () => {
    expect(dedupeKey({ platformId: 'leetcode', platformQuestionId: 'abc', title: 't' })).not.toBe(
      dedupeKey({ platformId: 'hackerrank', platformQuestionId: 'abc', title: 't' }),
    );
  });
  it('falls back to canonical URL, then title', () => {
    expect(dedupeKey({ platformId: 'nextwave', canonicalUrl: 'https://learning.ccbp.in/q?id=1', title: 'x' })).toBe(
      'url|https://learning.ccbp.in/q?id=1',
    );
    expect(dedupeKey({ platformId: 'nextwave', title: 'Two  Sum' })).toBe('nextwave|title|two sum');
  });
  it('scopes "other" platforms by their label', () => {
    const gfg = dedupeKey({ platformId: 'other', platformLabel: 'GeeksforGeeks', title: 'Two Sum' });
    const none = dedupeKey({ platformId: 'other', title: 'Two Sum' });
    expect(gfg).not.toBe(none);
    expect(gfg).toBe(dedupeKey({ platformId: 'other', platformLabel: 'geeksforgeeks ', title: 'two sum' }));
  });
});
