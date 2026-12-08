import { describe, expect, it } from 'vitest';
import { languageExtension, normalizeDifficulty, topicsForSubject } from '../../src/core/taxonomy';

describe('normalizeDifficulty', () => {
  it.each([
    ['Easy', 'easy'],
    [' MEDIUM ', 'medium'],
    ['Hard', 'hard'],
    ['Basic', 'easy'],
    ['Advanced', 'hard'],
    ['', 'unknown'],
    [null, 'unknown'],
    [undefined, 'unknown'],
  ])('%s -> %s', (label, expected) => {
    expect(normalizeDifficulty(label)).toBe(expected);
  });

  it('does not invent a level for numeric ratings or stars', () => {
    expect(normalizeDifficulty('1800')).toBe('custom');
    expect(normalizeDifficulty('3★')).toBe('custom');
  });
});

describe('taxonomy lookups', () => {
  it('returns topics for a subject id or name', () => {
    expect(topicsForSubject('dsa')).toContain('Sliding Window');
    expect(topicsForSubject('DBMS')).toContain('Joins');
    expect(topicsForSubject('my custom subject')).toEqual([]);
  });
  it('maps languages to file extensions', () => {
    expect(languageExtension('python')).toBe('py');
    expect(languageExtension('cpp')).toBe('cpp');
    expect(languageExtension('brainfuck')).toBe('txt');
  });
});
