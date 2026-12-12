import { useId, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react';
import type { Provenance } from '../core/model';
import { PROVENANCE_LABELS } from '../core/vocab';
import type { NormalizedDifficulty, SubmissionStatus } from '../core/taxonomy';
import { DIFFICULTY_LABELS, STATUS_LABELS } from '../core/taxonomy';
import logoUrl from '../assets/logo.png';
import { parseHttpUrl } from '../platforms/registry';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function Logo({ size = 28 }: { size?: number }) {
  return <img src={logoUrl} width={size} height={size} alt="" className="rounded-md" />;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BUTTON: Record<ButtonVariant, string> = {
  primary: 'bg-sunset text-sun-fg border border-transparent shadow-[0_6px_16px_-8px_rgb(255_123_0/0.7)] hover:brightness-105 active:brightness-95',
  secondary: 'bg-surface text-text border border-border hover:border-border-strong hover:bg-surface-2',
  ghost: 'text-muted hover:text-text hover:bg-surface-2 border border-transparent',
  danger: 'bg-transparent text-danger border border-border hover:border-danger',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-[color,background-color,border-color,filter,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
        size === 'sm' ? 'h-7 px-3 text-xs' : 'h-9 px-4 text-sm',
        BUTTON[variant],
        className,
      )}
    />
  );
}

/** Controls are full-width unless the caller sets a width class. */
function widthOf(className?: string): string {
  return className && /(^|\s)w-/.test(className) ? '' : 'w-full';
}

const CONTROL =
  'rounded-lg border border-border bg-surface px-3 text-sm text-text transition-colors placeholder:text-subtle hover:border-border-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft aria-[invalid=true]:border-danger';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input {...props} className={cx(CONTROL, widthOf(className), 'h-9', className)} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea {...props} className={cx(CONTROL, widthOf(className), 'py-2 leading-relaxed', className)} />;
}

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <select {...props} className={cx(CONTROL, widthOf(className), 'h-9 pr-7', className)}>
      {children}
    </select>
  );
}

export function Field({
  label,
  hint,
  error,
  provenance,
  children,
  className,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  provenance?: Provenance;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <div className="flex items-center gap-2">
        <label htmlFor={htmlFor} className="text-xs font-medium text-muted">
          {label}
        </label>
        {provenance && provenance !== 'manual' && <ProvenanceTag provenance={provenance} />}
      </div>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-subtle">{hint}</p>
      ) : null}
    </div>
  );
}

const PROVENANCE_SHORT: Record<Provenance, string> = {
  extracted: 'from platform',
  derived: 'auto-filled',
  suggested: 'suggested',
  manual: 'by you',
  ai: 'AI-generated',
};

export function ProvenanceTag({ provenance }: { provenance: Provenance }) {
  return (
    <span
      title={PROVENANCE_LABELS[provenance]}
      className={cx(
        'rounded-full px-2 py-px text-[10px] font-medium uppercase tracking-wide',
        provenance === 'manual'
          ? 'bg-surface-2 text-subtle'
          : provenance === 'ai'
            ? 'bg-warning/15 text-warning'
            : 'bg-accent-soft text-accent',
      )}
    >
      {PROVENANCE_SHORT[provenance]}
    </span>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; className?: string }) {
  const tones = {
    neutral: 'border-border text-muted',
    accent: 'border-accent/40 text-accent',
    success: 'border-success/40 text-success',
    warning: 'border-warning/40 text-warning',
    danger: 'border-danger/40 text-danger',
  } as const;
  return (
    <span className={cx('inline-flex h-5 items-center whitespace-nowrap rounded-full border px-2 text-[11px] font-medium', tones[tone], className)}>
      {children}
    </span>
  );
}

export function DifficultyBadge({ difficulty, label }: { difficulty: NormalizedDifficulty; label?: string | null }) {
  const tone = difficulty === 'easy' ? 'success' : difficulty === 'medium' ? 'warning' : difficulty === 'hard' ? 'danger' : 'neutral';
  const text = difficulty === 'custom' && label ? label : DIFFICULTY_LABELS[difficulty];
  return <Badge tone={tone}>{text}</Badge>;
}

export function StatusBadge({ status }: { status: SubmissionStatus }) {
  const tone = status === 'accepted' ? 'success' : status === 'unknown' ? 'neutral' : status === 'partially_accepted' ? 'warning' : 'danger';
  return <Badge tone={tone}>{STATUS_LABELS[status]}</Badge>;
}

export function Card({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section aria-label={label} className={cx('rounded-2xl border border-border bg-surface shadow-card', className)}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, description }: { children: ReactNode; description?: ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="text-[15px] font-semibold text-text">{children}</h2>
      {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-card" title={hint}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 font-pixel text-[28px] font-semibold leading-tight tabular-nums">{value}</div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <Logo size={56} />
      <h3 className="mt-2 font-display text-3xl font-bold leading-none tracking-wide">{title}</h3>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Free-text tag list with suggestions; Enter or comma adds a tag. */
export function TagInput({
  value,
  onChange,
  suggestions = [],
  placeholder,
  id,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  suggestions?: readonly string[];
  placeholder?: string;
  id?: string;
}) {
  const [text, setText] = useState('');
  const listId = useId();
  const add = (raw: string) => {
    const t = raw.trim().replace(/,$/, '').trim();
    if (t && !value.includes(t)) onChange([...value, t]);
    setText('');
  };
  return (
    <div className={cx(CONTROL, 'flex min-h-9 w-full flex-wrap items-center gap-1 py-1')}>
      {value.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs">
          {tag}
          <button type="button" aria-label={`Remove ${tag}`} className="text-subtle hover:text-text" onClick={() => onChange(value.filter((t) => t !== tag))}>
            ×
          </button>
        </span>
      ))}
      <input
        id={id}
        list={listId}
        value={text}
        placeholder={value.length ? '' : placeholder}
        onChange={(e) => {
          const v = e.target.value;
          // Picking a datalist option fires a change with the exact option text.
          if (suggestions.includes(v)) add(v);
          else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add(text);
          } else if (e.key === 'Backspace' && text === '' && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => text.trim() && add(text)}
        className="h-6 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle"
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !value.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <Button
        size="sm"
        variant="ghost"
        className="absolute right-2 top-2"
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
      <pre className="max-h-[480px] overflow-auto rounded-xl border border-border bg-surface-2 p-4 pr-20 font-mono text-[13px] leading-relaxed" data-language={language}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Opens http(s) links in a new tab; anything else (e.g. a `javascript:` URL from an imported file) renders as text. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  if (!parseHttpUrl(href)) return <span className="text-muted">{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
      {children}
    </a>
  );
}

/** A small single-choice switch (radio group) for chart sources and measures. */
export function Segmented<K extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: K;
  options: Record<K, { label: string }>;
  onChange: (k: K) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full flex-wrap rounded-full border border-border bg-surface p-0.5">
      {(Object.keys(options) as K[]).map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={cx('rounded-full px-3 py-1 text-xs transition-colors', value === k ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:text-text')}
        >
          {options[k].label}
        </button>
      ))}
    </div>
  );
}
