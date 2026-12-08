/**
 * Converts platform-provided HTML (problem statements) to plain text.
 *
 * Runs without a DOM (the background service worker has no DOMParser) and
 * never produces markup: the result is rendered as text, so captured
 * content cannot inject script or styles into konteyCodey pages.
 */
const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', le: '≤', ge: '≥', ne: '≠', times: '×',
  divide: '÷', minus: '−', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  rarr: '→', larr: '←', middot: '·', deg: '°', plusmn: '±', infin: '∞', sum: '∑',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED[body.toLowerCase()] ?? m;
  });
}

export function htmlToText(html: string | null | undefined, maxLength = 20_000): string | null {
  if (!html) return null;
  let s = html
    .replace(/<(script|style|iframe|object|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<sup[^>]*>/gi, '^')
    .replace(/<\/(p|div|pre|h[1-6]|ul|ol|li|tr|blockquote|section)>/gi, '\n')
    .replace(/<(p|div|pre|h[1-6]|ul|ol|tr|blockquote|section)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  s = decodeEntities(s)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (s === '') return null;
  return s.length > maxLength ? s.slice(0, maxLength - 1) + '…' : s;
}
