/**
 * Builds a page sample (see src/core/page-sample.ts) from the live page.
 *
 * The page is copied into an inert document first: there, images do not
 * load, scripts do not run and custom elements are not upgraded. The copy is
 * then cleaned and serialized. The live page is only read, never changed.
 */
import { looksLikeAssessment } from '../core/tracker';
import {
  cleanUrl,
  makeRedactor,
  normalizeHideWords,
  sampleFileName,
  sampleHeaderComment,
  type SampleScenario,
  type SampleStats,
} from '../core/page-sample';

/** Elements removed with everything inside them. */
const DROP = [
  'script',
  'noscript',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'link',
  'base',
  'style',
  'template',
  'canvas',
  'video',
  'audio',
  'source',
  'track',
  'konteycodey-pill',
] as const;

/** Attributes whose value is a URL. */
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'cite', 'background', 'data', 'xlink:href', 'ping', 'data-href', 'data-url']);
/** Attributes removed outright: inline handlers, image sources, integrity and nonce values. */
const DROP_ATTR = /^(on.*|srcset|imagesrcset|integrity|nonce|data-src(set)?)$/i;

/** Above this the file is too big to be useful (and to pass through extension messaging comfortably). */
export const MAX_SAMPLE_BYTES = 15 * 1024 * 1024;

export interface SampleRequest {
  platformId: string;
  scenario: SampleScenario;
  hideWords: string[];
  extensionVersion: string;
  now?: Date;
}

export type SampleResult = { ok: true; html: string; fileName: string; stats: SampleStats } | { ok: false; error: string };

export function buildPageSample(doc: Document, req: SampleRequest): SampleResult {
  const href = doc.location?.href ?? '';
  if (looksLikeAssessment(href)) {
    return { ok: false, error: 'This looks like an exam or assessment page, so konteyCodey will not copy it.' };
  }
  const hideWords = normalizeHideWords(req.hideWords);
  const redact = makeRedactor(hideWords);
  const removed: Record<string, number> = {};
  const bump = (k: string, n = 1) => (removed[k] = (removed[k] ?? 0) + n);
  let changed = 0;
  const clean = (v: string) => {
    const r = redact(v);
    if (r !== v) changed++;
    return r;
  };

  // What cannot be copied: say so in the header so whoever reads the sample knows it is missing.
  let shadowRoots = 0;
  for (const el of doc.querySelectorAll('*')) if (el.shadowRoot && el.localName !== 'konteycodey-pill') shadowRoots++;
  const frames = [...doc.querySelectorAll('iframe, frame')].map((f) => ({ src: cleanUrl(f.getAttribute('src') ?? '', href, redact) }));

  const inert = doc.implementation.createHTMLDocument('');
  const root = inert.importNode(doc.documentElement, true) as HTMLElement;

  for (const tag of DROP) {
    const found = root.querySelectorAll(tag);
    if (found.length) bump(tag === 'konteycodey-pill' ? 'konteyCodey card' : tag, found.length);
    found.forEach((n) => n.remove());
  }
  // Only charset and viewport meta tags say something about layout; others can carry ids and tokens.
  root.querySelectorAll('meta').forEach((m) => {
    if (m.hasAttribute('charset') || m.getAttribute('name') === 'viewport') return;
    bump('meta');
    m.remove();
  });
  root.querySelectorAll('input[type="hidden" i]').forEach((n) => {
    bump('hidden input');
    n.remove();
  });
  root.querySelectorAll('textarea').forEach((t) => {
    if (t.textContent) bump('textarea text');
    t.textContent = '';
  });
  root.querySelectorAll('img, image').forEach((img) => {
    bump('image');
    img.setAttribute('data-kc-removed', 'image');
  });

  const walker = inert.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  if (comments.length) bump('comment', comments.length);
  comments.forEach((c) => c.parentNode?.removeChild(c));

  const elements = [root, ...root.querySelectorAll('*')];
  for (const el of elements) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const isImage = el.localName === 'img' || el.localName === 'image';
      // What the user typed into inputs is theirs; option values (e.g. language ids) are page structure and stay.
      if (DROP_ATTR.test(name) || (name === 'src' && isImage) || ((name === 'href' || name === 'xlink:href') && el.localName === 'image') || (name === 'value' && el.localName === 'input')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (URL_ATTRS.has(name)) {
        const v = cleanUrl(attr.value, href, redact);
        if (v !== attr.value) changed++;
        if (v) el.setAttribute(attr.name, v);
        else el.removeAttribute(attr.name);
        continue;
      }
      const v = clean(attr.value);
      if (v !== attr.value) el.setAttribute(attr.name, v);
    }
  }

  const texts = inert.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode as Text;
    node.data = clean(node.data);
  }

  // The file is written as UTF-8; say so, or browsers may guess another encoding when it is opened.
  const head = root.querySelector('head') ?? root.insertBefore(inert.createElement('head'), root.firstChild);
  head.querySelectorAll('meta[charset]').forEach((m) => m.remove());
  const charset = inert.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  head.insertBefore(charset, head.firstChild);

  const now = req.now ?? new Date();
  const statsBase = { elements: elements.length, textNodesChanged: changed, removed, shadowRoots, frames };
  const header = sampleHeaderComment({
    platformId: req.platformId,
    scenario: req.scenario,
    pageUrl: cleanUrl(href, href, redact),
    title: redact(doc.title ?? ''),
    extensionVersion: req.extensionVersion,
    savedAt: now,
    viewport: { width: doc.defaultView?.innerWidth ?? 0, height: doc.defaultView?.innerHeight ?? 0 },
    stats: statsBase,
    hiddenWordCount: hideWords.length,
  });
  const html = `<!doctype html>\n${header}\n${root.outerHTML}\n`;
  const bytes = new TextEncoder().encode(html).length;
  if (bytes > MAX_SAMPLE_BYTES) return { ok: false, error: `This page is too large to save as a sample (${Math.round(bytes / 1048576)} MB).` };
  return { ok: true, html, fileName: sampleFileName(req.platformId, req.scenario, now), stats: { ...statsBase, bytes } };
}
