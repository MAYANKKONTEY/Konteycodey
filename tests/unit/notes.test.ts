import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { timeToFirstSolve } from '../../src/core/analytics';
import { applyDraft, buildRecords, draftFromQuestion, validateDraft } from '../../src/core/draft';
import { assignmentKey } from '../../src/core/identity';
import { parseInline, parseMarkdown } from '../../src/core/markdown';
import { emptyNotes, type ActivitySession, type Attempt, type Question } from '../../src/core/model';
import { noteSections } from '../../src/core/notes';
import { KonteyDatabase } from '../../src/db/database';
import { renderQuestionFiles } from '../../src/github/render';
import { draft } from './helpers';

const NOW = new Date('2026-12-01T12:00:00.000Z');

describe('learning notes (PRD 5.3)', () => {
  it('keeps every prompt, concepts and the solve-again answer through the form round trip', () => {
    const d = draft({
      concepts: ['Hashing', ' Hashing ', 'Two pointers'],
      notes: {
        problem: 'Find two numbers that add up to a target.',
        initialApproach: 'Two nested loops.',
        mistakes: 'Returned values instead of indices.',
        whyFailed: 'O(n²) timed out.',
        approach: 'One pass with a hash map.',
        explanation: 'Store each value; look up target − value.',
        learned: 'Trade memory for time.',
        general: '',
        canSolveAgain: 'yes',
      },
    });
    expect(d.concepts).toEqual(['Hashing', 'Two pointers']);
    const { question } = buildRecords(d, NOW);
    expect(question.notes.whyFailed).toBe('O(n²) timed out.');
    expect(question.notes.general).toBeNull();
    const again = validateDraft(draftFromQuestion(question));
    expect(again.ok && applyDraft(question, again.draft, NOW).notes).toEqual(question.notes);

    const sections = noteSections(question);
    expect(sections.map((s) => s.key)).toEqual([
      'problem',
      'initialApproach',
      'mistakes',
      'whyFailed',
      'approach',
      'explanation',
      'concepts',
      'learned',
      'canSolveAgain',
    ]);
    expect(sections.find((s) => s.key === 'canSolveAgain')!.body).toBe('Yes, on my own');
  });

  it('leaves out prompts that were not answered', () => {
    const { question } = buildRecords(draft({ notes: { mistakes: '', approach: '', learned: '  ', general: '' } }), NOW);
    expect(noteSections(question)).toEqual([]);
  });
});

describe('Markdown notes', () => {
  it('parses headings, lists, fenced code and inline spans', () => {
    const blocks = parseMarkdown('# Idea\n\nUse a **hash map** and `dict.get`.\n\n- first\n- second\n\n1. a\n2. b\n\n```python\nx = 1\n```');
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'list', 'code']);
    expect(blocks[2]).toMatchObject({ ordered: false, items: [[{ type: 'text', text: 'first' }], [{ type: 'text', text: 'second' }]] });
    expect(blocks[3]).toMatchObject({ ordered: true });
    expect(blocks[4]).toEqual({ type: 'code', lang: 'python', text: 'x = 1' });
    expect(parseInline('a **b** *c* `d`')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'strong', children: [{ type: 'text', text: 'b' }] },
      { type: 'text', text: ' ' },
      { type: 'em', children: [{ type: 'text', text: 'c' }] },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'd' },
    ]);
  });

  it('never turns a note into markup or a script link', () => {
    const html = parseMarkdown('<img src=x onerror=alert(1)> <script>alert(1)</script>');
    expect(html).toEqual([{ type: 'paragraph', children: [{ type: 'text', text: '<img src=x onerror=alert(1)> <script>alert(1)</script>' }] }]);
    expect(parseInline('[click](javascript:alert(1))')).toEqual([{ type: 'text', text: '[click](javascript:alert(1)' }, { type: 'text', text: ')' }]);
    expect(parseInline('[docs](https://example.com/a)')).toEqual([
      { type: 'link', href: 'https://example.com/a', children: [{ type: 'text', text: 'docs' }] },
    ]);
  });

  it('leaves snake_case and unmatched markers alone', () => {
    expect(parseInline('use max_so_far and 2 * 3')).toEqual([{ type: 'text', text: 'use max_so_far and 2 * 3' }]);
  });
});

