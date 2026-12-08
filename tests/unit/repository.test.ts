import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/database';
import {
  addSolution,
  createQuestion,
  deleteQuestion,
  DuplicateQuestionError,
  findDuplicate,
  listQuestions,
  listSolutions,
  updateQuestion,
} from '../../src/db/questions';
import { draft } from './helpers';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

const twoSumInput = {
  url: 'https://leetcode.com/problems/two-sum/',
  platformId: 'leetcode',
  language: 'python',
  code: 'class Solution:\n    pass\n',
  status: 'accepted',
  attemptCount: 2,
} as const;
const twoSum = () => draft(twoSumInput);

describe('question repository (IndexedDB)', () => {
  it('stores a question and its original solution', async () => {
    const q = await createQuestion(twoSum());
    const [stored] = await listQuestions();
    expect(stored).toEqual(q);
    const sols = await listSolutions(q.id);
    expect(sols).toHaveLength(1);
    expect(sols[0]!.code).toBe('class Solution:\n    pass\n');
  });

  it('rejects duplicates by platform ID even when the URL differs', async () => {
    await createQuestion(twoSum());
    const again = draft({ url: 'https://leetcode.com/problems/two-sum/submissions/99/', platformId: 'leetcode', title: 'Two Sum (again)' });
    await expect(createQuestion(again)).rejects.toBeInstanceOf(DuplicateQuestionError);
    expect(await listQuestions()).toHaveLength(1);
    expect((await findDuplicate(again))?.title).toBe('Two Sum');
  });

  it('rejects content-based duplicates when there is no URL', async () => {
    await createQuestion(draft({ platformId: 'nextwave', title: 'Reverse a String' }));
    await expect(createQuestion(draft({ platformId: 'nextwave', title: 'reverse a  string!' }))).rejects.toBeInstanceOf(
      DuplicateQuestionError,
    );
    // Same title on another platform is a different question.
    await expect(createQuestion(draft({ platformId: 'hackerrank', title: 'Reverse a String' }))).resolves.toBeDefined();
  });

  it('does not count a failed duplicate save as a record (no partial writes)', async () => {
    await createQuestion(twoSum());
    await expect(createQuestion(twoSum())).rejects.toThrow();
    expect(await db.solutions.count()).toBe(1);
  });

  it('appends solutions without modifying the original', async () => {
    const q = await createQuestion(twoSum());
    await addSolution(q.id, { language: 'cpp', code: 'int main(){}', origin: 'submitted' });
    await addSolution(q.id, { language: 'python', code: 'better', origin: 'revision' });
    const sols = await listSolutions(q.id);
    expect(sols.map((s) => [s.language, s.origin])).toEqual([
      ['python', 'submitted'],
      ['cpp', 'submitted'],
      ['python', 'revision'],
    ]);
    expect(sols[0]!.code).toBe('class Solution:\n    pass\n');
    const [stored] = await listQuestions();
    expect(stored!.languages).toEqual(['python', 'cpp']);
  });

  it('refuses an empty solution', async () => {
    const q = await createQuestion(twoSum());
    await expect(addSolution(q.id, { language: 'cpp', code: '   ', origin: 'submitted' })).rejects.toThrow(/empty/);
  });

  it('updates metadata and blocks edits that would collide with another question', async () => {
    const a = await createQuestion(twoSum());
    const b = await createQuestion(draft({ title: 'Three Sum', platformId: 'leetcode', url: 'https://leetcode.com/problems/3sum/' }));
    const renamed = await updateQuestion(a.id, draft({ ...twoSumInput, language: '', code: '', topics: ['Arrays'] }));
    expect(renamed.topics).toEqual(['Arrays']);
    await expect(
      updateQuestion(b.id, draft({ title: 'Three Sum', platformId: 'leetcode', url: 'https://leetcode.com/problems/two-sum/' })),
    ).rejects.toBeInstanceOf(DuplicateQuestionError);
    // Code is untouched by metadata edits.
    expect((await listSolutions(a.id))[0]!.code).toBe('class Solution:\n    pass\n');
  });

  it('deletes a question with all of its child records', async () => {
    const q = await createQuestion(twoSum());
    await addSolution(q.id, { language: 'cpp', code: 'x', origin: 'submitted' });
    await deleteQuestion(q.id);
    expect(await db.questions.count()).toBe(0);
    expect(await db.solutions.count()).toBe(0);
  });
});
