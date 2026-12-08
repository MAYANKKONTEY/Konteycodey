import { beforeEach, describe, expect, it } from 'vitest';
import { deleteAllData, exportBackup, importBackup } from '../../src/db/backup';
import { db } from '../../src/db/database';
import { createQuestion, listQuestions, listSolutions } from '../../src/db/questions';
import { draft } from './helpers';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

async function seed() {
  const a = await createQuestion(draft({ title: 'Two Sum', platformId: 'leetcode', url: 'https://leetcode.com/problems/two-sum/', language: 'python', code: 'pass' }));
  const b = await createQuestion(draft({ title: 'Joins 101', subject: 'dbms', platformId: 'nextwave', language: 'sql', code: 'SELECT 1;' }));
  return { a, b };
}

describe('backup', () => {
  it('round-trips through JSON into an empty library', async () => {
    const { a } = await seed();
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    await deleteAllData();
    expect(await db.questions.count()).toBe(0);
    const result = await importBackup(backup);
    expect(result).toEqual({ ok: true, report: { added: 2, skippedExisting: 0, skippedDuplicates: [] } });
    expect(await listQuestions()).toHaveLength(2);
    expect((await listSolutions(a.id))[0]!.code).toBe('pass');
  });

  it('never overwrites local records', async () => {
    const { a } = await seed();
    const backup = await exportBackup();
    await db.questions.update(a.id, { title: 'Two Sum (edited locally)' });
    const result = await importBackup(backup);
    expect(result.ok && result.report.skippedExisting).toBe(2);
    expect((await db.questions.get(a.id))!.title).toBe('Two Sum (edited locally)');
  });

  it('skips and reports questions that duplicate a different local record', async () => {
    const { a } = await seed();
    const backup = await exportBackup([a.id]);
    await deleteAllData();
    await createQuestion(draft({ title: 'Two Sum', platformId: 'leetcode', url: 'https://leetcode.com/problems/two-sum/' }));
    const result = await importBackup(backup);
    expect(result.ok && result.report.skippedDuplicates).toEqual([{ title: 'Two Sum', existingTitle: 'Two Sum' }]);
    expect(await db.solutions.count()).toBe(0);
  });

  it('exports a subset with only its child records', async () => {
    const { b } = await seed();
    const backup = await exportBackup([b.id]);
    expect(backup.data.questions.map((q) => q.title)).toEqual(['Joins 101']);
    expect(backup.data.solutions.map((s) => s.code)).toEqual(['SELECT 1;']);
  });

  it('rejects files that are not backups', async () => {
    expect((await importBackup({ hello: 'world' })).ok).toBe(false);
    expect((await importBackup(null)).ok).toBe(false);
    const bad = await exportBackup();
    (bad.data.questions as unknown[]).push({ id: 'x' });
    expect((await importBackup(bad)).ok).toBe(false);
  });
});
