import { Fragment, type ReactNode } from 'react';
import { parseMarkdown, type Inline } from '../core/markdown';

/** Renders a note's Markdown as React text nodes: no HTML from the note ever reaches the page. */
export function Markdown({ source }: { source: string }) {
  const blocks = parseMarkdown(source);
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'heading':
            return (
              <p key={i} className={b.level === 1 ? 'text-base font-semibold' : 'font-semibold'}>
                {inline(b.children)}
              </p>
            );
          case 'paragraph':
            return (
              <p key={i} className="whitespace-pre-wrap">
                {inline(b.children)}
              </p>
            );
          case 'list': {
            const Tag = b.ordered ? 'ol' : 'ul';
            return (
              <Tag key={i} className={`${b.ordered ? 'list-decimal' : 'list-disc'} flex flex-col gap-0.5 pl-5`}>
                {b.items.map((item, j) => (
                  <li key={j}>{inline(item)}</li>
                ))}
              </Tag>
            );
          }
          case 'code':
            return (
              <pre key={i} className="overflow-x-auto rounded-md border border-border bg-surface-2 p-3 font-mono text-xs">
                <code>{b.text}</code>
              </pre>
            );
        }
      })}
    </div>
  );
}

function inline(nodes: Inline[]): ReactNode {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return <Fragment key={i}>{n.text}</Fragment>;
      case 'code':
        return (
          <code key={i} className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em]">
            {n.text}
          </code>
        );
      case 'strong':
        return <strong key={i}>{inline(n.children)}</strong>;
      case 'em':
        return <em key={i}>{inline(n.children)}</em>;
      case 'link':
        return (
          <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
            {inline(n.children)}
          </a>
        );
    }
  });
}
