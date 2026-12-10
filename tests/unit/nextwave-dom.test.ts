import { describe, expect, it } from 'vitest';
import { NEXTWAVE_HEADER, readNextwaveHeader } from '../../src/platforms/nextwave/dom';

/** Header stub whose text leaves mirror the live page, in order. */
function docWith(leafTexts: string[] | null): Pick<Document, 'querySelector'> {
  const leaves = (leafTexts ?? []).map((t) => ({ childElementCount: 0, textContent: t }));
  const header = { querySelectorAll: () => leaves };
  return { querySelector: (sel: string) => (sel === NEXTWAVE_HEADER && leafTexts ? header : null) } as unknown as Pick<Document, 'querySelector'>;
}

describe('readNextwaveHeader', () => {
  it('reads title and difficulty before a submission', () => {
    expect(readNextwaveHeader(docWith(['Search in Binary Search Tree', 'In Progress', 'Easy', 'Topics', 'Companies', 'Hints']))).toEqual({
      title: 'Search in Binary Search Tree',
      difficulty: 'Easy',
    });
  });

  it('reads a solved question', () => {
    expect(readNextwaveHeader(docWith(['Convert Array To Linked List', 'Solved', 'MEDIUM', 'Topics']))).toEqual({
      title: 'Convert Array To Linked List',
      difficulty: 'Medium',
    });
  });

  it('collapses whitespace and caps very long titles', () => {
    const r = readNextwaveHeader(docWith(['  Two\n  Sum ', 'Easy']));
    expect(r.title).toBe('Two Sum');
    expect(readNextwaveHeader(docWith(['x'.repeat(500)])).title).toHaveLength(200);
  });

  it('returns nothing when the header is missing or empty', () => {
    expect(readNextwaveHeader(docWith(null))).toEqual({ title: null, difficulty: null });
    expect(readNextwaveHeader(docWith(['', ' ']))).toEqual({ title: null, difficulty: null });
  });
});
