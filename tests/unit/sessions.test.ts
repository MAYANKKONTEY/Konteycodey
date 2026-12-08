import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/database';
import { createQuestion } from '../../src/db/questions';
import { closeStaleSessions, recordHeartbeat } from '../../src/db/sessions';
import { draftIdentity } from '../../src/core/draft';
import type { Heartbeat } from '../../src/core/messages';
import { draft } from './helpers';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

const leet = () => draft({ url: 'https://leetcode.com/problems/two-sum/', platformId: 'leetcode', status: 'attempted' });
const keyOf = () => draftIdentity(leet()).dedupeKey;

function hb(overrides: Partial<Heartbeat> = {}): Heartbeat {
  return {
    id: 's1',
    pageKey: keyOf(),
    platformId: 'leetcode',
    url: 'https://leetcode.com/problems/two-sum/',
    title: 'Two Sum',
    startedAt: '2026-12-08T10:00:00.000Z',
    activeSeconds: 60,
    elapsedSeconds: 90,
    ended: false,
    trigger: 'auto',
    ...overrides,
  };
}

const at = (iso: string) => new Date(iso);

describe('tracker heartbeats', () => {
  it('never double counts repeated or out-of-order heartbeats', async () => {
    await recordHeartbeat(hb({ activeSeconds: 60 }), at('2026-12-08T10:02:00Z'));
    await recordHeartbeat(hb({ activeSeconds: 60 }), at('2026-12-08T10:02:05Z'));
    await recordHeartbeat(hb({ activeSeconds: 30 }), at('2026-12-08T10:02:10Z'));
    const [s] = await db.activitySessions.toArray();
    expect(s!.activeSeconds).toBe(60);
  });

  it('clamps time a page could not have measured', async () => {
    await recordHeartbeat(hb({ activeSeconds: 5000, elapsedSeconds: 5000 }), at('2026-12-08T10:01:00Z'));
    const [s] = await db.activitySessions.toArray();
    expect(s!.elapsedSeconds).toBeLessThanOrEqual(120);
    expect(s!.activeSeconds).toBeLessThanOrEqual(s!.elapsedSeconds);
  });

  it('keeps time from before the question was saved and links it on save', async () => {
    await recordHeartbeat(hb({ id: 'a', activeSeconds: 120, elapsedSeconds: 200 }), at('2026-12-08T10:05:00Z'));
    await recordHeartbeat(hb({ id: 'b', activeSeconds: 60, elapsedSeconds: 60, startedAt: '2026-12-08T11:00:00.000Z' }), at('2026-12-08T11:02:00Z'));
    const q = await createQuestion(leet());
    expect(q.activeSeconds).toBe(180);
    expect(q.provenance.activeSeconds).toBe('derived');
    const linked = await db.activitySessions.where('questionId').equals(q.id).count();
    expect(linked).toBe(2);
  });

  it('updates a saved question live but never overrides a manual time', async () => {
    const q = await createQuestion(leet());
    await recordHeartbeat(hb({ activeSeconds: 90, elapsedSeconds: 100 }), at('2026-12-08T10:05:00Z'));
    expect((await db.questions.get(q.id))!.activeSeconds).toBe(90);
    expect((await db.questions.get(q.id))!.sync.state).toBe('local_only');

    await db.questions.update(q.id, { activeSeconds: 600, provenance: { activeSeconds: 'manual' } });
    await recordHeartbeat(hb({ activeSeconds: 120, elapsedSeconds: 130 }), at('2026-12-08T10:06:00Z'));
    expect((await db.questions.get(q.id))!.activeSeconds).toBe(600);
  });

  it('closes sessions whose page stopped reporting', async () => {
    await recordHeartbeat(hb(), at('2026-12-08T10:02:00Z'));
    expect(await closeStaleSessions(at('2026-12-08T10:30:00Z'))).toBe(1);
    expect((await db.activitySessions.get('s1'))!.endedAt).toBe('2026-12-08T10:02:00.000Z');
  });
});
