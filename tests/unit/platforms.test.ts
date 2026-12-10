import { describe, expect, it } from 'vitest';
import { detectFromUrl, platformForHost } from '../../src/platforms/registry';

describe('platform detection', () => {
  it.each([
    ['https://learning.ccbp.in/', 'nextwave'],
    ['https://leetcode.com/problems/two-sum/', 'leetcode'],
    ['https://www.hackerrank.com/challenges/solve-me-first/problem', 'hackerrank'],
    ['https://www.codechef.com/problems/START01', 'codechef'],
    ['https://codeforces.com/problemset/problem/1915/A', 'codeforces'],
    ['https://www.geeksforgeeks.org/problems/two-sum', 'other'],
  ])('%s -> %s', (url, platformId) => {
    expect(detectFromUrl(url)?.platformId).toBe(platformId);
  });

  it('does not match look-alike hosts', () => {
    expect(platformForHost('leetcode.com.evil.example')).toBeNull();
    expect(platformForHost('notleetcode.com')).toBeNull();
    expect(detectFromUrl('https://learning.ccbp.in.attacker.io/x')?.platformId).toBe('other');
  });

  it('rejects non-http URLs', () => {
    expect(detectFromUrl('javascript:alert(1)')).toBeNull();
    expect(detectFromUrl('chrome://extensions')).toBeNull();
    expect(detectFromUrl('not a url')).toBeNull();
    expect(detectFromUrl('')).toBeNull();
  });
});

describe('LeetCode URLs', () => {
  it.each([
    'https://leetcode.com/problems/two-sum/',
    'https://leetcode.com/problems/two-sum',
    'https://leetcode.com/problems/two-sum/description/',
    'https://leetcode.com/problems/Two-Sum/submissions/123456/?envType=study-plan#x',
    'https://leetcode.com/contest/weekly-contest-400/problems/two-sum/',
    'https://www.leetcode.com/problems/two-sum/solutions/',
  ])('%s canonicalizes to the problem page', (url) => {
    const d = detectFromUrl(url)!;
    expect(d.isQuestionPage).toBe(true);
    expect(d.platformQuestionId).toBe('two-sum');
    expect(d.canonicalUrl).toBe('https://leetcode.com/problems/two-sum/');
  });

  it('non-problem pages are not question pages', () => {
    const d = detectFromUrl('https://leetcode.com/problemset/?page=2')!;
    expect(d.isQuestionPage).toBe(false);
    expect(d.platformQuestionId).toBeNull();
  });
});

describe('Codeforces URLs', () => {
  it('maps contest and problemset URLs to one identity', () => {
    const a = detectFromUrl('https://codeforces.com/contest/1915/problem/A')!;
    const b = detectFromUrl('https://codeforces.com/problemset/problem/1915/a?locale=en')!;
    expect(a.platformQuestionId).toBe('1915A');
    expect(b.platformQuestionId).toBe('1915A');
    expect(a.canonicalUrl).toBe('https://codeforces.com/problemset/problem/1915/A');
    expect(b.canonicalUrl).toBe(a.canonicalUrl);
  });

  it('supports multi-character indexes like E1', () => {
    expect(detectFromUrl('https://codeforces.com/contest/1846/problem/E1')!.platformQuestionId).toBe('1846E1');
  });

  it('keeps gym problems separate', () => {
    const d = detectFromUrl('https://codeforces.com/gym/104114/problem/B')!;
    expect(d.platformQuestionId).toBe('gym-104114B');
    expect(d.canonicalUrl).toBe('https://codeforces.com/gym/104114/problem/B');
  });

  it('ignores non-problem pages', () => {
    expect(detectFromUrl('https://codeforces.com/contest/1915/standings')!.isQuestionPage).toBe(false);
  });
});

describe('HackerRank URLs', () => {
  it.each([
    'https://www.hackerrank.com/challenges/solve-me-first/problem',
    'https://www.hackerrank.com/challenges/solve-me-first/submissions',
    'https://www.hackerrank.com/contests/master/challenges/solve-me-first',
    'https://hackerrank.com/challenges/solve-me-first/problem?isFullScreen=true',
  ])('%s', (url) => {
    const d = detectFromUrl(url)!;
    expect(d.platformQuestionId).toBe('solve-me-first');
    expect(d.canonicalUrl).toBe('https://www.hackerrank.com/challenges/solve-me-first/problem');
  });
});

describe('CodeChef URLs', () => {
  it.each([
    'https://www.codechef.com/problems/START01',
    'https://www.codechef.com/problems/start01?tab=statement',
    'https://www.codechef.com/START100A/problems/START01',
  ])('%s', (url) => {
    const d = detectFromUrl(url)!;
    expect(d.platformQuestionId).toBe('START01');
    expect(d.canonicalUrl).toBe('https://www.codechef.com/problems/START01');
  });
});

describe('NextWave URLs', () => {
  it('recognises /question/{uuid} as a question page', () => {
    const d = detectFromUrl('https://learning.ccbp.in/question/EDAF00DD-0492-40c6-a93b-7a72e8445ad2/?utm_source=x#frag')!;
    expect(d.platformId).toBe('nextwave');
    expect(d.isQuestionPage).toBe(true);
    expect(d.platformQuestionId).toBe('edaf00dd-0492-40c6-a93b-7a72e8445ad2');
    expect(d.canonicalUrl).toBe('https://learning.ccbp.in/question/edaf00dd-0492-40c6-a93b-7a72e8445ad2');
  });

  it('does not treat a non-uuid /question/ path as a question page', () => {
    const d = detectFromUrl('https://learning.ccbp.in/question/list')!;
    expect(d.isQuestionPage).toBe(false);
    expect(d.platformQuestionId).toBeNull();
  });

  it('does not invent a question ID on other pages', () => {
    const d = detectFromUrl('https://learning.ccbp.in/some/path?id=abc&utm_source=x#frag')!;
    expect(d.platformId).toBe('nextwave');
    expect(d.isQuestionPage).toBe(false);
    expect(d.platformQuestionId).toBeNull();
  });

  it('keeps meaningful query params and drops tracking + hash', () => {
    const d = detectFromUrl('https://learning.ccbp.in/path/?z=2&id=abc&utm_source=x#frag')!;
    expect(d.canonicalUrl).toBe('https://learning.ccbp.in/path?id=abc&z=2');
  });
});

describe('suggestTitleFromTab', async () => {
  const { suggestTitleFromTab } = await import('../../src/platforms/tab-title');
  it('extracts problem names where tab titles contain them', () => {
    expect(suggestTitleFromTab('leetcode', 'Two Sum - LeetCode')).toBe('Two Sum');
    expect(suggestTitleFromTab('hackerrank', ' Solve Me First | HackerRank ')).toBe('Solve Me First');
  });
  it('suggests nothing for generic titles or other platforms', () => {
    expect(suggestTitleFromTab('codechef', 'Practice Coding Problem')).toBeNull();
    expect(suggestTitleFromTab('nextwave', 'Revolutionizing the Job Market | NxtWave')).toBeNull();
    expect(suggestTitleFromTab('leetcode', '')).toBeNull();
  });
});
