/**
 * Reads the question header on a NextWave question page. Verified on live
 * pages (docs/platforms/nextwave.md): the header is
 * `[data-testid="codingQuestionInfoContainer"]` and its text leaves are, in
 * order, the title, a status badge ("Solved" / "In Progress"), the difficulty,
 * then labels such as "Topics".
 *
 * Only this one element is read, because NextWave's tab title is the same on
 * every page and cannot name the question.
 */
export const NEXTWAVE_HEADER = '[data-testid="codingQuestionInfoContainer"]';

const DIFFICULTY = /^(easy|medium|hard)$/i;
const MAX_TITLE = 200;

export interface NextwaveHeader {
  title: string | null;
  difficulty: string | null;
}

function leaves(el: Element): string[] {
  return [...el.querySelectorAll('*')]
    .filter((e) => e.childElementCount === 0)
    .map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 0);
}

export function readNextwaveHeader(doc: Pick<Document, 'querySelector'>): NextwaveHeader {
  const header = doc.querySelector(NEXTWAVE_HEADER);
  if (!header) return { title: null, difficulty: null };
  const texts = leaves(header);
  const title = texts[0] && !DIFFICULTY.test(texts[0]) ? texts[0].slice(0, MAX_TITLE) : null;
  const difficulty = texts.find((t) => DIFFICULTY.test(t)) ?? null;
  return { title, difficulty: difficulty ? difficulty.charAt(0).toUpperCase() + difficulty.slice(1).toLowerCase() : null };
}
