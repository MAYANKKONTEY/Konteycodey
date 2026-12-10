import { describe, expect, it } from 'vitest';
import { TabMessageSchema } from '../../src/core/messages';
import {
  cleanUrl,
  makeRedactor,
  normalizeHideWords,
  parseHideWords,
  sampleFileName,
  sampleHeaderComment,
  SAMPLE_SCENARIOS,
} from '../../src/core/page-sample';

const BASE = 'https://learning.ccbp.in/course?c_id=abc';

describe('page sample text cleaner', () => {
  const redact = makeRedactor(['Mayank Kontey', 'mayank', '21XX1A0501']);

  it('hides the words the user listed, case-insensitively, longest first', () => {
    expect(redact('Welcome back, Mayank Kontey!')).toBe('Welcome back, [hidden]!');
    expect(redact('MAYANK solved it')).toBe('[hidden] solved it');
    expect(redact('Roll no 21xx1a0501')).toBe('Roll no [hidden]');
    // An e-mail that contains a hidden word goes whole, domain included.
    expect(redact('mayank@example.com')).toBe('[email]');
  });

  it('hides e-mails, Indian phone numbers, JWTs and long opaque tokens', () => {
    expect(redact('mail me at someone.name+x@example.co.in now')).toBe('mail me at [email] now');
    expect(redact('call 9876543210 or +91 98765 43210 or 098765-43210')).toBe('call [phone] or [phone] or [phone]');
    expect(redact('Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXZhbHVl')).toBe('Bearer [token]');
    expect(redact('sid=a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8')).toBe('sid=[token]');
  });

  it('keeps question text, code, UUIDs and the usual competitive-programming constants', () => {
    const text = 'Return the answer modulo 1000000007. Constraints: 1 <= n <= 100000. id 0d4c6a2e-6c6b-4f0e-9a7d-3c2b1a0f9e8d';
    expect(redact(text)).toBe(text);
    const code = 'def twoSum(self, nums, target):\n    seen = {}\n    return [seen[target - n], i]';
    expect(redact(code)).toBe(code);
  });

  it('ignores words shorter than 3 characters and duplicates; caps the list', () => {
    expect(normalizeHideWords([' a ', 'in', 'Ravi', 'ravi', 'Ravi Kumar'])).toEqual(['Ravi Kumar', 'Ravi']);
    expect(parseHideWords('Ravi Kumar, 21XX1A0501\nravi, RAVI')).toEqual(['Ravi Kumar', '21XX1A0501', 'ravi']);
    expect(normalizeHideWords(Array.from({ length: 40 }, (_, i) => `word${i}`))).toHaveLength(20);
    // Regex characters in a name are matched literally.
    expect(makeRedactor(['a.b (c)'])('x a.b (c) y aXb (c)')).toBe('x [hidden] y aXb (c)');
  });
});

describe('page sample URL cleaner', () => {
  const redact = makeRedactor(['mayank']);

  it('keeps the shape of a URL and hides secret-looking parameter values', () => {
    expect(cleanUrl('/practice/question?q_id=0d4c6a2e-6c6b-4f0e-9a7d-3c2b1a0f9e8d&token=abc&lang=PYTHON', BASE, redact)).toBe(
      'https://learning.ccbp.in/practice/question?q_id=0d4c6a2e-6c6b-4f0e-9a7d-3c2b1a0f9e8d&token=[hidden]&lang=PYTHON',
    );
    expect(cleanUrl('https://learning.ccbp.in/profile/mayank?email=x%40y.com', BASE, redact)).toBe('https://learning.ccbp.in/profile/[hidden]?email=[hidden]');
  });

  it('cleans hash routes and fragment parameters', () => {
    expect(cleanUrl('#/question/12?session=xyz&tab=code', BASE, redact)).toBe('#/question/12?session=[hidden]&tab=code');
    expect(cleanUrl('https://learning.ccbp.in/x#access_token=abc&state=1', BASE, redact)).toBe('https://learning.ccbp.in/x#access_token=[hidden]&state=1');
  });

  it('drops data, blob, script and file URLs; mailto keeps no address', () => {
    for (const u of ['data:image/png;base64,AAAA', 'blob:https://learning.ccbp.in/1', 'javascript:alert(1)', 'file:///etc/passwd', '']) {
      expect(cleanUrl(u, BASE, redact)).toBe('');
    }
    expect(cleanUrl('mailto:someone@example.com', BASE, redact)).toBe('mailto:[email]');
  });
});

describe('page sample file', () => {
  it('names the file by platform, scenario and time', () => {
    expect(sampleFileName('nextwave', 'after_accepted', new Date('2026-12-09T10:11:12Z'))).toBe('konteycodey-sample-nextwave-after-accepted-20261209-101112.html');
  });

  it('writes a header that says what was removed and what is missing, without breaking the comment', () => {
    const header = sampleHeaderComment({
      platformId: 'nextwave',
      scenario: 'after_failed',
      pageUrl: 'https://learning.ccbp.in/a--b',
      title: 'Question -- 1',
      extensionVersion: '0.1.0',
      savedAt: new Date('2026-12-09T00:00:00Z'),
      viewport: { width: 1280, height: 720 },
      stats: { elements: 10, textNodesChanged: 2, removed: { script: 3, image: 0 }, shadowRoots: 1, frames: [{ src: 'https://learning.ccbp.in/editor' }] },
      hiddenWordCount: 2,
    });
    expect(header.startsWith('<!--\n') && header.endsWith('\n-->')).toBe(true);
    expect(header.slice(4, -3)).not.toContain('--');
    expect(header).toContain('Removed: script: 3');
    expect(header).not.toContain('image: 0');
    expect(header).toContain('Open shadow roots not copied: 1');
    expect(header).toContain('Frames not copied: https://learning.ccbp.in/editor');
    expect(header).toContain('After a failed submission');
  });

  it('accepts only known scenarios and bounded word lists in the popup message', () => {
    expect(TabMessageSchema.safeParse({ type: 'sample.build', scenario: SAMPLE_SCENARIOS[0], hideWords: ['Ravi'] }).success).toBe(true);
    expect(TabMessageSchema.safeParse({ type: 'sample.build', scenario: 'everything', hideWords: [] }).success).toBe(false);
    expect(TabMessageSchema.safeParse({ type: 'sample.build', scenario: 'other', hideWords: Array(21).fill('word') }).success).toBe(false);
  });
});
