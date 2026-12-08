import { describe, expect, it } from 'vitest';
import { ActiveTimer, clock, looksLikeAssessment } from '../../src/core/tracker';

function harness(inactivityMs = 120_000) {
  let t = 1_000_000;
  const timer = new ActiveTimer({ inactivityMs, now: () => t });
  return { timer, advance: (ms: number) => (t += ms) };
}

describe('ActiveTimer', () => {
  it('counts time while visible, focused and recently used', () => {
    const { timer, advance } = harness();
    advance(30_000);
    timer.input();
    advance(30_000);
    expect(timer.snapshot()).toMatchObject({ activeSeconds: 60, elapsedSeconds: 60, isActive: true });
  });

  it('stops counting exactly at the inactivity limit', () => {
    const { timer, advance } = harness(120_000);
    advance(10 * 60_000); // 10 minutes without input
    const s = timer.snapshot();
    expect(s.activeSeconds).toBe(120);
    expect(s.elapsedSeconds).toBe(600);
    expect(s.pausedReason).toBe('inactive');
  });

  it('pauses while the tab is hidden and resumes when it returns', () => {
    const { timer, advance } = harness();
    advance(20_000);
    timer.setVisible(false);
    advance(5 * 60_000);
    timer.setVisible(true);
    advance(10_000);
    expect(timer.snapshot().activeSeconds).toBe(30);
  });

  it('pauses while the window is not focused', () => {
    const { timer, advance } = harness();
    timer.setFocused(false);
    advance(60_000);
    expect(timer.snapshot()).toMatchObject({ activeSeconds: 0, pausedReason: 'unfocused' });
  });

  it('does not inflate time across a long sleep', () => {
    const { timer, advance } = harness(120_000);
    advance(5_000);
    timer.input();
    advance(8 * 3600_000); // laptop asleep with the tab open
    expect(timer.snapshot().activeSeconds).toBe(125);
  });

  it('freezes after stop', () => {
    const { timer, advance } = harness();
    advance(15_000);
    timer.stop();
    advance(60_000);
    expect(timer.snapshot()).toMatchObject({ activeSeconds: 15, elapsedSeconds: 15, pausedReason: 'stopped' });
  });

  it('formats a clock', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(75)).toBe('1:15');
    expect(clock(3725)).toBe('1:02:05');
  });
});

describe('assessment guard', () => {
  it.each([
    'https://learning.ccbp.in/exam/123',
    'https://learning.ccbp.in/course?type=assessment&id=9',
    'https://learning.ccbp.in/proctored-test',
    'https://learning.ccbp.in/x/mock-test/1',
  ])('blocks %s', (u) => expect(looksLikeAssessment(u)).toBe(true));
  it.each([
    'https://learning.ccbp.in/course?id=1',
    'https://leetcode.com/problems/two-sum/',
    'https://www.hackerrank.com/challenges/examine-the-array/problem',
  ])('allows %s', (u) => expect(looksLikeAssessment(u)).toBe(false));
});