describe('multi-part assignments', () => {
  it('links parts by platform and assignment title, not by part label', () => {
    const p1 = buildRecords(draft({ title: 'Navbar', platformId: 'nextwave', assignmentTitle: 'Assignment 3: Flexbox', assignmentPart: 'Part 1' }), NOW).question;
    const p2 = buildRecords(draft({ title: 'Cards', platformId: 'nextwave', assignmentTitle: 'assignment 3 - flexbox', assignmentPart: 'Part 2' }), NOW).question;
    const other = buildRecords(draft({ title: 'Cards', platformId: 'hackerrank', assignmentTitle: 'Assignment 3: Flexbox' }), NOW).question;
    expect(p1.assignment).toEqual({ title: 'Assignment 3: Flexbox', part: 'Part 1' });
    expect(assignmentKey(p1)).toBe(assignmentKey(p2));
    expect(assignmentKey(other)).not.toBe(assignmentKey(p1));
    expect(assignmentKey(buildRecords(draft(), NOW).question)).toBeNull();
  });

  it('asks for the assignment when only a part is given', () => {
    const r = validateDraft({ ...draftFromQuestion(buildRecords(draft(), NOW).question), assignmentPart: 'Part 2' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.assignmentTitle).toMatch(/assignment/);
  });
});

describe('time to first successful solution', () => {
  const attempt = (q: Question, n: number, status: Attempt['status'], at: string): Attempt => ({
    id: `a${n}`,
    questionId: q.id,
    attemptNumber: n,
    status,
    language: 'python',
    code: null,
    activeSeconds: null,
    provenance: 'extracted',
    externalId: null,
    platformVerdict: null,
    runtimeMs: null,
    memoryKb: null,
    submittedAt: at,
    createdAt: at,
  });
  const session = (q: Question, startedAt: string, activeSeconds: number): ActivitySession => ({
    id: `s-${startedAt}`,
    pageKey: q.dedupeKey,
    questionId: q.id,
    platformId: 'leetcode',
    url: null,
    title: null,
    startedAt,
    lastSeenAt: startedAt,
    endedAt: null,
    activeSeconds,
    elapsedSeconds: activeSeconds,
    trigger: 'auto',
  });

  it('measures from the first recorded work to the first accepted submission', () => {
    const q = { ...buildRecords(draft({ status: 'accepted', solvedAt: '2026-12-01T11:00:00.000Z' }), new Date('2026-12-01T09:00:00.000Z')).question };
    const attempts = [
      attempt(q, 1, 'wrong_answer', '2026-12-01T09:40:00.000Z'),
      attempt(q, 2, 'accepted', '2026-12-01T10:00:00.000Z'),
      attempt(q, 3, 'accepted', '2026-12-01T11:00:00.000Z'),
    ];
    const r = timeToFirstSolve(q, attempts, [session(q, '2026-12-01T09:10:00.000Z', 1200), session(q, '2026-12-01T10:30:00.000Z', 600)]);
    expect(r).toEqual({
      startedAt: '2026-12-01T09:00:00.000Z',
      solvedAt: '2026-12-01T10:00:00.000Z',
      elapsedSeconds: 3600,
      activeSeconds: 1200,
      attempts: 2,
    });
  });

  it('is unknown when nothing shows work before the solve', () => {
    // Saved as already solved, or imported after the fact: no evidence of when work began.
    const imported = buildRecords(draft({ status: 'accepted', solvedAt: '2026-11-01T10:00:00.000Z' }), NOW).question;
    expect(timeToFirstSolve(imported, [], [])).toBeNull();
    const unsolved = buildRecords(draft({ status: 'wrong_answer' }), NOW).question;
    expect(timeToFirstSolve(unsolved, [], [])).toBeNull();
  });
});

describe('GitHub files for the new fields', () => {
  it('does not change the files of a question that has none of them', () => {
    const { question } = buildRecords(draft({ title: 'Plain' }), NOW);
    const meta = JSON.parse(renderQuestionFiles({ question, solutions: [], attempts: [], events: [] }, { includeNotes: true, includeDescription: false }).get('metadata.json')!);
    expect(meta).not.toHaveProperty('concepts');
    expect(meta).not.toHaveProperty('assignment');
    expect(meta).not.toHaveProperty('firstSolve');
  });

  it('writes concepts, the assignment and prompt headings when present', () => {
    const { question } = buildRecords(
      draft({ title: 'Cards', concepts: ['Flexbox'], assignmentTitle: 'Assignment 3', assignmentPart: 'Part 2', notes: { mistakes: '', approach: '', learned: '', general: '', whyFailed: 'Forgot `flex-wrap`.' } }),
      NOW,
    );
    const files = renderQuestionFiles({ question, solutions: [], attempts: [], events: [] }, { includeNotes: true, includeDescription: false });
    const meta = JSON.parse(files.get('metadata.json')!);
    expect(meta.concepts).toEqual(['Flexbox']);
    expect(meta.assignment).toEqual({ title: 'Assignment 3', part: 'Part 2' });
    expect(files.get('notes.md')).toContain('## Why did my first approach fail?\n\nForgot `flex-wrap`.');
    expect(files.get('notes.md')).toContain('## Which concepts did I use?\n\n- Flexbox');
  });
});

describe('database v3 upgrade', () => {
  it('fills the new fields on questions saved by v2 without guessing values', async () => {
    const name = 'konteycodey-upgrade-test';
    const { question } = buildRecords(draft({ title: 'Old', notes: { approach: 'kept', mistakes: '', learned: '', general: '' } }), NOW);
    const legacy: Record<string, unknown> = { ...question, notes: { approach: 'kept', mistakes: null, learned: null, general: null } };
    delete legacy.concepts;
    delete legacy.assignment;

    const v2 = new Dexie(name);
    v2.version(2).stores({
      questions: 'id, &dedupeKey, platformId, subject, difficulty, status, createdAt, updatedAt, solvedAt, *topics, *languages, sync.state',
      solutions: 'id, questionId, [questionId+language], createdAt',
      attempts: 'id, questionId, [questionId+attemptNumber], externalId, submittedAt',
      activitySessions: 'id, pageKey, questionId, startedAt, lastSeenAt',
      syncJobs: 'id, questionId, state, nextRunAt',
      settings: 'key',
      events: 'id, questionId, at, kind',
      reviews: 'id, questionId, reviewedAt',
      drafts: 'id, createdAt',
      githubCommits: 'sha, committedAt, kind, repo',
      contributionSnapshots: 'id, login, year',
      remoteDeletions: 'id, questionId',
      secrets: 'key',
    });
    await v2.table('questions').add(legacy);
    v2.close();

    const v3 = new KonteyDatabase(name);
    const upgraded = (await v3.questions.get(question.id))!;
    expect(upgraded.notes).toEqual({ ...emptyNotes(), approach: 'kept' });
    expect(upgraded.concepts).toEqual([]);
    expect(upgraded.assignment).toBeNull();
    v3.close();
    await Dexie.delete(name);
  });
});
