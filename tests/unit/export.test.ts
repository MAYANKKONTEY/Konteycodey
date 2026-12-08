import { beforeEach, describe, expect, it } from 'vitest';
import { csvCell, fenceFor, libraryToMarkdown, questionsToCsv, questionToMarkdown } from '../../src/core/export';
import { db } from '../../src/db/database';
import { addSolution, createQuestion, listSolutions, recordAttempts } from '../../src/db/questions';
import { markAllForResync, setSyncTarget } from '../../src/github/store';
import { draft } from './helpers';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('csvCell', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(3)).toBe('3');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });
});

describe('questionsToCsv', () => {
  it('writes a header and one row per question, counting recorded attempts', async () => {
    const q = await createQuestion(draft({ title: 'Two Sum, again', topics: ['Arrays', 'Hash Maps'] }));
    await recordAttempts(q.id, [
      { status: 'wrong_answer', language: 'python', submittedAt: '2026-12-01T08:00:00.000Z', externalId: '1', platformVerdict: 'WRONG_ANSWER', provenance: 'extracted' },
      { status: 'accepted', language: 'python', submittedAt: '2026-12-01T08:10:00.000Z', externalId: '2', platformVerdict: 'OK', provenance: 'extracted' },
    ]);
    const csv = questionsToCsv([(await db.questions.get(q.id))!], await db.attempts.toArray());
    const lines = csv.trimEnd().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]!.startsWith('Title,Platform,Question ID')).toBe(true);
    expect(lines[1]).toContain('"Two Sum, again"');
    expect(lines[1]).toContain('Arrays; Hash Maps');
    expect(lines[1]!.split(',')).toContain('2');
  });
});

describe('Markdown export', () => {
  it('uses a fence longer than any backtick run in the code', () => {
    expect(fenceFor('plain')).toBe('```');
    expect(fenceFor('x = "```"')).toBe('````');
  });

  it('includes metadata, notes and every solution verbatim', async () => {
    const q = await createQuestion(
      draft({ title: 'Valid *Parentheses*', language: 'python', code: 'print("```")\n', notes: { approach: 'Use a stack', mistakes: '', learned: '', general: '' } }),
    );
    await addSolution(q.id, { language: 'cpp', code: 'int main(){}', origin: 'revision' });
    const md = questionToMarkdown(q, await listSolutions(q.id));
    expect(md).toContain('## Valid \\*Parentheses\\*');
    expect(md).toContain('### What is the correct approach?\n\nUse a stack');
    expect(md).toContain('````python\nprint("```")\n````');
    expect(md).toContain('```cpp\nint main(){}\n```');
    expect(libraryToMarkdown([q], await listSolutions(q.id), new Date('2026-12-08T00:00:00Z'))).toMatch(/^# konteyCodey export\n\n1 question · exported 2026-12-08/);
  });
});

describe('sync target', () => {
  const target = { owner: 'me', repo: 'journey', branch: 'main', baseFolder: '' };

  it('queues every question again when the repository changes, and not otherwise', async () => {
    const q = await createQuestion(draft());
    await db.questions.update(q.id, { sync: { state: 'synced', remotePath: 'LeetCode/x', lastSyncedAt: '2026-12-01T00:00:00.000Z', lastError: null } });
    await db.remoteDeletions.add({ id: 'r1', questionId: 'gone', remotePath: 'Old/y', title: 'Y', platformId: 'leetcode', requestedAt: '2026-12-01T00:00:00.000Z' });

    expect(await setSyncTarget(target)).toBe(true);
    let stored = (await db.questions.get(q.id))!;
    expect(stored.sync).toEqual({ state: 'pending', remotePath: null, lastSyncedAt: null, lastError: null });
    expect(await db.remoteDeletions.count()).toBe(0);

    await db.questions.update(q.id, { sync: { ...stored.sync, state: 'synced', remotePath: 'LeetCode/x' } });
    expect(await setSyncTarget({ ...target, owner: 'ME' })).toBe(false); // same target, different case
    stored = (await db.questions.get(q.id))!;
    expect(stored.sync.state).toBe('synced');

    expect(await markAllForResync()).toBe(1);
    expect((await db.questions.get(q.id))!.sync).toMatchObject({ state: 'pending', remotePath: 'LeetCode/x' });
  });
});
