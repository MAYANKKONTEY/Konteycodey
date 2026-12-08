/**
 * Learning notes as ordered sections (PRD §5.3), shared by the question
 * page, Markdown export and the notes.md konteyCodey writes to GitHub, so
 * all three ask the same questions in the same order.
 */
import { NOTE_PROMPTS, SOLVE_AGAIN_LABELS, type NoteField, type Question } from './model';

export interface NoteSection {
  key: NoteField | 'concepts' | 'canSolveAgain';
  heading: string;
  /** Markdown, trimmed. */
  body: string;
}

const ORDER: Array<NoteField | 'concepts' | 'canSolveAgain'> = [
  'problem',
  'initialApproach',
  'mistakes',
  'whyFailed',
  'approach',
  'explanation',
  'concepts',
  'learned',
  'canSolveAgain',
  'general',
];

/** Only the sections the user filled in; empty prompts are left out, never filled with placeholders. */
export function noteSections(q: Pick<Question, 'notes' | 'concepts'>): NoteSection[] {
  const out: NoteSection[] = [];
  for (const key of ORDER) {
    if (key === 'concepts') {
      const concepts = q.concepts ?? [];
      if (concepts.length) out.push({ key, heading: 'Which concepts did I use?', body: concepts.map((c) => `- ${c}`).join('\n') });
    } else if (key === 'canSolveAgain') {
      const v = q.notes.canSolveAgain ?? null;
      if (v) out.push({ key, heading: 'Can I solve this again without help?', body: SOLVE_AGAIN_LABELS[v] });
    } else {
      const body = (q.notes[key] ?? '').trim();
      if (body) out.push({ key, heading: NOTE_PROMPTS[key].label, body });
    }
  }
  return out;
}
