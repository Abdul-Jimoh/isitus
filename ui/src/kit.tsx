import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { router } from '@forge/bridge';

export type Tone = 'danger' | 'warning' | 'success' | 'info' | 'discovery' | 'neutral';

export function Spinner({ label }: { label: string }) {
  return (
    <div className="row muted" role="status">
      <span className="spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function Lozenge({ tone = 'neutral', children }: { tone?: Tone | 'bold-danger'; children: ReactNode }) {
  return <span className={`loz ${tone}`}>{children}</span>;
}

export function Dot({ tone }: { tone: Tone }) {
  return <span className={`dot ${tone}`} aria-hidden="true" />;
}

export function Banner({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'success' | 'error'; title?: string; children?: ReactNode }) {
  return (
    <div className={`banner ${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <div className="stack" style={{ gap: 4 }}>
        {title ? <div className="strong">{title}</div> : null}
        {children}
      </div>
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  return message ? <Banner tone="error">{message}</Banner> : null;
}

export function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="tile">
      <span className="small muted">{label}</span>
      <span className="value">{value}</span>
      {hint ? <span className="small faint">{hint}</span> : null}
    </div>
  );
}

/** Opens a vendor page in a new tab; Jira asks the user before leaving for an outside site. */
export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      className={className}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        e.preventDefault();
        router.open(href).catch(() => undefined);
      }}
    >
      {children}
    </a>
  );
}

/** Moves the Jira page (not the app frame) to the work item. */
export function IssueLink({ issueKey }: { issueKey: string }) {
  const href = `/browse/${encodeURIComponent(issueKey)}`;
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        router.navigate(href).catch(() => undefined);
      }}
    >
      {issueKey}
    </a>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, button, textarea, select')?.focus();
    return () => prev?.focus?.();
  }, []);
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header>
          <h2>{title}</h2>
        </header>
        <div className="body">{children}</div>
        <footer>{footer ?? <button className="btn primary" onClick={onClose}>Done</button>}</footer>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" className="tab" aria-selected={t.key === value} onClick={() => onChange(t.key)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} aria-pressed={o.key === value} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Saves text as a file. Falls back to false when the frame does not allow downloads. */
export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8'): boolean {
  try {
    const url = URL.createObjectURL(new Blob([`\ufeff${text}`], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
}

type Tip = { text: string; x: number; top: number; bottom: number };

/**
 * Shows the text of any element's data-tip attribute next to it on hover, tap or keyboard focus. The browser's
 * own title tooltips are slow, and Safari may not show them inside Jira's app frame. Mounted once, at the root.
 */
export function TipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.('[data-tip]');
      const text = el?.getAttribute('data-tip');
      if (!el || !text) return setTip(null);
      const r = el.getBoundingClientRect();
      setTip({ text, x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
    };
    const hide = () => setTip(null);
    document.addEventListener('pointerover', show);
    document.addEventListener('focusin', show);
    document.addEventListener('focusout', hide);
    document.documentElement.addEventListener('pointerleave', hide);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('pointerover', show);
      document.removeEventListener('focusin', show);
      document.removeEventListener('focusout', hide);
      document.documentElement.removeEventListener('pointerleave', hide);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.min(Math.max(4, tip.x - width / 2), Math.max(4, window.innerWidth - width - 4));
    const above = tip.top - height - 6;
    el.style.left = `${left}px`;
    el.style.top = `${above >= 4 ? above : tip.bottom + 6}px`;
    el.style.visibility = 'visible';
  }, [tip]);
  return tip ? (
    <div ref={box} key={`${tip.x}:${tip.top}`} className="tip" role="tooltip" style={{ left: 0, top: 0, visibility: 'hidden' }}>
      {tip.text}
    </div>
  ) : null;
}
